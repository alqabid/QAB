import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { GoogleGenAI } from "@google/genai";
import { ffmpegPath, probeMedia, runCommand } from "./lib/env.mjs";
import { getGeminiImageModels, getGeminiTextModels } from "./lib/gemini.mjs";
import { removeBackgroundToPng } from "./lib/cutout.mjs";

let geminiImageQuotaExhausted = false;

export const CARTOON_STYLES = {
  "pixar-3d": {
    id: "pixar-3d",
    label: "Pixar 3D",
    badge: "PIXAR 3D",
    prompt:
      "Pixar & DreamWorks feature-film 3D CGI animation, rich subsurface scattering skin, expressive oversized eyes, volumetric rim lighting, soft cinema depth of field, ultra-clean stylized 3D materials",
  },
  "spiderverse-3d": {
    id: "spiderverse-3d",
    label: "Spider-Verse 3D",
    badge: "SPIDER-VERSE 3D",
    prompt:
      "Into the Spider-Verse 3D stylized CGI animation, subtle comic halftone shadows, crisp chromatic rim highlights, kinetic hand-painted 3D textures, bold high-contrast studio lighting",
  },
  "clay-3d": {
    id: "clay-3d",
    label: "Claymation 3D",
    badge: "CLAYMATION 3D",
    prompt:
      "Laika-grade handcrafted 3D stop-motion claymation animation, tactile miniature sculpting, soft studio tabletop keylight, charming expressive facial features",
  },
  "anime-3d": {
    id: "anime-3d",
    label: "Anime 3D",
    badge: "ANIME 3D",
    prompt:
      "Arc System Works & Makoto Shinkai 3D cel-shaded anime style, razor-sharp dramatic rim lighting, vivid vibrant colors, hyper-expressive anime eyes and hair",
  },
  "vinyl-toy-3d": {
    id: "vinyl-toy-3d",
    label: "Vinyl Toy 3D",
    badge: "VINYL TOY 3D",
    prompt:
      "Designer Kidrobot & Superplastic 3D stylized collectible figure aesthetic, smooth matte-gloss vinyl textures, chunky expressive proportions, studio product rim lighting",
  },
};

export const CARTOON_BG_PRESETS = {
  "match-video": {
    id: "match-video",
    label: "Match Video Scene (3D)",
    prompt:
      "a faithful 3D cartoon recreation of the real room or environment shown in the reference video frames, with stylized 3D props, cozy cinematic lighting, and rich depth",
  },
  "gaming-studio": {
    id: "gaming-studio",
    label: "Neon Gaming Studio 3D",
    prompt:
      "a vibrant 3D animated streamer gaming room with glowing neon LED wall panels, RGB ambient bounce light, plush gaming chair, dual monitors blurred in depth of field",
  },
  "podcast-desk": {
    id: "podcast-desk",
    label: "Podcast Desk 3D",
    prompt:
      "a sleek 3D animated late-night comedy podcast studio with warm amber acoustic wall panels, stylized broadcast boom mics out of focus, moody rim light",
  },
  "city-street": {
    id: "city-street",
    label: "City Street 3D",
    prompt:
      "a bustling stylized 3D animated downtown street at golden twilight, glowing shopfronts, stylized streetlamps, atmospheric depth bokeh",
  },
  "boxing-ring": {
    id: "boxing-ring",
    label: "Boxing Ring 3D",
    prompt:
      "a dramatic 3D animated arena boxing ring under volumetric overhead spotlights, cheering crowd silhouettes in soft bokeh, ropes and electric atmosphere",
  },
  "space-station": {
    id: "space-station",
    label: "Space Station 3D",
    prompt:
      "a colorful 3D animated orbital spaceship bridge with holographic consoles, futuristic viewport overlooking a glowing blue planet and stars",
  },
  custom: {
    id: "custom",
    label: "Custom 3D World",
    prompt: "a stylized 3D animated cinematic set",
  },
};

