import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { GoogleGenAI } from "@google/genai";
import { PATHS, commandExists, ffmpegPath, probeMedia, runCommand } from "./env.mjs";
import { getGeminiTextModels } from "./gemini.mjs";

export const NON_GAME_CATEGORIES = new Set([
  "just chatting",
  "irl",
  "special events",
  "talk shows & podcasts",
  "music",
  "sports",
  "pools, hot tubs, and beaches",
  "",
]);

export function isRealGameName(name) {
  const norm = String(name || "").trim().toLowerCase();
  return Boolean(norm && !NON_GAME_CATEGORIES.has(norm));
}

function clampBox(rawBox) {
  if (!Array.isArray(rawBox) || rawBox.length !== 4) return null;
  const nums = rawBox.map((n) => Number(n));
  if (nums.some((n) => !Number.isFinite(n))) return null;
  const ymin = Math.max(0, Math.min(960, Math.round(nums[0])));
  const xmin = Math.max(0, Math.min(960, Math.round(nums[1])));
  const ymax = Math.max(ymin + 40, Math.min(1000, Math.round(nums[2])));
  const xmax = Math.max(xmin + 40, Math.min(1000, Math.round(nums[3])));
  return [ymin, xmin, ymax, xmax];
}

function isValidPiPFacecamBox(box) {
  if (!box) return false;
  const [ymin, xmin, ymax, xmax] = box;
  const w = (xmax - xmin) / 1000;
  const h = (ymax - ymin) / 1000;
  if (w < 0.1 || w > 0.58) return false;
  if (h < 0.12 || h > 0.62) return false;
  if (w * h > 0.38) return false;
  return true;
}

function normalizeFocusPoint(rawFocus) {
  if (!Array.isArray(rawFocus) || rawFocus.length !== 2) return [50, 38];
  const x = Number(rawFocus[0]);
  const y = Number(rawFocus[1]);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return [50, 38];
  return [
    Math.max(12, Math.min(88, Math.round(x))),
    Math.max(12, Math.min(82, Math.round(y))),
  ];
}

export function trackFaceFocusTimeline(videoPath) {
  if (!videoPath || !fs.existsSync(videoPath) || !commandExists(PATHS.venvPython)) {
    return { ok: false, keyframes: [], twoPersonRatio: 0 };
  }
  const pyScript = path.join(PATHS.automation, "scripts", "py", "face_track.py");
  if (!fs.existsSync(pyScript)) return { ok: false, keyframes: [], twoPersonRatio: 0 };

  try {
    const res = spawnSync(
      PATHS.venvPython,
      [pyScript, videoPath, "2"],
      { cwd: PATHS.automation, encoding: "utf8", timeout: 25_000, windowsHide: true }
    );
    if (res.status !== 0 || !res.stdout) {
      return { ok: false, keyframes: [], twoPersonRatio: 0 };
    }
    const parsed = JSON.parse(String(res.stdout).trim());
    if (!parsed?.ok || !Array.isArray(parsed.keyframes)) {
      return { ok: false, keyframes: [], twoPersonRatio: 0 };
    }
    if (parsed.keyframes.length > 0) {
      console.log(
        `[LAYOUT] Smooth face tracking (${parsed.engine}): ${parsed.keyframes.length} keyframes (twoPersonRatio=${parsed.twoPersonRatio ?? 0}).`
      );
    }
    return parsed;
  } catch {
    return { ok: false, keyframes: [], twoPersonRatio: 0 };
  }
}

