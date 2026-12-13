import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { GoogleGenAI } from "@google/genai";
import { renderMedia, renderStill, selectComposition } from "@remotion/renderer";
import {
  PATHS,
  WORKSPACE_ROOT,
  ffmpegPath,
  probeMedia,
  runCommand,
  toKebab,
} from "./lib/env.mjs";
import {
  buildDemoDocumentaryResearch,
  formatYouTubeDocumentaryDescription,
  researchDocumentaryTopic,
} from "./lib/doc-researcher.mjs";
import {
  detectMusicianSubject,
  extractBeatVisualQueries,
  fetchArtistMusicSnippets,
  fetchBeatEntityImage,
  pickCleanEditorialHighlight,
  pickDocumentaryScore,
} from "./lib/doc-media.mjs";
import { generateFreeLlmJson } from "./lib/free-llm.mjs";
import { generateFreeAiImage } from "./lib/free-image.mjs";
import { removeBackgroundToPng } from "./lib/cutout.mjs";
import { getGeminiImageModels } from "./lib/gemini.mjs";
import {
  searchDailymotionPersonAppearances,
  searchYouTubePersonAppearances,
} from "./lib/media-researcher.mjs";
import { detectBestSceneStartSec, verifyClipWithQwenVision } from "./lib/vision-verify.mjs";
import { synthesizeSpeechToMp3 } from "./lib/tts.mjs";
import { transcribeClip } from "./transcribe.mjs";
import { downloadNewsVideoClip } from "./scout.mjs";
import { getBundleUrl } from "./render-short.mjs";
import { checkYouTubeAuthFiles, uploadShortToYouTube } from "./upload-youtube.mjs";
import { summarizeError, writeEngineStatus } from "./lib/engine-status.mjs";

const DOCS_QUEUE_PATH = path.join(WORKSPACE_ROOT, "_queue", "documentaries.json");
const FPS = 30;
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
    docId: String(cfg.doc_id || cfg.docId || env.DOC_ID || "").trim(),
    topic: String(cfg.topic || cfg.doc_topic || env.DOC_TOPIC || "").trim(),
    durationMinutes: Number(cfg.duration || cfg.durationMinutes || env.DOC_DURATION || 5) || 5,
    subjectType: String(cfg.subject_type || cfg.subjectType || "auto").trim() || "auto",
    tone: String(cfg.tone || cfg.doc_tone || env.DOC_TONE || "investigative").trim() || "investigative",
    thumbMood:
      String(cfg.thumb_mood || cfg.thumbMood || env.DOC_THUMB_MOOD || "mugshot-drama").trim() ||
      "mugshot-drama",
  };
  for (const arg of argv) {
    if (arg === "--demo") out.demo = true;
    else if (arg === "--dry-run") out.dryRun = true;
    else if (arg === "--skip-upload") out.skipUpload = true;
    else if (arg.startsWith("--doc-id=")) out.docId = arg.slice("--doc-id=".length).trim();
    else if (arg.startsWith("--topic=")) out.topic = arg.slice("--topic=".length).trim();
    else if (arg.startsWith("--duration=")) out.durationMinutes = Number(arg.slice("--duration=".length)) || 5;
    else if (arg.startsWith("--subject-type=")) out.subjectType = arg.slice("--subject-type=".length).trim();
    else if (arg.startsWith("--tone=")) out.tone = arg.slice("--tone=".length).trim();
    else if (arg.startsWith("--thumb-mood=")) out.thumbMood = arg.slice("--thumb-mood=".length).trim();
  }
  out.durationMinutes = out.durationMinutes <= 3 ? 3 : out.durationMinutes >= 8 ? 8 : 5;
  return out;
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

