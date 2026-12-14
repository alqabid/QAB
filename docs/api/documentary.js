import crypto from "node:crypto";
import { jsonResponse, verifySessionRequest } from "./_session.js";
import {
  formatYouTubeDocumentaryDescription,
  researchDocumentaryTopic,
  searchDocumentaryCandidates,
} from "./_doc-researcher.js";

function stripJsonFences(text) {
  return String(text || "")
    .trim()
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
}

async function callOpenAiJson({ url, apiKey, model, systemPrompt, userPrompt, timeoutMs = 24_000 }) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        temperature: 0.6,
        max_tokens: 3400,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
      }),
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const data = await res.json();
    const content = data?.choices?.[0]?.message?.content;
    if (!content) return null;
    return JSON.parse(stripJsonFences(content));
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function generateDocBlueprintWithFreeLlm(systemPrompt, userPrompt) {
  const hfToken = process.env.HF_TOKEN?.trim();
  if (hfToken) {
    for (const model of ["Qwen/Qwen4-35B-A3B", "Qwen/Qwen3.8-27B", "meta-llama/Llama-3.3-70B-Instruct"]) {
      const parsed = await callOpenAiJson({
        url: "https://router.huggingface.co/v1/chat/completions",
        apiKey: hfToken,
        model,
        systemPrompt,
        userPrompt,
      });
      if (parsed && Array.isArray(parsed.chapters)) {
        return { data: parsed, provider: `huggingface:${model}` };
      }
    }
  }

  const groqKey = process.env.GROQ_API_KEY?.trim();
  if (groqKey) {
    const parsed = await callOpenAiJson({
      url: "https://api.groq.com/openai/v1/chat/completions",
      apiKey: groqKey,
      model: "llama-3.3-70b-versatile",
      systemPrompt,
      userPrompt,
    });
    if (parsed && Array.isArray(parsed.chapters)) {
      return { data: parsed, provider: "groq:llama-3.3-70b" };
    }
  }

  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  if (geminiKey) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 24_000);
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(
          geminiKey
        )}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ parts: [{ text: `${systemPrompt}\n\n${userPrompt}` }] }],
            generationConfig: { temperature: 0.6 },
          }),
          signal: controller.signal,
        }
      );
      clearTimeout(timer);
      if (res.ok) {
        const payload = await res.json();
        const text = payload?.candidates?.[0]?.content?.parts?.[0]?.text || "";
        const parsed = JSON.parse(stripJsonFences(text));
        if (parsed && Array.isArray(parsed.chapters)) {
          return { data: parsed, provider: "gemini:gemini-2.5-flash" };
        }
      }
    } catch {}
  }

  const orKey = process.env.OPENROUTER_API_KEY?.trim();
  if (orKey) {
    for (const model of ["google/gemma-4-31b-it:free", "meta-llama/llama-3.3-70b-instruct:free"]) {
      const parsed = await callOpenAiJson({
        url: "https://openrouter.ai/api/v1/chat/completions",
        apiKey: orKey,
        model,
        systemPrompt,
        userPrompt,
      });
      if (parsed && Array.isArray(parsed.chapters)) {
        return { data: parsed, provider: `openrouter:${model}` };
      }
    }
  }

  return null;
}

const LEADING_PREFIX_RE =
  /^(?:the\s+)?(?:complete\s+|full\s+|secret\s+|true\s+|untold\s+)?(?:history|story|tale|biography|chronicle|rise|fall|rise\s+and\s+fall|evolution|origins|truth)\s+(?:of|about|behind)\s+/i;

function extractCoreSubjectApi(rawInput = "") {
  let clean = String(rawInput || "").replace(/\s+/g, " ").trim();
  for (let i = 0; i < 3; i++) {
    const stripped = clean.replace(LEADING_PREFIX_RE, "").trim();
    if (!stripped || stripped === clean) break;
    clean = stripped;
  }
  return clean.replace(/^the\s+(?=[A-Z0-9])/i, (m) => (clean.split(/\s+/).length >= 3 ? "" : m)).trim() || String(rawInput || "").trim();
}

const SMALL_TITLE_WORDS_API = new Set([
  "a", "an", "and", "as", "at", "but", "by", "for", "from", "in", "into",
  "nor", "of", "on", "or", "over", "per", "the", "to", "via", "vs", "with",
]);

