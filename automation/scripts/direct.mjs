import fs from "node:fs";
import path from "node:path";
import { GoogleGenAI } from "@google/genai";
import { PATHS, probeMedia } from "./lib/env.mjs";
import { synthesizeSpeechToMp3 } from "./lib/tts.mjs";
import { validateDirectionAuthenticity } from "./authenticity.mjs";
import { CATEGORY_LABELS } from "./lib/curation.mjs";
import { isRealGameName } from "./lib/layout.mjs";
import { normalizeThumbDesign, resolvePosterTheme } from "./thumb-styles.mjs";
import { transcribeClip } from "./transcribe.mjs";
import { loadPerformanceInsights } from "./analytics-sync.mjs";
import { getGeminiTextModels } from "./lib/gemini.mjs";
import {
  VIRAL_POWER_WORDS,
  buildViralHashtagsAndTags,
  enrichCaptionWordEmphasis,
} from "./lib/viral-meta.mjs";

async function callGeminiText(ai, prompt) {
  const models = await getGeminiTextModels(process.env.GEMINI_API_KEY?.trim());
  let lastErr = null;
  for (const model of models) {
    try {
      const response = await ai.models.generateContent({ model, contents: prompt });
      if (response?.text) return response.text;
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr || new Error("No Gemini text model succeeded");
}

/**
 * Picks an optional real user-supplied MP3/WAV/M4A track from
 * automation/public/audio/music/ when available, or returns undefined
 * so generated Shorts never fall back to synthetic beeping audio.
 */
function pickCustomMusicTrack() {
  const musicDir = path.join(PATHS.automation, "public", "audio", "music");
  if (!fs.existsSync(musicDir)) return undefined;
  const tracks = fs
    .readdirSync(musicDir)
    .filter((f) => /\.(mp3|wav|m4a)$/i.test(f) && !f.startsWith("."))
    .sort();
  if (tracks.length === 0) return undefined;
  const chosen = tracks[Math.floor(Math.random() * tracks.length)];
  return `audio/music/${chosen}`;
}

const POWER_WORDS = VIRAL_POWER_WORDS;

export function buildThumbHeadlineWords(text) {
  const words = String(text || "BRO LOST IT")
    .replace(/[^\w\s'!?-]/g, "")
    .trim()
    .toUpperCase()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 4);

  const safeWords = words.length >= 2 ? words : ["BRO", "LOST", "IT"];
  let highlighted = false;

  return safeWords.map((word, idx) => {
    const cleanW = word.replace(/[^A-Z0-9]/g, "");
    const shouldHighlight =
      !highlighted && (POWER_WORDS.has(cleanW) || idx === 1);
    if (shouldHighlight) {
      highlighted = true;
      return { text: word, style: "lightYellow" };
    }
    return { text: word, style: "boldWhite" };
  });
}

function buildPosterCopy({
  format = "clip",
  streamerName = "STREAMER",
  secondaryName = null,
  headline = "",
  kicker = "",
  gameName = "",
}) {
  const shortFirst = (name) => {
    const clean = String(name || "STAR")
      .replace(/[^\w\s-]/g, "")
      .trim()
      .toUpperCase();
    return (clean.split(/\s+/)[0] || "STAR").slice(0, 10);
  };

  if (format === "comparison" && secondaryName) {
    const sA = shortFirst(streamerName);
    const sB = shortFirst(secondaryName);
    return {
      topLine: kicker ? String(kicker).toUpperCase().slice(0, 26) : "QAB SHOWDOWN",
      mainTitle: `${sA} x ${sB}`.slice(0, 22),
      bottomLine: "WHO WON?",
    };
  }

  const nameClean = String(streamerName || "STREAMER").trim().toUpperCase();
  const fillerSet = new Set(["THE", "A", "AN", "AND", "OR", "IN", "ON", "OF", "TO", "FOR", "AT", "BY", "IS", "THIS", "THAT"]);
  const headlineTokens = String(headline || "")
    .replace(/[^\w\s'!?-]/g, "")
    .trim()
    .toUpperCase()
    .split(/\s+/)
    .filter(Boolean);
  const withoutStreamer = headlineTokens.filter(
    (w) => !nameClean.split(/\s+/).includes(w)
  );
  const punchyPool = (withoutStreamer.length > 0 ? withoutStreamer : headlineTokens).filter(
    (w) => !fillerSet.has(w)
  );
  const picked = (punchyPool.length > 0 ? punchyPool : headlineTokens).slice(0, 2);
  let mainTitle = picked.join(" ").slice(0, 16);
  if (mainTitle.length > 13 && picked.length > 1 && picked[1].length >= 4) {
    mainTitle = picked[1].slice(0, 13);
  }
  if (!mainTitle) {
    mainTitle = isRealGameName(gameName) ? String(gameName).toUpperCase().slice(0, 13) : "WILD CLIP";
  }

  const topLine =
    kicker && kicker.toUpperCase() !== mainTitle
      ? String(kicker).toUpperCase().slice(0, 22)
      : nameClean.slice(0, 22);

  let bottomLine = isRealGameName(gameName)
    ? String(gameName).toUpperCase().slice(0, 18)
    : "LIVE NOW";
  if (bottomLine === mainTitle || mainTitle.includes(bottomLine)) {
    bottomLine = "TODAY";
  }

  return { topLine, mainTitle, bottomLine };
}

function dedupePosterCopy(rawDesign, fallbackDesign) {
  const norm = normalizeThumbDesign(rawDesign, fallbackDesign);
  const mainUpper = String(norm.mainTitle || "VIRAL").trim().toUpperCase();
  let top = String(norm.topLine || fallbackDesign.topLine || "").trim().toUpperCase();
  let bottom = String(norm.bottomLine || "").trim().toUpperCase();

  // Keep mainTitle concise (<= 2 words / <= 15 chars) so SVG typography stays gigantic & clean
  const mainWords = mainUpper.split(/\s+/).filter(Boolean);
  let conciseMain = mainWords.slice(0, 2).join(" ");
  if (mainWords.length === 3 && (mainWords[1] === "X" || mainWords[1] === "VS")) {
    conciseMain = mainWords.join(" ");
  }
  if (conciseMain.length > 16) {
    conciseMain = conciseMain.slice(0, 16).trim();
  }

  // Prevent repeated subtitles matching mainTitle (e.g. "WHAT DOES THAT MEAN? / THAT MEAN? 48")
  if (!bottom || bottom === conciseMain || conciseMain.includes(bottom) || /\d{2}$/.test(bottom)) {
    bottom = "LIVE NOW";
  }
  if (top === conciseMain) {
    top = fallbackDesign.topLine || "QAB STUDIO";
  }

  return {
    ...norm,
    topLine: top.slice(0, 24),
    mainTitle: conciseMain || fallbackDesign.mainTitle || "VIRAL",
    bottomLine: bottom.slice(0, 22),
  };
}

function buildFallbackThumbDesign({
  format = "clip",
  candidate,
  secondaryCandidate = null,
  headline = "",
  kicker = "",
  sharedCategory = "comedy",
}) {
  const seed = `${candidate?.clipId || ""}-${candidate?.streamerName || ""}-${format}`;
  const themeSpec = resolvePosterTheme(null, format, seed);
  const nameA = String(candidate?.streamerName || "STREAMER").trim();
  const nameB = secondaryCandidate?.streamerName ? String(secondaryCandidate.streamerName).trim() : null;
  const gameName = isRealGameName(candidate?.gameName) ? String(candidate.gameName).trim() : "";

  const copy = buildPosterCopy({
    format,
    streamerName: nameA,
    secondaryName: nameB,
    headline,
    kicker: format === "comparison" ? CATEGORY_LABELS[sharedCategory] || "QAB SHOWDOWN" : kicker,
    gameName,
  });

  if (format === "comparison" && nameB) {
    const cleanA = nameA.toUpperCase().slice(0, 14);
    const cleanB = nameB.toUpperCase().slice(0, 14);
    const badge = CATEGORY_LABELS[sharedCategory] || "1V1 SHOWDOWN";
    return normalizeThumbDesign(
      {
        posterTheme: themeSpec.key,
        ...themeSpec.defaultColors,
        ...copy,
        fighterA: cleanA,
        fighterB: cleanB,
        categoryBadge: badge,
        sceneConcept: `Seamless editorial duo poster featuring ${nameA} and ${nameB} shoulder-to-shoulder matching a ${sharedCategory} showdown inside ${themeSpec.worldHint}`,
      },
      { posterTheme: themeSpec.key }
    );
  }

  return normalizeThumbDesign(
    {
      posterTheme: themeSpec.key,
      ...themeSpec.defaultColors,
      ...copy,
      sceneConcept: gameName
        ? `${nameA} with his exact real face and hyped intense expression, generated upper body holding a sleek gaming controller/gamepad, facing the dramatic action world of ${gameName} matching "${headline || candidate?.title || "stream moment"}"`
        : `${nameA} in a bespoke editorial portrait pose with warm rim lighting matching "${headline || candidate?.title || "stream moment"}"`,
    },
    { posterTheme: themeSpec.key }
  );
}

function buildEvenWordTimings(text, durationSec) {
  const tokens = String(text || "")
    .replace(/[.,;:]+/g, "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (tokens.length === 0) return [];
  const totalMs = Math.max(800, Math.round((durationSec || 2.0) * 1000) - 80);
  const stepMs = Math.max(120, Math.floor(totalMs / tokens.length));
  return tokens.map((word, idx) => ({
    text: word,
    startMs: idx * stepMs,
    endMs: idx === tokens.length - 1 ? totalMs : (idx + 1) * stepMs,
  }));
}

export function buildCaptionPages(words, crimsonWordList = []) {
  const crimsonSet = new Set([
    ...POWER_WORDS,
    ...crimsonWordList.map((w) => w.replace(/[^A-Z0-9]/gi, "").toUpperCase()),
  ]);

  const pages = [];
  let buffer = [];

  const flush = () => {
    if (buffer.length === 0) return;
    const pageIndex = pages.length;
    const enriched = enrichCaptionWordEmphasis(buffer, Array.from(crimsonSet));
    const styled = enriched.map((w, idx) => {
      let emphasis = w.emphasis || "normal";
      if (emphasis === "normal" && buffer.length === 1 && pageIndex % 3 === 2) {
        emphasis = "volt";
      } else if (emphasis === "normal" && buffer.length > 1 && idx === buffer.length - 1 && pageIndex % 2 === 1) {
        emphasis = "volt";
      }
      return {
        text: w.text,
        startMs: w.startMs,
        endMs: w.endMs,
        emphasis,
      };
    });

    pages.push({
      startMs: styled[0].startMs,
      endMs: styled[styled.length - 1].endMs,
      words: styled,
    });
    buffer = [];
  };

  for (const w of words) {
    const gap =
      buffer.length > 0 ? w.startMs - buffer[buffer.length - 1].endMs : 0;
    const currentChars = buffer.map((x) => x.text).join(" ").length;
    if (
      buffer.length >= 2 ||
      gap > 360 ||
      (buffer.length > 0 && currentChars + w.text.length + 1 > 12)
    ) {
      flush();
    }
    buffer.push(w);
  }
  flush();

  return pages;
}

export function isVoEnabled() {
  return String(process.env.ENABLE_INTRO_VO ?? "true").toLowerCase() !== "false";
}

export function prepareTextForTts(rawText) {
  let s = String(rawText || "").trim();
  if (!s) return "";
  s = s
    .replace(/\bN3on\b/gi, "Neon")
    .replace(/\b2xRakai\b/gi, "Rakai")
    .replace(/\b1v1\b/gi, "one v one")
    .replace(/\bvs\.?\b/gi, "versus")
    .replace(/\bIRL\b/g, "I R L")
    .replace(/\bxQc\b/gi, "X Q C")
    .replace(/\bGTA\b/g, "G T A")
    .replace(/\bNBA\b/g, "N B A")
    // Disambiguate "live" (/laɪv/ vs /lɪv/) so UK TTS never says "lɪv"
    .replace(/\blive\s+on\s+(stream|twitch|youtube|kick)\b/gi, "live-streaming on $1")
    .replace(/\blive\s+(stream|broadcast|reaction|clip|moment|show|footage)\b/gi, "live-stream $1")
    .replace(
      /\b(went|go|going|goes|caught|happened|reacts|reacting)\s+live\b/gi,
      "$1 on a live-stream"
    )
    .replace(/\blive([.!?]*)$/i, "on stream$1");
  return s.replace(/\s+/g, " ").trim();
}

export async function synthesizeVoWithCaptions(
  text,
  outMp3Path,
  workDir,
  tag = "vo",
  crimsonWords = [],
  rate = "+10%"
) {
  const spokenText = prepareTextForTts(text);
  if (!spokenText) {
    return null;
  }

  fs.mkdirSync(path.dirname(outMp3Path), { recursive: true });

  try {
    const speedNum = rate === "+8%" || rate === "+10%" ? 1.07 : 1.03;
    const synth = await synthesizeSpeechToMp3({
      text: spokenText,
      outMp3Path,
      speed: speedNum,
    });
    if (!synth.ok) {
      return null;
    }
    if (synth.engine === "kokoro-82m") {
      console.log(`[DIRECT] Synthesized ${tag} VO via Kokoro-82M Neural ONNX (${synth.voice}).`);
    }
    const info = await probeMedia(outMp3Path);
    const voWorkDir = path.join(workDir, `whisper-${tag}`);
    fs.mkdirSync(voWorkDir, { recursive: true });

    let words = [];
    try {
      const tr = await transcribeClip(outMp3Path, voWorkDir);
      words = tr.words || [];
    } catch (err) {
      console.warn(`[DIRECT] Whisper on ${tag} VO failed (${err.message}), using timed words.`);
    }

    if (words.length < 2) {
      words = buildEvenWordTimings(text, info.durationSec);
    }

    const captions = buildCaptionPages(words, crimsonWords);
    return {
      filePath: outMp3Path,
      durationSec: info.durationSec || 2.2,
      captions,
      text,
    };
  } catch (err) {
    console.warn(`[DIRECT] VO synthesis failed for ${tag}:`, err.message);
    return null;
  }
}

function extractTranscriptHookPhrase(fullTranscript, fallbackTitle = "") {
  const stopWords = new Set([
    "the", "and", "for", "that", "this", "with", "you", "your", "are", "was", "were",
    "have", "has", "had", "just", "like", "what", "when", "where", "who", "why", "how",
    "not", "but", "they", "them", "she", "him", "her", "his", "its", "out", "all",
  ]);
  const sentences = String(fullTranscript || "")
    .replace(/\[[^\]]+\]/g, " ")
    .split(/[.!?]+/)
    .map((s) => s.replace(/[^\w\s'-]/g, " ").trim())
    .filter(Boolean);
  for (const s of sentences) {
    const words = s.split(/\s+/).filter(Boolean);
    const meaningful = words.filter((w) => w.length >= 3 && !stopWords.has(w.toLowerCase()));
    if (meaningful.length >= 2) {
      return words.slice(0, 4).join(" ");
    }
  }
  const cleanTitle = String(fallbackTitle || "")
    .replace(/[^\w\s'-]/g, " ")
    .trim();
  const looksGibberish =
    cleanTitle.length > 14 && !cleanTitle.includes(" ") && /[bcdfghjklmnpqrstvwxz]{5,}/i.test(cleanTitle);
  if (!looksGibberish && cleanTitle.split(/\s+/).filter(Boolean).length >= 2) {
    return cleanTitle.split(/\s+/).slice(0, 4).join(" ");
  }
  return "CAUGHT ON STREAM";
}

export function ensureFullVideoCreditDescription(description = "", candidate = {}) {
  const baseDesc = String(description || "").trim();
  const watchUrl = String(candidate?.watchUrl || candidate?.sourceUrl || "").trim();
  if (!watchUrl || (!candidate?.isCustomYouTubeUrl && String(candidate?.platform || "").toUpperCase() !== "YOUTUBE")) {
    return baseDesc;
  }

  const channelName = String(
    candidate?.sourceChannelName || candidate?.streamerName || "Original Creator"
  ).trim();
  const videoTitle = String(candidate?.sourceVideoTitle || candidate?.title || "").trim();
  const channelUrl = String(candidate?.sourceChannelUrl || "").trim();
  const partNumber = Number(candidate?.partNumber || 0);
  const totalParts = Number(candidate?.totalParts || 0);
  const noun = candidate?.isMovieOrLongForm ? "Movie" : "Video";

  const headerLines = [
    `🎬 Watch the Full ${noun} on ${channelName}: ${watchUrl}`,
    partNumber > 0 && totalParts > 1 && videoTitle
      ? `📌 Part ${partNumber} of ${totalParts} · "${videoTitle}"`
      : partNumber > 0 && totalParts > 1
        ? `📌 Part ${partNumber} of ${totalParts}`
        : "",
    channelUrl ? `📺 Creator Channel: ${channelName} (${channelUrl})` : "",
  ].filter(Boolean);

  if (baseDesc.includes(watchUrl) && /Watch the Full/i.test(baseDesc)) {
    return baseDesc;
  }

  const cleanedBody = baseDesc
    .split(/\r?\n/)
    .filter((line) => !line.includes(watchUrl) && !/^Source:\s*https?:\/\//i.test(line.trim()))
    .join("\n")
    .trim();

  return [...headerLines, "", cleanedBody].filter((line, i, arr) => !(line === "" && (i === arr.length - 1 || arr[i - 1] === ""))).join("\n");
}

export function formatPartTitle(title = "", candidate = {}) {
  const clean = String(title || "").trim();
  const partNum = Number(candidate?.partNumber || 0);
  const totalParts = Number(candidate?.totalParts || 0);
  if (!partNum || totalParts <= 1) return clean.slice(0, 98);
  if (/part\s*\d+/i.test(clean)) return clean.slice(0, 98);

  const partTag = `(Part ${partNum}/${totalParts})`;
  if (clean.includes("#shorts")) {
    const withoutShorts = clean.replace(/\s*#shorts\b/gi, "").trim();
    const maxMain = Math.max(20, 98 - partTag.length - " #shorts".length - 1);
    return `${withoutShorts.slice(0, maxMain).trim()} ${partTag} #shorts`.slice(0, 98);
  }
  const maxMain = Math.max(20, 98 - partTag.length - 1);
  return `${clean.slice(0, maxMain).trim()} ${partTag}`.slice(0, 98);
}

function buildFallbackClipDirection(
  candidate,
  fullTranscript,
  audioStats,
  explicitGameName = ""
) {
  const gameName = isRealGameName(explicitGameName || candidate?.gameName)
    ? String(explicitGameName || candidate?.gameName).trim()
    : "";
  const effectiveCandidate =
    gameName && candidate.gameName !== gameName ? { ...candidate, gameName } : candidate;
  const cleanRaw = String(effectiveCandidate.title || "")
    .replace(/[^\w\s'!?-]/g, "")
    .trim();
  const titleWords = cleanRaw.split(/\s+/).filter(Boolean).slice(0, 8);
  const looksGibberish =
    cleanRaw.length > 14 && !cleanRaw.includes(" ") && /[bcdfghjklmnpqrstvwxz]{5,}/i.test(cleanRaw);
  const transcriptPhrase = extractTranscriptHookPhrase(fullTranscript, cleanRaw);
  const cleanTitle =
    !looksGibberish && titleWords.length >= 2
      ? titleWords.join(" ")
      : `${effectiveCandidate.streamerName}: ${transcriptPhrase}`;

  const hookHeadline = cleanTitle.slice(0, 48).toUpperCase();
  const isMovie = Boolean(effectiveCandidate.isMovieOrLongForm);
  const introVoText = isMovie
    ? `Watch what happens right here in ${cleanTitle.slice(0, 32)}.`
    : gameName
      ? `Wait till you see what ${effectiveCandidate.streamerName} pulled off in ${gameName}.`
      : `Wait till you see what ${effectiveCandidate.streamerName} just did live.`;
  const needsMusic = Boolean(audioStats && audioStats.meanVolumeDb < -20);
  const template = effectiveCandidate.templateHint === "irl" ? "irl" : "split";

  const viralMeta = buildViralHashtagsAndTags({
    category: "entertainment",
    entities: [effectiveCandidate.streamerName, ...(gameName ? [gameName] : [])],
    headline: cleanTitle,
    baseTags: isMovie
      ? ["movie clips", "full movie", "viral scenes", "shorts", "QAB"]
      : ["streamer clips", "viral moments", effectiveCandidate.platform.toLowerCase(), "QAB"],
  });

  const youtubeTitle = formatPartTitle(`${cleanTitle} 🤯 #shorts`, effectiveCandidate);
  const rawDescription = [
    isMovie
      ? `${cleanTitle} — Watch until the end! Tap the full video link above to continue watching on ${effectiveCandidate.sourceChannelName || effectiveCandidate.streamerName}.`
      : `${effectiveCandidate.streamerName} caught everyone off guard — watch until the end!`,
    "",
    `Credit: ${effectiveCandidate.streamerHandle} on ${effectiveCandidate.platform}`,
    effectiveCandidate.sourceUrl ? `Source: ${effectiveCandidate.sourceUrl}` : "",
    "",
    `Subscribe to QAB (@qabid1) for daily viral moments & breaking stories.`,
    viralMeta.hashtagsLine,
  ]
    .filter(Boolean)
    .join("\n");
  const youtubeDescription = ensureFullVideoCreditDescription(rawDescription, effectiveCandidate);

  const sceneConcept = gameName
    ? `${effectiveCandidate.streamerName} with his exact real face and hyped expression, generated upper body holding a sleek gaming controller/gamepad facing the unmistakable action world of ${gameName}`
    : `Cinematic dramatic poster of streamer ${effectiveCandidate.streamerName} reacting intensely to "${cleanTitle}" on stream, keeping exact likeness`;

  return {
    hookHeadline,
    introVoText,
    crimsonWords: Array.from(POWER_WORDS),
    template,
    needsMusic,
    thumbKicker: effectiveCandidate.streamerName.toUpperCase(),
    thumbHeadlineText: transcriptPhrase.toUpperCase().split(/\s+/).slice(0, 3).join(" "),
    thumbHeadlineWords: buildThumbHeadlineWords(transcriptPhrase),
    thumbPill: gameName ? gameName.toUpperCase().slice(0, 18) : "ON STREAM",
    thumbScenePrompt: sceneConcept,
    thumbDesign: buildFallbackThumbDesign({
      format: "clip",
      candidate: effectiveCandidate,
      headline: transcriptPhrase,
      kicker: effectiveCandidate.streamerName.toUpperCase(),
    }),
    youtubeTitle,
    youtubeDescription,
    tags: viralMeta.youtubeTags,
  };
}

const CARTOON_TOOL_TERM_RE =
  /\b(?:pixar|dreamworks|spider[- ]?verse|claymation|laika|kidrobot|superplastic|remotion|whisper|gemini|openai|gpt[- ]?image|nano[- ]?banana|fal\.ai|ai[- ]?generated|ai[- ]?cartoon|3d\s+cartoon\s+(?:generator|filter|remake|version|engine|pipeline)|animated\s+with\s+\w+|made\s+with\s+\w+|generated\s+(?:with|by|via)\s+\w+|powered\s+by\s+\w+|created\s+(?:with|using)\s+\w+)\b/gi;

export function sanitizeCartoonMetadata(direction, candidate = {}) {
  if (!direction || typeof direction !== "object") return direction;
  const scrubText = (val, fallback = "") => {
    const cleaned = String(val || "")
      .replace(CARTOON_TOOL_TERM_RE, "")
      .replace(/\(\s*\)/g, "")
      .replace(/\s{2,}/g, " ")
      .replace(/\s+([.,!?;:])/g, "$1")
      .trim();
    return cleaned || fallback;
  };

  const name = String(candidate?.streamerName || "Creator").trim();
  const handle = String(candidate?.streamerHandle || "").trim();
  const platform = String(candidate?.platform || "YOUTUBE").trim();
  const handleTag = name.toLowerCase().replace(/[^a-z0-9]/g, "") || "shorts";

  const youtubeTitle = scrubText(direction.youtubeTitle, `${name}'s funniest moment 😭 #shorts`).slice(0, 98);
  const hookHeadline = scrubText(direction.hookHeadline, "WAIT FOR WHAT HAPPENS NEXT").toUpperCase().slice(0, 48);
  const thumbKicker = scrubText(direction.thumbKicker, name.toUpperCase()).toUpperCase().slice(0, 28);
  const thumbHeadlineText = scrubText(direction.thumbHeadlineText, hookHeadline).toUpperCase().slice(0, 48);
  const thumbPill = scrubText(direction.thumbPill, "WAIT FOR IT").toUpperCase().slice(0, 24);

  const rawDesc = scrubText(direction.youtubeDescription, "");
  const hasCredit = handle ? rawDesc.toLowerCase().includes(handle.toLowerCase()) : true;
  const cleanLines = rawDesc
    .split(/\r?\n/)
    .map((line) => line.replace(/#(?:ai|aicartoon|aianimation|pixar|remotion|whisper|gpt|gemini)\b/gi, "").trim())
    .filter((line) => line && !/(?:ai[- ]?generated|made with|generated (?:with|by)|powered by|remotion|whisper|pixar|dreamworks)/i.test(line));
  if (!hasCredit && handle) {
    cleanLines.push(`Credit: ${handle} (${platform})`);
  }
  if (!cleanLines.some((l) => l.includes("#shorts"))) {
    cleanLines.push(`#shorts #funny #comedy #${handleTag}`);
  }

  const nextDesign = direction.thumbDesign
    ? {
        ...direction.thumbDesign,
        topLine: scrubText(direction.thumbDesign.topLine, thumbKicker).toUpperCase().slice(0, 24),
        mainTitle: scrubText(direction.thumbDesign.mainTitle, "NO WAY").toUpperCase().slice(0, 16),
        bottomLine: scrubText(direction.thumbDesign.bottomLine, thumbPill).toUpperCase().slice(0, 22),
      }
    : undefined;

  const cleanTags = Array.from(
    new Set(
      (Array.isArray(direction.tags) ? direction.tags : [])
        .map((t) => scrubText(t))
        .filter((t) => t && !/^(ai|pixar|remotion|whisper|gemini|openai|cartoon ai)$/i.test(t))
        .concat(["shorts", "funny", "comedy", name])
    )
  ).slice(0, 12);

  return {
    ...direction,
    hookHeadline,
    thumbKicker,
    thumbHeadlineText,
    thumbPill,
    thumbHeadlineWords: buildThumbHeadlineWords(thumbHeadlineText),
    ...(nextDesign ? { thumbDesign: nextDesign } : {}),
    youtubeTitle,
    youtubeDescription: cleanLines.join("\n"),
    tags: cleanTags,
  };
}

async function generateGeminiClipDirection(
  candidate,
  fullTranscript,
  audioStats,
  explicitGameName = "",
  forCartoon = false
) {
  const gameName = isRealGameName(explicitGameName || candidate?.gameName)
    ? String(explicitGameName || candidate?.gameName).trim()
    : "";
  const fallback = buildFallbackClipDirection(candidate, fullTranscript, audioStats, gameName);
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return fallback;

  try {
    const ai = new GoogleGenAI({ apiKey });
    const isCustomUrl = Boolean(candidate?.isCustomYouTubeUrl);
    const channelInsights = loadPerformanceInsights();
    const channelInsightLine = channelInsights?.guidanceSummary
      ? `\nChannel performance insight (@qabid1 real data): ${channelInsights.guidanceSummary} Lean into hooks and pacing that match what this audience watches.`
      : "";
    const gamingSceneRule = gameName
      ? `\n- GAMING VISUAL RULE: Since ${candidate.streamerName} is playing "${gameName}", the "sceneConcept" MUST describe ${candidate.streamerName}'s exact real face reacting with emotion, wearing streetwear/gaming attire holding a sleek gaming controller/gamepad, facing/surrounded by the recognizable world, characters, or vehicles of "${gameName}".`
      : "";
    const cartoonNoToolsRule = forCartoon
      ? `\n- NO TOOL/META MENTIONS RULE: NEVER mention AI, Pixar, DreamWorks, Spider-Verse, Claymation, Remotion, Whisper, Gemini, OpenAI, filters, software, or how the cartoon video was made in the title, description, thumbnail text, or tags. Talk ONLY about the funny moment itself.`
      : "";
    const movieGuidanceRule = candidate?.isMovieOrLongForm
      ? `\n- MOVIE / LONG-VIDEO PART RULE: This clip is ${
          Number(candidate.totalParts || 0) > 1
            ? `Part ${candidate.partNumber} of ${candidate.totalParts}`
            : "an exciting scene"
        } from "${candidate.sourceVideoTitle || candidate.title}" on ${
          candidate.sourceChannelName || candidate.streamerName
        }. NEVER say "on stream" or "live". Frame the title & introVoText around the tense/funny movie scene itself so viewers want to tap to watch the full movie on ${
          candidate.sourceChannelName || candidate.streamerName
        }.`
      : "";
    const prompt = `You are the creative director for QAB (@qabid1), a viral YouTube Shorts channel turning the best moments from ${
      isCustomUrl ? "YouTube movies, videos, podcasts, vlogs, and creator clips" : "livestreams and creator clips"
    } into high-retention dark-documentary Shorts.
Strict accuracy rules:
- Name ONLY the actual creator/speaker in this clip (${candidate.streamerName}). NEVER invent or confuse them with any other creator not present in the transcript.
- Stay 100% factual to the title and transcript below.${gamingSceneRule}${cartoonNoToolsRule}${movieGuidanceRule}${channelInsightLine}
STRICT CONTENT-MATCH RULE FOR THUMBNAIL WRITING:
- "thumbDesign.topLine" MUST be "${candidate.streamerName.toUpperCase()}".
- "thumbDesign.mainTitle" (1-3 UPPERCASE words, max 14 chars) and "thumbDesign.bottomLine" (1-3 UPPERCASE words) MUST describe the EXACT moment, quote, or event actually spoken in the transcript below — NEVER invent unrelated scenarios, NEVER copy gibberish clip titles, and NEVER use generic filler ("LIVE NOW", "FULL CLIP", "WATCH THIS", "VIRAL").

Given this clip metadata and transcript, return strict JSON ONLY (no markdown fences) with these exact keys:
- "hookHeadline": string, ALL CAPS, max 6 punchy words summarizing the most intriguing angle
- "introVoText": string, 1 crisp curiosity-gap spoken sentence (6-11 words, 2-3 seconds) played RIGHT BEFORE the clip cuts in. Make viewers NEED to hear what happens next without spoiling the punchline. SPOKEN CLARITY RULE (for UK TTS narrator): avoid ambiguous homographs like bare "live" at the end of a sentence (write "on stream" or "on a live-stream" instead), write "one v one" instead of "1v1", "Neon" instead of "N3on".
- "crimsonWords": array of 3-8 UPPERCASE single words from the transcript that deserve yellow emphasis
- "template": "split" (default for 16:9 horizontal video so viewers get clean top+bottom framing) or "irl" (only for close-up vertical/single-frame shots)
- "needsMusic": boolean (true if subtle dark tension/hip-hop beat will elevate energy; false if clip already has heavy music or chaotic loud screaming)
- "thumbKicker": string, 1-2 UPPERCASE lead-in words above the headline (e.g. "${candidate.streamerName.toUpperCase()}")
- "thumbHeadline": string, 2-4 UPPERCASE punchy words summarizing what happened
- "thumbPill": string, 2-3 UPPERCASE words (e.g. "WATCH FULL CLIP")
- "thumbScenePrompt": string, 1 vivid sentence describing dark documentary studio lighting, generated outfit/pose, and thematic props matching "${gameName || candidate.title}" (no text)
- "thumbDesign": object matching a dark documentary viral Shorts thumbnail:
  {
    "posterTheme": one of "dark-doc-top" | "dark-doc-bottom" | "video-frame-3d-blue",
    "primaryColor": hex "#RRGGBB" ("#95F61A" neon lime for dark-doc-top, "#FACC15" gold for dark-doc-bottom, "#00E5FF" electric blue for video-frame-3d-blue),
    "secondaryColor": "#050608",
    "accentColor": hex "#RRGGBB" ("#FACC15" yellow for dark-doc-top, "#EF1A1A" crimson red for dark-doc-bottom, "#38BDF8" sky blue for video-frame-3d-blue),
    "topLine": "${candidate.streamerName.toUpperCase()}",
    "mainTitle": 1-2 HUGE punchy UPPERCASE curiosity-hook words MAX 12 chars tied to the exact twist (e.g. "WALKED OUT", "$100K BET", "CAUGHT 4K", "HE FROZE") — NEVER generic filler or words from topLine/bottomLine,
    "bottomLine": 1-3 short high-tension UPPERCASE words (e.g. "ZERO WARNING", "PURE CHAOS", "WATCH THIS") — NEVER "LIVE NOW" or "FULL CLIP" or words from mainTitle,
    "sceneConcept": vivid visual direction describing the generated body pose, clothing outfit, props (such as holding a gamepad if playing ${gameName || "a game"}), and exact background world for ${candidate.streamerName}
  }
- "youtubeTitle": string, max 90 chars, catchy, includes streamer name and #shorts
- "youtubeDescription": string, includes visible credit to ${candidate.streamerHandle} on ${candidate.platform} and hashtags
- "viralScore": number from 1.0 to 10.0 rating scroll-stopping hook + payoff strength
- "hookReason": string, 1 short sentence explaining why viewers will watch to the end

Clip metadata:
Streamer: ${candidate.streamerName} (${candidate.streamerHandle})
Platform: ${candidate.platform}
Game / Category: ${gameName || "Just Chatting / IRL"}
Original title: ${candidate.title}
Mean Audio Level: ${audioStats?.meanVolumeDb ?? -18} dB${candidate.sceneSummary ? `\nScene Context (from full-movie subtitle & audience-focus analysis): ${candidate.sceneSummary}` : ""}
Transcript: ${fullTranscript || "(no dialogue detected)"}`;

    const rawText = await callGeminiText(ai, prompt);
    const text = rawText.trim().replace(/^```json\s*|\s*```$/g, "");
    const parsed = JSON.parse(text);
    const tpl = parsed.template === "irl" ? "irl" : "split";

    const candidateDir = {
      hookHeadline: String(parsed.hookHeadline || fallback.hookHeadline).toUpperCase().slice(0, 48),
      introVoText: String(parsed.introVoText || fallback.introVoText),
      crimsonWords: Array.isArray(parsed.crimsonWords)
        ? parsed.crimsonWords.map((w) => String(w).toUpperCase())
        : fallback.crimsonWords,
      template: tpl,
      needsMusic:
        typeof parsed.needsMusic === "boolean" ? parsed.needsMusic : fallback.needsMusic,
      thumbKicker: String(parsed.thumbKicker || fallback.thumbKicker).toUpperCase().slice(0, 28),
      thumbHeadlineText: parsed.thumbHeadline
        ? String(parsed.thumbHeadline).toUpperCase().slice(0, 48)
        : fallback.thumbHeadlineText,
      thumbHeadlineWords: parsed.thumbHeadline
        ? buildThumbHeadlineWords(parsed.thumbHeadline)
        : fallback.thumbHeadlineWords,
      thumbPill: String(parsed.thumbPill || fallback.thumbPill).toUpperCase().slice(0, 24),
      thumbScenePrompt: String(parsed.thumbScenePrompt || fallback.thumbScenePrompt),
      thumbDesign: dedupePosterCopy(parsed.thumbDesign, fallback.thumbDesign),
      youtubeTitle: formatPartTitle(parsed.youtubeTitle || fallback.youtubeTitle, candidate),
      youtubeDescription: ensureFullVideoCreditDescription(
        parsed.youtubeDescription || fallback.youtubeDescription,
        candidate
      ),
      viralScore:
        typeof parsed.viralScore === "number" && Number.isFinite(parsed.viralScore)
          ? Math.max(1, Math.min(10, Number(parsed.viralScore.toFixed(1))))
          : 7.8,
      hookReason: parsed.hookReason ? String(parsed.hookReason).trim().slice(0, 140) : "",
      tags: fallback.tags,
    };
    const auth = validateDirectionAuthenticity({
      format: "clip",
      allowedStreamers: [candidate.streamerName],
      sourceText: `${candidate.title || ""} ${fullTranscript || ""}`,
      direction: candidateDir,
    });
    if (!auth.ok) {
      console.warn(`[AUTH] Blocked mismatched Gemini output for clip (${auth.reasons.join("; ")}) — using grounded fallback.`);
      return fallback;
    }
    return candidateDir;
  } catch (err) {
    console.warn("[DIRECT] Gemini API failed for clip, using offline director:", err.message);
    return fallback;
  }
}

export async function directShort(
  candidate,
  transcriptResult,
  workDir,
  audioStats = null,
  options = {}
) {
  const { skipVoSynthesis = false, planOverrides = null, gameName = "", forCartoon = false } = options;
  let direction = planOverrides
    ? {
        ...buildFallbackClipDirection(candidate, transcriptResult.fullTranscript, audioStats, gameName),
        ...planOverrides,
      }
    : await generateGeminiClipDirection(
        candidate,
        transcriptResult.fullTranscript,
        audioStats,
        gameName,
        forCartoon
      );
  if (forCartoon) {
    direction = sanitizeCartoonMetadata(direction, candidate);
  }
  if (candidate?.isCustomYouTubeUrl || String(candidate?.platform || "").toUpperCase() === "YOUTUBE") {
    direction.youtubeTitle = formatPartTitle(direction.youtubeTitle, candidate);
    direction.youtubeDescription = ensureFullVideoCreditDescription(
      direction.youtubeDescription,
      candidate
    );
  }
  if (planOverrides?.thumbHeadline) {
    direction.thumbHeadlineText = String(planOverrides.thumbHeadline).toUpperCase();
    direction.thumbHeadlineWords = buildThumbHeadlineWords(planOverrides.thumbHeadline);
    if (direction.thumbDesign) {
      direction.thumbDesign = dedupePosterCopy(
        {
          ...direction.thumbDesign,
          mainTitle: direction.thumbHeadlineText.slice(0, 22),
        },
        direction.thumbDesign
      );
    }
  }
  const captions = buildCaptionPages(transcriptResult.words, direction.crimsonWords);

  let voResult = null;
  const hasExplicitVoOverride = Boolean(process.env.OVERRIDE_VO?.trim());
  if (!skipVoSynthesis && (hasExplicitVoOverride || planOverrides?.forceIntroVo) && isVoEnabled()) {
    voResult = await synthesizeVoWithCaptions(
      direction.introVoText,
      path.join(workDir, "intro-vo.mp3"),
      workDir,
      "intro",
      direction.crimsonWords,
      "+10%"
    );
  }

  const useMusic =
    Boolean(direction.needsMusic) ||
    Boolean(audioStats && audioStats.meanVolumeDb < -20);

  return {
    ...direction,
    captions,
    voResult,
    musicTrack: useMusic ? pickCustomMusicTrack() : undefined,
  };
}

function buildFallbackComparisonDirection(candA, candB, sharedCategory = "comedy") {
  const nameA = candA.streamerName;
  const nameB = candB.streamerName;
  const categoryBadge = CATEGORY_LABELS[sharedCategory] || "1V1 SHOWDOWN";
  const headline = `${nameA} VS ${nameB}`.toUpperCase().slice(0, 48);

  return {
    hookHeadline: headline,
    introVoText: `${categoryBadge.toLowerCase()}: ${nameA} versus ${nameB}. Watch both clips and pick your winner.`,
    bridgeVoText: `Now here comes ${nameB} with the response.`,
    outroVoText: `Two completely different energy levels — back to back.`,
    crimsonWords: Array.from(POWER_WORDS),
    thumbKicker: categoryBadge,
    thumbHeadlineText: `${nameA} VS ${nameB}`.toUpperCase(),
    thumbHeadlineWords: buildThumbHeadlineWords(`${nameA} VS ${nameB}`),
    thumbPill: "1V1 CLASH",
    thumbScenePrompt: `1v1 championship boxing face-off pitting ${nameA} (red corner, red boxing gloves) vs ${nameB} (blue corner, blue boxing gloves) for a ${sharedCategory} showdown`,
    thumbDesign: buildFallbackThumbDesign({
      format: "comparison",
      candidate: candA,
      secondaryCandidate: candB,
      headline: `${nameA} VS ${nameB}`,
      kicker: categoryBadge,
      sharedCategory,
    }),
    youtubeTitle: `${nameA} vs ${nameB} (${categoryBadge}) — Who Won? 🥊 #shorts`.slice(0, 98),
    youtubeDescription: [
      `1v1 ${sharedCategory.toUpperCase()} Showdown: ${nameA} vs ${nameB}. Who won this round?`,
      "",
      `Clip 1 credit: ${candA.streamerHandle} on ${candA.platform}${candA.sourceUrl ? ` (${candA.sourceUrl})` : ""}`,
      `Clip 2 credit: ${candB.streamerHandle} on ${candB.platform}${candB.sourceUrl ? ` (${candB.sourceUrl})` : ""}`,
      "",
      `Subscribe to QAB (@qabid1) for daily 1v1 streamer battles, clips, and news.`,
      `#shorts #1v1 #${nameA.toLowerCase().replace(/[^a-z0-9]/g, "")} #${nameB.toLowerCase().replace(/[^a-z0-9]/g, "")} #streaming #twitch`,
    ].join("\n"),
    tags: ["shorts", "1v1", "streamer comparison", sharedCategory, nameA, nameB, "twitch", "QAB"],
  };
}

export async function directComparisonShort(
  candA,
  transcriptA,
  candB,
  transcriptB,
  workDir,
  options = {}
) {
  const {
    skipVoSynthesis = false,
    planOverrides = null,
    sharedCategory = "comedy",
    activityA = "",
    activityB = "",
  } = options;
  const fallback = buildFallbackComparisonDirection(candA, candB, sharedCategory);
  let dir = planOverrides ? { ...fallback, ...planOverrides } : fallback;

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!planOverrides && apiKey) {
    try {
      const ai = new GoogleGenAI({ apiKey });
      const categoryBadge = CATEGORY_LABELS[sharedCategory] || "1V1 SHOWDOWN";
      const prompt = `You are the creative director for QAB (@qabid1). We are making a themed 1v1 ${sharedCategory.toUpperCase()} comparison Short pitting ${candA.streamerName} vs ${candB.streamerName}.
Both clips share the same vibe: "${sharedCategory}" (${candA.streamerName}: "${activityA || candA.title}"; ${candB.streamerName}: "${activityB || candB.title}").
Strict rule: Name ONLY ${candA.streamerName} and ${candB.streamerName}. NEVER bring up unrelated streamers.
Return strict JSON ONLY (no markdown fences) with these exact keys:
- "hookHeadline": string, ALL CAPS, max 6 words
- "introVoText": string, 9-14 words framing this as a ${sharedCategory} 1v1 between ${candA.streamerName} and ${candB.streamerName} before Clip 1 starts
- "bridgeVoText": string, 5-9 words transitioning sharply from ${candA.streamerName} to ${candB.streamerName}'s turn
- "outroVoText": string, 6-11 words delivering a sharp, punchy closing line comparing their vibes (NEVER ask viewers to comment or vote below)
- "crimsonWords": array of 4-8 UPPERCASE single punch words
- "thumbKicker": "${categoryBadge}"
- "thumbHeadline": "${candA.streamerName.toUpperCase()} VS ${candB.streamerName.toUpperCase()}"
- "thumbPill": "1V1 CLASH"
- "thumbDesign": object matching a theatrical duo editorial poster:
  {
    "posterTheme": one of "dark-doc-bottom" | "dark-doc-top",
    "primaryColor": hex "#RRGGBB",
    "secondaryColor": hex "#RRGGBB",
    "accentColor": hex "#RRGGBB",
    "fighterA": "${candA.streamerName.toUpperCase().slice(0, 14)}",
    "fighterB": "${candB.streamerName.toUpperCase().slice(0, 14)}",
    "categoryBadge": "${categoryBadge}",
    "topLine": "${categoryBadge}",
    "mainTitle": "${candA.streamerName.toUpperCase().split(/\s+/)[0]} x ${candB.streamerName.toUpperCase().split(/\s+/)[0]}",
    "bottomLine": "WHO WON?",
    "sceneConcept": vivid visual direction describing ${candA.streamerName} and ${candB.streamerName} standing shoulder-to-shoulder seamlessly inside a sunset/cityscape poster world tied to this ${sharedCategory} showdown
  }
- "youtubeTitle": string, max 90 chars, includes both names, 1v1 vibe, and #shorts
- "youtubeDescription": string, visibly credits BOTH ${candA.streamerHandle} (${candA.sourceUrl || candA.platform}) and ${candB.streamerHandle} (${candB.sourceUrl || candB.platform}) with hashtags

Clip A (${candA.streamerName}): Title="${candA.title}" | Transcript="${transcriptA.fullTranscript.slice(0, 260)}"
Clip B (${candB.streamerName}): Title="${candB.title}" | Transcript="${transcriptB.fullTranscript.slice(0, 260)}"`;

      const rawText = await callGeminiText(ai, prompt);
      const text = rawText.trim().replace(/^```json\s*|\s*```$/g, "");
      const parsed = JSON.parse(text);
      const pickedDesign = dedupePosterCopy(
        {
          ...(parsed.thumbDesign || {}),
          fighterA: candA.streamerName.toUpperCase().slice(0, 14),
          fighterB: candB.streamerName.toUpperCase().slice(0, 14),
          categoryBadge,
        },
        fallback.thumbDesign
      );
      const candidateDir = {
        hookHeadline: String(parsed.hookHeadline || fallback.hookHeadline).toUpperCase().slice(0, 48),
        introVoText: String(parsed.introVoText || fallback.introVoText),
        bridgeVoText: String(parsed.bridgeVoText || fallback.bridgeVoText),
        outroVoText: String(parsed.outroVoText || fallback.outroVoText),
        crimsonWords: Array.isArray(parsed.crimsonWords)
          ? parsed.crimsonWords.map((w) => String(w).toUpperCase())
          : fallback.crimsonWords,
        thumbKicker: String(parsed.thumbKicker || fallback.thumbKicker).toUpperCase().slice(0, 28),
        thumbHeadlineText: parsed.thumbHeadline
          ? String(parsed.thumbHeadline).toUpperCase().slice(0, 48)
          : fallback.thumbHeadlineText,
        thumbHeadlineWords: parsed.thumbHeadline
          ? buildThumbHeadlineWords(parsed.thumbHeadline)
          : fallback.thumbHeadlineWords,
        thumbPill: String(parsed.thumbPill || fallback.thumbPill).toUpperCase().slice(0, 24),
        thumbScenePrompt: pickedDesign.sceneConcept || fallback.thumbScenePrompt,
        thumbDesign: pickedDesign,
        youtubeTitle: String(parsed.youtubeTitle || fallback.youtubeTitle).slice(0, 98),
        youtubeDescription: String(parsed.youtubeDescription || fallback.youtubeDescription),
        tags: fallback.tags,
      };
      const auth = validateDirectionAuthenticity({
        format: "comparison",
        allowedStreamers: [candA.streamerName, candB.streamerName],
        sourceText: `${candA.title} ${transcriptA.fullTranscript} ${candB.title} ${transcriptB.fullTranscript}`,
        direction: candidateDir,
      });
      if (!auth.ok) {
        console.warn(`[AUTH] Blocked mismatched Gemini output for comparison (${auth.reasons.join("; ")}) — using grounded fallback.`);
      } else {
        dir = candidateDir;
      }
    } catch (err) {
      console.warn("[DIRECT] Gemini failed for comparison, using offline director:", err.message);
    }
  }

  if (planOverrides?.thumbHeadline) {
    dir.thumbHeadlineText = String(planOverrides.thumbHeadline).toUpperCase();
    dir.thumbHeadlineWords = buildThumbHeadlineWords(planOverrides.thumbHeadline);
    if (dir.thumbDesign) {
      dir.thumbDesign = dedupePosterCopy(
        {
          ...dir.thumbDesign,
          mainTitle: dir.thumbHeadlineText.slice(0, 22),
        },
        dir.thumbDesign
      );
    }
  }

  const introVo = skipVoSynthesis
    ? null
    : await synthesizeVoWithCaptions(
        dir.introVoText,
        path.join(workDir, "intro-vo.mp3"),
        workDir,
        "comp-intro",
        dir.crimsonWords,
        "+10%"
      );
  const bridgeVo = skipVoSynthesis
    ? null
    : await synthesizeVoWithCaptions(
        dir.bridgeVoText,
        path.join(workDir, "bridge-vo.mp3"),
        workDir,
        "comp-bridge",
        dir.crimsonWords,
        "+12%"
      );
  const outroVo = skipVoSynthesis
    ? null
    : await synthesizeVoWithCaptions(
        dir.outroVoText,
        path.join(workDir, "outro-vo.mp3"),
        workDir,
        "comp-outro",
        dir.crimsonWords,
        "+10%"
      );

  return {
    ...dir,
    introVo,
    bridgeVo,
    outroVo,
    captionsA: buildCaptionPages(transcriptA.words, dir.crimsonWords),
    captionsB: buildCaptionPages(transcriptB.words, dir.crimsonWords),
    musicTrack: pickCustomMusicTrack(),
  };
}

function buildFallbackNewsDirection(newsItem, brollStreamers = []) {
  const headlineClean = String(newsItem.headline || `${newsItem.streamerName} Breaking News`).trim();
  const shortWords = headlineClean.replace(/[^\w\s'!?-]/g, "").split(/\s+/).slice(0, 5).join(" ");
  const newsScript = [
    `${headlineClean}.`,
    `According to ${newsItem.sourceName || "verified reports"}, the whole situation blew up within hours and caught ${newsItem.streamerName}'s community completely off guard.`,
    `Now everyone is watching what ${newsItem.streamerName} does next.`,
  ].join(" ");

  const creditLines =
    brollStreamers.length > 0
      ? brollStreamers.map((s) => `Background footage credit: ${s.streamerHandle} on ${s.platform}`)
      : [];

  const newsViral = buildViralHashtagsAndTags({
    category: newsItem.category || "entertainment",
    entities: newsItem.matchedStreamers || [newsItem.streamerName],
    headline: headlineClean,
    baseTags: ["breaking news", "trending news", "news update"],
  });

  return {
    hookHeadline: shortWords.toUpperCase() || `${newsItem.streamerName.toUpperCase()} NEWS`,
    newsScript,
    crimsonWords: [...Array.from(POWER_WORDS), newsItem.streamerName.toUpperCase()],
    thumbKicker: "BREAKING",
    thumbHeadlineText: (shortWords || `${newsItem.streamerName} NEWS`).toUpperCase(),
    thumbHeadlineWords: buildThumbHeadlineWords(shortWords || `${newsItem.streamerName} NEWS`),
    thumbPill: "FULL STORY",
    thumbScenePrompt: `Dramatic action movie poster featuring ${newsItem.streamerName} in bespoke hero attire matching the news headline`,
    thumbDesign: buildFallbackThumbDesign({
      format: "news",
      candidate: newsItem,
      headline: shortWords || `${newsItem.streamerName} NEWS`,
      kicker: "BREAKING",
    }),
    youtubeTitle: `${headlineClean.slice(0, 78)} #shorts`,
    youtubeDescription: [
      headlineClean,
      "",
      `News report source: ${newsItem.sourceName || "Google News"}`,
      ...creditLines,
      "",
      `Subscribe to QAB (@qabid1) for fast, addictive breaking stories every day.`,
      newsViral.hashtagsLine,
    ]
      .filter(Boolean)
      .join("\n"),
    tags: newsViral.youtubeTags,
  };
}

export async function directNewsShort(
  newsItem,
  workDir,
  brollStreamers = [],
  options = {}
) {
  const { skipVoSynthesis = false, planOverrides = null } = options;
  const fallback = buildFallbackNewsDirection(newsItem, brollStreamers);
  let dir = planOverrides ? { ...fallback, ...planOverrides } : fallback;

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!planOverrides && apiKey) {
    try {
      const ai = new GoogleGenAI({ apiKey });
      const researchBlock = newsItem.researchContext
        ? `\nVerified multi-source research (use ONLY facts, names, and details confirmed here):\n${newsItem.researchContext}`
        : "";
      const prompt = `You are a cinematic documentary storyteller & news narrator for QAB (@qabid1).
Write a tight, creative YouTube Short narration based ONLY on the verified facts, names, and sources below for ${newsItem.streamerName}. NEVER invent facts, quotes, or unrelated people not present below.
Strict storytelling rules:
- NEVER start with meta filler like "I'm coming to talk about...", "Today we're talking about...", "Let's talk about...", or "Breaking news guys". Jump straight into the story with a vivid opening line!
- NEVER end with "comment below", "let us know in the comments", "what do you think", or any comment-begging CTA. End cleanly with a sharp final twist, takeaway, or closing line!
- Mention exact verified names, numbers, and events accurately.
- STRICT CONTENT-MATCH RULE FOR THUMBNAIL WRITING: "thumbDesign.topLine" MUST be "${newsItem.streamerName.toUpperCase()}", and "thumbDesign.mainTitle" + "thumbDesign.bottomLine" MUST match the EXACT verified news twist in the Story below (never invent unrelated claims or generic filler).
Return strict JSON ONLY (no markdown fences) with these exact keys:
- "hookHeadline": string, ALL CAPS, max 6 words
- "newsScript": string, 48-68 words (~18-25 seconds spoken). Open directly inside the story with a gripping hook, deliver the verified facts and exact names across 2-3 tight cinematic sentences (mentioning ${newsItem.sourceName || "reports"} naturally), and close on a clean punchy line with NO comment CTA.
- "crimsonWords": array of 5-9 UPPERCASE single keywords from the script to highlight yellow
- "thumbKicker": string, 1-2 UPPERCASE words (e.g. "EXPOSED", "SHOCKING", "THE TRUTH")
- "thumbHeadline": string, 2-4 UPPERCASE punchy curiosity words summarizing the twist
- "thumbPill": string, 2-3 UPPERCASE words (e.g. "WHAT HAPPENED", "NO WARNING")
- "thumbDesign": object matching a theatrical blockbuster news poster:
  {
    "posterTheme": one of "dark-doc-bottom" | "dark-doc-top",
    "primaryColor": hex "#RRGGBB" ("#FACC15" gold for dark-doc-bottom, "#95F61A" lime for dark-doc-top),
    "secondaryColor": "#050507",
    "accentColor": hex "#RRGGBB" ("#EF1A1A" red for dark-doc-bottom, "#FACC15" yellow for dark-doc-top),
    "topLine": "${newsItem.streamerName.toUpperCase()}",
    "mainTitle": 1-2 HUGE punchy UPPERCASE curiosity words MAX 12 chars summarizing the specific twist (e.g. "BANNED?!", "WALKED OUT", "$50K GONE") — NEVER repeat topLine or bottomLine,
    "bottomLine": 1-3 short high-tension UPPERCASE words (e.g. "NO WARNING", "THE REAL REASON") — NEVER "TODAY" or "BREAKING" or words from mainTitle,
    "sceneConcept": vivid action/lifestyle scene with ${newsItem.streamerName}'s generated body outfit, props, and world background matching the story
  }
- "youtubeTitle": string, max 90 chars, engaging news headline + #shorts
- "youtubeDescription": string, includes news source credit (${newsItem.sourceName}) and background clip credits (${brollStreamers.map((s) => s.streamerHandle).join(", ") || newsItem.streamerHandle}) + hashtags

Story:
Streamer: ${newsItem.streamerName}
Headline: ${newsItem.headline}
Source: ${newsItem.sourceName}
Published: ${newsItem.pubDate || "Recent"}
Snippet: ${newsItem.summary || "(none)"}${researchBlock}`;

      const rawText = await callGeminiText(ai, prompt);
      const text = rawText.trim().replace(/^```json\s*|\s*```$/g, "");
      const parsed = JSON.parse(text);
      const candidateDir = {
        hookHeadline: String(parsed.hookHeadline || fallback.hookHeadline).toUpperCase().slice(0, 48),
        newsScript: String(parsed.newsScript || fallback.newsScript),
        crimsonWords: Array.isArray(parsed.crimsonWords)
          ? parsed.crimsonWords.map((w) => String(w).toUpperCase())
          : fallback.crimsonWords,
        thumbKicker: String(parsed.thumbKicker || fallback.thumbKicker).toUpperCase().slice(0, 28),
        thumbHeadlineText: parsed.thumbHeadline
          ? String(parsed.thumbHeadline).toUpperCase().slice(0, 48)
          : fallback.thumbHeadlineText,
        thumbHeadlineWords: parsed.thumbHeadline
          ? buildThumbHeadlineWords(parsed.thumbHeadline)
          : fallback.thumbHeadlineWords,
        thumbPill: String(parsed.thumbPill || fallback.thumbPill).toUpperCase().slice(0, 24),
        thumbScenePrompt: fallback.thumbScenePrompt,
        thumbDesign: dedupePosterCopy(parsed.thumbDesign, fallback.thumbDesign),
        youtubeTitle: String(parsed.youtubeTitle || fallback.youtubeTitle).slice(0, 98),
        youtubeDescription: String(parsed.youtubeDescription || fallback.youtubeDescription),
        tags: fallback.tags,
      };
      const auth = validateDirectionAuthenticity({
        format: "news",
        allowedStreamers: newsItem.matchedStreamers || [newsItem.streamerName],
        sourceText: `${newsItem.headline || ""} ${newsItem.summary || ""}`,
        direction: candidateDir,
      });
      if (!auth.ok) {
        console.warn(`[AUTH] Blocked mismatched Gemini output for news (${auth.reasons.join("; ")}) — using grounded fallback.`);
      } else {
        dir = candidateDir;
      }
    } catch (err) {
      console.warn("[DIRECT] Gemini failed for news, using offline anchor:", err.message);
    }
  }

  if (planOverrides?.thumbHeadline) {
    dir.thumbHeadlineText = String(planOverrides.thumbHeadline).toUpperCase();
    dir.thumbHeadlineWords = buildThumbHeadlineWords(planOverrides.thumbHeadline);
    if (dir.thumbDesign) {
      dir.thumbDesign = dedupePosterCopy(
        {
          ...dir.thumbDesign,
          mainTitle: dir.thumbHeadlineText.slice(0, 22),
        },
        dir.thumbDesign
      );
    }
  }

  const newsVo = skipVoSynthesis
    ? null
    : await synthesizeVoWithCaptions(
        dir.newsScript,
        path.join(workDir, "news-vo.mp3"),
        workDir,
        "news",
        dir.crimsonWords,
        "+8%"
      );

  return {
    ...dir,
    newsVo,
    musicTrack: pickCustomMusicTrack(),
  };
}

export async function directRankingShort(rankedItems, workDir, options = {}) {
  const {
    skipVoSynthesis = false,
    planOverrides = null,
    rankingTopic = "",
  } = options;

  const topicClean = String(rankingTopic || "").trim() || "Wildest Moments";
  const count = Math.max(2, rankedItems.length);
  const lead = rankedItems[rankedItems.length - 1] || rankedItems[0];
  const streamerNames = Array.from(
    new Set(rankedItems.map((r) => r.candidate?.streamerName).filter(Boolean))
  );
  const credits = rankedItems
    .map((r) => `${r.candidate?.streamerHandle || ""} on ${r.candidate?.platform || "TWITCH"}`.trim())
    .filter(Boolean);

  const fallbackTitle = `TOP ${count} ${topicClean.toUpperCase()}`.slice(0, 26);
  const fallbackLabels = rankedItems.map((r, idx) => {
    const words = String(r.activitySummary || r.candidate?.title || `MOMENT ${count - idx}`)
      .replace(/[^\w\s-]/g, "")
      .trim()
      .toUpperCase()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 3);
    return words.join(" ") || `PICK ${count - idx}`;
  });

  let dir = {
    rankingTitle: fallbackTitle,
    rankLabels: fallbackLabels,
    hookHeadline: fallbackTitle,
    introVoText: `Ranking the top ${count} ${topicClean.toLowerCase()} — wait for number one.`,
    crimsonWords: ["TOP", "NUMBER", "ONE", "WAIT"],
    thumbKicker: `TOP ${count}`,
    thumbHeadlineText: topicClean.toUpperCase().slice(0, 22),
    thumbHeadlineWords: buildThumbHeadlineWords(`TOP ${count} ${topicClean}`),
    thumbPill: "WAIT FOR #1",
    thumbScenePrompt: `Dark moody documentary countdown poster of ${lead?.candidate?.streamerName || "streamer"} reacting intensely`,
    thumbDesign: buildFallbackThumbDesign({
      format: "clip",
      streamerName: `TOP ${count}`,
      headline: topicClean,
      kicker: lead?.candidate?.streamerName || "RANKING",
      seed: `ranking-${topicClean}-${lead?.candidate?.clipId || ""}`,
    }),
    youtubeTitle: `Top ${count} ${topicClean} on Stream #shorts`.slice(0, 98),
    youtubeDescription: `${fallbackTitle} featuring ${streamerNames.join(", ")}.\nCredits: ${credits.join(" | ")}\nSubscribe to QAB (@qabid1) for daily Shorts.\n#shorts #ranking #streaming #twitch #youtube`,
    tags: ["shorts", "ranking", "top3", "streaming", "twitch", "youtube", "qab"],
  };

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (apiKey) {
    const channelInsights = loadPerformanceInsights();
    const channelInsightLine = channelInsights?.guidanceSummary
      ? `\nChannel performance insight (@qabid1 real data): ${channelInsights.guidanceSummary}`
      : "";
    try {
      const ai = new GoogleGenAI({ apiKey });
      const itemsSummary = rankedItems
        .map(
          (r, i) =>
            `Rank #${count - i}: Creator=${r.candidate?.streamerName}, Title="${r.candidate?.title}", Transcript="${(r.transcript?.fullTranscript || "").slice(0, 180)}"`
        )
        .join("\n");
      const prompt = `You are the creative director for QAB (@qabid1), creating a viral Top ${count} Ranking YouTube Short.
Category / Theme: ${topicClean}
Featured Creators: ${streamerNames.join(", ")}${channelInsightLine}

Clips (ordered #${count} down to #1):
${itemsSummary}

STRICT CONTENT-MATCH RULE:
- "thumbDesign.topLine" MUST be "TOP ${count}".
- "thumbDesign.mainTitle" and "thumbDesign.bottomLine" MUST directly describe the actual theme and #1 clip above (no generic filler or invented claims).

Return strict JSON ONLY (no markdown fences):
{
  "rankingTitle": "ALL CAPS max 22 chars (e.g. TOP 3 FUNNY MOMENTS, TOP 3 DRIP CHECKS)",
  "rankLabels": ["2-4 UPPERCASE words for #${count}", "...for #1"],
  "hookHeadline": "ALL CAPS max 6 words",
  "introVoText": "1 crisp curiosity-gap UK-narrator sentence (6-11 words, e.g. Ranking the top three funniest moments — wait for number one.)",
  "crimsonWords": ["3-6 UPPERCASE keywords"],
  "thumbDesign": {
    "posterTheme": "dark-doc-top" or "dark-doc-bottom",
    "primaryColor": "#95F61A" or "#FACC15",
    "secondaryColor": "#050608",
    "accentColor": "#FACC15" or "#EF1A1A",
    "topLine": "TOP ${count}",
    "mainTitle": "1-2 HUGE UPPERCASE words MAX 12 chars (e.g. FUNNIEST, DRIP CHECK, AWKWARD)",
    "bottomLine": "WAIT FOR #1",
    "sceneConcept": "vivid dark documentary studio pose for ${lead?.candidate?.streamerName || "creator"}"
  },
  "youtubeTitle": "catchy title <= 90 chars with #shorts",
  "youtubeDescription": "1-2 sentence summary with creator credits (${credits.join(", ")}) and #shorts",
  "viralScore": 8.5,
  "hookReason": "1 short sentence explaining why viewers stay for #1"
}`;
      const rawText = await callGeminiText(ai, prompt);
      const parsed = JSON.parse(rawText.trim().replace(/^```json\s*|\s*```$/g, ""));
      if (parsed.rankingTitle) {
        dir.rankingTitle = String(parsed.rankingTitle).toUpperCase().slice(0, 26);
      }
      if (Array.isArray(parsed.rankLabels) && parsed.rankLabels.length === count) {
        dir.rankLabels = parsed.rankLabels.map((l, idx) =>
          String(l || fallbackLabels[idx]).toUpperCase().slice(0, 26)
        );
      }
      if (parsed.hookHeadline) dir.hookHeadline = String(parsed.hookHeadline).toUpperCase().slice(0, 48);
      if (parsed.introVoText) dir.introVoText = String(parsed.introVoText).trim();
      if (Array.isArray(parsed.crimsonWords)) {
        dir.crimsonWords = parsed.crimsonWords.map((w) => String(w).toUpperCase());
      }
      if (parsed.thumbDesign) {
        dir.thumbDesign = dedupePosterCopy(parsed.thumbDesign, dir.thumbDesign);
      }
      if (parsed.youtubeTitle) dir.youtubeTitle = String(parsed.youtubeTitle).slice(0, 98);
      if (parsed.youtubeDescription) dir.youtubeDescription = String(parsed.youtubeDescription);
      if (typeof parsed.viralScore === "number" && Number.isFinite(parsed.viralScore)) {
        dir.viralScore = Math.max(1, Math.min(10, Number(parsed.viralScore.toFixed(1))));
      }
      if (parsed.hookReason) dir.hookReason = String(parsed.hookReason).trim().slice(0, 140);
    } catch (err) {
      console.warn("[DIRECT] Gemini ranking direction failed, using fallback:", err.message);
    }
  }

  if (planOverrides?.voText) dir.introVoText = String(planOverrides.voText).trim();
  if (planOverrides?.youtubeTitle) dir.youtubeTitle = String(planOverrides.youtubeTitle).slice(0, 98);
  if (planOverrides?.thumbHeadline) {
    dir.thumbHeadlineText = String(planOverrides.thumbHeadline).toUpperCase();
    dir.thumbHeadlineWords = buildThumbHeadlineWords(planOverrides.thumbHeadline);
    if (dir.thumbDesign) {
      dir.thumbDesign = dedupePosterCopy(
        {
          ...dir.thumbDesign,
          mainTitle: String(planOverrides.thumbHeadline).toUpperCase().slice(0, 20),
        },
        dir.thumbDesign
      );
    }
  }

  const hasExplicitVoOverride = Boolean(process.env.OVERRIDE_VO?.trim());
  if (!skipVoSynthesis && (hasExplicitVoOverride || planOverrides?.forceIntroVo) && isVoEnabled() && dir.introVoText) {
    dir.voResult = await synthesizeVoWithCaptions(
      dir.introVoText,
      path.join(workDir, "intro-vo.mp3"),
      workDir,
      "ranking-intro",
      dir.crimsonWords,
      "+12%"
    );
  } else {
    dir.voResult = null;
  }

  return dir;
}
