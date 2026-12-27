import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { GoogleGenAI } from "@google/genai";
import { renderMedia, renderStill, selectComposition } from "@remotion/renderer";
import {
  PATHS,
  WORKSPACE_ROOT,
  ffmpegPath,
  getRemotionChromiumOptions,
  probeMedia,
  runCommand,
  toKebab,
} from "./lib/env.mjs";
import {
  buildDemoDocumentaryResearch,
  extractEntityQueryFromTitle,
  formatYouTubeDocumentaryDescription,
  researchDocumentaryTopic,
} from "./lib/doc-researcher.mjs";
import {
  craftSmartDocumentaryPackaging,
  detectMusicianSubject,
  extractBeatVisualQueries,
  fetchArtistMusicSnippets,
  fetchBeatEntityImage,
  formatUserDocumentaryTitle,
  generateFreeAiVideo,
  isExplicitDocumentaryTitle,
  pickCleanEditorialHighlight,
  pickDocumentaryScore,
  readImageDimensions,
  resolveDocumentaryTitle,
  sanitizeDocumentaryTitle,
  searchWikimediaVideos,
} from "./lib/doc-media.mjs";
import { generateFreeLlmJson } from "./lib/free-llm.mjs";
import { generateFreeAiImage, relightSubjectWithIcLight } from "./lib/free-image.mjs";
import { searchTopicVisualReferences, stripWikiDisambiguation } from "./lib/visual-search.mjs";
import { extractBestVideoFrameThumbnail, normalizeThumbnailMode } from "./lib/video-frame-thumb.mjs";
import { buildEditorGradeFilter } from "./lib/editor-hub.mjs";
import { removeBackgroundToPng } from "./lib/cutout.mjs";
import { getGeminiImageModels } from "./lib/gemini.mjs";
import {
  searchDailymotionPersonAppearances,
  searchYouTubePersonAppearances,
} from "./lib/media-researcher.mjs";
import { detectBestSceneStartSec, verifyClipWithQwenVision } from "./lib/vision-verify.mjs";
import { detectSmartEditorialStartSec, polishNarrationAudio } from "./lib/smart-editor.mjs";
import { assignShotcraftRecipesToBeats, getDirectorStylePreset, pickBestDirectorStyle } from "./lib/director-styles.mjs";
import { planMotionGraphicsForBeats } from "./lib/motion-planner.mjs";
import {
  designAutonomousThumbnailBrief,
  renderOpenSourceProThumbnail,
  renderSelfDesignedThumbnailWithGemini,
} from "./lib/thumb-designer.mjs";
import { buildDocumentaryScorePrompt, generateAceStepScore } from "./lib/open-audio.mjs";
import { deduplicateDocumentaryChapters, sanitizeDocumentaryNarration } from "./lib/speech-normalizer.mjs";
import { synthesizeSpeechToMp3 } from "./lib/tts.mjs";
import { classifySocialUrl, searchSocialFindings } from "./lib/social-researcher.mjs";
import { coalesceDocumentaryChapters } from "./lib/script-planner.mjs";
import { fetchFreeXPost } from "./lib/x-media.mjs";
import { transcribeClip } from "./transcribe.mjs";
import { downloadNewsVideoClip } from "./scout.mjs";
import { getBundleUrl } from "./render-short.mjs";
import { checkYouTubeAuthFiles, uploadShortToYouTube } from "./upload-youtube.mjs";
import { summarizeError, writeEngineStatus } from "./lib/engine-status.mjs";
import {
  completeJobCheckpoint,
  getCheckpointAssetDir,
  getJobCheckpoint,
  markStageCompleted,
  pauseJobAtStage,
  restoreCheckpointArtifact,
  saveCheckpointArtifact,
} from "./lib/checkpoint.mjs";

const DOCS_QUEUE_PATH = path.join(WORKSPACE_ROOT, "_queue", "documentaries.json");
const FPS = 30;
const COLD_OPEN_FRAMES = 105;
const TRANSITION_FRAMES = 12;
const MAX_DOC_FRAMES = 480 * FPS; // 8 minutes hard ceiling

export function parseCliArgs(argv = process.argv.slice(2), env = process.env) {
  let cfg = {};
  const rawCfg = String(env.DOC_CONFIG || "").trim();
  if (rawCfg) {
    if (rawCfg.startsWith("{")) {
      try {
        const parsed = JSON.parse(rawCfg);
        if (parsed && typeof parsed === "object") cfg = parsed;
      } catch {}
    } else if (/^doc_/i.test(rawCfg)) {
      cfg.doc_id = rawCfg;
    } else {
      cfg.topic = rawCfg;
    }
  }

  const out = {
    demo: false,
    dryRun: false,
    skipUpload: false,
    fresh: Boolean(cfg.fresh || cfg.restart),
    resume: cfg.fresh || cfg.restart ? false : Boolean(cfg.resume ?? true),
    docId: String(cfg.doc_id || cfg.docId || env.DOC_ID || "").trim(),
    topic: String(cfg.topic || cfg.doc_topic || env.DOC_TOPIC || "").trim(),
    durationMinutes: Number(cfg.duration || cfg.durationMinutes || env.DOC_DURATION || 5) || 5,
    subjectType: String(cfg.subject_type || cfg.subjectType || "auto").trim() || "auto",
    tone: String(cfg.tone || cfg.doc_tone || env.DOC_TONE || "investigative").trim() || "investigative",
    visualStyle:
      String(cfg.visual_style || cfg.visualStyle || env.DOC_VISUAL_STYLE || "auto").trim() || "auto",
    thumbMood:
      String(cfg.thumb_mood || cfg.thumbMood || env.DOC_THUMB_MOOD || "auto").trim() ||
      "auto",
    thumbMode: (() => {
      const rawThumbMode = cfg.thumb_mode || cfg.thumbMode || env.DOC_THUMB_MODE || "";
      return rawThumbMode ? normalizeThumbnailMode(rawThumbMode) : "";
    })(),
  };
  for (const arg of argv) {
    if (arg === "--demo") out.demo = true;
    else if (arg === "--dry-run") out.dryRun = true;
    else if (arg === "--skip-upload") out.skipUpload = true;
    else if (arg === "--fresh" || arg === "--restart") {
      out.fresh = true;
      out.resume = false;
    } else if (arg === "--resume") {
      out.resume = true;
      out.fresh = false;
    } else if (arg.startsWith("--doc-id=")) out.docId = arg.slice("--doc-id=".length).trim();
    else if (arg.startsWith("--topic=")) out.topic = arg.slice("--topic=".length).trim();
    else if (arg.startsWith("--duration=")) out.durationMinutes = Number(arg.slice("--duration=".length)) || 5;
    else if (arg.startsWith("--subject-type=")) out.subjectType = arg.slice("--subject-type=".length).trim();
    else if (arg.startsWith("--tone=")) out.tone = arg.slice("--tone=".length).trim();
    else if (arg.startsWith("--visual-style=")) out.visualStyle = arg.slice("--visual-style=".length).trim();
    else if (arg.startsWith("--thumb-mood=")) out.thumbMood = arg.slice("--thumb-mood=".length).trim();
    else if (arg.startsWith("--thumb-mode=")) out.thumbMode = normalizeThumbnailMode(arg.slice("--thumb-mode=".length));
  }
  out.durationMinutes =
    out.durationMinutes <= 3 ? 3 : out.durationMinutes === 4 ? 4 : out.durationMinutes >= 8 ? 8 : 5;
  return out;
}

const VALID_EDITOR_TRANSITIONS = new Set([
  "whip-pan",
  "crash-zoom-burn",
  "rack-focus",
  "shutter-snap",
  "fade",
]);

/**
 * Pure helper applying CapCut-style editor timeline overrides (manual transitions,
 * background music track/volume, caption visibility) without overwriting untouched beats.
 */
export function applyDocumentaryEditorTimeline({
  doc = {},
  renderedBeats = [],
  userTransitionsByIndex = new Map(),
  musicDir = "",
  defaultMusicSrc = "",
  defaultMusicVolume = 0.085,
} = {}) {
  const timeline = doc?.editorTimeline || {};
  const beats = (Array.isArray(renderedBeats) ? renderedBeats : []).map((rb, idx) => {
    const manualT = userTransitionsByIndex.get(idx);
    if (manualT && VALID_EDITOR_TRANSITIONS.has(manualT)) {
      return { ...rb, transitionIn: manualT };
    }
    return rb;
  });

  let musicSrc = defaultMusicSrc || undefined;
  let musicBaseVolume = defaultMusicVolume;
  const reqTrack = String(timeline.musicTrack || "").trim();
  if (reqTrack === "none" || reqTrack === "off") {
    musicSrc = undefined;
    musicBaseVolume = 0;
  } else if (reqTrack && /^[a-z0-9_.-]+\.mp3$/i.test(reqTrack) && musicDir) {
    const candidateAbs = path.join(musicDir, reqTrack);
    if (fs.existsSync(candidateAbs)) {
      musicSrc = `audio/music/${reqTrack}`;
    }
  }
  if (
    reqTrack !== "none" &&
    reqTrack !== "off" &&
    timeline.musicVolume !== undefined &&
    timeline.musicVolume !== null &&
    timeline.musicVolume !== ""
  ) {
    const vol = Number(timeline.musicVolume);
    if (Number.isFinite(vol)) {
      musicBaseVolume = Math.max(0, Math.min(0.25, vol));
    }
  }

  const showCaptions =
    typeof timeline.showCaptions === "boolean" ? timeline.showCaptions : true;
  const colorGrade = String(timeline.colorGrade || "original").trim().toLowerCase();
  const colorGradeFilter = buildEditorGradeFilter(colorGrade);
  const autoTrimSilence = Boolean(timeline.autoTrimSilence);
  const smartSceneCuts = Boolean(timeline.smartSceneCuts);
  const zoomScale = Math.max(0.8, Math.min(1.5, Number(timeline.zoomScale) || 1));

  return {
    beats,
    musicSrc,
    musicBaseVolume,
    showCaptions,
    colorGrade,
    colorGradeFilter,
    autoTrimSilence,
    smartSceneCuts,
    zoomScale,
  };
}

function loadDocsQueue() {
  if (!fs.existsSync(DOCS_QUEUE_PATH)) return { updatedAt: "", items: [] };
  try {
    const parsed = JSON.parse(fs.readFileSync(DOCS_QUEUE_PATH, "utf8"));
    return {
      updatedAt: parsed?.updatedAt || "",
      items: Array.isArray(parsed?.items) ? parsed.items : [],
    };
  } catch {
    return { updatedAt: "", items: [] };
  }
}

function saveDocsQueue(db) {
  fs.mkdirSync(path.dirname(DOCS_QUEUE_PATH), { recursive: true });
  fs.writeFileSync(
    DOCS_QUEUE_PATH,
    `${JSON.stringify({ updatedAt: new Date().toISOString(), items: db.items || [] }, null, 2)}\n`,
    "utf8"
  );
}

/**
 * Groups words into clean readable 16:9 YouTube subtitle lines (up to ~7 words or 44 chars).
 */
export function buildDocumentaryCaptionPages(words = []) {
  if (!Array.isArray(words) || words.length === 0) return [];
  const pages = [];
  let buf = [];

  const flush = () => {
    if (buf.length === 0) return;
    pages.push({
      startMs: buf[0].startMs,
      endMs: buf[buf.length - 1].endMs,
      words: buf.map((w) => ({
        text: w.text,
        startMs: w.startMs,
        endMs: w.endMs,
        emphasis: "normal",
      })),
    });
    buf = [];
  };

  for (const w of words) {
    const curLen = buf.map((x) => x.text).join(" ").length;
    if (buf.length >= 7 || (buf.length > 0 && curLen + w.text.length + 1 > 44)) {
      flush();
    }
    buf.push(w);
  }
  flush();
  return pages;
}

export function buildUniformTimedWords(text = "", durationSec = 4) {
  const tokens = String(text || "").trim().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return [];
  const totalMs = Math.max(900, Math.round(durationSec * 1000) - 80);
  const stepMs = Math.max(100, Math.floor(totalMs / tokens.length));
  return tokens.map((word, i) => ({
    text: word,
    startMs: i * stepMs,
    endMs: i === tokens.length - 1 ? totalMs : (i + 1) * stepMs,
  }));
}

async function generateSilentDemoMp3(outPath, durationSec = 3.2) {
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  await runCommand(ffmpegPath, [
    "-y",
    "-f",
    "lavfi",
    "-i",
    "anullsrc=r=48000:cl=stereo",
    "-t",
    String(durationSec.toFixed(2)),
    "-c:a",
    "libmp3lame",
    "-b:a",
    "128k",
    outPath,
  ]);
}

