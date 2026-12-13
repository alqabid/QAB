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

function buildFallbackBlueprint(research, { durationMinutes = 5, tone = "investigative", thumbMood = "empire-noir" }) {
  const titleSubject = research.canonicalTitle || research.topic;
  const paragraphs = String(research.extract || research.summary || "")
    .split(/\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 60);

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
    { title: "The Hook & Enigma", eraLabel: "PROLOGUE", layout: "cinematic-video" },
    { title: "Origins & Early Foundation", eraLabel: research.bioFacts?.born || research.bioFacts?.founded || "ORIGINS", layout: "paper-dossier" },
    { title: "The Breakthrough Moment", eraLabel: "TURNING POINT", layout: "timeline-arc" },
    { title: "Influence, Scale & Digital Reach", eraLabel: "PUBLIC FOOTPRINT", layout: research.verifiedSocials?.length ? "social-spotlight" : "stat-impact" },
    { title: "Turning Points & Defining Chapters", eraLabel: "IMPACT", layout: "cinematic-video" },
    { title: "Where Everything Stands Today", eraLabel: "PRESENT DAY", layout: "stat-impact" },
  ].slice(0, chapterCount);

  const chapters = chapterTemplates.map((tpl, idx) => {
    const startSec = idx * secsPerChapter;
    const p1 = paragraphs[idx * 2] || research.summary || `${titleSubject} became one of the defining stories of its era.`;
    const p2 = paragraphs[idx * 2 + 1] || (research.news?.[idx]?.title ? `Recent reporting noted: ${research.news[idx].title}.` : p1);
    const primarySocial = research.verifiedSocials?.[0] || null;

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
          layout: idx === 0 ? "cinematic-video" : tpl.layout,
          narration: p1.slice(0, 420),
          visualQuery: `${titleSubject} ${tpl.title} interview documentary`,
          visualPrompt: `Atmospheric cinematic documentary scene depicting ${titleSubject} during ${tpl.title}`,
          onScreenTitle: tpl.title,
          statValue: research.bioFacts?.born || research.bioFacts?.founded || `#${idx + 1}`,
          statLabel: research.description || titleSubject,
          socialPlatform: primarySocial?.platform || "",
          socialHandle: primarySocial?.handle || "",
          citationIds: [1, 2],
        },
        {
          id: `ch-${idx + 1}-b2`,
          layout: idx % 2 === 0 ? "paper-dossier" : "cinematic-video",
          narration: p2.slice(0, 420),
          visualQuery: `${titleSubject} archive footage`,
          visualPrompt: `Clean editorial documentary archive frame of ${titleSubject}`,
          onScreenTitle: research.sections?.[idx] || tpl.title,
          citationIds: [1, Math.min(3, research.bibliography?.length || 1)],
        },
      ],
    };
  });

  const shortDisplay = titleSubject
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, "")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .join(" ");

  return {
    youtubeTitle: `The Untold Story of ${titleSubject}`,
    logline: research.summary?.slice(0, 220) || `A deep-dive verified documentary examining ${titleSubject}.`,
    accentColor,
    thumbnail: {
      displayWord: shortDisplay || "UNTOLD",
      topicLabel: `${titleSubject} // CASE FILE`.slice(0, 34),
      documentaryTitle: `The Untold Story of ${titleSubject}`.slice(0, 62),
      plaqueTitle: titleSubject.slice(0, 24),
      plaqueSub: research.bioFacts?.born || research.bioFacts?.founded || "FULL STORY",
      mood: thumbMood,
      portraitPrompt: `Semi-realistic GTA / SunnyV2 painted cartoon illustration portrait of ${titleSubject}, expressive detailed likeness, dramatic overhead rim lighting, stylized digital painting, clean neutral studio backdrop, sharp focus`,
      scenePrompt: `Moody atmospheric cinematic ${thumbMood.replace(/-/g, " ")} documentary backdrop matching ${titleSubject}, dramatic volumetric overhead lighting, dark edge vignette, no text`,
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

    const systemPrompt = `You are an elite Netflix / SunnyV2 / Vox documentary director and investigative researcher.
Write a captivating, factual, zero-fluff YouTube documentary blueprint.
STRICT RULES:
1. Rely ONLY on verified facts in the supplied research dossier + reputable common knowledge confirmed in the dossier. Never invent fake quotes, fake numbers, or fake social media handles.
2. Storytelling MUST hook first-time viewers in the first 15 seconds with tension, curiosity, and vivid pacing — never dry Wikipedia reading.
3. Vary beat layouts across: "cinematic-video", "paper-dossier", "social-spotlight", "timeline-arc", "stat-impact", "music-moment" (use "music-moment" on signature musical hits if the subject is a musician).
4. Create ${chapterCount} chapters (~${totalTargetWords} total spoken words across all narration beats, capped for a <= ${durationMinutes}-minute runtime).
5. Return STRICT JSON ONLY (no markdown fences).`;

    const userPrompt = `TOPIC: ${topic}
CANONICAL TITLE: ${research.canonicalTitle} (${research.subjectType})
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
THUMBNAIL MOOD: ${thumbMood}
TARGET RUNTIME: ${durationMinutes} minutes (${chapterCount} chapters, ~${secsPerChapter}s per chapter)
${customNotes ? `CREATOR DIRECTION NOTES: ${customNotes}` : ""}

Return JSON with this exact schema:
{
  "youtubeTitle": "Compelling 45-70 char documentary title (NO #shorts)",
  "logline": "2-sentence gripping description",
  "accentColor": "#EF4444",
  "thumbnail": {
    "displayWord": "1-2 UPPERCASE WORDS max 12 chars rendered huge behind subject head",
    "plaqueTitle": "Short crisp name or 2-3 word label on placard",
    "plaqueSub": "Year span or case tag (e.g. 2012 - 2026)",
    "portraitPrompt": "Detailed GTA / SunnyV2 semi-realistic painted cartoon illustration portrait prompt of subject",
    "scenePrompt": "Moody painted cinematic environment prompt matching story & ${thumbMood}, NO text"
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
          "layout": "cinematic-video",
          "narration": "Engaging spoken narration paragraph (35-65 words)...",
          "visualQuery": "specific YouTube/archive video search query for real footage",
          "visualPrompt": "clean editorial visual description",
          "onScreenTitle": "Short 2-5 word lower third title",
          "statValue": "optional big stat like 94M or 2021",
          "statLabel": "optional label for stat",
          "socialPlatform": "optional x|instagram|youtube|tiktok|website matching verifiedSocials",
          "socialHandle": "optional handle from verifiedSocials only",
          "citationIds": [1, 2]
        }
      ]
    }
  ]
}`;

    const llmRes = await generateDocBlueprintWithFreeLlm(systemPrompt, userPrompt);
    const blueprint =
      llmRes?.data || buildFallbackBlueprint(research, { durationMinutes, tone, thumbMood });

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
          "cinematic-video",
          "paper-dossier",
          "dossier-split",
          "social-spotlight",
          "timeline-arc",
          "stat-impact",
          "music-moment",
        ].includes(b.layout)
          ? b.layout === "dossier-split"
            ? "paper-dossier"
            : b.layout
          : "cinematic-video",
        narration: String(b.narration || "").trim(),
        visualQuery: String(b.visualQuery || `${research.canonicalTitle} ${ch.title}`).trim(),
        visualPrompt: String(b.visualPrompt || "").trim(),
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
      youtubeTitle: String(blueprint.youtubeTitle || `The Untold Story of ${research.canonicalTitle}`).slice(0, 100),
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
          blueprint.youtubeTitle || thumb.documentaryTitle || `The Untold Story of ${research.canonicalTitle}`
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
