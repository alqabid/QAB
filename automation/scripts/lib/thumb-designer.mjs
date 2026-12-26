import fs from "node:fs";
import path from "node:path";
import { GoogleGenAI } from "@google/genai";
import { ffmpegPath, runCommand } from "./env.mjs";
import { generateFreeLlmJson } from "./free-llm.mjs";
import { getGeminiImageModels } from "./gemini.mjs";
import { stripWikiDisambiguation } from "./visual-search.mjs";
import { generateProDesignImage } from "./free-image.mjs";

const PLACEMENT_OPTIONS = [
  "top-left",
  "bottom-left",
  "center-bottom",
  "top-center",
  "right-stack",
  "split-top-bottom",
];

const TYPOGRAPHY_OPTIONS = [
  "editorial-serif",
  "bold-condensed",
  "clean-geometric",
  "brutalist-impact",
];

const SCRIM_BY_PLACEMENT = {
  "top-left": "left-fade",
  "bottom-left": "bottom-fade",
  "center-bottom": "bottom-fade",
  "top-center": "top-fade",
  "right-stack": "right-fade",
  "split-top-bottom": "radial-vignette",
};

const PALETTES = [
  { primary: "#FFFFFF", highlight: "#FACC15", accent: "#F59E0B" },
  { primary: "#F8FAFC", highlight: "#38BDF8", accent: "#0EA5E9" },
  { primary: "#FFFFFF", highlight: "#EF4444", accent: "#DC2626" },
  { primary: "#FFFBEB", highlight: "#FB923C", accent: "#EA580C" },
  { primary: "#F8FAFC", highlight: "#34D399", accent: "#10B981" },
  { primary: "#FAF5FF", highlight: "#F472B6", accent: "#EC4899" },
];

const GENERIC_FILLER_RE = /^(?:story|untold|documentary|video|news|episode|viral|trending|the real story|unknown)$/i;

