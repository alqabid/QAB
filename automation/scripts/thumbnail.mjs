import fs from "node:fs";
import path from "node:path";
import { GoogleGenAI } from "@google/genai";
import { renderStill, selectComposition } from "@remotion/renderer";
import {
  PATHS,
  ffmpegPath,
  loadPermissions,
  probeMedia,
  runCommand,
  toKebab,
  tokens,
} from "./lib/env.mjs";
import { isSameStreamer } from "./authenticity.mjs";
import { getTwitchAppToken } from "./scout.mjs";
import { getBundleUrl } from "./render-short.mjs";
import {
  buildMultiRefPosterPrompt,
  normalizeThumbDesign,
  resolvePosterTheme,
} from "./thumb-styles.mjs";

async function pickCandidateTimestamps(videoPath, zoomPulses) {
  const media = await probeMedia(videoPath);
  const duration = Math.max(2, media.durationSec || 6);
  const firstPulseSec =
    zoomPulses?.length > 0 ? zoomPulses[0].startFrame / 30 : duration * 0.35;

  const raw = [
    Math.min(Math.max(0.4, firstPulseSec), duration - 0.3),
    duration * 0.08,
    duration * 0.18,
    duration * 0.3,
    duration * 0.44,
    duration * 0.58,
    duration * 0.72,
    duration * 0.84,
  ];
  const unique = [];
  for (const s of raw) {
    const clamped = Math.min(Math.max(0.35, s), duration - 0.25);
    if (!unique.some((u) => Math.abs(u - clamped) < 0.35)) {
      unique.push(clamped);
    }
    if (unique.length >= 8) break;
  }
  return { timestamps: unique, width: media.width || 1920, height: media.height || 1080 };
}

async function detectBestSubjectBox(candidateImages) {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || candidateImages.length === 0) return null;

  const parts = [
    {
      text: `You are choosing the cleanest thumbnail keyframe from a livestream clip for a YouTube Short movie poster.
Analyze these ${candidateImages.length} frames (indexed 0 to ${candidateImages.length - 1}) and pick the ONE frame with the clearest, sharpest front/three-quarter human face / expressive reaction.
Return strict JSON ONLY (no markdown fences):
{"frameIndex": 0, "hasClearFace": true, "faceConfidence": 8, "box": [ymin, xmin, ymax, xmax]}
Rules:
- "faceConfidence": integer 0..10 (10 = crystal clear sharp well-lit human face; <= 4 = dark blurry silhouette, car door/window, back of head, blank room, keyboard/desk only, gameplay-only without visible face).
- Set "hasClearFace": false if NO human face is clearly recognizable in any frame (faceConfidence <= 5).
- "box" (normalized integers 0..1000 relative to the chosen frame) must frame tightly around the main person's face and upper shoulders.
- STRICTLY EXCLUDE any web browser tabs, URL address bar, bookmarks bar, Windows/Mac taskbar, or vertical Twitch/Kick chat sidebar.
- Leave slight headroom above hair/hat.`,
    },
    ...candidateImages.map((imgPath) => ({
      inlineData: {
        mimeType: "image/jpeg",
        data: fs.readFileSync(imgPath).toString("base64"),
      },
    })),
  ];

  const models = Array.from(
    new Set(
      [
        process.env.GEMINI_VISION_MODEL?.trim(),
        "gemini-2.5-flash",
        "gemini-2.0-flash",
        "gemini-2.5-flash-lite",
      ].filter(Boolean)
    )
  );

  const ai = new GoogleGenAI({ apiKey });
  for (const visionModel of models) {
    try {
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
      const faceConfidence = Number.isFinite(Number(parsed.faceConfidence))
        ? Math.max(0, Math.min(10, Number(parsed.faceConfidence)))
        : parsed.hasClearFace === false
          ? 2
          : 7;
      const hasClearFace = parsed.hasClearFace !== false && faceConfidence >= 6;
      const box = Array.isArray(parsed.box) && parsed.box.length === 4 ? parsed.box : null;
      if (!box) return { frameIndex, hasClearFace, faceConfidence, box: null };

      const [ymin, xmin, ymax, xmax] = box.map((n) =>
        Math.max(0, Math.min(1000, Number(n) || 0))
      );
      if (ymax - ymin < 100 || xmax - xmin < 80) {
        return { frameIndex, hasClearFace: false, faceConfidence: 3, box: null };
      }
      return { frameIndex, hasClearFace, faceConfidence, box: [ymin, xmin, ymax, xmax] };
    } catch (err) {
      console.warn(`[THUMB] Vision ${visionModel} skipped:`, String(err?.message || err).slice(0, 120));
    }
  }
  return null;
}