async function generateDemoAmbientVideo(outMp4, durationSec = 5, hexColor = "1D283A") {
  fs.mkdirSync(path.dirname(outMp4), { recursive: true });
  await runCommand(ffmpegPath, [
    "-y",
    "-f",
    "lavfi",
    "-i",
    `color=c=0x${hexColor}:s=1280x720:r=30:d=${durationSec.toFixed(2)}`,
    "-vf",
    "geq=r='clip(r(X,Y)+18*sin(2*PI*(T/3+X/700)),0,255)':g='clip(g(X,Y)+12*cos(2*PI*(T/4+Y/500)),0,255)':b='clip(b(X,Y)+24*sin(2*PI*(T/3.5+(X+Y)/900)),0,255)'",
    "-c:v",
    "libx264",
    "-preset",
    "veryfast",
    "-pix_fmt",
    "yuv420p",
    "-an",
    outMp4,
  ]);
}

async function downloadImageSafe(url, outPath) {
  if (!url) return null;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 10_000);
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": "QABDocumentaryStudio/1.0 (https://github.com/alqabid/QAB)" },
      signal: ctrl.signal,
    });
    if (!res.ok) return null;
    const ctype = (res.headers.get("content-type") || "").toLowerCase();
    if (!ctype.includes("image")) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 3000) return null;
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, buf);
    return outPath;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function stylizePortraitWithGemini(sourceImgPath, prompt, outPath) {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || !sourceImgPath || !fs.existsSync(sourceImgPath)) return null;
  try {
    const ai = new GoogleGenAI({ apiKey });
    const models = await getGeminiImageModels(apiKey);
    const imgB64 = fs.readFileSync(sourceImgPath).toString("base64");
    const ext = path.extname(sourceImgPath).toLowerCase();
    const mime = ext === ".png" ? "image/png" : "image/jpeg";
    for (const model of models.slice(0, 2)) {
      try {
        const res = await ai.models.generateContent({
          model,
          contents: [
            {
              parts: [
                { inlineData: { mimeType: mime, data: imgB64 } },
                {
                  text: `Transform the person in this reference photo into a ${prompt}. Keep clear facial likeness and clean plain light-grey studio background so the foreground can be cleanly isolated. Do NOT add any text.`,
                },
              ],
            },
          ],
          config: { responseModalities: ["IMAGE"] },
        });
        const inline = res?.candidates?.[0]?.content?.parts?.find((p) => p?.inlineData?.data);
        if (inline?.inlineData?.data) {
          fs.mkdirSync(path.dirname(outPath), { recursive: true });
          fs.writeFileSync(outPath, Buffer.from(inline.inlineData.data, "base64"));
          return outPath;
        }
      } catch (err) {
        const msg = String(err?.message || err);
        console.warn(`[DOC:THUMB] Gemini stylize ${model} skipped:`, msg.slice(0, 100));
        if (/429|RESOURCE_EXHAUSTED|Quota exceeded/i.test(msg)) break;
      }
    }
  } catch {}
  return null;
}

async function buildCartoonThumbnailAssets({
  doc,
  research,
  workDir,
  publicStageDir,
  demoMode,
  cutoutModel = "",
}) {
  const thumbCfg = doc.thumbnail || {};
  const mood = thumbCfg.mood || doc.thumbMood || "auto";
  const pkg = craftSmartDocumentaryPackaging({
    topic: doc.topic,
    canonicalTitle: doc.canonicalTitle,
    subjectType: doc.subjectType,
    research,
    tone: doc.tone,
  });
  const subjectName = pkg.coreSubject || doc.canonicalTitle || doc.topic;
  const customDirection = String(thumbCfg.scenePrompt || thumbCfg.portraitPrompt || "").trim();

  // Let the AI Art Director invent a unique, topic-communicating thumbnail brief (zero templates)
  const brief = await designAutonomousThumbnailBrief({
    title: doc.youtubeTitle || pkg.youtubeTitle || doc.topic,
    topic: subjectName,
    logline: doc.logline || research?.summary || "",
    subjectType: doc.subjectType || "topic",
    chapters: doc.chapters || [],
    research,
    customDirection,
  });

  // Override headline lines only when the user explicitly edited a non-generic hook phrase
  const userHook = String(thumbCfg.displayWord || "").trim();
  if (
    userHook &&
    userHook.split(/\s+/).length >= 2 &&
    !/^(?:story|untold|documentary|the real story|unknown)$/i.test(userHook)
  ) {
    const uWords = userHook.toUpperCase().split(/\s+/).slice(0, 7);
    const mid = Math.ceil(uWords.length / 2);
    brief.designSpec.headlineLines =
      uWords.length > 2
        ? [
            { text: uWords.slice(0, mid).join(" "), highlight: false },
            { text: uWords.slice(mid).join(" "), highlight: true },
          ]
        : [{ text: uWords.join(" "), highlight: true }];
  }

  let bgRel = "";
  let cutoutRel = "";
  let fallbackRel = "";
  let selfDesignedRel = "";

  // 1. Search real high-res photos & posters of the actual person/movie/topic (Bing + Wikipedia + Wikimedia)
  const leadPhotoPath = path.join(workDir, "lead-photo.jpg");
  const refPhotoPaths = [];
  let hasLeadPhoto = false;
  if (!demoMode) {
    const candidateUrls = [];
    if (research.leadImageUrl) candidateUrls.push(research.leadImageUrl);
    try {
      const searchedRefs = await searchTopicVisualReferences({
        topic: doc.topic || subjectName,
        title: doc.youtubeTitle || doc.topic,
        subjectType: doc.subjectType || "topic",
        limit: 6,
      });
      for (const r of searchedRefs) {
        if (r?.url && !candidateUrls.includes(r.url)) candidateUrls.push(r.url);
      }
    } catch {}

    for (let i = 0; i < candidateUrls.length && refPhotoPaths.length < 2; i++) {
      const targetPath = refPhotoPaths.length === 0 ? leadPhotoPath : path.join(workDir, `ref-photo-${i + 1}.jpg`);
      const dl = await downloadImageSafe(candidateUrls[i], targetPath);
      if (dl && fs.existsSync(dl)) {
        refPhotoPaths.push(dl);
        if (!hasLeadPhoto) {
          hasLeadPhoto = true;
          const fbName = "thumb-fallback.jpg";
          fs.copyFileSync(dl, path.join(publicStageDir, fbName));
          fallbackRel = `doc-assets/${doc.projectId}/${fbName}`;
        }
      }
    }
  }

  if (!demoMode) {
    // 2. Tier 1: Ask Gemini Image to design the COMPLETE 1280x720 thumbnail using REAL searched photo(s)
    const selfOut = path.join(workDir, "thumb-self-designed.jpg");
    const selfRes = await renderSelfDesignedThumbnailWithGemini({
      directDesignPrompt: brief.directDesignPrompt,
      referencePhotoPaths: refPhotoPaths,
      outPath: selfOut,
    });
    if (selfRes?.ok && selfRes.path && fs.existsSync(selfRes.path)) {
      const stagedSelf = "thumb-self-designed.jpg";
      fs.copyFileSync(selfRes.path, path.join(publicStageDir, stagedSelf));
      selfDesignedRel = `doc-assets/${doc.projectId}/${stagedSelf}`;
      console.log(`[DOC:THUMB] AI self-designed 1280x720 thumbnail (${selfRes.provider}).`);
    } else {
      // 3. Tier 2: Open-source native typography poster models (Qwen/Qwen-Image Apache 2.0 -> HiDream-I1 MIT)
      const ossOut = path.join(workDir, "thumb-oss-designed.jpg");
      const seed =
        Math.abs(
          String(doc.youtubeTitle || doc.topic || "qab")
            .split("")
            .reduce((a, c) => (a * 31 + c.charCodeAt(0)) | 0, 17)
        ) % 99999;
      const ossRes = await renderOpenSourceProThumbnail({
        directDesignPrompt: brief.directDesignPrompt,
        outPath: ossOut,
        seed,
      });
      if (ossRes?.ok && ossRes.path && fs.existsSync(ossRes.path)) {
        const stagedOss = "thumb-oss-designed.jpg";
        fs.copyFileSync(ossRes.path, path.join(publicStageDir, stagedOss));
        selfDesignedRel = `doc-assets/${doc.projectId}/${stagedOss}`;
        console.log(`[DOC:THUMB] Open-source pro thumbnail (${ossRes.provider}).`);
      } else {
        // 4. Tier 3: Real searched photo/FLUX artwork + BiRefNet cutout + IC-Light relighting + freeform typography
        const bgRaw = path.join(workDir, "thumb-bg.png");
        const bgRes = await generateFreeAiImage({
          prompt: brief.artworkPrompt,
          outPath: bgRaw,
          width: 1280,
          height: 720,
          seed,
        });
        if (bgRes?.path && fs.existsSync(bgRes.path)) {
          const bgName = "thumb-bg.png";
          fs.copyFileSync(bgRes.path, path.join(publicStageDir, bgName));
          bgRel = `doc-assets/${doc.projectId}/${bgName}`;
        }

        if (brief.designSpec.includeSubjectCutout && hasLeadPhoto && fs.existsSync(leadPhotoPath)) {
          const rawPortrait = path.join(workDir, "thumb-portrait-raw.png");
          const cleanName = stripWikiDisambiguation(subjectName);
          const paintedPath = await stylizePortraitWithGemini(
            leadPhotoPath,
            `dramatic editorial portrait photograph of ${cleanName}, cohesive cinematic lighting, zero text`,
            rawPortrait
          );
          const cutSource = paintedPath && fs.existsSync(paintedPath) ? paintedPath : leadPhotoPath;
          const cutPng = path.join(workDir, "thumb-cutout.png");
          const cutRes = await removeBackgroundToPng(cutSource, cutPng, {
            model: cutoutModel || process.env.CUTOUT_MODEL || "",
          });
          if (cutRes?.ok && cutRes.pngPath && fs.existsSync(cutRes.pngPath)) {
            const relitPath = path.join(workDir, "thumb-cutout-relit.png");
            const relitRes = relightSubjectWithIcLight({
              imagePath: cutRes.pngPath,
              prompt: `dramatic cinematic poster lighting matching ${brief.designSpec.highlightTextColor} accent rim light`,
              outPath: relitPath,
            });
            const finalCut = relitRes?.path && fs.existsSync(relitRes.path) ? relitRes.path : cutRes.pngPath;
            fs.copyFileSync(finalCut, path.join(publicStageDir, "thumb-cutout.png"));
            cutoutRel = `doc-assets/${doc.projectId}/thumb-cutout.png`;
          }
        }
      }
    }
  }

  return {
    displayWord: brief.headlineLines.map((l) => l.text).join(" ").slice(0, 48),
    topicLabel: "",
    documentaryTitle: String(doc.youtubeTitle || pkg.youtubeTitle).slice(0, 84),
    plaqueTitle: "",
    plaqueSub: "",
    mood: mood === "auto" || !selfDesignedRel ? "auto" : mood,
    visualStyle: doc.visualStyle || "cinematic-hybrid",
    accentColor: brief.designSpec.accentColor || doc.accentColor || "#FACC15",
    bgImageSrc: bgRel || undefined,
    subjectCutoutSrc: cutoutRel || undefined,
    subjectPhotoFallbackSrc: fallbackRel || undefined,
    selfDesignedSrc: selfDesignedRel || undefined,
    designSpec: brief.designSpec,
    showPlaque: false,
    mode: "generated",
  };
}

function buildDemoBlueprint(research) {
  return {
    youtubeTitle: "How Burna Boy Took Afrobeats to Sold-Out Stadiums",
    logline: research.summary,
    accentColor: "#F97316",
    thumbnail: {
      displayWord: "burna boy",
      topicLabel: "A DOCUMENTARY",
      documentaryTitle: "How Burna Boy Took Afrobeats to Sold-Out Stadiums",
      plaqueTitle: "Burna Boy",
      plaqueSub: "1991 - 2026",
      mood: "empire-noir",
    },
    chapters: [
      {
        id: "ch-1",
        number: 1,
        title: "Port Harcourt to London",
        eraLabel: "2012",
        summary: "Early beginnings and breakthrough.",
        beats: [
          {
            id: "ch-1-b1",
            layout: "narrative-flow",
            narration: "Few predicted a Port Harcourt breakout would sell out stadiums across the world.",
            emphasisWords: ["Port Harcourt", "stadiums"],
            onScreenTitle: "The 2012 Spark",
            citationIds: [1],
          },
          {
            id: "ch-1-b2",
            layout: "black-breath",
            narration: "And yet, everything shifted in one night.",
            onScreenTitle: "And yet, everything shifted in one night.",
            citationIds: [1],
          },
          {
            id: "ch-1-b3",
            layout: "cinema-broll",
            narration: "Verified archives trace his rise from club hits to international arenas.",
            onScreenTitle: "Like to Party Changed Everything",
            citationIds: [1, 2],
          },
        ],
      },
      {
        id: "ch-2",
        number: 2,
        title: "The Sound That Conquered Arenas",
        eraLabel: "GLOBAL REACH",
        summary: "How official music and global touring transformed Afrobeats.",
        beats: [
          {
            id: "ch-2-b1",
            layout: "music-moment",
            narration: "Signature Afro-fusion records turned global playlists into sold-out arenas.",
            onScreenTitle: "Afro-Fusion Worldwide",
            citationIds: [1],
          },
          {
            id: "ch-2-b2",
            layout: "impact-word",
            narration: "Twice as Tall cemented a historic Grammy milestone in 2021.",
            statValue: "2021",
            statLabel: "Best Global Music Album — Grammy Winner",
            onScreenTitle: "2021 Grammy Milestone",
            citationIds: [1, 2],
          },
        ],
      },
    ],
  };
}

