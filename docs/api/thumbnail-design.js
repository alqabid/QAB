import { jsonResponse, verifySessionRequest } from "./_session.js";
import {
  fetchImageBufferSafe,
  searchTopicVisualReferences,
  stripWikiDisambiguation,
} from "./_visual-search.js";

const PLACEMENTS = ["bottom-left", "top-left", "center-bottom", "right-stack", "top-center"];
const TYPOGRAPHY = ["bold-condensed", "editorial-serif", "clean-geometric", "brutalist-impact"];
const SCRIM_BY_PLACEMENT = {
  "bottom-left": "bottom-fade",
  "top-left": "left-fade",
  "center-bottom": "bottom-fade",
  "right-stack": "right-fade",
  "top-center": "top-fade",
};
const PALETTES = [
  { primary: "#FFFFFF", highlight: "#FACC15", accent: "#F59E0B" },
  { primary: "#F8FAFC", highlight: "#38BDF8", accent: "#0EA5E9" },
  { primary: "#FFFFFF", highlight: "#EF4444", accent: "#DC2626" },
  { primary: "#FFFBEB", highlight: "#FB923C", accent: "#EA580C" },
  { primary: "#F8FAFC", highlight: "#34D399", accent: "#10B981" },
];

function fnvHash(str = "") {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function buildFallbackBrief({ topic = "", title = "", logline = "", subjectType = "topic", customDirection = "", seed = 0 }) {
  const cleanTitle = stripWikiDisambiguation(title || topic) || "Featured Video";
  const cleanTopic = stripWikiDisambiguation(topic || cleanTitle) || cleanTitle;
  const hashVal = fnvHash(`${cleanTitle}|${cleanTopic}|${seed}`);
  const placement = PLACEMENTS[hashVal % PLACEMENTS.length];
  const typography = TYPOGRAPHY[(hashVal >>> 3) % TYPOGRAPHY.length];
  const scrimStyle = SCRIM_BY_PLACEMENT[placement] || "bottom-fade";

  const hay = `${cleanTitle} ${cleanTopic} ${logline}`.toLowerCase();
  const palette = /\b(ai|tech|chip|nvidia|apple|space|nasa|spacex|future)\b/.test(hay)
    ? PALETTES[1]
    : /\b(crash|collapse|fraud|war|crime|death|tragedy|scandal|what happened)\b/.test(hay)
      ? PALETTES[2]
      : /\b(money|billion|trillion|market|bank|bitcoin|crypto|empire|gold)\b/.test(hay)
        ? PALETTES[0]
        : PALETTES[hashVal % PALETTES.length];

  const words = cleanTitle.split(/\s+/).filter(Boolean).slice(0, 6);
  const mid = Math.max(1, Math.ceil(words.length / 2));
  const headlineLines =
    words.length <= 2
      ? [{ text: words.join(" ").toUpperCase(), highlight: true }]
      : [
          { text: words.slice(0, mid).join(" ").toUpperCase(), highlight: false },
          { text: words.slice(mid).join(" ").toUpperCase(), highlight: true },
        ];

  const conceptSummary = `Real searched ${subjectType === "person" ? "portrait" : "topic visual"} paired with ${typography.replace(/-/g, " ")} typography highlighting "${cleanTopic}".`;
  const directDesignPrompt = [
    `Design a professional, viral 16:9 YouTube thumbnail (1280x720) for the video titled "${cleanTitle}".`,
    `Subject: ${cleanTopic}. ${logline ? String(logline).slice(0, 150) : ""}`,
    customDirection ? `Creator direction: ${customDirection}.` : "",
    `Integrate bold, razor-sharp headline text reading: ${headlineLines.map((l) => l.text).join(" / ")}.`,
    `If a reference photo is attached, use the REAL person/poster/subject faithfully with cohesive cinematic color grading and dramatic rim lighting.`,
    `Zero generic templates, zero corner badges, zero plaques, zero cheesy red arrows, zero watermarks.`,
  ]
    .filter(Boolean)
    .join(" ");

  const artworkPrompt = [
    `Cinematic 16:9 editorial artwork illustrating "${cleanTitle}" (${cleanTopic}).`,
    customDirection || logline || "High-contrast dramatic lighting and clear visual storytelling metaphor.",
    `Leave clean negative space at ${placement.replace(/-/g, " ")} for headline typography. NO text, NO letters, NO words, NO watermarks.`,
  ].join(" ");

  return {
    conceptSummary,
    headlineLines,
    directDesignPrompt,
    artworkPrompt,
    designSpec: {
      placement,
      typography,
      headlineLines,
      primaryTextColor: palette.primary,
      highlightTextColor: palette.highlight,
      accentColor: palette.accent,
      scrimStyle,
      conceptSummary,
    },
  };
}

function parseJsonSafe(raw = "") {
  const s = String(raw || "").trim();
  const fenced = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : s;
  try {
    return JSON.parse(candidate);
  } catch {
    const start = candidate.indexOf("{");
    const end = candidate.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(candidate.slice(start, end + 1));
      } catch {}
    }
    return null;
  }
}

