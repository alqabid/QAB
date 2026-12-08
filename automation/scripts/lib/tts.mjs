import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { PATHS, commandExists, edgeTtsCmd, ffmpegPath, runCommand } from "./env.mjs";

export async function synthesizeSpeechToMp3({
  text,
  outMp3Path,
  voice = process.env.EDGE_TTS_VOICE?.trim() || "en-GB-RyanNeural",
  kokoroVoice = process.env.KOKORO_VOICE?.trim() || "am_michael",
  speed = 1.06,
}) {
  const cleanText = String(text || "").trim();
  if (!cleanText) return { ok: false, engine: "none" };

  fs.mkdirSync(path.dirname(outMp3Path), { recursive: true });
  const enginePref = String(process.env.TTS_ENGINE || "auto").trim().toLowerCase();

  // 1. Try Kokoro-82M Neural ONNX TTS first when available in .venv
  if (enginePref !== "edge" && commandExists(PATHS.venvPython)) {
    const kokoroScript = path.join(PATHS.automation, "scripts", "py", "kokoro_tts.py");
    const tmpWav = `${outMp3Path}.kokoro.wav`;
    try {
      if (fs.existsSync(kokoroScript)) {
        const res = spawnSync(
          PATHS.venvPython,
          [kokoroScript, cleanText, tmpWav, kokoroVoice, String(speed)],
          { cwd: PATHS.automation, encoding: "utf8", timeout: 40_000, windowsHide: true }
        );
        if (res.status === 0 && fs.existsSync(tmpWav) && fs.statSync(tmpWav).size > 2000) {
          await runCommand(ffmpegPath, [
            "-y",
            "-i",
            tmpWav,
            "-af",
            "loudnorm=I=-16:TP=-1.5:LRA=9",
            "-c:a",
            "libmp3lame",
            "-b:a",
            "192k",
            "-ar",
            "48000",
            outMp3Path,
          ]);
          fs.rmSync(tmpWav, { force: true });
          if (fs.existsSync(outMp3Path) && fs.statSync(outMp3Path).size > 1000) {
            return { ok: true, engine: "kokoro-82m", voice: kokoroVoice };
          }
        }
      }
    } catch {
      // Fall back cleanly to edge-tts
    } finally {
      fs.rmSync(tmpWav, { force: true });
    }
  }

  // 2. Reliable Edge TTS + studio vocal mastering fallback
  if (commandExists(edgeTtsCmd)) {
    const tmpEdgeMp3 = `${outMp3Path}.edge.mp3`;
    try {
      await runCommand(edgeTtsCmd, [
        "--voice",
        voice,
        "--rate=+8%",
        "--text",
        cleanText,
        "--write-media",
        tmpEdgeMp3,
      ]);
      if (fs.existsSync(tmpEdgeMp3) && fs.statSync(tmpEdgeMp3).size > 500) {
        try {
          await runCommand(ffmpegPath, [
            "-y",
            "-i",
            tmpEdgeMp3,
            "-af",
            "silenceremove=start_periods=1:start_silence=0.04:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_silence=0.06:start_threshold=-45dB,areverse,highpass=f=80,acompressor=threshold=-18dB:ratio=2.8:attack=5:release=60,loudnorm=I=-15:TP=-1.5:LRA=8",
            "-c:a",
            "libmp3lame",
            "-b:a",
            "192k",
            "-ar",
            "48000",
            outMp3Path,
          ]);
          fs.rmSync(tmpEdgeMp3, { force: true });
        } catch {
          fs.copyFileSync(tmpEdgeMp3, outMp3Path);
          fs.rmSync(tmpEdgeMp3, { force: true });
        }
        if (fs.existsSync(outMp3Path) && fs.statSync(outMp3Path).size > 500) {
          return { ok: true, engine: "edge-tts", voice };
        }
      }
    } finally {
      fs.rmSync(tmpEdgeMp3, { force: true });
    }
  }

  return { ok: false, engine: "none" };
}
