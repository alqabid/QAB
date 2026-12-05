import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  PATHS,
  commandExists,
  isPermissionCleared,
  loadPermissions,
  loadProcessedClips,
  loadProposals,
  runCommand,
  toKebab,
  ytDlpCmd,
} from "./lib/env.mjs";
import { buildSeenTracker, normalizeTitleKey } from "./lib/curation.mjs";
import { isSameStreamer, normalizeStreamerKey } from "./authenticity.mjs";

export async function getTwitchAppToken(clientId, clientSecret) {
  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    grant_type: "client_credentials",
  });
  const res = await fetch("https://id.twitch.tv/oauth2/token", {
    method: "POST",
    body,
  });
  if (!res.ok) {
    throw new Error(`Twitch OAuth token error (${res.status}): ${await res.text()}`);
  }
  const data = await res.json();
  return data.access_token;
}

async function fetchTwitchGamesMap(gameIds, headers) {
  const uniqueIds = Array.from(
    new Set(
      (gameIds || [])
        .map((id) => String(id || "").trim())
        .filter((id) => id && id !== "0")
    )
  );
  const gamesMap = new Map();
  for (let i = 0; i < uniqueIds.length; i += 100) {
    const chunk = uniqueIds.slice(i, i + 100);
    const qs = chunk.map((id) => `id=${encodeURIComponent(id)}`).join("&");
    try {
      const res = await fetch(`https://api.twitch.tv/helix/games?${qs}`, { headers });
      if (!res.ok) continue;
      const data = await res.json();
      for (const g of data.data || []) {
        gamesMap.set(String(g.id), {
          gameName: g.name || "",
          gameBoxArtUrl: String(g.box_art_url || "")
            .replace("{width}", "1080")
            .replace("{height}", "1440"),
        });
      }
    } catch {
      // Non-fatal if Twitch games lookup fails
    }
  }
  return gamesMap;
}

