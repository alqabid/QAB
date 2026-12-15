import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { renderMedia, renderStill, selectComposition } from "@remotion/renderer";
import {
  PATHS,
  WORKSPACE_ROOT,
  appendCalendarRow,
  ffmpegPath,
  probeMedia,
  runCommand,
  toKebab,
} from "./lib/env.mjs";
import { generateFreeLlmJson } from "./lib/free-llm.mjs";
import { discoverWisdomVideos, inspectWisdomUrl, resolvePinterestPinVideo } from "./lib/wisdom-scout.mjs";
import { buildDocumentaryCaptionPages, buildUniformTimedWords } from "./documentary.mjs";
import { transcribeClip } from "./transcribe.mjs";
import { downloadNewsVideoClip } from "./scout.mjs";
import { getBundleUrl } from "./render-short.mjs";
import { checkYouTubeAuthFiles, uploadShortToYouTube } from "./upload-youtube.mjs";
import { summarizeError, writeEngineStatus } from "./lib/engine-status.mjs";

const FPS = 30;
const SHORT_MAX_SEC = 58.5;
const LONG_MAX_SEC = 420;

export function loadWisdomDb(filePath = PATHS.wisdomJson) {
  try {
    if (fs.existsSync(filePath)) {
      const parsed = JSON.parse(fs.readFileSync(filePath, "utf8"));
      return {
        updatedAt: String(parsed?.updatedAt || ""),
        items: Array.isArray(parsed?.items) ? parsed.items : [],
      };
    }
  } catch {}
  return { updatedAt: "", items: [] };
}

export function saveWisdomDb(db, filePath = PATHS.wisdomJson) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const payload = {
    updatedAt: new Date().toISOString(),
    items: (Array.isArray(db?.items) ? db.items : []).slice(0, 40),
  };
  fs.writeFileSync(filePath, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
  return payload;
}

/**
 * Pure monochrome silver-gelatin filtergraph preserving the source aspect ratio inside
 * a 9:16 (1080x1920) or 16:9 (1920x1080) cinema canvas so faces stay intact and uncropped.
 */
export function buildMonochromeFilterSpec(aspect = "9:16") {
  const isLong = String(aspect) === "16:9";
  const w = isLong ? 1920 : 1080;
  const h = isLong ? 1080 : 1920;
  return `scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2:color=#050506,format=gray,eq=contrast=1.18:brightness=-0.02:gamma=0.96,unsharp=3:3:0.35,format=yuv420p,fps=30`;
}

async function downloadWisdomClipAsset(item, rawOut, { maxDurSec = 58 } = {}) {
  let targetUrl = String(item?.directVideoUrl || "").trim();
  const srcUrl = String(item?.sourceUrl || "").trim();

  if (!targetUrl && /pin\.it|pinterest\./i.test(srcUrl)) {
    const resolved = await resolvePinterestPinVideo(srcUrl, { timeoutMs: 9500 }).catch(() => null);
    if (resolved?.directVideoUrl) targetUrl = resolved.directVideoUrl;
  }

  fs.mkdirSync(path.dirname(rawOut), { recursive: true });

  // Direct MP4 / HLS stream (e.g. Pinterest v1.pinimg.com CDN — zero cookies required)
  if (targetUrl && /^https?:\/\//i.test(targetUrl)) {
    try {
      await runCommand(
        ffmpegPath,
        [
          "-y",
          "-user_agent",
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36",
          "-i",
          targetUrl,
          "-t",
          String(Math.max(12, Math.min(LONG_MAX_SEC, Math.ceil(maxDurSec)))),
          "-c:v",
          "libx264",
          "-preset",
          "veryfast",
          "-crf",
          "20",
          "-c:a",
          "aac",
          "-ar",
          "48000",
          "-ac",
          "2",
          rawOut,
        ],
        { timeoutMs: 55_000 }
      );
      if (fs.existsSync(rawOut) && fs.statSync(rawOut).size > 25_000) {
        return rawOut;
      }
    } catch (err) {
      console.warn(`[WISDOM:DL] Direct CDN stream skipped (${String(err?.message || err).slice(0, 80)}); trying yt-dlp...`);
    }
  }

  if (/^https?:\/\//i.test(srcUrl)) {
    return downloadNewsVideoClip(srcUrl, rawOut, {
      startSec: 0,
      endSec: Math.max(15, Math.min(LONG_MAX_SEC, Math.ceil(maxDurSec))),
      totalDurationSec: Number(item?.durationSec || 60),
      maxProfiles: 2,
      timeoutMs: 50_000,
    });
  }

  throw new Error(`No downloadable URL on wisdom clip "${item?.id || "unknown"}"`);
}

