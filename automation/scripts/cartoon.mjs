import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { GoogleGenAI } from "@google/genai";
import { ffmpegPath, PATHS, probeMedia, runCommand } from "./lib/env.mjs";
import { getGeminiImageModels, getGeminiTextModels } from "./lib/gemini.mjs";
import { removeBackgroundToPng } from "./lib/cutout.mjs";
import { generatePhonemeCues } from "./lib/lipsync.mjs";
import {
  generateCartoonCharacterSprite,
  generateFreeAiImage,
  stylizeImageWithAnimeGan,
} from "./lib/free-image.mjs";

let geminiImageQuotaExhausted = false;

export const CARTOON_STYLES = {
  "saturday-2d": {
    id: "saturday-2d",
    label: "TV Caricature 2D",
    badge: "CARTOON",
    prompt:
      "bold crisp 2D adult-animation TV caricature, clean 3px ink outlines, 3/4 cel-shading and expressive lighting",
  },
  "south-park": {
    id: "south-park",
    label: "Cutout Comedy",
    badge: "CUTOUT",
    prompt:
      "iconic construction-paper cutout comedy cartoon aesthetic, flat geometric shapes, punchy expressions",
  },
  "anime-2d": {
    id: "anime-2d",
    label: "Anime 2D",
    badge: "ANIME",
    prompt:
      "modern shonen comedy 2D anime, expressive eyes, dramatic speed contrast and vivid color palette",
  },
  "neural-anime": {
    id: "neural-anime",
    label: "Painted Anime Set",
    badge: "ANIME AI",
    prompt:
      "AnimeGANv3 Makoto Shinkai cel-shaded painted backdrop with expressive 2D anime characters and crisp rim light",
  },
  "comic-book": {
    id: "comic-book",
    label: "Comic Halftone",
    badge: "COMIC",
    prompt:
      "comic book cel-shaded animation, halftone shadow dots, bold heavy ink strokes, vibrant rim lighting",
  },
  "chibi-pop": {
    id: "chibi-pop",
    label: "TV Caricature 2D",
    badge: "CARTOON",
    prompt:
      "lively stylized 2D animated character comedy, glossy highlights, exaggerated expressions",
  },
  // Legacy ID aliases kept so older queued proposals continue working seamlessly
  "pixar-3d": {
    id: "pixar-3d",
    label: "TV Caricature 2D",
    badge: "CARTOON",
    prompt:
      "crisp adult 2D TV caricature animation, bold clean ink lines and cel-shaded highlights",
  },
  "spiderverse-3d": {
    id: "spiderverse-3d",
    label: "Comic Halftone",
    badge: "COMIC",
    prompt:
      "stylized comic halftone cel-shaded animation, bold high-contrast studio lighting",
  },
  "clay-3d": {
    id: "clay-3d",
    label: "Cutout Comedy",
    badge: "CUTOUT",
    prompt: "tactile handcrafted stylized comedy cartoon animation, charming expressive features",
  },
  "anime-3d": {
    id: "anime-3d",
    label: "Anime 2D",
    badge: "ANIME",
    prompt: "cel-shaded 2D anime style, dramatic rim lighting, vivid colors",
  },
  "vinyl-toy-3d": {
    id: "vinyl-toy-3d",
    label: "TV Caricature 2D",
    badge: "CARTOON",
    prompt: "stylized 2D comedy character aesthetic, glossy highlights, expressive reactions",
  },
};

export const CARTOON_BG_PRESETS = {
  "match-video": {
    id: "match-video",
    label: "Auto-Match Clip Scene ★",
    prompt: "cartoon recreation of the real room or environment shown in the video",
    room: null,
  },
  "living-room": {
    id: "living-room",
    label: "Creator Loft",
    prompt: "vibrant 2D perspective creator hangout loft with city window, couch, plaques, and wood floor",
    room: "living-room",
  },
  "gaming-studio": {
    id: "gaming-studio",
    label: "Gaming Studio",
    prompt: "vibrant 2D perspective streamer gaming room with hexagon LED panels, dual monitors, and RGB desk",
    room: "gaming-studio",
  },
  "podcast-desk": {
    id: "podcast-desk",
    label: "Podcast Studio",
    prompt: "late-night 2D perspective podcast studio with acoustic wood slats, ON AIR neon sign, and boom mics",
    room: "podcast-desk",
  },
  "city-street": {
    id: "city-street",
    label: "City Street",
    prompt: "bright 2D 1-point perspective downtown city street with storefronts, skyline, and sidewalk",
    room: "city-street",
  },
  "court-arena": {
    id: "court-arena",
    label: "Basketball Arena ★",
    prompt: "bright 2D illustrated basketball arena with stadium seat tiers, LED ribbon boards, glass backboard hoop, and hardwood court",
    room: "court-arena",
  },
  "boxing-ring": {
    id: "boxing-ring",
    label: "Boxing Arena",
    prompt: "dramatic arena boxing ring under overhead spotlights with tiered stadium stands",
    room: "boxing-ring",
  },
  "space-station": {
    id: "space-station",
    label: "Space Deck",
    prompt: "colorful animated spaceship command deck overlooking a ringed planet and twinkling stars",
    room: "space-station",
  },
  custom: {
    id: "custom",
    label: "Custom Scene",
    prompt: "stylized animated cinematic 2D cartoon set",
    room: null,
  },
};

export const CARTOON_CAST_MODES = {
  likeness: {
    id: "likeness",
    label: "Match People in Video",
    prompt:
      "caricature-accurate cartoon version of the EXACT real person shown in the video — matching skin tone, hairstyle/hat, facial hair, glasses, headphones, and outfit",
  },
  "street-animals": {
    id: "street-animals",
    label: "Cartoon Animals",
    prompt: "cool expressive anthropomorphic cartoon animal character wearing the person's outfit and accessories",
  },
  "cyber-heroes": {
    id: "cyber-heroes",
    label: "Cyber Crew",
    prompt: "futuristic animated cyber-hero character inspired by the person's colors and silhouette",
  },
  "chibi-toys": {
    id: "chibi-toys",
    label: "Match People in Video",
    prompt: "expressive 2D cartoon caricature matching the person's exact hairstyle and outfit",
  },
  custom: {
    id: "custom",
    label: "Custom Cast",
    prompt: "custom cartoon character keeping the personality and outfit vibe of the video person",
  },
};

const VALID_SPECIES = new Set(["human", "fox", "bulldog", "cat", "bear", "panda", "alien", "robot"]);
const VALID_HAIR = new Set([
  "dreads",
  "afro",
  "curly-top",
  "buzz",
  "braids",
  "spiky",
  "wavy",
  "cap-backwards",
  "cap-forwards",
  "beanie",
  "hoodie-up",
]);
const VALID_FACIAL_HAIR = new Set(["none", "goatee", "beard", "mustache", "stubble"]);
const VALID_GLASSES = new Set(["none", "glasses", "shades"]);
const VALID_OUTFITS = new Set(["tshirt", "jersey", "hoodie", "jacket", "tracksuit"]);
const VALID_ROOMS = new Set([
  "living-room",
  "gaming-studio",
  "podcast-desk",
  "city-street",
  "court-arena",
  "boxing-ring",
  "space-station",
]);
const VALID_EMOTIONS = new Set(["talking", "laughing", "shocked", "angry", "smug", "deadpan", "screaming"]);
const VALID_GESTURES = new Set([
  "idle",
  "crossed-arms",
  "peace",
  "shrug",
  "point",
  "hands-up",
  "facepalm",
  "laugh-clutch",
  "wave",
  "mic",
  "phone",
]);
const VALID_BUILDS = new Set(["lean", "athletic", "broad"]);
const VALID_PROPS = new Set(["none", "mic", "phone", "controller", "cash", "remote"]);

