import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { google } from "googleapis";
import {
  PATHS,
  appendCalendarRow,
  parseJsonSecret,
  recordProcessedClip,
} from "./lib/env.mjs";
import {
  hasSecretsWritePermission,
  normalizeOAuthTokenData,
  updateGithubActionsSecret,
} from "./lib/github-secrets.mjs";

function writeSecretJsonFile(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), "utf8");
}

export function checkYouTubeAuthFiles() {
  let clientSecret = null;
  let token = null;
  let secretError = null;
  let tokenError = null;

  try {
    clientSecret = parseJsonSecret("YOUTUBE_CLIENT_SECRET_JSON", PATHS.clientSecretJson);
  } catch (err) {
    secretError = err.message;
  }

  try {
    token = parseJsonSecret("YOUTUBE_TOKEN_JSON", PATHS.youtubeTokenJson);
  } catch (err) {
    tokenError = err.message;
  }

  return {
    hasSecret: Boolean(clientSecret),
    hasToken: Boolean(token),
    secretSource: clientSecret?.source || (secretError ? `INVALID (${secretError})` : "MISSING"),
    tokenSource: token?.source || (tokenError ? `INVALID (${tokenError})` : "MISSING"),
    ready: Boolean(clientSecret && token),
  };
}

export function getAuthenticatedClient({ tokenDataOverride = null, syncOnRotate = true } = {}) {
  const secretEntry = parseJsonSecret("YOUTUBE_CLIENT_SECRET_JSON", PATHS.clientSecretJson);
  const tokenEntry = tokenDataOverride
    ? { data: tokenDataOverride, source: "OVERRIDE" }
    : parseJsonSecret("YOUTUBE_TOKEN_JSON", PATHS.youtubeTokenJson);

  if (!secretEntry || !tokenEntry) {
    throw new Error("YouTube OAuth credentials are missing.");
  }

  const raw = secretEntry.data;
  const creds = raw.installed || raw.web;
  if (!creds?.client_id || !creds?.client_secret) {
    throw new Error("Invalid client_secret JSON (expected .installed or .web credentials).");
  }

  const oauth2Client = new google.auth.OAuth2(
    creds.client_id,
    creds.client_secret,
    "http://localhost:3849/oauth2callback"
  );
  const savedTokens = tokenEntry.data;
  oauth2Client.setCredentials(savedTokens);

  oauth2Client.on("tokens", (newTokens) => {
    const merged = {
      ...savedTokens,
      ...newTokens,
      refresh_token: newTokens.refresh_token || savedTokens.refresh_token,
    };
    if (!tokenDataOverride && fs.existsSync(PATHS.youtubeTokenJson)) {
      writeSecretJsonFile(PATHS.youtubeTokenJson, merged);
    }
    if (
      !tokenDataOverride &&
      syncOnRotate &&
      newTokens.refresh_token &&
      newTokens.refresh_token !== savedTokens.refresh_token &&
      hasSecretsWritePermission()
    ) {
      writeSecretJsonFile(PATHS.youtubeTokenHealedJson, merged);
      const syncRes = updateGithubActionsSecret("YOUTUBE_TOKEN_JSON", JSON.stringify(merged));
      if (syncRes.ok) {
        console.log("[AUTH] Auto-synced rotated YouTube refresh token to GitHub Secret YOUTUBE_TOKEN_JSON.");
      } else {
        console.warn(`[AUTH] Could not auto-sync rotated refresh token to GitHub Secret: ${syncRes.reason}`);
      }
    }
  });
  return oauth2Client;
}