function buildUniformTimedWords(text = "", durationSec = 4) {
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
}) {
  const thumbCfg = doc.thumbnail || {};
  const mood = thumbCfg.mood || doc.thumbMood || "mugshot-drama";
  const subjectName = doc.canonicalTitle || doc.topic;
  let bgRel = "";
  let cutoutRel = "";
  let fallbackRel = "";

  // 1. Download verified lead photo if available
  const leadPhotoPath = path.join(workDir, "lead-photo.jpg");
  let hasLeadPhoto = false;
  if (!demoMode && research.leadImageUrl) {
    const dl = await downloadImageSafe(research.leadImageUrl, leadPhotoPath);
    if (dl) {
      hasLeadPhoto = true;
      const fbName = "thumb-fallback.jpg";
      fs.copyFileSync(dl, path.join(publicStageDir, fbName));
      fallbackRel = `doc-assets/${doc.projectId}/${fbName}`;
    }
  }

  if (!demoMode) {
    // 2. Painted cinematic mood backdrop (1280x720)
    const bgRaw = path.join(workDir, "thumb-bg.png");
    const scenePrompt =
      thumbCfg.scenePrompt ||
      `Moody painted illustration ${mood.replace(/-/g, " ")} documentary scene for ${subjectName}, overhead fluorescent light, dark dramatic vignette, zero text`;
    const bgRes = await generateFreeAiImage({
      prompt: scenePrompt,
      outPath: bgRaw,
      width: 1280,
      height: 720,
      seed: 101,
    });
    if (bgRes?.path && fs.existsSync(bgRes.path)) {
      const bgName = "thumb-bg.png";
      fs.copyFileSync(bgRes.path, path.join(publicStageDir, bgName));
      bgRel = `doc-assets/${doc.projectId}/${bgName}`;
    }

    // 3. Painted cartoon portrait -> transparent PNG cutout layered over displayWord
    const rawPortrait = path.join(workDir, "thumb-portrait-raw.png");
    const portraitPrompt =
      thumbCfg.portraitPrompt ||
      `semi-realistic GTA V / SunnyV2 painted cartoon illustration waist-up portrait of ${subjectName}, expressive crisp facial likeness, dramatic overhead rim light, clean solid neutral background, zero text`;

    let paintedPath = null;
    if (hasLeadPhoto) {
      paintedPath = await stylizePortraitWithGemini(leadPhotoPath, portraitPrompt, rawPortrait);
    }
    if (!paintedPath) {
      const aiPortrait = await generateFreeAiImage({
        prompt: portraitPrompt,
        outPath: rawPortrait,
        width: 768,
        height: 1024,
        seed: 202,
      });
      if (aiPortrait?.path) paintedPath = aiPortrait.path;
    }

    if (paintedPath && fs.existsSync(paintedPath)) {
      const cutoutPng = path.join(workDir, "thumb-cutout.png");
      const cutRes = await removeBackgroundToPng(paintedPath, cutoutPng);
      if (cutRes?.ok && cutRes.pngPath && fs.existsSync(cutRes.pngPath)) {
        const cutName = "thumb-cutout.png";
        fs.copyFileSync(cutRes.pngPath, path.join(publicStageDir, cutName));
        cutoutRel = `doc-assets/${doc.projectId}/${cutName}`;
      } else if (!fallbackRel) {
        const fbName = "thumb-painted.png";
        fs.copyFileSync(paintedPath, path.join(publicStageDir, fbName));
        fallbackRel = `doc-assets/${doc.projectId}/${fbName}`;
      }
    }

    if (!cutoutRel && hasLeadPhoto && fs.existsSync(leadPhotoPath)) {
      const leadCutPng = path.join(workDir, "thumb-cutout-lead.png");
      const leadCutRes = await removeBackgroundToPng(leadPhotoPath, leadCutPng);
      if (leadCutRes?.ok && leadCutRes.pngPath && fs.existsSync(leadCutRes.pngPath)) {
        const cutName = "thumb-cutout.png";
        fs.copyFileSync(leadCutRes.pngPath, path.join(publicStageDir, cutName));
        cutoutRel = `doc-assets/${doc.projectId}/${cutName}`;
      }
    }
  }

  return {
    displayWord: String(thumbCfg.displayWord || subjectName.split(" ")[0] || "STORY").toUpperCase(),
    topicLabel: String(
      thumbCfg.topicLabel || `${subjectName} // ${doc.subjectType === "person" ? "PROFILE" : "CASE FILE"}`
    ).slice(0, 34),
    documentaryTitle: String(
      thumbCfg.documentaryTitle || doc.youtubeTitle || `The Untold Story of ${subjectName}`
    ).slice(0, 68),
    plaqueTitle: String(thumbCfg.plaqueTitle || subjectName),
    plaqueSub: String(thumbCfg.plaqueSub || research.bioFacts?.born || "FULL STORY"),
    kicker: doc.tone === "investigative" ? "DOCUMENTARY" : "",
    mood,
    accentColor: doc.accentColor || "#EF4444",
    bgImageSrc: bgRel || undefined,
    subjectCutoutSrc: cutoutRel || undefined,
    subjectPhotoFallbackSrc: fallbackRel || undefined,
    showPlaque: true,
  };
}

