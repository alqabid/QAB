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

async function encodeMp3(wavPath, mp3Path, filter = null, bitrate = "128k") {
  const args = ["-y", "-i", wavPath];
  if (filter) {
    args.push("-af", filter);
  }
  args.push("-c:a", "libmp3lame", "-b:a", bitrate, "-ar", String(SAMPLE_RATE), mp3Path);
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

async function buildVineBoom(outDir) {
  const wav = path.join(outDir, "vine-boom.tmp.wav");
  const mp3 = path.join(outDir, "vine-boom.mp3");
  const dur = 0.55;
  let phase = 0;

  writeStereoWav(wav, dur, (t) => {
    const p = t / dur;
    const freq = 58 - 32 * Math.min(1, p * 1.4);
    phase += (2 * Math.PI * freq) / SAMPLE_RATE;
    const punch = Math.exp(-t * 5.2);
    const click = Math.exp(-t * 90) * Math.sin(2 * Math.PI * 190 * t) * 0.35;
    const sub = softSat((Math.sin(phase) * 0.92 + Math.sin(phase * 2) * 0.18 + click) * punch * 1.15);
    return [sub, sub];
  });

  await encodeMp3(wav, mp3, "lowpass=f=220,loudnorm=I=-14:TP=-1.0:LRA=7");
  fs.unlinkSync(wav);
  return mp3;
}

async function buildPopDing(outDir) {
  const wav = path.join(outDir, "pop-ding.tmp.wav");
  const mp3 = path.join(outDir, "pop-ding.mp3");
  const dur = 0.22;

  writeStereoWav(wav, dur, (t) => {
    const p = t / dur;
    const popFreq = 440 + 620 * Math.min(1, p * 3.5);
    const pop = Math.sin(2 * Math.PI * popFreq * t) * Math.exp(-t * 28) * 0.7;
    const chime = Math.sin(2 * Math.PI * 1320 * t) * Math.exp(-t * 16) * 0.38;
    const sample = softSat((pop + chime) * 0.95);
    return [sample, sample];
  });

  await encodeMp3(wav, mp3, "highpass=f=180,loudnorm=I=-16:TP=-1.5:LRA=7");
  fs.unlinkSync(wav);
  return mp3;
}

async function buildRecordScratch(outDir) {
  const wav = path.join(outDir, "record-scratch.tmp.wav");
  const mp3 = path.join(outDir, "record-scratch.mp3");
  const dur = 0.32;
  const rand = createNoiseGen(404);
  let phase = 0;
  let lp = 0;

  writeStereoWav(wav, dur, (t) => {
    const p = t / dur;
    const sweep = Math.sin(p * Math.PI * 3.5);
    const freq = 380 + sweep * 520;
    phase += (2 * Math.PI * Math.max(120, freq)) / SAMPLE_RATE;
    const env = Math.sin(Math.PI * p) ** 0.7;
    const grain = rand() * 0.28;
    lp += 0.22 * (grain - lp);
    const tone = Math.sin(phase) * 0.55 + Math.sin(phase * 1.5) * 0.25 + lp;
    const s = softSat(tone * env * 0.85);
    return [s, s];
  });

  await encodeMp3(wav, mp3, "highpass=f=160,lowpass=f=4200,loudnorm=I=-15:TP=-1.5:LRA=8");
  fs.unlinkSync(wav);
  return mp3;
}

async function buildPaperFlip(outDir) {
  const wav = path.join(outDir, "paper-flip.tmp.wav");
  const mp3 = path.join(outDir, "paper-flip.mp3");
  const dur = 0.28;
  const rand = createNoiseGen(505);
  let lp1 = 0;
  let lp2 = 0;

  writeStereoWav(wav, dur, (t) => {
    const p = t / dur;
    const env = Math.sin(Math.PI * p) ** 1.3 * (0.65 + 0.35 * Math.sin(p * Math.PI * 5));
    const n = rand();
    lp1 += 0.28 * (n - lp1);
    lp2 += 0.14 * (lp1 - lp2);
    const paperAir = (lp1 - lp2 * 0.72) * env * 0.95;
    const thump = Math.exp(-t * 32) * Math.sin(2 * Math.PI * 145 * t) * 0.18;
    const s = softSat(paperAir + thump);
    return [s * 0.92, s];
  });

  await encodeMp3(wav, mp3, "highpass=f=240,lowpass=f=5200,loudnorm=I=-18:TP=-1.5:LRA=7");
  fs.unlinkSync(wav);
  return mp3;
}

async function buildCameraShutter(outDir) {
  const wav = path.join(outDir, "camera-shutter.tmp.wav");
  const mp3 = path.join(outDir, "camera-shutter.mp3");
  const dur = 0.18;
  const rand = createNoiseGen(606);

  writeStereoWav(wav, dur, (t) => {
    const click1 = Math.exp(-t * 140) * (Math.sin(2 * Math.PI * 980 * t) * 0.45 + rand() * 0.45);
    const dt2 = Math.max(0, t - 0.045);
    const click2 =
      t >= 0.045
        ? Math.exp(-dt2 * 130) * (Math.sin(2 * Math.PI * 1240 * dt2) * 0.35 + rand() * 0.35)
        : 0;
    const body = Math.exp(-t * 48) * Math.sin(2 * Math.PI * 165 * t) * 0.32;
    const s = softSat((click1 + click2 + body) * 0.9);
    return [s, s * 0.96];
  });

  await encodeMp3(wav, mp3, "highpass=f=120,lowpass=f=6800,loudnorm=I=-16:TP=-1.5:LRA=7");
  fs.unlinkSync(wav);
  return mp3;
}

async function buildBellChime(outDir) {
  const wav = path.join(outDir, "bell-chime.tmp.wav");
  const mp3 = path.join(outDir, "bell-chime.mp3");
  const dur = 0.65;

  writeStereoWav(wav, dur, (t) => {
    const env1 = Math.exp(-t * 6.5);
    const env2 = t >= 0.08 ? Math.exp(-(t - 0.08) * 7.2) : 0;
    const f1 = 1046.5; // C6
    const f2 = 1318.5; // E6
    const strike1 =
      (Math.sin(2 * Math.PI * f1 * t) * 0.45 +
        Math.sin(2 * Math.PI * f1 * 2 * t) * 0.16 +
        Math.sin(2 * Math.PI * f1 * 3.01 * t) * 0.06) *
      env1;
    const strike2 =
      t >= 0.08
        ? (Math.sin(2 * Math.PI * f2 * (t - 0.08)) * 0.42 +
            Math.sin(2 * Math.PI * f2 * 2 * (t - 0.08)) * 0.14) *
          env2
        : 0;
    const s = softSat((strike1 + strike2) * 0.72);
    return [s, s * 0.97];
  });

  await encodeMp3(wav, mp3, "highpass=f=220,loudnorm=I=-16:TP=-1.5:LRA=7");
  fs.unlinkSync(wav);
  return mp3;
}

async function buildMusicBed(musicDir, filename, seed, sampleLoopFn) {
  const wav = path.join(musicDir, `${filename}.tmp.wav`);
  const mp3 = path.join(musicDir, filename);
  const dur = 45.0;
  const loopLen = 5.0;
  const rand = createNoiseGen(seed);
  let state = 0;

  writeStereoWav(wav, dur, (t) => {
    const fadeIn = Math.min(1, t / 0.8);
    const fadeOut = Math.min(1, (dur - t) / 0.8);
    const masterEnv = fadeIn * fadeOut;
    const localT = t % loopLen;
    const [rawL, rawR, nextState] = sampleLoopFn(t, localT, rand, state);
    state = nextState ?? state;
    return [softSat(rawL * masterEnv), softSat(rawR * masterEnv)];
  });

  await encodeMp3(wav, mp3, "highpass=f=32,lowpass=f=8500,loudnorm=I=-18:TP=-1.5:LRA=8", "160k");
  if (fs.existsSync(wav)) fs.unlinkSync(wav);
  return mp3;
}

async function generateMusicBeds(musicDir) {
  fs.mkdirSync(musicDir, { recursive: true });
  const specs = [
    {
      // Breaking / World / Politics — tight rhythmic broadcast pulse
      file: "news-pulse-bed.mp3",
      seed: 707,
      fn: (t, localT, rand, lp) => {
        const beatPos = (t * 2) % 1; // 120 BPM
        const pulse = Math.exp(-beatPos * 7.5) * 0.42;
        const sub = Math.sin(2 * Math.PI * 65.4 * t) * pulse;
        const chordIdx = Math.floor(localT / 1.25) % 4;
        const roots = [130.81, 146.83, 164.81, 146.83];
        const freq = roots[chordIdx];
        const pad =
          (Math.sin(2 * Math.PI * freq * t) * 0.16 +
            Math.sin(2 * Math.PI * freq * 1.5 * t) * 0.1 +
            Math.sin(2 * Math.PI * freq * 2.0 * t) * 0.06) *
          (0.65 + 0.35 * Math.sin(2 * Math.PI * 0.25 * t));
        const tick = Math.exp(-((t * 4) % 1) * 32) * (rand() * 0.14);
        const nextLp = lp + 0.18 * (tick - lp);
        return [sub + pad + nextLp * 0.7, sub + pad + nextLp * 1.0, nextLp];
      },
    },
    {
      // Gen Z / Hip-Hop / Entertainment — warm dark 808 sub groove & crisp hi-hat tick
      file: "genz-culture-bed.mp3",
      seed: 808,
      fn: (t, localT, rand, lp) => {
        const beatPos = (t * 1.6) % 1; // ~96 BPM groove
        const kickEnv = Math.exp(-beatPos * 6.5);
        const barNote = [55.0, 55.0, 61.74, 49.0][Math.floor(localT / 1.25) % 4];
        const sub808 = Math.sin(2 * Math.PI * barNote * t) * kickEnv * 0.48;
        const bell =
          Math.sin(2 * Math.PI * barNote * 4 * t) *
          Math.exp(-(((t * 3.2) % 1)) * 11) *
          0.14;
        const hat = Math.exp(-(((t * 6.4) % 1)) * 38) * (rand() * 0.11);
        const nextLp = lp + 0.35 * (hat - lp);
        return [sub808 + bell + nextLp * 0.85, sub808 + bell * 1.1 + nextLp, nextLp];
      },
    },
    {
      // Sports — energetic driving 136 BPM tempo & stadium brass chord swell
      file: "sports-hype-bed.mp3",
      seed: 909,
      fn: (t, localT, rand, lp) => {
        const beatPos = (t * 2.266) % 1; // 136 BPM
        const drive = Math.exp(-beatPos * 6.0) * 0.46;
        const kick = Math.sin(2 * Math.PI * (72 - 22 * Math.min(1, beatPos * 4)) * t) * drive;
        const roots = [110.0, 130.81, 146.83, 164.81];
        const f = roots[Math.floor(localT / 1.25) % 4];
        const chord =
          Math.sin(2 * Math.PI * f * t) * 0.17 +
          Math.sin(2 * Math.PI * f * 1.25 * t) * 0.12 +
          Math.sin(2 * Math.PI * f * 1.5 * t) * 0.11;
        const snare = Math.exp(-(((t * 2.266 + 0.5) % 1)) * 18) * (rand() * 0.15);
        const nextLp = lp + 0.25 * (snare - lp);
        return [kick + chord + nextLp, kick + chord * 0.95 + nextLp * 0.85, nextLp];
      },
    },
    {
      // Tech & Viral — futuristic synth arpeggio pulse
      file: "tech-viral-bed.mp3",
      seed: 1010,
      fn: (t, _localT, _rand, lp) => {
        const step = Math.floor(t * 4) % 8; // 16th-ish arp
        const arpNotes = [220, 261.63, 329.63, 392, 440, 392, 329.63, 261.63];
        const f = arpNotes[step];
        const stepEnv = Math.exp(-(((t * 4) % 1)) * 7.0) * 0.18;
        const arp = Math.sin(2 * Math.PI * f * t) * stepEnv;
        const sub = Math.sin(2 * Math.PI * 55 * t) * (0.28 + 0.1 * Math.sin(2 * Math.PI * 1.0 * t));
        const shimmer = Math.sin(2 * Math.PI * f * 1.5 * t) * stepEnv * 0.35;
        const nextLp = lp + 0.15 * (arp - lp);
        return [sub + nextLp + shimmer * 0.6, sub + nextLp * 0.85 + shimmer, nextLp];
      },
    },
    {
      // Deep Brief / Campus / Cinema — atmospheric minor pad & subtle heartbeat
      file: "cinema-drama-bed.mp3",
      seed: 1111,
      fn: (t, localT, _rand, lp) => {
        const roots = [98.0, 110.0, 87.31, 98.0];
        const f = roots[Math.floor(localT / 1.25) % 4];
        const swell = 0.55 + 0.45 * Math.sin(2 * Math.PI * 0.2 * t);
        const pad =
          (Math.sin(2 * Math.PI * f * t) * 0.22 +
            Math.sin(2 * Math.PI * f * 1.189 * t) * 0.14 +
            Math.sin(2 * Math.PI * f * 1.498 * t) * 0.11) *
          swell;
        const heart = Math.exp(-(((t * 1.1) % 1)) * 9.0) * Math.sin(2 * Math.PI * 52 * t) * 0.32;
        const nextLp = lp + 0.1 * (pad - lp);
        return [nextLp + heart, nextLp * 1.05 + heart, nextLp];
      },
    },
    {
      // Documentary Noir Felt Piano — slow minor 9th felt-piano voicings + soft warm cello sub
      file: "doc-noir-piano.mp3",
      seed: 2021,
      fn: (t, _localT, _rand, lp) => {
        const barSec = 3.75;
        const barIdx = Math.floor(t / barSec) % 4;
        const barT = t % barSec;
        const chords = [
          [130.81, 155.56, 196.0, 233.08, 293.66], // Cm9
          [103.83, 130.81, 155.56, 196.0, 233.08], // Abmaj9
          [87.31, 103.83, 130.81, 155.56, 196.0],  // Fm9
          [98.0, 116.54, 146.83, 174.61, 220.0],   // Gm9
        ];
        const notes = chords[barIdx];
        let piano = 0;
        for (let i = 0; i < notes.length; i++) {
          const hitT = barT - i * 0.18;
          if (hitT >= 0) {
            const env = (1 - Math.exp(-hitT * 28)) * Math.exp(-hitT * 0.95);
            piano += (Math.sin(2 * Math.PI * notes[i] * t) * 0.11 + Math.sin(2 * Math.PI * notes[i] * 2 * t) * 0.018) * env;
          }
        }
        const subCello = Math.sin(2 * Math.PI * (notes[0] * 0.5) * t) * (0.12 + 0.04 * Math.sin(2 * Math.PI * 0.133 * t));
        const warm = lp + 0.08 * (piano - lp);
        return [warm + subCello, warm * 0.94 + piano * 0.12 + subCello, warm];
      },
    },
    {
      // Warm Biography — gentle major7/add9 Rhodes keys + airy warm pad
      file: "doc-warm-biography.mp3",
      seed: 2022,
      fn: (t, _localT, _rand, lp) => {
        const barSec = 3.75;
        const barIdx = Math.floor(t / barSec) % 4;
        const barT = t % barSec;
        const chords = [
          [146.83, 185.0, 220.0, 277.18, 329.63],  // Dmaj9
          [123.47, 146.83, 185.0, 220.0, 277.18],  // Bm9
          [98.0, 123.47, 146.83, 185.0, 220.0],    // Gmaj9
          [110.0, 138.59, 164.81, 196.0, 246.94],  // Aadd9/sus
        ];
        const notes = chords[barIdx];
        let keys = 0;
        for (let i = 0; i < notes.length; i++) {
          const hitT = barT - i * 0.11;
          if (hitT >= 0) {
            const env = (1 - Math.exp(-hitT * 22)) * Math.exp(-hitT * 0.72);
            keys += Math.sin(2 * Math.PI * notes[i] * t) * 0.095 * env;
          }
        }
        const air = Math.sin(2 * Math.PI * notes[0] * t) * 0.08 + Math.sin(2 * Math.PI * notes[2] * t) * 0.04;
        const warm = lp + 0.09 * (keys - lp);
        return [warm + air * 0.9, warm * 1.04 + air, warm];
      },
    },
    {
      // Tech Empire Ambient — deep analog pad + subtle muted sonar breath
      file: "doc-tech-ambient.mp3",
      seed: 2023,
      fn: (t, _localT, _rand, lp) => {
        const chordIdx = Math.floor(t / 5.0) % 3;
        const roots = [65.41, 73.42, 58.27]; // C2, D2, Bb1
        const r = roots[chordIdx];
        const breath = 0.5 + 0.5 * Math.sin(2 * Math.PI * 0.1 * t);
        const pad =
          (Math.sin(2 * Math.PI * r * t) * 0.24 +
            Math.sin(2 * Math.PI * r * 2 * t) * 0.14 +
            Math.sin(2 * Math.PI * r * 3 * t) * 0.07 +
            Math.sin(2 * Math.PI * r * 4.5 * t) * 0.04 * breath);
        const sonarPos = t % 2.5;
        const sonar = Math.sin(2 * Math.PI * r * 6 * t) * Math.exp(-sonarPos * 2.2) * 0.055;
        const nextLp = lp + 0.06 * (pad + sonar - lp);
        return [nextLp, nextLp * 0.96 + sonar * 0.4, nextLp];
      },
    },
    {
      // Rise & Fall Tension — slow warm low string swell + quiet pulse
      file: "doc-rise-tension.mp3",
      seed: 2024,
      fn: (t, _localT, _rand, lp) => {
        const barIdx = Math.floor(t / 3.75) % 4;
        const roots = [82.41, 92.5, 73.42, 82.41]; // E2, F#2, D2, E2
        const f = roots[barIdx];
        const swell = 0.6 + 0.4 * Math.sin(2 * Math.PI * (1 / 7.5) * t);
        const cello =
          (Math.sin(2 * Math.PI * f * t) * 0.22 +
            Math.sin(2 * Math.PI * f * 1.498 * t) * 0.13 +
            Math.sin(2 * Math.PI * f * 2.0 * t) * 0.08 +
            Math.sin(2 * Math.PI * f * 2.378 * t) * 0.05) *
          swell;
        const pulsePos = t % 1.875;
        const softThump = Math.sin(2 * Math.PI * 55 * t) * Math.exp(-pulsePos * 5.2) * 0.16;
        const nextLp = lp + 0.075 * (cello - lp);
        return [nextLp + softThump, nextLp * 1.04 + softThump, nextLp];
      },
    },
    {
      // Musician / Culture Soul Lo-Fi — silky Rhodes minor11 chords + warm dusty air
      file: "doc-soul-lofi.mp3",
      seed: 2025,
      fn: (t, _localT, rand, lp) => {
        const barSec = 3.75;
        const barIdx = Math.floor(t / barSec) % 4;
        const barT = t % barSec;
        const chords = [
          [110.0, 164.81, 196.0, 246.94, 293.66], // Am11
          [87.31, 130.81, 164.81, 196.0, 246.94], // Fmaj9
          [98.0, 146.83, 174.61, 220.0, 261.63],  // Gm11
          [130.81, 164.81, 196.0, 246.94, 293.66],// Cmaj9
        ];
        const notes = chords[barIdx];
        const barEnv = (1 - Math.exp(-barT * 10)) * Math.exp(-barT * 0.55);
        let rhodes = 0;
        for (let i = 0; i < notes.length; i++) {
          const flutter = 1 + 0.0018 * Math.sin(2 * Math.PI * 1.8 * t);
          rhodes += Math.sin(2 * Math.PI * notes[i] * flutter * t) * 0.085;
        }
        const sub = Math.sin(2 * Math.PI * (notes[0] * 0.5) * t) * 0.14 * barEnv;
        const dust = rand() * 0.009;
        const nextLp = lp + 0.085 * (rhodes * barEnv + dust - lp);
        return [nextLp + sub, nextLp * 0.95 + dust * 0.5 + sub, nextLp];
      },
    },
  ];

  const outFiles = [];
  for (const spec of specs) {
    outFiles.push(await buildMusicBed(musicDir, spec.file, spec.seed, spec.fn));
  }
  return outFiles;
}

async function main() {
  const outDir = path.join(PATHS.automation, "public", "audio");
  const musicDir = path.join(outDir, "music");
  fs.mkdirSync(outDir, { recursive: true });
  fs.mkdirSync(musicDir, { recursive: true });

  console.log("[AUDIO] Generating SFX pack (whoosh, vine-boom, pop-ding, record-scratch)...");
  const sfxFiles = [
    await buildWhoosh(outDir),
    await buildVineBoom(outDir),
    await buildPopDing(outDir),
    await buildRecordScratch(outDir),
    await buildPaperFlip(outDir),
    await buildCameraShutter(outDir),
    await buildBellChime(outDir),
  ];

  console.log("[AUDIO] Generating 5 mood-matched broadcast music beds...");
  const musicFiles = await generateMusicBeds(musicDir);

  for (const f of [...sfxFiles, ...musicFiles]) {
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
