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

/**
 * Broadcast-grade zero-cost narration polish (inspired by video-use & ffmpeg-skill):
 * 1) Dead-air edge removal + micro-pause tightening
 * 2) High-pass rumble cut (80 Hz)
 * 3) Gentle broadcast compression for consistent speaking level
 * 4) EBU R128 loudness normalization (-16 LUFS, true-peak -1.5 dBTP)
 * Safe fallback: returns original inputAudioPath if FFmpeg fails or rejects filters.
 */
export async function polishNarrationAudio(
  inputAudioPath,
  outputAudioPath,
  { thresholdDb = "-40dB", targetLufs = -16, timeoutMs = 25_000 } = {}
) {
  if (!inputAudioPath || !fs.existsSync(inputAudioPath)) {
    return { ok: false, path: inputAudioPath || null, polished: false };
  }
  const dest = outputAudioPath || inputAudioPath;
  fs.mkdirSync(path.dirname(path.resolve(dest)), { recursive: true });
  const inPlace = path.resolve(inputAudioPath) === path.resolve(dest);
  const tmpOut = inPlace ? `${dest}.polish.mp3` : dest;

  const filterChain = [
    `silenceremove=start_periods=1:start_silence=0.05:start_threshold=${thresholdDb}`,
    `areverse,silenceremove=start_periods=1:start_silence=0.08:start_threshold=${thresholdDb},areverse`,
    `silenceremove=stop_periods=-1:stop_duration=0.45:stop_threshold=${thresholdDb}`,
    `highpass=f=80`,
    `acompressor=threshold=-20dB:ratio=2.8:attack=12:release=140:makeup=2`,
    `loudnorm=I=${targetLufs}:TP=-1.5:LRA=9`,
  ].join(",");

  try {
    await runCommand(
      ffmpegPath,
      [
        "-y",
        "-i",
        inputAudioPath,
        "-af",
        filterChain,
        "-c:a",
        "libmp3lame",
        "-b:a",
        "192k",
        "-ar",
        "48000",
        tmpOut,
      ],
      { timeoutMs }
    );
    if (fs.existsSync(tmpOut) && fs.statSync(tmpOut).size > 1200) {
      if (inPlace) {
        fs.renameSync(tmpOut, dest);
      }
      return { ok: true, path: dest, polished: true, engine: "ffmpeg:broadcast-polish" };
    }
  } catch {
    try {
      if (inPlace && fs.existsSync(tmpOut)) fs.unlinkSync(tmpOut);
    } catch {}
  }
  return { ok: false, path: inputAudioPath, polished: false };
}
