import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { renderMedia, renderStill, selectComposition } from "@remotion/renderer";
import {
  PATHS,
  WORKSPACE_ROOT,
  appendCalendarRow,
  ffmpegPath,
  getRemotionChromiumOptions,
  probeMedia,
  runCommand,
  toKebab,
} from "./lib/env.mjs";
import { generateFreeLlmJson, withTimeout } from "./lib/free-llm.mjs";
import { removeBackgroundToPng } from "./lib/cutout.mjs";
import {
  discoverWisdomVideos,
  inspectWisdomUrl,
  isLikelyEnglishText,
  isSpeechWisdomCandidate,
  normalizeWisdomUrlKey,
  resolvePinterestPinVideo,
} from "./lib/wisdom-scout.mjs";
import { detectMusicOrFiller } from "./lib/curation.mjs";
export { normalizeWisdomUrlKey };
import { buildDocumentaryCaptionPages } from "./documentary.mjs";
import { isEnglishTranscript, measureAudioVolume, transcribeClip } from "./transcribe.mjs";
import { downloadNewsVideoClip } from "./scout.mjs";
import { getBundleUrl } from "./render-short.mjs";
import { checkYouTubeAuthFiles, uploadShortToYouTube } from "./upload-youtube.mjs";
import { summarizeError, writeEngineStatus } from "./lib/engine-status.mjs";
import { extractBestVideoFrameThumbnail, normalizeThumbnailMode } from "./lib/video-frame-thumb.mjs";
import { planWisdomVisualBeats } from "./lib/wisdom-director.mjs";
import { buildEditorGradeFilter, detectAndTrimSilence } from "./lib/editor-hub.mjs";

const FPS = 30;
const SHORT_MAX_SEC = 58.5;
const LONG_MAX_SEC = 420;

export function loadWisdomDb(filePath = PATHS.wisdomJson) {
  try {
    if (fs.existsSync(filePath)) {
      const parsed = JSON.parse(fs.readFileSync(filePath, "utf8"));
      const items = Array.isArray(parsed?.items) ? parsed.items : [];
      const pubSet = new Set();
      for (const u of Array.isArray(parsed?.publishedUrls) ? parsed.publishedUrls : []) {
        const k = normalizeWisdomUrlKey(u);
        if (k) pubSet.add(k);
      }
      for (const row of items) {
        if (String(row?.status || "").toUpperCase() === "PUBLISHED" || Boolean(row?.youtubeUrl)) {
          const k = normalizeWisdomUrlKey(row?.sourceUrl || "");
          if (k) pubSet.add(k);
        }
      }
      return {
        updatedAt: String(parsed?.updatedAt || ""),
        items: items.filter((row) => {
          const st = String(row?.status || "").toUpperCase();
          if (st === "READY") {
            if (!isLikelyEnglishText(row?.title || "")) return false;
            if (!isSpeechWisdomCandidate(row?.title || "", row?.durationSec || 0)) return false;
          }
          return true;
        }),
        publishedUrls: Array.from(pubSet).slice(0, 500),
      };
    }
  } catch {}
  return { updatedAt: "", items: [], publishedUrls: [] };
}

export function saveWisdomDb(db, filePath = PATHS.wisdomJson) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const items = (Array.isArray(db?.items) ? db.items : []).slice(0, 40);
  const pubSet = new Set();
  for (const u of Array.isArray(db?.publishedUrls) ? db.publishedUrls : []) {
    const k = normalizeWisdomUrlKey(u);
    if (k) pubSet.add(k);
  }
  for (const row of items) {
    if (String(row?.status || "").toUpperCase() === "PUBLISHED" || Boolean(row?.youtubeUrl)) {
      const k = normalizeWisdomUrlKey(row?.sourceUrl || "");
      if (k) pubSet.add(k);
    }
  }
  const payload = {
    updatedAt: new Date().toISOString(),
    items,
    publishedUrls: Array.from(pubSet).slice(0, 500),
  };
  fs.writeFileSync(filePath, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
  return payload;
}

/**
 * Full-color clarity filtergraph preserving original color inside a
 * 9:16 (1080x1920) or 16:9 (1920x1080) canvas with an ambient blurred-color
 * background behind a denoised, sharpened foreground so faces stay vivid and uncropped.
 */
export function buildWisdomClarityFilterSpec(aspect = "9:16") {
  const isLong = String(aspect) === "16:9";
  const w = isLong ? 1920 : 1080;
  const h = isLong ? 1080 : 1920;
  const bw = isLong ? 320 : 180;
  const bh = isLong ? 180 : 320;
  return (
    `[0:v]split=2[bg][fg];` +
    `[bg]scale=${bw}:${bh}:force_original_aspect_ratio=increase,crop=${bw}:${bh},boxblur=12:2,eq=brightness=-0.26:saturation=0.92,scale=${w}:${h}:flags=fast_bilinear[bgf];` +
    `[fg]scale=${w}:${h}:force_original_aspect_ratio=decrease:flags=lanczos,hqdn3d=1.2:1.2:4:4,eq=contrast=1.06:saturation=1.06:brightness=0.01:gamma=1.0,unsharp=5:5:0.75:3:3:0.35[fgf];` +
    `[bgf][fgf]overlay=(W-w)/2:(H-h)/2,format=yuv420p,fps=30[vout]`
  );
}

