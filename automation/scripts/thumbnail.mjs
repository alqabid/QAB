import fs from "node:fs";
import path from "node:path";
import { GoogleGenAI } from "@google/genai";
import { renderStill, selectComposition } from "@remotion/renderer";
import { ffmpegPath, probeMedia, runCommand, tokens } from "./lib/env.mjs";
import { getBundleUrl } from "./render-short.mjs";

const THUMB_STYLES = ["editorial-gold", "editorial-stack", "neon-cyber"];

export function pickThumbStyleVariant(format = "clip", projectId = "") {
  if (format === "news") return "editorial-stack";
  if (format === "comparison") return "neon-cyber";
  let hash = 0;
  for (let i = 0; i < projectId.length; i++) {
    hash = (hash * 31 + projectId.charCodeAt(i)) >>> 0;
  }
  return THUMB_STYLES[hash % THUMB_STYLES.length];
}

async function pickCandidateTimestamps(videoPath, zoomPulses) {
  const media = await probeMedia(videoPath);
  const duration = Math.max(2, media.durationSec || 6);
  const firstPulseSec =
    zoomPulses?.length > 0 ? zoomPulses[0].startFrame / 30 : duration * 0.35;

  const raw = [
    Math.min(Math.max(0.5, firstPulseSec), duration - 0.35),
    duration * 0.25,
    duration * 0.55,
    duration * 0.78,
  ];
  const unique = [];
  for (const s of raw) {
    const clamped = Math.min(Math.max(0.4, s), duration - 0.3);
    if (!unique.some((u) => Math.abs(u - clamped) < 0.45)) {
      unique.push(clamped);
    }
  }
  return { timestamps: unique, width: media.width || 1920, height: media.height || 1080 };
}

async function detectBestSubjectBox(candidateImages) {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || candidateImages.length === 0) return null;

  try {
    const ai = new GoogleGenAI({ apiKey });
    const parts = [
      {
        text: `You are choosing the cleanest thumbnail keyframe from a livestream clip for a YouTube Short poster.
Analyze these ${candidateImages.length} frames (indexed 0 to ${candidateImages.length - 1}) and pick the ONE frame with the clearest, most expressive human face / reaction.
Return strict JSON ONLY (no markdown fences):
{"frameIndex": 0, "box": [ymin, xmin, ymax, xmax]}
Rules for "box" (normalized integers 0..1000 relative to the chosen frame):
- Frame tightly around the main streamer's face and upper torso/shoulders.
- STRICTLY EXCLUDE any web browser tabs, URL address bar, bookmarks bar, Windows/Mac taskbar, or vertical Twitch/Kick chat sidebar.
- Leave clean headroom slightly above hair/hat.`,
      },
      ...candidateImages.map((imgPath) => ({
        inlineData: {
          mimeType: "image/jpeg",
          data: fs.readFileSync(imgPath).toString("base64"),
        },
      })),
    ];

    const visionModel = process.env.GEMINI_VISION_MODEL?.trim() || "gemini-2.5-flash";
    const res = await ai.models.generateContent({
      model: visionModel,
      contents: parts,
    });
    const text = (res.text || "").trim().replace(/^```json\s*|\s*```$/g, "");
    const parsed = JSON.parse(text);
    const frameIndex = Math.max(
      0,
      Math.min(candidateImages.length - 1, Number(parsed.frameIndex) || 0)
    );
    const box = Array.isArray(parsed.box) && parsed.box.length === 4 ? parsed.box : null;
    if (!box) return { frameIndex, box: null };

    const [ymin, xmin, ymax, xmax] = box.map((n) => Math.max(0, Math.min(1000, Number(n) || 0)));
    if (ymax - ymin < 120 || xmax - xmin < 100) {
      return { frameIndex, box: null };
    }
    return { frameIndex, box: [ymin, xmin, ymax, xmax] };
  } catch (err) {
    console.warn("[THUMB] Vision subject framing skipped:", err?.message || err);
    return null;
  }
}

