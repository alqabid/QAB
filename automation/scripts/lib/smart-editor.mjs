import fs from "node:fs";
import path from "node:path";
import { PATHS, commandExists, ffmpegPath, runCommand } from "./env.mjs";
import { detectBestSceneStartSec } from "./vision-verify.mjs";

/**
 * Picks the strongest editorial entry second on a video clip using PySceneDetect +
 * OpenCV motion scoring when available in Python venv, with fast FFmpeg scene-cut fallback.
 */
export async function detectSmartEditorialStartSec(
  videoPath,
  durationSec = 15,
  { maxScanSec = 22, timeoutMs = 12_000 } = {}
) {
  if (!videoPath || !fs.existsSync(videoPath)) return 0;

  if (commandExists(PATHS.venvPython)) {
    const pyScript = path.join(PATHS.automation, "scripts", "py", "smart_editor.py");
    if (fs.existsSync(pyScript)) {
      try {
        const res = await runCommand(
          PATHS.venvPython,
          [
            pyScript,
            "best-shot",
            videoPath,
            "--duration",
            String(Math.max(4, Number(durationSec) || 15)),
            "--max-scan",
            String(Math.max(8, Number(maxScanSec) || 22)),
          ],
          { capture: true, timeoutMs }
        );
        const lastLine = String(res?.stdout || "").trim().split(/\r?\n/).pop() || "{}";
        const parsed = JSON.parse(lastLine);
        if (parsed?.ok && Number.isFinite(Number(parsed.bestStartSec))) {
          return Number(parsed.bestStartSec);
        }
      } catch {
        // Fall through cleanly to FFmpeg scene cut detector
      }
    }
  }

  return detectBestSceneStartSec(videoPath, durationSec);
}

/**
 * Tightens leading & trailing silence pauses cleanly via FFmpeg silenceremove (zero external deps).
 */
export async function trimAudioSilenceEdges(
  inputAudioPath,
  outputAudioPath,
  { thresholdDb = "-42dB", timeoutMs = 15_000 } = {}
) {
  if (!inputAudioPath || !fs.existsSync(inputAudioPath) || !outputAudioPath) {
    return { ok: false, path: null };
  }
  fs.mkdirSync(path.dirname(path.resolve(outputAudioPath)), { recursive: true });
  const filter =
    `silenceremove=start_periods=1:start_silence=0.05:start_threshold=${thresholdDb},` +
    `areverse,silenceremove=start_periods=1:start_silence=0.08:start_threshold=${thresholdDb},areverse`;
  try {
    await runCommand(
      ffmpegPath,
      [
        "-y",
        "-i",
        inputAudioPath,
        "-af",
        filter,
        "-c:a",
        "libmp3lame",
        "-b:a",
        "192k",
        "-ar",
        "48000",
        outputAudioPath,
      ],
      { timeoutMs }
    );
    if (fs.existsSync(outputAudioPath) && fs.statSync(outputAudioPath).size > 800) {
      return { ok: true, path: outputAudioPath, engine: "ffmpeg:silenceremove" };
    }
  } catch {
    // Non-fatal
  }
  return { ok: false, path: null };
}