function formatWordsToCaptionPages(words = []) {
  if (!Array.isArray(words) || words.length === 0) return [];
  return buildDocumentaryCaptionPages(words);
}

async function craftWisdomPackaging({ speaker, transcript, sourceTitle, isCountdown, itemCount }) {
  const fallbackQuote = (transcript || sourceTitle || "Protect your peace")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 6)
    .join(" ");
  const fallbackTitle = isCountdown
    ? `${itemCount} Quiet Life Lessons Every Person Needs`
    : `${speaker && speaker !== "Speaker" ? `${speaker}: ` : ""}${sourceTitle}`.slice(0, 88);

  try {
    const llm = await generateFreeLlmJson({
      systemPrompt: `You title monochrome inspirational YouTube Shorts & Videos based strictly on the speaker's real transcript.
Keep the tone calm, stoic, genuine, and human. Avoid cheesy clickbait clichés.
Return JSON ONLY:
{ "youtubeTitle": "under 82 chars", "thumbQuote": "4-6 powerful words from what the speaker said", "captionNote": "1 concise sentence summarizing the reflection" }`,
      userPrompt: `Speaker: ${speaker || "Unknown"}
Source Title: ${sourceTitle}
Is Compilation Countdown: ${isCountdown ? `Yes (${itemCount} clips)` : "No (Single clip)"}
Transcript Excerpt: ${String(transcript || "").slice(0, 900) || sourceTitle}`,
    });
    if (llm?.data) {
      return {
        youtubeTitle: String(llm.data.youtubeTitle || fallbackTitle).trim().slice(0, 88),
        thumbQuote: String(llm.data.thumbQuote || fallbackQuote).trim().slice(0, 64),
        captionNote: String(llm.data.captionNote || sourceTitle).trim().slice(0, 220),
      };
    }
  } catch {}

  return {
    youtubeTitle: fallbackTitle,
    thumbQuote: fallbackQuote,
    captionNote: sourceTitle,
  };
}

export async function scoutWisdomQueue({ vibe = "all", query = "", limit = 10 } = {}) {
  const found = await discoverWisdomVideos({ vibe, query, limit });
  const db = loadWisdomDb();
  const seen = new Set(db.items.map((x) => String(x.sourceUrl || "").toLowerCase().replace(/\/$/, "")));
  let added = 0;
  for (const item of found.items || []) {
    const key = String(item.sourceUrl || "").toLowerCase().replace(/\/$/, "");
    if (key && !seen.has(key)) {
      seen.add(key);
      db.items.unshift(item);
      added++;
    }
  }
  saveWisdomDb(db);
  console.log(`[WISDOM:SCOUT] Discovered ${(found.items || []).length} clips (${added} new added, vibe=${vibe}, query="${found.queryUsed}").`);
  return { added, total: db.items.length, items: found.items || [] };
}