export const VALID_SHORT_EDIT_STYLES = new Set([
  "original",
  "motion-graphics",
  "animated-story",
  "kinetic-minimal",
  "vintage-dossier",
  "editorial-explainer",
]);

export function normalizeShortEditStyle(raw = "original") {
  const s = String(raw || "").trim().toLowerCase();
  return VALID_SHORT_EDIT_STYLES.has(s) ? s : "original";
}

const VALID_WISDOM_SCENE_KINDS = new Set([
  "speaker-spotlight",
  "number-impact",
  "contrast-shift",
  "quote-thread",
  "step-loop",
  "kinetic-statement",
]);

/**
 * Merges CapCut-style editor beat edits onto Whisper-timed visualBeats by index
 * without breaking exact spoken frame boundaries.
 */
export function applyWisdomEditorOverrides(visualBeats = [], editorBeats = []) {
  const base = Array.isArray(visualBeats) ? visualBeats : [];
  const edits = Array.isArray(editorBeats) ? editorBeats : [];
  if (edits.length === 0) return base;
  return base.map((beat, idx) => {
    const patch = edits[idx];
    if (!patch || typeof patch !== "object") return beat;
    const next = { ...beat };
    const candKind = String(patch.sceneKind || "").trim();
    if (VALID_WISDOM_SCENE_KINDS.has(candKind)) next.sceneKind = candKind;
    if (typeof patch.eyebrow === "string" && patch.eyebrow.trim()) {
      next.eyebrow = patch.eyebrow.trim().toUpperCase().slice(0, 26);
    }
    if (typeof patch.headline === "string" && patch.headline.trim()) {
      next.headline = patch.headline.trim().slice(0, 72);
    }
    if (typeof patch.highlightWord === "string" && patch.highlightWord.trim()) {
      next.highlightWord = patch.highlightWord.trim().split(/\s+/)[0].slice(0, 20);
    }
    if (typeof patch.contrastLeft === "string" && patch.contrastLeft.trim()) {
      next.contrastLeft = patch.contrastLeft.trim().slice(0, 36);
    }
    if (typeof patch.contrastRight === "string" && patch.contrastRight.trim()) {
      next.contrastRight = patch.contrastRight.trim().slice(0, 42);
    }
    if (typeof patch.accentColor === "string" && /^#[0-9a-f]{6}$/i.test(patch.accentColor.trim())) {
      next.accentColor = patch.accentColor.trim();
    }
    return next;
  });
}

export const buildMonochromeFilterSpec = buildWisdomClarityFilterSpec;

const WISDOM_LESSON_RE =
  /\b(life|lessons?|mistakes?|fail(?:ure|ed|ing)?|discipline|purpose|mindset|struggl(?:e|ed|ing)|patienc(?:e|t)|peace|respect|truth|focus|grow(?:th|ing)?|fear|pain|dreams?|time|chang(?:e|ing)|overcom(?:e|ing)|story|stories|learn(?:ed|ing)?|people|heart|mind|future|success|regret|habits?|character|belie(?:f|ve)|strength|courage|work|consisten(?:t|cy)|humble|value|wisdom|advice|choices?|responsibility|gratitude)\b/gi;

