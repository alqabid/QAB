import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { PATHS, commandExists, edgeTtsCmd, ffmpegPath, runCommand } from "./env.mjs";
import { prepareNarrationForSpeech } from "./speech-normalizer.mjs";

const DOC_US_EDGE_VOICES = [
  "en-US-AndrewMultilingualNeural",
  "en-US-ChristopherNeural",
  "en-US-BrianMultilingualNeural",
];

async function renderEdgeTtsSingle({
  text,
  outMp3Path,
  voice,
  rate,
  pitch = "",
  audioFilter,
}) {
  const tmpEdgeMp3 = `${outMp3Path}.edge.mp3`;
  try {
    const args = [
      "--voice",
      voice,
      `--rate=${rate}`,
      ...(pitch ? [`--pitch=${pitch}`] : []),
      "--text",
      text,
      "--write-media",
      tmpEdgeMp3,
    ];
    await runCommand(edgeTtsCmd, args, { timeoutMs: 35_000 });
    if (fs.existsSync(tmpEdgeMp3) && fs.statSync(tmpEdgeMp3).size > 500) {
      try {
        await runCommand(
          ffmpegPath,
          [
            "-y",
            "-i",
            tmpEdgeMp3,
            "-af",
            audioFilter,
            "-c:a",
            "libmp3lame",
            "-b:a",
            "192k",
            "-ar",
            "48000",
            outMp3Path,
          ],
          { timeoutMs: 25_000 }
        );
        fs.rmSync(tmpEdgeMp3, { force: true });
      } catch {
        fs.copyFileSync(tmpEdgeMp3, outMp3Path);
        fs.rmSync(tmpEdgeMp3, { force: true });
      }
      if (fs.existsSync(outMp3Path) && fs.statSync(outMp3Path).size > 500) {
        return { ok: true, engine: "edge-tts", voice };
      }
    }
  } catch {
    // Allow fallback to next US voice or engine
  } finally {
    fs.rmSync(tmpEdgeMp3, { force: true });
  }
  return null;
}

async function renderKokoroSingle({ text, outMp3Path, kokoroVoice, speed, audioFilter }) {
  if (!commandExists(PATHS.venvPython)) return null;
  const kokoroScript = path.join(PATHS.automation, "scripts", "py", "kokoro_tts.py");
  if (!fs.existsSync(kokoroScript)) return null;
  const tmpWav = `${outMp3Path}.kokoro.wav`;
  try {
    const res = spawnSync(
      PATHS.venvPython,
      [kokoroScript, text, tmpWav, kokoroVoice, String(speed)],
      { cwd: PATHS.automation, encoding: "utf8", timeout: 40_000, windowsHide: true }
    );
    if (res.status === 0 && fs.existsSync(tmpWav) && fs.statSync(tmpWav).size > 2000) {
      await runCommand(
        ffmpegPath,
        [
          "-y",
          "-i",
          tmpWav,
          "-af",
          audioFilter,
          "-c:a",
          "libmp3lame",
          "-b:a",
          "192k",
          "-ar",
          "48000",
          outMp3Path,
        ],
        { timeoutMs: 25_000 }
      );
      fs.rmSync(tmpWav, { force: true });
      if (fs.existsSync(outMp3Path) && fs.statSync(outMp3Path).size > 1000) {
        return { ok: true, engine: "kokoro-82m", voice: kokoroVoice };
      }
    }
  } catch {
    // Fall back cleanly
  } finally {
    fs.rmSync(tmpWav, { force: true });
  }
  return null;
}

export async function synthesizeSpeechToMp3({
  text,
  outMp3Path,
  style = "default",
  voice = process.env.EDGE_TTS_VOICE?.trim() || "en-GB-RyanNeural",
  kokoroVoice = process.env.KOKORO_VOICE?.trim() || "am_michael",
  speed = 1.06,
  rate = "",
  pitch = "",
  normalizeSpeech = undefined,
} = {}) {
  const cleanText = String(text || "").trim();
  if (!cleanText || !outMp3Path) return { ok: false, engine: "none" };
  const resolvedOutPath = path.resolve(outMp3Path);

  fs.mkdirSync(path.dirname(resolvedOutPath), { recursive: true });
  const isDocStyle = String(style || "default").toLowerCase() === "documentary";
  const shouldNormalize = normalizeSpeech !== undefined ? Boolean(normalizeSpeech) : isDocStyle;
  const spokenText = (shouldNormalize ? prepareNarrationForSpeech(cleanText) : cleanText) || cleanText;
  const enginePref = String(process.env.TTS_ENGINE || "auto").trim().toLowerCase();

  if (isDocStyle) {
    const docRate = rate || process.env.DOC_TTS_RATE?.trim() || "-4%";
    const docPitch = pitch || process.env.DOC_TTS_PITCH?.trim() || "-2Hz";
    const docFilter =
      "highpass=f=70,equalizer=f=145:t=q:w=1.2:g=2.0,equalizer=f=4200:t=q:w=1.4:g=-1.5,acompressor=threshold=-20dB:ratio=2.0:attack=15:release=140,loudnorm=I=-16:TP=-1.5:LRA=11";
    const preferredDocVoice =
      process.env.DOC_TTS_VOICE?.trim() || (voice && voice !== "en-GB-RyanNeural" ? voice : "en-US-AndrewMultilingualNeural");
    const voiceChain = [preferredDocVoice, ...DOC_US_EDGE_VOICES].filter(
      (v, i, arr) => Boolean(v) && arr.indexOf(v) === i
    );

    if (enginePref !== "kokoro" && commandExists(edgeTtsCmd)) {
      for (const v of voiceChain) {
        const hit = await renderEdgeTtsSingle({
          text: spokenText,
          outMp3Path: resolvedOutPath,
          voice: v,
          rate: docRate,
          pitch: docPitch,
          audioFilter: docFilter,
        });
        if (hit) return hit;
      }
    }

    const kokoroFallback = await renderKokoroSingle({
      text: spokenText,
      outMp3Path: resolvedOutPath,
      kokoroVoice,
      speed: Math.min(speed || 0.94, 0.96),
      audioFilter: docFilter,
    });
    if (kokoroFallback) return kokoroFallback;

    return { ok: false, engine: "none" };
  }

  // Default Shorts / News pipeline: Kokoro-82M Neural ONNX first -> Edge-TTS fallback
  if (enginePref !== "edge") {
    const kokoroHit = await renderKokoroSingle({
      text: spokenText,
      outMp3Path: resolvedOutPath,
      kokoroVoice,
      speed,
      audioFilter: "loudnorm=I=-16:TP=-1.5:LRA=9",
    });
    if (kokoroHit) return kokoroHit;
  }

  if (commandExists(edgeTtsCmd)) {
    const edgeHit = await renderEdgeTtsSingle({
      text: spokenText,
      outMp3Path: resolvedOutPath,
      voice,
      rate: rate || "+8%",
      pitch,
      audioFilter:
        "silenceremove=start_periods=1:start_silence=0.04:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_silence=0.06:start_threshold=-45dB,areverse,highpass=f=80,acompressor=threshold=-18dB:ratio=2.8:attack=5:release=60,loudnorm=I=-15:TP=-1.5:LRA=8",
    });
    if (edgeHit) return edgeHit;
  }

  return { ok: false, engine: "none" };
}
