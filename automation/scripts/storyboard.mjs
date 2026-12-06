import fs from "node:fs";
import path from "node:path";
import { renderMedia, selectComposition } from "@remotion/renderer";
import { PATHS, ffmpegPath, probeMedia, runCommand, toKebab, tokens } from "./lib/env.mjs";
import { synthesizeSpeechToMp3 } from "./lib/tts.mjs";
import { removeBackgroundToPng } from "./lib/cutout.mjs";
import {
  animatePortraitWithHfSpace,
  generateCartoonCharacterSprite,
  generateFreeAiImage,
} from "./lib/free-image.mjs";
import { getBundleUrl } from "./render-short.mjs";
import { checkYouTubeAuthFiles, uploadShortToYouTube } from "./upload-youtube.mjs";

const STORYBOARDS_PATH = path.join(PATHS.root || PATHS.workspace, "_queue", "storyboards.json");
const CHARACTERS_PATH = path.join(PATHS.root || PATHS.workspace, "_queue", "characters.json");
const FPS = 30;

const KOKORO_TO_EDGE_VOICE = {
  am_michael: "en-US-GuyNeural",
  am_adam: "en-US-AndrewNeural",
  af_heart: "en-US-JennyNeural",
  af_bella: "en-US-AriaNeural",
  bm_george: "en-GB-RyanNeural",
};

function readJsonSafe(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch {
    return fallback;
  }
}

function buildDemoStoryboard() {
  return {
    id: "demo-storyboard-1",
    title: "When Your Best Friend Buys AI",
    style: "saturday-2d",
    useHfMotion: false,
    characters: [
      {
        id: "char-alex",
        name: "Alex",
        visualPrompt: "expressive young creator in dark purple hoodie with curly hair",
        voice: "am_michael",
        accentColor: "#FACC15",
        traits: {
          species: "human",
          skinTone: "#C68642",
          hairStyle: "curly-top",
          hairColor: "#18181B",
          facialHair: "goatee",
          glasses: "none",
          headphones: false,
          chain: false,
          outfitStyle: "hoodie",
          shirtColor: "#4C1D95",
          shirtAccent: "#FACC15",
          build: "athletic",
        },
      },
      {
        id: "char-sam",
        name: "Sam",
        visualPrompt: "smug friend wearing bomber jacket and sunglasses",
        voice: "am_adam",
        accentColor: "#38BDF8",
        traits: {
          species: "human",
          skinTone: "#E6BC98",
          hairStyle: "spiky",
          hairColor: "#18181B",
          facialHair: "stubble",
          glasses: "shades",
          headphones: false,
          chain: true,
          outfitStyle: "jacket",
          shirtColor: "#0F172A",
          shirtAccent: "#38BDF8",
          build: "athletic",
        },
      },
    ],
    scenes: [
      {
        id: "scene-1",
        speakerName: "Alex",
        dialogue: "Bro why is there a robot making breakfast in our kitchen?",
        visualPrompt: "bright modern apartment kitchen at morning sunlight, animated show background",
        emotion: "shocked",
        gesture: "shrug",
        motion: "zoom-in",
        transition: "slide",
        sfx: "whoosh",
      },
      {
        id: "scene-2",
        speakerName: "Sam",
        dialogue: "Relax, I automated the pancakes with zero budget.",
        visualPrompt: "futuristic toaster and coffee counter glowing cyan inside modern kitchen",
        emotion: "smug",
        gesture: "point",
        motion: "pan-left",
        transition: "wipe",
        sfx: "pop",
      },
      {
        id: "scene-3",
        speakerName: "Alex",
        dialogue: "That smoke alarm just tweeted my location!",
        visualPrompt: "dramatic cartoon kitchen filled with comedic clouds and flashing red light",
        emotion: "screaming",
        gesture: "hands-up",
        motion: "dramatic-push",
        transition: "clock-wipe",
        sfx: "boom",
      },
      {
        id: "scene-4",
        speakerName: "Sam",
        dialogue: "Okay maybe breakfast is takeout today.",
        visualPrompt: "sunny city street outside a diner, animated show aesthetic",
        emotion: "laughing",
        gesture: "peace",
        motion: "zoom-out",
        transition: "none",
        sfx: "pop",
      },
    ],
  };
}