function buildDemoBlueprint(research) {
  return {
    youtubeTitle: "The Rise of Burna Boy — From Lagos to Global Stadiums",
    logline: research.summary,
    accentColor: "#F97316",
    thumbnail: {
      displayWord: "BURNA BOY",
      topicLabel: "BURNA BOY // FULL DOCUMENTARY",
      documentaryTitle: "THE RISE OF BURNA BOY: LAGOS TO STADIUMS",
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
            layout: "cinematic-video",
            narration: "Few predicted a Port Harcourt breakout would redefine global stadium tours.",
            onScreenTitle: "The 2012 Spark",
            citationIds: [1],
          },
          {
            id: "ch-1-b2",
            layout: "paper-dossier",
            narration: "Verified archives trace his rise from early club hits to international acclaim.",
            onScreenTitle: "Like to Party Changed Everything",
            bullets: [
              "Born July 2, 1991 in Port Harcourt.",
              "Breakthrough single: Like to Party (2012).",
              "Won Grammy Award for Twice as Tall (2021).",
            ],
            citationIds: [1, 2],
          },
        ],
      },
      {
        id: "ch-2",
        number: 2,
        title: "The Sound That Conquered Arenas",
        eraLabel: "GLOBAL REACH",
        summary: "How official music and direct fan reach filled stadiums worldwide.",
        beats: [
          {
            id: "ch-2-b1",
            layout: "music-moment",
            narration: "Signature Afro-fusion records turned global playlists into sold-out arenas.",
            onScreenTitle: "Afro-Fusion Goes Worldwide",
            citationIds: [1],
          },
          {
            id: "ch-2-b2",
            layout: "social-spotlight",
            narration: "Official verified channels became the direct bridge to millions of listeners.",
            onScreenTitle: "Direct Global Reach",
            socialPlatform: "x",
            socialHandle: "@burnaboy",
            citationIds: [2],
          },
          {
            id: "ch-2-b3",
            layout: "stat-impact",
            narration: "Twice as Tall cemented a historic Grammy milestone in 2021.",
            statValue: "2021",
            statLabel: "Grammy Winner — Best Global Music Album",
            citationIds: [1, 2],
          },
        ],
      },
    ],
  };
}