export function evaluateWisdomMessageDepth({ transcript = "", durationSec = 0 } = {}) {
  const clean = String(transcript || "")
    .replace(/\[[^\]]*\]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const words = clean.split(/\s+/).filter(Boolean);
  const wordCount = words.length;
  const uniqueHits = new Set((clean.match(WISDOM_LESSON_RE) || []).map((m) => m.toLowerCase()));
  const lifeLessonHits = uniqueHits.size;
  const dur = Math.max(0, Number(durationSec) || 0);

  let score = 0;
  score += Math.min(48, Math.round((wordCount / 75) * 48));
  score += Math.min(36, lifeLessonHits * 6);
  if (dur >= 24) score += 16;
  else if (dur >= 14) score += Math.round(((dur - 10) / 14) * 16);
  score = Math.max(0, Math.min(100, score));

  return {
    wordCount,
    lifeLessonHits,
    isSubstantive: wordCount >= 28 && lifeLessonHits >= 2,
    score,
  };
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
    maxProfiles: 5,
    timeoutMs: 65_000,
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

const TOPIC_STOPWORDS = new Set([
  "the", "and", "for", "with", "that", "this", "from", "your", "you", "about", "what", "when", "who",
  "how", "why", "into", "over", "will", "just", "life", "powerful", "advice", "speech", "video",
  "clip", "shorts", "short", "best", "full", "motivational", "inspirational", "speaker", "wisdom",
  "mindset", "lessons", "lesson", "truth", "words", "have", "change", "story", "million", "lives",
]);

export function extractTopicSearchQuery(title = "", speaker = "") {
  const cleanSpeaker = String(speaker || "").trim();
  const realSpeaker =
    cleanSpeaker && !/^(speaker|unknown|reflection|clip|wisdom)$/i.test(cleanSpeaker)
      ? cleanSpeaker
      : "";
  const titleWords = String(title || "")
    .replace(/['’]s\b/gi, "")
    .replace(/[^a-zA-Z0-9\s]/g, " ")
    .split(/\s+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 3 && !TOPIC_STOPWORDS.has(w.toLowerCase()));
  const joined = [realSpeaker, ...titleWords.slice(0, 5)].filter(Boolean).join(" ").trim();
  return joined.replace(/\s+/g, " ").slice(0, 72);
}

export function buildWisdomFallbackQueries(title = "", speaker = "") {
  const out = [];
  const seen = new Set();
  const push = (q) => {
    const clean = String(q || "").replace(/\s+/g, " ").trim().slice(0, 72);
    if (!clean || clean.length < 4) return;
    const key = clean.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(clean);
    }
  };

  push(extractTopicSearchQuery(title, speaker));

  const cleanSpeaker = String(speaker || "").trim();
  const realSpeaker =
    cleanSpeaker && !/^(speaker|unknown|reflection|clip|wisdom)$/i.test(cleanSpeaker)
      ? cleanSpeaker
      : "";
  if (realSpeaker) {
    push(`${realSpeaker} speech`);
  }

  const titleWords = String(title || "")
    .replace(/['’]s\b/gi, "")
    .replace(/[^a-zA-Z0-9\s]/g, " ")
    .split(/\s+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 3 && !TOPIC_STOPWORDS.has(w.toLowerCase()));
  if (titleWords.length >= 2) {
    push(`${titleWords.slice(0, 3).join(" ")} speech`);
  }
  return out;
}

export function hasTopicOverlap(originalTitle = "", candidateTitle = "") {
  const origWords = new Set(
    String(originalTitle || "")
      .replace(/[^a-zA-Z0-9\s]/g, " ")
      .toLowerCase()
      .split(/\s+/)
      .filter((w) => w.length > 3 && !TOPIC_STOPWORDS.has(w))
  );
  if (origWords.size === 0) return true;
  const candWords = String(candidateTitle || "")
    .replace(/[^a-zA-Z0-9\s]/g, " ")
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length > 3 && !TOPIC_STOPWORDS.has(w));
  return candWords.some((w) => origWords.has(w));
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
  const defaultApplication =
    "Take a moment to apply this perspective today: protect your focus, learn from every setback, and keep building steady character.";

  const cleanTranscript = stripEmojisAndNoise(transcript)
    .replace(/\[[^\]]*\]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  try {
    const llm = await generateFreeLlmJson({
      systemPrompt: `You title full-color inspirational wisdom YouTube Shorts & Videos based STRICTLY on the speaker's real transcript.
Strictly write ALL fields in natural, clear English. Never output French or any other language.
Use ONLY the real Transcript Excerpt to write a deeply relatable title, thumbnail quote, and practical life takeaway viewers can apply today.
Completely ignore misleading, noisy, or generic Source Titles (such as "Funny rappers pictures", "videos aesthetic", or "Lebensberatung").
Keep the tone calm, grounded, genuine, and human. Never use emojis or clickbait clichés.
Return JSON ONLY:
{ "youtubeTitle": "under 82 chars, zero emojis", "thumbQuote": "4-6 powerful words capturing the core life lesson", "captionNote": "1 concise sentence summarizing the spoken message", "lifeApplication": "1 practical sentence on how viewers can apply this message in daily life", "topicTag": "2 word uppercase theme e.g. LIFE WISDOM" }`,
      userPrompt: `Speaker: ${speaker || "Unknown"}
Source Title (ignore if unrelated to transcript): ${isJunkSourceTitle(sourceTitle) ? "(unhelpful source title, ignore)" : sourceTitle}
Is Compilation Countdown: ${isCountdown ? `Yes (${itemCount} clips)` : "No (Single clip)"}
Transcript Excerpt: ${cleanTranscript.slice(0, 1200) || "(no speech detected; keep title calm and minimal)"}`,
    });
    if (llm?.data) {
      const llmTitle = stripEmojisAndNoise(llm.data.youtubeTitle || "").slice(0, 88);
      const llmQuote = stripEmojisAndNoise(llm.data.thumbQuote || "").slice(0, 64);
      const llmNote = stripEmojisAndNoise(llm.data.captionNote || "").slice(0, 220);
      const llmApp = stripEmojisAndNoise(llm.data.lifeApplication || "").slice(0, 240);
      const llmTag = stripEmojisAndNoise(llm.data.topicTag || "").toUpperCase().slice(0, 28);
      return {
        youtubeTitle: llmTitle && !isJunkSourceTitle(llmTitle) ? llmTitle : derived.youtubeTitle,
        thumbQuote: llmQuote && !isJunkSourceTitle(llmQuote) ? llmQuote : derived.thumbQuote,
        captionNote: llmNote && !isJunkSourceTitle(llmNote) ? llmNote : safeFallbackNote,
        lifeApplication: llmApp || defaultApplication,
        topicTag: llmTag || "LIFE WISDOM",
      };
    }
  } catch {}

  return {
    youtubeTitle: derived.youtubeTitle,
    thumbQuote: derived.thumbQuote,
    captionNote: safeFallbackNote.slice(0, 220),
    lifeApplication: defaultApplication,
    topicTag: "LIFE WISDOM",
  };
}

export async function scoutWisdomQueue({ vibe = "all", query = "", limit = 10 } = {}) {
  const found = await discoverWisdomVideos({ vibe, query, limit });
  const db = loadWisdomDb();
  const seen = new Set([
    ...db.items.map((x) => normalizeWisdomUrlKey(x?.sourceUrl || "")),
    ...(db.publishedUrls || []).map((u) => normalizeWisdomUrlKey(u)),
  ]);
  seen.delete("");
  let added = 0;
  for (const item of found.items || []) {
    const key = normalizeWisdomUrlKey(item?.sourceUrl || "");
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

export function pickBestFrameScore({ yAvg = 0, fileBytes = 0 } = {}) {
  const y = Math.max(0, Math.min(255, Number(yAvg) || 0));
  const bytes = Math.max(0, Number(fileBytes) || 0);
  if (bytes < 4000) return 0;

  let lightScore = 0;
  if (y >= 65 && y <= 195) {
    lightScore = 60;
  } else if (y < 32 || y > 235) {
    lightScore = 8;
  } else if (y < 65) {
    lightScore = 15 + ((y - 32) / 33) * 45;
  } else {
    lightScore = 15 + ((235 - y) / 40) * 45;
  }

  const detailScore = Math.min(40, (bytes / 120_000) * 40);
  return Math.round(lightScore + detailScore);
}

export async function extractBestSpeakerPortrait({
  videoPath,
  durationSec,
  workDir,
  publicStageDir,
  projectId,
}) {
  const dur = Math.max(2, Number(durationSec) || 12);
  const ratios = [0.14, 0.28, 0.44, 0.62, 0.78];
  let best = null;

  for (let idx = 0; idx < ratios.length; idx++) {
    const grabSec = Math.max(0.4, Math.min(dur - 0.3, Number((dur * ratios[idx]).toFixed(2))));
    const candPath = path.join(workDir, `thumb-cand-${idx + 1}.jpg`);
    try {
      await runCommand(
        ffmpegPath,
        [
          "-y",
          "-ss",
          String(grabSec),
          "-i",
          videoPath,
          "-frames:v",
          "1",
          "-vf",
          "scale=1280:-2:flags=lanczos,eq=contrast=1.06:saturation=1.06:brightness=0.02,unsharp=5:5:0.7:3:3:0.3",
          "-update",
          "1",
          "-q:v",
          "2",
          candPath,
        ],
        { timeoutMs: 12_000 }
      );
      if (!fs.existsSync(candPath)) continue;
      const fileBytes = fs.statSync(candPath).size;
      const stats = spawnSync(
        ffmpegPath,
        ["-v", "info", "-i", candPath, "-vf", "signalstats,metadata=mode=print", "-f", "null", "-"],
        { encoding: "utf8", windowsHide: true }
      );
      const yMatch = (stats.stderr || "").match(/lavfi\.signalstats\.YAVG=([\d.]+)/);
      const yAvg = yMatch ? Number(yMatch[1]) : 96;
      const score = pickBestFrameScore({ yAvg, fileBytes });
      if (!best || score > best.score) {
        best = { candPath, grabSec, yAvg, fileBytes, score };
      }
    } catch {}
  }

  let faceRel = "";
  let cutoutRel = "";
  if (best && fs.existsSync(best.candPath)) {
    const faceAbs = path.join(publicStageDir, "face-thumb.jpg");
    fs.copyFileSync(best.candPath, faceAbs);
    faceRel = `wisdom-assets/${projectId}/face-thumb.jpg`;

    const cutoutAbs = path.join(publicStageDir, "speaker-cutout.png");
    let cutoutOk = false;
    try {
      const res = await withTimeout(
        removeBackgroundToPng(faceAbs, cutoutAbs),
        45_000,
        "Wisdom portrait cutout"
      );
      if (res?.ok && fs.existsSync(cutoutAbs) && fs.statSync(cutoutAbs).size > 2000) {
        cutoutRel = `wisdom-assets/${projectId}/speaker-cutout.png`;
        cutoutOk = true;
      }
    } catch (cutErr) {
      console.warn(`[WISDOM:THUMB] Portrait cutout fallback (${String(cutErr?.message || cutErr).slice(0, 90)})`);
    }

    console.log(
      `[WISDOM:THUMB] Speaker frame selected (t=${best.grabSec}s, yAvg=${best.yAvg}, score=${best.score}, cutout=${cutoutOk ? "yes" : "no"})`
    );
  }

  return { faceRel, cutoutRel };
}

async function prepareWisdomSegmentMedia({
  cand,
  segIndex,
  attemptTag = "primary",
  workDir,
  publicStageDir,
  projectId,
  perClipMaxSec,
  requestedAspect,
}) {
  const rawPath = path.join(workDir, `raw-${segIndex + 1}-${attemptTag}.mp4`);
  const hdName = `hd-${segIndex + 1}-${attemptTag}.mp4`;
  const hdPath = path.join(publicStageDir, hdName);

  await downloadWisdomClipAsset(cand, rawPath, { maxDurSec: perClipMaxSec });
  let sourceForRender = rawPath;
  if (cand?._autoTrimSilence) {
    try {
      const trimmedPath = path.join(workDir, `trim-${segIndex + 1}-${attemptTag}.mp4`);
      const trimRes = await detectAndTrimSilence(rawPath, trimmedPath, { minSilenceSec: 0.7, padSec: 0.14 });
      if (trimRes?.trimmed && fs.existsSync(trimmedPath)) {
        sourceForRender = trimmedPath;
        console.log(`[WISDOM:AUTO-EDIT] Trimmed ${trimRes.savedSec}s dead air (${trimRes.segments.length} cuts).`);
      }
    } catch (trimErr) {
      console.warn(`[WISDOM:AUTO-EDIT] Silence trim skipped: ${String(trimErr?.message || trimErr).slice(0, 90)}`);
    }
  }
  const probe = await probeMedia(sourceForRender);
  const clipSec = Math.max(6, Math.min(perClipMaxSec, probe?.durationSec || perClipMaxSec));

  const gradeFx = buildEditorGradeFilter(cand?._colorGrade || "original");
  const filter = gradeFx
    ? buildWisdomClarityFilterSpec(requestedAspect).replace(
        "format=yuv420p",
        `${gradeFx},format=yuv420p`
      )
    : buildWisdomClarityFilterSpec(requestedAspect);
  await runCommand(
    ffmpegPath,
    [
      "-y",
      "-i",
      sourceForRender,
      "-t",
      String(clipSec),
      "-filter_complex",
      filter,
      "-map",
      "[vout]",
      "-map",
      "0:a:0",
      "-af",
      "highpass=f=75,acompressor=threshold=-20dB:ratio=2.2:attack=10:release=110,loudnorm=I=-15:TP=-1.5:LRA=9",
      "-c:v",
      "libx264",
      "-preset",
      "veryfast",
      "-crf",
      "18",
      "-c:a",
      "aac",
      "-b:a",
      "192k",
      "-ar",
      "48000",
      "-ac",
      "2",
      hdPath,
    ],
    { timeoutMs: 75_000 }
  );

  const hdProbe = await probeMedia(hdPath);
  const hdVol = await measureAudioVolume(hdPath);
  console.log(
    `[WISDOM:AUDIO] seg=${segIndex + 1} hasAudio=${hdVol.hasAudio} meanDb=${hdVol.meanVolumeDb} maxDb=${hdVol.maxVolumeDb}`
  );
  if (!hdVol.hasAudio || Number(hdVol.meanVolumeDb) <= -62) {
    throw new Error(`Wisdom clip ${hdName} has no audible audio (hasAudio=${hdVol.hasAudio}, meanDb=${hdVol.meanVolumeDb})`);
  }
  const exactDurSec = Math.max(5, Math.min(perClipMaxSec, hdProbe?.durationSec || clipSec));

  let captionPages = [];
  let segTranscript = "";
  try {
    const tr = await transcribeClip(hdPath, workDir);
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
      `[WISDOM:STT] seg=${segIndex + 1} engine=${tr?.engine || "whisper.cpp"} lang=${tr?.detectedLanguage || "en"} words=${spokenWords.length} sample="${segTranscript.slice(0, 140)}"`
    );
    if (!isEnglishTranscript({ transcript: segTranscript, detectedLanguage: tr?.detectedLanguage })) {
      throw new Error(
        `Non-English clip rejected (detected="${tr?.detectedLanguage || "non-en"}", sample="${segTranscript.slice(0, 60)}")`
      );
    }
    const musicCheck = detectMusicOrFiller({ title: cand?.title || "" }, tr, exactDurSec);
    if (!musicCheck.ok) {
      throw new Error(`Music/non-speech clip rejected: ${musicCheck.reason}`);
    }
    const wps = spokenWords.length / Math.max(1, exactDurSec);
    if ((exactDurSec >= 14 && spokenWords.length < 14) || (exactDurSec >= 18 && wps < 0.72)) {
      throw new Error(
        `Music/low-speech clip rejected (${spokenWords.length} words in ${exactDurSec.toFixed(1)}s, ${wps.toFixed(2)} wps)`
      );
    }
    if (spokenWords.length >= 3) {
      captionPages = formatWordsToCaptionPages(spokenWords);
    } else {
      console.warn("[WISDOM:STT] No spoken words detected; leaving captions empty instead of guessing from page title.");
    }
  } catch (sttErr) {
    if (/Non-English clip rejected|Music\/non-speech clip rejected|Music\/low-speech clip rejected/i.test(String(sttErr?.message || ""))) {
      throw sttErr;
    }
    console.warn(`[WISDOM:STT] seg=${segIndex + 1} transcription failed: ${String(sttErr?.message || sttErr)}`);
  }

  const depth = evaluateWisdomMessageDepth({ transcript: segTranscript, durationSec: exactDurSec });
  console.log(
    `[WISDOM:DEPTH] seg=${segIndex + 1} score=${depth.score}/100 words=${depth.wordCount} lessonHits=${depth.lifeLessonHits} substantive=${depth.isSubstantive}`
  );

  return {
    cand,
    rawPath,
    hdName,
    hdPath,
    exactDurSec,
    captionPages,
    segTranscript,
    depth,
    videoRel: `wisdom-assets/${projectId}/${hdName}`,
  };
}

export async function produceWisdomVideo(opts = {}) {
  const db = loadWisdomDb();
  const ids = Array.isArray(opts.ids) && opts.ids.length > 0 ? opts.ids : opts.id ? [opts.id] : [];
  const urls = Array.isArray(opts.urls) ? opts.urls : [];
  const wasExplicitUrl = urls.length > 0;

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

  console.log(`[WISDOM] Starting Full-Color Wisdom Studio | id=${projectId} | aspect=${requestedAspect} | countdown=${isCountdown} (${pickedItems.length} clips)`);

  const serveUrl = await getBundleUrl();
  const publicStageDir = path.join(serveUrl, "public", "wisdom-assets", projectId);
  fs.mkdirSync(publicStageDir, { recursive: true });

  const perClipMaxSec = isCountdown
    ? Math.max(14, Math.floor((maxTotalSec - 4) / pickedItems.length))
    : maxTotalSec;

  const segments = [];
  let combinedTranscript = "";
  let leadFaceRel = "";
  let leadCutoutRel = "";
  const originalSourceUrls = pickedItems.map((x) => x?.sourceUrl).filter(Boolean);
  const triedUrls = new Set((db.publishedUrls || []).map((u) => normalizeWisdomUrlKey(u)).filter(Boolean));

  for (let i = 0; i < pickedItems.length; i++) {
    const item = pickedItems[i];
    if (item.sourceUrl) triedUrls.add(normalizeWisdomUrlKey(item.sourceUrl));
    let prepared = null;

    try {
      prepared = await prepareWisdomSegmentMedia({
        cand: {
          ...item,
          _autoTrimSilence: Boolean(opts.autoTrimSilence),
          _colorGrade: String(opts.colorGrade || "original"),
        },
        segIndex: i,
        attemptTag: "p",
        workDir,
        publicStageDir,
        projectId,
        perClipMaxSec,
        requestedAspect,
      });
    } catch (dlErr) {
      const fallbackQueries = buildWisdomFallbackQueries(item.title, item.speaker);
      const topicQuery = fallbackQueries[0] || extractTopicSearchQuery(item.title, item.speaker);
      const isSpecificUserPick = Boolean(wasExplicitUrl || (topicQuery && topicQuery.split(/\s+/).length >= 2));
      console.warn(
        `[WISDOM:FAILOVER] Primary clip failed for "${item.title || item.id}" (${String(dlErr?.message || dlErr).slice(0, 220)}); searching English mirrors across [${fallbackQueries.join(" | ")}]...`
      );

      const mirrorRank = { dailymotion: 3, pinterest: 2, youtube: 1 };
      const mirrorPool = [];
      const seenMirrorKeys = new Set();

      for (const fq of fallbackQueries) {
        const fbSearch = await discoverWisdomVideos({
          vibe: item.vibe || opts.vibe || "all",
          query: fq,
          limit: 12,
        }).catch(() => ({ items: [] }));
        for (const c of fbSearch.items || []) {
          const urlKey = normalizeWisdomUrlKey(c.sourceUrl);
          if (!urlKey || triedUrls.has(urlKey) || seenMirrorKeys.has(urlKey)) continue;
          if (!mirrorRank[c.platform]) continue;
          if (!isLikelyEnglishText(c.title)) continue;
          if (!isSpeechWisdomCandidate(c.title, c.durationSec)) continue;
          const overlaps = hasTopicOverlap(item.title, c.title);
          if (isSpecificUserPick && !overlaps) continue;
          seenMirrorKeys.add(urlKey);
          mirrorPool.push({ ...c, _overlaps: overlaps });
        }
        if (mirrorPool.filter((m) => m._overlaps).length >= 2) break;
      }

      mirrorPool.sort((a, b) => {
        if (a._overlaps !== b._overlaps) return a._overlaps ? -1 : 1;
        return (mirrorRank[b.platform] || 0) - (mirrorRank[a.platform] || 0);
      });

      const candidatesToTry = mirrorPool.slice(0, 3);
      let mirrorErr = null;
      for (let mIdx = 0; mIdx < candidatesToTry.length; mIdx++) {
        const fbCand = candidatesToTry[mIdx];
        triedUrls.add(normalizeWisdomUrlKey(fbCand.sourceUrl));
        try {
          console.log(
            `[WISDOM:FAILOVER] Trying mirror ${mIdx + 1}/${candidatesToTry.length} [${fbCand.platform}]: "${fbCand.title}"`
          );
          prepared = await prepareWisdomSegmentMedia({
            cand: { ...fbCand },
            segIndex: i,
            attemptTag: `f${mIdx + 1}`,
            workDir,
            publicStageDir,
            projectId,
            perClipMaxSec,
            requestedAspect,
          });
          break;
        } catch (err) {
          mirrorErr = err;
          console.warn(
            `[WISDOM:FAILOVER] Mirror ${mIdx + 1} failed (${String(err?.message || err).slice(0, 140)})`
          );
        }
      }

      if (!prepared) {
        const errDetail = String(dlErr?.message || dlErr).slice(0, 360);
        const mirrorDetail = mirrorErr ? `; mirror error: ${String(mirrorErr?.message || mirrorErr).slice(0, 180)}` : "";
        throw new Error(
          `Could not download matching English clip for "${item.title || item.id}". Refusing to substitute an unrelated video. (${errDetail}${mirrorDetail})`
        );
      }
    }

    // For auto-scout / queue picks, upgrade shallow/short clips (<28 spoken words or low life-lesson depth)
    if (!wasExplicitUrl && !prepared.depth.isSubstantive) {
      console.log(
        `[WISDOM:DEPTH] Clip "${prepared.cand.title || prepared.cand.id}" scored ${prepared.depth.score}/100 (words=${prepared.depth.wordCount}); searching for fuller relatable wisdom speech...`
      );
      const deeperSearch = await discoverWisdomVideos({
        vibe: item.vibe || opts.vibe || "all",
        limit: 8,
      }).catch(() => ({ items: [] }));
      const backups = (deeperSearch.items || [])
        .filter(
          (c) =>
            (c.platform === "pinterest" || c.platform === "dailymotion") &&
            !triedUrls.has(normalizeWisdomUrlKey(c.sourceUrl))
        )
        .slice(0, 2);

      for (let b = 0; b < backups.length; b++) {
        const bk = backups[b];
        triedUrls.add(normalizeWisdomUrlKey(bk.sourceUrl));
        try {
          const alt = await prepareWisdomSegmentMedia({
            cand: { ...bk },
            segIndex: i,
            attemptTag: `d${b + 1}`,
            workDir,
            publicStageDir,
            projectId,
            perClipMaxSec,
            requestedAspect,
          });
          if (alt.depth.score > prepared.depth.score) {
            prepared = alt;
          }
          if (alt.depth.isSubstantive) break;
        } catch {}
      }
    }

    Object.assign(item, {
      sourceUrl: prepared.cand.sourceUrl,
      directVideoUrl: prepared.cand.directVideoUrl || "",
      hlsVideoUrl: prepared.cand.hlsVideoUrl || "",
      title: prepared.cand.title || item.title,
      thumbnailUrl: item.thumbnailUrl || prepared.cand.thumbnailUrl || "",
      speaker:
        (!item.speaker || item.speaker === "Speaker") && prepared.cand.speaker
          ? prepared.cand.speaker
          : item.speaker,
    });

    // Extract sharpest well-lit full-color speaker frame + studio cutout for thumbnail on first clip
    if (i === 0) {
      const portrait = await extractBestSpeakerPortrait({
        videoPath: prepared.rawPath,
        durationSec: prepared.exactDurSec,
        workDir,
        publicStageDir,
        projectId,
      }).catch(() => ({ faceRel: "", cutoutRel: "" }));
      if (portrait.faceRel) leadFaceRel = portrait.faceRel;
      if (portrait.cutoutRel) leadCutoutRel = portrait.cutoutRel;
    }

    if (prepared.segTranscript) {
      combinedTranscript += ` ${prepared.segTranscript}`;
    }

    const segDerived = deriveTitleAndQuoteFromTranscript({
      transcript: prepared.segTranscript,
      speaker: item.speaker,
      sourceTitle: item.title,
      isCountdown: false,
      itemCount: 1,
    });
    const cleanSegTitle = !isJunkSourceTitle(item.title)
      ? stripEmojisAndNoise(item.title).slice(0, 68)
      : segDerived.thumbQuote.slice(0, 68);

    const plannedVisualBeats = await planWisdomVisualBeats({
      captions: prepared.captionPages,
      transcript: prepared.segTranscript,
      durationSec: prepared.exactDurSec,
      speaker: String(item.speaker || "Speaker"),
      title: cleanSegTitle || "Life Wisdom",
      fps: FPS,
    });
    const visualBeats =
      i === 0 && Array.isArray(opts.editorBeats) && opts.editorBeats.length > 0
        ? applyWisdomEditorOverrides(plannedVisualBeats, opts.editorBeats)
        : plannedVisualBeats;

    segments.push({
      id: item.id || `seg-${i + 1}`,
      countdownNumber: isCountdown ? i + 1 : undefined,
      title: cleanSegTitle || "Life Wisdom",
      speaker: String(item.speaker || "Wisdom").slice(0, 40),
      sourceCredit: String(item.sourceUrl || ""),
      videoSrc: prepared.videoRel,
      faceImageSrc: i === 0 && leadFaceRel ? leadFaceRel : undefined,
      speakerCutoutSrc: i === 0 && leadCutoutRel ? leadCutoutRel : undefined,
      videoDurationFrames: Math.max(60, Math.round(prepared.exactDurSec * FPS)),
      durationInFrames: Math.max(60, Math.round(prepared.exactDurSec * FPS)),
      captions: prepared.captionPages,
      visualBeats,
    });
  }

  const pkg = await craftWisdomPackaging({
    speaker: pickedItems[0]?.speaker || "Speaker",
    transcript: combinedTranscript.trim(),
    sourceTitle: opts.customTitle || pickedItems[0]?.title || "Life Wisdom",
    isCountdown,
    itemCount: pickedItems.length,
  });

  const resolvedCustomTitle = opts.customTitle ? stripEmojisAndNoise(opts.customTitle) : "";
  const finalTitle = String(resolvedCustomTitle || pkg.youtubeTitle).trim().slice(0, 96);
  const thumbMode = normalizeThumbnailMode(opts.thumbMode || opts.thumb_mode || "video-frame");
  const thumbPath = path.join(exportsDir, `${projectId}_THUMB.jpg`);
  const videoPath = path.join(exportsDir, `${projectId}_FINAL.mp4`);

  if (thumbMode === "video-frame") {
    console.log("[WISDOM:THUMB] Video Frame mode enabled; will extract sharpest frame from finished MP4.");
  } else {
    const thumbComp = await selectComposition({
      serveUrl,
      id: "QabWisdomThumb",
      inputProps: {
        faceImageSrc: leadFaceRel || pickedItems[0]?.thumbnailUrl || undefined,
        speakerCutoutSrc: leadCutoutRel || undefined,
        fullTitle: finalTitle.replace(/\s*#shorts\b/gi, "").trim(),
        quoteText: pkg.thumbQuote,
        speakerName: pickedItems[0]?.speaker || "",
        topicTag: pkg.topicTag || "LIFE WISDOM",
        brandHandle: "@qabid1",
      },
    });
    await renderStill({
      composition: thumbComp,
      serveUrl,
      output: thumbPath,
      imageFormat: "jpeg",
      jpegQuality: 92,
      inputProps: thumbComp.props,
    });
    console.log(`[WISDOM:THUMB] Rendered full-color portrait quote thumbnail -> ${thumbPath}`);
  }

  const musicDir = path.join(PATHS.automation, "public", "audio", "music");
  const musicOrder = [
    "doc-noir-piano.mp3",
    "doc-soul-lofi.mp3",
    "doc-warm-biography.mp3",
    "doc-tech-ambient.mp3",
  ];
  const reqTrack = String(opts.musicTrack || "").trim();
  let musicSrc;
  let musicBaseVolume = 0.018;
  if (reqTrack === "none" || reqTrack === "off") {
    musicSrc = undefined;
    musicBaseVolume = 0;
  } else if (reqTrack && /^[a-z0-9_.-]+\.mp3$/i.test(reqTrack) && fs.existsSync(path.join(musicDir, reqTrack))) {
    musicSrc = `audio/music/${reqTrack}`;
  } else {
    const foundMusic = musicOrder.find((name) => fs.existsSync(path.join(musicDir, name)));
    musicSrc = foundMusic ? `audio/music/${foundMusic}` : undefined;
  }
  if (reqTrack !== "none" && reqTrack !== "off" && opts.musicVolume !== undefined && opts.musicVolume !== null && opts.musicVolume !== "") {
    const v = Number(opts.musicVolume);
    if (Number.isFinite(v)) musicBaseVolume = Math.max(0, Math.min(0.2, v));
  }

  const resolvedEditStyle = normalizeShortEditStyle(opts.editStyle || opts.edit_style || "original");
  const jobProps = {
    projectId,
    title: finalTitle,
    aspect: requestedAspect,
    isCountdown,
    editStyle: resolvedEditStyle,
    brandName: "QAB",
    brandHandle: "@qabid1",
    fps: FPS,
    durationInFrames: segments.reduce((a, s) => a + s.durationInFrames + (isCountdown ? 42 : 0), 0) + (isCountdown || requestedAspect === "16:9" ? 60 : 0),
    segments,
    musicSrc,
    musicBaseVolume,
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
    chromiumOptions: getRemotionChromiumOptions(),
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

  if (thumbMode === "video-frame") {
    const frameThumb = await extractBestVideoFrameThumbnail({
      videoPath,
      outPath: thumbPath,
      aspect: requestedAspect,
      workDir,
      skipStartSec: 0.8,
      skipEndSec: 0.8,
    });
    console.log(
      `[WISDOM:THUMB] Extracted sharpest video frame (t=${frameThumb.timestampSec}s, yAvg=${frameThumb.yAvg}, score=${frameThumb.score}) -> ${thumbPath}`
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
          youtubeDescription: `${pkg.captionNote}\n\nLife Takeaway: ${pkg.lifeApplication}\n\nFeatured Messages:\n${descSources}\n\n#wisdom #lifelessons #mindset #motivation #speech #perspective`,
          tags: ["wisdom", "lifelessons", "mindset", "motivation", "speech", "perspective"],
        },
        formatLabel: isCountdown
          ? `Wisdom Countdown (${requestedAspect})`
          : `Wisdom Speech (${requestedAspect})`,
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
  const pubSet = new Set(latestDb.publishedUrls || []);
  for (const row of latestDb.items) {
    if (idSet.has(row.id)) {
      row.status = youtubeUrl ? "PUBLISHED" : "RENDERED";
      row.youtubeUrl = youtubeUrl || row.youtubeUrl || "";
      row.renderedTitle = finalTitle;
      row.publishedAt = new Date().toISOString();
    }
  }
  if (youtubeUrl) {
    for (const u of [...originalSourceUrls, ...pickedItems.map((x) => x?.sourceUrl)]) {
      const k = normalizeWisdomUrlKey(u);
      if (k) pubSet.add(k);
    }
  }
  latestDb.publishedUrls = Array.from(pubSet).slice(0, 500);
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
      Notes: "Wisdom Studio local/dry render",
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
    else if (a.startsWith("--edit-style=")) cfg.editStyle = a.slice(13);
    else if (a.startsWith("--thumb-mode=")) cfg.thumbMode = normalizeThumbnailMode(a.slice(13));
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