function buildTimedCaptionsForScene(dialogue, durationSec) {
  const words = String(dialogue || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return [];

  const totalMs = Math.max(800, Math.round(durationSec * 1000));
  const pages = [];
  const chunkSize = 5;
  const slotMs = totalMs / words.length;

  for (let i = 0; i < words.length; i += chunkSize) {
    const slice = words.slice(i, i + chunkSize);
    const startMs = Math.round(i * slotMs);
    const endMs = Math.round(Math.min(totalMs, (i + slice.length) * slotMs + 60));
    pages.push({
      startMs,
      endMs,
      words: slice.map((w, j) => {
        const wIdx = i + j;
        const wStart = Math.round(wIdx * slotMs);
        const wEnd = Math.round(Math.min(totalMs, (wIdx + 1) * slotMs));
        return {
          text: w,
          startMs: wStart,
          endMs: wEnd,
          emphasis: /!|\?/.test(w) ? "volt" : "normal",
        };
      }),
    });
  }
  return pages;
}

function computeOverlapTotalFrames(scenes) {
  let total = 0;
  let overlap = 0;
  for (let i = 0; i < scenes.length; i++) {
    const dur = Math.max(36, Math.round(scenes[i].durationInFrames || 90));
    total += dur;
    if (i < scenes.length - 1 && scenes[i].transition !== "none") {
      const nextDur = Math.max(36, Math.round(scenes[i + 1].durationInFrames || 90));
      const tDur = Math.max(
        0,
        Math.min(18, Math.floor(Math.min(dur, nextDur) * 0.3), Math.round(scenes[i].transitionFrames || 12))
      );
      overlap += tDur;
    }
  }
  return Math.max(36, total - overlap);
}

async function main() {
  const argv = process.argv.slice(2);
  const isDemo = argv.includes("--demo");
  const isDry = argv.includes("--dry-run") || isDemo;
  const idArg = argv.find((a) => a.startsWith("--storyboard-id="))?.split("=")[1] || process.env.STORYBOARD_ID || "";

  const db = readJsonSafe(STORYBOARDS_PATH, { storyboards: [] });
  const charsDb = readJsonSafe(CHARACTERS_PATH, { characters: [] });
  const savedChars = Array.isArray(charsDb?.characters) ? charsDb.characters : [];

  let sb = null;
  if (isDemo) {
    sb = buildDemoStoryboard();
  } else if (idArg) {
    sb = (db.storyboards || []).find((x) => x.id === idArg) || null;
  } else {
    sb = (db.storyboards || []).find((x) => x.status === "queued" || x.status === "draft") || db.storyboards?.[0] || null;
  }

  if (!sb || !Array.isArray(sb.scenes) || sb.scenes.length === 0) {
    throw new Error("No storyboard with scenes found to render. Create one in Storyboard Studio or run --demo.");
  }

  const projectId = `${new Date().toISOString().slice(0, 10)}_${toKebab(sb.title || sb.id || "storyboard").slice(0, 36)}-${isDemo ? "demo" : "sb"}`;
  const workDir = path.join(PATHS.automation, ".tmp-autopilot", projectId);
  fs.mkdirSync(workDir, { recursive: true });

  console.log(`[STORYBOARD] Producing "${sb.title || sb.id}" (${sb.scenes.length} scene(s), demo=${isDemo})...`);

  const characters = Array.isArray(sb.characters) ? sb.characters : [];
  const charSpriteCache = new Map();
  const renderedScenes = [];
  const mediaFiles = {};

  for (let i = 0; i < sb.scenes.length; i++) {
    const rawScene = sb.scenes[i];
    const sceneKey = `scene-${i + 1}`;
    const speakerName = String(rawScene.speakerName || characters[0]?.name || "Narrator").trim();
    const charDef =
      characters.find((c) => c.name?.toLowerCase() === speakerName.toLowerCase()) ||
      savedChars.find((c) => c.name?.toLowerCase() === speakerName.toLowerCase()) ||
      characters[i % Math.max(1, characters.length)] || {
        name: speakerName,
        visualPrompt: "expressive cartoon host",
        voice: "am_michael",
      };

    const kokoroVoice = charDef.voice || process.env.KOKORO_VOICE || "am_michael";
    const edgeVoice = KOKORO_TO_EDGE_VOICE[kokoroVoice] || process.env.EDGE_TTS_VOICE || "en-GB-RyanNeural";

    // 1. Synthesize scene neural voiceover MP3
    const voAbs = path.join(workDir, `${sceneKey}.mp3`);
    const synth = await synthesizeSpeechToMp3({
      text: rawScene.dialogue || "Wait until you see what happened next!",
      outMp3Path: voAbs,
      voice: edgeVoice,
      kokoroVoice,
      speed: 1.05,
    });

    let durSec = Math.max(2.0, String(rawScene.dialogue || "").split(/\s+/).length / 2.6 + 0.6);
    let audioRel;
    if (synth.ok && fs.existsSync(voAbs)) {
      const info = await probeMedia(voAbs);
      if (info.durationSec > 0.4) durSec = info.durationSec + 0.32;
      mediaFiles[`${sceneKey}.mp3`] = voAbs;
      audioRel = `work/${projectId}/${sceneKey}.mp3`;
    }
    const durationInFrames = Math.max(48, Math.round(durSec * FPS));
    const captions = buildTimedCaptionsForScene(rawScene.dialogue, durSec);

    // 2. Generate or load illustrated scene background + character cutout (non-demo runs use free AI providers)
    let bgRel;
    let spriteRel;
    let videoRel;

    if (!isDemo) {
      const bgAbs = path.join(workDir, `${sceneKey}-bg.png`);
      const bgPrompt = `Vertical 9:16 rich illustrated cartoon scene (${sb.style || "2D animated show"}): ${
        rawScene.visualPrompt || "stylized bright indoor set"
      }. Clean depth, vibrant color palette, ZERO people, ZERO characters, ZERO text.`;
      const bgHit = await generateFreeAiImage({
        prompt: bgPrompt,
        outPath: bgAbs,
        width: 768,
        height: 1344,
        seed: 200 + i * 11,
      });
      if (bgHit?.path) {
        mediaFiles[`${sceneKey}-bg.png`] = bgAbs;
        bgRel = `work/${projectId}/${sceneKey}-bg.png`;
      }

      const cacheKey = speakerName.toLowerCase();
      if (!charSpriteCache.has(cacheKey)) {
        const spriteAbs = path.join(workDir, `char-${toKebab(speakerName) || i}.png`);
        let gotSprite = false;

        if (charDef.imageUrl) {
          try {
            const tmpRef = path.join(workDir, `custom-${i}.png`);
            if (charDef.imageUrl.startsWith("http")) {
              const r = await fetch(charDef.imageUrl);
              if (r.ok) fs.writeFileSync(tmpRef, Buffer.from(await r.arrayBuffer()));
            } else {
              const pLocal = path.isAbsolute(charDef.imageUrl)
                ? charDef.imageUrl
                : path.join(PATHS.workspace, charDef.imageUrl);
              if (fs.existsSync(pLocal)) fs.copyFileSync(pLocal, tmpRef);
            }
            if (fs.existsSync(tmpRef)) {
              const cut = await removeBackgroundToPng(tmpRef, spriteAbs);
              if (cut.ok) gotSprite = true;
            }
          } catch {}
        }

        if (!gotSprite) {
          const sp = await generateCartoonCharacterSprite({
            prompt: `${sb.style || "2D adult TV cartoon"} character design: ${
              charDef.visualPrompt || speakerName
            }, expressive ${rawScene.emotion || "talking"} face`,
            outPath: spriteAbs,
            seed: 310 + i * 13,
          });
          if (sp?.path) gotSprite = true;
        }
        charSpriteCache.set(cacheKey, gotSprite ? spriteAbs : null);
      }

      const cachedSprite = charSpriteCache.get(cacheKey);
      if (cachedSprite && fs.existsSync(cachedSprite)) {
        const fname = `${sceneKey}-char.png`;
        mediaFiles[fname] = cachedSprite;
        spriteRel = `work/${projectId}/${fname}`;

        if (sb.useHfMotion || process.env.ENABLE_HF_ANIMATION === "true") {
          const animAbs = path.join(workDir, `${sceneKey}-anim.mp4`);
          const wavAbs = path.join(workDir, `${sceneKey}-drv.wav`);
          if (synth.ok && fs.existsSync(voAbs)) {
            await runCommand(ffmpegPath, ["-y", "-i", voAbs, "-ar", "16000", "-ac", "1", wavAbs]);
            const animHit = animatePortraitWithHfSpace({
              imagePath: cachedSprite,
              audioPath: wavAbs,
              outPath: animAbs,
            });
            if (animHit?.path) {
              mediaFiles[`${sceneKey}-anim.mp4`] = animAbs;
              videoRel = `work/${projectId}/${sceneKey}-anim.mp4`;
            }
          }
        }
      }
    }

    renderedScenes.push({
      id: rawScene.id || sceneKey,
      speakerName,
      dialogue: rawScene.dialogue || "",
      visualPrompt: rawScene.visualPrompt || "",
      emotion: rawScene.emotion || "talking",
      gesture: rawScene.gesture || "point",
      motion: rawScene.motion || "zoom-in",
      transition: i === sb.scenes.length - 1 ? "none" : rawScene.transition || "slide",
      transitionFrames: 12,
      sfx: rawScene.sfx || "whoosh",
      durationInFrames,
      bgImageSrc: bgRel,
      characterSpriteSrc: spriteRel,
      animatedVideoSrc: videoRel,
      audioSrc: audioRel,
      captions,
    });
  }

  const totalFrames = Math.min(58 * FPS, computeOverlapTotalFrames(renderedScenes));
  const serveUrl = await getBundleUrl();
  const publicStageDir = path.join(serveUrl, "public", "work", projectId);
  fs.mkdirSync(publicStageDir, { recursive: true });
  for (const [fname, srcAbs] of Object.entries(mediaFiles)) {
    if (srcAbs && fs.existsSync(srcAbs)) {
      fs.copyFileSync(srcAbs, path.join(publicStageDir, fname));
    }
  }

  const inputProps = {
    projectId,
    title: sb.title || "Animated Storyboard",
    style: sb.style || "saturday-2d",
    brandName: tokens.brand.displayName,
    brandHandle: tokens.channel.handle,
    fps: FPS,
    durationInFrames: totalFrames,
    characters,
    scenes: renderedScenes,
    musicBaseVolume: 0.06,
  };

  const exportsDir = path.join(PATHS.shortsDir, projectId, "04_exports");
  fs.mkdirSync(exportsDir, { recursive: true });
  const rawMp4 = path.join(exportsDir, `${projectId}_PREMASTER.mp4`);
  const finalMp4 = path.join(exportsDir, `${projectId}_FINAL.mp4`);
  const thumbJpg = path.join(exportsDir, `${projectId}_THUMB.jpg`);

  const composition = await selectComposition({
    serveUrl,
    id: "QabStoryboardShort",
    inputProps,
  });

  console.log(`[STORYBOARD] Rendering ${totalFrames} frames (${(totalFrames / FPS).toFixed(1)}s) @ 1080x1920...`);
  let lastPct = -1;
  await renderMedia({
    composition,
    serveUrl,
    codec: "h264",
    crf: 18,
    pixelFormat: "yuv420p",
    outputLocation: rawMp4,
    inputProps,
    onProgress: ({ progress }) => {
      const pct = Math.floor(progress * 100);
      if (pct >= lastPct + 20 || pct === 100) {
        lastPct = pct;
        console.log(`[STORYBOARD] Render progress: ${pct}%`);
      }
    },
  });

  await runCommand(ffmpegPath, [
    "-y",
    "-i",
    rawMp4,
    "-c:v",
    "copy",
    "-af",
    "loudnorm=I=-14:TP=-1.0:LRA=11",
    "-c:a",
    "aac",
    "-b:a",
    "192k",
    finalMp4,
  ]);
  if (fs.existsSync(rawMp4)) fs.unlinkSync(rawMp4);

  // Extract crisp poster thumbnail from first scene hero moment
  await runCommand(ffmpegPath, [
    "-y",
    "-ss",
    "1.0",
    "-i",
    finalMp4,
    "-frames:v",
    "1",
    "-q:v",
    "3",
    thumbJpg,
  ]);

  fs.rmSync(publicStageDir, { recursive: true, force: true });
  console.log(`[STORYBOARD] Final video ready: ${finalMp4}`);
  console.log(`[STORYBOARD] Thumbnail ready: ${thumbJpg}`);

  let youtubeUrl = "";
  if (!isDry && checkYouTubeAuthFiles().ok) {
    const up = await uploadShortToYouTube({
      projectId,
      videoPath: finalMp4,
      thumbnailPath: thumbJpg,
      format: "cartoon",
      candidate: {
        clipId: `sb_${sb.id}_${Date.now()}`,
        streamerName: sb.title || "Story",
        streamerHandle: tokens.channel.handle,
        platform: "YOUTUBE",
      },
      direction: {
        hookHeadline: (sb.title || "ANIMATED STORY").toUpperCase(),
        youtubeTitle: `${sb.title || "Animated Story"} #shorts`,
        youtubeDescription: `${sb.title || "Animated Story"}\n\n#shorts #animation #cartoon`,
        youtubeTags: ["shorts", "animation", "cartoon", "story"],
      },
      durationSec: totalFrames / FPS,
    });
    youtubeUrl = up?.youtubeUrl || "";
  }

  if (!isDemo && Array.isArray(db.storyboards)) {
    const idx = db.storyboards.findIndex((x) => x.id === sb.id);
    if (idx >= 0) {
      db.storyboards[idx].status = youtubeUrl ? "published" : "rendered";
      db.storyboards[idx].youtubeUrl = youtubeUrl || db.storyboards[idx].youtubeUrl || "";
      db.storyboards[idx].updatedAt = new Date().toISOString();
      fs.writeFileSync(STORYBOARDS_PATH, JSON.stringify(db, null, 2), "utf8");
    }
  }
}

main().catch((err) => {
  console.error("[STORYBOARD] Failed:", err);
  process.exit(1);
});