async function draftDocumentaryPlan({ topic, subjectType, durationMinutes, tone, thumbMood, research }) {
  const chapterCount = durationMinutes <= 3 ? 4 : durationMinutes >= 8 ? 6 : 5;
  const totalTargetWords = durationMinutes * 145;
  const secsPerChapter = Math.round((durationMinutes * 60) / chapterCount);

  const systemPrompt = `You are an elite Netflix / SunnyV2 / Vox documentary director.
Write a captivating, factual, zero-fluff ${durationMinutes}-minute YouTube documentary script strictly grounded in the research dossier.
Never invent fake facts, fake quotes, or fake social media handles. Only reference handles from VERIFIED OFFICIAL SOCIALS.
Return STRICT JSON ONLY.`;

  const userPrompt = `TOPIC: ${topic} (${research.canonicalTitle}, ${subjectType})
FACTS: ${JSON.stringify(research.bioFacts)}
VERIFIED OFFICIAL SOCIALS: ${JSON.stringify(research.verifiedSocials)}
RECENT NEWS: ${JSON.stringify((research.news || []).slice(0, 6))}
BIBLIOGRAPHY IDS: ${JSON.stringify((research.bibliography || []).map((b) => ({ id: b.id, title: b.title })))}
EXTRACT: ${(research.extract || "").slice(0, 8000)}

TONE: ${tone} | THUMB MOOD: ${thumbMood}
TARGET: ${chapterCount} chapters (~${totalTargetWords} spoken words total, <= ${durationMinutes} min).

Return JSON:
{
  "youtubeTitle": "45-70 char compelling documentary title (NO #shorts)",
  "logline": "2-sentence description",
  "accentColor": "#EF4444",
  "thumbnail": {
    "displayWord": "1-2 UPPERCASE WORDS max 12 chars rendered huge behind head",
    "plaqueTitle": "Short subject nameplate",
    "plaqueSub": "Year span or case tag",
    "portraitPrompt": "GTA / SunnyV2 painted cartoon illustration portrait prompt",
    "scenePrompt": "Moody painted documentary environment prompt, no text"
  },
  "chapters": [
    {
      "id": "ch-1",
      "number": 1,
      "title": "Chapter Title",
      "eraLabel": "YEAR",
      "startSec": 0,
      "beats": [
        {
          "id": "ch-1-b1",
          "layout": "cinematic-video|dossier-split|social-spotlight|timeline-arc|stat-impact",
          "narration": "35-65 word engaging spoken paragraph",
          "visualQuery": "real footage YouTube search query",
          "onScreenTitle": "Short crisp title",
          "bullets": ["optional 2-3 crisp facts for dossier-split"],
          "statValue": "optional short stat",
          "statLabel": "optional stat label",
          "socialPlatform": "optional verified platform",
          "citationIds": [1]
        }
      ]
    }
  ]
}`;

  const llmRes = await generateFreeLlmJson({ systemPrompt, userPrompt });
  if (llmRes?.data && Array.isArray(llmRes.data.chapters) && llmRes.data.chapters.length > 0) {
    return llmRes.data;
  }

  // Deterministic fallback grounded directly in Wikipedia extract & Wikidata facts
  const paragraphs = String(research.extract || research.summary || "")
    .split(/\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 50);

  const shortWord = research.canonicalTitle
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, "")
    .split(/\s+/)
    .slice(0, 1)
    .join("");

  const chapters = [];
  for (let i = 0; i < chapterCount; i++) {
    const p1 = paragraphs[i * 2] || research.summary || `${research.canonicalTitle} reshaped its field.`;
    const p2 = paragraphs[i * 2 + 1] || research.news?.[i]?.title || p1;
    chapters.push({
      id: `ch-${i + 1}`,
      number: i + 1,
      title: research.sections?.[i] || `Chapter ${i + 1}`,
      eraLabel: i === 0 ? "ORIGINS" : `PART ${i + 1}`,
      startSec: i * secsPerChapter,
      beats: [
        {
          id: `ch-${i + 1}-b1`,
          layout: i === 2 && research.verifiedSocials?.length ? "social-spotlight" : "cinematic-video",
          narration: p1.slice(0, 420),
          visualQuery: `${research.canonicalTitle} documentary interview`,
          onScreenTitle: research.sections?.[i] || research.canonicalTitle,
          socialPlatform: research.verifiedSocials?.[0]?.platform || "",
          citationIds: [1],
        },
        {
          id: `ch-${i + 1}-b2`,
          layout: i % 2 === 0 ? "dossier-split" : "stat-impact",
          narration: p2.slice(0, 420),
          visualQuery: `${research.canonicalTitle} live speech`,
          onScreenTitle: research.sections?.[i] || "Key Developments",
          statValue: research.bioFacts?.born || research.bioFacts?.founded || `CH.${i + 1}`,
          statLabel: research.description || research.canonicalTitle,
          citationIds: [1, 2],
        },
      ],
    });
  }

  return {
    youtubeTitle: `The Story of ${research.canonicalTitle}`,
    logline: research.summary?.slice(0, 220) || `Documentary exploring ${research.canonicalTitle}.`,
    accentColor: "#EF4444",
    thumbnail: {
      displayWord: shortWord || "UNTOLD",
      plaqueTitle: research.canonicalTitle.slice(0, 26),
      plaqueSub: research.bioFacts?.born || research.bioFacts?.founded || "FULL STORY",
      mood: thumbMood,
    },
    chapters,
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

async function harvestRealVideoClips(topic, canonicalTitle, queries, workDir, publicStageDir, projectId) {
  const clipFiles = [];
  const tempRawDir = path.join(workDir, "raw-clips");
  fs.mkdirSync(tempRawDir, { recursive: true });

  const uniqueQueries = Array.from(new Set(queries.filter(Boolean))).slice(0, 6);
  for (let qi = 0; qi < uniqueQueries.length && clipFiles.length < 8; qi++) {
    const q = uniqueQueries[qi];
    try {
      const ytRows = await searchYouTubePersonAppearances(q, { limit: 4 });
      const dmRows = ytRows.length === 0 ? await searchDailymotionPersonAppearances(q, { limit: 4 }) : [];
      const candidates = [...ytRows, ...dmRows].slice(0, 4);

      for (let ci = 0; ci < candidates.length && clipFiles.length < 8; ci++) {
        const cand = candidates[ci];
        const videoUrl = resolveCandidateVideoUrl(cand);
        if (!videoUrl) continue;
        const rawOut = path.join(tempRawDir, `clip-${qi}-${ci}.mp4`);
        const normOut = path.join(publicStageDir, `clip-${clipFiles.length + 1}.mp4`);
        try {
          await downloadNewsVideoClip(videoUrl, rawOut, {
            startSec: 12,
            endSec: 32,
          });
          if (!fs.existsSync(rawOut)) continue;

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
              : detectBestSceneStartSec(rawOut, probe.durationSec || 18);

          await runCommand(ffmpegPath, [
            "-y",
            "-ss",
            String(startOffset),
            "-i",
            rawOut,
            "-t",
            "16",
            "-vf",
            "scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,fps=30",
            "-c:v",
            "libx264",
            "-preset",
            "veryfast",
            "-crf",
            "21",
            "-pix_fmt",
            "yuv420p",
            "-an",
            normOut,
          ]);
          if (fs.existsSync(normOut) && fs.statSync(normOut).size > 20_000) {
            const normProbe = await probeMedia(normOut).catch(() => null);
            const durFrames = Math.max(90, Math.floor(((normProbe?.durationSec || 12) - 0.3) * FPS));
            clipFiles.push({
              relPath: `doc-assets/${projectId}/clip-${clipFiles.length + 1}.mp4`,
              query: q,
              title: String(cand?.title || "").trim(),
              credit: cand?.uploader || cand?.["owner.screenname"] || "Archival Broadcast",
              durationFrames: durFrames,
            });
          }
        } catch (clipErr) {
          console.warn(`[DOC:MEDIA] Clip skipped:`, String(clipErr?.message || clipErr).slice(0, 90));
        }
      }
    } catch {}
  }
  return clipFiles;
}

function matchBestClipForBeat(clipFiles = [], beatQueries = [], beatText = "", fallbackIdx = 0) {
  if (!Array.isArray(clipFiles) || clipFiles.length === 0) return null;
  const targetTokens = new Set(
    `${beatQueries.join(" ")} ${beatText}`
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 4)
  );
  let bestScore = -1;
  let bestClip = null;
  for (const clip of clipFiles) {
    const hay = `${clip.query || ""} ${clip.title || ""}`.toLowerCase();
    let score = 0;
    for (const tok of targetTokens) {
      if (hay.includes(tok)) score += 1;
    }
    if (score > bestScore) {
      bestScore = score;
      bestClip = clip;
    }
  }
  return bestScore > 0 ? bestClip : clipFiles[fallbackIdx % clipFiles.length];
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

  await runCommand(ffmpegPath, [
    "-y",
    "-i",
    rawSrcPath,
    "-vf",
    "scale=1280:720:force_original_aspect_ratio=increase,crop=1280:720",
    "-frames:v",
    "1",
    "-q:v",
    "2",
    thumbOutPath,
  ]);
  return fs.existsSync(thumbOutPath) && fs.statSync(thumbOutPath).size > 10_000;
}