async function callFastArtDirector({ topic, title, logline, subjectType, customDirection, seed }) {
  const fallback = buildFallbackBrief({ topic, title, logline, subjectType, customDirection, seed });
  const sys = `You are a viral YouTube Thumbnail Art Director.
Return STRICT JSON ONLY inventing a unique non-template thumbnail concept that immediately communicates this video's exact topic (never use words like "STORY" or "UNTOLD", never keep Wikipedia "(2026 film)" suffixes).
Schema:
{
  "conceptSummary": "1 crisp sentence describing the unique visual idea",
  "headlineLines": [{"text":"2-3 WORDS","highlight":false},{"text":"2-3 WORDS","highlight":true}],
  "placement": "bottom-left"|"top-left"|"center-bottom"|"right-stack"|"top-center",
  "typography": "bold-condensed"|"editorial-serif"|"clean-geometric"|"brutalist-impact",
  "highlightTextColor": "#FACC15",
  "accentColor": "#38BDF8",
  "directDesignPrompt": "Full 1280x720 YouTube thumbnail design prompt including the exact headline text, faithfully integrating attached real subject/poster reference photo, dramatic cinema lighting, zero templates/badges",
  "artworkPrompt": "16:9 artwork-only prompt with same visual metaphor, clean negative space, NO text/letters"
}`;
  const usr = `TITLE: ${stripWikiDisambiguation(title || topic)}
TOPIC: ${stripWikiDisambiguation(topic || title)}
TYPE: ${subjectType}
SUMMARY: ${String(logline || "").slice(0, 260)}
${customDirection ? `USER NOTE: ${customDirection}` : ""}`;

  const tryOpenAi = async (url, key, model) => {
    if (!key) return null;
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 7500);
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          model,
          temperature: 0.65,
          max_tokens: 550,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: sys },
            { role: "user", content: usr },
          ],
        }),
        signal: ctrl.signal,
      });
      if (!res.ok) return null;
      const data = await res.json();
      return parseJsonSafe(data?.choices?.[0]?.message?.content || "");
    } catch {
      return null;
    } finally {
      clearTimeout(t);
    }
  };

  let parsed = await tryOpenAi("https://api.groq.com/openai/v1/chat/completions", process.env.GROQ_API_KEY?.trim(), "llama-3.3-70b-versatile");
  if (!parsed && process.env.GEMINI_API_KEY?.trim()) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 7500);
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(process.env.GEMINI_API_KEY.trim())}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ parts: [{ text: `${sys}\n\n${usr}` }] }],
            generationConfig: { temperature: 0.65, responseMimeType: "application/json" },
          }),
          signal: ctrl.signal,
        }
      );
      if (res.ok) {
        const data = await res.json();
        parsed = parseJsonSafe(data?.candidates?.[0]?.content?.parts?.[0]?.text || "");
      }
    } catch {} finally {
      clearTimeout(t);
    }
  }
  if (!parsed) {
    parsed = await tryOpenAi("https://openrouter.ai/api/v1/chat/completions", process.env.OPENROUTER_API_KEY?.trim(), "google/gemma-4-31b-it:free");
  }
  if (!parsed || typeof parsed !== "object") return fallback;

  const placement = PLACEMENTS.includes(parsed.placement) ? parsed.placement : fallback.designSpec.placement;
  const typography = TYPOGRAPHY.includes(parsed.typography) ? parsed.typography : fallback.designSpec.typography;
  const hexOr = (v, fb) => (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v.trim()) ? v.trim() : fb);
  const rawLines = Array.isArray(parsed.headlineLines)
    ? parsed.headlineLines
        .slice(0, 3)
        .map((l) => ({
          text: String(typeof l === "string" ? l : l?.text || "").trim().toUpperCase().slice(0, 28),
          highlight: Boolean(l?.highlight),
        }))
        .filter((l) => l.text && !/^(STORY|UNTOLD|DOCUMENTARY)$/i.test(l.text))
    : [];
  const headlineLines = rawLines.length ? rawLines : fallback.headlineLines;
  if (!headlineLines.some((l) => l.highlight)) headlineLines[headlineLines.length - 1].highlight = true;

  return {
    conceptSummary: String(parsed.conceptSummary || fallback.conceptSummary).slice(0, 220),
    headlineLines,
    directDesignPrompt:
      typeof parsed.directDesignPrompt === "string" && parsed.directDesignPrompt.length > 40
        ? parsed.directDesignPrompt.slice(0, 1200)
        : fallback.directDesignPrompt,
    artworkPrompt:
      typeof parsed.artworkPrompt === "string" && parsed.artworkPrompt.length > 35
        ? parsed.artworkPrompt.slice(0, 1000)
        : fallback.artworkPrompt,
    designSpec: {
      placement,
      typography,
      headlineLines,
      primaryTextColor: "#FFFFFF",
      highlightTextColor: hexOr(parsed.highlightTextColor, fallback.designSpec.highlightTextColor),
      accentColor: hexOr(parsed.accentColor, fallback.designSpec.accentColor),
      scrimStyle: SCRIM_BY_PLACEMENT[placement] || "bottom-fade",
      conceptSummary: String(parsed.conceptSummary || fallback.conceptSummary).slice(0, 220),
    },
  };
}