function cleanHex(val, fallback) {
  const s = String(val || "").trim();
  return /^#[0-9a-fA-F]{6}$/.test(s) ? s : fallback;
}

export function parseCartoonConfig(raw) {
  const defaults = {
    enabled: false,
    style: "saturday-2d",
    bg: "match-video",
    cast: "likeness",
    customCharacter: "",
    customBg: "",
  };
  if (!raw) return defaults;

  let obj = raw;
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed) return defaults;
    try {
      obj = JSON.parse(trimmed);
    } catch {
      return defaults;
    }
  }
  if (!obj || typeof obj !== "object") return defaults;

  const style = CARTOON_STYLES[obj.style] ? obj.style : defaults.style;
  const bg = CARTOON_BG_PRESETS[obj.bg] ? obj.bg : defaults.bg;
  const cast = CARTOON_CAST_MODES[obj.cast] ? obj.cast : defaults.cast;
  const enabled = obj.enabled !== false && Boolean(obj.enabled || obj.style || obj.bg || obj.cast);

  return {
    enabled,
    style,
    bg,
    cast,
    customCharacter: String(obj.customCharacter || "").trim().slice(0, 180),
    customBg: String(obj.customBg || "").trim().slice(0, 180),
  };
}

function hasAlphaTransparency(pngPath) {
  try {
    const res = spawnSync(
      ffmpegPath,
      [
        "-v",
        "error",
        "-i",
        pngPath,
        "-vf",
        "format=rgba,alphaextract,scale=32:32",
        "-f",
        "rawvideo",
        "-pix_fmt",
        "gray",
        "pipe:1",
      ],
      { windowsHide: true }
    );
    const buf = res.stdout;
    if (!buf || buf.length < 256) return false;
    let transparent = 0;
    for (let i = 0; i < buf.length; i++) {
      if (buf[i] < 40) transparent++;
    }
    const frac = transparent / buf.length;
    return frac >= 0.08 && frac <= 0.94;
  } catch {
    return false;
  }
}

export function extractAudioEnvelope(videoPath, startSec = 0, durationSec = 25, fps = 30) {
  const totalFrames = Math.max(30, Math.round(durationSec * fps));
  const fallback = Array.from({ length: totalFrames }, (_, i) =>
    Number((0.28 + 0.34 * Math.abs(Math.sin(i * 0.28))).toFixed(3))
  );

  if (!videoPath || !fs.existsSync(videoPath)) return fallback;

  try {
    const sampleRate = 8000;
    const res = spawnSync(
      ffmpegPath,
      [
        "-v",
        "error",
        "-ss",
        Math.max(0, Number(startSec) || 0).toFixed(2),
        "-t",
        Math.max(1, Number(durationSec) || 10).toFixed(2),
        "-i",
        videoPath,
        "-vn",
        "-ac",
        "1",
        "-ar",
        String(sampleRate),
        "-f",
        "s16le",
        "pipe:1",
      ],
      { maxBuffer: 32 * 1024 * 1024, windowsHide: true }
    );
    const pcm = res.stdout;
    if (!pcm || pcm.length < 400) return fallback;

    const totalSamples = Math.floor(pcm.length / 2);
    const samplesPerFrame = Math.max(1, Math.floor(sampleRate / fps));
    const rawRms = [];

    for (let f = 0; f < totalFrames; f++) {
      const sStart = f * samplesPerFrame;
      if (sStart >= totalSamples) {
        rawRms.push(0);
        continue;
      }
      const sEnd = Math.min(totalSamples, sStart + samplesPerFrame);
      let sumSq = 0;
      let count = 0;
      for (let i = sStart; i < sEnd; i++) {
        const sample = pcm.readInt16LE(i * 2) / 32768;
        sumSq += sample * sample;
        count++;
      }
      rawRms.push(count > 0 ? Math.sqrt(sumSq / count) : 0);
    }

    const sorted = [...rawRms].sort((a, b) => a - b);
    const p95 = Math.max(0.025, sorted[Math.floor(sorted.length * 0.95)] || 0.12);
    const noiseFloor = Math.min(p95 * 0.25, sorted[Math.floor(sorted.length * 0.2)] || 0.008);

    const normalized = rawRms.map((v) =>
      Math.max(0, Math.min(1, (v - noiseFloor) / Math.max(0.015, p95 - noiseFloor)))
    );

    return normalized.map((v, idx, arr) => {
      const prev = arr[Math.max(0, idx - 1)];
      const next = arr[Math.min(arr.length - 1, idx + 1)];
      return Number(((prev * 0.25 + v * 0.5 + next * 0.25)).toFixed(3));
    });
  } catch (err) {
    console.warn("[CARTOON] Audio envelope extraction fallback:", String(err?.message || err));
    return fallback;
  }
}

async function extractKeyframes(videoPath, startSec, durationSec, count, outDir, prefix = "kf") {
  const frames = [];
  const safeDur = Math.max(2, Number(durationSec) || 10);
  for (let i = 0; i < count; i++) {
    const t = startSec + ((i + 0.5) / count) * safeDur;
    const outPath = path.join(outDir, `${prefix}_${i}.jpg`);
    try {
      await runCommand(ffmpegPath, [
        "-y",
        "-ss",
        Math.max(0, t).toFixed(2),
        "-i",
        videoPath,
        "-frames:v",
        "1",
        "-vf",
        "scale=768:-2",
        "-q:v",
        "3",
        outPath,
      ]);
      if (fs.existsSync(outPath)) {
        frames.push({ index: i, sec: Number((t - startSec).toFixed(2)), path: outPath });
      }
    } catch {
      // skip bad frame
    }
  }
  return frames;
}