export function formatGoogleApiError(err) {
  const status = Number(err?.code || err?.status || err?.response?.status || 0) || 0;
  const data = err?.response?.data;
  const errObj = data?.error && typeof data.error === "object" ? data.error : null;
  const reason = String(
    errObj?.errors?.[0]?.reason ||
      (typeof data?.error === "string" ? data.error : "") ||
      err?.code ||
      ""
  ).trim();
  const description = String(
    data?.error_description ||
      errObj?.message ||
      err?.message ||
      "Unknown YouTube API error"
  )
    .replace(/\s+/g, " ")
    .trim();

  const rawCombo = `${reason} ${description}`;
  const isInvalidGrant =
    /invalid_grant|expired or revoked|token has been expired/i.test(rawCombo);
  const isQuotaExceeded =
    /uploadLimitExceeded|quotaExceeded|dailyLimitExceeded|exceeded the number of videos they may upload/i.test(
      rawCombo
    );
  const isTransient =
    !isInvalidGrant &&
    !isQuotaExceeded &&
    ([408, 429, 500, 502, 503, 504].includes(status) ||
      /ETIMEDOUT|ECONNRESET|EAI_AGAIN|ENOTFOUND|socket hang up|EPIPE/i.test(rawCombo));

  const codeLabel = status ? `HTTP ${status}` : reason || "ERR";
  const reasonPart = reason && !description.toLowerCase().includes(reason.toLowerCase()) ? ` (${reason})` : "";
  const message = `${codeLabel}${reasonPart}: ${description}`.slice(0, 320);

  return {
    status,
    reason,
    message,
    isInvalidGrant,
    isQuotaExceeded,
    isTransient,
  };
}

export async function verifyYouTubeAuthLive() {
  const status = checkYouTubeAuthFiles();
  if (!status.ready) {
    return {
      ok: false,
      isInvalidGrant: true,
      isTransient: false,
      message: `YouTube OAuth not configured (client_secret=${status.secretSource}, token=${status.tokenSource}).`,
    };
  }
  const auth = getAuthenticatedClient();
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const tok = await auth.getAccessToken();
      if (tok?.token) return { ok: true, isInvalidGrant: false, isTransient: false, message: "OK" };
    } catch (err) {
      const info = formatGoogleApiError(err);
      if (attempt < 2 && info.isTransient) {
        await new Promise((r) => setTimeout(r, 2500));
        continue;
      }
      return {
        ok: false,
        isInvalidGrant: info.isInvalidGrant,
        isTransient: info.isTransient,
        message: info.message,
      };
    }
  }
  return { ok: false, isInvalidGrant: false, isTransient: false, message: "Empty OAuth access token returned." };
}

/**
 * Attempts automated YouTube OAuth recovery without leaking secret material:
 * 1) Normalizes & forces a clean refresh of primary YOUTUBE_TOKEN_JSON (stripping stale access_token).
 * 2) Fails over to YOUTUBE_TOKEN_JSON_BACKUP if available and valid.
 * 3) Persists the healed token locally for engine_resume and syncs YOUTUBE_TOKEN_JSON via QAB_SECRETS_PAT.
 */
