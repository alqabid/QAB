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
import { buildDocumentaryCaptionPages } from "./documentary.mjs";
import { measureAudioVolume, transcribeClip } from "./transcribe.mjs";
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

const DL_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

function unlinkSafe(filePath) {
  if (!filePath) return;
  try {
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  } catch {}
}

async function hasAudibleAudio(filePath) {
  if (!fs.existsSync(filePath) || fs.statSync(filePath).size <= 25_000) {
    return { ok: false, vol: { hasAudio: false, meanVolumeDb: -999, maxVolumeDb: -999 } };
  }
  const vol = await measureAudioVolume(filePath);
  return {
    ok: Boolean(vol?.hasAudio && Number(vol.meanVolumeDb) > -65),
    vol,
  };
}

async function downloadWisdomClipAsset(item, rawOut, { maxDurSec = 58 } = {}) {
  let targetUrl = String(item?.directVideoUrl || "").trim();
  let hlsUrl = String(item?.hlsVideoUrl || "").trim();
  const srcUrl = String(item?.sourceUrl || "").trim();

  if ((!targetUrl || !hlsUrl) && /pin\.it|pinterest\./i.test(srcUrl)) {
    const resolved = await resolvePinterestPinVideo(srcUrl, { timeoutMs: 9500 }).catch(() => null);
    if (resolved?.directVideoUrl && !targetUrl) {
      targetUrl = resolved.directVideoUrl;
      if (item) item.directVideoUrl = targetUrl;
    }
    if (resolved?.hlsVideoUrl && !hlsUrl) {
      hlsUrl = resolved.hlsVideoUrl;
      if (item) item.hlsVideoUrl = hlsUrl;
    }
  }

  fs.mkdirSync(path.dirname(rawOut), { recursive: true });
  const trimSec = Math.max(12, Math.min(LONG_MAX_SEC, Math.ceil(maxDurSec)));

  // 1. Primary fast path: download direct MP4 via Node fetch (avoids Linux ffmpeg-static TLS hangs) then remux with audio
  if (targetUrl && /^https?:\/\//i.test(targetUrl) && !/\.m3u8(?:\?|$)/i.test(targetUrl)) {
    const dlTmp = `${rawOut}.dl.mp4`;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 25_000);
    try {
      const res = await fetch(targetUrl, {
        headers: {
          "User-Agent": DL_UA,
          Referer: "https://www.pinterest.com/",
        },
        redirect: "follow",
        signal: ctrl.signal,
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length <= 25_000) {
        throw new Error(`Downloaded MP4 too small (${buf.length} bytes)`);
      }
      fs.writeFileSync(dlTmp, buf);

      await runCommand(
        ffmpegPath,
        [
          "-y",
          "-i",
          dlTmp,
          "-t",
          String(trimSec),
          "-map",
          "0:v:0",
          "-map",
          "0:a:0?",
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
          "-ac",
          "2",
          rawOut,
        ],
        { timeoutMs: 55_000 }
      );
      unlinkSafe(dlTmp);

      const check = await hasAudibleAudio(rawOut);
      if (check.ok) {
        console.log(
          `[WISDOM:DL] Direct CDN stream verified (${check.vol.meanVolumeDb} dB mean, ${check.vol.maxVolumeDb} dB max)`
        );
        return rawOut;
      }
      console.warn(
        `[WISDOM:DL] Direct MP4 missing/silent audio (hasAudio=${check.vol.hasAudio}, meanDb=${check.vol.meanVolumeDb}); trying yt-dlp with audio...`
      );
      unlinkSafe(rawOut);
    } catch (err) {
      unlinkSafe(dlTmp);
      unlinkSafe(rawOut);
      console.warn(`[WISDOM:DL] Direct CDN stream skipped (${String(err?.message || err).slice(0, 100)}); trying yt-dlp...`);
    } finally {
      clearTimeout(timer);
    }
  }

  const dlOpts = {
    startSec: 0,
    endSec: Math.max(15, trimSec),
    totalDurationSec: Number(item?.durationSec || 60),
    maxProfiles: 2,
    timeoutMs: 55_000,
    includeAudio: true,
  };

  // 2. Fallback 1: yt-dlp with audio preserved on sourceUrl
  if (/^https?:\/\//i.test(srcUrl)) {
    try {
      await downloadNewsVideoClip(srcUrl, rawOut, dlOpts);
      const check = await hasAudibleAudio(rawOut);
      if (check.ok) {
        console.log(
          `[WISDOM:DL] yt-dlp sourceUrl verified with audio (${check.vol.meanVolumeDb} dB mean)`
        );
        return rawOut;
      }
      console.warn(
        `[WISDOM:DL] yt-dlp sourceUrl missing/silent audio (hasAudio=${check.vol.hasAudio}, meanDb=${check.vol.meanVolumeDb})`
      );
      unlinkSafe(rawOut);
    } catch (err) {
      unlinkSafe(rawOut);
      if (!hlsUrl) throw err;
      console.warn(`[WISDOM:DL] yt-dlp sourceUrl failed (${String(err?.message || err).slice(0, 90)}); trying HLS stream...`);
    }
  }

  // 3. Fallback 2: HLS .m3u8 stream via yt-dlp with audio preserved
  const hlsCandidate = hlsUrl || (/\.m3u8(?:\?|$)/i.test(targetUrl) ? targetUrl : "");
  if (hlsCandidate && /^https?:\/\//i.test(hlsCandidate) && hlsCandidate !== srcUrl) {
    await downloadNewsVideoClip(hlsCandidate, rawOut, dlOpts);
    const check = await hasAudibleAudio(rawOut);
    if (check.ok) {
      console.log(`[WISDOM:DL] HLS stream verified with audio (${check.vol.meanVolumeDb} dB mean)`);
      return rawOut;
    }
    unlinkSafe(rawOut);
  }

  throw new Error(`Downloaded wisdom clip has no audible audio track (${item?.id || "unknown"})`);
}