function defaultTraitsForStreamer(streamerName = "", idx = 0) {
  const low = String(streamerName || "").toLowerCase();
  if (low.includes("kai")) {
    return {
      species: "human",
      skinTone: "#7A4620",
      hairStyle: "dreads",
      hairColor: "#141414",
      facialHair: "goatee",
      glasses: "none",
      headphones: false,
      chain: true,
      outfitStyle: "tshirt",
      shirtColor: "#18181B",
      shirtAccent: "#FACC15",
      build: "lean",
      pantsColor: "#374151",
      prop: "none",
    };
  }
  if (low.includes("tota")) {
    return {
      species: "human",
      skinTone: "#C68642",
      hairStyle: "curly-top",
      hairColor: "#18181B",
      facialHair: "none",
      glasses: "none",
      headphones: false,
      chain: false,
      outfitStyle: "jersey",
      shirtColor: "#FACC15",
      shirtAccent: "#6D28D9",
      build: "athletic",
      jerseyText: "LIVE",
      jerseyNumber: "9",
      prop: "none",
    };
  }
  if (low.includes("speed") || low.includes("ishowspeed")) {
    return {
      species: "human",
      skinTone: "#7E4A24",
      hairStyle: "dreads",
      hairColor: "#141414",
      facialHair: "none",
      glasses: "none",
      headphones: true,
      chain: true,
      outfitStyle: "jersey",
      shirtColor: "#DC2626",
      shirtAccent: "#FACC15",
      build: "athletic",
      jerseyText: "SPEED",
      jerseyNumber: "7",
      prop: "none",
    };
  }
  if (low.includes("duke")) {
    return {
      species: "human",
      skinTone: "#6F3F1D",
      hairStyle: "dreads",
      hairColor: "#141414",
      facialHair: "goatee",
      glasses: "shades",
      headphones: false,
      chain: true,
      outfitStyle: "jacket",
      shirtColor: "#18181B",
      shirtAccent: "#EF4444",
      build: "athletic",
      pantsColor: "#1F2937",
      prop: "none",
    };
  }
  if (idx === 1) {
    return {
      species: "human",
      skinTone: "#C68642",
      hairStyle: "braids",
      hairColor: "#18181B",
      facialHair: "goatee",
      glasses: "none",
      headphones: false,
      chain: false,
      outfitStyle: "jersey",
      shirtColor: "#FACC15",
      shirtAccent: "#6D28D9",
      build: "athletic",
      jerseyText: "LIVE",
      jerseyNumber: "9",
      prop: "none",
    };
  }
  return {
    species: "human",
    skinTone: "#8D5524",
    hairStyle: "cap-backwards",
    hairColor: "#18181B",
    hatColor: "#F8FAFC",
    facialHair: "goatee",
    glasses: "none",
    headphones: false,
    chain: true,
    outfitStyle: "tshirt",
    shirtColor: "#18181B",
    shirtAccent: "#FACC15",
    build: "athletic",
    pantsColor: "#374151",
    prop: "none",
  };
}

function sanitizeCharacterTraits(raw, fallback) {
  const t = raw && typeof raw === "object" ? raw : {};
  return {
    species: VALID_SPECIES.has(t.species) ? t.species : fallback.species || "human",
    skinTone: cleanHex(t.skinTone, fallback.skinTone || "#8D5524"),
    hairStyle: VALID_HAIR.has(t.hairStyle) ? t.hairStyle : fallback.hairStyle || "curly-top",
    hairColor: cleanHex(t.hairColor, fallback.hairColor || "#18181B"),
    hatColor: t.hatColor ? cleanHex(t.hatColor, fallback.hatColor || "#FACC15") : fallback.hatColor,
    facialHair: VALID_FACIAL_HAIR.has(t.facialHair) ? t.facialHair : fallback.facialHair || "none",
    glasses: VALID_GLASSES.has(t.glasses) ? t.glasses : fallback.glasses || "none",
    headphones: typeof t.headphones === "boolean" ? t.headphones : Boolean(fallback.headphones),
    chain: typeof t.chain === "boolean" ? t.chain : Boolean(fallback.chain),
    outfitStyle: VALID_OUTFITS.has(t.outfitStyle) ? t.outfitStyle : fallback.outfitStyle || "tshirt",
    shirtColor: cleanHex(t.shirtColor, fallback.shirtColor || "#F8FAFC"),
    shirtAccent: cleanHex(t.shirtAccent, fallback.shirtAccent || "#FACC15"),
    build: VALID_BUILDS.has(t.build) ? t.build : fallback.build || "athletic",
    jerseyText: t.jerseyText ? String(t.jerseyText).trim().slice(0, 12).toUpperCase() : fallback.jerseyText,
    jerseyNumber: t.jerseyNumber ? String(t.jerseyNumber).trim().slice(0, 3) : fallback.jerseyNumber,
    armSleeve: typeof t.armSleeve === "boolean" ? t.armSleeve : Boolean(fallback.armSleeve),
    headband: typeof t.headband === "boolean" ? t.headband : Boolean(fallback.headband),
    pantsColor: t.pantsColor ? cleanHex(t.pantsColor, fallback.pantsColor || "#374151") : fallback.pantsColor,
    prop: VALID_PROPS.has(t.prop) ? t.prop : fallback.prop || "none",
  };
}

function buildFallbackStoryboard(
  candidate,
  secondaryCandidate,
  durationSec,
  zoomPulses,
  keyframes,
  hasSecondary
) {
  const nameA = String(candidate?.streamerName || "CREATOR")
    .split(/\s+vs\s+/i)[0]
    .trim();
  const characters = [
    {
      id: "A",
      name: nameA,
      visualLikeness: `expressive young creator ${nameA} in casual streetwear`,
      refFrameIndex: Math.min(1, Math.max(0, keyframes.length - 1)),
      box: [80, 180, 740, 820],
      accentColor: "#FACC15",
      traits: defaultTraitsForStreamer(nameA, 0),
    },
  ];
  if (hasSecondary) {
    const nameB = String(secondaryCandidate?.streamerName || "CHALLENGER").trim();
    characters.push({
      id: "B",
      name: nameB,
      visualLikeness: `expressive creator ${nameB} with distinct hair and streetwear`,
      refFrameIndex: Math.max(0, keyframes.length - 1),
      box: [80, 180, 740, 820],
      accentColor: "#38BDF8",
      traits: defaultTraitsForStreamer(nameB, 1),
    });
  }

  const beats = [];
  const beatDur = hasSecondary ? 3.8 : 4.2;
  let cursor = 0;
  let idx = 0;
  const tags = ["NO WAY", "?!", "WAIT WHAT", "BRUH", "WILD"];

  while (cursor < durationSec - 0.5) {
    const endSec = Math.min(durationSec, Number((cursor + beatDur).toFixed(2)));
    const hasPulse = (zoomPulses || []).some((p) => {
      const ps = p.startFrame / 30;
      return ps >= cursor && ps <= endSec;
    });
    const isB = hasSecondary && idx % 3 === 1;
    const posePool = hasPulse ? ["shocked", "laughing"] : ["talking", "laughing", "shocked"];
    const poseA = posePool[idx % posePool.length];
    const emotionA = hasPulse ? "shocked" : idx % 3 === 1 ? "laughing" : "talking";
    const gestureA = hasPulse ? "hands-up" : idx % 4 === 1 ? "peace" : idx % 4 === 2 ? "crossed-arms" : "point";
    const shotCycle = hasSecondary
      ? ["wide-two-shot", "closeup-a", "over-shoulder-b", "foreground-reaction", "closeup-b", "extreme-closeup"]
      : ["closeup-a", "foreground-reaction", "extreme-closeup", "closeup-a"];
    const shot = hasPulse ? "extreme-closeup" : shotCycle[idx % shotCycle.length];

    beats.push({
      startSec: Number(cursor.toFixed(2)),
      endSec,
      activeSpeaker: isB ? "B" : "A",
      poseA,
      poseB: hasSecondary ? (isB ? poseA : idx % 2 === 0 ? "laughing" : "talking") : undefined,
      emotionA,
      emotionB: hasSecondary ? (idx % 2 === 0 ? "smug" : "laughing") : undefined,
      gestureA,
      gestureB: hasSecondary ? (isB ? "point" : "idle") : undefined,
      cameraShot: shot,
      reactionTag: hasPulse && idx > 0 ? tags[idx % tags.length] : "",
    });
    cursor = endSec;
    idx++;
  }

  return {
    sceneDescription: "lively creator hangout room with glowing wall art, couch, and warm lights",
    sceneRoom: "living-room",
    roomPalette: { wall: "#232B4A", accent: "#FACC15", floor: "#3B2820" },
    characters,
    beats,
  };
}