export async function attemptYouTubeTokenSelfHeal({ persistToGithub = true } = {}) {
  const hasBackup = Boolean(String(process.env.YOUTUBE_TOKEN_JSON_BACKUP || "").trim());
  const hasWritePat = hasSecretsWritePermission();

  let secretEntry = null;
  try {
    secretEntry = parseJsonSecret("YOUTUBE_CLIENT_SECRET_JSON", PATHS.clientSecretJson);
  } catch {
    secretEntry = null;
  }
  const creds = secretEntry?.data?.installed || secretEntry?.data?.web;
  if (!creds?.client_id || !creds?.client_secret) {
    return {
      healed: false,
      isInvalidGrant: true,
      hasBackup,
      hasWritePat,
      message: "Missing or invalid YOUTUBE_CLIENT_SECRET_JSON.",
    };
  }

  async function probeAndRefreshToken(rawCandidate) {
    const norm = normalizeOAuthTokenData(rawCandidate);
    if (!norm.ok) {
      return { ok: false, isInvalidGrant: true, isTransient: false, message: norm.reason };
    }
    const data = norm.data;
    const freshCreds = data.refresh_token ? { refresh_token: data.refresh_token } : { ...data };
    const oauth2Client = new google.auth.OAuth2(
      creds.client_id,
      creds.client_secret,
      "http://localhost:3849/oauth2callback"
    );
    oauth2Client.setCredentials(freshCreds);

    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const tok = await oauth2Client.getAccessToken();
        if (tok?.token) {
          const mergedToken = {
            ...data,
            ...oauth2Client.credentials,
            refresh_token: oauth2Client.credentials.refresh_token || data.refresh_token,
          };
          return { ok: true, mergedToken };
        }
      } catch (err) {
        const info = formatGoogleApiError(err);
        if (attempt < 2 && info.isTransient) {
          await new Promise((r) => setTimeout(r, 2500));
          continue;
        }
        return {
          ok: false,
          isInvalidGrant: info.isInvalidGrant,
          isTransient: info.isTransient,
          message: info.message,
        };
      }
    }
    return { ok: false, isInvalidGrant: false, isTransient: false, message: "Empty OAuth access token returned." };
  }

  const primaryCandidate =
    String(process.env.YOUTUBE_TOKEN_JSON || "").trim() ||
    (fs.existsSync(PATHS.youtubeTokenJson) ? fs.readFileSync(PATHS.youtubeTokenJson, "utf8") : "");

  const primaryRes = primaryCandidate
    ? await probeAndRefreshToken(primaryCandidate)
    : { ok: false, isInvalidGrant: true, isTransient: false, message: "Primary YOUTUBE_TOKEN_JSON is missing." };

  if (primaryRes.ok) {
    writeSecretJsonFile(PATHS.youtubeTokenHealedJson, primaryRes.mergedToken);
    if (fs.existsSync(PATHS.youtubeTokenJson)) {
      writeSecretJsonFile(PATHS.youtubeTokenJson, primaryRes.mergedToken);
    }
    const syncRes =
      persistToGithub && hasWritePat
        ? updateGithubActionsSecret("YOUTUBE_TOKEN_JSON", JSON.stringify(primaryRes.mergedToken))
        : null;
    return {
      healed: true,
      mode: "primary_refreshed",
      syncedToGithub: Boolean(syncRes?.ok),
      hasWritePat,
      message: "Refreshed primary YouTube OAuth token cleanly.",
    };
  }

  if (hasBackup) {
    const backupRes = await probeAndRefreshToken(process.env.YOUTUBE_TOKEN_JSON_BACKUP);
    if (backupRes.ok) {
      writeSecretJsonFile(PATHS.youtubeTokenHealedJson, backupRes.mergedToken);
      if (fs.existsSync(PATHS.youtubeTokenJson)) {
        writeSecretJsonFile(PATHS.youtubeTokenJson, backupRes.mergedToken);
      }
      const syncRes =
        persistToGithub && hasWritePat
          ? updateGithubActionsSecret("YOUTUBE_TOKEN_JSON", JSON.stringify(backupRes.mergedToken))
          : null;
      return {
        healed: true,
        mode: "backup_promoted",
        syncedToGithub: Boolean(syncRes?.ok),
        hasWritePat,
        message: "Primary token failed; promoted healthy YOUTUBE_TOKEN_JSON_BACKUP.",
      };
    }
  }

  return {
    healed: false,
    isInvalidGrant: Boolean(primaryRes.isInvalidGrant),
    hasBackup,
    hasWritePat,
    message: primaryRes.message || "YouTube OAuth token refresh failed.",
  };
}

async function waitForYouTubeProcessing(youtube, videoId, maxWaitMs = 120_000) {
  const deadline = Date.now() + maxWaitMs;
  while (Date.now() < deadline) {
    const check = await youtube.videos.list({
      part: ["processingDetails"],
      id: [videoId],
    });
    const status = check.data.items?.[0]?.processingDetails?.processingStatus;
    if (status === "succeeded") {
      return true;
    }
    if (status === "failed" || status === "terminated") {
      return false;
    }
    await new Promise((r) => setTimeout(r, 6000));
  }
  return false;
}

