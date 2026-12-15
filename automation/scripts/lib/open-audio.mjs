import fs from "node:fs";
import path from "node:path";
import { PATHS, commandExists, ffmpegPath, runCommand } from "./env.mjs";

export const ACE_STEP_SPACES = ["ACE-Step/ACE-Step", "ACE-Music/ACE-Step"];

/**
 * Crafts a clean, copyright-safe instrumental music prompt matched to documentary mood & pacing.
 */
export function buildDocumentaryScorePrompt({
  topic = "",
  tone = "investigative",
  isMusician = false,
} = {}) {
  const t = String(tone || "investigative").toLowerCase();
  if (isMusician) {
    return `instrumental warm neo-soul hip-hop underscore, mutedRhodes piano, subtle vinyl warmth, 88 bpm, clean background documentary bed inspired by ${topic}, no vocals`;
  }
  if (t.includes("tech") || t.includes("empire")) {
    return "minimal modern atmospheric electronic documentary score, soft analog synths, deep bass pulse, crisp felt piano motif, 96 bpm, no vocals";
  }
  if (t.includes("rise")) {
    return "cinematic orchestral minimalist underscore, solo cello, soft strings, emotional piano ostinato, building tension, no vocals";
  }
  return "dark investigative journalism documentary underscore, subtle suspense pulse, warm muted piano, atmospheric strings, no vocals";
}

/**
 * Generates an original MIT-licensed AI instrumental underscore via ACE-Step on Hugging Face ZeroGPU
 * and normalizes it to 192k stereo MP3. Always fails open cleanly (returns null on Space busy/timeout).
 */
export async function generateAceStepScore({
  prompt,
  outMp3Path,
  durationSec = 60,
  seed = 42,
  timeoutMs = 50_000,
} = {}) {
  const cleanPrompt = String(prompt || "").trim();
  if (!cleanPrompt || !outMp3Path || !commandExists(PATHS.venvPython)) {
    return null;
  }
  const hfScript = path.join(PATHS.automation, "scripts", "py", "hf_studio.py");
  if (!fs.existsSync(hfScript)) return null;

  const rawOut = `${outMp3Path}.acestep.wav`;
  fs.mkdirSync(path.dirname(path.resolve(outMp3Path)), { recursive: true });

  try {
    const pyRes = await runCommand(
      PATHS.venvPython,
      [
        hfScript,
        "music",
        "--prompt",
        cleanPrompt,
        "--out",
        rawOut,
        "--duration",
        String(Math.max(20, Math.min(120, Number(durationSec) || 60))),
        "--seed",
        String(seed),
      ],
      { capture: true, timeoutMs }
    );
    const lastLine = String(pyRes?.stdout || "").trim().split(/\r?\n/).pop() || "{}";
    const parsed = JSON.parse(lastLine);
    if (!parsed?.ok || !fs.existsSync(rawOut) || fs.statSync(rawOut).size < 8000) {
      return null;
    }

    await runCommand(
      ffmpegPath,
      [
        "-y",
        "-i",
        rawOut,
        "-af",
        "loudnorm=I=-20:TP=-2.0:LRA=8",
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
    if (fs.existsSync(outMp3Path) && fs.statSync(outMp3Path).size > 8000) {
      return {
        ok: true,
        path: outMp3Path,
        engine: parsed.provider || "ace-step",
        model: parsed.model || "ACE-Step/ACE-Step-v1-3.5B",
      };
    }
  } catch {
    // Fail open cleanly so documentary falls back to curated local score
  } finally {
    try {
      if (fs.existsSync(rawOut)) fs.unlinkSync(rawOut);
    } catch {}
  }
  return null;
}
