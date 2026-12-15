import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { ffmpegPath, runCommand } from "./env.mjs";
import { generateFreeVisionJson, withTimeout } from "./free-llm.mjs";

/**
 * Extracts evenly spaced compact JPEG keyframes from a clip for multimodal verification.
 */
export async function extractSampleKeyframes(videoPath, outDir, durationSec = 15, count = 3) {
  if (!videoPath || !fs.existsSync(videoPath)) return [];
  fs.mkdirSync(outDir, { recursive: true });
  const dur = Math.max(4, Number(durationSec) || 15);
  const ratios = count >= 3 ? [0.18, 0.48, 0.78] : count === 2 ? [0.22, 0.68] : [0.4];
  const samples = [];

  for (let i = 0; i < ratios.length; i++) {
    const tsSec = Math.max(0.5, Number((dur * ratios[i]).toFixed(1)));
    const imgAbs = path.join(outDir, `kf-${Date.now()}-${i + 1}.jpg`);
    try {
      await runCommand(
        ffmpegPath,
        [
          "-y",
          "-ss",
          String(tsSec),
          "-i",
          videoPath,
          "-frames:v",
          "1",
          "-update",
          "1",
          "-vf",
          "scale=640:-2",
          "-q:v",
          "5",
          imgAbs,
        ],
        { capture: true, timeoutMs: 12_000 }
      );
      if (fs.existsSync(imgAbs) && fs.statSync(imgAbs).size > 2000) {
        samples.push({ tsSec, path: imgAbs });
      }
    } catch {
      // ignore failed keyframe grab
    }
  }
  return samples;
}

/**
 * Pure FFmpeg zero-cost scene cut detector: skips static intro logo bumpers
 * and lands on the first crisp real scene transition inside the first ~20s.
 */
export function detectBestSceneStartSec(videoPath, durationSec = 15) {
  if (!videoPath || !fs.existsSync(videoPath)) return 0;
  const dur = Math.max(0, Number(durationSec) || 0);
  if (dur < 10) return 0;
  try {
    const res = spawnSync(
      ffmpegPath,
      [
        "-i",
        videoPath,
        "-t",
        "20",
        "-vf",
        "select='gt(scene,0.28)',showinfo",
        "-f",
        "null",
        "-",
      ],
      { encoding: "utf8", timeout: 12_000, windowsHide: true }
    );
    const stderr = res.stderr || "";
    const ptsList = [];
    for (const m of stderr.matchAll(/pts_time:([0-9.]+)/g)) {
      const sec = Number(m[1]);
      if (Number.isFinite(sec) && sec >= 1.0 && sec <= Math.max(2, dur - 6)) {
        ptsList.push(sec);
      }
    }
    // Prefer a scene change past 1.5s bumper if available
    const cleanCut = ptsList.find((s) => s >= 1.5 && s <= 12);
    return cleanCut ? Number(cleanCut.toFixed(1)) : 0;
  } catch {
    return 0;
  }
}

/**
 * Uses Qwen 4 Vision (`Qwen/Qwen4-35B-A3B`) to visually confirm a video clip is
 * real moving footage of the news story/person (not an unrelated video or static logo)
 * and pick the strongest start second. Fails open gracefully on provider timeout.
 */
export async function verifyClipWithQwenVision({
  videoPath,
  durationSec = 15,
  headline = "",
  personName = "",
  workDir,
} = {}) {
  const kfDir = path.join(workDir || path.dirname(videoPath), "_qwen_kf");
  const samples = await extractSampleKeyframes(videoPath, kfDir, durationSec, 3);
  const sceneCutSec = detectBestSceneStartSec(videoPath, durationSec);

  if (samples.length === 0) {
    return {
      verified: false,
      relevant: true,
      isRealVideoFootage: true,
      bestStartSec: sceneCutSec || null,
      reason: "no-keyframes",
    };
  }

  try {
    const tsGuide = samples.map((s, idx) => `Frame ${idx + 1} @ ${s.tsSec}s`).join(", ");
    const systemPrompt = `You are QAB's broadcast video verification director powered by Qwen 4 Vision.
Inspect keyframes from a candidate news clip and decide whether it is authentic real moving video footage relevant to the headline.
Reject clips that are clearly:
- an unrelated sports game, gaming stream, movie/song promo, or random person when a specific person is named;
- a completely static text card / slideshow / unchanging channel logo bumper across all frames.
Accept interviews, press conferences, concerts, stadium footage, breaking B-roll, or real newsroom reports featuring the subject or event.
Respond STRICTLY in JSON: { "relevant": boolean, "isRealVideoFootage": boolean, "bestStartSec": number, "reason": string }`;

    const userPrompt = `Headline: ${headline}
Primary Person/Subject: ${personName || "Topic / Event"}
Clip Duration: ${Number(durationSec || 15).toFixed(1)}s
Keyframes attached in order: ${tsGuide}
Pick "bestStartSec" (between 0 and ${Math.max(1, Math.floor((durationSec || 15) - 5))}) where the clearest subject/action is visible.`;

    let visionRes = null;
    try {
      visionRes = await withTimeout(
        generateFreeVisionJson({
          systemPrompt,
          userPrompt,
          imagePaths: samples.map((s) => s.path),
        }),
        25_000,
        "Vision verify"
      );
    } catch (visErr) {
      console.warn(`[VISION] ${visErr?.message || "Vision verify timed out"}; proceeding fail-open.`);
      return {
        verified: false,
        relevant: true,
        isRealVideoFootage: true,
        bestStartSec: sceneCutSec || null,
        reason: "vision-timeout",
      };
    }

    if (!visionRes?.data || typeof visionRes.data !== "object") {
      return {
        verified: false,
        relevant: true,
        isRealVideoFootage: true,
        bestStartSec: sceneCutSec || null,
        reason: "vision-unavailable",
      };
    }

    const d = visionRes.data;
    const rawBest = Number(d.bestStartSec);
    const maxStart = Math.max(0, Math.floor((Number(durationSec) || 15) - 5));
    const bestStartSec =
      Number.isFinite(rawBest) && rawBest >= 0 ? Math.min(maxStart, Math.round(rawBest)) : sceneCutSec || 0;

    return {
      verified: true,
      provider: visionRes.provider,
      relevant: d.relevant !== false,
      isRealVideoFootage: d.isRealVideoFootage !== false,
      bestStartSec,
      reason: String(d.reason || "").slice(0, 120),
    };
  } finally {
    try {
      for (const s of samples) {
        if (fs.existsSync(s.path)) fs.unlinkSync(s.path);
      }
      if (fs.existsSync(kfDir)) fs.rmSync(kfDir, { recursive: true, force: true });
    } catch {}
  }
}