function buildSafeSubjectCropFilter(srcW, srcH, targetW, targetH, box = null, zoomPad = 1.48) {
  const isLandscape = srcW > srcH * 1.15;
  const safeMinX = isLandscape ? srcW * 0.04 : 0;
  const safeMaxX = isLandscape ? srcW * 0.82 : srcW;
  const safeMinY = isLandscape ? srcH * 0.1 : srcH * 0.03;
  const safeMaxY = isLandscape ? srcH * 0.92 : srcH * 0.96;

  let cx = (safeMinX + safeMaxX) / 2;
  let cy = safeMinY + (safeMaxY - safeMinY) * 0.4;
  let desiredH = safeMaxY - safeMinY;

  if (box) {
    const [ymin, xmin, ymax, xmax] = box;
    const bx1 = (xmin / 1000) * srcW;
    const bx2 = (xmax / 1000) * srcW;
    const by1 = (ymin / 1000) * srcH;
    const by2 = (ymax / 1000) * srcH;
    cx = (bx1 + bx2) / 2;
    cy = by1 + (by2 - by1) * 0.48;
    desiredH = Math.min(safeMaxY - safeMinY, Math.max(srcH * 0.34, (by2 - by1) * zoomPad));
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

async function downloadImageToFile(url, outPath) {
  if (!url) return null;
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 1500) return null;
    fs.writeFileSync(outPath, buf);
    return outPath;
  } catch {
    return null;
  }
}

