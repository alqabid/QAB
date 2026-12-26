import crypto from "node:crypto";
import { jsonResponse, verifySessionRequest } from "./_session.js";
import {
  extractEntityQueryFromTitle,
  formatYouTubeDocumentaryDescription,
  researchDocumentaryTopic,
  searchDocumentaryCandidates,
} from "./_doc-researcher.js";
import {
  estimateScriptRuntimeMinutes,
  extractScriptSearchQueries,
  parseUserMediaUrls,
  splitScriptIntoChaptersAndBeats,
} from "./_script-planner.js";
import { searchSocialFindings } from "./_social-researcher.js";

function parseRobustLlmJson(text) {
  let cleaned = String(text || "")
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .replace(/<think>[\s\S]*$/gi, "")
    .trim()
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  if (!cleaned) return null;
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start >= 0 && end > start) {
      return JSON.parse(cleaned.slice(start, end + 1));
    }
    return null;
  }
}

async function callOpenAiJson({
  url,
  apiKey,
  model,
  systemPrompt,
  userPrompt,
  timeoutMs = 14_000,
  maxTokens = 2800,
  jsonObject = false,
  tag = "LLM",
}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const payload = {
      model,
      temperature: 0.55,
      max_tokens: maxTokens,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
    };
    if (jsonObject) {
      payload.response_format = { type: "json_object" };
    }
    const headers = { "Content-Type": "application/json" };
    if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

    const res = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    if (!res.ok) {
      const errTxt = await res.text().catch(() => "");
      console.warn(`[DOC:${tag}] ${model} HTTP ${res.status}: ${errTxt.slice(0, 120)}`);
      return null;
    }
    const data = await res.json();
    const content = data?.choices?.[0]?.message?.content;
    if (!content) return null;
    return parseRobustLlmJson(content);
  } catch (err) {
    console.warn(`[DOC:${tag}] ${model} skipped: ${err?.name === "AbortError" ? `timeout (${timeoutMs}ms)` : String(err?.message || err).slice(0, 100)}`);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function callFastFreeLlmJson(
  systemPrompt,
  userPrompt,
  {
    maxTokens = 2800,
    timeoutMs = 14_000,
    allowPollinations = true,
    validate = (d) => Boolean(d && typeof d === "object"),
  } = {}
) {
  // 1. Groq Free Tier FIRST (~1-2s, structured json_object)
  const groqKey = process.env.GROQ_API_KEY?.trim();
  if (groqKey) {
    for (const model of ["llama-3.3-70b-versatile", "llama-3.1-8b-instant"]) {
      const parsed = await callOpenAiJson({
        url: "https://api.groq.com/openai/v1/chat/completions",
        apiKey: groqKey,
        model,
        systemPrompt,
        userPrompt,
        timeoutMs: Math.min(timeoutMs, 14_000),
        maxTokens,
        jsonObject: true,
        tag: "Groq",
      });
      if (validate(parsed)) return { data: parsed, provider: `groq:${model}` };
    }
  }

  // 2. Hugging Face Router SECOND (Qwen4 / Qwen3.8 / Llama 3.3)
  const hfToken = process.env.HF_TOKEN?.trim();
  if (hfToken) {
    for (const model of ["Qwen/Qwen4-35B-A3B", "Qwen/Qwen3.8-27B", "meta-llama/Llama-3.3-70B-Instruct"]) {
      const parsed = await callOpenAiJson({
        url: "https://router.huggingface.co/v1/chat/completions",
        apiKey: hfToken,
        model,
        systemPrompt,
        userPrompt,
        timeoutMs: Math.min(timeoutMs, 12_000),
        maxTokens,
        tag: "HF",
      });
      if (validate(parsed)) return { data: parsed, provider: `huggingface:${model}` };
    }
  }

  // 3. Google Gemini Flash THIRD
  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  if (geminiKey) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), Math.min(timeoutMs, 14_000));
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(
          geminiKey
        )}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ parts: [{ text: `${systemPrompt}\n\n${userPrompt}` }] }],
            generationConfig: { temperature: 0.5, responseMimeType: "application/json" },
          }),
          signal: controller.signal,
        }
      );
      clearTimeout(timer);
      if (res.ok) {
        const payload = await res.json();
        const text = payload?.candidates?.[0]?.content?.parts?.[0]?.text || "";
        const parsed = parseRobustLlmJson(text);
        if (validate(parsed)) return { data: parsed, provider: "gemini:gemini-2.5-flash" };
      } else {
        console.warn(`[DOC:Gemini] HTTP ${res.status}`);
      }
    } catch (err) {
      console.warn(`[DOC:Gemini] skipped: ${String(err?.message || err).slice(0, 100)}`);
    }
  }

  // 4. OpenRouter Free Tier FOURTH
  const orKey = process.env.OPENROUTER_API_KEY?.trim();
  if (orKey) {
    for (const model of ["google/gemma-4-31b-it:free", "meta-llama/llama-3.3-70b-instruct:free"]) {
      const parsed = await callOpenAiJson({
        url: "https://openrouter.ai/api/v1/chat/completions",
        apiKey: orKey,
        model,
        systemPrompt,
        userPrompt,
        timeoutMs: Math.min(timeoutMs, 12_000),
        maxTokens,
        tag: "OpenRouter",
      });
      if (validate(parsed)) return { data: parsed, provider: `openrouter:${model}` };
    }
  }

  // 5. Keyless Pollinations fallback (last resort for final blueprint)
  if (allowPollinations) {
    const parsed = await callOpenAiJson({
      url: "https://text.pollinations.ai/openai",
      apiKey: "",
      model: "openai",
      systemPrompt,
      userPrompt,
      timeoutMs: Math.min(timeoutMs, 15_000),
      maxTokens,
      jsonObject: true,
      tag: "Pollinations",
    });
    if (validate(parsed)) return { data: parsed, provider: "pollinations:openai" };
  }

  return null;
}