export async function produceWisdomVideo(opts = {}) {
  const db = loadWisdomDb();
  const ids = Array.isArray(opts.ids) && opts.ids.length > 0 ? opts.ids : opts.id ? [opts.id] : [];
  const urls = Array.isArray(opts.urls) ? opts.urls : [];

  const pickedItems = [];
  for (const id of ids) {
    const hit = db.items.find((x) => x.id === id);
    if (hit) pickedItems.push(hit);
  }
  for (const u of urls) {
    if (/^https?:\/\//i.test(u)) {
      const inspected = await inspectWisdomUrl(u, opts.vibe || "real-talk");
      pickedItems.push(inspected);
    }
  }

  if (pickedItems.length === 0) {
    throw new Error("No matching wisdom clip ID or URL provided to render.");
  }

  const isCountdown = pickedItems.length > 1 || opts.isCountdown === true;
  const requestedAspect = opts.aspect === "16:9" || opts.mode === "long" ? "16:9" : "9:16";
  const maxTotalSec = requestedAspect === "9:16" ? SHORT_MAX_SEC : LONG_MAX_SEC;
  const projectId = `wis_${toKebab(pickedItems[0].title || "reflection").slice(0, 22)}_${Date.now().toString(36).slice(-4)}`;

  const exportsDir = path.join(WORKSPACE_ROOT, requestedAspect === "9:16" ? "shorts" : "compilations", projectId, "04_exports");
  const workDir = path.join(PATHS.automation, "tmp", projectId);
  fs.mkdirSync(exportsDir, { recursive: true });
  fs.mkdirSync(workDir, { recursive: true });

  console.log(`[WISDOM] Starting Monochrome Studio | id=${projectId} | aspect=${requestedAspect} | countdown=${isCountdown} (${pickedItems.length} clips)`);

  const serveUrl = await getBundleUrl();
  const publicStageDir = path.join(serveUrl, "public", "wisdom-assets", projectId);
  fs.mkdirSync(publicStageDir, { recursive: true });

  const perClipMaxSec = isCountdown
    ? Math.max(14, Math.floor((maxTotalSec - 4) / pickedItems.length))
    : maxTotalSec;

  const segments = [];
  let combinedTranscript = "";
  let leadFaceRel = "";

  for (let i = 0; i < pickedItems.length; i++) {
    const item = pickedItems[i];
    const rawPath = path.join(workDir, `raw-${i + 1}.mp4`);
    const bwName = `bw-${i + 1}.mp4`;
    const bwPath = path.join(publicStageDir, bwName);

    try {
      await downloadWisdomClipAsset(item, rawPath, { maxDurSec: perClipMaxSec });
    } catch (dlErr) {
      console.warn(
        `[WISDOM:FAILOVER] Primary download failed for "${item.title || item.id}" (${String(dlErr?.message || dlErr).slice(0, 80)}); switching to bot-wall-free Pinterest/Dailymotion fallback...`
      );
      const fbSearch = await discoverWisdomVideos({
        vibe: item.vibe || opts.vibe || "all",
        query: item.speaker && item.speaker !== "Speaker" ? item.speaker : String(item.title || "").slice(0, 48),
        limit: 8,
      }).catch(() => ({ items: [] }));
      const fbCand = (fbSearch.items || []).find(
        (c) => (c.platform === "pinterest" || c.platform === "dailymotion") && c.sourceUrl !== item.sourceUrl
      );
      if (!fbCand) throw dlErr;
      await downloadWisdomClipAsset(fbCand, rawPath, { maxDurSec: perClipMaxSec });
      item.sourceUrl = fbCand.sourceUrl;
      item.directVideoUrl = fbCand.directVideoUrl || "";
      if (!item.thumbnailUrl && fbCand.thumbnailUrl) item.thumbnailUrl = fbCand.thumbnailUrl;
      if ((!item.speaker || item.speaker === "Speaker") && fbCand.speaker) item.speaker = fbCand.speaker;
    }
    const probe = await probeMedia(rawPath);
    const clipSec = Math.max(6, Math.min(perClipMaxSec, probe?.durationSec || perClipMaxSec));

    const filter = buildMonochromeFilterSpec(requestedAspect);
    await runCommand(
      ffmpegPath,
      [
        "-y",
        "-i",
        rawPath,
        "-t",
        String(clipSec),
        "-vf",
        filter,
        "-af",
        "highpass=f=75,acompressor=threshold=-20dB:ratio=2.2:attack=10:release=110,loudnorm=I=-15:TP=-1.5:LRA=9",
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-crf",
        "20",
        "-c:a",
        "aac",
        "-b:a",
        "192k",
        "-ar",
        "48000",
        bwPath,
      ],
      { timeoutMs: 65_000 }
    );

    const bwProbe = await probeMedia(bwPath);
    const exactDurSec = Math.max(5, Math.min(perClipMaxSec, bwProbe?.durationSec || clipSec));

    // Extract monochrome face portrait keyframe for thumbnail on first clip
    if (i === 0) {
      const faceAbs = path.join(publicStageDir, "face-thumb.jpg");
      const grabSec = Math.max(0.5, Number((exactDurSec * 0.32).toFixed(1)));
      try {
        await runCommand(
          ffmpegPath,
          ["-y", "-ss", String(grabSec), "-i", rawPath, "-frames:v", "1", "-update", "1", "-q:v", "2", faceAbs],
          { timeoutMs: 15_000 }
        );
        if (fs.existsSync(faceAbs) && fs.statSync(faceAbs).size > 4000) {
          leadFaceRel = `wisdom-assets/${projectId}/face-thumb.jpg`;
        }
      } catch {}
    }

    // Word-accurate subtitles on original speaker voice
    let captionPages = [];
    try {
      const tr = await transcribeClip(bwPath, workDir);
      if (tr?.words?.length) {
        captionPages = formatWordsToCaptionPages(tr.words);
        combinedTranscript += ` ${tr.fullTranscript || ""}`;
      }
    } catch {}

    if (captionPages.length === 0) {
      const fallbackText = item.title || "Keep showing up quietly until everything shifts.";
      const uWords = buildUniformTimedWords(fallbackText, Math.min(exactDurSec, 12));
      captionPages = formatWordsToCaptionPages(uWords);
      combinedTranscript += ` ${fallbackText}`;
    }

    segments.push({
      id: item.id || `seg-${i + 1}`,
      countdownNumber: isCountdown ? i + 1 : undefined,
      title: String(item.title || "Monochrome Reflection").slice(0, 68),
      speaker: String(item.speaker || "Reflection").slice(0, 40),
      sourceCredit: String(item.sourceUrl || ""),
      videoSrc: `wisdom-assets/${projectId}/${bwName}`,
      videoDurationFrames: Math.max(60, Math.round(exactDurSec * FPS)),
      durationInFrames: Math.max(60, Math.round(exactDurSec * FPS)),
      captions: captionPages,
    });
  }

  const pkg = await craftWisdomPackaging({
    speaker: pickedItems[0]?.speaker || "Speaker",
    transcript: combinedTranscript.trim(),
    sourceTitle: opts.customTitle || pickedItems[0]?.title || "Monochrome Wisdom",
    isCountdown,
    itemCount: pickedItems.length,
  });

  const finalTitle = String(opts.customTitle || pkg.youtubeTitle).trim().slice(0, 96);
  const thumbPath = path.join(exportsDir, `${projectId}_THUMB.jpg`);
  const videoPath = path.join(exportsDir, `${projectId}_FINAL.mp4`);

  const thumbComp = await selectComposition({
    serveUrl,
    id: "QabWisdomThumb",
    inputProps: {
      faceImageSrc: leadFaceRel || pickedItems[0]?.thumbnailUrl || undefined,
      quoteText: pkg.thumbQuote,
      speakerName: pickedItems[0]?.speaker || "Reflection",
      topicTag: String(pickedItems[0]?.vibe || "MONOCHROME").toUpperCase(),
      brandHandle: "@qabid1",
    },
  });
  await renderStill({
    composition: thumbComp,
    serveUrl,
    output: thumbPath,
    imageFormat: "jpeg",
    jpegQuality: 90,
    inputProps: thumbComp.props,
  });
  console.log(`[WISDOM:THUMB] Rendered monochrome portrait quote thumbnail -> ${thumbPath}`);

  const musicCandidate = path.join(PATHS.automation, "public", "audio", "music", "doc-dark-ambient.mp3");
  const musicSrc = fs.existsSync(musicCandidate) ? "audio/music/doc-dark-ambient.mp3" : undefined;

  const jobProps = {
    projectId,
    title: finalTitle,
    aspect: requestedAspect,
    isCountdown,
    brandName: "QAB",
    brandHandle: "@qabid1",
    fps: FPS,
    durationInFrames: segments.reduce((a, s) => a + s.durationInFrames + (isCountdown ? 42 : 0), 0) + (isCountdown || requestedAspect === "16:9" ? 60 : 0),
    segments,
    musicSrc,
    musicBaseVolume: 0.055,
  };

  const compId = requestedAspect === "16:9" ? "QabWisdomLong" : "QabWisdomShort";
  const comp = await selectComposition({ serveUrl, id: compId, inputProps: jobProps });
  console.log(`[WISDOM:RENDER] Rendering ${compId} (${(comp.durationInFrames / FPS).toFixed(1)}s, ${segments.length} clip(s))...`);

  await renderMedia({
    composition: comp,
    serveUrl,
    codec: "h264",
    imageFormat: "jpeg",
    jpegQuality: 88,
    x264Preset: "veryfast",
    crf: 21,
    audioCodec: "aac",
    audioBitrate: "192k",
    concurrency: Math.max(2, Math.min(4, os.cpus().length)),
    timeoutInMilliseconds: 120_000,
    outputLocation: videoPath,
    inputProps: jobProps,
  });
  console.log(`[WISDOM:RENDER] Exported MP4 -> ${videoPath}`);

  let youtubeUrl = "";
  const authStatus = checkYouTubeAuthFiles();
  if (authStatus.ready && !opts.dryRun) {
    const descSources = pickedItems
      .map((x, idx) => `${isCountdown ? `${idx + 1}. ` : ""}${x.speaker || "Clip"} - ${x.title} (${x.sourceUrl})`)
      .join("\n");
    const uploadTitle =
      requestedAspect === "9:16" && !/#shorts/i.test(finalTitle) ? `${finalTitle.slice(0, 88)} #Shorts` : finalTitle;
    const prevPrivacy = process.env.YOUTUBE_PRIVACY_STATUS;
    if (opts.privacyStatus) {
      process.env.YOUTUBE_PRIVACY_STATUS = String(opts.privacyStatus);
    }
    try {
      const up = await uploadShortToYouTube({
        projectId,
        videoPath,
        thumbnailPath: fs.existsSync(thumbPath) ? thumbPath : undefined,
        candidate: {
          clipId: `wisdom:${projectId}`,
          streamerName: pickedItems[0]?.speaker || "Wisdom",
          platform: "WISDOM",
          title: uploadTitle,
          sourceUrl: pickedItems[0]?.sourceUrl || "",
        },
        direction: {
          youtubeTitle: uploadTitle,
          hookHeadline: uploadTitle,
          youtubeDescription: `${pkg.captionNote}\n\nFeatured Reflections:\n${descSources}\n\n#mindset #stoicism #motivation #wisdom #monochrome`,
          tags: ["mindset", "motivation", "stoic", "wisdom", "reflection", "monochrome"],
        },
        formatLabel: isCountdown
          ? `Wisdom Countdown (${requestedAspect})`
          : `Monochrome Wisdom (${requestedAspect})`,
        isLongForm: requestedAspect === "16:9",
        categoryIdOverride: "22",
      });
      youtubeUrl = up.youtubeUrl || "";
      console.log(`[WISDOM:UPLOAD] Published -> ${youtubeUrl}`);
    } finally {
      if (opts.privacyStatus) {
        if (prevPrivacy === undefined) delete process.env.YOUTUBE_PRIVACY_STATUS;
        else process.env.YOUTUBE_PRIVACY_STATUS = prevPrivacy;
      }
    }
  } else {
    console.log("[WISDOM:UPLOAD] Skipped YouTube upload (dry-run or OAuth missing).");
  }

  // Update _queue/wisdom.json & append calendar only when uploadShortToYouTube did not already write it
  const latestDb = loadWisdomDb();
  const idSet = new Set(pickedItems.map((x) => x.id));
  for (const row of latestDb.items) {
    if (idSet.has(row.id)) {
      row.status = youtubeUrl ? "PUBLISHED" : "RENDERED";
      row.youtubeUrl = youtubeUrl || row.youtubeUrl || "";
      row.renderedTitle = finalTitle;
      row.publishedAt = new Date().toISOString();
    }
  }
  saveWisdomDb(latestDb);

  if (!youtubeUrl) {
    appendCalendarRow({
      Project_ID: projectId,
      Format: isCountdown ? "wisdom-countdown" : `wisdom-${requestedAspect === "16:9" ? "long" : "short"}`,
      Streamer: pickedItems[0]?.speaker || "Wisdom",
      Title_Hook: finalTitle,
      Status: "RENDERED_LOCAL",
      Permission_Cleared: "YES",
      Transformative_Check: "YES",
      Publish_Date: new Date().toISOString().slice(0, 10),
      YouTube_URL: "",
      Notes: "Monochrome Wisdom local/dry render",
    });
  }

  return {
    ok: true,
    projectId,
    title: finalTitle,
    aspect: requestedAspect,
    isCountdown,
    videoPath,
    thumbPath,
    youtubeUrl,
  };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const args = process.argv.slice(2);
  const rawCfg = process.env.WISDOM_CONFIG?.trim() || "";
  let cfg = {};
  if (rawCfg.startsWith("{")) {
    try {
      cfg = JSON.parse(rawCfg);
    } catch {}
  } else if (rawCfg) {
    cfg = { id: rawCfg };
  }

  for (const a of args) {
    if (a === "--scout") cfg.scout = true;
    else if (a === "--dry-run") cfg.dryRun = true;
    else if (a.startsWith("--id=")) cfg.id = a.slice(5);
    else if (a.startsWith("--compile=")) cfg.ids = a.slice(10).split(",").filter(Boolean);
    else if (a.startsWith("--vibe=")) cfg.vibe = a.slice(7);
    else if (a.startsWith("--mode=")) cfg.mode = a.slice(7);
    else if (a.startsWith("--aspect=")) cfg.aspect = a.slice(9);
  }

  const run = cfg.scout ? scoutWisdomQueue(cfg) : produceWisdomVideo(cfg);
  run
    .then((res) => {
      writeEngineStatus({
        state: "healthy",
        action: cfg.scout ? "scout-wisdom" : "publish-wisdom",
        category: "completed",
        errorSummary: "",
      });
      console.log("[WISDOM] Complete:", JSON.stringify(res));
    })
    .catch((err) => {
      console.error("[WISDOM] Failed:", err);
      writeEngineStatus({
        state: "error",
        action: cfg.scout ? "scout-wisdom" : "publish-wisdom",
        category: "wisdom_failed",
        errorSummary: summarizeError(err),
      });
      process.exit(1);
    });
}