function buildSafeSubjectCropFilter(srcW, srcH, targetW, targetH, box = null) {
  const isLandscape = srcW > srcH * 1.15;
  // Safe bounds automatically trim Chrome tabs (top ~10%), taskbar (bottom ~8%), and chat rail (right ~18%) on 16:9 captures
  const safeMinX = isLandscape ? srcW * 0.04 : 0;
  const safeMaxX = isLandscape ? srcW * 0.82 : srcW;
  const safeMinY = isLandscape ? srcH * 0.1 : srcH * 0.03;
  const safeMaxY = isLandscape ? srcH * 0.92 : srcH * 0.96;

  let cx = (safeMinX + safeMaxX) / 2;
  let cy = safeMinY + (safeMaxY - safeMinY) * 0.42;
  let desiredH = safeMaxY - safeMinY;

  if (box) {
    const [ymin, xmin, ymax, xmax] = box;
    const bx1 = (xmin / 1000) * srcW;
    const bx2 = (xmax / 1000) * srcW;
    const by1 = (ymin / 1000) * srcH;
    const by2 = (ymax / 1000) * srcH;
    cx = (bx1 + bx2) / 2;
    cy = by1 + (by2 - by1) * 0.48;
    // Pad modestly around the detected subject so face fills frame cleanly without re-exposing UI
    desiredH = Math.min(safeMaxY - safeMinY, Math.max(srcH * 0.48, (by2 - by1) * 1.45));
  }

  const targetAspect = targetW / targetH;
  let cropH = Math.min(safeMaxY - safeMinY, desiredH);
  let cropW = cropH * targetAspect;
  if (cropW > safeMaxX - safeMinX) {
    cropW = safeMaxX - safeMinX;
    cropH = cropW / targetAspect;
  }

  const x = Math.round(Math.max(safeMinX, Math.min(safeMaxX - cropW, cx - cropW / 2)));
  const y = Math.round(Math.max(safeMinY, Math.min(safeMaxY - cropH, cy - cropH / 2)));
  const w = Math.max(64, Math.round(cropW));
  const h = Math.max(64, Math.round(cropH));

  return `crop=${w}:${h}:${x}:${y},scale=${targetW}:${targetH}:flags=lanczos`;
}

export async function extractPeakFrame(videoPath, zoomPulses, outJpgPath, exportsDir = null) {
  const { timestamps, width, height } = await pickCandidateTimestamps(videoPath, zoomPulses);
  const scratchDir = exportsDir || path.dirname(outJpgPath);
  const probes = [];

  for (let i = 0; i < timestamps.length; i++) {
    const p = path.join(scratchDir, `_cand_${Date.now()}_${i}.jpg`);
    await runCommand(ffmpegPath, [
      "-y",
      "-ss",
      timestamps[i].toFixed(2),
      "-i",
      videoPath,
      "-frames:v",
      "1",
      "-vf",
      "scale=640:-2",
      "-q:v",
      "4",
      p,
    ]);
    probes.push(p);
  }

  const pick = await detectBestSubjectBox(probes);
  for (const p of probes) {
    if (fs.existsSync(p)) fs.unlinkSync(p);
  }

  const chosenSec = timestamps[pick?.frameIndex ?? 0];
  const cropScaleFilter = buildSafeSubjectCropFilter(width, height, 1080, 1920, pick?.box || null);

  await runCommand(ffmpegPath, [
    "-y",
    "-ss",
    chosenSec.toFixed(2),
    "-i",
    videoPath,
    "-frames:v",
    "1",
    "-vf",
    cropScaleFilter,
    "-q:v",
    "2",
    outJpgPath,
  ]);
  return outJpgPath;
}

export async function extractDualSplitFrame(
  videoPathA,
  pulsesA,
  videoPathB,
  pulsesB,
  outJpgPath
) {
  const dir = path.dirname(outJpgPath);
  const tmpA = path.join(dir, `_duoA_${Date.now()}.jpg`);
  const tmpB = path.join(dir, `_duoB_${Date.now()}.jpg`);

  await extractPeakFrame(videoPathA, pulsesA, tmpA, dir);
  await extractPeakFrame(videoPathB, pulsesB, tmpB, dir);

  // Side-by-side duo poster crop (mirrors Sample 2 & Sample 3 dual framing without browser seams)
  await runCommand(ffmpegPath, [
    "-y",
    "-i",
    tmpA,
    "-i",
    tmpB,
    "-filter_complex",
    "[0:v]crop=540:1920:270:0[left];[1:v]crop=540:1920:270:0[right];[left][right]hstack=inputs=2[out]",
    "-map",
    "[out]",
    "-frames:v",
    "1",
    "-q:v",
    "2",
    outJpgPath,
  ]);

  for (const tmp of [tmpA, tmpB]) {
    if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
  }
  return outJpgPath;
}