export async function analyzeDocumentaryTitle(
  topic,
  { subjectType = "auto", durationMinutes = 5, tone = "investigative" } = {}
) {
  const clean = String(topic || "").trim();
  const heuristicEntity = extractEntityQueryFromTitle(clean) || clean;
  const fallback = {
    coreSubject: heuristicEntity,
    subjectType: subjectType === "person" || subjectType === "topic" ? subjectType : "topic",
    centralQuestion: clean,
    wikiQueries: [heuristicEntity],
    webQueries: [clean],
    chapterOutline: [],
    provider: "heuristic",
  };
  if (!clean) return fallback;

  const chapterCount = durationMinutes <= 3 ? 4 : durationMinutes >= 8 ? 6 : 5;
  const systemPrompt = `You are a documentary research director.
Given ONLY a documentary title, extract the exact subject and focus angle BEFORE searching Wikipedia or the web.
RULES:
- Strip question/framing wrappers ("What happened to", "Why did", "Where is", "How", "The dark side of") so "WHAT HAPPENED TO KOBE BRYANT?" maps to "Kobe Bryant", NEVER an unrelated album/song sharing those words.
- Every search query and chapter title must focus strictly on answering the exact title.
Return STRICT JSON ONLY:
{
  "coreSubject": "Exact canonical entity name",
  "subjectType": "person" | "topic",
  "centralQuestion": "1 sentence defining the exact documentary focus",
  "wikiQueries": ["Primary Wikipedia article title", "Optional 2nd specific Wikipedia article for the event/angle"],
  "webQueries": ["Focused web search query", "2nd focused search query"],
  "chapterOutline": ["${chapterCount} short chapter titles in story order"]
}`;
  const userPrompt = `DOCUMENTARY TITLE: ${clean}\nTYPE: ${subjectType} | TONE: ${tone} | CHAPTERS: ${chapterCount}`;
  const res = await generateFreeLlmJson({ systemPrompt, userPrompt }).catch(() => null);
  const d = res?.data;
  if (!d || typeof d.coreSubject !== "string" || !d.coreSubject.trim()) return fallback;
  return {
    coreSubject: String(d.coreSubject || heuristicEntity).trim(),
    subjectType:
      subjectType !== "auto" && (subjectType === "person" || subjectType === "topic")
        ? subjectType
        : d.subjectType === "person" || d.subjectType === "topic"
          ? d.subjectType
          : "topic",
    centralQuestion: String(d.centralQuestion || clean).trim(),
    wikiQueries: Array.isArray(d.wikiQueries) ? d.wikiQueries.map((x) => String(x || "").trim()).filter(Boolean).slice(0, 2) : [heuristicEntity],
    webQueries: Array.isArray(d.webQueries) ? d.webQueries.map((x) => String(x || "").trim()).filter(Boolean).slice(0, 2) : [clean],
    chapterOutline: Array.isArray(d.chapterOutline) ? d.chapterOutline.map((x) => String(x || "").trim()).filter(Boolean).slice(0, 6) : [],
    provider: res.provider || "llm",
  };
}

async function draftDocumentaryPlan({ topic, subjectType, durationMinutes, tone, thumbMood, research, titlePlan = null }) {
  const activePlan = titlePlan || research?.titleBreakdown || null;
  const pkg = craftSmartDocumentaryPackaging({
    topic,
    canonicalTitle: activePlan?.coreSubject || research.canonicalTitle,
    subjectType,
    research,
    tone,
  });
  const lockedTitle = isExplicitDocumentaryTitle(topic) ? formatUserDocumentaryTitle(topic) : "";
  const focusTitle = lockedTitle || topic;
  const chapterCount = durationMinutes <= 3 ? 4 : durationMinutes >= 8 ? 6 : 5;
  const totalTargetWords = durationMinutes * 145;
  const secsPerChapter = Math.round((durationMinutes * 60) / chapterCount);

  const systemPrompt = `You are an elite Netflix / Founders, Inc. / Vox documentary writer and director.
Write a gripping, natural, zero-cliche ${durationMinutes}-minute YouTube documentary script grounded strictly in the dossier.
CRITICAL TITLE & FOCUS RULES:
- EVERY chapter, logline, narration beat, visualQuery, and aiVideoPrompt MUST focus strictly on answering/exploring "${focusTitle}" (${activePlan?.centralQuestion || focusTitle}). Never drift into an unrelated album, song, or generic filler.
- Synthesize verified facts corroborated across MULTIPLE independent reputable sources (Google Search/News, Bing News, DuckDuckGo, press archives, and Wikipedia) - do NOT treat Wikipedia as the only source or include uncorroborated rumors.
- VOICEOVER & STORYTELLING: Write like a calm, mature US American documentary narrator (Ken Burns / Vox / Netflix) using natural, complete sentences with clear dates and figures. NEVER repeat facts across chapters and NEVER put URLs, citations ([1]), tags, or metadata inside "narration".
${
  lockedTitle
    ? `- The creator explicitly supplied this exact documentary title: "${lockedTitle}". Keep "youtubeTitle" strictly as "${lockedTitle}" without rewriting or adding clichés.`
    : `- NEVER write lazy titles like "The Untold Story of...", "The Story of...", or duplicate words like "The Untold Story of History of Bitcoin".
- Frame the title naturally around WHY the subject matters, how it started, or the turning point (e.g. "How Bitcoin Rewrote Money", "Inside the Creation of ${pkg.coreSubject}").`
}
- Keep "displayWord" to 1-2 short lowercase words (like "bitcoin", "kobe", "musk") for a clean cinema thumbnail.
- Use cinematic visual layouts: "narrative-flow" (kinetic word-by-word typography over real footage), "cinema-broll" (pure B-roll + quiet subtitles), "impact-word" (single animated stat/number over footage), "quote-spotlight" (pure editorial serif quote focus), "black-breath" (short 4-8 word dramatic pause on black), "timeline-arc".
Return STRICT JSON ONLY.`;

  const userPrompt = `EXACT DOCUMENTARY TITLE TO FOCUS ON: ${focusTitle}
CORE SUBJECT: ${activePlan?.coreSubject || pkg.coreSubject} (${subjectType})
CENTRAL QUESTION / ANGLE: ${activePlan?.centralQuestion || focusTitle}
SUGGESTED CHAPTER ARC FOR THIS TITLE: ${JSON.stringify(activePlan?.chapterOutline || [])}
FACTS: ${JSON.stringify(research.bioFacts)}
VERIFIED OFFICIAL SOCIALS: ${JSON.stringify(research.verifiedSocials)}
VERIFIED MULTI-ENGINE CONSENSUS & COMMON FACTS: ${JSON.stringify(research.consensus || {})}
TOP VERIFIED OPEN-WEB FINDINGS: ${JSON.stringify(
  (research.webResults || research.news || []).slice(0, 10).map((w) => ({
    title: w.title,
    source: w.source || w.engine,
    legitimacyTier: w.legitimacyTier || "general",
    corroborationCount: w.corroborationCount || 1,
    enginesMatched: w.enginesMatched || [],
    snippet: w.snippet || "",
    date: w.date || "",
  }))
)}
BIBLIOGRAPHY IDS: ${JSON.stringify((research.bibliography || []).map((b) => ({ id: b.id, title: b.title, publisher: b.publisher, legitimacyTier: b.legitimacyTier || "", corroborationCount: b.corroborationCount || 1 })))}
MULTI-ENGINE WEB & ENCYCLOPEDIA EXTRACT: ${(research.extract || "").slice(0, 9500)}

TONE: ${tone} | THUMB STYLE: ${thumbMood}
TARGET: ${chapterCount} chapters (~${totalTargetWords} spoken words total, <= ${durationMinutes} min).

Return JSON:
{
  "youtubeTitle": "Sharp 40-66 char editorial title (NO Untold Story of, NO #shorts)",
  "logline": "2-sentence description",
  "accentColor": "#EF4444",
  "thumbnail": {
    "displayWord": "1-2 short lowercase words (e.g. bitcoin, musk)",
    "topicLabel": "A DOCUMENTARY",
    "scenePrompt": "Widescreen 35mm documentary still photograph of ${pkg.coreSubject} with clean negative space for white title text, zero text"
  },
  "chapters": [
    {
      "id": "ch-1",
      "number": 1,
      "title": "Clean Sharp Chapter Title",
      "eraLabel": "YEAR OR ERA",
      "startSec": 0,
      "beats": [
        {
          "id": "ch-1-b1",
          "layout": "narrative-flow|cinema-broll|impact-word|quote-spotlight|black-breath|timeline-arc|motion-chart|motion-collage|motion-map-network|motion-split-compare|motion-kinetic-headlines|motion-process-flow",
          "narration": "35-65 word engaging spoken paragraph",
          "visualQuery": "specific YouTube/archive video search query matching what is spoken",
          "aiVideoPrompt": "short 16:9 35mm cinema visual prompt depicting this exact scene",
          "emphasisWords": ["1-2 key words or numbers to enlarge"],
          "onScreenTitle": "Short crisp title or pause sentence",
          "statValue": "optional bold short stat/year",
          "statLabel": "optional short stat label",
          "citationIds": [1]
        }
      ]
    }
  ]
}`;

  const llmRes = await generateFreeLlmJson({ systemPrompt, userPrompt });
  if (llmRes?.data && Array.isArray(llmRes.data.chapters) && llmRes.data.chapters.length > 0) {
    llmRes.data.youtubeTitle = resolveDocumentaryTitle({
      topic,
      llmTitle: llmRes.data.youtubeTitle,
      canonicalTitle: research.canonicalTitle,
      subjectType,
      research,
      tone,
    });
    const cleanedChapters = deduplicateDocumentaryChapters(llmRes.data.chapters);
    if (cleanedChapters.length > 0) {
      llmRes.data.chapters = cleanedChapters;
      return llmRes.data;
    }
  }

  const isMetadataNoise = (s) =>
    /^(?:===|\[|Google Search Summary:|\d+\s+verified\s+sources\b)/i.test(s) ||
    /\bpts\s*\/\s*\d+\s+comments\s+press\s+link\b/i.test(s);

  const rawParagraphs = String(research.extract || research.summary || "")
    .split(/\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 50 && !isMetadataNoise(s))
    .map((s) => sanitizeDocumentaryNarration(s, { maxChars: 380 }))
    .filter((s) => s.length > 45);

  const webParagraphs = [
    ...(research.webResults || []).map((r) => [r.title, r.snippet].filter(Boolean).join(". ").trim()),
    ...(research.news || []).map((n) => (n.title ? `${n.title}${n.source ? ` (${n.source})` : ""}` : "")),
  ]
    .filter((s) => s.length > 35 && !isMetadataNoise(s))
    .map((s) => sanitizeDocumentaryNarration(s, { maxChars: 360 }))
    .filter((s) => s.length > 40);

  const angleKeywords = `${topic} ${activePlan?.centralQuestion || ""} ${(activePlan?.webQueries || []).join(" ")}`
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 4);
  const allParagraphs = [...webParagraphs, ...rawParagraphs];
  const scoredParagraphs = allParagraphs
    .map((p, idx) => {
      const low = p.toLowerCase();
      let score = 0;
      for (const kw of angleKeywords) {
        if (low.includes(kw)) score += 2;
      }
      return { p, score, idx };
    })
    .sort((a, b) => b.score - a.score || a.idx - b.idx)
    .map((x) => x.p);

  const seenPara = new Set();
  const paragraphs = [];
  for (const p of scoredParagraphs) {
    const key = p.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().slice(0, 72);
    if (key && !seenPara.has(key)) {
      seenPara.add(key);
      paragraphs.push(p);
    }
  }

  const outline = Array.isArray(activePlan?.chapterOutline) ? activePlan.chapterOutline : [];
  const chapters = [];
  for (let i = 0; i < chapterCount; i++) {
    const p1 =
      paragraphs[i * 2] ||
      (i === 0 ? sanitizeDocumentaryNarration(research.summary || `${pkg.coreSubject} reshaped its entire field.`, { maxChars: 360 }) : "");
    const p2Raw = paragraphs[i * 2 + 1] || (research.news?.[i]?.title ? sanitizeDocumentaryNarration(research.news[i].title, { maxChars: 320 }) : "");
    const p2 = p2Raw && p2Raw.toLowerCase() !== p1.toLowerCase() ? p2Raw : "";
    const rawSec = outline[i] || research.sections?.[i] || (i === 0 ? "The Beginning" : `Turning Point ${i + 1}`);
    const chBeats = [];
    if (p1) {
      chBeats.push({
        id: `ch-${i + 1}-b1`,
        layout: i === 0 ? "narrative-flow" : i % 2 === 0 ? "cinema-broll" : "narrative-flow",
        narration: p1,
        visualQuery: `${pkg.coreSubject} ${rawSec} documentary footage`,
        aiVideoPrompt: `Widescreen 35mm documentary scene illustrating ${pkg.coreSubject}: ${rawSec}`,
        onScreenTitle: rawSec,
        citationIds: [1],
      });
    }
    if (p2) {
      chBeats.push({
        id: `ch-${i + 1}-b2`,
        layout: i === 1 ? "impact-word" : i % 2 === 0 ? "narrative-flow" : "cinema-broll",
        narration: p2,
        visualQuery: `${pkg.coreSubject} archival footage`,
        onScreenTitle: rawSec,
        statValue: research.bioFacts?.born || research.bioFacts?.founded || `CH.${i + 1}`,
        statLabel: research.description || pkg.coreSubject,
        citationIds: [1, 2],
      });
    }
    if (chBeats.length > 0) {
      chapters.push({
        id: `ch-${i + 1}`,
        number: i + 1,
        title: rawSec,
        eraLabel: i === 0 ? "ORIGINS" : `PART ${i + 1}`,
        startSec: i * secsPerChapter,
        beats: chBeats,
      });
    }
  }

  return {
    youtubeTitle: lockedTitle || pkg.youtubeTitle,
    logline: sanitizeDocumentaryNarration(research.summary || `An editorial deep dive into ${pkg.coreSubject}.`, { maxChars: 220 }),
    accentColor: "#EF4444",
    thumbnail: {
      displayWord: pkg.displayWord,
      topicLabel: "A DOCUMENTARY",
      mood: thumbMood || "empire-noir",
    },
    chapters: deduplicateDocumentaryChapters(chapters),
  };
}