export function sanitizeYouTubeUploadMeta(direction = {}, candidate = {}, { isLongForm = false } = {}) {
  const defaultTitle = isLongForm ? "QAB Documentary" : "QAB Short #shorts";
  const title =
    String(direction.youtubeTitle || "")
      .replace(/[<>]/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 100)
      .trim() || defaultTitle;

  let description = String(direction.youtubeDescription || "")
    .replace(/[<>]/g, "")
    .trim();

  const watchUrl = String(candidate?.watchUrl || candidate?.sourceUrl || "").trim();
  if (candidate?.isCustomYouTubeUrl && watchUrl && !description.includes(watchUrl)) {
    const channelName = String(
      candidate?.sourceChannelName || candidate?.streamerName || "Original Creator"
    ).trim();
    const noun = candidate?.isMovieOrLongForm ? "Movie" : "Video";
    description = `🎬 Watch the Full ${noun} on ${channelName}: ${watchUrl}\n\n${description}`.trim();
  }
  description = description.slice(0, 4900);

  const rawTags = Array.isArray(direction.tags) ? direction.tags : [];
  const tags = [];
  const seen = new Set();
  let totalChars = 0;
  for (const t of rawTags) {
    const clean = String(t || "")
      .replace(/[<>]/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 60);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    const addedLen = clean.length + (tags.length > 0 ? 1 : 0);
    if (totalChars + addedLen > 460) break;
    seen.add(key);
    tags.push(clean);
    totalChars += addedLen;
  }

  return { title, description, tags };
}

/**
 * Generates an engaging pinned-style first comment (plus clickable source link for custom URLs).
 */
export function buildEngagementComment(direction = {}, candidate = {}, { isLongForm = false } = {}) {
  const customComment = String(direction?.pinnedComment || "").trim();
  const watchUrl = String(candidate?.watchUrl || candidate?.sourceUrl || "").trim();
  const channelName = String(
    candidate?.sourceChannelName || candidate?.streamerName || "Original Creator"
  ).trim();
  const noun = candidate?.isMovieOrLongForm ? "movie" : "video";

  if (candidate?.isCustomYouTubeUrl && watchUrl) {
    const prompt =
      customComment || "What was the wildest part of this clip? Drop it below 👇";
    return `🎬 Watch the full ${noun} on ${channelName}: ${watchUrl}\n\n${prompt}`.slice(0, 1800);
  }

  if (customComment) return customComment.slice(0, 1800);

  if (isLongForm) {
    return "What part of this documentary surprised you most? Drop your thoughts below 👇";
  }

  const subject = String(
    candidate?.streamerName ||
      candidate?.subjects?.[0]?.name ||
      direction?.primarySubject ||
      ""
  )
    .replace(/@/g, "")
    .trim();

  if (subject && subject.toLowerCase() !== "world news" && subject.length <= 42) {
    return `What's your honest take on ${subject}? Drop your thoughts below 👇`;
  }
  return "W or L? Drop your honest take in the comments 👇";
}