export const CARTOON_CAST_MODES = {
  likeness: {
    id: "likeness",
    label: "Match People in Video",
    prompt:
      "a caricature-accurate 3D cartoon version of the EXACT real person shown in the reference face image — preserving their exact skin tone, hairstyle, facial structure, hairline, facial hair, glasses, headphones, hat, and clothing colors",
  },
  "street-animals": {
    id: "street-animals",
    label: "3D Street Animals",
    prompt:
      "an anthropomorphic cool hip-hop 3D cartoon animal character inspired by the reference person's outfit, glasses/hat, energy, and colors (e.g. swagger fox, wolf, or bulldog wearing matching streetwear)",
  },
  "cyber-heroes": {
    id: "cyber-heroes",
    label: "3D Cyber Heroes",
    prompt:
      "a futuristic 3D cartoon cyber-street superhero inspired by the reference person's face traits, hair silhouette, and outfit palette with glowing jacket accents",
  },
  "chibi-toys": {
    id: "chibi-toys",
    label: "3D Chibi Toys",
    prompt:
      "an adorable stylized big-head 3D Chibi toy caricature of the reference person matching their exact hairstyle, skin tone, accessories, and outfit",
  },
  custom: {
    id: "custom",
    label: "Custom Characters",
    prompt:
      "a custom 3D cartoon character keeping the personality and outfit vibe of the reference person",
  },
};

