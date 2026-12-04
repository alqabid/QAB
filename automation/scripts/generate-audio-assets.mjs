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

async function buildBeatHype(outDir) {
  const wav = path.join(outDir, "beat-hype.tmp.wav");
  const mp3 = path.join(outDir, "beat-hype.mp3");
  const bpm = 120;
  const beatSec = 60 / bpm; // 0.5s
  const bars = 8;
  const dur = bars * 4 * beatSec; // exact 16.0s loop
  const rand = createNoiseGen(404);
  let hatState = 0;

  // F minor dark progression: F1 (43.65), Eb1 (38.89), Db1 (34.65), C1 (32.70)
  const bassNotes = [43.65, 43.65, 38.89, 34.65, 43.65, 43.65, 34.65, 32.7];

  writeStereoWav(wav, dur, (t) => {
    const barIdx = Math.floor(t / (4 * beatSec)) % bars;
    const barT = t % (4 * beatSec);
    const beatInBar = barT / beatSec; // 0..4
    const subBeat = barT % beatSec;
    const eighthT = barT % (beatSec / 2);

    // 808 kick + warm sub on beats 0 and 1.75 and 2.5
    let kickEnv = 0;
    let kickFreq = bassNotes[barIdx];
    const hitOffsets = [0, 1.5 * beatSec, 2.5 * beatSec];
    for (const h of hitOffsets) {
      const dt = barT - h;
      if (dt >= 0 && dt < 0.65) {
        const pitchDrop = 95 * Math.exp(-dt * 28);
        const kEnv = Math.min(1, dt / 0.006) * Math.exp(-dt * 4.2);
        if (kEnv > kickEnv) {
          kickEnv = kEnv;
          kickFreq = bassNotes[barIdx] + pitchDrop;
        }
      }
    }
    const subWave = Math.sin(2 * Math.PI * kickFreq * t) * kickEnv * 0.65;

    // Soft muted rim/clap tick on beats 1 and 3
    let snare = 0;
    for (const sPos of [beatSec, 3 * beatSec]) {
      const dt = barT - sPos;
      if (dt >= 0 && dt < 0.14) {
        const sEnv = Math.min(1, dt / 0.003) * Math.exp(-dt * 26);
        const body = Math.sin(2 * Math.PI * 190 * dt) * 0.35;
        snare += (body + rand() * 0.25) * sEnv;
      }
    }

    // Gentle filtered hi-hat pulse on 8th notes
    const rawNoise = rand();
    hatState = hatState * 0.3 + rawNoise * 0.7;
    const hatHp = rawNoise - hatState;
    const hatEnv = Math.min(1, eighthT / 0.002) * Math.exp(-eighthT * 42);
    const hatAccent = Math.floor(beatInBar * 2) % 2 === 0 ? 0.12 : 0.07;
    const hat = hatHp * hatEnv * hatAccent;

    // Warm subtle pad (fifth + octave, smoothly crossfaded at loop seam)
    const seamFade =
      t < 0.06 ? t / 0.06 : t > dur - 0.06 ? (dur - t) / 0.06 : 1;
    const fBase = bassNotes[barIdx] * 4; // F3 region
    const padL =
      (Math.sin(2 * Math.PI * fBase * t) * 0.11 +
        Math.sin(2 * Math.PI * fBase * 1.498 * t) * 0.07) *
      (0.75 + 0.25 * Math.sin(2 * Math.PI * (t / dur)));
    const padR =
      (Math.sin(2 * Math.PI * fBase * t + 0.3) * 0.11 +
        Math.sin(2 * Math.PI * fBase * 1.498 * t + 0.5) * 0.07) *
      (0.75 + 0.25 * Math.cos(2 * Math.PI * (t / dur)));

    const monoGroove = subWave + snare * 0.55;
    const l = softSat((monoGroove + hat * 0.8 + padL) * seamFade * 0.85);
    const r = softSat((monoGroove + hat * 1.1 + padR) * seamFade * 0.85);
    return [l, r];
  });

  await encodeMp3(wav, mp3, "lowpass=f=6500,loudnorm=I=-18:TP=-1.5:LRA=9");
  fs.unlinkSync(wav);
  return mp3;
}

async function buildBeatTension(outDir) {
  const wav = path.join(outDir, "beat-tension.tmp.wav");
  const mp3 = path.join(outDir, "beat-tension.mp3");
  const bpm = 96;
  const beatSec = 60 / bpm; // 0.625s
  const bars = 6;
  const dur = bars * 4 * beatSec; // 15.0s exact loop
  const rand = createNoiseGen(909);

  // D minor suspense bass: D1 (36.71), Bb0->Bb1 (58.27), C1 (32.70), A1 (55.0)
  const bassNotes = [36.71, 36.71, 58.27, 49.0, 36.71, 43.65];

  writeStereoWav(wav, dur, (t) => {
    const barIdx = Math.floor(t / (4 * beatSec)) % bars;
    const barT = t % (4 * beatSec);
    const subBeat = barT % beatSec;
    const sixteenth = barT % (beatSec / 4);

    // Deep muted heartbeat pulse on every beat
    const pulseEnv = Math.min(1, subBeat / 0.008) * Math.exp(-subBeat * 5.2);
    const f = bassNotes[barIdx];
    const subPulse =
      (Math.sin(2 * Math.PI * f * t) * 0.6 + Math.sin(2 * Math.PI * f * 2 * t) * 0.2) *
      pulseEnv;

    // Subtle newsroom tick on 16th steps (very soft)
    const tickEnv = Math.min(1, sixteenth / 0.001) * Math.exp(-sixteenth * 75);
    const tickTone = Math.sin(2 * Math.PI * 1350 * sixteenth) * 0.05 + rand() * 0.025;
    const tick = tickTone * tickEnv;

    // Atmospheric dark drone pad
    const seamFade =
      t < 0.08 ? t / 0.08 : t > dur - 0.08 ? (dur - t) / 0.08 : 1;
    const droneF = f * 4;
    const droneL =
      (Math.sin(2 * Math.PI * droneF * t) * 0.14 +
        Math.sin(2 * Math.PI * droneF * 1.189 * t) * 0.08) * // minor third
      (0.7 + 0.3 * Math.sin(2 * Math.PI * (t / (dur / 2))));
    const droneR =
      (Math.sin(2 * Math.PI * droneF * t + 0.4) * 0.14 +
        Math.sin(2 * Math.PI * droneF * 1.189 * t + 0.8) * 0.08) *
      (0.7 + 0.3 * Math.cos(2 * Math.PI * (t / (dur / 2))));

    const l = softSat((subPulse * 0.7 + tick * 0.8 + droneL) * seamFade * 0.85);
    const r = softSat((subPulse * 0.7 + tick * 1.1 + droneR) * seamFade * 0.85);
    return [l, r];
  });

  await encodeMp3(wav, mp3, "lowpass=f=4800,loudnorm=I=-18:TP=-1.5:LRA=8");
  fs.unlinkSync(wav);
  return mp3;
}

async function main() {
  const outDir = path.join(PATHS.automation, "public", "audio");
  fs.mkdirSync(outDir, { recursive: true });

  console.log("[AUDIO] Generating procedural copyright-free SFX and background beats...");
  const files = [
    await buildWhoosh(outDir),
    await buildBeatHype(outDir),
    await buildBeatTension(outDir),
  ];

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