function isExplicitDocumentaryTitleApi(raw = "") {
  const clean = String(raw || "").replace(/\s+/g, " ").trim();
  if (!clean) return false;
  const words = clean.split(/\s+/).filter(Boolean);
  if (words.length >= 3) return true;
  if (/[:?!]/.test(clean) && words.length >= 2) return true;
  return false;
}

function formatUserDocumentaryTitleApi(raw = "") {
  const clean = String(raw || "").replace(/#shorts/gi, "").replace(/\s+/g, " ").trim();
  if (!clean) return "";
  if (/[A-Z]/.test(clean)) return clean.slice(0, 100);
  const words = clean.split(/\s+/);
  return words
    .map((word, idx) => {
      const lower = word.toLowerCase();
      if (idx > 0 && idx < words.length - 1 && SMALL_TITLE_WORDS_API.has(lower)) return lower;
      return lower.replace(/^[a-z]/, (c) => c.toUpperCase());
    })
    .join(" ")
    .slice(0, 100);
}

function buildFallbackBlueprint(research, { topic = "", subjectType = "topic", durationMinutes = 5, tone = "investigative", thumbMood = "empire-noir" }) {
  const titleSubject = extractCoreSubjectApi(research.canonicalTitle || research.topic || topic);
  const rawParagraphs = String(research.extract || research.summary || "")
    .split(/\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 50);
  const webParagraphs = [
    ...(research.webResults || []).map((r) => [r.title, r.snippet].filter(Boolean).join(": ").trim()),
    ...(research.news || []).map((n) => (n.title ? `${n.title}${n.source ? ` (${n.source})` : ""}` : "")),
  ].filter((s) => s.length > 35);
  const paragraphs = [...rawParagraphs, ...webParagraphs];

  const chapterCount = durationMinutes <= 3 ? 4 : durationMinutes >= 8 ? 6 : 5;
  const secsPerChapter = Math.round((durationMinutes * 60) / chapterCount);
  const accentMap = {
    investigative: "#EF4444",
    prestige: "#F59E0B",
    "rise-and-fall": "#F97316",
    "tech-empire": "#38BDF8",
  };
  const accentColor = accentMap[tone] || "#EF4444";

  const chapterTemplates = [
    { title: "The Catalyst", eraLabel: "PROLOGUE", layout: "narrative-flow" },
    { title: "How It Started", eraLabel: research.bioFacts?.born || research.bioFacts?.founded || "ORIGINS", layout: "cinema-broll" },
    { title: "The Breakthrough", eraLabel: "TURNING POINT", layout: "impact-word" },
    { title: "Global Impact", eraLabel: "SCALE", layout: "narrative-flow" },
    { title: "Defining Moments", eraLabel: "SHIFT", layout: "cinema-broll" },
    { title: "What Comes Next", eraLabel: "TODAY", layout: "impact-word" },
  ].slice(0, chapterCount);

  const chapters = chapterTemplates.map((tpl, idx) => {
    const startSec = idx * secsPerChapter;
    const p1 = paragraphs[idx * 2] || research.summary || `${titleSubject} reshaped an entire generation.`;
    const p2 = paragraphs[idx * 2 + 1] || (research.news?.[idx]?.title ? `Recent reporting noted: ${research.news[idx].title}.` : p1);

    return {
      id: `ch-${idx + 1}`,
      number: idx + 1,
      title: tpl.title,
      eraLabel: tpl.eraLabel,
      startSec,
      summary: p1.slice(0, 180),
      beats: [
        {
          id: `ch-${idx + 1}-b1`,
          layout: tpl.layout,
          narration: p1.slice(0, 420),
          visualQuery: `${titleSubject} ${tpl.title} documentary footage`,
          aiVideoPrompt: `35mm cinema film frame depicting ${titleSubject}: ${tpl.title}`,
          onScreenTitle: tpl.title,
          statValue: research.bioFacts?.born || research.bioFacts?.founded || `CH.${idx + 1}`,
          statLabel: research.description || titleSubject,
          citationIds: [1, 2],
        },
        {
          id: `ch-${idx + 1}-b2`,
          layout: idx % 2 === 0 ? "cinema-broll" : "narrative-flow",
          narration: p2.slice(0, 420),
          visualQuery: `${titleSubject} archival video`,
          aiVideoPrompt: `Atmospheric documentary b-roll of ${titleSubject}`,
          onScreenTitle: research.sections?.[idx] || tpl.title,
          citationIds: [1, Math.min(3, research.bibliography?.length || 1)],
        },
      ],
    };
  });

  const hasExplicitTitle = isExplicitDocumentaryTitleApi(topic);
  const isHistory = /\bhistory\b|\bevolution\b/i.test(String(topic || ""));
  const draftedTitle = hasExplicitTitle
    ? formatUserDocumentaryTitleApi(topic)
    : isHistory
      ? `How ${titleSubject} Changed Everything`
      : subjectType === "person"
        ? `Inside the Mind of ${titleSubject}`
        : `${titleSubject}: How It Actually Started`;

  const displayWord = titleSubject
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, "")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .join(" ");

  return {
    youtubeTitle: draftedTitle,
    logline: research.summary?.slice(0, 220) || `An editorial deep dive into ${titleSubject}.`,
    accentColor,
    thumbnail: {
      displayWord: displayWord || "story",
      topicLabel: "A DOCUMENTARY",
      mood: thumbMood || "empire-noir",
      scenePrompt: `Widescreen 35mm documentary photograph capturing the world of ${titleSubject}, natural light, clean negative space on left for bold minimal white title, zero text`,
    },
    chapters,
  };
}

