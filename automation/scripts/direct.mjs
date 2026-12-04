import fs from "node:fs";
import path from "node:path";
import { GoogleGenAI } from "@google/genai";
import { commandExists, edgeTtsCmd, probeMedia, runCommand } from "./lib/env.mjs";

const POWER_WORDS = new Set([
  "NO",
  "BRO",
  "WHAT",
  "WAIT",
  "CRAZY",
  "INSANE",
  "WILD",
  "STOP",
  "WHOA",
  "CRASHED",
  "RAGE",
  "BROKE",
  "NEVER",
  "HELL",
  "GOD",
  "DEAD",
  "CLIP",
  "CAUGHT",
  "COOKED",
  "CHAT",
  "WAIT",
  "REAL",
]);

function buildThumbHeadlineWords(text) {
  const words = String(text || "BRO REALLY LOST IT")
    .replace(/[^\w\s'!?-]/g, "")
    .trim()
    .toUpperCase()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 5);

  const safeWords = words.length >= 2 ? words : ["BRO", "LOST", "IT"];
  let highlighted = false;

  return safeWords.map((word, idx) => {
    const clean = word.replace(/[^A-Z0-9]/g, "");
    const shouldHighlight =
      !highlighted && (POWER_WORDS.has(clean) || idx === 1);
    if (shouldHighlight) {
      highlighted = true;
      return { text: word, style: "lightYellow" };
    }
    return { text: word, style: "boldWhite" };
  });
}

function buildFallbackDirection(candidate, fullTranscript) {
  const cleanRaw = String(candidate.title || "He Lost It On Stream")
    .replace(/[^\w\s'!?-]/g, "")
    .trim();
  const titleWords = cleanRaw.split(/\s+/).filter(Boolean).slice(0, 8);
  const cleanTitle =
    titleWords.length >= 2
      ? titleWords.join(" ")
      : `${candidate.streamerName} Was Losing It`;

  const hookHeadline = cleanTitle.slice(0, 48).toUpperCase();
  const introVoText = `Wait till you see what ${candidate.streamerName} just did on stream.`;

  const crimsonWords = Array.from(POWER_WORDS);
  const youtubeTitle = `${cleanTitle} 🤯😂 #shorts`.slice(0, 98);
  const youtubeDescription = [
    `${candidate.streamerName} had stream losing it in this clip.`,
    "",
    `Clip credit: ${candidate.streamerHandle} on ${candidate.platform}`,
    candidate.sourceUrl ? `Source: ${candidate.sourceUrl}` : "",
    "",
    `Subscribe to QAB (@qabid1) for daily viral stream moments.`,
    `#shorts #streaming #${candidate.streamerName.toLowerCase().replace(/[^a-z0-9]/g, "")} #twitch #kick #youtube`,
  ]
    .filter(Boolean)
    .join("\n");

  return {
    hookHeadline,
    introVoText,
    crimsonWords,
    template: "irl",
    thumbKicker: `${candidate.streamerName.toUpperCase()} LIVE`,
    thumbHeadlineWords: buildThumbHeadlineWords(cleanTitle),
    thumbPill: "WATCH MOMENT",
    thumbScenePrompt: `Cinematic dramatic poster of streamer ${candidate.streamerName} reacting intensely to "${cleanTitle}" on stream, keeping exact likeness and clothing from the reference frame`,
    youtubeTitle,
    youtubeDescription,
    tags: [
      "shorts",
      "streamer clips",
      "viral moments",
      candidate.streamerName,
      candidate.platform.toLowerCase(),
      "QAB",
    ],
  };
}

async function generateGeminiDirection(candidate, fullTranscript) {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return buildFallbackDirection(candidate, fullTranscript);
  }

  try {
    const ai = new GoogleGenAI({ apiKey });
    const prompt = `You are the creative director for QAB (@qabid1), a high-energy faceless streamer entertainment YouTube Shorts channel.
Given this clip metadata and transcript, return strict JSON ONLY (no markdown fences) with these exact keys:
- "hookHeadline": string, ALL CAPS, max 6 punchy words creating curiosity in the first 1.5 seconds
- "introVoText": string, 1 short spoken sentence (7-12 words) for an automated 2.5s intro voiceover hook
- "crimsonWords": array of 3-8 UPPERCASE single words from the transcript that represent punchlines/yells/shock
- "template": "irl" (or "split" only if strictly needed)
- "thumbKicker": string, 2-3 UPPERCASE words above the thumbnail headline (e.g. "${candidate.streamerName.toUpperCase()} LIVE" or "CAUGHT ON STREAM")
- "thumbHeadline": string, 3-5 UPPERCASE punchy words summarizing what the streamer is doing or the core idea of the clip
- "thumbPill": string, 2-3 UPPERCASE words inside the bottom capsule pill (e.g. "WATCH MOMENT" or "WAIT FOR IT")
- "thumbScenePrompt": string, 1 vivid sentence describing who is in the frame, their facial expression/action, and atmospheric cinematic lighting (no text)
- "youtubeTitle": string, max 90 chars, catchy, includes streamer name and #shorts
- "youtubeDescription": string, includes visible credit to ${candidate.streamerHandle} on ${candidate.platform} and hashtags

Clip metadata:
Streamer: ${candidate.streamerName} (${candidate.streamerHandle})
Platform: ${candidate.platform}
Original title: ${candidate.title}
Transcript: ${fullTranscript || "(no dialogue detected)"}`;

    const textModel = process.env.GEMINI_TEXT_MODEL?.trim() || "gemini-3.5-flash-lite";
    const response = await ai.models.generateContent({
      model: textModel,
      contents: prompt,
    });

    const text = (response.text || "").trim().replace(/^```json\s*|\s*```$/g, "");
    const parsed = JSON.parse(text);
    const fallback = buildFallbackDirection(candidate, fullTranscript);
    return {
      hookHeadline: String(parsed.hookHeadline || fallback.hookHeadline).toUpperCase().slice(0, 48),
      introVoText: String(parsed.introVoText || fallback.introVoText),
      crimsonWords: Array.isArray(parsed.crimsonWords)
        ? parsed.crimsonWords.map((w) => String(w).toUpperCase())
        : fallback.crimsonWords,
      template: parsed.template === "split" ? "split" : "irl",
      thumbKicker: String(parsed.thumbKicker || fallback.thumbKicker).toUpperCase().slice(0, 28),
      thumbHeadlineWords: parsed.thumbHeadline
        ? buildThumbHeadlineWords(parsed.thumbHeadline)
        : fallback.thumbHeadlineWords,
      thumbPill: String(parsed.thumbPill || fallback.thumbPill).toUpperCase().slice(0, 24),
      thumbScenePrompt: String(parsed.thumbScenePrompt || fallback.thumbScenePrompt),
      youtubeTitle: String(parsed.youtubeTitle || fallback.youtubeTitle).slice(0, 98),
      youtubeDescription: String(parsed.youtubeDescription || fallback.youtubeDescription),
      tags: fallback.tags,
    };
  } catch (err) {
    console.warn("[DIRECT] Gemini API failed, using offline director:", err.message);
    return buildFallbackDirection(candidate, fullTranscript);
  }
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
    const styled = buffer.map((w, idx) => {
      const cleanUpper = w.text.replace(/[^a-zA-Z0-9']/g, "").toUpperCase();
      let emphasis = "normal";
      if (crimsonSet.has(cleanUpper) || w.text.includes("!")) {
        emphasis = "volt";
      } else if (buffer.length === 1 && pageIndex % 3 === 2) {
        emphasis = "volt";
      } else if (buffer.length > 1 && idx === buffer.length - 1 && pageIndex % 2 === 1) {
        emphasis = "volt";
      }
      return {
        text: w.text.toUpperCase(),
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

export async function synthesizeIntroVo(text, outMp3Path) {
  const enabled = String(process.env.ENABLE_INTRO_VO || "false").toLowerCase() === "true";
  if (!enabled || !text || !commandExists(edgeTtsCmd)) {
    return null;
  }

  const voice = process.env.EDGE_TTS_VOICE?.trim() || "en-US-ChristopherNeural";
  try {
    await runCommand(edgeTtsCmd, [
      "--voice",
      voice,
      "--rate=+10%",
      "--text",
      text,
      "--write-media",
      outMp3Path,
    ]);
    const info = await probeMedia(outMp3Path);
    return {
      filePath: outMp3Path,
      durationSec: info.durationSec,
    };
  } catch (err) {
    console.warn("[DIRECT] Intro VO synthesis failed, skipping VO:", err.message);
    return null;
  }
}

export async function directShort(candidate, transcriptResult, workDir) {
  const direction = await generateGeminiDirection(
    candidate,
    transcriptResult.fullTranscript
  );
  const captions = buildCaptionPages(transcriptResult.words, direction.crimsonWords);
  const voResult = await synthesizeIntroVo(
    direction.introVoText,
    path.join(workDir, "intro-vo.mp3")
  );

  return {
    ...direction,
    captions,
    voResult,
  };
}