export function parseCartoonConfig(raw) {
  const defaults = {
    enabled: false,
    style: "pixar-3d",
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
    Number((0.28 + 0.25 * Math.abs(Math.sin(i * 0.28))).toFixed(3))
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

    // Light 3-tap temporal smoothing so character motion feels fluid instead of jittery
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
    const shot = hasSecondary
      ? idx % 3 === 0
        ? "wide-two-shot"
        : isB
          ? "closeup-b"
          : "closeup-a"
      : hasPulse
        ? "dutch-punchline"
        : "closeup-a";

    beats.push({
      startSec: Number(cursor.toFixed(2)),
      endSec,
      activeSpeaker: isB ? "B" : "A",
      poseA,
      poseB: hasSecondary ? (isB ? poseA : idx % 2 === 0 ? "laughing" : "talking") : undefined,
      cameraShot: shot,
      reactionTag: hasPulse && idx > 0 ? tags[idx % tags.length] : "",
    });
    cursor = endSec;
    idx++;
  }

  return {
    sceneDescription: "colorful lively creator room with microphone, warm keylight, and dynamic backdrop",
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

  const prompt = `You are a 3D animated Shorts comedy director turning a real funny clip into an animated cartoon remake.
Clip duration: ${durationSec.toFixed(1)}s. Creator(s): ${candidate?.streamerName || "Creator"}${
    secondaryCandidate ? ` and ${secondaryCandidate.streamerName}` : ""
  }.
Transcript timeline:
${transcriptLines || "(high energy reaction clip)"}

Examine the ${allFrames.length} frames (indexed 0 to ${allFrames.length - 1}). Notice whether there are 1 or 2 people on screen.
Return STRICT JSON ONLY (no markdown fences):
{
  "sceneDescription": "1-sentence description of the room/setting for building a 3D cartoon set",
  "characters": [
    {
      "id": "A",
      "name": "Creator name",
      "visualLikeness": "detailed appearance (skin tone, exact hair/braids/fade, glasses, headphones, facial hair, shirt/hoodie color)",
      "refFrameIndex": 0,
      "box": [ymin, xmin, ymax, xmax],
      "accentColor": "#FACC15"
    }
  ],
  "beats": [
    {
      "startSec": 0,
      "endSec": 4.2,
      "activeSpeaker": "A",
      "poseA": "talking",
      "poseB": "laughing",
      "cameraShot": "closeup-a",
      "reactionTag": ""
    }
  ]
}
Rules:
- "characters" must have 1 or 2 entries ("A", and optionally "B" ONLY if 2 distinct people are clearly featured).
- "box" is normalized 0..1000 framing the person's head & upper torso cleanly for reference likeness.
- "beats" must continuously cover [0, ${durationSec.toFixed(1)}] with 5 to 8 comedic cuts (each 2.5s..6s).
- Allowed poses: "talking" | "laughing" | "shocked".
- Allowed cameraShot: "wide-two-shot" | "closeup-a" | "closeup-b" | "dutch-punchline" | "reaction-split".
- Add short punchy "reactionTag" ("NO WAY", "?!", "CAUGHT", "BRUH") on ONLY the 1-2 funniest punchlines (empty string on others).`;

  const contents = [
    { text: prompt },
    ...allFrames.map((f, i) => ({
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
        .map((c, idx) => ({
          id: idx === 0 ? "A" : "B",
          name: String(c.name || (idx === 0 ? candidate?.streamerName : secondaryCandidate?.streamerName) || "Creator").slice(0, 32),
          visualLikeness: String(c.visualLikeness || fallback.characters[0].visualLikeness).slice(0, 240),
          refFrameIndex: Math.max(0, Math.min(allFrames.length - 1, Number(c.refFrameIndex) || 0)),
          box:
            Array.isArray(c.box) && c.box.length === 4
              ? c.box.map((n) => Math.max(0, Math.min(1000, Number(n) || 0)))
              : [80, 180, 740, 820],
          accentColor: /^#[0-9a-fA-F]{6}$/.test(String(c.accentColor || ""))
            ? c.accentColor
            : idx === 0
              ? "#FACC15"
              : "#38BDF8",
        }));

      if (chars.length === 0) return fallback;

      const rawBeats = Array.isArray(parsed.beats) ? parsed.beats : [];
      const sanitizedBeats = [];
      let prevEnd = 0;
      for (const b of rawBeats) {
        const s = prevEnd;
        const rawEnd = Number(b.endSec);
        const e = Math.min(durationSec, Math.max(s + 1.5, Number.isFinite(rawEnd) ? rawEnd : s + 3.5));
        if (s >= durationSec - 0.3) break;
        const validPoses = new Set(["talking", "laughing", "shocked"]);
        const validShots = new Set(["wide-two-shot", "closeup-a", "closeup-b", "dutch-punchline", "reaction-split"]);
        sanitizedBeats.push({
          startSec: Number(s.toFixed(2)),
          endSec: Number(e.toFixed(2)),
          activeSpeaker: chars.length > 1 && b.activeSpeaker === "B" ? "B" : b.activeSpeaker === "BOTH" ? "BOTH" : "A",
          poseA: validPoses.has(b.poseA) ? b.poseA : "talking",
          poseB: chars.length > 1 ? (validPoses.has(b.poseB) ? b.poseB : "talking") : undefined,
          cameraShot: validShots.has(b.cameraShot) ? b.cameraShot : "closeup-a",
          reactionTag: String(b.reactionTag || "").trim().toUpperCase().slice(0, 14),
        });
        prevEnd = e;
      }
      if (sanitizedBeats.length > 0) {
        sanitizedBeats[sanitizedBeats.length - 1].endSec = Number(durationSec.toFixed(2));
      }

      console.log(
        `[CARTOON] AI storyboarded ${chars.length} character(s) and ${sanitizedBeats.length || fallback.beats.length} comedic beats via ${model}.`
      );
      return {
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

  // 1. OpenAI gpt-image-1 (supports native transparent PNG sprites!)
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

  // 2. Fal AI nano-banana-pro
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

  // 3. Gemini native image generation
  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  if (geminiKey && !geminiImageQuotaExhausted) {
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
    let quotaErrors = 0;
    let totalErrors = 0;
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
        totalErrors++;
        const msg = String(err?.message || err);
        if (/429|RESOURCE_EXHAUSTED|quota/i.test(msg)) {
          quotaErrors++;
        }
        console.warn(`[CARTOON] ${modelName} skipped:`, msg.slice(0, 120));
      }
    }
    if (models.length > 0 && quotaErrors > 0 && quotaErrors === totalErrors && !geminiImageQuotaExhausted) {
      geminiImageQuotaExhausted = true;
      console.warn(
        "[CARTOON] Gemini image generation returned 429 (free-tier image quota is 0). Falling back to local toon styling — add FAL_KEY, OPENAI_API_KEY, or enable Gemini billing in GitHub Secrets for full AI 3D Pixar character renders."
      );
    }
  }

  return null;
}

async function createLocalToonBackground(srcFramePath, outPngPath) {
  await runCommand(ffmpegPath, [
    "-y",
    "-i",
    srcFramePath,
    "-frames:v",
    "1",
    "-vf",
    "scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,eq=saturation=1.48:contrast=1.18:brightness=0.02,gblur=sigma=3.2,vignette=PI/4",
    outPngPath,
  ]);
  return outPngPath;
}

async function createLocalToonCharacterPose(refCropPath, outPngPath, poseKey = "talking") {
  const tempGradePath = outPngPath.replace(/\.png$/i, "_tmp_toon.png");
  const zoomMap = { talking: 1.0, laughing: 1.06, shocked: 1.12 };
  const hueMap = { talking: "0", laughing: "8", shocked: "-8" };
  const z = zoomMap[poseKey] || 1.0;
  const cropW = Math.round(768 / z);
  const off = Math.round((768 - cropW) / 2);

  await runCommand(ffmpegPath, [
    "-y",
    "-i",
    refCropPath,
    "-frames:v",
    "1",
    "-vf",
    `crop=${cropW}:${cropW}:${off}:${off},scale=900:900:flags=lanczos,eq=saturation=1.55:contrast=1.22,hue=h=${hueMap[poseKey] || 0},unsharp=5:5:1.25:5:5:0.0`,
    tempGradePath,
  ]);

  const cutout = await removeBackgroundToPng(tempGradePath, outPngPath);
  if (fs.existsSync(tempGradePath) && cutout.ok && fs.existsSync(outPngPath)) {
    fs.unlinkSync(tempGradePath);
    return outPngPath;
  }

  // Soft circular portrait cutout guarantees clean transparent edges even on synthetic demo bars
  const sourceForMask = fs.existsSync(tempGradePath) ? tempGradePath : refCropPath;
  await runCommand(ffmpegPath, [
    "-y",
    "-i",
    sourceForMask,
    "-frames:v",
    "1",
    "-vf",
    "scale=780:780:force_original_aspect_ratio=increase,crop=780:780,format=rgba,geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='if(lte(hypot(X-W/2,Y-H/2),min(W,H)*0.44),255,0)'",
    outPngPath,
  ]);
  if (fs.existsSync(tempGradePath)) fs.unlinkSync(tempGradePath);
  return outPngPath;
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
  const styleSpec = CARTOON_STYLES[cfg.style] || CARTOON_STYLES["pixar-3d"];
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

  // Crop face/upper-body references for each detected character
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

  const hasImageApiKey = Boolean(
    process.env.OPENAI_API_KEY?.trim() ||
      process.env.FAL_KEY?.trim() ||
      process.env.GEMINI_API_KEY?.trim()
  );
  const useAiGenerators = hasImageApiKey && !isDemo;

  const providersUsed = new Set();
  const bgOutPath = path.join(cartoonDir, "cartoon-bg.png");
  const bgRefFrame = keyframesA[Math.floor(keyframesA.length / 2)]?.path || allFrames[0]?.path || null;

  const bgDescription =
    cfg.bg === "custom" && cfg.customBg
      ? cfg.customBg
      : cfg.bg === "match-video"
        ? `3D animated recreation of: ${storyboard.sceneDescription}`
        : bgSpec.prompt;

  const bgPrompt = `Create a vertical 9:16 3D cartoon background environment.
Style: ${styleSpec.prompt}.
Environment: ${bgDescription}.
CRITICAL RULES: NO people, NO characters, NO faces, NO text, NO logos, NO subtitles, NO watermarks anywhere in the scene. Leave clean open central composition space for animated characters in foreground.`;

  const assetTasks = [
    async () => {
      if (useAiGenerators) {
        const hit = await generateAiImage({
          prompt: bgPrompt,
          refPaths: cfg.bg === "match-video" && bgRefFrame ? [bgRefFrame] : [],
          outPath: bgOutPath,
          aspect: "9:16",
          transparent: false,
        });
        if (hit) {
          providersUsed.add(hit.provider);
          return;
        }
      }
      await createLocalToonBackground(bgRefFrame, bgOutPath);
      providersUsed.add("local-toon-fallback");
    },
  ];

  const characterAssets = [];
  for (const { ch, refCropPath } of charRefs) {
    const poseFiles = {
      talking: path.join(cartoonDir, `char-${ch.id.toLowerCase()}-talking.png`),
      laughing: path.join(cartoonDir, `char-${ch.id.toLowerCase()}-laughing.png`),
      shocked: path.join(cartoonDir, `char-${ch.id.toLowerCase()}-shocked.png`),
    };

    const characterDesc =
      cfg.cast === "custom" && cfg.customCharacter
        ? `${cfg.customCharacter} inspired by ${ch.visualLikeness}`
        : `${castSpec.prompt}. Visual details from the real person: ${ch.visualLikeness}`;

    const poseInstructions = {
      talking: "animated mid-sentence talking expressively, dynamic hand gesture, confident lively posture",
      laughing: "laughing hard with big joyful comedic smile, eyes crinkled, leaning slightly back",
      shocked: "jaw-dropped mind-blown comedic shocked expression, wide eyes, hands raised in disbelief",
    };

    for (const poseKey of ["talking", "laughing", "shocked"]) {
      const outPosePath = poseFiles[poseKey];
      assetTasks.push(async () => {
        if (useAiGenerators && refCropPath) {
          const prompt = `Character sprite for 3D animated Shorts.
Art Style: ${styleSpec.prompt}.
Subject: Upper-body 3D cartoon portrait (waist up) of ${characterDesc}.
Pose & Expression: ${poseInstructions[poseKey]}.
CRITICAL ISOLATION RULES: Centered waist-up character isolated on a pure flat solid #FFFFFF white background (or transparent background), crisp silhouette, ZERO floor shadow, ZERO scenery, ZERO other people, ZERO text or watermarks.`;

          const hit = await generateAiImage({
            prompt,
            refPaths: [refCropPath],
            outPath: outPosePath,
            aspect: "1:1",
            transparent: true,
          });
          if (hit) {
            providersUsed.add(hit.provider);
            if (!hasAlphaTransparency(outPosePath)) {
              const cutTemp = outPosePath.replace(/\.png$/i, "_cut.png");
              const res = await removeBackgroundToPng(outPosePath, cutTemp);
              if (res.ok && fs.existsSync(cutTemp)) {
                fs.renameSync(cutTemp, outPosePath);
              }
            }
            return;
          }
        }
        await createLocalToonCharacterPose(refCropPath, outPosePath, poseKey);
        providersUsed.add("local-toon-fallback");
      });
    }

    characterAssets.push({
      id: ch.id,
      name: ch.name,
      role: ch.id === "A" ? "Lead" : "Co-Host",
      accentColor: ch.accentColor || "#FACC15",
      poses: {
        talking: `work/${projectId}/char-${ch.id.toLowerCase()}-talking.png`,
        laughing: `work/${projectId}/char-${ch.id.toLowerCase()}-laughing.png`,
        shocked: `work/${projectId}/char-${ch.id.toLowerCase()}-shocked.png`,
      },
      absPoses: poseFiles,
    });
  }

  await runWithConcurrency(assetTasks, 3);

  const fps = 30;
  const totalFrames = Math.max(90, Math.round(durationSec * fps));
  const audioEnvelope = extractAudioEnvelope(videoPath, startSec, durationSec, fps);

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
      cameraShot: b.cameraShot,
      reactionTag: b.reactionTag || "",
    });
  }
  if (beats.length > 0) {
    beats[beats.length - 1].endFrame = totalFrames;
  }

  const mediaFiles = {
    "cartoon-bg.png": bgOutPath,
  };
  for (const ch of characterAssets) {
    mediaFiles[`char-${ch.id.toLowerCase()}-talking.png`] = ch.absPoses.talking;
    mediaFiles[`char-${ch.id.toLowerCase()}-laughing.png`] = ch.absPoses.laughing;
    mediaFiles[`char-${ch.id.toLowerCase()}-shocked.png`] = ch.absPoses.shocked;
  }

  const cartoonScene = {
    style: cfg.style,
    bgPreset: cfg.bg,
    castMode: cfg.cast,
    bgImageSrc: `work/${projectId}/cartoon-bg.png`,
    audioSrc: `work/${projectId}/source.mp4`,
    audioStartFromFrame: Math.max(0, Math.round(startSec * fps)),
    characters: characterAssets.map(({ absPoses, ...rest }) => rest),
    beats,
    audioEnvelope,
    styleBadge: "",
  };

  const thumbAssets = {
    bgPath: bgOutPath,
    subjectAPath:
      characterAssets[0]?.absPoses?.shocked || characterAssets[0]?.absPoses?.talking || null,
    subjectBPath:
      characterAssets[1]?.absPoses?.laughing || characterAssets[1]?.absPoses?.talking || null,
  };

  const providerSummary = Array.from(providersUsed).join(", ") || "local-toon-fallback";
  console.log(
    `[CARTOON] Ready (${styleSpec.badge}) via ${providerSummary} | ${characterAssets.length} character(s) | ${beats.length} beat(s)`
  );

  return {
    cartoonScene,
    mediaFiles,
    thumbAssets,
    providerUsed: providerSummary,
    cartoonConfig: cfg,
  };
}
