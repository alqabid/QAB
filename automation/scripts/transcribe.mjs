import fs from "node:fs";
import path from "node:path";
import {
  downloadWhisperModel,
  installWhisperCpp,
  transcribe,
  toCaptions,
} from "@remotion/install-whisper-cpp";
import { PATHS, ffmpegPath, runCommand } from "./lib/env.mjs";

const WHISPER_CPP_VERSION = "1.5.4";

export async function ensureWhisperReady() {
  const model = process.env.WHISPER_MODEL?.trim() || "base.en";
  const whisperExe = path.join(
    PATHS.whisperDir,
    process.platform === "win32" ? "main.exe" : "main"
  );
  if (fs.existsSync(PATHS.whisperDir) && !fs.existsSync(whisperExe)) {
    fs.rmSync(PATHS.whisperDir, { recursive: true, force: true });
  }

  await installWhisperCpp({
    to: PATHS.whisperDir,
    version: WHISPER_CPP_VERSION,
  });

  await downloadWhisperModel({
    model,
    folder: PATHS.whisperDir,
  });

  return { whisperFolder: PATHS.whisperDir, model };
}

export async function extractAudioForWhisper(videoPath, wavPath) {
  await runCommand(ffmpegPath, [
    "-y",
    "-i",
    videoPath,
    "-ar",
    "16000",
    "-ac",
    "1",
    "-c:a",
    "pcm_s16le",
    wavPath,
  ]);
  return wavPath;
}

export async function detectAudioZoomPulses(videoPath, fps = 30) {
  const tempPcm = videoPath.replace(/\.[^.]+$/, "") + "_peaks.s16";
  try {
    await runCommand(
      ffmpegPath,
      ["-y", "-i", videoPath, "-ac", "1", "-ar", "8000", "-f", "s16le", tempPcm],
      { capture: true }
    );
    const buf = fs.readFileSync(tempPcm);
    const samplesPerWindow = 4000; // 0.5s at 8kHz
    const totalSamples = Math.floor(buf.length / 2);
    const windows = [];

    for (let offset = 0; offset + samplesPerWindow <= totalSamples; offset += samplesPerWindow) {
      let sumSq = 0;
      for (let i = 0; i < samplesPerWindow; i++) {
        const sample = buf.readInt16LE((offset + i) * 2) / 32768;
        sumSq += sample * sample;
      }
      const rms = Math.sqrt(sumSq / samplesPerWindow);
      windows.push({ sec: offset / 8000, rms });
    }

    if (windows.length === 0) return [];

    const avgRms = windows.reduce((acc, w) => acc + w.rms, 0) / windows.length;
    const sorted = [...windows]
      .filter((w) => w.sec >= 0.6 && w.rms > avgRms * 1.15)
      .sort((a, b) => b.rms - a.rms);

    const picked = [];
    for (const candidate of sorted) {
      if (picked.every((p) => Math.abs(p.sec - candidate.sec) >= 2.2)) {
        picked.push(candidate);
      }
      if (picked.length >= 5) break;
    }

    return picked
      .sort((a, b) => a.sec - b.sec)
      .map((p) => ({
        startFrame: Math.max(4, Math.round(p.sec * fps)),
        durationFrames: Math.round(fps * 0.75),
        scale: p.rms > avgRms * 1.7 ? 1.26 : 1.18,
        shakePx: p.rms > avgRms * 1.65 ? 6 : 3,
      }));
  } catch (err) {
    console.warn("[TRANSCRIBE] Audio peak detection skipped:", err.message);
    return [{ startFrame: Math.round(fps * 1.8), durationFrames: 22, scale: 1.2, shakePx: 5 }];
  } finally {
    if (fs.existsSync(tempPcm)) {
      fs.unlinkSync(tempPcm);
    }
  }
}

export async function transcribeClip(videoPath, workDir) {
  const { whisperFolder, model } = await ensureWhisperReady();
  const wavPath = path.join(workDir, "whisper-audio.wav");
  await extractAudioForWhisper(videoPath, wavPath);

  const whisperCppOutput = await transcribe({
    inputPath: wavPath,
    whisperPath: whisperFolder,
    whisperCppVersion: WHISPER_CPP_VERSION,
    model,
    tokenLevelTimestamps: false,
    tokensPerItem: 1,
  });

  const { captions } = toCaptions({ whisperCppOutput });

  const words = [];
  for (const item of captions) {
    const cleaned = String(item.text || "")
      .replace(/\[.*?\]/g, "")
      .trim();
    if (!cleaned) continue;
    const parts = cleaned.split(/\s+/).filter(Boolean);
    if (parts.length === 1) {
      words.push({
        text: parts[0],
        startMs: item.startMs,
        endMs: Math.max(item.startMs + 120, item.endMs),
      });
    } else {
      const span = Math.max(180, item.endMs - item.startMs);
      const step = Math.floor(span / parts.length);
      parts.forEach((p, idx) => {
        words.push({
          text: p,
          startMs: item.startMs + idx * step,
          endMs:
            idx === parts.length - 1
              ? item.endMs
              : item.startMs + (idx + 1) * step,
        });
      });
    }
  }

  return {
    words,
    fullTranscript: words.map((w) => w.text).join(" "),
  };
}