export async function POST(request) {
  if (!verifySessionRequest(request)) {
    return jsonResponse({ error: "Session locked. Unlock with your access key." }, 401);
  }

  try {
    const body = await request.json().catch(() => ({}));
    const topic = String(body.topic || "").trim();
    if (!topic) {
      return jsonResponse({ error: "Enter a person or documentary topic first." }, 400);
    }

    const subjectType = ["auto", "person", "topic"].includes(body.subjectType)
      ? body.subjectType
      : "auto";
    const actionMode = String(body.action || "research").toLowerCase();
    const selectedTitle = String(body.selectedTitle || "").trim();
    const selectedQid = String(body.selectedQid || "").trim();
    const forceAutoPick = Boolean(body.autoPick);

    if (actionMode === "search") {
      const searchRes = await searchDocumentaryCandidates(topic);
      return jsonResponse({ ok: true, mode: "candidates", ...searchRes }, 200);
    }

    if (!selectedTitle && !selectedQid && !forceAutoPick) {
      const searchRes = await searchDocumentaryCandidates(topic);
      if (searchRes.needsDisambiguation && searchRes.candidates.length > 0) {
        return jsonResponse({ ok: true, mode: "candidates", ...searchRes }, 200);
      }
    }

    const durationNum = Number(body.durationMinutes);
    const durationMinutes = durationNum <= 3 ? 3 : durationNum >= 8 ? 8 : 5;
    const tone = ["investigative", "prestige", "rise-and-fall", "tech-empire"].includes(body.tone)
      ? body.tone
      : "investigative";
    const thumbMood = ["mugshot-drama", "spotlight-stage", "empire-noir", "scandal-files"].includes(
      body.thumbMood
    )
      ? body.thumbMood
      : "mugshot-drama";
    const customNotes = String(body.customNotes || "").trim().slice(0, 600);

    const research = await researchDocumentaryTopic(topic, {
      subjectType,
      selectedTitle,
      selectedQid,
    });

    const chapterCount = durationMinutes <= 3 ? 4 : durationMinutes >= 8 ? 6 : 5;
    const totalTargetWords = durationMinutes * 145;
    const secsPerChapter = Math.round((durationMinutes * 60) / chapterCount);

    const lockedTitle = isExplicitDocumentaryTitleApi(topic) ? formatUserDocumentaryTitleApi(topic) : "";

    const systemPrompt = `You are an elite Netflix / Founders, Inc. / Vox documentary writer and filmmaker.
Write a captivating, factual, human-feeling YouTube documentary blueprint.
STRICT RULES:
1. Rely ONLY on verified facts in the supplied research dossier. Never invent fake quotes, numbers, or handles.
${
  lockedTitle
    ? `2. The creator explicitly chose this documentary title: "${lockedTitle}". Keep "youtubeTitle" strictly as "${lockedTitle}" without rewriting it or adding clichés.`
    : `2. NEVER write lazy generic titles like "The Untold Story of...", "The Story of...", or duplicate words like "Untold Story of History of Bitcoin". Craft natural titles like "How Bitcoin Rewrote Money" or "Inside the Creation of Bitcoin".`
}
3. Keep "displayWord" to 1-2 short lowercase words (like "bitcoin", "startups", "musk") matching minimal cinema posters.
4. Vary beat layouts across: "narrative-flow" (kinetic word-by-word typography over video), "cinema-broll" (pure B-roll + quiet subtitles), "impact-word" (giant single word/number over video), "black-breath" (dramatic pause sentence on black), "timeline-arc", "music-moment".
5. Create ${chapterCount} chapters (~${totalTargetWords} total spoken words, <= ${durationMinutes} min).
6. Return STRICT JSON ONLY (no markdown fences).`;

    const userPrompt = `TOPIC: ${topic}
CORE SUBJECT: ${extractCoreSubjectApi(research.canonicalTitle || topic)} (${research.subjectType})
WIKIDATA QID: ${research.qid || "N/A"}
DESCRIPTION: ${research.description || "N/A"}
FACTS: ${JSON.stringify(research.bioFacts)}
VERIFIED OFFICIAL SOCIALS (USE ONLY THESE HANDLES): ${JSON.stringify(research.verifiedSocials)}
SECTIONS: ${JSON.stringify(research.sections)}
RECENT NEWS & WEB SEARCH: ${JSON.stringify((research.webResults || research.news || []).slice(0, 8))}
BIBLIOGRAPHY IDS: ${JSON.stringify((research.bibliography || []).map((b) => ({ id: b.id, title: b.title, publisher: b.publisher })))}
WIKIPEDIA DOSSIER EXTRACT:
${(research.extract || "").slice(0, 8000)}

TONE: ${tone}
THUMBNAIL STYLE: ${thumbMood}
TARGET RUNTIME: ${durationMinutes} minutes (${chapterCount} chapters, ~${secsPerChapter}s per chapter)
${customNotes ? `CREATOR DIRECTION NOTES: ${customNotes}` : ""}

Return JSON with this exact schema:
{
  "youtubeTitle": "Sharp 40-66 char editorial documentary title (NEVER 'Untold Story of', NO #shorts)",
  "logline": "2-sentence gripping description",
  "accentColor": "#EF4444",
  "thumbnail": {
    "displayWord": "1-2 short lowercase words (e.g. bitcoin, startups)",
    "topicLabel": "A DOCUMENTARY",
    "scenePrompt": "Widescreen 35mm documentary photograph matching subject & ${thumbMood}, clean open negative space on left for white minimal typography, NO text"
  },
  "chapters": [
    {
      "id": "ch-1",
      "number": 1,
      "title": "Chapter Title",
      "eraLabel": "YEAR OR ERA",
      "startSec": 0,
      "summary": "1-sentence chapter focus",
      "beats": [
        {
          "id": "ch-1-b1",
          "layout": "narrative-flow",
          "narration": "Engaging spoken narration paragraph (35-65 words)...",
          "visualQuery": "specific YouTube/archive video search query matching what is spoken",
          "aiVideoPrompt": "16:9 35mm film visual prompt for this beat",
          "emphasisWords": ["1-2 key words or numbers"],
          "onScreenTitle": "Short 2-5 word title",
          "statValue": "optional bold stat like 94M or 2021",
          "statLabel": "optional label for stat",
          "citationIds": [1, 2]
        }
      ]
    }
  ]
}`;

    const llmRes = await generateDocBlueprintWithFreeLlm(systemPrompt, userPrompt);
    const fallbackBp = buildFallbackBlueprint(research, { topic, subjectType, durationMinutes, tone, thumbMood });
    const blueprint = llmRes?.data || fallbackBp;
    if (lockedTitle) {
      blueprint.youtubeTitle = lockedTitle;
    } else if (/^(?:the\s+)?(?:untold\s+story|story)\s+of\b|history of\s+(?:the\s+)?history of/i.test(String(blueprint.youtubeTitle || ""))) {
      blueprint.youtubeTitle = fallbackBp.youtubeTitle;
    }

    const cleanChapters = (Array.isArray(blueprint.chapters) ? blueprint.chapters : []).map((ch, idx) => ({
      id: ch.id || `ch-${idx + 1}`,
      number: Number(ch.number) || idx + 1,
      title: String(ch.title || `Chapter ${idx + 1}`).trim(),
      eraLabel: String(ch.eraLabel || "").trim(),
      startSec: Number.isFinite(Number(ch.startSec)) ? Number(ch.startSec) : idx * secsPerChapter,
      summary: String(ch.summary || "").trim(),
      beats: (Array.isArray(ch.beats) ? ch.beats : []).map((b, bIdx) => ({
        id: b.id || `ch-${idx + 1}-b${bIdx + 1}`,
        layout: [
          "narrative-flow",
          "cinema-broll",
          "impact-word",
          "black-breath",
          "timeline-arc",
          "music-moment",
          "cinematic-video",
          "paper-dossier",
          "dossier-split",
          "social-spotlight",
          "stat-impact",
        ].includes(b.layout)
          ? b.layout
          : "narrative-flow",
        narration: String(b.narration || "").trim(),
        visualQuery: String(b.visualQuery || `${research.canonicalTitle} ${ch.title}`).trim(),
        aiVideoPrompt: String(b.aiVideoPrompt || "").trim(),
        emphasisWords: Array.isArray(b.emphasisWords) ? b.emphasisWords : [],
        onScreenTitle: String(b.onScreenTitle || ch.title || "").trim(),
        statValue: String(b.statValue || "").trim(),
        statLabel: String(b.statLabel || "").trim(),
        socialPlatform: String(b.socialPlatform || "").trim(),
        socialHandle: String(b.socialHandle || "").trim(),
        citationIds: Array.isArray(b.citationIds) ? b.citationIds : [1],
      })),
    }));

    const docId = `doc_${Date.now().toString(36)}_${crypto.randomBytes(2).toString("hex")}`;
    const thumb = blueprint.thumbnail || {};
    const youtubeDescription = formatYouTubeDocumentaryDescription({
      summary: blueprint.logline || research.summary,
      chapters: cleanChapters,
      socials: research.verifiedSocials,
      bibliography: research.bibliography,
      topic: research.canonicalTitle || topic,
    });

    const doc = {
      id: docId,
      topic,
      canonicalTitle: research.canonicalTitle,
      subjectType: research.subjectType,
      durationMinutes,
      tone,
      thumbMood,
      youtubeTitle: String(lockedTitle || blueprint.youtubeTitle || fallbackBp.youtubeTitle).slice(0, 100),
      logline: String(blueprint.logline || research.summary || "").slice(0, 320),
      youtubeDescription,
      accentColor: blueprint.accentColor || "#EF4444",
      llmProvider: llmRes?.provider || "dossier-deterministic",
      status: "DRAFT",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      thumbnail: {
        displayWord: String(thumb.displayWord || research.canonicalTitle.split(" ")[0] || "STORY")
          .toUpperCase()
          .slice(0, 14),
        topicLabel: String(thumb.topicLabel || `${research.canonicalTitle} · Documentary`).slice(0, 36),
        documentaryTitle: String(
          lockedTitle || blueprint.youtubeTitle || thumb.documentaryTitle || fallbackBp.youtubeTitle
        ).slice(0, 68),
        plaqueTitle: String(thumb.plaqueTitle || research.canonicalTitle).slice(0, 28),
        plaqueSub: String(
          thumb.plaqueSub || research.bioFacts?.born || research.bioFacts?.founded || "DOCUMENTARY"
        ).slice(0, 22),
        mood: thumbMood,
        portraitPrompt: String(thumb.portraitPrompt || "").slice(0, 500),
        scenePrompt: String(thumb.scenePrompt || "").slice(0, 500),
      },
      research: {
        qid: research.qid,
        description: research.description,
        wikipediaUrl: research.wikipediaUrl,
        wikidataUrl: research.wikidataUrl,
        leadImageUrl: research.leadImageUrl,
        bioFacts: research.bioFacts,
        verifiedSocials: research.verifiedSocials,
        bibliography: research.bibliography,
        images: (research.images || []).slice(0, 8),
        news: (research.news || []).slice(0, 6),
        webResults: (research.webResults || []).slice(0, 10),
        enginesQueried: research.enginesQueried || [],
      },
      chapters: cleanChapters,
    };

    return jsonResponse({ ok: true, mode: "draft", doc }, 200);
  } catch (err) {
    console.error("[api/documentary POST]", err);
    return jsonResponse({ error: err?.message || "Failed to research documentary." }, 500);
  }
}