async function scoutTwitchForStreamer(
  streamerRow,
  token,
  clientId,
  seenTracker,
  options = {}
) {
  const {
    lookbacksHours = [48, 168, 720],
    allowProcessed = false,
    includeAllTime = false,
  } = options;

  const handle = streamerRow.Channel_Handle_Or_URL.replace(/^@/, "")
    .replace(/^https?:\/\/(www\.)?twitch\.tv\//i, "")
    .split("/")[0]
    .trim();

  if (!handle) return [];

  const headers = {
    "Client-Id": clientId,
    Authorization: `Bearer ${token}`,
  };

  const userRes = await fetch(
    `https://api.twitch.tv/helix/users?login=${encodeURIComponent(handle)}`,
    { headers }
  );
  if (!userRes.ok) return [];
  const userData = await userRes.json();
  const userObj = userData.data?.[0];
  const userId = userObj?.id;
  const streamerAvatarUrl = userObj?.profile_image_url || "";
  if (!userId) return [];

  const mapTwitchClip = (c) => ({
    clipId: `twitch:${c.id}`,
    sourceType: "url",
    sourceUrl: c.url,
    videoId: c.video_id || "",
    vodOffset: typeof c.vod_offset === "number" ? c.vod_offset : null,
    createdAt: c.created_at || "",
    gameId: c.game_id || "",
    titleKey: normalizeTitleKey(streamerRow.Streamer_Name, c.title),
    streamerName: streamerRow.Streamer_Name,
    streamerHandle: `@${handle.toUpperCase()}`,
    platform: "TWITCH",
    title: c.title,
    viewCount: c.view_count,
    durationSec: c.duration,
    thumbnailUrl: c.thumbnail_url || "",
    streamerAvatarUrl,
    policyStatus: streamerRow.Policy_Status,
    permissionProofUrl: streamerRow.Permission_Proof_URL,
    templateHint: "split",
  });

  const collectedById = new Map();
  for (const hoursBack of lookbacksHours) {
    const startedAt = new Date(Date.now() - hoursBack * 3600 * 1000).toISOString();
    const clipsRes = await fetch(
      `https://api.twitch.tv/helix/clips?broadcaster_id=${userId}&started_at=${encodeURIComponent(
        startedAt
      )}&first=20`,
      { headers }
    );
    if (!clipsRes.ok) continue;
    const clipsData = await clipsRes.json();
    const fresh = (clipsData.data || [])
      .filter((c) => c.duration >= 12 && c.duration <= 60)
      .map(mapTwitchClip)
      .filter((cand) => allowProcessed || !seenTracker.has(cand));

    for (const cand of fresh) {
      if (!collectedById.has(cand.clipId)) {
        collectedById.set(cand.clipId, cand);
      }
    }
    if (collectedById.size >= 4) break;
  }

  if (collectedById.size === 0 && includeAllTime) {
    const clipsRes = await fetch(
      `https://api.twitch.tv/helix/clips?broadcaster_id=${userId}&first=20`,
      { headers }
    );
    if (clipsRes.ok) {
      const clipsData = await clipsRes.json();
      const freshAllTime = (clipsData.data || [])
        .filter((c) => c.duration >= 12 && c.duration <= 60)
        .map(mapTwitchClip)
        .filter((cand) => allowProcessed || !seenTracker.has(cand));
      for (const cand of freshAllTime) {
        if (!collectedById.has(cand.clipId)) {
          collectedById.set(cand.clipId, cand);
        }
      }
    }
  }

  const items = Array.from(collectedById.values());
  if (items.length > 0) {
    const gamesMap = await fetchTwitchGamesMap(
      items.map((c) => c.gameId),
      headers
    );
    for (const c of items) {
      const g = c.gameId ? gamesMap.get(String(c.gameId)) : null;
      c.gameName = g?.gameName || "";
      c.gameBoxArtUrl = g?.gameBoxArtUrl || "";
    }
  }
  return items;
}

async function queryYtDlpPlaylist(targetQueryOrUrl, limit = 6) {
  try {
    const { stdout } = await runCommand(
      ytDlpCmd,
      ["--flat-playlist", "--dump-json", "--playlist-end", String(limit), targetQueryOrUrl],
      { capture: true }
    );
    return stdout
      .split(/\r?\n/)
      .filter(Boolean)
      .map((line) => {
        try {
          return JSON.parse(line);
        } catch {
          return null;
        }
      })
      .filter(Boolean);
  } catch {
    return [];
  }
}

async function scoutYouTubeForStreamer(streamerRow, seenTracker) {
  if (!commandExists(ytDlpCmd)) {
    return [];
  }

  const scoutOverride = streamerRow.YouTube_Scout_URL?.trim();
  const raw = streamerRow.Channel_Handle_Or_URL.trim();
  const directUrl = scoutOverride
    ? scoutOverride
    : raw.startsWith("http")
      ? raw
      : `https://www.youtube.com/@${raw.replace(/^@/, "")}/shorts`;

  const mapYtItem = (item) => ({
    clipId: `youtube:${item.id}`,
    sourceType: "url",
    sourceUrl: item.url?.startsWith("http")
      ? item.url
      : `https://www.youtube.com/watch?v=${item.id}`,
    videoId: item.id || "",
    vodOffset: null,
    titleKey: normalizeTitleKey(streamerRow.Streamer_Name, item.title || ""),
    streamerName: streamerRow.Streamer_Name,
    streamerHandle: `@${streamerRow.Streamer_Name.replace(/[^a-zA-Z0-9]/g, "").toUpperCase()}`,
    platform: "YOUTUBE",
    title: item.title || `${streamerRow.Streamer_Name} viral moment`,
    viewCount: item.view_count || 0,
    durationSec: item.duration || 30,
    thumbnailUrl: item.thumbnail || (item.id ? `https://i.ytimg.com/vi/${item.id}/hqdefault.jpg` : ""),
    policyStatus: streamerRow.Policy_Status,
    permissionProofUrl: streamerRow.Permission_Proof_URL,
    templateHint: "irl",
  });

  try {
    let items = await queryYtDlpPlaylist(directUrl, 6);
    let usable = items
      .filter(
        (item) =>
          item.id &&
          (!item.duration || (item.duration >= 10 && item.duration <= 60))
      )
      .map(mapYtItem)
      .filter((cand) => !seenTracker.has(cand));

    if (usable.length === 0) {
      const searchQuery = `ytsearch5:${streamerRow.Streamer_Name} stream funny clip`;
      const searchItems = await queryYtDlpPlaylist(searchQuery, 5);
      usable = searchItems
        .filter(
          (item) =>
            item.id &&
            typeof item.duration === "number" &&
            item.duration >= 12 &&
            item.duration <= 60
        )
        .map(mapYtItem)
        .filter((cand) => !seenTracker.has(cand));
    }

    return usable;
  } catch (err) {
    console.warn(`YouTube scout failed for ${streamerRow.Streamer_Name}:`, err.message);
    return [];
  }
}

function deduplicateAndInterleave(rawCandidates) {
  const sorted = [...rawCandidates].sort((a, b) => (b.viewCount || 0) - (a.viewCount || 0));
  const batchTracker = buildSeenTracker([], []);
  const deduped = [];

  for (const cand of sorted) {
    if (batchTracker.has(cand)) continue;
    batchTracker.add(cand);
    deduped.push(cand);
  }

  // Interleave round-robin by streamer so comparisons & clips see diverse streamers first
  const byStreamer = new Map();
  for (const cand of deduped) {
    const key = normalizeStreamerKey(cand.streamerName) || toKebab(cand.streamerName) || cand.clipId;
    if (!byStreamer.has(key)) byStreamer.set(key, []);
    byStreamer.get(key).push(cand);
  }

  const queues = Array.from(byStreamer.values());
  const interleaved = [];
  let round = 0;
  while (true) {
    let pushedInRound = false;
    for (const q of queues) {
      if (round < q.length) {
        interleaved.push(q[round]);
        pushedInRound = true;
      }
    }
    if (!pushedInRound) break;
    round++;
  }
  return interleaved;
}

export function parseTargetStreamers(raw) {
  if (Array.isArray(raw)) {
    return raw.map((s) => String(s || "").trim()).filter(Boolean);
  }
  return String(raw || "")
    .split(/[,|]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function normalizeHandleToken(v) {
  return String(v || "")
    .trim()
    .replace(/^@+/, "")
    .replace(/^https?:\/\/(?:www\.)?(?:twitch\.tv|youtube\.com|kick\.com)\/@?/i, "")
    .split(/[/?#]/)[0]
    .toLowerCase();
}

export function matchesTargetStreamer(rowOrName, targets = []) {
  if (!targets || targets.length === 0) return true;
  const name =
    typeof rowOrName === "string"
      ? rowOrName
      : rowOrName?.Streamer_Name || rowOrName?.streamerName || "";
  const handle =
    typeof rowOrName === "string"
      ? ""
      : rowOrName?.Channel_Handle_Or_URL || rowOrName?.streamerHandle || "";
  const handleNorm = normalizeHandleToken(handle);
  const nameSlug = toKebab(name);

  return targets.some((t) => {
    if (isSameStreamer(name, t)) return true;
    const tNorm = normalizeHandleToken(t);
    if (handleNorm && tNorm && handleNorm === tNorm) return true;
    const tSlug = toKebab(t.replace(/^@+/, ""));
    return Boolean(tSlug && nameSlug && nameSlug === tSlug);
  });
}

export async function findClipCandidates({ targetStreamers = [] } = {}) {
  const targets = parseTargetStreamers(targetStreamers);
  if (targets.length > 0) {
    console.log(`[SCOUT] Filtering clips for requested streamer(s): ${targets.join(", ")}`);
  }
  const permissions = loadPermissions();
  const permBySlug = new Map(
    permissions.map((row) => [toKebab(row.Streamer_Name), row])
  );
  const seenTracker = buildSeenTracker(loadProcessedClips(), loadProposals());
  const rawCandidates = [];

  // 1. Explicit queue in _queue/jobs.json
  if (fs.existsSync(PATHS.queueJobsJson)) {
    try {
      const jobs = JSON.parse(fs.readFileSync(PATHS.queueJobsJson, "utf8"));
      for (const job of jobs) {
        const permRow = permBySlug.get(toKebab(job.streamerName || ""));
        const policyStatus = permRow?.Policy_Status || "NEEDS_VERIFICATION";
        if (!isPermissionCleared(policyStatus)) {
          console.log(
            `[SCOUT] Skipping queued job for "${job.streamerName}": Policy_Status is "${policyStatus}".`
          );
          continue;
        }
        const cand = {
          clipId: job.clipId || `queue:${job.sourceUrl || job.filePath}`,
          sourceType: job.filePath ? "file" : "url",
          sourceUrl: job.sourceUrl || "",
          filePath: job.filePath ? path.resolve(PATHS.workspace, job.filePath) : "",
          videoId: job.videoId || "",
          vodOffset: typeof job.vodOffset === "number" ? job.vodOffset : null,
          titleKey: normalizeTitleKey(permRow.Streamer_Name, job.title || "VIRAL STREAM MOMENT"),
          streamerName: permRow.Streamer_Name,
          streamerHandle: `@${toKebab(permRow.Streamer_Name).replace(/-/g, "").toUpperCase()}`,
          platform: String(job.platform || permRow.Primary_Platform || "TWITCH").toUpperCase(),
          title: job.title || "VIRAL STREAM MOMENT",
          viewCount: 999999,
          policyStatus,
          permissionProofUrl: permRow.Permission_Proof_URL,
          templateHint: job.template || "split",
        };
        if (seenTracker.has(cand)) continue;
        rawCandidates.push(cand);
      }
    } catch (err) {
      console.warn("[SCOUT] Could not parse _queue/jobs.json:", err.message);
    }
  }

  // 2. Local video files dropped in _queue/inbox/<streamer>__<slug>.mp4
  if (fs.existsSync(PATHS.queueInboxDir)) {
    const files = fs
      .readdirSync(PATHS.queueInboxDir)
      .filter((f) => /\.(mp4|mov|mkv|webm)$/i.test(f));
    for (const file of files) {
      const base = file.replace(/\.[^.]+$/, "");
      const [rawStreamer, ...slugParts] = base.split("__");
      const permRow = permBySlug.get(toKebab(rawStreamer));
      if (!permRow || !isPermissionCleared(permRow.Policy_Status)) {
        console.log(
          `[SCOUT] Skipping inbox file "${file}": rename as <streamer>__<slug>.mp4 and clear streamer in _ops/streamer-permissions.csv.`
        );
        continue;
      }
      const title = slugParts.join(" ").replace(/-/g, " ") || `${permRow.Streamer_Name} clip`;
      const cand = {
        clipId: `inbox:${file}`,
        sourceType: "file",
        filePath: path.join(PATHS.queueInboxDir, file),
        sourceUrl: "",
        videoId: "",
        vodOffset: null,
        titleKey: normalizeTitleKey(permRow.Streamer_Name, title),
        streamerName: permRow.Streamer_Name,
        streamerHandle: `@${toKebab(permRow.Streamer_Name).replace(/-/g, "").toUpperCase()}`,
        platform: String(permRow.Primary_Platform || "TWITCH").toUpperCase(),
        title,
        viewCount: 500000,
        policyStatus: permRow.Policy_Status,
        permissionProofUrl: permRow.Permission_Proof_URL,
        templateHint: "split",
      };
      if (seenTracker.has(cand)) continue;
      rawCandidates.push(cand);
    }
  }

  // 3. Auto-scout cleared streamers across Twitch / YouTube
  let clearedStreamers = permissions.filter((row) =>
    isPermissionCleared(row.Policy_Status)
  );

  if (targets.length > 0) {
    const matchedRows = clearedStreamers.filter((row) =>
      matchesTargetStreamer(row, targets)
    );
    const customRows = [];
    for (const t of targets) {
      if (matchedRows.some((r) => matchesTargetStreamer(r, [t]))) continue;
      const cleanHandle = normalizeHandleToken(t);
      if (!cleanHandle) continue;
      const displayName = t.replace(/^@+/, "").trim();
      customRows.push({
        Streamer_Name: displayName,
        Primary_Platform: "TWITCH",
        Other_Platforms: "YOUTUBE",
        Channel_Handle_Or_URL: `@${cleanHandle}`,
        Policy_Status: "OPEN_WITH_CREDIT",
        Permission_Proof_URL: "User-selected streamer",
        YouTube_Scout_URL: `https://www.youtube.com/@${cleanHandle}/shorts`,
      });
    }
    clearedStreamers = [...matchedRows, ...customRows];
    for (let i = rawCandidates.length - 1; i >= 0; i--) {
      if (!matchesTargetStreamer(rawCandidates[i], targets)) {
        rawCandidates.splice(i, 1);
      }
    }
  }

  if (clearedStreamers.length === 0) {
    return {
      candidates: deduplicateAndInterleave(rawCandidates),
      clearedCount: 0,
      totalStreamers: permissions.length,
    };
  }

  const twitchClientId = process.env.TWITCH_CLIENT_ID?.trim();
  const twitchClientSecret = process.env.TWITCH_CLIENT_SECRET?.trim();
  let twitchToken = null;

  if (twitchClientId && twitchClientSecret) {
    try {
      twitchToken = await getTwitchAppToken(twitchClientId, twitchClientSecret);
    } catch (err) {
      console.warn("[SCOUT] Twitch auth skipped:", err.message);
    }
  }

  const skipYouTubeInCloud =
    Boolean(twitchToken) &&
    (process.env.GITHUB_ACTIONS === "true" ||
      String(process.env.SKIP_YOUTUBE_SCOUT || "").toLowerCase() === "true");

  if (skipYouTubeInCloud) {
    console.log(
      "[SCOUT] Cloud mode active with Twitch API credentials — prioritizing official Twitch Helix clips and skipping YouTube downloads."
    );
  }

  for (const row of clearedStreamers) {
    const primary = String(row.Primary_Platform || "").toUpperCase();
    const other = String(row.Other_Platforms || "").toUpperCase();
    const hasTwitch = primary === "TWITCH" || other.includes("TWITCH");
    let streamerHits = 0;
    if (hasTwitch && twitchToken) {
      const twitchClips = await scoutTwitchForStreamer(
        row,
        twitchToken,
        twitchClientId,
        seenTracker,
        targets.length > 0 ? { includeAllTime: true } : {}
      );
      streamerHits += twitchClips.length;
      rawCandidates.push(...twitchClips);
    }
    if (
      (!skipYouTubeInCloud || (targets.length > 0 && streamerHits === 0)) &&
      (primary === "YOUTUBE" || other.includes("YOUTUBE"))
    ) {
      const ytClips = await scoutYouTubeForStreamer(row, seenTracker);
      rawCandidates.push(...ytClips);
    }
  }

  const candidates = deduplicateAndInterleave(rawCandidates);
  return {
    candidates,
    clearedCount: clearedStreamers.length,
    totalStreamers: permissions.length,
  };
}

export async function findAuthenticBrollForStreamer(streamerName) {
  const permissions = loadPermissions();
  const row = permissions.find((r) => isSameStreamer(r.Streamer_Name, streamerName));
  if (!row || !isPermissionCleared(row.Policy_Status)) {
    return [];
  }

  const twitchClientId = process.env.TWITCH_CLIENT_ID?.trim();
  const twitchClientSecret = process.env.TWITCH_CLIENT_SECRET?.trim();
  const other = String(row.Other_Platforms || "").toUpperCase();
  const primary = String(row.Primary_Platform || "").toUpperCase();

  if (twitchClientId && twitchClientSecret && (primary === "TWITCH" || other.includes("TWITCH"))) {
    try {
      const twitchToken = await getTwitchAppToken(twitchClientId, twitchClientSecret);
      const emptyTracker = buildSeenTracker([], []);
      const clips = await scoutTwitchForStreamer(row, twitchToken, twitchClientId, emptyTracker, {
        lookbacksHours: [168, 720],
        allowProcessed: true,
        includeAllTime: true,
      });
      if (clips.length > 0) {
        return clips.slice(0, 2);
      }
    } catch (err) {
      console.warn(`[SCOUT] Authentic B-roll Twitch lookup failed for ${streamerName}:`, err.message);
    }
  }

  if (process.env.GITHUB_ACTIONS !== "true" && (primary === "YOUTUBE" || other.includes("YOUTUBE"))) {
    const emptyTracker = buildSeenTracker([], []);
    const ytClips = await scoutYouTubeForStreamer(row, emptyTracker);
    if (ytClips.length > 0) {
      return ytClips.slice(0, 2);
    }
  }

  return [];
}

export async function downloadClipToPath(candidate, destMp4Path) {
  if (candidate.sourceType === "file" && candidate.filePath) {
    fs.copyFileSync(candidate.filePath, destMp4Path);
    return destMp4Path;
  }

  if (!commandExists(ytDlpCmd)) {
    throw new Error(`yt-dlp not found (${ytDlpCmd})`);
  }

  await runCommand(ytDlpCmd, [
    "-f",
    "bestvideo[ext=mp4]+bestaudio[ext=m4a]/best[ext=mp4]/best",
    "--merge-output-format",
    "mp4",
    "--no-playlist",
    "-o",
    destMp4Path,
    candidate.sourceUrl,
  ]);
  return destMp4Path;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const result = await findClipCandidates();
  console.log("");
  console.log(
    `[SCOUT] Cleared streamers: ${result.clearedCount}/${result.totalStreamers} | Candidate clips ready: ${result.candidates.length}`
  );
  if (result.clearedCount === 0) {
    console.log(
      "[SCOUT] No streamers are marked as cleared yet in _ops/streamer-permissions.csv."
    );
    console.log(
      "        Change Policy_Status from NEEDS_VERIFICATION to OPEN_WITH_CREDIT / WRITTEN_PERMISSION / LICENSED_PROGRAM once verified."
    );
  } else {
    for (const c of result.candidates.slice(0, 5)) {
      console.log(`  - [${c.platform}] ${c.streamerName}: "${c.title}" (${c.sourceUrl || c.filePath})`);
    }
  }
}