function fnvHash(str = "") {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function cleanTitleWords(raw = "") {
  return String(raw || "")
    .replace(/#shorts/gi, "")
    .replace(/\s*[\|–—]\s*[^|–—]{2,32}$/, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Splits a video title/topic into 1-3 punchy, high-CTR thumbnail lines
 * that communicate the exact idea of the video (never generic filler).
 */
export function deriveTopicHeadlineLines(title = "", topic = "") {
  const source = cleanTitleWords(stripWikiDisambiguation(title || topic));
  if (!source) return [{ text: "WATCH THIS", highlight: true }];

  const words = source.split(/\s+/).filter(Boolean);
  // Keep up to 7 meaningful words so the full topic/question lands cleanly
  const compact = words.slice(0, 7);
  if (compact.length <= 2) {
    return [{ text: compact.join(" ").toUpperCase(), highlight: true }];
  }
  if (compact.length <= 4) {
    const mid = Math.ceil(compact.length / 2);
    return [
      { text: compact.slice(0, mid).join(" ").toUpperCase(), highlight: false },
      { text: compact.slice(mid).join(" ").toUpperCase(), highlight: true },
    ];
  }
  const line1End = Math.ceil(compact.length * 0.45);
  const line1 = compact.slice(0, line1End).join(" ").toUpperCase();
  const line2 = compact.slice(line1End).join(" ").toUpperCase();
  const hasQuestion = source.includes("?");
  const finalLine2 = hasQuestion && !line2.endsWith("?") ? `${line2}?` : line2;
  return [
    { text: line1, highlight: false },
    { text: finalLine2, highlight: true },
  ];
}

function pickPaletteForTopic(haystack = "", hashVal = 0) {
  const low = haystack.toLowerCase();
  if (/\b(ai|tech|chip|nvidia|apple|software|cyber|space|nasa|spacex|future)\b/.test(low)) {
    return PALETTES[1]; // Cyan / Sky
  }
  if (/\b(money|billion|trillion|market|bank|crypto|bitcoin|economy|empire|gold)\b/.test(low)) {
    return PALETTES[0]; // Amber / Gold
  }
  if (/\b(crash|collapse|fraud|scandal|war|crime|dead|death|tragedy|arrest|what happened)\b/.test(low)) {
    return PALETTES[2]; // Crimson
  }
  if (/\b(climate|health|energy|nature|bio|discovery|earth)\b/.test(low)) {
    return PALETTES[4]; // Emerald
  }
  if (/\b(music|album|pop|movie|viral|creator|streamer|fashion|culture)\b/.test(low)) {
    return PALETTES[5]; // Magenta / Pink
  }
  return PALETTES[hashVal % PALETTES.length];
}

/**
 * Generates a unique, non-templated thumbnail brief deterministically from
 * the video's exact title, topic, logline, and subject type.
 */
export function buildFallbackThumbnailBrief({
  title = "",
  topic = "",
  logline = "",
  subjectType = "topic",
  research = {},
  customDirection = "",
} = {}) {
  const cleanTitle = cleanTitleWords(stripWikiDisambiguation(title || topic)) || cleanTitleWords(stripWikiDisambiguation(topic)) || "Breaking Story";
  const cleanTopic = cleanTitleWords(stripWikiDisambiguation(topic || research?.canonicalTitle || cleanTitle));
  const hashVal = fnvHash(`${cleanTitle}|${cleanTopic}`);

  const placement = PLACEMENT_OPTIONS[hashVal % PLACEMENT_OPTIONS.length];
  const typography = TYPOGRAPHY_OPTIONS[(hashVal >>> 3) % TYPOGRAPHY_OPTIONS.length];
  const scrimStyle = SCRIM_BY_PLACEMENT[placement] || "left-fade";
  const palette = pickPaletteForTopic(`${cleanTitle} ${cleanTopic} ${logline}`, hashVal);
  const headlineLines = deriveTopicHeadlineLines(cleanTitle, cleanTopic);
  const headlineText = headlineLines.map((l) => l.text).join(" / ");
  const isPerson = String(subjectType || "").toLowerCase() === "person";
  const cutoutSide =
    placement === "right-stack" ? "left" : placement === "top-center" || placement === "center-bottom" ? "center" : "right";

  const spaceHint =
    placement === "right-stack"
      ? "open darker negative space on the right third"
      : placement === "top-center"
        ? "clean dramatic sky/upper space for centered headline"
        : placement === "center-bottom"
          ? "clear lower third with rich focal storytelling above"
          : placement === "bottom-left"
            ? "clean lower-left negative space while placing main visual tension on upper-right"
            : "clean left negative space with the main visual focal point on the right";

  const baseIdea = customDirection?.trim()
    ? customDirection.trim()
    : `Bespoke editorial scene visually dramatizing "${cleanTitle}"${logline ? ` (${String(logline).slice(0, 120)})` : ""}`;

  const conceptSummary = `Custom ${placement} visual concept illustrating "${cleanTitle}" using ${typography.replace(/-/g, " ")} typography and topic-matched lighting.`;

  const directDesignPrompt = [
    `Design a complete, one-of-a-kind 16:9 YouTube thumbnail (1280x720) for the video titled: "${cleanTitle}".`,
    `Topic & context: ${cleanTopic}. ${logline ? String(logline).slice(0, 180) : ""}`,
    `Visual concept: ${baseIdea}.`,
    `Include crisp, ultra-readable, artistically integrated headline text communicating the idea: ${headlineText}.`,
    `Style direction: completely original bespoke art direction tailored strictly to this subject — NO generic YouTube template, NO cheesy red arrows, NO plaques, NO corner badges, NO watermarks, NO stock card borders.`,
    `Compose the scene with cinematic lighting, dramatic depth, strong visual metaphor that immediately tells viewers what this video is about at a glance, high-contrast color palette (${palette.primary} and ${palette.highlight}).`,
    isPerson ? "If a reference photo is provided, preserve strong recognizable facial likeness naturally integrated into the lighting and environment." : "",
  ]
    .filter(Boolean)
    .join(" ");

  const artworkPrompt = [
    `Widescreen 16:9 editorial artwork illustrating "${cleanTitle}" (${cleanTopic}).`,
    `${baseIdea}.`,
    `Composition: ${spaceHint}, bold visual storytelling metaphor, crisp cinematic lighting, rich contrast using accents of ${palette.highlight}.`,
    "NO text, NO letters, NO words, NO numbers, NO watermarks, NO borders, NO badges.",
  ].join(" ");

  return {
    conceptSummary,
    headlineLines,
    subHook: "",
    directDesignPrompt,
    artworkPrompt,
    designSpec: {
      placement,
      typography,
      headlineLines,
      subHook: "",
      primaryTextColor: palette.primary,
      highlightTextColor: palette.highlight,
      accentColor: palette.accent,
      scrimStyle,
      includeSubjectCutout: isPerson,
      cutoutSide,
      conceptSummary,
    },
  };
}

function normalizeHeadlineLines(rawLines, fallbackLines) {
  if (!Array.isArray(rawLines) || rawLines.length === 0) return fallbackLines;
  const cleaned = rawLines
    .slice(0, 3)
    .map((entry) => {
      if (typeof entry === "string") {
        return { text: entry.trim().toUpperCase().slice(0, 28), highlight: false };
      }
      const txt = String(entry?.text || "").trim().toUpperCase().slice(0, 28);
      return { text: txt, highlight: Boolean(entry?.highlight) };
    })
    .filter((l) => l.text && !GENERIC_FILLER_RE.test(l.text));

  if (cleaned.length === 0) return fallbackLines;
  if (!cleaned.some((l) => l.highlight)) {
    cleaned[cleaned.length - 1].highlight = true;
  }
  return cleaned;
}

/**
 * Autonomous AI Thumbnail Art Director (zero cost via 7-tier Free LLM failover).
 * Invents a bespoke visual concept and typography layout communicating the exact
 * topic/idea of the video with zero fixed templates.
 */
export async function designAutonomousThumbnailBrief({
  title = "",
  topic = "",
  logline = "",
  subjectType = "topic",
  chapters = [],
  research = {},
  customDirection = "",
} = {}) {
  const fallback = buildFallbackThumbnailBrief({
    title,
    topic,
    logline,
    subjectType,
    research,
    customDirection,
  });

  const chapterSummary = Array.isArray(chapters)
    ? chapters
        .slice(0, 5)
        .map((c) => c?.title || "")
        .filter(Boolean)
        .join(" | ")
    : "";

  const systemPrompt = `You are a world-class YouTube Thumbnail Art Director (Johnny Harris / Kurzgesagt / Lemmino / ColdFusion caliber).
Your job is to invent a 100% UNIQUE thumbnail design for this specific video — NEVER use a fixed template, NEVER use plaques or corner badges, and NEVER write generic words like "STORY", "UNTOLD", or "DOCUMENTARY".
The thumbnail MUST immediately communicate the video's exact topic, question, or tension through BOTH its visual metaphor AND 1-3 short punchy headline lines.

Return STRICT JSON ONLY:
{
  "conceptSummary": "1 concise sentence explaining the unique visual metaphor & composition for this video",
  "headlineLines": [
    { "text": "2-4 PUNCHY WORDS", "highlight": false },
    { "text": "2-4 KEY WORDS", "highlight": true }
  ],
  "subHook": "optional 2-5 word curiosity kicker or empty string",
  "placement": "top-left" | "bottom-left" | "center-bottom" | "top-center" | "right-stack" | "split-top-bottom",
  "typography": "editorial-serif" | "bold-condensed" | "clean-geometric" | "brutalist-impact",
  "scrimStyle": "left-fade" | "right-fade" | "bottom-fade" | "top-fade" | "radial-vignette",
  "primaryTextColor": "#FFFFFF",
  "highlightTextColor": "#hex color matching the topic mood",
  "accentColor": "#hex accent color",
  "includeSubjectCutout": true | false,
  "cutoutSide": "left" | "right" | "center",
  "directDesignPrompt": "Detailed prompt for an image model to design the COMPLETE 1280x720 thumbnail itself — unique visual metaphor, lighting, composition, color harmony, and exact headline text rendered cleanly inside the artwork, zero templates or badges",
  "artworkPrompt": "Detailed 16:9 artwork-only prompt with the exact same visual metaphor and intentional negative space matching placement, with ZERO text or letters"
}`;

  const userPrompt = `VIDEO TITLE: ${title || topic}
CORE TOPIC: ${topic || research?.canonicalTitle || title}
SUBJECT TYPE: ${subjectType}
STORY SUMMARY: ${String(logline || research?.summary || "").slice(0, 320)}
CHAPTERS: ${chapterSummary || "N/A"}
${customDirection ? `CREATOR VISUAL NOTE: ${customDirection}` : ""}`;

  try {
    const res = await generateFreeLlmJson({
      systemPrompt,
      userPrompt,
      maxTokens: 900,
      timeoutMs: 14_000,
    });
    const d = res?.data;
    if (!d || typeof d !== "object") return fallback;

    const headlineLines = normalizeHeadlineLines(d.headlineLines, fallback.headlineLines);
    const placement = PLACEMENT_OPTIONS.includes(d.placement) ? d.placement : fallback.designSpec.placement;
    const typography = TYPOGRAPHY_OPTIONS.includes(d.typography) ? d.typography : fallback.designSpec.typography;
    const scrimStyle = ["left-fade", "right-fade", "bottom-fade", "top-fade", "radial-vignette"].includes(d.scrimStyle)
      ? d.scrimStyle
      : SCRIM_BY_PLACEMENT[placement] || fallback.designSpec.scrimStyle;
    const hexOr = (val, fb) => (typeof val === "string" && /^#[0-9a-f]{6}$/i.test(val.trim()) ? val.trim() : fb);
    const primaryTextColor = hexOr(d.primaryTextColor, fallback.designSpec.primaryTextColor);
    const highlightTextColor = hexOr(d.highlightTextColor, fallback.designSpec.highlightTextColor);
    const accentColor = hexOr(d.accentColor, fallback.designSpec.accentColor);
    const includeSubjectCutout =
      typeof d.includeSubjectCutout === "boolean"
        ? d.includeSubjectCutout
        : fallback.designSpec.includeSubjectCutout;
    const cutoutSide = ["left", "right", "center"].includes(d.cutoutSide)
      ? d.cutoutSide
      : fallback.designSpec.cutoutSide;
    const subHook = String(d.subHook || "").trim().slice(0, 36);
    const conceptSummary = String(d.conceptSummary || fallback.conceptSummary).trim().slice(0, 220);

    const directDesignPrompt =
      typeof d.directDesignPrompt === "string" && d.directDesignPrompt.trim().length > 40
        ? d.directDesignPrompt.trim().slice(0, 1200)
        : fallback.directDesignPrompt;
    const artworkPrompt =
      typeof d.artworkPrompt === "string" && d.artworkPrompt.trim().length > 35
        ? `${d.artworkPrompt.trim().slice(0, 1000)}. NO text, NO letters, NO words, NO watermarks.`
        : fallback.artworkPrompt;

    return {
      conceptSummary,
      headlineLines,
      subHook,
      directDesignPrompt,
      artworkPrompt,
      provider: res.provider || "llm",
      designSpec: {
        placement,
        typography,
        headlineLines,
        subHook,
        primaryTextColor,
        highlightTextColor,
        accentColor,
        scrimStyle,
        includeSubjectCutout,
        cutoutSide,
        conceptSummary,
      },
    };
  } catch {
    return fallback;
  }
}

/**
 * Asks Gemini Image to design and render the ENTIRE 1280x720 thumbnail directly
 * (bespoke art + topic-communicating typography + visual metaphor, zero template).
 */
export async function renderSelfDesignedThumbnailWithGemini({
  directDesignPrompt,
  referencePhotoPath = "",
  referencePhotoPaths = [],
  outPath,
  timeoutMs = 40_000,
} = {}) {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || !directDesignPrompt || !outPath) {
    return { ok: false, path: null, provider: "" };
  }

  const tmpRaw = `${outPath}.raw.png`;
  try {
    const ai = new GoogleGenAI({ apiKey });
    const models = await getGeminiImageModels(apiKey);
    const parts = [];
    const allRefs = Array.from(
      new Set([referencePhotoPath, ...(Array.isArray(referencePhotoPaths) ? referencePhotoPaths : [])].filter(Boolean))
    ).slice(0, 2);
    for (const refPath of allRefs) {
      if (fs.existsSync(refPath)) {
        const ext = path.extname(refPath).toLowerCase();
        const mime = ext === ".png" ? "image/png" : "image/jpeg";
        parts.push({
          inlineData: {
            mimeType: mime,
            data: fs.readFileSync(refPath).toString("base64"),
          },
        });
      }
    }
    parts.push({ text: directDesignPrompt });

    for (const model of models.slice(0, 2)) {
      try {
        const res = await Promise.race([
          ai.models.generateContent({
            model,
            contents: [{ parts }],
            config: { responseModalities: ["IMAGE"] },
          }),
          new Promise((_, reject) =>
            setTimeout(() => reject(new Error(`Gemini thumbnail timed out after ${timeoutMs}ms`)), timeoutMs)
          ),
        ]);
        const inline = res?.candidates?.[0]?.content?.parts?.find((p) => p?.inlineData?.data);
        if (inline?.inlineData?.data) {
          fs.mkdirSync(path.dirname(outPath), { recursive: true });
          fs.writeFileSync(tmpRaw, Buffer.from(inline.inlineData.data, "base64"));
          await runCommand(
            ffmpegPath,
            [
              "-y",
              "-i",
              tmpRaw,
              "-vf",
              "scale=1280:720:force_original_aspect_ratio=increase,crop=1280:720",
              "-frames:v",
              "1",
              "-update",
              "1",
              "-q:v",
              "2",
              outPath,
            ],
            { timeoutMs: 20_000 }
          );
          try {
            if (fs.existsSync(tmpRaw)) fs.unlinkSync(tmpRaw);
          } catch {}
          if (fs.existsSync(outPath) && fs.statSync(outPath).size >= 15_000) {
            return { ok: true, path: outPath, provider: `gemini:${model}` };
          }
        }
      } catch (err) {
        const msg = String(err?.message || err);
        console.warn(`[DOC:THUMB] Gemini self-design ${model} skipped:`, msg.slice(0, 110));
        if (/429|RESOURCE_EXHAUSTED|Quota exceeded/i.test(msg)) break;
      }
    }
  } catch (err) {
    console.warn("[DOC:THUMB] Gemini self-design skipped:", String(err?.message || err).slice(0, 100));
  } finally {
    try {
      if (fs.existsSync(tmpRaw)) fs.unlinkSync(tmpRaw);
    } catch {}
  }

  return { ok: false, path: null, provider: "" };
}

/**
 * Generates a full-bleed self-designed 1280x720 thumbnail using native-typography
 * open-source models (Qwen/Qwen-Image Apache 2.0 -> HiDream-I1 MIT).
 * Returns ok=true ONLY when a typography-capable model succeeded so FLUX-only
 * outputs still receive crisp freeform Remotion typography compositing.
 */
export async function renderOpenSourceProThumbnail({
  directDesignPrompt,
  outPath,
  seed = 42,
} = {}) {
  if (!directDesignPrompt || !outPath) {
    return { ok: false, path: null, provider: "" };
  }
  const tmpRaw = `${outPath}.oss.png`;
  try {
    const res = await generateProDesignImage({
      prompt: directDesignPrompt,
      outPath: tmpRaw,
      width: 1280,
      height: 720,
      seed,
    });
    const prov = String(res?.provider || "").toLowerCase();
    const isTypographyModel = prov.includes("qwen-image") || prov.includes("hidream");
    if (res?.path && fs.existsSync(res.path) && isTypographyModel) {
      await runCommand(
        ffmpegPath,
        [
          "-y",
          "-i",
          tmpRaw,
          "-vf",
          "scale=1280:720:force_original_aspect_ratio=increase,crop=1280:720",
          "-frames:v",
          "1",
          "-update",
          "1",
          "-q:v",
          "2",
          outPath,
        ],
        { timeoutMs: 20_000 }
      );
      try {
        if (fs.existsSync(tmpRaw)) fs.unlinkSync(tmpRaw);
      } catch {}
      if (fs.existsSync(outPath) && fs.statSync(outPath).size >= 15_000) {
        return { ok: true, path: outPath, provider: res.provider };
      }
    }
  } catch (err) {
    console.warn("[DOC:THUMB] Open-source pro thumbnail skipped:", String(err?.message || err).slice(0, 100));
  } finally {
    try {
      if (fs.existsSync(tmpRaw)) fs.unlinkSync(tmpRaw);
    } catch {}
  }
  return { ok: false, path: null, provider: "" };
}
