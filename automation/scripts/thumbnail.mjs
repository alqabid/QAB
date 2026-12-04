import fs from "node:fs";
import path from "node:path";
import { GoogleGenAI } from "@google/genai";
import { renderStill, selectComposition } from "@remotion/renderer";
import { ffmpegPath, probeMedia, runCommand, tokens } from "./lib/env.mjs";
import { getBundleUrl } from "./render-short.mjs";

async function pickTargetTimestamp(videoPath, zoomPulses) {
  const media = await probeMedia(videoPath);
  const duration = Math.max(2, media.durationSec || 6);
  const firstPulseSec =
    zoomPulses?.length > 0 ? zoomPulses[0].startFrame / 30 : duration * 0.35;
  return Math.min(Math.max(0.6, firstPulseSec), duration - 0.4);
}

export async function extractPeakFrame(videoPath, zoomPulses, outJpgPath) {
  const targetSec = await pickTargetTimestamp(videoPath, zoomPulses);

  await runCommand(ffmpegPath, [
    "-y",
    "-ss",
    targetSec.toFixed(2),
    "-i",
    videoPath,
    "-frames:v",
    "1",
    "-vf",
    "scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,eq=contrast=1.08:saturation=1.16:brightness=-0.02,unsharp=5:5:0.8:5:5:0.0",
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
  const secA = await pickTargetTimestamp(videoPathA, pulsesA);
  const secB = await pickTargetTimestamp(videoPathB, pulsesB);

  await runCommand(ffmpegPath, [
    "-y",
    "-ss",
    secA.toFixed(2),
    "-i",
    videoPathA,
    "-ss",
    secB.toFixed(2),
    "-i",
    videoPathB,
    "-filter_complex",
    "[0:v]scale=1080:960:force_original_aspect_ratio=increase,crop=1080:960[top];" +
      "[1:v]scale=1080:960:force_original_aspect_ratio=increase,crop=1080:960[bot];" +
      "[top][bot]vstack=inputs=2,eq=contrast=1.08:saturation=1.18:brightness=-0.02,unsharp=5:5:0.8:5:5:0.0[out]",
    "-map",
    "[out]",
    "-frames:v",
    "1",
    "-q:v",
    "2",
    outJpgPath,
  ]);
  return outJpgPath;
}

export async function stylizeFrameWithGemini(
  peakFramePath,
  candidate,
  direction,
  outImgPath
) {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return peakFramePath;
  }

  try {
    const ai = new GoogleGenAI({ apiKey });
    const imgBase64 = fs.readFileSync(peakFramePath).toString("base64");
    const prompt = `Transform this livestream frame into a hyper-cinematic, high-detail 3D-photoreal 9:16 portrait poster artwork (no text, no logos, no watermarks anywhere in the image).
Subject & story: ${direction.thumbScenePrompt || `${candidate.streamerName} reacting dynamically on stream`}.
Style rules:
- Preserve the person's likeness, hair, expression, and action from the attached frame.
- Rich dramatic warm-amber and cool-slate rim lighting, shallow depth of field, crisp skin/fabric textures, subtle floating atmospheric dust motes.
- Leave clean darker breathing room in the lower third of the vertical frame so poster typography can be overlaid cleanly later.
- Strictly NO text, letters, numbers, or badges generated inside the image.`;

    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash-image",
      contents: [
        { text: prompt },
        { inlineData: { mimeType: "image/jpeg", data: imgBase64 } },
      ],
      config: {
        responseModalities: ["IMAGE"],
        imageConfig: {
          aspectRatio: "9:16",
        },
      },
    });

    const parts = response.candidates?.[0]?.content?.parts || [];
    for (const part of parts) {
      if (part.inlineData?.data) {
        const buf = Buffer.from(part.inlineData.data, "base64");
        fs.writeFileSync(outImgPath, buf);
        console.log("[THUMB] Generated Gemini stylized poster background.");
        return outImgPath;
      }
    }
    return peakFramePath;
  } catch (err) {
    const msg = String(err?.message || err);
    if (msg.includes("429") || msg.includes("RESOURCE_EXHAUSTED") || msg.includes("quota")) {
      console.warn(
        "[THUMB] Gemini image stylization skipped (free-tier quota/billing required); using cinematic graded peak frame."
      );
    } else {
      console.warn("[THUMB] Gemini image stylization skipped, using cinematic graded frame:", msg);
    }
    return peakFramePath;
  }
}

export async function renderShortThumbnail({
  projectId,
  projectDir,
  videoPath,
  zoomPulses,
  secondaryVideoPath = null,
  secondaryZoomPulses = [],
  candidate,
  direction,
}) {
  const exportsDir = path.join(projectDir, "04_exports");
  fs.mkdirSync(exportsDir, { recursive: true });

  const peakPath = path.join(exportsDir, `${projectId}_PEAK.jpg`);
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
    await extractPeakFrame(videoPath, zoomPulses, peakPath);
  }

  const chosenBgPath = await stylizeFrameWithGemini(
    peakPath,
    candidate,
    direction,
    stylizedPath
  );

  const ext = path.extname(chosenBgPath).toLowerCase();
  const mime = ext === ".png" ? "image/png" : "image/jpeg";
  const bgDataUri = `data:${mime};base64,${fs.readFileSync(chosenBgPath).toString("base64")}`;

  const inputProps = {
    bgImageSrc: bgDataUri,
    brandName: tokens.brand.displayName,
    kicker: direction.thumbKicker || `${candidate.streamerName.toUpperCase()} LIVE`,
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

  console.log("[THUMB] Rendering 1080x1920 cinematic Shorts thumbnail...");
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

  for (const tmp of [peakPath, stylizedPath]) {
    if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
  }

  return finalThumbPath;
}
