import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { ffmpegPath, probeMedia, runCommand } from "./env.mjs";

const YOUTUBE_THUMB_MAX_BYTES = 1_900_000;

/**
 * Normalizes thumbnail mode across Studio UI, workflows, and backend pipelines.
 * Defaults to "video-frame" unless the user explicitly chooses "generated" or "custom".
 */
export function normalizeThumbnailMode(raw = "video-frame") {
  const s = String(raw || "").trim().toLowerCase();
  if (
    s === "generated" ||
    s === "generate" ||
    s === "ai" ||
    s === "designed" ||
    s === "poster"
  ) {
    return "generated";
  }
  if (s === "custom" || s === "upload") {
    return "custom";
  }
  return "video-frame";
}

/**
 * Scores a candidate video frame JPEG by exposure balance and compressed detail.
 * Near-black, blown-out, or blank solid frames score low so real sharp moments win.
 */
export function scoreVideoThumbFrame({ yAvg = 0, fileBytes = 0 } = {}) {
  const y = Math.max(0, Math.min(255, Number(yAvg) || 0));
  const bytes = Math.max(0, Number(fileBytes) || 0);
  if (bytes < 10_000) return 0;

  let lightScore = 0;
  if (y < 28 || y > 240) {
    lightScore = 5;
  } else if (y >= 65 && y <= 195) {
    lightScore = 60;
  } else if (y < 65) {
    lightScore = 12 + ((y - 28) / 37) * 48;
  } else {
    lightScore = 12 + ((240 - y) / 45) * 48;
  }

  const detailScore = Math.min(40, (bytes / 110_000) * 40);
  return Math.round(Math.max(0, Math.min(100, lightScore + detailScore)));
}

/**
 * Picks 7 evenly spaced interior timestamps, skipping cold opens, fade-ins, and end credits.
 */
export function pickVideoThumbTimestamps(
  durationSec = 10,
  { skipStartSec = 0, skipEndSec = 0, count = 7 } = {}
) {
  const dur = Math.max(1, Number(durationSec) || 10);
  const safeCount = Math.max(1, Math.min(12, Math.round(Number(count) || 7)));
  const maxStart = Math.max(0.2, dur * 0.35);
  const maxEnd = Math.max(0.2, dur * 0.35);
  const start = Math.max(0.2, Math.min(Math.max(0, Number(skipStartSec) || 0), maxStart));
  const end = Math.max(start + 0.3, dur - Math.min(Math.max(0, Number(skipEndSec) || 0), maxEnd));

  if (safeCount === 1 || end - start < 0.6) {
    return [Number(((start + end) * 0.5).toFixed(2))];
  }

  const ratios = [];
  for (let i = 0; i < safeCount; i++) {
    const u = (i + 0.5) / safeCount;
    const t = start + (end - start) * u;
    ratios.push(Number(Math.min(dur - 0.15, Math.max(0.15, t)).toFixed(2)));
  }
  return ratios;
}

/**
 * Extracts the sharpest, best-lit frame from a finished MP4 and saves it at YouTube dimensions.
 * - 16:9 -> 1280x720
 * - 9:16 -> 1080x1920
 */
export async function extractBestVideoFrameThumbnail({
  videoPath,
  outPath,
  aspect = "16:9",
  workDir = "",
  durationSec = 0,
  skipStartSec = 0,
  skipEndSec = 0,
} = {}) {
  if (!videoPath || !fs.existsSync(videoPath)) {
    throw new Error(`Video not found for frame thumbnail: ${videoPath || "(empty)"}`);
  }
  if (!outPath) {
    throw new Error("Missing outPath for video-frame thumbnail extraction.");
  }

  const isVertical = String(aspect) === "9:16";
  const w = isVertical ? 1080 : 1280;
  const h = isVertical ? 1920 : 720;

  let dur = Number(durationSec) || 0;
  if (dur <= 0) {
    const probed = await probeMedia(videoPath).catch(() => null);
    dur = Math.max(1.5, Number(probed?.durationSec || 10));
  }

  const timestamps = pickVideoThumbTimestamps(dur, { skipStartSec, skipEndSec, count: 7 });
  const stageDir = workDir || path.dirname(outPath);
  fs.mkdirSync(stageDir, { recursive: true });
  fs.mkdirSync(path.dirname(outPath), { recursive: true });

  const vf = `scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h},eq=contrast=1.05:saturation=1.06:brightness=0.01,unsharp=5:5:0.65:3:3:0.25`;
  const tempFiles = [];
  let best = null;

  try {
    for (let i = 0; i < timestamps.length; i++) {
      const ts = timestamps[i];
      const candPath = path.join(stageDir, `_vf_thumb_${process.pid}_${i}.jpg`);
      tempFiles.push(candPath);
      try {
        await runCommand(
          ffmpegPath,
          ["-y", "-ss", String(ts), "-i", videoPath, "-frames:v", "1", "-vf", vf, "-update", "1", "-q:v", "2", candPath],
          { timeoutMs: 18_000 }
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
        const score = scoreVideoThumbFrame({ yAvg, fileBytes });
        if (!best || score > best.score || (score === best.score && fileBytes > best.fileBytes)) {
          best = { candPath, timestampSec: ts, yAvg: Math.round(yAvg), fileBytes, score };
        }
      } catch {}
    }

    if (!best || !fs.existsSync(best.candPath)) {
      throw new Error("Could not extract any candidate thumbnail frames from video.");
    }

    if (best.fileBytes > YOUTUBE_THUMB_MAX_BYTES) {
      await runCommand(
        ffmpegPath,
        ["-y", "-i", best.candPath, "-q:v", "5", "-update", "1", outPath],
        { timeoutMs: 12_000 }
      );
    } else {
      fs.copyFileSync(best.candPath, outPath);
    }

    return {
      ok: true,
      outPath,
      timestampSec: best.timestampSec,
      yAvg: best.yAvg,
      score: best.score,
    };
  } finally {
    for (const f of tempFiles) {
      try {
        if (fs.existsSync(f)) fs.unlinkSync(f);
      } catch {}
    }
  }
}
