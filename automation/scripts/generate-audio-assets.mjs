import fs from "node:fs";
import path from "node:path";
import { PATHS, ffmpegPath, probeMedia, runCommand } from "./lib/env.mjs";

const SAMPLE_RATE = 48000;
const CHANNELS = 2;

function writeStereoWav(filePath, durationSec, sampleFn) {
  const numFrames = Math.floor(durationSec * SAMPLE_RATE);
  const dataSize = numFrames * CHANNELS * 2;
  const buf = Buffer.alloc(44 + dataSize);

  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write("WAVE", 8);
  buf.write("fmt ", 12);
  buf.writeUInt32LE(16, 16); // PCM
  buf.writeUInt16LE(1, 20); // PCM format
  buf.writeUInt16LE(CHANNELS, 22);
  buf.writeUInt32LE(SAMPLE_RATE, 24);
  buf.writeUInt32LE(SAMPLE_RATE * CHANNELS * 2, 28);
  buf.writeUInt16LE(CHANNELS * 2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(dataSize, 40);

  for (let i = 0; i < numFrames; i++) {
    const t = i / SAMPLE_RATE;
    const [l, r] = sampleFn(t, i, numFrames);
    const clampedL = Math.max(-0.98, Math.min(0.98, l));
    const clampedR = Math.max(-0.98, Math.min(0.98, r));
    const offset = 44 + i * 4;
    buf.writeInt16LE(Math.round(clampedL * 32767), offset);
    buf.writeInt16LE(Math.round(clampedR * 32767), offset + 2);
  }

  fs.writeFileSync(filePath, buf);
}

// Deterministic PRNG for clean repeatable procedural textures
function createNoiseGen(seed = 1337) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return (s / 0xffffffff) * 2 - 1;
  };
}

function softSat(x) {
  return Math.tanh(x);
}

async function encodeMp3(wavPath, mp3Path, filter = null) {
  const args = ["-y", "-i", wavPath];
  if (filter) {
    args.push("-af", filter);
  }
  args.push("-c:a", "libmp3lame", "-b:a", "128k", "-ar", String(SAMPLE_RATE), mp3Path);
  await runCommand(ffmpegPath, args, { capture: true });
}

async function buildWhoosh(outDir) {
  const wav = path.join(outDir, "whoosh.tmp.wav");
  const mp3 = path.join(outDir, "whoosh.mp3");
  const dur = 0.38;
  const randL = createNoiseGen(101);
  const randR = createNoiseGen(202);

  // Simple 1-pole resonant-like sweep state
  let lpL = 0;
  let lpR = 0;
  let prevLpL = 0;
  let prevLpR = 0;

  writeStereoWav(wav, dur, (t) => {
    const p = t / dur; // 0..1
    const env = Math.sin(Math.PI * p) ** 1.6;
    // Sweep center frequency 200 -> 1400 -> 300
    const freq = p < 0.45 ? 200 + (p / 0.45) * 1200 : 1400 - ((p - 0.45) / 0.55) * 1100;
    const alpha = Math.min(0.85, (2 * Math.PI * freq) / SAMPLE_RATE);

    const nL = randL();
    const nR = randR();
    lpL += alpha * (nL - lpL);
    lpR += alpha * (nR - lpR);
    // Warm sub air thump in center
    const sub = Math.sin(2 * Math.PI * (65 - 25 * p) * t) * Math.exp(-Math.pow((p - 0.42) * 5, 2)) * 0.25;

    // Gentle band-limited air
    const hpL = lpL - prevLpL * 0.6;
    const hpR = lpR - prevLpR * 0.6;
    prevLpL = lpL;
    prevLpR = lpR;

    const l = softSat((hpL * 0.85 + sub) * env * 0.9);
    const r = softSat((hpR * 0.85 + sub) * env * 0.9);
    return [l, r];
  });

  await encodeMp3(wav, mp3, "highpass=f=80,lowpass=f=3200,loudnorm=I=-16:TP=-1.5:LRA=9");
  fs.unlinkSync(wav);
  return mp3;
}

async function main() {
  const outDir = path.join(PATHS.automation, "public", "audio");
  fs.mkdirSync(outDir, { recursive: true });

  console.log("[AUDIO] Generating transition SFX (clean whoosh only)...");
  const files = [await buildWhoosh(outDir)];

  for (const f of files) {
    const info = await probeMedia(f);
    const sizeKb = (fs.statSync(f).size / 1024).toFixed(1);
    console.log(
      `[AUDIO] Ready: ${path.relative(PATHS.workspace, f)} (${info.durationSec.toFixed(2)}s, ${sizeKb} KB, hasAudio=${info.hasAudio})`
    );
  }
}

main().catch((err) => {
  console.error("[AUDIO] Failed:", err);
  process.exit(1);
});