async function analyzeCartoonStoryboardWithAI({
  keyframesA,
  keyframesB,
  transcript,
  durationSec,
  candidate,
  secondaryCandidate,
  zoomPulses,
}) {
  const allFrames = [...keyframesA, ...keyframesB];
  const fallback = buildFallbackStoryboard(
    candidate,
    secondaryCandidate,
    durationSec,
    zoomPulses,
    allFrames,
    keyframesB.length > 0
  );

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || allFrames.length === 0) return fallback;

  const transcriptLines = (transcript?.words || [])
    .slice(0, 140)
    .map((w) => `${(w.startMs / 1000).toFixed(1)}s:${w.text}`)
    .join(" ");

  const prompt = `You are an animated Shorts comedy director turning a real funny clip into an animated cartoon scene.
Clip duration: ${durationSec.toFixed(1)}s. Creator(s): ${candidate?.streamerName || "Creator"}${
    secondaryCandidate ? ` and ${secondaryCandidate.streamerName}` : ""
  }.
Transcript timeline:
${transcriptLines || "(high energy reaction clip)"}

Examine the ${allFrames.length} frames carefully. Look at the exact appearance (skin tone hex, hair/hat/cap/dreads/afro/curly-top, jersey/tshirt/hoodie + shirt hex colors, glasses, headphones, gold chain) and the room around them.
Return STRICT JSON ONLY (no markdown fences):
{
  "sceneRoom": "living-room" | "gaming-studio" | "podcast-desk" | "city-street" | "court-arena" | "boxing-ring" | "space-station",
  "roomPalette": { "wall": "#232B4A", "accent": "#FACC15", "floor": "#3B2820" },
  "sceneDescription": "1-sentence description of the real setting in the video",
  "characters": [
    {
      "id": "A",
      "name": "Creator name",
      "visualLikeness": "detailed text description of appearance and clothes",
      "refFrameIndex": 0,
      "box": [80, 180, 740, 820],
      "accentColor": "#FACC15",
      "traits": {
        "species": "human",
        "skinTone": "#8D5524",
        "hairStyle": "dreads" | "afro" | "curly-top" | "buzz" | "braids" | "spiky" | "wavy" | "cap-backwards" | "cap-forwards" | "beanie" | "hoodie-up",
        "hairColor": "#141414",
        "hatColor": "#F8FAFC",
        "facialHair": "none" | "goatee" | "beard" | "mustache" | "stubble",
        "glasses": "none" | "glasses" | "shades",
        "headphones": false,
        "chain": false,
        "outfitStyle": "tshirt" | "jersey" | "hoodie" | "jacket" | "tracksuit",
        "shirtColor": "#F8FAFC",
        "shirtAccent": "#22C55E",
        "build": "lean" | "athletic" | "broad",
        "jerseyText": "",
        "jerseyNumber": "",
        "armSleeve": false,
        "headband": false,
        "pantsColor": "#374151",
        "prop": "none" | "mic" | "phone" | "controller" | "cash" | "remote"
      }
    }
  ],
  "beats": [
    {
      "startSec": 0,
      "endSec": 3.8,
      "activeSpeaker": "A",
      "poseA": "talking",
      "poseB": "laughing",
      "emotionA": "talking" | "laughing" | "shocked" | "angry" | "smug" | "deadpan" | "screaming",
      "emotionB": "talking" | "laughing" | "shocked" | "angry" | "smug" | "deadpan" | "screaming",
      "gestureA": "idle" | "crossed-arms" | "peace" | "shrug" | "point" | "hands-up" | "facepalm" | "laugh-clutch" | "wave" | "mic" | "phone",
      "gestureB": "idle" | "crossed-arms" | "peace" | "shrug" | "point" | "hands-up" | "facepalm" | "laugh-clutch" | "wave" | "mic" | "phone",
      "cameraShot": "wide-two-shot" | "closeup-a" | "closeup-b" | "over-shoulder-a" | "over-shoulder-b" | "foreground-reaction" | "extreme-closeup",
      "reactionTag": ""
    }
  ]
}
Rules:
- "characters" must have 1 or 2 entries ("A", and "B" ONLY if 2 distinct real people appear talking/reacting in the frames!). Match exact skin tone hex, hair/hat, jerseyText/jerseyNumber, armSleeve, headband, build, and shirt colors from the frames!
- If sports/basketball/court setting appears, pick "court-arena".
- Choreograph rich TV-animation camera variety across beats ("wide-two-shot", "closeup-a", "foreground-reaction", "over-shoulder-b", "extreme-closeup" on peak punchlines)!
- "beats" must continuously cover [0, ${durationSec.toFixed(1)}] with 5 to 9 expressive comedic beats (2.2s..5.5s each).
- Leave "reactionTag" as "" (empty string) to keep the frame crisp and cinematic.`;

  const contents = [
    { text: prompt },
    ...allFrames.map((f) => ({
      inlineData: {
        mimeType: "image/jpeg",
        data: fs.readFileSync(f.path).toString("base64"),
      },
    })),
  ];

  const ai = new GoogleGenAI({ apiKey });
  const models = await getGeminiTextModels(apiKey, { preferVision: true });
  for (const model of models) {
    try {
      const res = await ai.models.generateContent({ model, contents });
      const raw = (res.text || "").trim().replace(/^```json\s*|\s*```$/g, "");
      const parsed = JSON.parse(raw);

      const chars = (Array.isArray(parsed.characters) ? parsed.characters : [])
        .slice(0, 2)
        .map((c, idx) => {
          const baseName = String(
            c.name || (idx === 0 ? candidate?.streamerName : secondaryCandidate?.streamerName) || "Creator"
          ).slice(0, 32);
          const defTraits = defaultTraitsForStreamer(baseName, idx);
          return {
            id: idx === 0 ? "A" : "B",
            name: baseName,
            visualLikeness: String(c.visualLikeness || fallback.characters[0].visualLikeness).slice(0, 240),
            refFrameIndex: Math.max(0, Math.min(allFrames.length - 1, Number(c.refFrameIndex) || 0)),
            box:
              Array.isArray(c.box) && c.box.length === 4
                ? c.box.map((n) => Math.max(0, Math.min(1000, Number(n) || 0)))
                : [80, 180, 740, 820],
            accentColor: cleanHex(c.accentColor, idx === 0 ? "#FACC15" : "#38BDF8"),
            traits: sanitizeCharacterTraits(c.traits, defTraits),
          };
        });

      if (chars.length === 0) return fallback;

      const rawBeats = Array.isArray(parsed.beats) ? parsed.beats : [];
      const sanitizedBeats = [];
      let prevEnd = 0;
      const validPoses = new Set(["talking", "laughing", "shocked"]);
      const validShots = new Set([
        "wide-two-shot",
        "closeup-a",
        "closeup-b",
        "over-shoulder-a",
        "over-shoulder-b",
        "foreground-reaction",
        "extreme-closeup",
        "dutch-punchline",
        "reaction-split",
      ]);

      for (const b of rawBeats) {
        const s = prevEnd;
        const rawEnd = Number(b.endSec);
        const e = Math.min(durationSec, Math.max(s + 1.5, Number.isFinite(rawEnd) ? rawEnd : s + 3.5));
        if (s >= durationSec - 0.3) break;
        sanitizedBeats.push({
          startSec: Number(s.toFixed(2)),
          endSec: Number(e.toFixed(2)),
          activeSpeaker: chars.length > 1 && b.activeSpeaker === "B" ? "B" : b.activeSpeaker === "BOTH" ? "BOTH" : "A",
          poseA: validPoses.has(b.poseA) ? b.poseA : "talking",
          poseB: chars.length > 1 ? (validPoses.has(b.poseB) ? b.poseB : "talking") : undefined,
          emotionA: VALID_EMOTIONS.has(b.emotionA) ? b.emotionA : "talking",
          emotionB: chars.length > 1 ? (VALID_EMOTIONS.has(b.emotionB) ? b.emotionB : "talking") : undefined,
          gestureA: VALID_GESTURES.has(b.gestureA) ? b.gestureA : "idle",
          gestureB: chars.length > 1 ? (VALID_GESTURES.has(b.gestureB) ? b.gestureB : "idle") : undefined,
          cameraShot: validShots.has(b.cameraShot) ? b.cameraShot : chars.length > 1 ? "wide-two-shot" : "closeup-a",
          reactionTag: String(b.reactionTag || "").trim().toUpperCase().slice(0, 14),
        });
        prevEnd = e;
      }
      if (sanitizedBeats.length > 0) {
        sanitizedBeats[sanitizedBeats.length - 1].endSec = Number(durationSec.toFixed(2));
      }

      const sceneRoom = VALID_ROOMS.has(parsed.sceneRoom) ? parsed.sceneRoom : fallback.sceneRoom;
      const roomPalette = {
        wall: cleanHex(parsed.roomPalette?.wall, "#232B4A"),
        accent: cleanHex(parsed.roomPalette?.accent, chars[0].accentColor || "#FACC15"),
        floor: cleanHex(parsed.roomPalette?.floor, "#3B2820"),
      };

      console.log(
        `[CARTOON] AI storyboarded ${chars.length} character(s) + traits in "${sceneRoom}" & ${sanitizedBeats.length || fallback.beats.length} beats via ${model}.`
      );
      return {
        sceneRoom,
        roomPalette,
        sceneDescription: String(parsed.sceneDescription || fallback.sceneDescription).slice(0, 240),
        characters: chars,
        beats: sanitizedBeats.length > 0 ? sanitizedBeats : fallback.beats,
      };
    } catch (err) {
      console.warn(`[CARTOON] Storyboard ${model} skipped:`, String(err?.message || err).slice(0, 120));
    }
  }
  return fallback;
}