export async function uploadShortToYouTube({
  projectId,
  videoPath,
  thumbnailPath,
  candidate,
  direction,
  formatLabel = "Short (9:16)",
  isLongForm = false,
  categoryIdOverride = "",
  extraClipIds = [],
  extraClips = [],
}) {
  const status = checkYouTubeAuthFiles();
  if (!status.ready) {
    throw new Error(
      `YouTube OAuth not configured (client_secret=${status.secretSource}, token=${status.tokenSource}). See automation/CLOUD_GITHUB_SETUP.md or automation/SETUP_GUIDE.md.`
    );
  }

  const auth = getAuthenticatedClient();
  const youtube = google.youtube({ version: "v3", auth });

  const privacyStatus = process.env.YOUTUBE_PRIVACY_STATUS?.trim() || "public";
  const categoryId =
    String(categoryIdOverride || "").trim() ||
    (isLongForm ? "27" : process.env.YOUTUBE_CATEGORY_ID?.trim() || "24");
  const safeMeta = sanitizeYouTubeUploadMeta(direction, candidate, { isLongForm });

  console.log(`[UPLOAD] Uploading ${path.basename(videoPath)} (requested: ${privacyStatus})...`);
  let res = null;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      res = await youtube.videos.insert({
        part: ["snippet", "status"],
        requestBody: {
          snippet: {
            title: safeMeta.title,
            description: safeMeta.description,
            tags: safeMeta.tags,
            categoryId,
          },
          status: {
            privacyStatus,
            selfDeclaredMadeForKids: false,
          },
        },
        media: {
          body: fs.createReadStream(videoPath),
        },
      });
      break;
    } catch (uploadErr) {
      const info = formatGoogleApiError(uploadErr);
      if (attempt < 3 && info.isTransient) {
        const waitMs = attempt * 4000;
        console.warn(`[UPLOAD] Transient upload error on attempt ${attempt}/3 (${info.message}); retrying in ${waitMs / 1000}s...`);
        await new Promise((r) => setTimeout(r, waitMs));
        continue;
      }
      if (info.isInvalidGrant) {
        throw new Error(`[UPLOAD] YouTube OAuth invalid_grant (${info.message})`);
      }
      if (info.isQuotaExceeded) {
        throw new Error(`[UPLOAD] YouTube daily upload/quota limit reached (YOUTUBE_QUOTA_EXCEEDED: ${info.message})`);
      }
      throw new Error(`[UPLOAD] YouTube upload failed (${info.message})`);
    }
  }

  const videoId = res.data.id;
  const actualPrivacy = res.data.status?.privacyStatus || privacyStatus;
  const youtubeUrl = isLongForm
    ? `https://www.youtube.com/watch?v=${videoId}`
    : `https://www.youtube.com/shorts/${videoId}`;
  console.log(`[UPLOAD] Published! ${youtubeUrl} (actual YouTube privacy: ${actualPrivacy})`);
  if (privacyStatus === "public" && actualPrivacy !== "public") {
    console.warn(
      "[UPLOAD] NOTE: Google locked this upload to '" +
        actualPrivacy +
        "' because your Google Cloud OAuth app is unverified. Submit OAuth verification at https://console.cloud.google.com/auth/verification to unlock instant public uploads."
    );
  }

  if (process.env.ENABLE_AUTO_COMMENT !== "false" && actualPrivacy === "public") {
    try {
      const commentText = buildEngagementComment(direction, candidate, { isLongForm });
      if (commentText) {
        await youtube.commentThreads.insert({
          part: ["snippet"],
          requestBody: {
            snippet: {
              videoId,
              topLevelComment: {
                snippet: {
                  textOriginal: commentText,
                },
              },
            },
          },
        });
        console.log(`[UPLOAD] Auto-posted engagement comment on ${isLongForm ? "Video" : "Short"}!`);
      }
    } catch (err) {
      const msg = String(err?.message || err || "");
      if (/403|insufficient|scope|permission|forbidden/i.test(msg)) {
        console.warn(
          "[UPLOAD] Auto-comment skipped (OAuth token needs youtube.force-ssl scope — re-run `npm run auth:youtube` when convenient)."
        );
      } else {
        console.warn(`[UPLOAD] Auto-comment skipped (${msg}).`);
      }
    }
  }

  const thumbDimLabel = isLongForm ? "1280x720 documentary" : "1080x1920 Shorts";
  if (thumbnailPath && fs.existsSync(thumbnailPath)) {
    try {
      const thumbSizeBytes = fs.statSync(thumbnailPath).size;
      if (thumbSizeBytes > 2 * 1024 * 1024) {
        console.warn(
          `[UPLOAD] Custom thumbnail skipped (${(thumbSizeBytes / (1024 * 1024)).toFixed(2)} MB exceeds YouTube's 2 MB limit).`
        );
      } else {
        console.log(`[UPLOAD] Waiting for YouTube processing before setting ${thumbDimLabel} thumbnail...`);
        const ready = await waitForYouTubeProcessing(youtube, videoId);
        if (ready) {
          await youtube.thumbnails.set({
            videoId,
            media: {
              mimeType: "image/jpeg",
              body: fs.createReadStream(thumbnailPath),
            },
          });
          console.log(`[UPLOAD] Custom ${thumbDimLabel} thumbnail applied!`);
        } else {
          console.warn("[UPLOAD] YouTube processing timed out before thumbnail upload; video is uploaded.");
        }
      }
    } catch (err) {
      console.warn(
        `[UPLOAD] Custom thumbnail upload skipped (${err.message}). If phone verification is required, verify @qabid1 at https://www.youtube.com/verify.`
      );
    }
  }

  appendCalendarRow({
    Project_ID: projectId,
    Format: formatLabel,
    Streamer: candidate.streamerName,
    Title_Hook: direction.hookHeadline,
    Status: `PUBLISHED_${actualPrivacy.toUpperCase()}`,
    Permission_Cleared: "YES",
    Transformative_Check: "YES",
    Publish_Date: new Date().toISOString().slice(0, 10),
    YouTube_URL: youtubeUrl,
    Viewed_Pct: "",
    Avg_View_Duration: "",
    Notes: `${formatLabel} (${candidate.platform})`,
  });

  recordProcessedClip({
    clipId: candidate.clipId,
    projectId,
    youtubeUrl,
    status: "PUBLISHED",
    streamerName: candidate.streamerName,
    sourceUrl: candidate.sourceUrl || "",
    videoId: candidate.videoId || "",
    vodOffset: typeof candidate.vodOffset === "number" ? candidate.vodOffset : null,
    titleKey: candidate.titleKey || "",
    title: candidate.title || "",
  });

  const recordedExtras = new Set([candidate.clipId]);
  for (const extra of extraClips || []) {
    if (extra?.clipId && !recordedExtras.has(extra.clipId)) {
      recordedExtras.add(extra.clipId);
      recordProcessedClip({
        clipId: extra.clipId,
        projectId,
        youtubeUrl,
        status: "PUBLISHED",
        streamerName: extra.streamerName || candidate.streamerName,
        sourceUrl: extra.sourceUrl || "",
        videoId: extra.videoId || "",
        vodOffset: typeof extra.vodOffset === "number" ? extra.vodOffset : null,
        titleKey: extra.titleKey || "",
        title: extra.title || "",
      });
    }
  }

  for (const extraId of extraClipIds) {
    if (extraId && !recordedExtras.has(extraId)) {
      recordedExtras.add(extraId);
      recordProcessedClip({
        clipId: extraId,
        projectId,
        youtubeUrl,
        status: "PUBLISHED",
        streamerName: candidate.streamerName,
      });
    }
  }

  return { videoId, youtubeUrl, privacyStatus: actualPrivacy };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain && process.argv.includes("--check-auth")) {
  const status = checkYouTubeAuthFiles();
  console.log("");
  console.log(`[UPLOAD CHECK] client_secret : ${status.secretSource}`);
  console.log(`[UPLOAD CHECK] youtube-token : ${status.tokenSource}`);
  console.log(`[UPLOAD CHECK] Privacy mode  : ${process.env.YOUTUBE_PRIVACY_STATUS || "public"}`);
  if (!status.ready) {
    console.log("");
    console.log("See automation/CLOUD_GITHUB_SETUP.md (GitHub Actions) or automation/SETUP_GUIDE.md (local).");
  }
}