async function tryGeminiImageRest({ directDesignPrompt, refImage }) {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  const parts = [];
  if (refImage?.buffer && refImage?.mimeType) {
    parts.push({
      inlineData: {
        mimeType: refImage.mimeType,
        data: refImage.buffer.toString("base64"),
      },
    });
  }
  parts.push({ text: directDesignPrompt });

  for (const model of ["gemini-2.5-flash-image", "gemini-2.0-flash-exp-image-generation"]) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 16_000);
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ parts }],
            generationConfig: { responseModalities: ["IMAGE"] },
          }),
          signal: ctrl.signal,
        }
      );
      if (res.ok) {
        const data = await res.json();
        const inline = data?.candidates?.[0]?.content?.parts?.find((p) => p?.inlineData?.data);
        if (inline?.inlineData?.data) {
          const mime = inline.inlineData.mimeType || "image/png";
          return { dataUrl: `data:${mime};base64,${inline.inlineData.data}`, provider: `gemini:${model}` };
        }
      } else if (res.status === 429) {
        break;
      }
    } catch {} finally {
      clearTimeout(t);
    }
  }
  return null;
}

async function tryHfRouterImage({ modelId, prompt, width = 1280, height = 720, seed = 42, provider }) {
  const hfToken = process.env.HF_TOKEN?.trim();
  if (!hfToken) return null;
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 16_000);
  try {
    const res = await fetch(`https://router.huggingface.co/hf-inference/models/${modelId}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${hfToken}`,
        "Content-Type": "application/json",
        Accept: "image/png",
      },
      body: JSON.stringify({ inputs: prompt.slice(0, 1200), parameters: { width, height, seed } }),
      signal: ctrl.signal,
    });
    const ctype = String(res.headers.get("content-type") || "").toLowerCase();
    if (res.ok && ctype.includes("image")) {
      const arr = await res.arrayBuffer();
      if (arr.byteLength >= 6000) {
        return { dataUrl: `data:${ctype.split(";")[0]};base64,${Buffer.from(arr).toString("base64")}`, provider };
      }
    }
  } catch {} finally {
    clearTimeout(t);
  }
  return null;
}