function applyCastModeToTraits(traits, castMode, idx, customCharacter = "") {
  const next = { ...traits };
  if (castMode === "street-animals") {
    const pool = ["fox", "bulldog", "cat", "panda", "bear"];
    next.species = pool[idx % pool.length];
    return next;
  }
  if (castMode === "cyber-heroes") {
    next.species = idx % 2 === 0 ? "robot" : "alien";
    next.glasses = "shades";
    next.shirtAccent = idx % 2 === 0 ? "#38BDF8" : "#EC4899";
    return next;
  }
  if (castMode === "custom" && customCharacter) {
    const low = customCharacter.toLowerCase();
    for (const sp of ["panda", "fox", "bulldog", "cat", "bear", "alien", "robot"]) {
      if (low.includes(sp) || (sp === "bulldog" && low.includes("dog"))) {
        next.species = sp;
        break;
      }
    }
    if (low.includes("hoodie")) next.outfitStyle = "hoodie";
    if (low.includes("jersey")) next.outfitStyle = "jersey";
    if (low.includes("shades") || low.includes("sunglasses")) next.glasses = "shades";
    if (low.includes("chain")) next.chain = true;
  }
  return next;
}

async function cropCharacterReference(framePath, box, outPath) {
  const info = await probeMedia(framePath);
  const srcW = info.width || 768;
  const srcH = info.height || 432;
  const [ymin, xmin, ymax, xmax] = box || [60, 180, 760, 820];
  const bx1 = (xmin / 1000) * srcW;
  const bx2 = (xmax / 1000) * srcW;
  const by1 = (ymin / 1000) * srcH;
  const by2 = (ymax / 1000) * srcH;
  const padW = Math.max(srcW * 0.25, (bx2 - bx1) * 1.45);
  const padH = Math.max(srcH * 0.35, (by2 - by1) * 1.45);
  const size = Math.max(120, Math.round(Math.min(Math.min(srcW, srcH), Math.max(padW, padH))));
  const cx = (bx1 + bx2) / 2;
  const cy = (by1 + by2) / 2;
  const x = Math.round(Math.max(0, Math.min(srcW - size, cx - size / 2)));
  const y = Math.round(Math.max(0, Math.min(srcH - size, cy - size / 2)));

  await runCommand(ffmpegPath, [
    "-y",
    "-i",
    framePath,
    "-frames:v",
    "1",
    "-vf",
    `crop=${size}:${size}:${x}:${y},scale=768:768:flags=lanczos`,
    "-q:v",
    "2",
    outPath,
  ]);
  return outPath;
}

