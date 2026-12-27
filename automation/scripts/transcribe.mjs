import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import {
  downloadWhisperModel,
  installWhisperCpp,
  transcribe,
  toCaptions,
} from "@remotion/install-whisper-cpp";
import { PATHS, commandExists, ffmpegPath, probeMedia, runCommand } from "./lib/env.mjs";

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

  const modelFile = path.join(PATHS.whisperDir, `ggml-${model}.bin`);
  if (fs.existsSync(modelFile)) {
    try {
      if (fs.statSync(modelFile).size < 1_000_000) {
        fs.unlinkSync(modelFile);
        console.warn(`[TRANSCRIBE] Removed corrupted/partial Whisper model (${modelFile}).`);
      }
    } catch {
      // Ignore stat errors and let downloadWhisperModel re-verify
    }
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

export async function measureAudioVolume(filePath) {
  const media = await probeMedia(filePath);
  if (!media.hasAudio) {
    return { hasAudio: false, meanVolumeDb: -999, maxVolumeDb: -999 };
  }
  const res = spawnSync(
    ffmpegPath,
    ["-i", filePath, "-t", "20", "-af", "volumedetect", "-f", "null", "-"],
    { encoding: "utf8", windowsHide: true }
  );
  const stderr = res.stderr || "";
  const meanMatch = stderr.match(/mean_volume:\s*([-\d.]+)\s*dB/i);
  const maxMatch = stderr.match(/max_volume:\s*([-\d.]+)\s*dB/i);
  const meanVolumeDb = meanMatch ? Number(meanMatch[1]) : -91.0;
  const maxVolumeDb = maxMatch ? Number(maxMatch[1]) : -91.0;
  return { hasAudio: true, meanVolumeDb, maxVolumeDb };
}

export async function ensureH264Compatible(inputPath, outputPath) {
  const media = await probeMedia(inputPath);
  if (media.videoCodec === "h264") {
    return inputPath;
  }
  console.log(`[VIDEO] Transcoding ${media.videoCodec || "unknown"} -> H.264/AAC for Remotion compatibility...`);
  await runCommand(ffmpegPath, [
    "-y",
    "-i",
    inputPath,
    "-c:v",
    "libx264",
    "-preset",
    "veryfast",
    "-crf",
    "20",
    "-pix_fmt",
    "yuv420p",
    "-c:a",
    "aac",
    "-ar",
    "48000",
    "-ac",
    "2",
    "-b:a",
    "192k",
    outputPath,
  ]);
  return outputPath;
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

export async function transcribeWithGroqWhisper(wavPath) {
  const groqKey = process.env.GROQ_API_KEY?.trim();
  if (!groqKey || !fs.existsSync(wavPath)) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25_000);
  try {
    const wavBuf = fs.readFileSync(wavPath);
    const form = new FormData();
    form.append("file", new Blob([wavBuf], { type: "audio/wav" }), path.basename(wavPath));
    form.append("model", "whisper-large-v3-turbo");
    form.append("response_format", "verbose_json");
    form.append("timestamp_granularities[]", "word");
    if (process.env.WHISPER_LANGUAGE?.trim()) {
      form.append("language", process.env.WHISPER_LANGUAGE.trim());
    }

    const res = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${groqKey}`,
      },
      body: form,
      signal: controller.signal,
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      console.warn(`[TRANSCRIBE] Groq Whisper HTTP ${res.status}: ${errText.slice(0, 140)}`);
      return null;
    }
    const data = await res.json();
    const rawWords = Array.isArray(data?.words) ? data.words : [];
    const words = [];
    for (const w of rawWords) {
      const cleanToken = String(w?.word || "")
        .trim()
        .replace(/^[.,;:]+|[.,;:]+$/g, "");
      if (!cleanToken || cleanToken === "-") continue;
      const startMs = Math.max(0, Math.round(Number(w.start || 0) * 1000));
      const endMs = Math.max(startMs + 90, Math.round(Number(w.end || 0) * 1000));
      words.push({ text: cleanToken, startMs, endMs });
    }
    if (words.length === 0) {
      console.warn("[TRANSCRIBE] Groq Whisper returned 0 word timestamps.");
      return null;
    }
    const detectedLanguage = String(data?.language || "").trim().toLowerCase();
    return {
      words,
      fullTranscript: words.map((w) => w.text).join(" "),
      rawCaptionCount: words.length,
      musicTagCount: 0,
      engine: "groq:whisper-large-v3-turbo",
      detectedLanguage,
    };
  } catch (err) {
    console.warn(`[TRANSCRIBE] Groq Whisper fallback triggered (${err?.message || "error"}).`);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function transcribeWithFasterWhisper(
  wavPath,
  { model = process.env.WHISPER_MODEL?.trim() || "base.en", timeoutMs = 45_000 } = {}
) {
  if (!wavPath || !fs.existsSync(wavPath) || !commandExists(PATHS.venvPython)) {
    return null;
  }
  const pyScript = path.join(PATHS.automation, "scripts", "py", "faster_whisper_stt.py");
  if (!fs.existsSync(pyScript)) return null;

  try {
    const res = await runCommand(
      PATHS.venvPython,
      [pyScript, wavPath, "--model", model],
      { capture: true, timeoutMs }
    );
    const lastLine = String(res?.stdout || "").trim().split(/\r?\n/).pop() || "{}";
    const parsed = JSON.parse(lastLine);
    if (!parsed?.ok || !Array.isArray(parsed.words) || parsed.words.length === 0) {
      return null;
    }
    return {
      words: parsed.words,
      fullTranscript: String(parsed.fullTranscript || parsed.words.map((w) => w.text).join(" ")),
      rawCaptionCount: parsed.words.length,
      musicTagCount: 0,
      engine: "faster-whisper",
      detectedLanguage: String(parsed.language || "").trim().toLowerCase(),
    };
  } catch (err) {
    console.warn(`[TRANSCRIBE] Faster-Whisper skipped (${String(err?.message || err).slice(0, 120)}).`);
    return null;
  }
}

const TR_NON_LATIN_RE = /[\u0400-\u04FF\u0600-\u06FF\u0900-\u097F\u3040-\u30FF\u4E00-\u9FFF\uAC00-\uD7AF]/;
const TR_FOREIGN_STOP_RE =
  /\b(avec|dans|pour|sont|mais|cette|chez|nous|vous|tr[eè]s|[eê]tre|pas|les|des|une|sur|aux|qui|est|c['’]est|tout|plus|aussi|comme|faire|dire|parce|pourquoi|comment|nicht|oder|durch|eine|ein|und|mit|für|sobre|entre|cuando|porque|pero|para|como|estas|esta|todo)\b/gi;
const TR_EN_STOP_RE =
  /\b(the|and|you|your|that|with|this|for|from|have|will|are|not|but|what|when|who|how|about|into|they|them|their|just|life|time|people|never|always|make|know|think|because|through|every|should|would|could)\b/gi;

/**
 * Verifies a Whisper transcript is English (by reported language tag + lexical ratio).
 */
export function isEnglishTranscript({ transcript = "", detectedLanguage = "" } = {}) {
  const lang = String(detectedLanguage || "").trim().toLowerCase();
  if (lang && lang !== "en" && lang !== "english" && !lang.startsWith("en-")) {
    return false;
  }
  const clean = String(transcript || "").replace(/\[[^\]]*\]/g, " ").trim();
  if (!clean) return true;
  if (TR_NON_LATIN_RE.test(clean)) return false;
  const wordCount = clean.split(/\s+/).filter(Boolean).length;
  if (wordCount >= 6) {
    const foreignHits = (clean.match(TR_FOREIGN_STOP_RE) || []).length;
    const enHits = (clean.match(TR_EN_STOP_RE) || []).length;
    if (foreignHits >= 3 && foreignHits >= enHits) return false;
  }
  return true;
}

export async function transcribeClip(videoPath, workDir) {
  const media = await probeMedia(videoPath);
  if (!media?.hasAudio) {
    throw new Error(`Input clip has no audio stream for transcription (${path.basename(videoPath)})`);
  }
  const wavPath = path.join(workDir, "whisper-audio.wav");
  await extractAudioForWhisper(videoPath, wavPath);

  const enginePref = String(process.env.WHISPER_ENGINE || "auto").trim().toLowerCase();
  if (enginePref === "faster-whisper") {
    const fwOnly = await transcribeWithFasterWhisper(wavPath);
    if (fwOnly && fwOnly.words.length > 0) {
      console.log(`[TRANSCRIBE] Faster-Whisper extracted ${fwOnly.words.length} word timestamps.`);
      return fwOnly;
    }
  }

  if (process.env.GROQ_API_KEY?.trim() && enginePref !== "local" && enginePref !== "faster-whisper") {
    const groqResult = await transcribeWithGroqWhisper(wavPath);
    if (groqResult && groqResult.words.length > 0) {
      console.log(`[TRANSCRIBE] Groq Whisper extracted ${groqResult.words.length} word timestamps.`);
      return groqResult;
    }
  }

  const fwFallback = await transcribeWithFasterWhisper(wavPath);
  if (fwFallback && fwFallback.words.length > 0) {
    console.log(`[TRANSCRIBE] Faster-Whisper extracted ${fwFallback.words.length} word timestamps.`);
    return fwFallback;
  }

  const { whisperFolder, model } = await ensureWhisperReady();

  let whisperCppOutput;
  try {
    whisperCppOutput = await transcribe({
      inputPath: wavPath,
      whisperPath: whisperFolder,
      whisperCppVersion: WHISPER_CPP_VERSION,
      model,
      tokenLevelTimestamps: true,
      tokensPerItem: 1,
    });
  } catch (err) {
    if (!/unknown argument:\s*--dtw/i.test(String(err?.message || ""))) {
      throw err;
    }
    console.warn("[TRANSCRIBE] Cached whisper.cpp binary lacks --dtw; retrying with tokenLevelTimestamps=false.");
    whisperCppOutput = await transcribe({
      inputPath: wavPath,
      whisperPath: whisperFolder,
      whisperCppVersion: WHISPER_CPP_VERSION,
      model,
      tokenLevelTimestamps: false,
      tokensPerItem: 1,
    });
  }

  const { captions } = toCaptions({ whisperCppOutput });

  let rawCaptionCount = 0;
  let musicTagCount = 0;
  const words = [];
  for (const item of captions) {
    const originalText = String(item.text || "");
    if (originalText.trim()) {
      rawCaptionCount++;
      if (
        /\[.*?(music|upbeat|song|singing|instrumental|applause|cheering|laughter|beat).*?\]|♪/i.test(
          originalText
        )
      ) {
        musicTagCount++;
      }
    }
    const raw = originalText.replace(/\[.*?\]/g, "");
    const startsNewWord = /^\s/.test(raw);
    const trimmed = raw.trim();
    if (!trimmed || trimmed === "-") continue;

    // Merge Whisper subword fragments (e.g. "B" + "itch", "let" + "'s", "Che" + "t")
    if (!startsNewWord && words.length > 0) {
      const prev = words[words.length - 1];
      prev.endMs = Math.max(prev.endMs, item.endMs);
      if (/^[.,;:]+$/.test(trimmed)) {
        continue;
      }
      if (/^[!?]+$/.test(trimmed)) {
        prev.text = `${prev.text}${trimmed}`;
        continue;
      }
      prev.text = `${prev.text}${trimmed}`;
      continue;
    }

    const parts = trimmed.split(/\s+/).filter(Boolean);
    if (parts.length === 1) {
      const cleanToken = parts[0].replace(/[.,]+$/g, "");
      if (!cleanToken || cleanToken === "-") continue;
      words.push({
        text: cleanToken,
        startMs: item.startMs,
        endMs: Math.max(item.startMs + 120, item.endMs),
      });
    } else {
      const span = Math.max(180, item.endMs - item.startMs);
      const step = Math.floor(span / parts.length);
      parts.forEach((p, idx) => {
        const cleanToken = p.replace(/[.,]+$/g, "");
        if (!cleanToken || cleanToken === "-") return;
        words.push({
          text: cleanToken,
          startMs: item.startMs + idx * step,
          endMs:
            idx === parts.length - 1
              ? item.endMs
              : item.startMs + (idx + 1) * step,
        });
      });
    }
  }

  for (const w of words) {
    w.text = w.text.replace(/[.,]+$/g, "");
  }
  const cleanWords = words.filter((w) => w.text.length > 0);

  return {
    words: cleanWords,
    fullTranscript: cleanWords.map((w) => w.text).join(" "),
    rawCaptionCount,
    musicTagCount,
  };
}