async function resolveStreamerPortrait(candidate, outPath) {
  const rawName = String(candidate?.streamerName || "").split(/\s+vs\s+/i)[0].trim();
  const slug = toKebab(rawName);
  if (slug) {
    const facesDir = path.join(PATHS.automation, "public", "streamer-faces");
    for (const ext of [".jpg", ".jpeg", ".png"]) {
      const localPath = path.join(facesDir, `${slug}${ext}`);
      if (fs.existsSync(localPath)) {
        fs.copyFileSync(localPath, outPath);
        return outPath;
      }
    }
  }

  if (candidate?.streamerAvatarUrl) {
    const directHit = await downloadImageToFile(candidate.streamerAvatarUrl, outPath);
    if (directHit) return directHit;
  }

  // Live Twitch Helix avatar lookup when proposal came from an older run without streamerAvatarUrl
  const clientId = process.env.TWITCH_CLIENT_ID?.trim();
  const clientSecret = process.env.TWITCH_CLIENT_SECRET?.trim();
  if (clientId && clientSecret) {
    try {
      const perms = loadPermissions();
      const row = perms.find((r) => isSameStreamer(r.Streamer_Name, rawName));
      const handleRaw =
        row?.Channel_Handle_Or_URL || candidate?.streamerHandle || rawName || "";
      const login = String(handleRaw)
        .replace(/^@/, "")
        .replace(/^https?:\/\/(www\.)?(twitch\.tv|youtube\.com|kick\.com)\//i, "")
        .split("/")[0]
        .trim()
        .toLowerCase();
      if (login) {
        const token = await getTwitchAppToken(clientId, clientSecret);
        const res = await fetch(
          `https://api.twitch.tv/helix/users?login=${encodeURIComponent(login)}`,
          {
            headers: {
              "Client-Id": clientId,
              Authorization: `Bearer ${token}`,
            },
          }
        );
        if (res.ok) {
          const data = await res.json();
          const avatarUrl = data?.data?.[0]?.profile_image_url;
          if (avatarUrl) {
            const hit = await downloadImageToFile(avatarUrl, outPath);
            if (hit) return hit;
          }
        }
      }
    } catch {
      // Fall through cleanly
    }
  }

  if (candidate?.thumbnailUrl) {
    return downloadImageToFile(candidate.thumbnailUrl, outPath);
  }
  return null;
}

async function compositeAvatarOverBackdrop(sceneBgPath, avatarPath, targetW, targetH, outPath, blurBg = true) {
  const avatarSize = Math.round(Math.min(targetW * 0.68, 560));
  const topY = Math.round(targetH * 0.16);
  const bgChain = blurBg
    ? `[0:v]scale=${targetW}:${targetH}:force_original_aspect_ratio=increase,crop=${targetW}:${targetH},boxblur=16:2,eq=brightness=-0.08:saturation=1.25[bg];`
    : `[0:v]scale=${targetW}:${targetH}:force_original_aspect_ratio=increase,crop=${targetW}:${targetH},eq=contrast=1.12:saturation=1.28:brightness=-0.08,vignette=PI/4[bg];`;

  await runCommand(ffmpegPath, [
    "-y",
    "-i",
    sceneBgPath,
    "-i",
    avatarPath,
    "-filter_complex",
    `${bgChain}` +
      `[1:v]scale=${avatarSize}:${avatarSize}:force_original_aspect_ratio=increase,crop=${avatarSize}:${avatarSize},format=rgba,` +
      `geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='if(lte(hypot(X-W/2,Y-H/2),min(W,H)/2-4),255,0)'[av];` +
      `[bg][av]overlay=(W-w)/2:${topY}:format=auto[out]`,
    "-map",
    "[out]",
    "-frames:v",
    "1",
    "-q:v",
    "2",
    outPath,
  ]);
  return outPath;
}

async function analyzeAndCropStreamer(
  videoPath,
  zoomPulses,
  targetW,
  targetH,
  fullOutPath,
  faceOutPath,
  candidate,
  scratchDir
) {
  const { timestamps, width, height } = await pickCandidateTimestamps(videoPath, zoomPulses);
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
  const rawPanel = path.join(scratchDir, `_panel_${Date.now()}.jpg`);
  const panelFilter = buildSafeSubjectCropFilter(
    width,
    height,
    targetW,
    targetH,
    pick?.box || null,
    targetW < targetH * 0.4 ? 1.75 : 1.5
  );
  await runCommand(ffmpegPath, [
    "-y",
    "-ss",
    chosenSec.toFixed(2),
    "-i",
    videoPath,
    "-frames:v",
    "1",
    "-vf",
    panelFilter,
    "-q:v",
    "2",
    rawPanel,
  ]);

  const needsPortraitFallback =
    !pick || pick.hasClearFace === false || (pick.faceConfidence ?? 10) < 6;
  const portraitPath = needsPortraitFallback
    ? await resolveStreamerPortrait(candidate, path.join(scratchDir, `_av_${Date.now()}.jpg`))
    : null;

  // Guard against car doors, empty rooms, dark blurs, or missing streamer faces (like O5EgHCVFEac / 8i5bTvTbU0g)
  if (needsPortraitFallback && portraitPath) {
    console.log(
      `[THUMB] Clear face not confident in clip for ${candidate?.streamerName || "streamer"} (confidence=${pick?.faceConfidence ?? "n/a"}); compositing verified portrait onto graded scene.`
    );
    await compositeAvatarOverBackdrop(rawPanel, portraitPath, targetW, targetH, fullOutPath, true);
    if (faceOutPath) {
      await runCommand(ffmpegPath, [
        "-y",
        "-i",
        portraitPath,
        "-frames:v",
        "1",
        "-vf",
        "scale=768:768:force_original_aspect_ratio=increase,crop=768:768",
        "-q:v",
        "2",
        faceOutPath,
      ]);
    }
  } else {
    fs.copyFileSync(rawPanel, fullOutPath);
    if (faceOutPath) {
      const faceFilter = buildSafeSubjectCropFilter(width, height, 768, 768, pick?.box || null, 1.08);
      await runCommand(ffmpegPath, [
        "-y",
        "-ss",
        chosenSec.toFixed(2),
        "-i",
        videoPath,
        "-frames:v",
        "1",
        "-vf",
        faceFilter,
        "-q:v",
        "2",
        faceOutPath,
      ]);
    }
  }

  for (const f of [rawPanel, portraitPath]) {
    if (f && fs.existsSync(f)) fs.unlinkSync(f);
  }
}

function hexColorBias(hex) {
  const m = /^#([0-9a-fA-F]{2})([0-9a-fA-F]{2})([0-9a-fA-F]{2})$/.exec(String(hex || ""));
  if (!m) return { r: 0, g: 0, b: 0 };
  const r = parseInt(m[1], 16) / 255 - 0.5;
  const g = parseInt(m[2], 16) / 255 - 0.5;
  const b = parseInt(m[3], 16) / 255 - 0.5;
  return {
    r: Number((r * 0.14).toFixed(3)),
    g: Number((g * 0.12).toFixed(3)),
    b: Number((b * 0.14).toFixed(3)),
  };
}

async function applyDynamicPosterGrade(inPath, outPath, design) {
  const hi = hexColorBias(design.primaryColor);
  const sh = hexColorBias(design.secondaryColor);
  const gradeFilter = [
    "eq=contrast=1.12:saturation=1.22:brightness=-0.01",
    `colorbalance=rs=${sh.r}:gs=${sh.g}:bs=${sh.b}:rh=${hi.r}:gh=${hi.g}:bh=${hi.b}`,
    "unsharp=5:5:0.85:5:5:0.0",
    "vignette=PI/5",
  ].join(",");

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

async function tryOpenAiMultiRefPoster(facePaths, styleRefPath, prompt, outImgPath) {
  const openAiKey = process.env.OPENAI_API_KEY?.trim();
  if (!openAiKey) return null;

  try {
    const form = new FormData();
    form.append("model", "gpt-image-1");
    form.append("prompt", prompt);
    form.append("size", "1024x1536");

    const allInputs = [...facePaths, ...(styleRefPath ? [styleRefPath] : [])];
    for (let i = 0; i < allInputs.length; i++) {
      const fp = allInputs[i];
      if (fp && fs.existsSync(fp)) {
        form.append(
          "image[]",
          new Blob([fs.readFileSync(fp)], { type: "image/jpeg" }),
          `ref_${i}.jpg`
        );
      }
    }

    const res = await fetch("https://api.openai.com/v1/images/edits", {
      method: "POST",
      headers: { Authorization: `Bearer ${openAiKey}` },
      body: form,
    });
    if (!res.ok) {
      const errBody = await res.text();
      console.warn(`[THUMB] OpenAI multi-ref poster skipped (${res.status}): ${errBody.slice(0, 140)}`);
      return null;
    }
    const data = await res.json();
    const b64 = data?.data?.[0]?.b64_json;
    if (!b64) return null;
    fs.writeFileSync(outImgPath, Buffer.from(b64, "base64"));
    console.log("[THUMB] Generated full-body + themed poster artwork via OpenAI gpt-image-1.");
    return outImgPath;
  } catch (err) {
    console.warn("[THUMB] OpenAI image generation skipped:", err?.message || err);
    return null;
  }
}

async function tryGeminiMultiRefPoster(facePaths, styleRefPath, prompt, outImgPath) {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;

  const parts = [{ text: prompt }];
  for (let i = 0; i < facePaths.length; i++) {
    const fp = facePaths[i];
    if (fp && fs.existsSync(fp)) {
      parts.push({ text: `Reference Face Image ${i + 1}:` });
      parts.push({
        inlineData: {
          mimeType: "image/jpeg",
          data: fs.readFileSync(fp).toString("base64"),
        },
      });
    }
  }
  if (styleRefPath && fs.existsSync(styleRefPath)) {
    parts.push({
      text: "Style & Composition Reference Poster (match visual craft/energy ONLY, copy NO text or people):",
    });
    parts.push({
      inlineData: {
        mimeType: "image/jpeg",
        data: fs.readFileSync(styleRefPath).toString("base64"),
      },
    });
  }

  const candidateModels = Array.from(
    new Set(
      [
        process.env.GEMINI_IMAGE_MODEL?.trim(),
        "gemini-2.5-flash-image",
        "gemini-3-pro-image-preview",
        "gemini-2.0-flash-exp-image-generation",
      ].filter(Boolean)
    )
  );

  const ai = new GoogleGenAI({ apiKey });
  for (const modelName of candidateModels) {
    try {
      const response = await ai.models.generateContent({
        model: modelName,
        contents: parts,
        config: {
          responseModalities: ["IMAGE"],
          imageConfig: { aspectRatio: "9:16" },
        },
      });
      const outParts = response.candidates?.[0]?.content?.parts || [];
      for (const p of outParts) {
        if (p.inlineData?.data) {
          fs.writeFileSync(outImgPath, Buffer.from(p.inlineData.data, "base64"));
          console.log(`[THUMB] Generated full-body + world poster artwork via ${modelName}.`);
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
  return null;
}

async function tryFalMultiRefPoster(facePaths, styleRefPath, prompt, outImgPath) {
  const falKey = process.env.FAL_KEY?.trim();
  if (!falKey) return null;

  try {
    const imageUrls = [...facePaths, ...(styleRefPath ? [styleRefPath] : [])]
      .filter((fp) => fp && fs.existsSync(fp))
      .map((fp) => `data:image/jpeg;base64,${fs.readFileSync(fp).toString("base64")}`);

    const res = await fetch("https://fal.run/fal-ai/nano-banana-pro/edit", {
      method: "POST",
      headers: {
        Authorization: `Key ${falKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        prompt,
        image_urls: imageUrls,
        aspect_ratio: "9:16",
        num_images: 1,
        output_format: "png",
      }),
    });
    if (!res.ok) {
      const txt = await res.text();
      console.warn(`[THUMB] Fal AI poster skipped (${res.status}): ${txt.slice(0, 140)}`);
      return null;
    }
    const data = await res.json();
    const outUrl = data?.images?.[0]?.url;
    if (!outUrl) return null;
    const imgRes = await fetch(outUrl);
    if (!imgRes.ok) return null;
    fs.writeFileSync(outImgPath, Buffer.from(await imgRes.arrayBuffer()));
    console.log("[THUMB] Generated full-body + themed poster artwork via Fal nano-banana-pro.");
    return outImgPath;
  } catch (err) {
    console.warn("[THUMB] Fal AI poster skipped:", err?.message || err);
    return null;
  }
}

export async function stylizePosterWithAI({
  facePaths,
  fallbackBgPath,
  styleRefPath,
  candidate,
  secondaryCandidate,
  design,
  themeSpec,
  outImgPath,
}) {
  const prompt = buildMultiRefPosterPrompt({
    candidate,
    secondaryCandidate,
    design,
    themeSpec,
  });

  const openAiHit = await tryOpenAiMultiRefPoster(facePaths, styleRefPath, prompt, outImgPath);
  if (openAiHit) return { bgPath: openAiHit, mode: "ai-generated-body" };

  const falHit = await tryFalMultiRefPoster(facePaths, styleRefPath, prompt, outImgPath);
  if (falHit) return { bgPath: falHit, mode: "ai-generated-body" };

  const geminiHit = await tryGeminiMultiRefPoster(facePaths, styleRefPath, prompt, outImgPath);
  if (geminiHit) return { bgPath: geminiHit, mode: "ai-generated-body" };

  console.warn(
    "[THUMB] Tip: Enable billing on GEMINI_API_KEY or add FAL_KEY / OPENAI_API_KEY in GitHub Secrets for AI-generated bodies holding gamepads & boxing gloves."
  );
  return { bgPath: fallbackBgPath, mode: "face-cropped-cinema-grade" };
}

export function resolveThumbnailDesign({
  direction,
  format = "clip",
  projectId = "",
  candidate,
  secondaryCandidate = null,
  explicitVariant = null,
}) {
  const isComparison = format === "comparison" && !explicitVariant;
  const rawTheme = isComparison ? "vs-1v1-boxing" : direction?.thumbDesign?.posterTheme;
  const baseTheme = resolvePosterTheme(rawTheme, format, projectId);
  const nameA = String(candidate?.streamerName || "STREAMER")
    .split(/\s+vs\s+/i)[0]
    .trim()
    .toUpperCase()
    .slice(0, 14);
  const nameB = String(secondaryCandidate?.streamerName || "CHALLENGER")
    .trim()
    .toUpperCase()
    .slice(0, 14);

  return normalizeThumbDesign(
    {
      ...(direction?.thumbDesign || {}),
      ...(isComparison
        ? {
            posterTheme: "vs-1v1-boxing",
            primaryColor: baseTheme.defaultColors.primaryColor,
            secondaryColor: baseTheme.defaultColors.secondaryColor,
            accentColor: baseTheme.defaultColors.accentColor,
            fighterA: direction?.thumbDesign?.fighterA || nameA,
            fighterB: direction?.thumbDesign?.fighterB || nameB,
            categoryBadge: direction?.thumbDesign?.categoryBadge || "1V1 SHOWDOWN",
          }
        : {}),
      ...(explicitVariant ? { posterTheme: explicitVariant } : {}),
    },
    {
      posterTheme: baseTheme.key,
      ...baseTheme.defaultColors,
      topLine: direction?.thumbKicker || nameA || "LIVE",
      mainTitle: direction?.thumbHeadlineText || nameA || "VIRAL",
      bottomLine: direction?.thumbPill || "",
      fighterA: isComparison ? nameA : "",
      fighterB: isComparison ? nameB : "",
      categoryBadge: isComparison ? "1V1 SHOWDOWN" : "",
      sceneConcept: direction?.thumbScenePrompt || "",
    }
  );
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
  secondaryCandidate = null,
  direction,
  styleVariant: explicitVariant = null,
}) {
  const exportsDir = path.join(projectDir, "04_exports");
  fs.mkdirSync(exportsDir, { recursive: true });

  const design = resolveThumbnailDesign({
    direction,
    format,
    projectId,
    candidate,
    secondaryCandidate,
    explicitVariant,
  });
  const themeSpec = resolvePosterTheme(design.posterTheme, format, projectId);
  const styleRefPath = path.join(PATHS.automation, "public", "thumb-refs", themeSpec.refFile);

  const peakPath = path.join(exportsDir, `${projectId}_PEAK.jpg`);
  const gradedPath = path.join(exportsDir, `${projectId}_GRADED.jpg`);
  const gameCompPath = path.join(exportsDir, `${projectId}_GAME_COMP.jpg`);
  const gameArtPath = path.join(exportsDir, `${projectId}_GAME_ART.jpg`);
  const stylizedPath = path.join(exportsDir, `${projectId}_BG.png`);
  const finalThumbPath = path.join(exportsDir, `${projectId}_THUMB.jpg`);
  const faceRefA = path.join(exportsDir, `${projectId}_FACE_A.jpg`);
  const faceRefB = path.join(exportsDir, `${projectId}_FACE_B.jpg`);
  const tempFiles = [
    peakPath,
    gradedPath,
    gameCompPath,
    gameArtPath,
    stylizedPath,
    faceRefA,
    faceRefB,
  ];

  if (secondaryVideoPath && fs.existsSync(secondaryVideoPath)) {
    const tmpLeft = path.join(exportsDir, `_duoA_${Date.now()}.jpg`);
    const tmpRight = path.join(exportsDir, `_duoB_${Date.now()}.jpg`);
    tempFiles.push(tmpLeft, tmpRight);

    // Direct 540x1920 crops centered on each face so duo posters keep BOTH faces visible
    await analyzeAndCropStreamer(
      videoPath,
      zoomPulses,
      540,
      1920,
      tmpLeft,
      faceRefA,
      candidate,
      exportsDir
    );
    await analyzeAndCropStreamer(
      secondaryVideoPath,
      secondaryZoomPulses,
      540,
      1920,
      tmpRight,
      faceRefB,
      secondaryCandidate || candidate,
      exportsDir
    );

    if (design.posterTheme === "vs-1v1-boxing") {
      // Corner-tinted red (left) vs electric-blue (right) fight-night split
      await runCommand(ffmpegPath, [
        "-y",
        "-i",
        tmpLeft,
        "-i",
        tmpRight,
        "-filter_complex",
        "[0:v]eq=contrast=1.14:saturation=1.24:brightness=-0.02,colorbalance=rs=0.14:gs=-0.04:bs=-0.06:rh=0.12:gh=-0.02:bh=-0.05[left];" +
          "[1:v]eq=contrast=1.14:saturation=1.24:brightness=-0.02,colorbalance=rs=-0.06:gs=-0.01:bs=0.14:rh=-0.05:gh=0.02:bh=0.13[right];" +
          "[left][right]hstack=inputs=2[out]",
        "-map",
        "[out]",
        "-frames:v",
        "1",
        "-q:v",
        "2",
        peakPath,
      ]);
    } else {
      await runCommand(ffmpegPath, [
        "-y",
        "-i",
        tmpLeft,
        "-i",
        tmpRight,
        "-filter_complex",
        "[0:v][1:v]hstack=inputs=2[out]",
        "-map",
        "[out]",
        "-frames:v",
        "1",
        "-q:v",
        "2",
        peakPath,
      ]);
    }
  } else {
    await analyzeAndCropStreamer(
      videoPath,
      zoomPulses,
      1080,
      1920,
      peakPath,
      faceRefA,
      candidate,
      exportsDir
    );
  }

  if (design.posterTheme === "vs-1v1-boxing" && secondaryVideoPath) {
    // Preserve crisp Red-Left / Blue-Right separation while adding subtle sharpen + vignette
    await runCommand(ffmpegPath, [
      "-y",
      "-i",
      peakPath,
      "-frames:v",
      "1",
      "-vf",
      "unsharp=5:5:0.85:5:5:0.0,vignette=PI/5",
      "-q:v",
      "2",
      gradedPath,
    ]);
  } else {
    await applyDynamicPosterGrade(peakPath, gradedPath, design);
  }

  const facePaths = [
    faceRefA,
    ...(secondaryVideoPath && fs.existsSync(faceRefB) ? [faceRefB] : []),
  ];
  let { bgPath: chosenBgPath, mode: bgMode } = await stylizePosterWithAI({
    facePaths,
    fallbackBgPath: gradedPath,
    styleRefPath: fs.existsSync(styleRefPath) ? styleRefPath : null,
    candidate,
    secondaryCandidate,
    design,
    themeSpec,
    outImgPath: stylizedPath,
  });

  // When on free-tier fallback for a gaming clip, composite the real face over the actual Twitch game art
  if (
    bgMode === "face-cropped-cinema-grade" &&
    !secondaryVideoPath &&
    candidate?.gameBoxArtUrl &&
    fs.existsSync(faceRefA)
  ) {
    try {
      const artHit = await downloadImageToFile(candidate.gameBoxArtUrl, gameArtPath);
      if (artHit) {
        await compositeAvatarOverBackdrop(artHit, faceRefA, 1080, 1920, gameCompPath, false);
        chosenBgPath = gameCompPath;
        bgMode = "real-face-plus-game-world";
      }
    } catch {
      // Keep gradedPath fallback cleanly
    }
  }
  console.log(
    `[THUMB] AI Poster Status: ${bgMode} (theme=${design.posterTheme}, palette=${design.primaryColor}/${design.secondaryColor})`
  );

  const ext = path.extname(chosenBgPath).toLowerCase();
  const mime = ext === ".png" ? "image/png" : "image/jpeg";
  const bgDataUri = `data:${mime};base64,${fs.readFileSync(chosenBgPath).toString("base64")}`;

  const inputProps = {
    bgImageSrc: bgDataUri,
    brandName: tokens.brand.displayName,
    brandHandle: tokens.channel.handle,
    avatarSrc: "logo.png",
    design,
    kicker: design.topLine || direction?.thumbKicker || "",
    headlineWords: direction?.thumbHeadlineWords || [
      { text: design.mainTitle, style: "boldWhite" },
    ],
    pillText: direction?.thumbPill || "WATCH FULL CLIP",
  };

  const serveUrl = await getBundleUrl();
  const composition = await selectComposition({
    serveUrl,
    id: "QabThumb",
    inputProps,
  });

  console.log(`[THUMB] Rendering 1080x1920 movie poster (${design.posterTheme})...`);
  await renderStill({
    composition,
    serveUrl,
    output: finalThumbPath,
    imageFormat: "jpeg",
    jpegQuality: 88,
    inputProps,
  });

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

  for (const tmp of tempFiles) {
    if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
  }

  return finalThumbPath;
}