function stripEmojisAndNoise(str = "") {
  return String(str || "")
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function isJunkSourceTitle(title = "") {
  const clean = stripEmojisAndNoise(title).toLowerCase();
  if (!clean || clean.length < 4) return true;
  if (/^[|,.:;\-_/\\]+/.test(String(title || "").trim())) return true;
  if (/#[a-z0-9_]+/i.test(title || "")) return true;
  if (
    /\b(funny\s+rappers?\s+pictures?|videos?\s+aesthetic|lebensberatung|pinterest|aesthetic\s+videos?|wallpaper|memes?|pictures?\s+aesthetic|reels?\s+clip|viral\s+clip)\b/i.test(
      clean
    )
  ) {
    return true;
  }
  return /^(monochrome\s+wisdom(\s+clip)?|pinterest(\s+monochrome)?\s+wisdom(\s+clip)?|reflection|clip|shorts?)$/i.test(
    clean
  );
}

export function deriveTitleAndQuoteFromTranscript({
  transcript = "",
  speaker = "",
  sourceTitle = "",
  isCountdown = false,
  itemCount = 1,
} = {}) {
  const cleanTranscript = stripEmojisAndNoise(transcript)
    .replace(/\[[^\]]*\]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const words = cleanTranscript.split(/\s+/).filter(Boolean);
  const cleanSpeaker = stripEmojisAndNoise(speaker);
  const hasRealSpeaker = Boolean(cleanSpeaker && !/^(speaker|unknown|reflection|clip|wisdom)$/i.test(cleanSpeaker));
  const cleanSource = isJunkSourceTitle(sourceTitle) ? "" : stripEmojisAndNoise(sourceTitle);

  let thumbQuote = "Protect Your Peace Quietly";
  if (words.length >= 4) {
    const clauses = cleanTranscript
      .split(/[.!?;\n]+/)
      .map((c) => c.trim())
      .filter((c) => c.split(/\s+/).filter(Boolean).length >= 4);
    const pickedClause =
      clauses.find((c) => {
        const n = c.split(/\s+/).filter(Boolean).length;
        return n >= 4 && n <= 10;
      }) ||
      clauses[0] ||
      cleanTranscript;
    thumbQuote = pickedClause
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 7)
      .join(" ")
      .replace(/[,:;]+$/, "");
  } else if (cleanSource) {
    thumbQuote = cleanSource.split(/\s+/).filter(Boolean).slice(0, 6).join(" ");
  }

  let youtubeTitle = "";
  if (isCountdown) {
    youtubeTitle = `${itemCount} Quiet Life Lessons Worth Remembering`;
  } else if (words.length >= 5) {
    const core = words
      .slice(0, 10)
      .join(" ")
      .replace(/[,:;]+$/, "");
    const normalizedCore = core.charAt(0).toUpperCase() + core.slice(1);
    youtubeTitle = hasRealSpeaker && !normalizedCore.toLowerCase().includes(cleanSpeaker.toLowerCase())
      ? `${cleanSpeaker}: ${normalizedCore}`
      : normalizedCore;
  } else if (cleanSource) {
    youtubeTitle = hasRealSpeaker && !cleanSource.toLowerCase().includes(cleanSpeaker.toLowerCase())
      ? `${cleanSpeaker}: ${cleanSource}`
      : cleanSource;
  } else {
    youtubeTitle = hasRealSpeaker ? `${cleanSpeaker}: Quiet Perspective` : "Quiet Perspective on Staying Focused";
  }

  return {
    thumbQuote: stripEmojisAndNoise(thumbQuote).slice(0, 64) || "Protect Your Peace Quietly",
    youtubeTitle: stripEmojisAndNoise(youtubeTitle).slice(0, 88) || "Quiet Perspective",
  };
}

function formatWordsToCaptionPages(words = []) {
  if (!Array.isArray(words) || words.length === 0) return [];
  return buildDocumentaryCaptionPages(words);
}

async function craftWisdomPackaging({ speaker, transcript, sourceTitle, isCountdown, itemCount }) {
  const derived = deriveTitleAndQuoteFromTranscript({
    transcript,
    speaker,
    sourceTitle,
    isCountdown,
    itemCount,
  });
  const safeFallbackNote = !isJunkSourceTitle(sourceTitle)
    ? stripEmojisAndNoise(sourceTitle)
    : derived.youtubeTitle;

  const cleanTranscript = stripEmojisAndNoise(transcript)
    .replace(/\[[^\]]*\]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  try {
    const llm = await generateFreeLlmJson({
      systemPrompt: `You title monochrome inspirational YouTube Shorts & Videos based STRICTLY on the speaker's real transcript.
Use ONLY the real Transcript Excerpt to write the YouTube title and thumbnail quote.
Completely ignore misleading, noisy, or generic Source Titles (such as "Funny rappers pictures", "videos aesthetic", or "Lebensberatung").
Keep the tone calm, stoic, genuine, and human. Never use emojis or clickbait clichés.
Return JSON ONLY:
{ "youtubeTitle": "under 82 chars, zero emojis", "thumbQuote": "4-6 powerful words capturing what the speaker actually said", "captionNote": "1 concise sentence summarizing the spoken message" }`,
      userPrompt: `Speaker: ${speaker || "Unknown"}
Source Title (ignore if unrelated to transcript): ${isJunkSourceTitle(sourceTitle) ? "(unhelpful source title, ignore)" : sourceTitle}
Is Compilation Countdown: ${isCountdown ? `Yes (${itemCount} clips)` : "No (Single clip)"}
Transcript Excerpt: ${cleanTranscript.slice(0, 1200) || "(no speech detected; keep title calm and minimal)"}`,
    });
    if (llm?.data) {
      const llmTitle = stripEmojisAndNoise(llm.data.youtubeTitle || "").slice(0, 88);
      const llmQuote = stripEmojisAndNoise(llm.data.thumbQuote || "").slice(0, 64);
      const llmNote = stripEmojisAndNoise(llm.data.captionNote || "").slice(0, 220);
      return {
        youtubeTitle: llmTitle && !isJunkSourceTitle(llmTitle) ? llmTitle : derived.youtubeTitle,
        thumbQuote: llmQuote && !isJunkSourceTitle(llmQuote) ? llmQuote : derived.thumbQuote,
        captionNote: llmNote && !isJunkSourceTitle(llmNote) ? llmNote : safeFallbackNote,
      };
    }
  } catch {}

  return {
    youtubeTitle: derived.youtubeTitle,
    thumbQuote: derived.thumbQuote,
    captionNote: safeFallbackNote.slice(0, 220),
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
      item.hlsVideoUrl = fbCand.hlsVideoUrl || "";
      if (fbCand.title) item.title = fbCand.title;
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
        "-map",
        "0:v:0",
        "-map",
        "0:a:0",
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
        "-ac",
        "2",
        bwPath,
      ],
      { timeoutMs: 65_000 }
    );

    const bwProbe = await probeMedia(bwPath);
    const bwVol = await measureAudioVolume(bwPath);
    console.log(
      `[WISDOM:AUDIO] seg=${i + 1} hasAudio=${bwVol.hasAudio} meanDb=${bwVol.meanVolumeDb} maxDb=${bwVol.maxVolumeDb}`
    );
    if (!bwVol.hasAudio || Number(bwVol.meanVolumeDb) <= -62) {
      throw new Error(`Monochrome clip ${bwName} has no audible audio (hasAudio=${bwVol.hasAudio}, meanDb=${bwVol.meanVolumeDb})`);
    }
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

    // Listen first: transcribe actual spoken words on normalized speaker audio; never burn fake title captions
    let captionPages = [];
    let segTranscript = "";
    try {
      const tr = await transcribeClip(bwPath, workDir);
      const rawWords = Array.isArray(tr?.words) ? tr.words : [];
      const spokenWords = rawWords
        .map((w) => ({
          ...w,
          text: String(w?.text || "")
            .replace(/\[[^\]]*\]/g, "")
            .trim(),
        }))
        .filter((w) => w.text.length > 0);
      segTranscript = String(tr?.fullTranscript || spokenWords.map((w) => w.text).join(" "))
        .replace(/\[[^\]]*\]/g, " ")
        .replace(/\s+/g, " ")
        .trim();
      console.log(
        `[WISDOM:STT] seg=${i + 1} engine=${tr?.engine || "whisper.cpp"} words=${spokenWords.length} sample="${segTranscript.slice(0, 140)}"`
      );
      if (spokenWords.length >= 3) {
        captionPages = formatWordsToCaptionPages(spokenWords);
        combinedTranscript += ` ${segTranscript}`;
      } else {
        console.warn("[WISDOM:STT] No spoken words detected; leaving captions empty instead of guessing from page title.");
      }
    } catch (sttErr) {
      console.warn(`[WISDOM:STT] seg=${i + 1} transcription failed: ${String(sttErr?.message || sttErr)}`);
    }

    const segDerived = deriveTitleAndQuoteFromTranscript({
      transcript: segTranscript,
      speaker: item.speaker,
      sourceTitle: item.title,
      isCountdown: false,
      itemCount: 1,
    });
    const cleanSegTitle = !isJunkSourceTitle(item.title)
      ? stripEmojisAndNoise(item.title).slice(0, 68)
      : segDerived.thumbQuote.slice(0, 68);

    segments.push({
      id: item.id || `seg-${i + 1}`,
      countdownNumber: isCountdown ? i + 1 : undefined,
      title: cleanSegTitle || "Quiet Reflection",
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

  const resolvedCustomTitle = opts.customTitle ? stripEmojisAndNoise(opts.customTitle) : "";
  const finalTitle = String(resolvedCustomTitle || pkg.youtubeTitle).trim().slice(0, 96);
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

  const outVol = await measureAudioVolume(videoPath);
  console.log(
    `[WISDOM:VERIFY] Final export audio: hasAudio=${outVol.hasAudio} meanDb=${outVol.meanVolumeDb} maxDb=${outVol.maxVolumeDb}`
  );
  if (!outVol.hasAudio || Number(outVol.meanVolumeDb) <= -62) {
    throw new Error(
      `Final rendered Wisdom MP4 has no audible audio (hasAudio=${outVol.hasAudio}, meanDb=${outVol.meanVolumeDb})`
    );
  }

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