export async function detectStreamLayout(videoPath, candidate = null, workDir = null) {
  let width = 1920;
  let height = 1080;
  let durationSec = 15;
  try {
    const info = await probeMedia(videoPath);
    width = info.width || 1920;
    height = info.height || 1080;
    durationSec = Math.max(4, info.durationSec || 15);
  } catch {
    // Keep safe defaults
  }

  const faceTrackData = trackFaceFocusTimeline(videoPath);
  const trackedKeyframes = faceTrackData.keyframes || [];
  let trackedMedianFocus = null;
  if (trackedKeyframes.length > 0) {
    const xs = trackedKeyframes.map((k) => k.xPct).sort((a, b) => a - b);
    const ys = trackedKeyframes.map((k) => k.yPct).sort((a, b) => a - b);
    trackedMedianFocus = [
      Math.round(xs[Math.floor(xs.length / 2)]),
      Math.round(ys[Math.floor(ys.length / 2)]),
    ];
  }

  const knownGame = isRealGameName(candidate?.gameName) ? String(candidate.gameName).trim() : "";
  const buildFallback = (detectedGame = knownGame) => ({
    streamType: detectedGame ? "gaming-facecam" : "full-cam",
    recommendedLayout: detectedGame ? "split" : "full",
    facecamBox: null,
    gameFocusBox: null,
    faceFocus: trackedMedianFocus || [50, 38],
    faceTrack: trackedKeyframes,
    gameName: detectedGame || "",
    sourceWidth: width,
    sourceHeight: height,
  });

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || !videoPath || !fs.existsSync(videoPath)) {
    return buildFallback();
  }

  const probeDir = workDir || path.dirname(videoPath);
  fs.mkdirSync(probeDir, { recursive: true });
  const fracs = [0.22, 0.5, 0.76];
  const probePaths = [];

  try {
    for (let i = 0; i < fracs.length; i++) {
      const sec = Math.max(0.3, Math.min(durationSec - 0.3, durationSec * fracs[i]));
      const outJpg = path.join(probeDir, `_layout_${Date.now()}_${i}.jpg`);
      await runCommand(ffmpegPath, [
        "-y",
        "-ss",
        sec.toFixed(2),
        "-i",
        videoPath,
        "-frames:v",
        "1",
        "-vf",
        "scale=640:-2",
        "-q:v",
        "4",
        outJpg,
      ]);
      if (fs.existsSync(outJpg)) probePaths.push(outJpg);
    }

    if (probePaths.length === 0) {
      return buildFallback();
    }

    const parts = [
      {
        text: `Analyze these ${probePaths.length} video frames from a livestream clip (${knownGame ? `Twitch category: "${knownGame}"` : `title: "${candidate?.title || ""}"`}).
Determine whether this video has a separate picture-in-picture facecam overlay alongside gameplay/screen-share, OR a full-screen camera shot, OR gameplay only.

Return strict JSON ONLY (no markdown fences):
{
  "streamType": "gaming-facecam" | "full-cam" | "gameplay-only",
  "facecamBox": [ymin, xmin, ymax, xmax] | null,
  "gameFocusBox": [ymin, xmin, ymax, xmax] | null,
  "faceFocus": [xPct, yPct] | null,
  "detectedGameName": "string"
}

Strict rules:
- Use "gaming-facecam" ONLY when a distinct webcam rectangle/overlay shows the streamer's face/upper body on one side or corner while gameplay or shared content occupies the rest of the screen.
- When "gaming-facecam", set "facecamBox" (normalized integers 0..1000) tightly around that webcam box / streamer's head and upper shoulders, AND set "gameFocusBox" (0..1000) covering the main gameplay action area while EXCLUDING the facecam overlay.
- Use "full-cam" when the streamer is on a single full-screen camera (IRL, room cam, Just Chatting) without a separate gameplay feed, and set "faceFocus": [xPct, yPct] (0..100) on the streamer's face.
- Use "gameplay-only" if NO human webcam face appears anywhere.
- "detectedGameName": exact game shown if visible (e.g. "GTA V", "Fortnite", "NBA 2K", "Minecraft", "Call of Duty") or "".`,
      },
      ...probePaths.map((p) => ({
        inlineData: {
          mimeType: "image/jpeg",
          data: fs.readFileSync(p).toString("base64"),
        },
      })),
    ];

    const models = await getGeminiTextModels(apiKey, { preferVision: true });

    const ai = new GoogleGenAI({ apiKey });
    for (const model of models) {
      try {
        const res = await ai.models.generateContent({ model, contents: parts });
        const raw = (res.text || "").trim().replace(/^```json\s*|\s*```$/g, "");
        const parsed = JSON.parse(raw);

        const rawType = String(parsed.streamType || "").trim();
        const streamType = ["gaming-facecam", "full-cam", "gameplay-only"].includes(rawType)
          ? rawType
          : knownGame
            ? "gaming-facecam"
            : "full-cam";

        const candidateFacecam = clampBox(parsed.facecamBox);
        const validFacecam = isValidPiPFacecamBox(candidateFacecam) ? candidateFacecam : null;
        const gameFocusBox = clampBox(parsed.gameFocusBox);
        const faceFocus = parsed.faceFocus
          ? normalizeFocusPoint(parsed.faceFocus)
          : trackedMedianFocus || [50, 38];
        const aiGame = String(parsed.detectedGameName || "").trim();
        const gameName = knownGame || (isRealGameName(aiGame) ? aiGame : "");

        const recommendedLayout =
          streamType === "gaming-facecam" && validFacecam ? "split" : "full";

        return {
          streamType,
          recommendedLayout,
          facecamBox: validFacecam,
          gameFocusBox,
          faceFocus,
          faceTrack: trackedKeyframes,
          gameName,
          sourceWidth: width,
          sourceHeight: height,
        };
      } catch {
        // Try next Vision model
      }
    }
  } finally {
    for (const p of probePaths) {
      if (fs.existsSync(p)) fs.unlinkSync(p);
    }
  }

  return buildFallback();
}