export function resolveCandidateVideoUrl(cand) {
  const webpage = String(cand?.webpage_url || "").trim();
  if (/^https?:\/\//i.test(webpage)) return webpage;
  const direct = String(cand?.url || "").trim();
  if (/^https?:\/\//i.test(direct)) return direct;
  const id = String(cand?.id || "").trim();
  return id ? `https://www.youtube.com/watch?v=${id}` : "";
}

/**
 * Returns a portrait-safe blurred pillarbox 16:9 filtergraph when width/height < 1.25
 * (ideal for vertical TikTok, Instagram Reels, or X clips), or standard crop-to-fill 1080p filter.
 */
export function buildAspectSafeNormalizeFilter(width = 0, height = 0) {
  const w = Number(width) || 0;
  const h = Number(height) || 0;
  if (w > 0 && h > 0 && w / h < 1.25) {
    return {
      isComplex: true,
      filter:
        "split[bg][fg];[bg]scale=320:180:force_original_aspect_ratio=increase,crop=320:180,boxblur=6:2,scale=1920:1080:flags=bilinear,eq=brightness=-0.16:saturation=0.85[bg2];[fg]scale=-2:1020:force_original_aspect_ratio=decrease[fg2];[bg2][fg2]overlay=(W-w)/2:(H-h)/2,fps=30",
    };
  }
  return {
    isComplex: false,
    filter: "scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,fps=30",
  };
}

async function normalizeClipTo1080p(rawOut, normOut, { startOffset = 0, durationSec = 16, width = 0, height = 0 } = {}) {
  const spec = buildAspectSafeNormalizeFilter(width, height);
  const args = ["-y"];
  if (Number(startOffset) > 0) {
    args.push("-ss", String(startOffset));
  }
  args.push("-i", rawOut, "-t", String(durationSec));
  args.push(spec.isComplex ? "-filter_complex" : "-vf", spec.filter);
  args.push("-c:v", "libx264", "-preset", "veryfast", "-crf", "21", "-pix_fmt", "yuv420p", "-an", normOut);
  await runCommand(ffmpegPath, args, { timeoutMs: 45_000 });
  if (fs.existsSync(normOut)) {
    console.log(`[DOC:MEDIA] Normalized clip -> ${path.basename(normOut)}`);
  }
}

async function harvestRealVideoClips(
  topic,
  canonicalTitle,
  queries,
  workDir,
  publicStageDir,
  projectId,
  {
    socialVideoUrls = [],
    customMediaUrls = [],
    maxClips = 10,
    harvestBudgetMs = 210_000,
    ytMaxConsecutiveFails = 3,
    smartEditing = true,
  } = {}
) {
  const clipFiles = [];
  const tempRawDir = path.join(workDir, "raw-clips");
  fs.mkdirSync(tempRawDir, { recursive: true });
  const harvestStartMs = Date.now();
  const hasBudgetLeft = () => Date.now() - harvestStartMs < harvestBudgetMs;
  let ytConsecutiveFails = 0;
  let ytCircuitOpen = false;

  const isYtUrl = (u = "") => /youtube\.com|youtu\.be/i.test(String(u));
  const recordYtResult = (ok) => {
    if (ok) {
      ytConsecutiveFails = 0;
    } else {
      ytConsecutiveFails++;
      if (ytConsecutiveFails >= ytMaxConsecutiveFails && !ytCircuitOpen) {
        ytCircuitOpen = true;
        console.warn(
          `[DOC:CIRCUIT] YouTube circuit breaker open (${ytConsecutiveFails} consecutive blocked/unavailable clips) - pivoting to Dailymotion, Wikimedia & Social.`
        );
      }
    }
  };

  // 0. Prioritize explicit user-pasted & deep-researched X/Instagram/TikTok/YouTube video URLs (skip plain web articles)
  const priorityInputs = [];
  const seenPriority = new Set();
  for (const item of [...(customMediaUrls || []), ...(socialVideoUrls || [])]) {
    const rawUrl = String(typeof item === "string" ? item : item?.url || "").trim();
    if (!/^https?:\/\//i.test(rawUrl) || seenPriority.has(rawUrl.toLowerCase())) continue;
    const cls = classifySocialUrl(rawUrl);
    const isVideo =
      typeof item === "object" && item !== null && item.isVideoCandidate === false
        ? false
        : cls.isVideoCandidate;
    if (!isVideo) continue;
    seenPriority.add(rawUrl.toLowerCase());
    priorityInputs.push({
      url: rawUrl,
      platform: item?.platform || cls.platform,
      credit: item?.credit || cls.creditLabel,
      title: item?.title || `${canonicalTitle || topic} ${cls.platform}`,
    });
  }

  for (let si = 0; si < priorityInputs.length && clipFiles.length < Math.min(6, maxClips); si++) {
    if (!hasBudgetLeft()) {
      console.warn("[DOC:MEDIA] Harvest time budget reached cleanly; moving to next stage.");
      break;
    }
    const src = priorityInputs[si];
    if (ytCircuitOpen && isYtUrl(src.url)) continue;

    const rawOut = path.join(tempRawDir, `social-${si}.mp4`);
    const normOut = path.join(publicStageDir, `clip-${clipFiles.length + 1}.mp4`);
    try {
      let fetchTarget = src.url;
      let creditLabel = src.credit || "";
      if (src.platform === "x" && !/twimg\.com|\.mp4/i.test(fetchTarget)) {
        const xPost = await fetchFreeXPost(fetchTarget, { timeoutMs: 5000 }).catch(() => null);
        if (xPost?.videoUrl) fetchTarget = xPost.videoUrl;
        if (xPost?.authorHandle) creditLabel = `X · ${xPost.authorHandle}`;
      }
      await downloadNewsVideoClip(fetchTarget, rawOut, {
        startSec: 0,
        endSec: 22,
        maxProfiles: 2,
        timeoutMs: 35_000,
      });
      if (!fs.existsSync(rawOut)) {
        if (isYtUrl(fetchTarget)) recordYtResult(false);
        continue;
      }
      const probe = await probeMedia(rawOut).catch(() => null);
      if (!probe || (probe.durationSec || 0) < 1.2) continue;

      const startOffset = smartEditing
        ? await detectSmartEditorialStartSec(rawOut, probe.durationSec || 16)
        : detectBestSceneStartSec(rawOut, probe.durationSec || 16);
      await normalizeClipTo1080p(rawOut, normOut, {
        startOffset,
        durationSec: 16,
        width: probe.width || 0,
        height: probe.height || 0,
      });
      if (fs.existsSync(normOut) && fs.statSync(normOut).size > 20_000) {
        if (isYtUrl(fetchTarget)) recordYtResult(true);
        const normProbe = await probeMedia(normOut).catch(() => null);
        clipFiles.push({
          relPath: `doc-assets/${projectId}/clip-${clipFiles.length + 1}.mp4`,
          query: `${canonicalTitle || topic} ${src.platform}`,
          title: src.title,
          credit: creditLabel || "Social Clip",
          durationFrames: Math.max(90, Math.floor(((normProbe?.durationSec || 12) - 0.3) * FPS)),
        });
      }
    } catch (socErr) {
      if (isYtUrl(src.url)) recordYtResult(false);
      console.warn(`[DOC:SOCIAL] Clip skipped (${src.platform}):`, String(socErr?.message || socErr).slice(0, 80));
    }
  }

  const uniqueQueries = Array.from(new Set(queries.filter(Boolean))).slice(0, 8);
  for (let qi = 0; qi < uniqueQueries.length && clipFiles.length < maxClips; qi++) {
    if (!hasBudgetLeft()) {
      console.warn("[DOC:MEDIA] Harvest time budget reached cleanly; moving to next stage.");
      break;
    }
    const q = uniqueQueries[qi];
    try {
      const ytRows = ytCircuitOpen ? [] : await searchYouTubePersonAppearances(q, { limit: 4 });
      const dmRows =
        ytCircuitOpen || ytRows.length === 0 ? await searchDailymotionPersonAppearances(q, { limit: 4 }) : [];
      const candidates = [...ytRows, ...dmRows].slice(0, 4);

      for (let ci = 0; ci < candidates.length && clipFiles.length < maxClips; ci++) {
        if (!hasBudgetLeft()) break;
        const cand = candidates[ci];
        const videoUrl = resolveCandidateVideoUrl(cand);
        if (!videoUrl) continue;
        if (ytCircuitOpen && isYtUrl(videoUrl)) continue;
        const rawOut = path.join(tempRawDir, `clip-${qi}-${ci}.mp4`);
        const normOut = path.join(publicStageDir, `clip-${clipFiles.length + 1}.mp4`);
        try {
          await downloadNewsVideoClip(videoUrl, rawOut, {
            startSec: 12,
            endSec: 32,
            maxProfiles: 2,
            timeoutMs: 35_000,
          });
          if (!fs.existsSync(rawOut)) {
            if (isYtUrl(videoUrl)) recordYtResult(false);
            continue;
          }

          const probe = await probeMedia(rawOut);
          const vis = await verifyClipWithQwenVision({
            videoPath: rawOut,
            durationSec: probe.durationSec || 18,
            headline: `Documentary: ${canonicalTitle || topic}`,
            personName: canonicalTitle || topic,
            workDir: tempRawDir,
          });
          if (vis.verified && vis.relevant === false) {
            console.log(`[DOC:MEDIA] Qwen Vision rejected clip (${vis.reason})`);
            continue;
          }

          const startOffset =
            Number.isFinite(vis.bestStartSec) && vis.bestStartSec > 0
              ? vis.bestStartSec
              : smartEditing
                ? await detectSmartEditorialStartSec(rawOut, probe.durationSec || 18)
                : detectBestSceneStartSec(rawOut, probe.durationSec || 18);

          await normalizeClipTo1080p(rawOut, normOut, {
            startOffset,
            durationSec: 16,
            width: probe.width || 0,
            height: probe.height || 0,
          });
          if (fs.existsSync(normOut) && fs.statSync(normOut).size > 20_000) {
            if (isYtUrl(videoUrl)) recordYtResult(true);
            const normProbe = await probeMedia(normOut).catch(() => null);
            const durFrames = Math.max(90, Math.floor(((normProbe?.durationSec || 12) - 0.3) * FPS));
            const uploader = cand?.uploader || cand?.["owner.screenname"] || "";
            clipFiles.push({
              relPath: `doc-assets/${projectId}/clip-${clipFiles.length + 1}.mp4`,
              query: q,
              title: String(cand?.title || "").trim(),
              credit: uploader ? `Footage: ${uploader}` : "",
              durationFrames: durFrames,
            });
          }
        } catch (clipErr) {
          if (isYtUrl(videoUrl)) recordYtResult(false);
          console.warn(`[DOC:MEDIA] Clip skipped:`, String(clipErr?.message || clipErr).slice(0, 90));
        }
      }

      // 3rd source: Wikimedia Commons real archival videos (zero API key, zero bot wall)
      if (hasBudgetLeft() && clipFiles.length < maxClips && qi < 4) {
        const wikiVids = await searchWikimediaVideos(q, 3);
        for (let wi = 0; wi < wikiVids.length && clipFiles.length < maxClips; wi++) {
          if (!hasBudgetLeft()) break;
          const wv = wikiVids[wi];
          const rawWiki = path.join(tempRawDir, `wiki-${qi}-${wi}.webm`);
          const normOut = path.join(publicStageDir, `clip-${clipFiles.length + 1}.mp4`);
          try {
            const ctrl = new AbortController();
            const timer = setTimeout(() => ctrl.abort(), 14_000);
            const res = await fetch(wv.url, { headers: { "User-Agent": "QABDocumentary/1.0" }, signal: ctrl.signal });
            clearTimeout(timer);
            if (!res.ok) continue;
            const buf = Buffer.from(await res.arrayBuffer());
            if (buf.length < 25_000) continue;
            fs.writeFileSync(rawWiki, buf);
            const wikiProbe = await probeMedia(rawWiki).catch(() => null);
            await normalizeClipTo1080p(rawWiki, normOut, {
              startOffset: 0,
              durationSec: 14,
              width: wikiProbe?.width || 0,
              height: wikiProbe?.height || 0,
            });
            if (fs.existsSync(normOut) && fs.statSync(normOut).size > 20_000) {
              const normProbe = await probeMedia(normOut).catch(() => null);
              clipFiles.push({
                relPath: `doc-assets/${projectId}/clip-${clipFiles.length + 1}.mp4`,
                query: q,
                title: wv.title,
                credit: wv.credit || "Wikimedia Commons",
                durationFrames: Math.max(90, Math.floor(((normProbe?.durationSec || 10) - 0.3) * FPS)),
              });
            }
          } catch {}
        }
      }
    } catch {}
  }
  return clipFiles;
}

export function matchBestClipForBeat(
  clipFiles = [],
  beatQueries = [],
  beatText = "",
  fallbackIdx = 0,
  excludeRelPath = "",
  usageCountMap = null
) {
  if (!Array.isArray(clipFiles) || clipFiles.length === 0) return null;
  const pool =
    excludeRelPath && clipFiles.length > 1
      ? clipFiles.filter((c) => c.relPath !== excludeRelPath)
      : clipFiles;

  const properEntities = (String(`${beatQueries.join(" ")} ${beatText}`).match(/\b[A-Z][a-zA-Z0-9'-]{2,}/g) || [])
    .map((w) => w.toLowerCase());
  const targetTokens = new Set(
    `${beatQueries.join(" ")} ${beatText}`
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 4)
  );
  const queryPhrases = (Array.isArray(beatQueries) ? beatQueries : [])
    .map((q) => String(q || "").toLowerCase().trim())
    .filter((q) => q.length >= 6);

  let bestScore = -999;
  let bestClip = null;
  for (let i = 0; i < pool.length; i++) {
    const clip = pool[i];
    const hay = `${clip.query || ""} ${clip.title || ""}`.toLowerCase();
    let score = 0;
    for (const ent of properEntities) {
      if (hay.includes(ent)) score += 2.5;
    }
    for (const tok of targetTokens) {
      if (hay.includes(tok)) score += 1;
    }
    for (const qp of queryPhrases) {
      if (hay.includes(qp)) score += 3;
    }
    if (usageCountMap instanceof Map) {
      const usedCount = Number(usageCountMap.get(clip.relPath) || 0);
      score += usedCount === 0 ? 2 : -1.2 * usedCount;
    }
    if (score > bestScore) {
      bestScore = score;
      bestClip = clip;
    }
  }
  const chosen = bestClip || pool[fallbackIdx % pool.length];
  if (chosen && usageCountMap instanceof Map) {
    usageCountMap.set(chosen.relPath, Number(usageCountMap.get(chosen.relPath) || 0) + 1);
  }
  return chosen;
}

async function tryWriteCustomThumbnail({ doc, workDir, thumbOutPath }) {
  const thumbCfg = doc?.thumbnail || {};
  if (thumbCfg.mode !== "custom") return false;

  let rawSrcPath = "";
  const repoRel = String(thumbCfg.customThumbRepoPath || "").trim();
  if (repoRel) {
    const abs = path.resolve(WORKSPACE_ROOT, repoRel);
    if (fs.existsSync(abs)) rawSrcPath = abs;
  }

  if (!rawSrcPath && typeof thumbCfg.customThumbDataUrl === "string") {
    const m = thumbCfg.customThumbDataUrl.match(/^data:image\/(png|jpeg|jpg|webp);base64,(.+)$/i);
    if (m) {
      const ext = m[1].toLowerCase() === "png" ? "png" : "jpg";
      const tmpIn = path.join(workDir, `custom-thumb-upload.${ext}`);
      fs.mkdirSync(path.dirname(tmpIn), { recursive: true });
      fs.writeFileSync(tmpIn, Buffer.from(m[2], "base64"));
      rawSrcPath = tmpIn;
    }
  }

  if (!rawSrcPath || !fs.existsSync(rawSrcPath)) return false;

  await runCommand(
    ffmpegPath,
    [
      "-y",
      "-i",
      rawSrcPath,
      "-vf",
      "scale=1280:720:force_original_aspect_ratio=increase,crop=1280:720",
      "-frames:v",
      "1",
      "-update",
      "1",
      "-q:v",
      "2",
      thumbOutPath,
    ],
    { timeoutMs: 20_000 }
  );
  return fs.existsSync(thumbOutPath) && fs.statSync(thumbOutPath).size > 10_000;
}

export async function produceDocumentary(opts = {}) {
  const queueDb = loadDocsQueue();
  const queuedDoc = opts.docId ? queueDb.items.find((d) => d.id === opts.docId) : null;

  const topic =
    opts.demo
      ? "Burna Boy"
      : queuedDoc?.topic || opts.topic || "The Rise of Artificial Intelligence";

  const projectId = opts.demo
    ? `doc_demo_${Date.now().toString(36)}`
    : queuedDoc?.id || `doc_${toKebab(topic).slice(0, 24)}_${Date.now().toString(36)}`;

  const exportsDir = path.join(WORKSPACE_ROOT, "compilations", projectId, "04_exports");
  const workDir = path.join(PATHS.automation, "tmp", projectId);
  fs.mkdirSync(exportsDir, { recursive: true });
  fs.mkdirSync(workDir, { recursive: true });

  const useCheckpoint = !opts.demo && !opts.fresh;
  const engineConfig = queuedDoc?.engineConfig || opts.engineConfig || {};
  const ckpt = useCheckpoint ? getJobCheckpoint(projectId) : null;
  const completedSet = new Set(Array.isArray(ckpt?.completedStages) ? ckpt.completedStages : []);
  let activeStage = "research";
  let research = null;
  let doc = null;

  console.log(
    `\n[DOC] === Starting Documentary Engine | project=${projectId} | demo=${opts.demo} | resume=${Boolean(ckpt && completedSet.size)} (done: ${[...completedSet].join(",") || "none"}) ===`
  );

  try {
    // 1. RESEARCH & BLUEPRINT STAGE
    activeStage = "research";
    if (useCheckpoint && completedSet.has("research") && ckpt?.data?.research && ckpt?.data?.docMeta) {
      research = ckpt.data.research;
      doc = ckpt.data.docMeta;
      console.log(`[DOC:CKPT] Resumed: skipped research & blueprint (${doc.chapters?.length || 0} chapters cached).`);
    } else {
      let titlePlan = queuedDoc?.research?.titleBreakdown || null;
      if (!opts.demo && !queuedDoc?.research?.bibliography?.length && !titlePlan) {
        titlePlan = await analyzeDocumentaryTitle(topic, {
          subjectType: opts.subjectType,
          durationMinutes: opts.durationMinutes,
          tone: opts.tone,
        });
      }

      research = opts.demo
        ? buildDemoDocumentaryResearch()
        : queuedDoc?.research?.bibliography?.length
          ? {
              topic,
              canonicalTitle: queuedDoc.canonicalTitle || topic,
              subjectType: queuedDoc.subjectType || "topic",
              ...queuedDoc.research,
            }
          : await researchDocumentaryTopic(topic, {
              subjectType: opts.subjectType === "auto" ? (titlePlan?.subjectType || "auto") : opts.subjectType,
              titlePlan,
            });

      const blueprint = opts.demo
        ? buildDemoBlueprint(research)
        : queuedDoc?.chapters?.length
          ? queuedDoc
          : await draftDocumentaryPlan({
              topic,
              subjectType: research.subjectType || "topic",
              durationMinutes: opts.durationMinutes,
              tone: opts.tone,
              thumbMood: opts.thumbMood,
              research,
              titlePlan: titlePlan || research.titleBreakdown || null,
            });

      const isScriptToVideo = queuedDoc?.creationMode === "script-to-video";
      const rawVisualStyle = String(queuedDoc?.visualStyle || opts.visualStyle || "auto").trim().toLowerCase();
      const resolvedVisualStyle =
        rawVisualStyle && rawVisualStyle !== "auto"
          ? getDirectorStylePreset(rawVisualStyle).id
          : pickBestDirectorStyle({ topic, category: queuedDoc?.category || opts.tone || "" });
      const stylePreset = getDirectorStylePreset(resolvedVisualStyle);
      doc = {
        projectId,
        creationMode: queuedDoc?.creationMode || "ai-research",
        videoFormat: queuedDoc?.videoFormat || "documentary",
        topic,
        canonicalTitle: research.canonicalTitle || topic,
        subjectType: research.subjectType || "topic",
        tone: queuedDoc?.tone || opts.tone || "investigative",
        visualStyle: resolvedVisualStyle,
        thumbMood: queuedDoc?.thumbMood || blueprint.thumbnail?.mood || opts.thumbMood || "auto",
        accentColor: blueprint.accentColor || stylePreset.accentHex || "#EF4444",
        youtubeTitle:
          isScriptToVideo && queuedDoc?.youtubeTitle
            ? queuedDoc.youtubeTitle
            : resolveDocumentaryTitle({
                topic,
                llmTitle: blueprint.youtubeTitle,
                canonicalTitle: research.canonicalTitle,
                subjectType: research.subjectType || "topic",
                research,
                tone: queuedDoc?.tone || opts.tone || "investigative",
              }),
        logline: blueprint.logline || research.summary || "",
        thumbnail: blueprint.thumbnail || {},
        chapters: Array.isArray(blueprint.chapters) ? blueprint.chapters : [],
      };

      if (!opts.demo) {
        const compactResearch = {
          topic: research.topic,
          canonicalTitle: research.canonicalTitle,
          subjectType: research.subjectType,
          summary: research.summary,
          sections: research.sections,
          bioFacts: research.bioFacts,
          verifiedSocials: research.verifiedSocials,
          socialVideoUrls: (research.socialVideoUrls || []).slice(0, 12),
          images: (research.images || []).slice(0, 8),
          bibliography: (research.bibliography || []).slice(0, 15),
          wikipediaUrl: research.wikipediaUrl,
        };
        markStageCompleted(projectId, "research", {
          action: "render-documentary",
          title: doc.youtubeTitle,
          research: compactResearch,
          docMeta: doc,
        });
      }
    }

    const docMaxFrames = doc.creationMode === "script-to-video" ? 720 * FPS : MAX_DOC_FRAMES;

    // 3. Bundle Remotion project FIRST and stage assets inside serveUrl/public/doc-assets/<projectId>/
    const serveUrl = await getBundleUrl();
    const publicStageDir = path.join(serveUrl, "public", "doc-assets", projectId);
    fs.mkdirSync(publicStageDir, { recursive: true });

    // 4. THUMBNAIL STAGE
    activeStage = "thumbnail";
    const resolvedThumbMode = normalizeThumbnailMode(
      opts.thumbMode || doc?.thumbnail?.mode || doc?.thumbMode || "video-frame"
    );
    const thumbOutPath = path.join(exportsDir, `${projectId}_THUMB.jpg`);
    if (resolvedThumbMode === "video-frame") {
      console.log("[DOC:THUMB] Video Frame mode enabled; skipping designed thumbnail and grabbing sharpest frame after render.");
    } else if (
      useCheckpoint &&
      completedSet.has("thumbnail") &&
      restoreCheckpointArtifact(projectId, "thumbnail", "thumb.jpg", thumbOutPath)
    ) {
      console.log(`[DOC:CKPT] Resumed: restored 1280x720 thumbnail -> ${thumbOutPath}`);
    } else {
      const usedCustomThumb = await tryWriteCustomThumbnail({ doc, workDir, thumbOutPath });
      if (usedCustomThumb) {
        console.log(`[DOC:THUMB] Used uploaded custom 1280x720 thumbnail -> ${thumbOutPath}`);
      } else {
        const thumbProps = await buildCartoonThumbnailAssets({
          doc,
          research,
          workDir,
          publicStageDir,
          demoMode: Boolean(opts.demo),
          cutoutModel: engineConfig.cutoutModel || "",
        });
        const thumbComposition = await selectComposition({
          serveUrl,
          id: "QabDocumentaryThumb",
          inputProps: thumbProps,
        });
        await renderStill({
          composition: thumbComposition,
          serveUrl,
          output: thumbOutPath,
          imageFormat: "jpeg",
          jpegQuality: 90,
          inputProps: thumbProps,
        });
        console.log(`[DOC:THUMB] Rendered 1280x720 pro documentary thumbnail -> ${thumbOutPath}`);
      }
      if (!opts.demo && fs.existsSync(thumbOutPath)) {
        saveCheckpointArtifact(projectId, "thumbnail", thumbOutPath, "thumb.jpg");
        markStageCompleted(projectId, "thumbnail");
      }
    }

    // 5. MEDIA HARVEST STAGE
    activeStage = "media";
    const isMusician = opts.demo ? true : detectMusicianSubject(research, topic);
    const localImages = [];
    const flatBeats = [];
    for (const ch of doc.chapters) {
      for (const b of ch.beats || []) flatBeats.push(b);
    }

    let clipFiles = [];
    const beatAiVideos = new Map();
    const beatEntityImages = new Map();
    const beatMusicSnippets = new Map();

    const cachedMedia = useCheckpoint && completedSet.has("media") ? ckpt?.data?.media : null;
    let mediaRestored = false;
    if (cachedMedia && Array.isArray(cachedMedia.assetFiles) && cachedMedia.assetFiles.length > 0) {
      let restoredCount = 0;
      for (const fname of cachedMedia.assetFiles) {
        const ok = restoreCheckpointArtifact(projectId, "media", fname, path.join(publicStageDir, fname));
        if (ok) restoredCount++;
      }
      if (restoredCount > 0) {
        clipFiles = Array.isArray(cachedMedia.clipFiles) ? cachedMedia.clipFiles : [];
        for (const li of cachedMedia.localImages || []) localImages.push(li);
        for (const [k, v] of cachedMedia.beatEntityImages || []) beatEntityImages.set(k, v);
        for (const [k, v] of cachedMedia.beatAiVideos || []) beatAiVideos.set(k, v);
        for (const [k, v] of cachedMedia.beatMusicSnippets || []) beatMusicSnippets.set(k, v);
        mediaRestored = true;
        console.log(`[DOC:CKPT] Resumed: restored ${restoredCount} media asset files (${clipFiles.length} video clips).`);
      }
    }

    if (!mediaRestored) {
      if (!opts.demo) {
        for (let i = 0; i < Math.min(8, (research.images || []).length); i++) {
          const imgUrl = research.images[i]?.url;
          const dst = path.join(publicStageDir, `img-${i + 1}.jpg`);
          const got = await downloadImageSafe(imgUrl, dst);
          if (got) {
            const dims = readImageDimensions(got) || { width: 1280, height: 720, aspectRatio: 1.778 };
            localImages.push({
              relPath: `doc-assets/${projectId}/img-${i + 1}.jpg`,
              aspectRatio: dims.aspectRatio,
              credit: "",
            });
          }
        }
      }

      if (opts.demo) {
        const demoClip = path.join(publicStageDir, "demo-bg.mp4");
        await generateDemoAmbientVideo(demoClip, 10, "192234");
        clipFiles.push({
          relPath: `doc-assets/${projectId}/demo-bg.mp4`,
          query: doc.canonicalTitle,
          title: "Demo Showcase Reel",
          credit: "",
          durationFrames: 9 * FPS,
        });
        const soulBed = path.join(PATHS.automation, "public", "audio", "music", "doc-soul-lofi.mp3");
        if (fs.existsSync(soulBed)) {
          const demoSnippetRel = `doc-assets/${projectId}/demo-song.mp3`;
          fs.copyFileSync(soulBed, path.join(publicStageDir, "demo-song.mp3"));
          beatMusicSnippets.set("ch-2-b1", {
            audioSrc: demoSnippetRel,
            trackName: "Like to Party / Stadium Fusion",
            artistName: "Burna Boy",
            releaseYear: "2021",
          });
        }
      } else {
        const allQueries = [];
        for (const b of flatBeats) {
          allQueries.push(...extractBeatVisualQueries(b, doc.canonicalTitle, research));
        }
        let socialVideoUrls = Array.isArray(research.socialVideoUrls) ? research.socialVideoUrls : [];
        if (socialVideoUrls.length === 0) {
          const socFallback = await searchSocialFindings(topic, {
            subjectName: doc.canonicalTitle,
            verifiedSocials: research.verifiedSocials || [],
            extraQueries: allQueries.slice(0, 2),
            maxPerPlatform: 4,
          }).catch(() => ({ socialVideoUrls: [] }));
          socialVideoUrls = socFallback.socialVideoUrls || [];
        }
        // Add user-pasted non-video reference URLs (e.g. sec.gov, ftc.gov, official blogs) into bibliography citations
        const beatCustomMedia = flatBeats
          .map((b) => String(b?.customMediaUrl || "").trim())
          .filter((u) => /^https?:\/\//i.test(u))
          .map((url) => ({
            url,
            platform: "editor",
            credit: "Editor Media",
            isVideoCandidate: /\.(mp4|webm|mov)(\?|$)/i.test(url) || /youtube\.com|youtu\.be|dailymotion\.com|tiktok\.com/i.test(url),
          }));
        const combinedCustomMedia = [
          ...(Array.isArray(queuedDoc?.customMediaUrls) ? queuedDoc.customMediaUrls : []),
          ...beatCustomMedia,
        ];
        if (combinedCustomMedia.length > 0) {
          const existingBib = Array.isArray(research.bibliography) ? [...research.bibliography] : [];
          const seenBib = new Set(existingBib.map((b) => String(b?.url || "").toLowerCase()));
          for (const ref of combinedCustomMedia) {
            const u = String(ref?.url || "").trim();
            if (!u || ref?.isVideoCandidate || seenBib.has(u.toLowerCase())) continue;
            seenBib.add(u.toLowerCase());
            existingBib.push({
              id: existingBib.length + 1,
              title: `Reference Source (${ref.credit || ref.platform || "Web"})`,
              publisher: ref.credit || "Reference",
              url: u,
              type: "reference",
            });
          }
          research.bibliography = existingBib;
        }

        clipFiles = await harvestRealVideoClips(
          topic,
          doc.canonicalTitle,
          allQueries.length ? allQueries : [`${doc.canonicalTitle} documentary`, `${doc.canonicalTitle} interview`],
          workDir,
          publicStageDir,
          projectId,
          {
            socialVideoUrls,
            customMediaUrls: combinedCustomMedia,
            maxClips: 10,
            smartEditing: engineConfig.smartEditing !== false,
          }
        );

        // Fetch landscape-preferred entity stills first so Wan2.2 can animate real documentary frames (I2V)
        const beatImageAbsPaths = new Map();
        for (let bi = 0; bi < Math.min(12, flatBeats.length); bi++) {
          const b = flatBeats[bi];
          const bQueries = extractBeatVisualQueries(b, doc.canonicalTitle, research);
          const entityImgPath = path.join(publicStageDir, `entity-${bi + 1}.jpg`);
          let fetched = bQueries.length ? await fetchBeatEntityImage(bQueries[0], entityImgPath, { preferLandscape: true }) : null;
          if (fetched) {
            beatEntityImages.set(b.id || `idx-${bi}`, {
              relPath: `doc-assets/${projectId}/entity-${bi + 1}.jpg`,
              aspectRatio: fetched.aspectRatio || 1.778,
              credit: "",
            });
            beatImageAbsPaths.set(bi, entityImgPath);
          } else if (bi < 5 && b.aiVideoPrompt) {
            const aiStillPath = path.join(workDir, `still-${bi + 1}.png`);
            const stillRes = await generateFreeAiImage({
              prompt: `${b.aiVideoPrompt}, 35mm documentary still photograph, wide 16:9 composition, realistic lighting, no text`,
              outPath: aiStillPath,
              width: 1280,
              height: 720,
              seed: 300 + bi,
            });
            if (stillRes?.path && fs.existsSync(stillRes.path)) {
              const stagedStillPath = path.join(publicStageDir, `still-${bi + 1}.png`);
              fs.copyFileSync(stillRes.path, stagedStillPath);
              beatEntityImages.set(b.id || `idx-${bi}`, {
                relPath: `doc-assets/${projectId}/still-${bi + 1}.png`,
                aspectRatio: 1.778,
                credit: "",
              });
              beatImageAbsPaths.set(bi, stagedStillPath);
            }
          }
        }

        // Generate up to 1-2 bespoke 16:9 Wan2.2 / LTX-Video AI cinema clips (skipped when aiVideoEngine="off")
        const resolvedAiEngine = String(engineConfig.aiVideoEngine || process.env.AI_VIDEO_ENGINE || "auto")
          .trim()
          .toLowerCase();
        const maxAiClips = resolvedAiEngine === "off" || resolvedAiEngine === "none" ? 0 : clipFiles.length >= 4 ? 1 : 2;
        let aiVidCount = 0;
        for (let bi = 0; bi < flatBeats.length && aiVidCount < maxAiClips; bi++) {
          if (bi !== 0 && bi % 3 !== 2) continue;
          const b = flatBeats[bi];
          const prompt = b.aiVideoPrompt || `${doc.canonicalTitle}: ${b.onScreenTitle || b.narration.slice(0, 90)}`;
          const outMp4 = path.join(publicStageDir, `ai-clip-${aiVidCount + 1}.mp4`);
          const inputImagePath = beatImageAbsPaths.get(bi) || "";
          const genVid = await generateFreeAiVideo({
            prompt,
            outMp4Path: outMp4,
            inputImagePath,
            aspect: "16:9",
            durationSec: 3.5,
            seed: 42 + bi,
            timeoutMs: 65_000,
            engine: resolvedAiEngine,
          });
          if (genVid?.path) {
            console.log(
              `[DOC:WAN2.2] Generated beat ${bi + 1} cinema clip (${genVid.provider || genVid.model}) -> ${path.basename(outMp4)}`
            );
            const entry = {
              relPath: `doc-assets/${projectId}/ai-clip-${aiVidCount + 1}.mp4`,
              query: prompt,
              title: b.onScreenTitle || doc.canonicalTitle,
              credit: genVid.credit,
              durationFrames: Math.max(60, Math.floor((genVid.durationSec || 3.5) * FPS)),
            };
            beatAiVideos.set(b.id || `idx-${bi}`, entry);
            clipFiles.push(entry);
            aiVidCount++;
          }
        }

        if (isMusician) {
          const snippets = await fetchArtistMusicSnippets({
            artistName: doc.canonicalTitle,
            beats: flatBeats,
            workDir,
            publicStageDir,
            projectId,
            maxSnippets: 2,
          });
          for (const sn of snippets) {
            const bKey = flatBeats[sn.matchedBeatIndex]?.id || `idx-${sn.matchedBeatIndex}`;
            beatMusicSnippets.set(bKey, {
              audioSrc: sn.audioRel,
              coverSrc: sn.coverRel,
              trackName: sn.trackName,
              artistName: sn.artistName,
              releaseYear: sn.releaseYear,
            });
          }
        }

        // Persist gathered media assets + manifest into checkpoint cache
        const savedMediaFiles = new Set();
        const trySaveRel = (rel) => {
          if (!rel) return;
          const fname = path.basename(rel);
          const abs = path.join(publicStageDir, fname);
          if (fs.existsSync(abs) && saveCheckpointArtifact(projectId, "media", abs, fname)) {
            savedMediaFiles.add(fname);
          }
        };
        for (const c of clipFiles) trySaveRel(c?.relPath);
        for (const im of localImages) trySaveRel(im?.relPath);
        for (const im of beatEntityImages.values()) trySaveRel(im?.relPath);
        for (const sn of beatMusicSnippets.values()) {
          trySaveRel(sn?.audioSrc);
          trySaveRel(sn?.coverSrc);
        }
        markStageCompleted(projectId, "media", {
          media: {
            assetFiles: Array.from(savedMediaFiles),
            clipFiles,
            localImages,
            beatEntityImages: Array.from(beatEntityImages.entries()),
            beatAiVideos: Array.from(beatAiVideos.entries()),
            beatMusicSnippets: Array.from(beatMusicSnippets.entries()),
          },
        });
      }
    }

    console.log(
      `[DOC:STAGE] Media stage complete (${clipFiles.length} video clips, ${localImages.length} images, ${beatEntityImages.size} entity stills).`
    );

    // 6. VOICEOVER & TIMING STAGE
    activeStage = "voiceover";
    doc.chapters = coalesceDocumentaryChapters(deduplicateDocumentaryChapters(doc.chapters));
    let renderedBeats = [];
    let chapterTimestamps = [];
    let cursorFrames = Math.max(0, COLD_OPEN_FRAMES - TRANSITION_FRAMES);
    let musicSrc = "";
    let heroImageSrc = undefined;

    const cachedVo = useCheckpoint && completedSet.has("voiceover") ? ckpt?.data?.voiceover : null;
    let voRestored = false;
    if (cachedVo && Array.isArray(cachedVo.renderedBeats) && cachedVo.renderedBeats.length > 0) {
      let allAudioOk = true;
      for (const rb of cachedVo.renderedBeats) {
        if (rb.audioSrc) {
          const fname = path.basename(rb.audioSrc);
          const ok = restoreCheckpointArtifact(projectId, "voiceover", fname, path.join(publicStageDir, fname));
          if (!ok) {
            allAudioOk = false;
            break;
          }
        }
      }
      if (allAudioOk) {
        renderedBeats = cachedVo.renderedBeats;
        chapterTimestamps = Array.isArray(cachedVo.chapterTimestamps) ? cachedVo.chapterTimestamps : [];
        cursorFrames = Number(cachedVo.cursorFrames) || cursorFrames;
        musicSrc = cachedVo.musicSrc || "";
        heroImageSrc = cachedVo.heroImageSrc;
        voRestored = true;
        console.log(`[DOC:CKPT] Resumed: restored voiceover & captions for ${renderedBeats.length} beats.`);
      }
    }

    if (!voRestored) {
      console.log(`[DOC:STAGE] Starting voiceover & captions for ${doc.chapters.length} chapters...`);
      let globalBeatIdx = 0;
      let lastClipRelPath = "";
      let lastResolvedLayout = "";
      let sameLayoutStreak = 0;
      const rhythmCycle = ["cinema-broll", "narrative-flow", "impact-word", "quote-spotlight", "timeline-arc"];
      const clipCursorMap = new Map();
      const clipUsageCountMap = new Map();

      const timelineSummary = (research.sections || [])
        .slice(0, 4)
        .map((sec, idx) => ({
          year: idx === 0 ? research.bioFacts?.born || research.bioFacts?.founded || "START" : `ERA ${idx + 1}`,
          label: sec,
          active: idx === 1,
        }));

      for (let cIdx = 0; cIdx < doc.chapters.length; cIdx++) {
        const ch = doc.chapters[cIdx];
        const chBeats = Array.isArray(ch.beats) ? ch.beats : [];
        chapterTimestamps.push({
          title: ch.title || `Chapter ${cIdx + 1}`,
          startSec: Math.round(cursorFrames / FPS),
        });

        for (let bIdx = 0; bIdx < chBeats.length; bIdx++) {
          const b = chBeats[bIdx];
          globalBeatIdx++;
          const narration = sanitizeDocumentaryNarration(b.narration || "", { maxChars: 440 });
          const voFilename = `beat-${globalBeatIdx}.mp3`;
          const voAbs = path.join(publicStageDir, voFilename);
          let voRel = "";
          let audioDurSec = 3.2;
          let captions = [];

          if (narration) {
            if (opts.demo) {
              audioDurSec = Math.max(2.6, Math.min(4.2, narration.split(/\s+/).length * 0.24));
              await generateSilentDemoMp3(voAbs, audioDurSec);
              voRel = `doc-assets/${projectId}/${voFilename}`;
              captions = buildDocumentaryCaptionPages(buildUniformTimedWords(narration, audioDurSec));
            } else {
              const ttsRes = await synthesizeSpeechToMp3({
                text: narration,
                outMp3Path: voAbs,
                style: "documentary",
                voice: process.env.DOC_TTS_VOICE?.trim() || "en-US-AndrewMultilingualNeural",
                rate: process.env.DOC_TTS_RATE?.trim() || "-4%",
                pitch: process.env.DOC_TTS_PITCH?.trim() || "-2Hz",
                speed: 0.94,
              });
              if (ttsRes?.ok && fs.existsSync(voAbs)) {
                await polishNarrationAudio(voAbs, voAbs).catch(() => null);
                voRel = `doc-assets/${projectId}/${voFilename}`;
                const probed = await probeMedia(voAbs);
                audioDurSec = Math.max(2.5, probed.durationSec || 4);
                try {
                  const prevStt = process.env.WHISPER_ENGINE;
                  if (engineConfig.sttEngine) {
                    process.env.WHISPER_ENGINE = String(engineConfig.sttEngine);
                  }
                  const tr = await transcribeClip(voAbs, workDir);
                  if (engineConfig.sttEngine) {
                    if (prevStt === undefined) delete process.env.WHISPER_ENGINE;
                    else process.env.WHISPER_ENGINE = prevStt;
                  }
                  const words = tr?.words?.length ? tr.words : buildUniformTimedWords(narration, audioDurSec);
                  captions = buildDocumentaryCaptionPages(words);
                } catch {
                  captions = buildDocumentaryCaptionPages(buildUniformTimedWords(narration, audioDurSec));
                }
              } else {
                audioDurSec = Math.max(3.0, Math.min(18, narration.split(/\s+/).length * 0.36));
                captions = buildDocumentaryCaptionPages(buildUniformTimedWords(narration, audioDurSec));
              }
            }
          }

          const isChapterOpener = bIdx === 0;
          const openerPad = isChapterOpener ? (opts.demo ? 1.2 : 1.45) : 0.45;
          console.log(`[DOC:VO] Beat ${globalBeatIdx} (${audioDurSec.toFixed(1)}s, ${captions.length} caption pages) ready.`);
          const requestedDurSec = Number(b.durationSec);
          const minFramesFromVo = Math.max(60, Math.round((audioDurSec + openerPad) * FPS));
          const beatFrames =
            Number.isFinite(requestedDurSec) && requestedDurSec >= 2
              ? voRel
                ? Math.max(minFramesFromVo, Math.round(requestedDurSec * FPS))
                : Math.max(60, Math.round(requestedDurSec * FPS))
              : minFramesFromVo;

          if (cursorFrames + beatFrames + 300 > docMaxFrames) {
            console.warn(`[DOC] Reached ${Math.round(docMaxFrames / FPS)}s runtime ceiling; closing chapters cleanly.`);
            break;
          }

          const beatQueries = extractBeatVisualQueries(b, doc.canonicalTitle, research);
          const aiVidPick = beatAiVideos.get(b.id) || beatAiVideos.get(`idx-${globalBeatIdx - 1}`) || null;
          const clipPick =
            aiVidPick ||
            matchBestClipForBeat(
              clipFiles,
              beatQueries,
              narration,
              globalBeatIdx - 1,
              lastClipRelPath,
              clipUsageCountMap
            );
          if (clipPick?.relPath) lastClipRelPath = clipPick.relPath;
          const prevClipCursor = clipPick?.relPath ? clipCursorMap.get(clipPick.relPath) || 0 : 0;
          const maxStartFrame = Math.max(0, Number(clipPick?.durationFrames || 120) - 45);
          const bgVideoStartFrame = maxStartFrame > 0 ? prevClipCursor % maxStartFrame : 0;
          if (clipPick?.relPath) {
            clipCursorMap.set(clipPick.relPath, bgVideoStartFrame + Math.min(beatFrames, 150));
          }
          const secondaryClip =
            clipFiles.length > 1
              ? clipFiles.find((c) => c.relPath !== clipPick?.relPath) || null
              : null;
          const entityImg = beatEntityImages.get(b.id) || beatEntityImages.get(`idx-${globalBeatIdx - 1}`);
          const imgPick = entityImg || (localImages.length > 0 ? localImages[(globalBeatIdx - 1) % localImages.length] : null);
          const snippetPick = beatMusicSnippets.get(b.id) || beatMusicSnippets.get(`idx-${globalBeatIdx - 1}`) || undefined;

          const visualCues = [];
          if (clipPick?.relPath) {
            visualCues.push({
              kind: "video",
              src: clipPick.relPath,
              videoStartFrame: bgVideoStartFrame,
              videoDurationFrames: clipPick.durationFrames,
              aspectRatio: 1.778,
              credit: clipPick.credit || "",
            });
          }
          if (imgPick?.relPath) {
            visualCues.push({
              kind: "photo",
              src: imgPick.relPath,
              aspectRatio: imgPick.aspectRatio || 1.778,
              credit: imgPick.credit || "",
            });
          }
          if (beatFrames >= 135 && secondaryClip?.relPath) {
            visualCues.push({
              kind: "video",
              src: secondaryClip.relPath,
              videoDurationFrames: secondaryClip.durationFrames,
              aspectRatio: 1.778,
              credit: secondaryClip.credit || "",
            });
          } else if (beatFrames >= 135 && localImages.length > 0) {
            const altImg = localImages.find((im) => im.relPath !== imgPick?.relPath);
            if (altImg?.relPath) {
              visualCues.push({
                kind: "photo",
                src: altImg.relPath,
                aspectRatio: altImg.aspectRatio || 1.778,
                credit: altImg.credit || "",
              });
            }
          }

          const matchedSocial =
            (research.verifiedSocials || []).find((s) => s.platform === b.socialPlatform) ||
            (research.verifiedSocials || [])[0];

          const citIds = Array.isArray(b.citationIds) && b.citationIds.length ? b.citationIds : [1];
          const primaryBib = (research.bibliography || []).find((src) => src.id === citIds[0]);
          const citationLabel = primaryBib
            ? `[${primaryBib.id}] ${primaryBib.publisher}`
            : research.wikipediaUrl
              ? "[1] Wikipedia"
              : "";

          let resolvedLayout = snippetPick ? "music-moment" : b.layout || "narrative-flow";
          if (!snippetPick && resolvedLayout === lastResolvedLayout) {
            sameLayoutStreak++;
            if (sameLayoutStreak >= 2) {
              const alt = rhythmCycle[(globalBeatIdx + cIdx) % rhythmCycle.length];
              resolvedLayout = alt === resolvedLayout ? rhythmCycle[(globalBeatIdx + cIdx + 1) % rhythmCycle.length] : alt;
              sameLayoutStreak = 0;
            }
          } else {
            sameLayoutStreak = 0;
          }
          lastResolvedLayout = resolvedLayout;

          const cleanHighlight = pickCleanEditorialHighlight(narration, b.onScreenTitle);

          renderedBeats.push({
            id: b.id || `doc-beat-${globalBeatIdx}`,
            chapterIndex: cIdx + 1,
            chapterTitle: ch.title || `Chapter ${cIdx + 1}`,
            chapterEra: ch.eraLabel || "",
            isChapterOpener,
            layout: resolvedLayout,
            narration,
            durationInFrames: beatFrames,
            audioSrc: voRel || undefined,
            captions,
            bgVideoSrc: clipPick?.relPath || undefined,
            bgVideoStartFrame: clipPick?.relPath ? bgVideoStartFrame : undefined,
            bgVideoDurationFrames: clipPick?.durationFrames || undefined,
            bgImageSrc: imgPick?.relPath || undefined,
            bgImageAspect: imgPick?.aspectRatio || 1.778,
            emphasisWords: Array.isArray(b.emphasisWords) ? b.emphasisWords : undefined,
            sourceCredit: clipPick?.credit || imgPick?.credit || "",
            visualCues: visualCues.length ? visualCues : undefined,
            mediaCredit: clipPick?.credit || imgPick?.credit || "",
            onScreenTitle: b.onScreenTitle || ch.title || "",
            pressHeadline: String(b.onScreenTitle || ch.title || "").slice(0, 56),
            highlightText: cleanHighlight,
            quoteText: resolvedLayout === "quote-spotlight" ? (b.quoteText || cleanHighlight || b.onScreenTitle) : undefined,
            quoteAuthor: resolvedLayout === "quote-spotlight" ? (b.quoteAuthor || doc.canonicalTitle) : undefined,
            bullets: Array.isArray(b.bullets) ? b.bullets : undefined,
            statValue: b.statValue || undefined,
            statLabel: b.statLabel || undefined,
            social: resolvedLayout === "social-spotlight" ? matchedSocial : undefined,
            timelineNodes: resolvedLayout === "timeline-arc" && timelineSummary.length ? timelineSummary : undefined,
            musicSnippet: snippetPick,
            citationLabel,
            transitionIn: VALID_EDITOR_TRANSITIONS.has(String(b.transitionIn || "")) ? b.transitionIn : undefined,
            sfx: isChapterOpener ? "whoosh" : "none",
          });

          cursorFrames += Math.max(30, beatFrames - TRANSITION_FRAMES);
        }
        if (cursorFrames + 360 >= docMaxFrames) break;
      }

      const musicDir = path.join(PATHS.automation, "public", "audio", "music");
      const userTransitionsByIndex = new Map();
      renderedBeats.forEach((rb, idx) => {
        if (rb.transitionIn && VALID_EDITOR_TRANSITIONS.has(rb.transitionIn)) {
          userTransitionsByIndex.set(idx, rb.transitionIn);
        }
      });
      renderedBeats = assignShotcraftRecipesToBeats(renderedBeats, {
        visualStyle: doc.visualStyle || "cinematic-hybrid",
      });
      renderedBeats = planMotionGraphicsForBeats(renderedBeats, {
        visualStyle: doc.visualStyle || "cinematic-hybrid",
        localImages,
        research,
        topic: doc.canonicalTitle || topic,
      });
      renderedBeats.forEach((rb, idx) => {
        const manualT = userTransitionsByIndex.get(idx);
        if (manualT && VALID_EDITOR_TRANSITIONS.has(manualT)) {
          rb.transitionIn = manualT;
        }
      });
      if (!opts.demo && engineConfig.musicEngine === "ace-step") {
        const aceOut = path.join(publicStageDir, "acestep-score.mp3");
        const acePrompt = buildDocumentaryScorePrompt({
          topic: doc.canonicalTitle || topic,
          tone: doc.tone,
          isMusician,
        });
        const aceRes = await generateAceStepScore({
          prompt: acePrompt,
          outMp3Path: aceOut,
          durationSec: 60,
          timeoutMs: 50_000,
        });
        if (aceRes?.ok) {
          musicSrc = `doc-assets/${projectId}/acestep-score.mp3`;
          console.log(`[DOC:MUSIC] Generated MIT ACE-Step original underscore -> ${musicSrc}`);
        }
      }
      if (!musicSrc) {
        musicSrc = pickDocumentaryScore({
          tone: doc.tone,
          isMusician,
          topic: doc.canonicalTitle || topic,
          musicDir,
        });
      }
      heroImageSrc = localImages[0]?.relPath || renderedBeats[0]?.bgImageSrc || undefined;

      if (!opts.demo) {
        for (const rb of renderedBeats) {
          if (rb.audioSrc) {
            const fname = path.basename(rb.audioSrc);
            const abs = path.join(publicStageDir, fname);
            saveCheckpointArtifact(projectId, "voiceover", abs, fname);
          }
        }
        markStageCompleted(projectId, "voiceover", {
          voiceover: {
            renderedBeats,
            chapterTimestamps,
            cursorFrames,
            musicSrc,
            heroImageSrc,
          },
        });
      }
    }

    // 7. RENDER 1080p MP4 STAGE
    activeStage = "render";
    const finalVideoPath = path.join(exportsDir, `${projectId}_FINAL.mp4`);
    let renderedDurationSec = Number(ckpt?.data?.render?.durationSec || 0);

    if (
      useCheckpoint &&
      completedSet.has("render") &&
      restoreCheckpointArtifact(projectId, "render", "final.mp4", finalVideoPath) &&
      fs.existsSync(finalVideoPath) &&
      fs.statSync(finalVideoPath).size > 50_000
    ) {
      if (!renderedDurationSec) {
        const p = await probeMedia(finalVideoPath).catch(() => null);
        renderedDurationSec = Math.round(p?.durationSec || cursorFrames / FPS);
      }
      console.log(`[DOC:CKPT] Resumed: restored final rendered MP4 (${renderedDurationSec}s) -> ${finalVideoPath}`);
    } else {
      const musicDirForEditor = path.join(PATHS.automation, "public", "audio", "music");
      const userTMap = new Map();
      flatBeats.forEach((fb, idx) => {
        const tr = String(fb?.transitionIn || "").trim();
        if (VALID_EDITOR_TRANSITIONS.has(tr)) userTMap.set(idx, tr);
      });
      const editorApplied = applyDocumentaryEditorTimeline({
        doc,
        renderedBeats,
        userTransitionsByIndex: userTMap,
        musicDir: musicDirForEditor,
        defaultMusicSrc: musicSrc,
        defaultMusicVolume: 0.085,
      });

      const jobProps = {
        projectId,
        topic,
        subjectType: doc.subjectType,
        title: doc.youtubeTitle,
        subtitle: doc.logline,
        tone: doc.tone,
        visualStyle: doc.visualStyle || "cinematic-hybrid",
        accentColor: doc.accentColor,
        brandName: "QAB",
        brandHandle: "@qabid1",
        fps: FPS,
        durationInFrames: Math.min(docMaxFrames, Math.max(90, cursorFrames + 300)),
        showCaptions: editorApplied.showCaptions,
        beats: editorApplied.beats,
        verifiedSocials: research.verifiedSocials || [],
        bibliography: research.bibliography || [],
        musicSrc: editorApplied.musicSrc,
        musicBaseVolume: editorApplied.musicBaseVolume,
        heroImageSrc,
      };

      const composition = await selectComposition({
        serveUrl,
        id: "QabDocumentary",
        inputProps: jobProps,
      });

      console.log(
        `[DOC:RENDER] Rendering 1920x1080 Documentary (${(composition.durationInFrames / FPS).toFixed(1)}s, ${renderedBeats.length} beats)...`
      );
      let lastLoggedPct = -1;
      await renderMedia({
        composition,
        serveUrl,
        codec: "h264",
        imageFormat: "jpeg",
        jpegQuality: 88,
        x264Preset: "veryfast",
        crf: 21,
        audioCodec: "aac",
        audioBitrate: "192k",
        concurrency: Math.max(2, Math.min(4, os.cpus().length)),
        chromiumOptions: getRemotionChromiumOptions(),
        timeoutInMilliseconds: 120_000,
        outputLocation: finalVideoPath,
        inputProps: jobProps,
        onProgress: ({ progress }) => {
          const pct = Math.floor((Number(progress) || 0) * 10) * 10;
          if (pct >= 10 && pct > lastLoggedPct) {
            lastLoggedPct = pct;
            console.log(`[DOC:RENDER] Progress: ${pct}%`);
          }
        },
      });
      console.log(`[DOC:RENDER] Exported MP4 -> ${finalVideoPath}`);
      renderedDurationSec = Math.round(composition.durationInFrames / FPS);
      if (!opts.demo && fs.existsSync(finalVideoPath)) {
        saveCheckpointArtifact(projectId, "render", finalVideoPath, "final.mp4");
        markStageCompleted(projectId, "render", {
          render: { durationSec: renderedDurationSec },
        });
      }
    }

    if (resolvedThumbMode === "video-frame" && fs.existsSync(finalVideoPath)) {
      const frameThumb = await extractBestVideoFrameThumbnail({
        videoPath: finalVideoPath,
        outPath: thumbOutPath,
        aspect: "16:9",
        workDir,
        durationSec: renderedDurationSec,
        skipStartSec: renderedDurationSec > 25 ? 4.2 : 0.8,
        skipEndSec: renderedDurationSec > 25 ? 11 : 0.8,
      });
      console.log(
        `[DOC:THUMB] Extracted sharpest video frame (t=${frameThumb.timestampSec}s, yAvg=${frameThumb.yAvg}, score=${frameThumb.score}) -> ${thumbOutPath}`
      );
      if (!opts.demo && fs.existsSync(thumbOutPath)) {
        saveCheckpointArtifact(projectId, "thumbnail", thumbOutPath, "thumb.jpg");
        markStageCompleted(projectId, "thumbnail");
      }
    }

    // 8. Build description & UPLOAD TO YOUTUBE STAGE
    activeStage = "upload";
    const fullDescription = formatYouTubeDocumentaryDescription({
      summary: doc.logline,
      chapters: chapterTimestamps,
      socials: research.verifiedSocials || [],
      bibliography: research.bibliography || [],
      topic: doc.canonicalTitle,
    });

    let youtubeUrl = "";
    let statusStr = "RENDERED";
    if (!opts.demo && !opts.dryRun && !opts.skipUpload) {
      const authStatus = checkYouTubeAuthFiles();
      if (!authStatus.ready) {
        console.warn("[DOC:UPLOAD] YouTube OAuth not configured; keeping rendered files locally.");
      } else {
        const up = await uploadShortToYouTube({
          projectId,
          videoPath: finalVideoPath,
          thumbnailPath: thumbOutPath,
          candidate: {
            clipId: `doc:${projectId}`,
            streamerName: doc.canonicalTitle,
            platform: "DOCUMENTARY",
            title: doc.youtubeTitle,
          },
          direction: {
            youtubeTitle: doc.youtubeTitle,
            hookHeadline: doc.youtubeTitle,
            youtubeDescription: fullDescription,
            tags: [
              doc.canonicalTitle,
              `${doc.canonicalTitle} documentary`,
              "documentary",
              "video essay",
              "QAB documentary",
            ],
          },
          formatLabel: "Documentary (16:9)",
          isLongForm: true,
          categoryIdOverride: "27",
        });
        youtubeUrl = up.youtubeUrl;
        statusStr = "PUBLISHED";
      }
    }

    // 9. Update _queue/documentaries.json + mark checkpoint COMPLETED
    if (!opts.demo) {
      const idx = queueDb.items.findIndex((item) => item.id === projectId);
      const updatedRecord = {
        ...(idx >= 0 ? queueDb.items[idx] : {}),
        id: projectId,
        topic,
        canonicalTitle: doc.canonicalTitle,
        subjectType: doc.subjectType,
        youtubeTitle: doc.youtubeTitle,
        youtubeDescription: fullDescription,
        status: statusStr,
        pausedStage: "",
        pauseReason: "",
        youtubeUrl,
        renderedAt: new Date().toISOString(),
        durationSec: renderedDurationSec,
      };
      if (idx >= 0) queueDb.items[idx] = updatedRecord;
      else queueDb.items.unshift(updatedRecord);
      queueDb.items = queueDb.items.slice(0, 40);
      saveDocsQueue(queueDb);

      completeJobCheckpoint(projectId, {
        title: doc.youtubeTitle,
        youtubeUrl,
      });
      try {
        fs.rmSync(getCheckpointAssetDir(projectId), { recursive: true, force: true });
      } catch {}

      writeEngineStatus({
        state: "healthy",
        action: "render-documentary",
        proposalId: projectId,
        category: "published",
        errorSummary: "",
        diagnosis: "",
        fixSummary: "",
        userActionRequired: "",
      });
    }

    // Cleanup staged bundle media
    try {
      fs.rmSync(publicStageDir, { recursive: true, force: true });
      fs.rmSync(workDir, { recursive: true, force: true });
    } catch {}

    return {
      projectId,
      videoPath: finalVideoPath,
      thumbnailPath: thumbOutPath,
      youtubeUrl,
      status: statusStr,
      durationSec: renderedDurationSec,
    };
  } catch (err) {
    if (!opts.demo) {
      const summary = summarizeError(err);
      pauseJobAtStage(projectId, activeStage, summary, {
        action: "render-documentary",
        title: doc?.youtubeTitle || topic,
        docId: projectId,
      });

      try {
        const curDb = loadDocsQueue();
        const idx = curDb.items.findIndex((item) => item.id === projectId);
        if (idx >= 0 && curDb.items[idx].status !== "PUBLISHED") {
          curDb.items[idx] = {
            ...curDb.items[idx],
            status: "PAUSED",
            pausedStage: activeStage,
            pauseReason: summary,
            updatedAt: new Date().toISOString(),
          };
          saveDocsQueue(curDb);
        }
      } catch {}

      try {
        writeEngineStatus({
          state: "paused",
          action: "render-documentary",
          proposalId: projectId,
          category: activeStage,
          errorSummary: summary,
          diagnosis: `Paused at "${activeStage}" checkpoint. Click Refresh & Resume after fixing to continue from "${activeStage}".`,
        });
      } catch {}
    }
    throw err;
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const opts = parseCliArgs();
  produceDocumentary(opts)
    .then((res) => {
      console.log(
        `\n[DOC] Complete | status=${res.status} | duration=${res.durationSec}s | thumb=${res.thumbnailPath} | video=${res.videoPath}${res.youtubeUrl ? ` | url=${res.youtubeUrl}` : ""}`
      );
    })
    .catch((err) => {
      console.error("[DOC] Paused with error:", err);
      process.exit(1);
    });
}