async function applyStudioFilmGrade(inPath, outPath, styleVariant) {
  const gradeFilter =
    styleVariant === "neon-cyber"
      ? "eq=contrast=1.14:saturation=1.26:brightness=-0.01,colorbalance=rs=-0.05:gs=0.02:bs=0.08:rh=0.06:gh=-0.02:bh=0.05,unsharp=5:5:0.9:5:5:0.0,vignette=PI/4.8"
      : "eq=contrast=1.10:saturation=1.20:brightness=-0.01,colorbalance=rs=-0.04:gs=-0.01:bs=0.05:rh=0.08:gh=0.03:bh=-0.04,unsharp=5:5:0.85:5:5:0.0,vignette=PI/5.2";

  await runCommand(ffmpegPath, [
    "-y",
    "-i",
    inPath,
    "-frames:v",
    "1",
    "-vf",
    gradeFilter,
    "-q:v",
    "2",
    outPath,
  ]);
  return outPath;
}

function buildPosterPrompt(candidate, direction, styleVariant) {
  const subject =
    direction.thumbScenePrompt || `${candidate.streamerName} reacting dynamically`;

  const styleDirections =
    styleVariant === "neon-cyber"
      ? `- Stylized hyper-cinematic night-city or arena lighting with vivid cyan rim light on the left and subtle magenta-amber neon glow on the right.
- Smooth 3D-photoreal editorial poster polish, crisp skin/fabric detail, shallow depth of field.`
      : `- Warm golden-amber film key light and soft cool ambient shadows, rich cinematic shallow depth of field, subtle atmospheric dust light rays.
- Clean 3D-photoreal poster illustration finish matching modern entertainment magazine covers.`;

  return `Transform this clean portrait crop into a hyper-cinematic, high-detail 9:16 entertainment poster photograph (NO text, NO letters, NO logos, NO UI windows anywhere).
Subject & moment: ${subject}.
Style rules:
- Preserve the exact person(s), facial features, expression, and clothing from the attached clean portrait.
${styleDirections}
- Leave clean darker breathing room in the bottom third for poster typography to be overlaid afterward.
- Strictly NO text, numbers, watermarks, or browser UI inside the image.`;
}

async function tryOpenAiImageStylize(framePath, prompt, outImgPath) {
  const openAiKey = process.env.OPENAI_API_KEY?.trim();
  if (!openAiKey) return null;

  try {
    const form = new FormData();
    form.append("model", "gpt-image-1");
    form.append("prompt", prompt);
    form.append("size", "1024x1536");
    form.append(
      "image",
      new Blob([fs.readFileSync(framePath)], { type: "image/jpeg" }),
      "frame.jpg"
    );

    const res = await fetch("https://api.openai.com/v1/images/edits", {
      method: "POST",
      headers: { Authorization: `Bearer ${openAiKey}` },
      body: form,
    });
    if (!res.ok) {
      const errBody = await res.text();
      console.warn(`[THUMB] OpenAI image edit skipped (${res.status}): ${errBody.slice(0, 140)}`);
      return null;
    }
    const data = await res.json();
    const b64 = data?.data?.[0]?.b64_json;
    if (!b64) return null;
    fs.writeFileSync(outImgPath, Buffer.from(b64, "base64"));
    console.log("[THUMB] Generated stylized poster artwork via OpenAI gpt-image-1.");
    return outImgPath;
  } catch (err) {
    console.warn("[THUMB] OpenAI image stylization skipped:", err?.message || err);
    return null;
  }
}