async function generateDocBlueprintWithFreeLlm(systemPrompt, userPrompt) {
  return callFastFreeLlmJson(systemPrompt, userPrompt, {
    maxTokens: 3200,
    timeoutMs: 14_000,
    allowPollinations: true,
    validate: (d) => Boolean(d && Array.isArray(d.chapters) && d.chapters.length > 0),
  });
}

async function analyzeDocumentaryTitleApi(
  topic,
  { subjectType = "auto", durationMinutes = 5, tone = "investigative", customNotes = "" } = {}
) {
  const clean = String(topic || "").trim();
  const heuristicEntity = extractEntityQueryFromTitle(clean) || clean;
  const fallbackPlan = {
    coreSubject: heuristicEntity,
    subjectType: subjectType === "person" || subjectType === "topic" ? subjectType : "topic",
    centralQuestion: clean,
    wikiQueries: [heuristicEntity],
    webQueries: [clean],
    chapterOutline: [],
    provider: "heuristic",
  };

  const chapterCount = durationMinutes <= 3 ? 4 : durationMinutes >= 8 ? 6 : 5;
  const systemPrompt = `You are a documentary research director.
Given ONLY a user's documentary title, identify the exact primary subject and research angle BEFORE searching the web or Wikipedia.
CRITICAL RULES:
- Strip framing words ("What happened to", "Why did", "Where is", "How", "The dark side of") to find the real person/company/event ("WHAT HAPPENED TO KOBE BRYANT?" -> coreSubject: "Kobe Bryant", NEVER an album/song sharing those words).
- Every query and chapter outline item MUST focus strictly on answering the exact documentary title.
- Return STRICT JSON ONLY:
{
  "coreSubject": "Exact canonical Wikipedia/entity name (e.g. Kobe Bryant)",
  "subjectType": "person" | "topic",
  "centralQuestion": "1 sentence explaining the exact focus/question of the title",
  "wikiQueries": ["Exact primary Wikipedia article title", "Optional 2nd specific Wikipedia article for the title's key event/angle (e.g. 2020 Calabasas helicopter crash)"],
  "webQueries": ["Focused web search query capturing the title's angle", "2nd focused search query"],
  "chapterOutline": ["${chapterCount} short specific chapter titles answering the documentary title in story order"]
}`;

  const userPrompt = `DOCUMENTARY TITLE: ${clean}
REQUESTED TYPE: ${subjectType} | TONE: ${tone} | CHAPTERS: ${chapterCount}
${customNotes ? `CREATOR NOTES: ${customNotes}` : ""}`;

  const res = await callFastFreeLlmJson(systemPrompt, userPrompt, {
    maxTokens: 550,
    timeoutMs: 9_000,
    allowPollinations: false,
    validate: (d) => Boolean(d && typeof d.coreSubject === "string" && d.coreSubject.trim()),
  });

  if (!res?.data) return fallbackPlan;
  const d = res.data;
  return {
    coreSubject: String(d.coreSubject || heuristicEntity).trim(),
    subjectType:
      subjectType !== "auto"
        ? subjectType
        : d.subjectType === "person" || d.subjectType === "topic"
          ? d.subjectType
          : "topic",
    centralQuestion: String(d.centralQuestion || clean).trim(),
    wikiQueries: Array.isArray(d.wikiQueries) ? d.wikiQueries.map((x) => String(x || "").trim()).filter(Boolean).slice(0, 2) : [heuristicEntity],
    webQueries: Array.isArray(d.webQueries) ? d.webQueries.map((x) => String(x || "").trim()).filter(Boolean).slice(0, 2) : [clean],
    chapterOutline: Array.isArray(d.chapterOutline) ? d.chapterOutline.map((x) => String(x || "").trim()).filter(Boolean).slice(0, 6) : [],
    provider: res.provider,
  };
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

function sanitizeDocNarrationApi(raw = "", maxChars = 420) {
  let text = String(raw || "")
    .replace(/\r/g, " ")
    .replace(/^===.*===$/gm, " ")
    .replace(/\[(?:tier-\d[^\]]*|ARTICLE EXCERPT[^\]]*|citation needed|note \d+|\d+)\]/gi, " ")
    .replace(/\bVerified sources?:[^.\n]*\./gi, " ")
    .replace(/\b\d+\s+verified\s+sources\b[^.\n]*(?:\.|$)/gi, " ")
    .replace(/\bGoogle Search Summary:\s*/gi, " ")
    .replace(/\b\d+\s+pts\s*\/\s*\d+\s+comments\s+press\s+link\s+on\s+[^\s.]+/gi, " ")
    .replace(/\(\s*stylized in all caps\s*\)/gi, "")
    .replace(/https?:\/\/\S+/gi, " ")
    .replace(/[#*_`~|>•▪]+/g, " ")
    .replace(/\s+-\s+(?:Reuters|BBC|CNN|ESPN|Yahoo Sports|Associated Press|People\.com|PEOPLE|Forbes|Bloomberg)\b\.?$/i, "")
    .replace(/\s+([,.;:!?])/g, "$1")
    .replace(/([,;:])\s*\./g, ".")
    .replace(/\s+/g, " ")
    .trim();

  if (!text) return "";
  if (text.length > maxChars) {
    const windowStr = text.slice(0, maxChars);
    const lastEnd = Math.max(
      windowStr.lastIndexOf(". "),
      windowStr.lastIndexOf("! "),
      windowStr.lastIndexOf("? "),
      /[.!?]$/.test(windowStr) ? windowStr.length - 1 : -1
    );
    if (lastEnd >= Math.floor(maxChars * 0.4)) {
      text = windowStr.slice(0, lastEnd + 1).trim();
    } else {
      const cut = windowStr.replace(/\s+\S*$/, "").trim();
      text = cut ? (/[.!?]$/.test(cut) ? cut : `${cut}.`) : "";
    }
  } else if (!/[.!?]$/.test(text)) {
    text = `${text}.`;
  }
  return text;
}

function deduplicateDocChaptersApi(chapters = []) {
  if (!Array.isArray(chapters)) return [];
  const seen = [];
  const tooSimilar = (a, b) => {
    const na = a.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    const nb = b.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    if (!na || !nb) return false;
    if (na === nb) return true;
    if (na.length >= 24 && nb.length >= 24 && (na.includes(nb) || nb.includes(na))) return true;
    const ta = new Set(na.split(" ").filter((w) => w.length >= 3));
    const tb = new Set(nb.split(" ").filter((w) => w.length >= 3));
    if (ta.size < 4 || tb.size < 4) return false;
    let inter = 0;
    for (const t of ta) if (tb.has(t)) inter++;
    return inter / (ta.size + tb.size - inter) >= 0.72;
  };
  const out = [];
  for (const ch of chapters) {
    const keptBeats = [];
    for (const beat of Array.isArray(ch?.beats) ? ch.beats : []) {
      const clean = sanitizeDocNarrationApi(beat?.narration || "", 440);
      if (!clean) continue;
      const sentences = clean.match(/[^.!?]+[.!?]+/g) || [clean];
      const uniq = [];
      for (const s of sentences) {
        const trimmed = s.trim();
        if (!trimmed) continue;
        if (trimmed.replace(/[^a-z0-9]+/gi, "").length >= 16 && seen.some((prev) => tooSimilar(prev, trimmed))) {
          continue;
        }
        seen.push(trimmed);
        uniq.push(trimmed);
      }
      if (uniq.length) keptBeats.push({ ...beat, narration: uniq.join(" ").trim() });
    }
    if (keptBeats.length) out.push({ ...ch, beats: keptBeats });
  }
  return out;
}

function buildFallbackBlueprint(research, { topic = "", subjectType = "topic", durationMinutes = 5, tone = "investigative", thumbMood = "empire-noir", titlePlan = null }) {
  const titleSubject = extractCoreSubjectApi(titlePlan?.coreSubject || research.canonicalTitle || research.topic || topic);
  const isMetadataNoise = (s) =>
    /^(?:===|\[|Google Search Summary:|\d+\s+verified\s+sources\b)/i.test(s) ||
    /\bpts\s*\/\s*\d+\s+comments\s+press\s+link\b/i.test(s);

  const rawParagraphs = String(research.extract || research.summary || "")
    .split(/\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 50 && !isMetadataNoise(s))
    .map((s) => sanitizeDocNarrationApi(s, 380))
    .filter((s) => s.length > 45);
  const webParagraphs = [
    ...(research.webResults || []).map((r) => [r.title, r.snippet].filter(Boolean).join(". ").trim()),
    ...(research.news || []).map((n) => (n.title ? `${n.title}${n.source ? ` (${n.source})` : ""}` : "")),
  ]
    .filter((s) => s.length > 35 && !isMetadataNoise(s))
    .map((s) => sanitizeDocNarrationApi(s, 360))
    .filter((s) => s.length > 40);

  const angleKeywords = `${topic} ${titlePlan?.centralQuestion || ""} ${(titlePlan?.webQueries || []).join(" ")}`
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

  const chapterCount = durationMinutes <= 3 ? 4 : durationMinutes >= 8 ? 6 : 5;
  const secsPerChapter = Math.round((durationMinutes * 60) / chapterCount);
  const accentMap = {
    investigative: "#EF4444",
    prestige: "#F59E0B",
    "rise-and-fall": "#F97316",
    "tech-empire": "#38BDF8",
  };
  const accentColor = accentMap[tone] || "#EF4444";

  const outline = Array.isArray(titlePlan?.chapterOutline) ? titlePlan.chapterOutline : [];
  const defaultTemplates = [
    { title: "The Catalyst", eraLabel: "PROLOGUE", layout: "narrative-flow" },
    { title: "How It Started", eraLabel: research.bioFacts?.born || research.bioFacts?.founded || "ORIGINS", layout: "cinema-broll" },
    { title: "The Turning Point", eraLabel: "TURNING POINT", layout: "impact-word" },
    { title: "Global Impact", eraLabel: "SCALE", layout: "narrative-flow" },
    { title: "Defining Moments", eraLabel: "SHIFT", layout: "cinema-broll" },
    { title: "What Comes Next", eraLabel: "LEGACY", layout: "impact-word" },
  ];
  const chapterTemplates = Array.from({ length: chapterCount }, (_, i) => ({
    title: outline[i] || defaultTemplates[i].title,
    eraLabel: defaultTemplates[i].eraLabel,
    layout: defaultTemplates[i].layout,
  }));

  const chapters = [];
  for (let idx = 0; idx < chapterTemplates.length; idx++) {
    const tpl = chapterTemplates[idx];
    const startSec = idx * secsPerChapter;
    const p1 =
      paragraphs[idx * 2] ||
      (idx === 0 ? sanitizeDocNarrationApi(research.summary || `${titleSubject} reshaped an entire generation.`, 360) : "");
    const p2Raw =
      paragraphs[idx * 2 + 1] ||
      (research.news?.[idx]?.title ? sanitizeDocNarrationApi(research.news[idx].title, 320) : "");
    const p2 = p2Raw && p2Raw.toLowerCase() !== p1.toLowerCase() ? p2Raw : "";
    const chBeats = [];
    if (p1) {
      chBeats.push({
        id: `ch-${idx + 1}-b1`,
        layout: tpl.layout,
        narration: p1,
        visualQuery: `${titleSubject} ${tpl.title} documentary footage`,
        aiVideoPrompt: `35mm cinema film frame depicting ${titleSubject}: ${tpl.title}`,
        onScreenTitle: tpl.title,
        statValue: research.bioFacts?.born || research.bioFacts?.founded || `CH.${idx + 1}`,
        statLabel: research.description || titleSubject,
        citationIds: [1, 2],
      });
    }
    if (p2) {
      chBeats.push({
        id: `ch-${idx + 1}-b2`,
        layout: idx % 2 === 0 ? "cinema-broll" : "narrative-flow",
        narration: p2,
        visualQuery: `${titleSubject} archival video`,
        aiVideoPrompt: `Atmospheric documentary b-roll of ${titleSubject}`,
        onScreenTitle: research.sections?.[idx] || tpl.title,
        citationIds: [1, Math.min(3, research.bibliography?.length || 1)],
      });
    }
    if (chBeats.length > 0) {
      chapters.push({
        id: `ch-${idx + 1}`,
        number: idx + 1,
        title: tpl.title,
        eraLabel: tpl.eraLabel,
        startSec,
        summary: p1.slice(0, 180),
        beats: chBeats,
      });
    }
  }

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
    logline: titlePlan?.centralQuestion && titlePlan.centralQuestion !== draftedTitle
      ? `${draftedTitle}: ${titlePlan.centralQuestion}`.slice(0, 220)
      : research.summary?.slice(0, 220) || `An investigative documentary exploring ${draftedTitle}.`,
    accentColor,
    thumbnail: {
      displayWord: String(titleSubject || displayWord || "").slice(0, 48),
      conceptSummary: `Bespoke visual metaphor illustrating "${titleSubject}" with topic-communicating headline text.`,
      topicLabel: "",
      mood: thumbMood || "auto",
      scenePrompt: `Original 16:9 visual concept dramatizing "${titleSubject}" so viewers instantly understand the video idea, natural dramatic lighting, zero template badges`,
    },
    chapters: deduplicateDocChaptersApi(chapters),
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
    const videoFormat = ["documentary", "video-essay", "explainer", "breakdown", "biography"].includes(
      String(body.videoFormat || "").toLowerCase()
    )
      ? String(body.videoFormat).toLowerCase()
      : "documentary";
    const actionMode = String(body.action || "research").toLowerCase();
    const selectedTitle = String(body.selectedTitle || "").trim();
    const selectedQid = String(body.selectedQid || "").trim();
    const forceAutoPick = Boolean(body.autoPick);

    if (actionMode === "search") {
      const searchRes = await searchDocumentaryCandidates(topic);
      return jsonResponse({ ok: true, mode: "candidates", ...searchRes }, 200);
    }

    const tone = ["investigative", "prestige", "rise-and-fall", "tech-empire"].includes(body.tone)
      ? body.tone
      : "investigative";
    const thumbMood = ["auto", "mugshot-drama", "spotlight-stage", "empire-noir", "scandal-files"].includes(
      body.thumbMood
    )
      ? body.thumbMood
      : "auto";

    if (actionMode === "script-to-video") {
      const scriptText = String(body.scriptText || "").trim();
      const runtime = estimateScriptRuntimeMinutes(scriptText);
      if (runtime.wordCount < 20 || scriptText.length < 80) {
        return jsonResponse(
          { error: "Paste a longer script (at least 20 words) so AI can build chapters and research matching clips." },
          400
        );
      }

      const customMediaUrls = parseUserMediaUrls(body.customMediaUrls || "");
      const baseChapters = splitScriptIntoChaptersAndBeats(scriptText, topic, { videoFormat });
      const flatBaseBeats = baseChapters.flatMap((c) => c.beats || []);
      const scriptQueries = extractScriptSearchQueries(topic, flatBaseBeats, 10);
      const coreEntity = extractEntityQueryFromTitle(topic) || topic;

      const [research, extraSocials] = await Promise.all([
        researchDocumentaryTopic(topic, {
          subjectType: "auto",
          titlePlan: {
            coreSubject: coreEntity,
            centralQuestion: topic,
            webQueries: scriptQueries.slice(0, 4),
          },
        }),
        searchSocialFindings(topic, {
          subjectName: coreEntity,
          extraQueries: scriptQueries.slice(0, 3),
          maxPerPlatform: 4,
        }).catch(() => ({
          socialPosts: [],
          socialVideoUrls: [],
          platformCounts: { x: 0, instagram: 0, tiktok: 0, youtube: 0 },
          enginesQueried: [],
        })),
      ]);

      // Merge deduplicated social posts & video URLs (user-pasted links + research social hits)
      const mergedSocialMap = new Map();
      for (const sp of [...(research.socialPosts || []), ...(extraSocials.socialPosts || [])]) {
        if (sp?.url && !mergedSocialMap.has(sp.url.toLowerCase())) {
          mergedSocialMap.set(sp.url.toLowerCase(), sp);
        }
      }
      const mergedSocialPosts = Array.from(mergedSocialMap.values());

      const vidSeen = new Set();
      const mergedSocialVideos = [];
      for (const u of customMediaUrls.filter((x) => x.isVideoCandidate)) {
        const key = u.url.toLowerCase();
        if (!vidSeen.has(key)) {
          vidSeen.add(key);
          mergedSocialVideos.push({ url: u.url, sourceUrl: u.url, platform: u.platform, credit: u.credit, title: topic });
        }
      }
      for (const sv of [...(research.socialVideoUrls || []), ...(extraSocials.socialVideoUrls || [])]) {
        const key = String(sv?.url || "").toLowerCase();
        if (key && !vidSeen.has(key)) {
          vidSeen.add(key);
          mergedSocialVideos.push(sv);
        }
      }

      // Fast free LLM enrichment for chapter titles, visual/social queries, layouts & stats ONLY (never edits user narration!)
      const beatInputList = flatBaseBeats.slice(0, 18).map((b) => ({
        id: b.id,
        excerpt: b.narration.slice(0, 180),
      }));
      const enrichSys = `You are a master 16:9 YouTube video editor designing visual B-roll & social clip search queries for a user's exact script.
STRICT RULES:
1. NEVER change or return rewritten narration. Only plan visual queries, layouts, chapter titles, and thumbnail packaging.
2. Focus visualQuery on specific searchable footage (person/event/product + clip/interview/footage).
3. Vary "layout" across "cinema-broll", "narrative-flow", "impact-word", "quote-spotlight", "timeline-arc".
4. Return STRICT JSON ONLY.`;
      const enrichUsr = `VIDEO TITLE: ${topic}
FORMAT: ${videoFormat}
TONE: ${tone}
SCRIPT EXCERPTS PER BEAT:
${JSON.stringify(beatInputList)}

Return JSON:
{
  "logline": "2-sentence YouTube video description",
  "accentColor": "#EF4444",
  "thumbnail": {
    "displayWord": "2-5 punchy words communicating the exact video idea (NEVER generic filler like 'STORY')",
    "conceptSummary": "1 sentence describing a completely unique visual concept for this video (no templates)",
    "scenePrompt": "Original bespoke 16:9 visual metaphor depicting the topic and tension of the video"
  },
  "beatsMeta": [
    {
      "id": "ch-1-b1",
      "layout": "cinema-broll",
      "onScreenTitle": "2-5 word title",
      "visualQuery": "specific video search query for YouTube/TikTok/IG/X",
      "aiVideoPrompt": "16:9 35mm cinema visual prompt",
      "statValue": "optional bold number/year",
      "statLabel": "optional stat label"
    }
  ]
}`;
      const llmRes = await callFastFreeLlmJson(enrichSys, enrichUsr, {
        maxTokens: 2000,
        timeoutMs: 12_000,
        validate: (d) => Boolean(d && typeof d === "object" && (Array.isArray(d.beatsMeta) || d.logline)),
      });

      const metaById = new Map(
        (Array.isArray(llmRes?.data?.beatsMeta) ? llmRes.data.beatsMeta : []).map((m) => [m.id, m])
      );
      const validLayouts = new Set([
        "narrative-flow",
        "cinema-broll",
        "impact-word",
        "black-breath",
        "timeline-arc",
        "quote-spotlight",
        "music-moment",
        "cinematic-video",
        "motion-chart",
        "motion-collage",
        "motion-map-network",
        "motion-split-compare",
        "motion-kinetic-headlines",
        "motion-process-flow",
      ]);

      const enrichedChapters = baseChapters.map((ch) => ({
        ...ch,
        beats: (ch.beats || []).map((origBeat) => {
          const m = metaById.get(origBeat.id) || {};
          return {
            ...origBeat,
            layout: validLayouts.has(m.layout) ? m.layout : origBeat.layout,
            onScreenTitle: String(m.onScreenTitle || origBeat.onScreenTitle || ch.title).trim().slice(0, 48),
            visualQuery: String(m.visualQuery || origBeat.visualQuery).trim(),
            aiVideoPrompt: String(m.aiVideoPrompt || origBeat.aiVideoPrompt).trim(),
            statValue: String(m.statValue || origBeat.statValue || "").trim(),
            statLabel: String(m.statLabel || origBeat.statLabel || "").trim(),
            narration: origBeat.narration, // STRICTLY verbatim user narration
          };
        }),
      }));

      const docId = `doc_${Date.now().toString(36)}_${crypto.randomBytes(2).toString("hex")}`;
      const durationMinutes = Math.max(3, Math.min(12, Math.ceil(runtime.estimatedMinutes)));
      const thumb = llmRes?.data?.thumbnail || {};
      const youtubeDescription = formatYouTubeDocumentaryDescription({
        summary: llmRes?.data?.logline || research.summary || topic,
        chapters: enrichedChapters,
        socials: research.verifiedSocials || [],
        bibliography: research.bibliography || [],
        topic: research.canonicalTitle || topic,
      });

      const doc = {
        id: docId,
        creationMode: "script-to-video",
        videoFormat,
        topic,
        canonicalTitle: research.canonicalTitle || coreEntity || topic,
        subjectType: research.subjectType || "topic",
        durationMinutes,
        scriptWordCount: runtime.wordCount,
        customMediaUrls,
        tone,
        thumbMood,
        youtubeTitle: topic.slice(0, 100),
        logline: String(llmRes?.data?.logline || research.summary || `Compiled ${videoFormat} video for ${topic}.`).slice(0, 320),
        youtubeDescription,
        accentColor: llmRes?.data?.accentColor || "#EF4444",
        llmProvider: llmRes?.provider || "script-planner",
        status: "DRAFT",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        thumbnail: {
          displayWord: String(thumb.displayWord || topic)
            .toUpperCase()
            .slice(0, 48),
          conceptSummary: String(
            thumb.conceptSummary || `Bespoke visual concept illustrating "${topic}" with topic-driven typography.`
          ).slice(0, 220),
          topicLabel: "",
          documentaryTitle: topic.slice(0, 68),
          plaqueTitle: "",
          plaqueSub: "",
          mood: thumbMood || "auto",
          portraitPrompt: "",
          scenePrompt: String(thumb.scenePrompt || "").slice(0, 500),
        },
        research: {
          qid: research.qid || "",
          description: research.description || "",
          wikipediaUrl: research.wikipediaUrl || "",
          wikidataUrl: research.wikidataUrl || "",
          leadImageUrl: research.leadImageUrl || "",
          bioFacts: research.bioFacts || {},
          verifiedSocials: research.verifiedSocials || [],
          socialPosts: mergedSocialPosts,
          socialVideoUrls: mergedSocialVideos,
          socialPlatformCounts: extraSocials.platformCounts || research.socialPlatformCounts || {},
          bibliography: research.bibliography || [],
          images: (research.images || []).slice(0, 8),
          news: (research.news || []).slice(0, 6),
          webResults: (research.webResults || []).slice(0, 10),
          enginesQueried: [
            ...new Set([...(research.enginesQueried || []), ...(extraSocials.enginesQueried || [])]),
          ],
          consensus: research.consensus || null,
        },
        chapters: enrichedChapters,
      };

      return jsonResponse({ ok: true, mode: "draft", doc }, 200);
    }

    if (!selectedTitle && !selectedQid && !forceAutoPick) {
      const searchRes = await searchDocumentaryCandidates(topic);
      if (searchRes.needsDisambiguation && searchRes.candidates.length > 0) {
        return jsonResponse({ ok: true, mode: "candidates", ...searchRes }, 200);
      }
    }

    const durationNum = Number(body.durationMinutes);
    const durationMinutes = durationNum <= 3 ? 3 : durationNum >= 8 ? 8 : 5;
    const customNotes = String(body.customNotes || "").trim().slice(0, 600);

    const titlePlan = await analyzeDocumentaryTitleApi(topic, {
      subjectType,
      durationMinutes,
      tone,
      customNotes,
    });

    const research = await researchDocumentaryTopic(topic, {
      subjectType: subjectType === "auto" ? (titlePlan.subjectType || "auto") : subjectType,
      selectedTitle,
      selectedQid,
      titlePlan,
    });

    const chapterCount = durationMinutes <= 3 ? 4 : durationMinutes >= 8 ? 6 : 5;
    const totalTargetWords = durationMinutes * 145;
    const secsPerChapter = Math.round((durationMinutes * 60) / chapterCount);

    const lockedTitle = isExplicitDocumentaryTitleApi(topic) ? formatUserDocumentaryTitleApi(topic) : "";
    const focusTitle = lockedTitle || topic;

    const systemPrompt = `You are an elite Netflix / Founders, Inc. / Vox long-form YouTube filmmaker crafting a ${videoFormat.replace(/-/g, " ")}.
Write a captivating, factual, human-feeling 16:9 YouTube video blueprint.
STRICT RULES:
1. EVERY chapter, logline, narration beat, visualQuery, and aiVideoPrompt MUST focus strictly on answering/exploring "${focusTitle}" (${titlePlan.centralQuestion}). Never drift into a generic biography or unrelated album/song.
2. Rely ONLY on verified facts in the supplied research dossier. Synthesize verified facts corroborated across MULTIPLE independent reputable sources (Google Search/News, Bing News, DuckDuckGo, press archives, and Wikipedia) - do NOT treat Wikipedia as the only source or include uncorroborated single-blog rumors. Never invent fake quotes, numbers, or handles.
3. VOICEOVER & STORYTELLING: Narrate like a calm, mature US American documentary storyteller using clean, complete sentences and distinct new facts in EVERY beat. NEVER repeat earlier facts or sentences across chapters, and NEVER put URLs, citations ([1]), tags, or metadata inside "narration".
${
  lockedTitle
    ? `4. The creator explicitly chose this documentary title: "${lockedTitle}". Keep "youtubeTitle" strictly as "${lockedTitle}" without rewriting it or adding clichés.`
    : `4. NEVER write lazy generic titles like "The Untold Story of...", "The Story of...", or duplicate words like "Untold Story of History of Bitcoin". Craft natural titles like "How Bitcoin Rewrote Money" or "Inside the Creation of Bitcoin".`
}
5. Keep "displayWord" to 1-2 short lowercase words (like "kobe", "bitcoin", "startups") matching minimal cinema posters.
6. Vary beat layouts across: "narrative-flow" (kinetic word-by-word typography over video), "cinema-broll" (pure B-roll + quiet subtitles), "impact-word" (animated stat/number counter over video), "quote-spotlight" (pure editorial serif quote focus), "black-breath" (dramatic pause sentence on black), "timeline-arc", "music-moment".
7. Create ${chapterCount} chapters (~${totalTargetWords} total spoken words, <= ${durationMinutes} min).
8. Return STRICT JSON ONLY (no markdown fences).`;

    const userPrompt = `EXACT DOCUMENTARY TITLE TO FOCUS ON: ${focusTitle}
CORE SUBJECT: ${titlePlan.coreSubject || extractCoreSubjectApi(research.canonicalTitle || topic)} (${research.subjectType})
CENTRAL QUESTION / ANGLE: ${titlePlan.centralQuestion || focusTitle}
SUGGESTED CHAPTER ARC FOR THIS TITLE: ${JSON.stringify(titlePlan.chapterOutline || [])}
WIKIDATA QID: ${research.qid || "N/A"}
DESCRIPTION: ${research.description || "N/A"}
FACTS: ${JSON.stringify(research.bioFacts)}
VERIFIED OFFICIAL SOCIALS (USE ONLY THESE HANDLES): ${JSON.stringify(research.verifiedSocials)}
SECTIONS: ${JSON.stringify(research.sections)}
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
MULTI-ENGINE WEB & ENCYCLOPEDIA DOSSIER EXTRACT:
${(research.extract || "").slice(0, 9500)}

TONE: ${tone}
TARGET RUNTIME: ${durationMinutes} minutes (${chapterCount} chapters, ~${secsPerChapter}s per chapter)
${customNotes ? `CREATOR DIRECTION NOTES: ${customNotes}` : ""}

Return JSON with this exact schema:
{
  "youtubeTitle": "Sharp 40-66 char editorial documentary title (NEVER 'Untold Story of', NO #shorts)",
  "logline": "2-sentence gripping description",
  "accentColor": "#EF4444",
  "thumbnail": {
    "displayWord": "2-5 punchy words communicating the exact topic/question on the thumbnail (NEVER generic words like 'STORY' or 'UNTOLD')",
    "conceptSummary": "1 sentence describing a unique, non-templated visual metaphor designed specifically for this video",
    "topicLabel": "",
    "scenePrompt": "Original bespoke 16:9 visual concept dramatizing this exact video idea, dramatic lighting, zero template borders or badges"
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
    const fallbackBp = buildFallbackBlueprint(research, { topic, subjectType, durationMinutes, tone, thumbMood, titlePlan });
    const blueprint = llmRes?.data || fallbackBp;
    if (lockedTitle) {
      blueprint.youtubeTitle = lockedTitle;
    } else if (/^(?:the\s+)?(?:untold\s+story|story)\s+of\b|history of\s+(?:the\s+)?history of/i.test(String(blueprint.youtubeTitle || ""))) {
      blueprint.youtubeTitle = fallbackBp.youtubeTitle;
    }

    const rawCleanChapters = (Array.isArray(blueprint.chapters) ? blueprint.chapters : []).map((ch, idx) => ({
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
          "quote-spotlight",
          "music-moment",
          "cinematic-video",
          "motion-chart",
          "motion-collage",
          "motion-map-network",
          "motion-split-compare",
          "motion-kinetic-headlines",
          "motion-process-flow",
          "paper-dossier",
          "dossier-split",
          "social-spotlight",
          "stat-impact",
        ].includes(b.layout)
          ? b.layout
          : "narrative-flow",
        narration: sanitizeDocNarrationApi(b.narration || "", 440),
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
    const cleanChapters = deduplicateDocChaptersApi(rawCleanChapters);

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
      creationMode: "ai-research",
      videoFormat,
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
        displayWord: String(thumb.displayWord || lockedTitle || blueprint.youtubeTitle || research.canonicalTitle || topic)
          .toUpperCase()
          .slice(0, 48),
        conceptSummary: String(
          thumb.conceptSummary || `Bespoke visual concept illustrating "${lockedTitle || blueprint.youtubeTitle || research.canonicalTitle}".`
        ).slice(0, 220),
        topicLabel: "",
        documentaryTitle: String(
          lockedTitle || blueprint.youtubeTitle || thumb.documentaryTitle || fallbackBp.youtubeTitle
        ).slice(0, 68),
        plaqueTitle: "",
        plaqueSub: "",
        mood: thumbMood || "auto",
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
        socialPosts: research.socialPosts || [],
        socialVideoUrls: research.socialVideoUrls || [],
        socialPlatformCounts: research.socialPlatformCounts || { x: 0, instagram: 0, tiktok: 0, youtube: 0 },
        bibliography: research.bibliography,
        images: (research.images || []).slice(0, 8),
        news: (research.news || []).slice(0, 6),
        webResults: (research.webResults || []).slice(0, 10),
        enginesQueried: research.enginesQueried || [],
        consensus: research.consensus || null,
        titleBreakdown: titlePlan,
      },
      chapters: cleanChapters,
    };

    return jsonResponse({ ok: true, mode: "draft", doc }, 200);
  } catch (err) {
    console.error("[api/documentary POST]", err);
    return jsonResponse({ error: err?.message || "Failed to research documentary." }, 500);
  }
}