async function generateAiImage({
  prompt,
  refPaths = [],
  outPath,
  aspect = "9:16",
  transparent = false,
}) {
  const validRefs = (refPaths || []).filter((p) => p && fs.existsSync(p));

  const openAiKey = process.env.OPENAI_API_KEY?.trim();
  if (openAiKey) {
    try {
      if (validRefs.length > 0) {
        const form = new FormData();
        form.append("model", "gpt-image-1");
        form.append("prompt", prompt);
        form.append("size", aspect === "9:16" ? "1024x1536" : "1024x1024");
        if (transparent) {
          form.append("background", "transparent");
          form.append("output_format", "png");
        }
        validRefs.forEach((fp, i) => {
          form.append(
            "image[]",
            new Blob([fs.readFileSync(fp)], { type: "image/jpeg" }),
            `ref_${i}.jpg`
          );
        });
        const res = await fetch("https://api.openai.com/v1/images/edits", {
          method: "POST",
          headers: { Authorization: `Bearer ${openAiKey}` },
          body: form,
        });
        if (res.ok) {
          const data = await res.json();
          const b64 = data?.data?.[0]?.b64_json;
          if (b64) {
            fs.writeFileSync(outPath, Buffer.from(b64, "base64"));
            return { path: outPath, provider: "openai:gpt-image-1" };
          }
        }
      } else {
        const res = await fetch("https://api.openai.com/v1/images/generations", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${openAiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model: "gpt-image-1",
            prompt,
            size: aspect === "9:16" ? "1024x1536" : "1024x1024",
            ...(transparent ? { background: "transparent", output_format: "png" } : {}),
          }),
        });
        if (res.ok) {
          const data = await res.json();
          const b64 = data?.data?.[0]?.b64_json;
          if (b64) {
            fs.writeFileSync(outPath, Buffer.from(b64, "base64"));
            return { path: outPath, provider: "openai:gpt-image-1" };
          }
        }
      }
    } catch (err) {
      console.warn("[CARTOON] OpenAI image skipped:", String(err?.message || err).slice(0, 120));
    }
  }

  const falKey = process.env.FAL_KEY?.trim();
  if (falKey) {
    try {
      const endpoint =
        validRefs.length > 0
          ? "https://fal.run/fal-ai/nano-banana-pro/edit"
          : "https://fal.run/fal-ai/nano-banana-pro";
      const imageUrls = validRefs.map(
        (fp) => `data:image/jpeg;base64,${fs.readFileSync(fp).toString("base64")}`
      );
      const res = await fetch(endpoint, {
        method: "POST",
        headers: {
          Authorization: `Key ${falKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          prompt,
          ...(validRefs.length > 0 ? { image_urls: imageUrls } : {}),
          aspect_ratio: aspect,
          num_images: 1,
          output_format: "png",
        }),
      });
      if (res.ok) {
        const data = await res.json();
        const url = data?.images?.[0]?.url;
        if (url) {
          const imgRes = await fetch(url);
          if (imgRes.ok) {
            fs.writeFileSync(outPath, Buffer.from(await imgRes.arrayBuffer()));
            return { path: outPath, provider: "fal:nano-banana-pro" };
          }
        }
      }
    } catch (err) {
      console.warn("[CARTOON] Fal image skipped:", String(err?.message || err).slice(0, 120));
    }
  }

  // Only attempt Gemini native image gen when user explicitly configured a billed image model
  const explicitGeminiImg = process.env.GEMINI_IMAGE_MODEL?.trim();
  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  if (explicitGeminiImg && geminiKey && !geminiImageQuotaExhausted) {
    const models = await getGeminiImageModels(geminiKey);
    const ai = new GoogleGenAI({ apiKey: geminiKey });
    const parts = [{ text: prompt }];
    for (const fp of validRefs) {
      parts.push({
        inlineData: {
          mimeType: "image/jpeg",
          data: fs.readFileSync(fp).toString("base64"),
        },
      });
    }
    for (const modelName of models) {
      if (geminiImageQuotaExhausted) break;
      try {
        const response = await ai.models.generateContent({
          model: modelName,
          contents: parts,
          config: {
            responseModalities: ["IMAGE"],
            imageConfig: { aspectRatio: aspect },
          },
        });
        const outParts = response.candidates?.[0]?.content?.parts || [];
        for (const p of outParts) {
          if (p.inlineData?.data) {
            fs.writeFileSync(outPath, Buffer.from(p.inlineData.data, "base64"));
            return { path: outPath, provider: `gemini:${modelName}` };
          }
        }
      } catch (err) {
        const msg = String(err?.message || err);
        if (/429|RESOURCE_EXHAUSTED|quota/i.test(msg)) {
          geminiImageQuotaExhausted = true;
          console.warn(`[CARTOON] ${modelName} quota exceeded — using rigged animated vector engine.`);
          break;
        }
        console.warn(`[CARTOON] ${modelName} skipped:`, msg.slice(0, 120));
      }
    }
  }

  return null;
}

async function runWithConcurrency(tasks, concurrency = 3) {
  const results = new Array(tasks.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(concurrency, tasks.length) }, async () => {
    while (cursor < tasks.length) {
      const idx = cursor++;
      results[idx] = await tasks[idx]();
    }
  });
  await Promise.all(workers);
  return results;
}

function resolveRequestedRoom(cfg, storyboard) {
  if (cfg.bg === "custom" && cfg.customBg) {
    const low = cfg.customBg.toLowerCase();
    if (/space|galaxy|moon|planet|ship|star/i.test(low)) return "space-station";
    if (/basketball|court|hoop|nba|lakers|gym/i.test(low)) return "court-arena";
    if (/ring|box|arena|fight|stage/i.test(low)) return "boxing-ring";
    if (/street|city|night|diner|outside|car/i.test(low)) return "city-street";
    if (/podcast|mic|studio|talk/i.test(low)) return "podcast-desk";
    if (/game|gaming|rgb|neon|computer|desk/i.test(low)) return "gaming-studio";
    return "living-room";
  }
  const preset = CARTOON_BG_PRESETS[cfg.bg];
  if (preset?.room && VALID_ROOMS.has(preset.room)) return preset.room;
  return VALID_ROOMS.has(storyboard.sceneRoom) ? storyboard.sceneRoom : "living-room";
}

export async function buildCartoonProduction({
  projectId,
  videoPath,
  secondaryVideoPath = null,
  startSec = 0,
  durationSec = 25,
  transcript = { words: [] },
  zoomPulses = [],
  candidate,
  secondaryCandidate = null,
  cartoonConfig,
  workDir,
  isDemo = false,
}) {
  const cfg = parseCartoonConfig({ enabled: true, ...(cartoonConfig || {}) });
  if (cfg.cast === "chibi-toys" && cfg.style !== "chibi-pop" && cfg.style !== "vinyl-toy-3d") {
    cfg.style = "chibi-pop";
  }
  const styleSpec = CARTOON_STYLES[cfg.style] || CARTOON_STYLES["saturday-2d"];
  const bgSpec = CARTOON_BG_PRESETS[cfg.bg] || CARTOON_BG_PRESETS["match-video"];
  const castSpec = CARTOON_CAST_MODES[cfg.cast] || CARTOON_CAST_MODES.likeness;

  const cartoonDir = path.join(workDir, "cartoon-assets");
  fs.mkdirSync(cartoonDir, { recursive: true });

  console.log(
    `[CARTOON] Building ${styleSpec.label} Short (cast=${cfg.cast}, bg=${cfg.bg}) for "${candidate?.streamerName || "Creator"}"...`
  );

  const [keyframesA, keyframesB] = await Promise.all([
    extractKeyframes(videoPath, startSec, durationSec, 6, cartoonDir, "kfa"),
    secondaryVideoPath && fs.existsSync(secondaryVideoPath)
      ? extractKeyframes(secondaryVideoPath, 0, Math.min(12, durationSec), 2, cartoonDir, "kfb")
      : Promise.resolve([]),
  ]);
  const allFrames = [...keyframesA, ...keyframesB];

  const storyboard = await analyzeCartoonStoryboardWithAI({
    keyframesA,
    keyframesB,
    transcript,
    durationSec,
    candidate,
    secondaryCandidate,
    zoomPulses,
  });

  const sceneRoom = resolveRequestedRoom(cfg, storyboard);

  // Only invoke external paid AI sprite rendering when OPENAI_API_KEY, FAL_KEY, or GEMINI_IMAGE_MODEL is configured
  const hasPaidImageProvider = Boolean(
    process.env.OPENAI_API_KEY?.trim() ||
      process.env.FAL_KEY?.trim() ||
      process.env.GEMINI_IMAGE_MODEL?.trim()
  );
  const tryAiSprites = hasPaidImageProvider && !isDemo;

  let renderMode = "vector-rig";
  let providerSummary = `vector-rig (${styleSpec.badge})`;
  const mediaFiles = {};
  let bgOutPath = path.join(cartoonDir, "cartoon-bg.png");
  let vectorHasCustomBg = false;
  const aiSpriteCharAssets = [];

  // Load user-supplied Custom Character roster (_queue/characters.json) if present
  let savedCustomChars = [];
  try {
    const charsFile = path.join(PATHS.root, "_queue", "characters.json");
    if (fs.existsSync(charsFile)) {
      const rawChars = JSON.parse(fs.readFileSync(charsFile, "utf8"));
      savedCustomChars = Array.isArray(rawChars?.characters) ? rawChars.characters : [];
    }
  } catch {}

  const bgRefFrame = keyframesA[Math.floor(keyframesA.length / 2)]?.path || allFrames[0]?.path || null;

  // Free $0 Open-Source AI Cartoon Art Pipeline (HF Router FLUX / Cloudflare FLUX / HF Space / AnimeGANv3 / Pollinations + rembg)
  if (!tryAiSprites && !isDemo) {
    const providersUsed = new Set();
    const freeWorldDesc =
      cfg.bg === "custom" && cfg.customBg
        ? cfg.customBg
        : cfg.bg === "match-video"
          ? storyboard.sceneDescription || bgSpec.prompt
          : bgSpec.prompt;

    if (cfg.style === "neural-anime" && bgRefFrame) {
      const styled = stylizeImageWithAnimeGan({
        inputPath: bgRefFrame,
        outputPath: bgOutPath,
        style: "shinkai",
      });
      if (styled?.path) {
        mediaFiles["cartoon-bg.png"] = bgOutPath;
        vectorHasCustomBg = true;
        providersUsed.add(styled.provider);
      }
    }

    if (!fs.existsSync(bgOutPath)) {
      const freeHit = await generateFreeAiImage({
        prompt: `Vertical 9:16 rich illustrated 2D cartoon background scene (${styleSpec.prompt}): ${freeWorldDesc}. Clean architectural perspective world for foreground characters, crisp cel-shading, ZERO people, ZERO text, ZERO faces.`,
        outPath: bgOutPath,
        width: 768,
        height: 1344,
        seed: 42,
      });
      if (freeHit?.path) {
        mediaFiles["cartoon-bg.png"] = bgOutPath;
        vectorHasCustomBg = true;
        providersUsed.add(freeHit.provider);
      }
    }

    // Generate free 2D cartoon character transparent PNG cutouts (or load matching custom character image)
    const freeSpriteResults = [];
    for (let ci = 0; ci < storyboard.characters.length; ci++) {
      const ch = storyboard.characters[ci];
      const poseFiles = {
        talking: path.join(cartoonDir, `char-${ch.id.toLowerCase()}-talking.png`),
        laughing: path.join(cartoonDir, `char-${ch.id.toLowerCase()}-laughing.png`),
        shocked: path.join(cartoonDir, `char-${ch.id.toLowerCase()}-shocked.png`),
      };
      const rosterMatch = savedCustomChars.find(
        (sc) => sc?.name && ch?.name && sc.name.toLowerCase() === ch.name.toLowerCase()
      );
      const characterDesc =
        cfg.cast === "custom" && cfg.customCharacter
          ? `${cfg.customCharacter} inspired by ${ch.visualLikeness}`
          : rosterMatch?.visualPrompt
            ? `${rosterMatch.visualPrompt}, ${castSpec.prompt}`
            : `${castSpec.prompt}. Visual details: ${ch.visualLikeness}`;

      let talkingOk = false;
      // Optional user-supplied custom character reference image URL / file
      if (rosterMatch?.imageUrl) {
        try {
          const refRaw = path.join(cartoonDir, `custom-${ch.id.toLowerCase()}-src.png`);
          if (rosterMatch.imageUrl.startsWith("http")) {
            const imgRes = await fetch(rosterMatch.imageUrl);
            if (imgRes.ok) fs.writeFileSync(refRaw, Buffer.from(await imgRes.arrayBuffer()));
          } else {
            const localImg = path.isAbsolute(rosterMatch.imageUrl)
              ? rosterMatch.imageUrl
              : path.join(PATHS.root, rosterMatch.imageUrl);
            if (fs.existsSync(localImg)) fs.copyFileSync(localImg, refRaw);
          }
          if (fs.existsSync(refRaw)) {
            const cut = await removeBackgroundToPng(refRaw, poseFiles.talking);
            if (cut.ok) {
              talkingOk = true;
              providersUsed.add("custom-character");
            }
          }
        } catch {}
      }

      if (!talkingOk) {
        const posePrompts = [
          ["talking", "animated expressive talking portrait, confident 3/4 pose"],
          ["laughing", "laughing hard with big joyful comedic smile"],
          ["shocked", "jaw-dropped mind-blown shocked expression, eyes wide"],
        ];
        for (let pi = 0; pi < posePrompts.length; pi++) {
          const [poseKey, poseHint] = posePrompts[pi];
          const sp = await generateCartoonCharacterSprite({
            prompt: `${styleSpec.prompt}. Subject: ${characterDesc}. Expression & pose: ${poseHint}`,
            outPath: poseFiles[poseKey],
            seed: 100 + ci * 17 + pi,
          });
          if (sp?.path) {
            if (poseKey === "talking") talkingOk = true;
            providersUsed.add(sp.provider);
          }
        }
      }

      if (talkingOk) {
        if (!fs.existsSync(poseFiles.laughing)) fs.copyFileSync(poseFiles.talking, poseFiles.laughing);
        if (!fs.existsSync(poseFiles.shocked)) fs.copyFileSync(poseFiles.talking, poseFiles.shocked);
        freeSpriteResults.push({ ch, poseFiles });
      }
    }

    if (fs.existsSync(bgOutPath) && freeSpriteResults.length === storyboard.characters.length) {
      renderMode = "ai-sprites";
      aiSpriteCharAssets.push(...freeSpriteResults);
      for (const item of freeSpriteResults) {
        mediaFiles[`char-${item.ch.id.toLowerCase()}-talking.png`] = item.poseFiles.talking;
        mediaFiles[`char-${item.ch.id.toLowerCase()}-laughing.png`] = item.poseFiles.laughing;
        mediaFiles[`char-${item.ch.id.toLowerCase()}-shocked.png`] = item.poseFiles.shocked;
      }
    }

    if (providersUsed.size > 0) {
      providerSummary =
        renderMode === "ai-sprites"
          ? Array.from(providersUsed).join(", ")
          : `vector-rig+${Array.from(providersUsed).join(",")}`;
    }
  }

  if (tryAiSprites && allFrames.length > 0) {
    const charRefs = [];
    for (let i = 0; i < storyboard.characters.length; i++) {
      const ch = storyboard.characters[i];
      const frameObj = allFrames[ch.refFrameIndex] || allFrames[0];
      const cropPath = path.join(cartoonDir, `ref_${ch.id.toLowerCase()}.jpg`);
      if (frameObj?.path) {
        await cropCharacterReference(frameObj.path, ch.box, cropPath);
      }
      charRefs.push({ ch, refCropPath: fs.existsSync(cropPath) ? cropPath : frameObj?.path || null });
    }

    const bgRefFrame = keyframesA[Math.floor(keyframesA.length / 2)]?.path || allFrames[0]?.path || null;
    const bgDescription =
      cfg.bg === "custom" && cfg.customBg
        ? cfg.customBg
        : cfg.bg === "match-video"
          ? `cartoon recreation of: ${storyboard.sceneDescription}`
          : bgSpec.prompt;
    const bgPrompt = `Create a vertical 9:16 animated cartoon background environment.
Style: ${styleSpec.prompt}.
Environment: ${bgDescription}.
CRITICAL RULES: NO people, NO characters, NO faces, NO text, NO logos, NO subtitles.`;

    const providersUsed = new Set();
    let allSucceeded = true;
    const tasks = [
      async () => {
        const hit = await generateAiImage({
          prompt: bgPrompt,
          refPaths: cfg.bg === "match-video" && bgRefFrame ? [bgRefFrame] : [],
          outPath: bgOutPath,
          aspect: "9:16",
          transparent: false,
        });
        if (hit) providersUsed.add(hit.provider);
        else allSucceeded = false;
      },
    ];

    for (const { ch, refCropPath } of charRefs) {
      const poseFiles = {
        talking: path.join(cartoonDir, `char-${ch.id.toLowerCase()}-talking.png`),
        laughing: path.join(cartoonDir, `char-${ch.id.toLowerCase()}-laughing.png`),
        shocked: path.join(cartoonDir, `char-${ch.id.toLowerCase()}-shocked.png`),
      };
      const characterDesc =
        cfg.cast === "custom" && cfg.customCharacter
          ? `${cfg.customCharacter} inspired by ${ch.visualLikeness}`
          : `${castSpec.prompt}. Visual details: ${ch.visualLikeness}`;

      const poseInstructions = {
        talking: "animated mid-sentence talking expressively, dynamic hand gesture",
        laughing: "laughing hard with big joyful comedic smile",
        shocked: "jaw-dropped mind-blown shocked expression, hands raised",
      };

      for (const poseKey of ["talking", "laughing", "shocked"]) {
        tasks.push(async () => {
          if (!refCropPath) {
            allSucceeded = false;
            return;
          }
          const prompt = `Cartoon character sprite. Art Style: ${styleSpec.prompt}. Subject: Upper-body ${characterDesc}. Pose: ${poseInstructions[poseKey]}. Isolated on pure flat solid #FFFFFF white background (or transparent), ZERO scenery, ZERO text.`;
          const hit = await generateAiImage({
            prompt,
            refPaths: [refCropPath],
            outPath: poseFiles[poseKey],
            aspect: "1:1",
            transparent: true,
          });
          if (hit) {
            providersUsed.add(hit.provider);
            if (!hasAlphaTransparency(poseFiles[poseKey])) {
              const cutTemp = poseFiles[poseKey].replace(/\.png$/i, "_cut.png");
              const res = await removeBackgroundToPng(poseFiles[poseKey], cutTemp);
              if (res.ok && fs.existsSync(cutTemp)) fs.renameSync(cutTemp, poseFiles[poseKey]);
            }
          } else {
            allSucceeded = false;
          }
        });
      }

      aiSpriteCharAssets.push({ ch, poseFiles });
    }

    await runWithConcurrency(tasks, 3);
    if (allSucceeded && fs.existsSync(bgOutPath)) {
      renderMode = "ai-sprites";
      providerSummary = Array.from(providersUsed).join(", ");
      mediaFiles["cartoon-bg.png"] = bgOutPath;
      for (const item of aiSpriteCharAssets) {
        mediaFiles[`char-${item.ch.id.toLowerCase()}-talking.png`] = item.poseFiles.talking;
        mediaFiles[`char-${item.ch.id.toLowerCase()}-laughing.png`] = item.poseFiles.laughing;
        mediaFiles[`char-${item.ch.id.toLowerCase()}-shocked.png`] = item.poseFiles.shocked;
      }
    }
  }

  const characters = storyboard.characters.map((ch, idx) => {
    const finalTraits = applyCastModeToTraits(
      ch.traits || defaultTraitsForStreamer(ch.name, idx),
      cfg.cast,
      idx,
      cfg.customCharacter
    );
    const asset = {
      id: ch.id,
      name: ch.name,
      role: ch.id === "A" ? "Lead" : "Co-Host",
      accentColor: ch.accentColor || (idx === 0 ? "#FACC15" : "#38BDF8"),
      traits: finalTraits,
    };
    if (renderMode === "ai-sprites") {
      asset.poses = {
        talking: `work/${projectId}/char-${ch.id.toLowerCase()}-talking.png`,
        laughing: `work/${projectId}/char-${ch.id.toLowerCase()}-laughing.png`,
        shocked: `work/${projectId}/char-${ch.id.toLowerCase()}-shocked.png`,
      };
    }
    return asset;
  });

  const fps = 30;
  const totalFrames = Math.max(90, Math.round(durationSec * fps));
  const [audioEnvelope, mouthCues] = await Promise.all([
    Promise.resolve(extractAudioEnvelope(videoPath, startSec, durationSec, fps)),
    isDemo
      ? Promise.resolve([])
      : generatePhonemeCues({
          videoPath,
          startSec,
          durationSec,
          transcriptText: transcript?.fullTranscript || "",
          workDir: cartoonDir,
          fps,
        }),
  ]);

  const beats = [];
  for (const b of storyboard.beats) {
    const startFrame = Math.max(0, Math.round(b.startSec * fps));
    const endFrame = Math.min(totalFrames, Math.max(startFrame + 15, Math.round(b.endSec * fps)));
    if (startFrame >= totalFrames) break;
    beats.push({
      startFrame,
      endFrame,
      activeSpeaker: b.activeSpeaker,
      poseA: b.poseA,
      poseB: b.poseB,
      emotionA: b.emotionA || (b.poseA === "laughing" ? "laughing" : b.poseA === "shocked" ? "shocked" : "talking"),
      emotionB:
        characters.length > 1
          ? b.emotionB || (b.poseB === "laughing" ? "laughing" : b.poseB === "shocked" ? "shocked" : "talking")
          : undefined,
      gestureA: b.gestureA || (b.poseA === "shocked" ? "hands-up" : b.poseA === "laughing" ? "laugh-clutch" : "point"),
      gestureB: characters.length > 1 ? b.gestureB || "idle" : undefined,
      cameraShot: b.cameraShot,
      reactionTag: b.reactionTag || "",
    });
  }
  if (beats.length > 0) {
    beats[beats.length - 1].endFrame = totalFrames;
  }

  const cartoonScene = {
    style: cfg.style,
    bgPreset: cfg.bg,
    castMode: cfg.cast,
    renderMode,
    sceneRoom,
    roomPalette: storyboard.roomPalette || { wall: "#232B4A", accent: "#FACC15", floor: "#3B2820" },
    ...(renderMode === "ai-sprites" || vectorHasCustomBg
      ? { bgImageSrc: `work/${projectId}/cartoon-bg.png` }
      : {}),
    audioSrc: `work/${projectId}/source.mp4`,
    audioStartFromFrame: Math.max(0, Math.round(startSec * fps)),
    characters,
    beats,
    audioEnvelope,
    mouthCues,
    styleBadge: "",
  };

  const thumbAssets =
    renderMode === "ai-sprites"
      ? {
          bgPath: bgOutPath,
          subjectAPath: aiSpriteCharAssets[0]?.poseFiles?.shocked || null,
          subjectBPath: aiSpriteCharAssets[1]?.poseFiles?.laughing || null,
        }
      : null;

  console.log(
    `[CARTOON] Ready (${styleSpec.badge}) via ${providerSummary} | room=${sceneRoom} | ${characters.length} character(s) | ${beats.length} beat(s)`
  );

  return {
    cartoonScene,
    mediaFiles,
    thumbAssets,
    providerUsed: providerSummary,
    cartoonConfig: cfg,
  };
}