async function tryCloudflareFlux(prompt) {
  const acct = process.env.CF_ACCOUNT_ID?.trim();
  const token = process.env.CF_API_TOKEN?.trim();
  if (!acct || !token) return null;
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 14_000);
  try {
    const res = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(acct)}/ai/run/@cf/black-forest-labs/flux-1-schnell`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: prompt.slice(0, 1000), steps: 4 }),
        signal: ctrl.signal,
      }
    );
    if (res.ok) {
      const data = await res.json();
      const b64 = data?.result?.image;
      if (b64 && b64.length > 4000) {
        return { dataUrl: `data:image/jpeg;base64,${b64}`, provider: "cloudflare:flux-1-schnell" };
      }
    }
  } catch {} finally {
    clearTimeout(t);
  }
  return null;
}

export async function POST(request) {
  try {
    if (!verifySessionRequest(request)) {
      return jsonResponse({ error: "Session locked. Unlock with your access key." }, 401);
    }
    const body = await request.json().catch(() => ({}));
    const topic = String(body?.topic || "").trim();
    const title = String(body?.title || topic).trim();
    if (!topic && !title) {
      return jsonResponse({ ok: false, error: "Provide a topic or video title first." }, 400);
    }
    const logline = String(body?.logline || "").trim();
    const subjectType = String(body?.subjectType || "topic").trim();
    const customDirection = String(body?.customDirection || "").trim();
    const preferredImageUrl = String(body?.preferredImageUrl || "").trim();
    const headlineOverride = String(body?.headlineOverride || "").trim();
    const seed = Number(body?.seed) || Math.floor(Math.random() * 99999);

    // 1. Search REAL high-res photos & posters of the actual person/movie/topic (zero cost, zero keys)
    const [searchedRefs, brief] = await Promise.all([
      searchTopicVisualReferences({ topic, title, subjectType, limit: 6 }),
      callFastArtDirector({ topic, title, logline, subjectType, customDirection, seed }),
    ]);

    if (headlineOverride && headlineOverride.split(/\s+/).length >= 1) {
      const ow = headlineOverride.toUpperCase().split(/\s+/).slice(0, 7);
      const mid = Math.ceil(ow.length / 2);
      brief.headlineLines =
        ow.length > 2
          ? [
              { text: ow.slice(0, mid).join(" "), highlight: false },
              { text: ow.slice(mid).join(" "), highlight: true },
            ]
          : [{ text: ow.join(" "), highlight: true }];
      brief.designSpec.headlineLines = brief.headlineLines;
    }

    // 2. Fetch primary real reference photo safely into memory for AI conditioning & zero-key fallback
    const candidates = preferredImageUrl
      ? [{ url: preferredImageUrl, source: "selected", title: "" }, ...searchedRefs.filter((r) => r.url !== preferredImageUrl)]
      : searchedRefs;
    let selectedRef = null;
    let selectedRefUrl = "";
    for (const c of candidates.slice(0, 4)) {
      const got = await fetchImageBufferSafe(c.url, { timeoutMs: 6500 });
      if (got) {
        selectedRef = got;
        selectedRefUrl = c.url;
        break;
      }
    }

    // 3. Tier 1: Gemini Image designing COMPLETE thumbnail with REAL searched photo attached
    const geminiHit = await tryGeminiImageRest({ directDesignPrompt: brief.directDesignPrompt, refImage: selectedRef });
    if (geminiHit?.dataUrl) {
      return jsonResponse({
        ok: true,
        imageDataUrl: geminiHit.dataUrl,
        artworkDataUrl: "",
        referenceDataUrl: selectedRef?.dataUrl || "",
        isFullAiDesign: true,
        provider: geminiHit.provider,
        conceptSummary: brief.conceptSummary,
        headlineLines: brief.headlineLines,
        designSpec: brief.designSpec,
        referenceImages: searchedRefs,
        selectedReferenceUrl: selectedRefUrl,
      });
    }

    // 4. Tier 2: Open-source Qwen/Qwen-Image (Apache 2.0 native typography & poster design)
    if (!preferredImageUrl) {
      const qwenHit = await tryHfRouterImage({
        modelId: "Qwen/Qwen-Image",
        prompt: brief.directDesignPrompt,
        seed,
        provider: "qwen-image",
      });
      if (qwenHit?.dataUrl) {
        return jsonResponse({
          ok: true,
          imageDataUrl: qwenHit.dataUrl,
          artworkDataUrl: "",
          referenceDataUrl: selectedRef?.dataUrl || "",
          isFullAiDesign: true,
          provider: qwenHit.provider,
          conceptSummary: brief.conceptSummary,
          headlineLines: brief.headlineLines,
          designSpec: brief.designSpec,
          referenceImages: searchedRefs,
          selectedReferenceUrl: selectedRefUrl,
        });
      }
    }

    // 5. Tier 3: FLUX.1-schnell artwork (when user didn't pick a specific real photo)
    let artworkDataUrl = "";
    let provider = selectedRef ? "real-photo-search" : "canvas-art";
    if (!preferredImageUrl) {
      const fluxHit =
        (await tryCloudflareFlux(brief.artworkPrompt)) ||
        (await tryHfRouterImage({
          modelId: "black-forest-labs/FLUX.1-schnell",
          prompt: brief.artworkPrompt,
          seed,
          provider: "flux-1-schnell",
        }));
      if (fluxHit?.dataUrl) {
        artworkDataUrl = fluxHit.dataUrl;
        provider = fluxHit.provider;
      }
    }

    // 6. Tier 4 (always works, zero keys): return REAL searched photo + AI designSpec for crisp 1280x720 Canvas design
    return jsonResponse({
      ok: true,
      imageDataUrl: "",
      artworkDataUrl,
      referenceDataUrl: selectedRef?.dataUrl || "",
      isFullAiDesign: false,
      provider,
      conceptSummary: brief.conceptSummary,
      headlineLines: brief.headlineLines,
      designSpec: brief.designSpec,
      referenceImages: searchedRefs,
      selectedReferenceUrl: selectedRefUrl,
    });
  } catch (err) {
    return jsonResponse({ ok: false, error: err?.message || "Thumbnail design failed." }, 500);
  }
}