export async function produceDocumentary(opts = {}) {
  const queueDb = loadDocsQueue();
  let queuedDoc = opts.docId ? queueDb.items.find((d) => d.id === opts.docId) : null;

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

  console.log(`\n[DOC] === Starting Documentary Engine | project=${projectId} | demo=${opts.demo} ===`);

  // 1. Research + Dossier
  const research = opts.demo
    ? buildDemoDocumentaryResearch()
    : queuedDoc?.research?.bibliography?.length
      ? {
          topic,
          canonicalTitle: queuedDoc.canonicalTitle || topic,
          subjectType: queuedDoc.subjectType || "topic",
          ...queuedDoc.research,
        }
      : await researchDocumentaryTopic(topic, { subjectType: opts.subjectType });

  // 2. Plan / Blueprint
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
        });

  const doc = {
    projectId,
    topic,
    canonicalTitle: research.canonicalTitle || topic,
    subjectType: research.subjectType || "topic",
    tone: queuedDoc?.tone || opts.tone || "investigative",
    thumbMood: queuedDoc?.thumbMood || blueprint.thumbnail?.mood || opts.thumbMood || "mugshot-drama",
    accentColor: blueprint.accentColor || "#EF4444",
    youtubeTitle: blueprint.youtubeTitle || `The Story of ${research.canonicalTitle || topic}`,
    logline: blueprint.logline || research.summary || "",
    thumbnail: blueprint.thumbnail || {},
    chapters: Array.isArray(blueprint.chapters) ? blueprint.chapters : [],
  };

  // 3. Bundle Remotion project FIRST and stage assets inside serveUrl/public/doc-assets/<projectId>/
  const serveUrl = await getBundleUrl();
  const publicStageDir = path.join(serveUrl, "public", "doc-assets", projectId);
  fs.mkdirSync(publicStageDir, { recursive: true });

  // 4. Custom user thumbnail OR 16:9 High-CTR Documentary Thumbnail
  const thumbOutPath = path.join(exportsDir, `${projectId}_THUMB.jpg`);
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

  // 5. Gather beat-matched real footage, entity archival photos, & musician song snippets
  const isMusician = opts.demo ? true : detectMusicianSubject(research, topic);
  const localImages = [];
  if (!opts.demo) {
    for (let i = 0; i < Math.min(8, (research.images || []).length); i++) {
      const imgUrl = research.images[i]?.url;
      const dst = path.join(publicStageDir, `img-${i + 1}.jpg`);
      const got = await downloadImageSafe(imgUrl, dst);
      if (got) {
        localImages.push({
          relPath: `doc-assets/${projectId}/img-${i + 1}.jpg`,
          credit: research.images[i]?.license || "Wikimedia Commons",
        });
      }
    }
  }

  const flatBeats = [];
  for (const ch of doc.chapters) {
    for (const b of ch.beats || []) flatBeats.push(b);
  }

  let clipFiles = [];
  const beatEntityImages = new Map();
  const beatMusicSnippets = new Map();

  if (opts.demo) {
    const demoClip = path.join(publicStageDir, "demo-bg.mp4");
    await generateDemoAmbientVideo(demoClip, 10, "192234");
    clipFiles.push({
      relPath: `doc-assets/${projectId}/demo-bg.mp4`,
      query: doc.canonicalTitle,
      title: "Demo Showcase Reel",
      credit: "QAB Studio Demo Reel",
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
    clipFiles = await harvestRealVideoClips(
      topic,
      doc.canonicalTitle,
      allQueries.length ? allQueries : [`${doc.canonicalTitle} interview`, `${doc.canonicalTitle} documentary`],
      workDir,
      publicStageDir,
      projectId
    );

    // Fetch entity-matched photos for spoken concepts in each beat (so mentioned subjects appear visually!)
    for (let bi = 0; bi < Math.min(12, flatBeats.length); bi++) {
      const b = flatBeats[bi];
      const bQueries = extractBeatVisualQueries(b, doc.canonicalTitle, research);
      if (bQueries.length === 0) continue;
      const entityImgPath = path.join(publicStageDir, `entity-${bi + 1}.jpg`);
      const fetched = await fetchBeatEntityImage(bQueries[0], entityImgPath);
      if (fetched) {
        beatEntityImages.set(b.id || `idx-${bi}`, {
          relPath: `doc-assets/${projectId}/entity-${bi + 1}.jpg`,
          credit: fetched.credit,
        });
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
  }

  // 6. Synthesize VO + Word Timestamps + Compute exact chapter timestamps (capped at 8m / 14,400 frames)
  const renderedBeats = [];
  const chapterTimestamps = [];
  let cursorFrames = 0;
  let globalBeatIdx = 0;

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
      const narration = String(b.narration || "").trim();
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
            speed: 1.0,
          });
          if (ttsRes?.ok && fs.existsSync(voAbs)) {
            voRel = `doc-assets/${projectId}/${voFilename}`;
            const probed = await probeMedia(voAbs);
            audioDurSec = Math.max(2.5, probed.durationSec || 4);
            try {
              const tr = await transcribeClip(voAbs, workDir);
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
      const openerPad = isChapterOpener ? (opts.demo ? 1.2 : 1.6) : 0.45;
      const beatFrames = Math.max(60, Math.round((audioDurSec + openerPad) * FPS));

      if (cursorFrames + beatFrames + 300 > MAX_DOC_FRAMES) {
        console.warn("[DOC] Reached 8-minute runtime ceiling (480s); closing chapters cleanly.");
        break;
      }

      const beatQueries = extractBeatVisualQueries(b, doc.canonicalTitle, research);
      const clipPick = matchBestClipForBeat(clipFiles, beatQueries, narration, globalBeatIdx - 1);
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
          videoDurationFrames: clipPick.durationFrames,
        });
      }
      if (imgPick?.relPath) {
        visualCues.push({
          kind: "photo",
          src: imgPick.relPath,
        });
      }
      if (beatFrames >= 210 && secondaryClip?.relPath) {
        visualCues.push({
          kind: "video",
          src: secondaryClip.relPath,
          videoDurationFrames: secondaryClip.durationFrames,
        });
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

      let resolvedLayout = snippetPick ? "music-moment" : b.layout || "cinematic-video";
      if (resolvedLayout === "dossier-split") resolvedLayout = "paper-dossier";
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
        bgVideoDurationFrames: clipPick?.durationFrames || undefined,
        bgImageSrc: imgPick?.relPath || undefined,
        visualCues: visualCues.length ? visualCues : undefined,
        mediaCredit: clipPick?.credit || imgPick?.credit || "",
        onScreenTitle: b.onScreenTitle || ch.title || "",
        pressHeadline: String(b.onScreenTitle || ch.title || "").slice(0, 56),
        highlightText: cleanHighlight,
        bullets: Array.isArray(b.bullets) ? b.bullets : undefined,
        statValue: b.statValue || undefined,
        statLabel: b.statLabel || undefined,
        social: resolvedLayout === "social-spotlight" ? matchedSocial : undefined,
        timelineNodes: resolvedLayout === "timeline-arc" && timelineSummary.length ? timelineSummary : undefined,
        musicSnippet: snippetPick,
        citationLabel,
        sfx: isChapterOpener
          ? "boom"
          : resolvedLayout === "paper-dossier"
            ? "paper"
            : bIdx % 2 === 1
              ? "whoosh"
              : "none",
      });

      cursorFrames += beatFrames - 14;
    }
    if (cursorFrames + 360 >= MAX_DOC_FRAMES) break;
  }

  // 7. Distinct Smooth Ambient Score tailored to tone / musician subject
  const musicDir = path.join(PATHS.automation, "public", "audio", "music");
  const musicSrc = pickDocumentaryScore({
    tone: doc.tone,
    isMusician,
    topic: doc.canonicalTitle || topic,
    musicDir,
  });

  const jobProps = {
    projectId,
    topic,
    subjectType: doc.subjectType,
    title: doc.youtubeTitle,
    subtitle: doc.logline,
    tone: doc.tone,
    accentColor: doc.accentColor,
    brandName: "QAB",
    brandHandle: "@qabid1",
    fps: FPS,
    durationInFrames: Math.min(MAX_DOC_FRAMES, Math.max(90, cursorFrames + 300)),
    showCaptions: true,
    beats: renderedBeats,
    verifiedSocials: research.verifiedSocials || [],
    bibliography: research.bibliography || [],
    musicSrc,
    musicBaseVolume: 0.085,
  };

  // 8. Render Full 16:9 1080p MP4
  const finalVideoPath = path.join(exportsDir, `${projectId}_FINAL.mp4`);
  const composition = await selectComposition({
    serveUrl,
    id: "QabDocumentary",
    inputProps: jobProps,
  });

  console.log(
    `[DOC:RENDER] Rendering 1920x1080 Documentary (${(composition.durationInFrames / FPS).toFixed(1)}s)...`
  );
  await renderMedia({
    composition,
    serveUrl,
    codec: "h264",
    crf: 21,
    audioCodec: "aac",
    audioBitrate: "192k",
    outputLocation: finalVideoPath,
    inputProps: jobProps,
  });
  console.log(`[DOC:RENDER] Exported MP4 -> ${finalVideoPath}`);

  // 9. Build description with exact chapters, verified official socials & bibliography
  const fullDescription = formatYouTubeDocumentaryDescription({
    summary: doc.logline,
    chapters: chapterTimestamps,
    socials: research.verifiedSocials || [],
    bibliography: research.bibliography || [],
    topic: doc.canonicalTitle,
  });

  // 10. Upload to YouTube (long-form 16:9 watch?v= URL) unless demo / dry-run / skipUpload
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

  // 11. Update _queue/documentaries.json (skip in --demo so repo state stays clean)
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
      youtubeUrl,
      renderedAt: new Date().toISOString(),
      durationSec: Math.round(composition.durationInFrames / FPS),
    };
    if (idx >= 0) queueDb.items[idx] = updatedRecord;
    else queueDb.items.unshift(updatedRecord);
    queueDb.items = queueDb.items.slice(0, 40);
    saveDocsQueue(queueDb);

    writeEngineStatus({
      state: "healthy",
      action: "render-documentary",
      proposalId: projectId,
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
    durationSec: Math.round(composition.durationInFrames / FPS),
  };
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
      console.error("[DOC] Fatal error:", err);
      if (!opts.demo) {
        try {
          writeEngineStatus({
            state: "error",
            action: "render-documentary",
            proposalId: opts.docId || "",
            errorSummary: summarizeError(err),
          });
        } catch {}
      }
      process.exit(1);
    });
}