export async function stylizeFrameWithGemini(
  cleanFramePath,
  candidate,
  direction,
  outImgPath,
  styleVariant = "editorial-gold"
) {
  const prompt = buildPosterPrompt(candidate, direction, styleVariant);

  const openAiHit = await tryOpenAiImageStylize(cleanFramePath, prompt, outImgPath);
  if (openAiHit) return openAiHit;

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return cleanFramePath;
  }

  const imgBase64 = fs.readFileSync(cleanFramePath).toString("base64");
  const candidateModels = Array.from(
    new Set(
      [
        process.env.GEMINI_IMAGE_MODEL?.trim(),
        "gemini-2.5-flash-image",
        "gemini-2.0-flash-exp-image-generation",
      ].filter(Boolean)
    )
  );

  const ai = new GoogleGenAI({ apiKey });
  for (const modelName of candidateModels) {
    try {
      const response = await ai.models.generateContent({
        model: modelName,
        contents: [
          { text: prompt },
          { inlineData: { mimeType: "image/jpeg", data: imgBase64 } },
        ],
        config: {
          responseModalities: ["IMAGE"],
          imageConfig: { aspectRatio: "9:16" },
        },
      });

      const parts = response.candidates?.[0]?.content?.parts || [];
      for (const part of parts) {
        if (part.inlineData?.data) {
          fs.writeFileSync(outImgPath, Buffer.from(part.inlineData.data, "base64"));
          console.log(`[THUMB] Generated stylized poster artwork via ${modelName}.`);
          return outImgPath;
        }
      }
    } catch (err) {
      const msg = String(err?.message || err);
      if (msg.includes("429") || msg.includes("RESOURCE_EXHAUSTED") || msg.includes("quota")) {
        console.warn(`[THUMB] ${modelName} skipped (free-tier image quota exceeded).`);
      } else {
        console.warn(`[THUMB] ${modelName} skipped:`, msg.slice(0, 140));
      }
    }
  }

  return cleanFramePath;
}

export async function renderShortThumbnail({
  projectId,
  projectDir,
  format = "clip",
  videoPath,
  zoomPulses,
  secondaryVideoPath = null,
  secondaryZoomPulses = [],
  candidate,
  direction,
  styleVariant: explicitVariant = null,
}) {
  const exportsDir = path.join(projectDir, "04_exports");
  fs.mkdirSync(exportsDir, { recursive: true });

  const styleVariant = explicitVariant || pickThumbStyleVariant(format, projectId);
  const peakPath = path.join(exportsDir, `${projectId}_PEAK.jpg`);
  const gradedPath = path.join(exportsDir, `${projectId}_GRADED.jpg`);
  const stylizedPath = path.join(exportsDir, `${projectId}_BG.png`);
  const finalThumbPath = path.join(exportsDir, `${projectId}_THUMB.jpg`);

  if (secondaryVideoPath && fs.existsSync(secondaryVideoPath)) {
    await extractDualSplitFrame(
      videoPath,
      zoomPulses,
      secondaryVideoPath,
      secondaryZoomPulses,
      peakPath
    );
  } else {
    await extractPeakFrame(videoPath, zoomPulses, peakPath, exportsDir);
  }

  await applyStudioFilmGrade(peakPath, gradedPath, styleVariant);

  const chosenBgPath = await stylizeFrameWithGemini(
    gradedPath,
    candidate,
    direction,
    stylizedPath,
    styleVariant
  );

  const ext = path.extname(chosenBgPath).toLowerCase();
  const mime = ext === ".png" ? "image/png" : "image/jpeg";
  const bgDataUri = `data:${mime};base64,${fs.readFileSync(chosenBgPath).toString("base64")}`;

  const inputProps = {
    bgImageSrc: bgDataUri,
    brandName: tokens.brand.displayName,
    brandHandle: tokens.channel.handle,
    avatarSrc: "logo.png",
    styleVariant,
    kicker: direction.thumbKicker || candidate.streamerName.toUpperCase(),
    headlineWords: direction.thumbHeadlineWords || [
      { text: "WATCH", style: "boldWhite" },
      { text: "THIS", style: "lightYellow" },
      { text: "MOMENT", style: "boldWhite" },
    ],
    pillText: direction.thumbPill || "WATCH FULL CLIP",
  };

  const serveUrl = await getBundleUrl();
  const composition = await selectComposition({
    serveUrl,
    id: "QabThumb",
    inputProps,
  });

  console.log(`[THUMB] Rendering 1080x1920 Shorts thumbnail (style=${styleVariant})...`);
  await renderStill({
    composition,
    serveUrl,
    output: finalThumbPath,
    imageFormat: "jpeg",
    jpegQuality: 88,
    inputProps,
  });

  // Enforce YouTube's < 2 MB thumbnail limit
  const stat = fs.statSync(finalThumbPath);
  if (stat.size > 1_900_000) {
    const compressedPath = path.join(exportsDir, `${projectId}_THUMB_COMP.jpg`);
    await runCommand(ffmpegPath, [
      "-y",
      "-i",
      finalThumbPath,
      "-q:v",
      "6",
      compressedPath,
    ]);
    fs.renameSync(compressedPath, finalThumbPath);
  }

  for (const tmp of [peakPath, gradedPath, stylizedPath]) {
    if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
  }

  return finalThumbPath;
}
