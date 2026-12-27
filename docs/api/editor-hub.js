// Unified Backend Editor Hub API (Vercel Serverless Function)
// Connects QAB's matte Video Editor to the open web and $0 open-source editing engines:
//   - action: "search-web"  -> real photos (Bing/Wikimedia/Commons) + social/video clips (YouTube/TikTok/IG/X/Dailymotion/Pinterest)
//   - action: "import-url"  -> turns ANY https:// image, video, social link, or article into an editor asset & scene
//   - action: "auto-edit"   -> smart beat pacing, non-repeating motion FX/transitions, and parallel web B-roll matching
//   - action: "status"      -> returns integrated open-source stack status
import { jsonResponse, verifySessionRequest } from "./_session.js";
import { searchTopicVisualReferences } from "./_visual-search.js";
import { searchSocialFindings } from "./_social-researcher.js";
import { discoverWisdomVideos, inspectWisdomUrl } from "./_wisdom-scout.js";
import { splitScriptIntoChaptersAndBeats } from "./_script-planner.js";

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const OPEN_SOURCE_STACK = [
  { id: "remotion-4", name: "Remotion 4", role: "Deterministic 1080p React rendering", cost: "$0" },
  { id: "ffmpeg-silencedetect", name: "FFmpeg silencedetect", role: "auto-editor compatible dead-air trimming", cost: "$0" },
  { id: "pyscenedetect", name: "PySceneDetect / FFmpeg", role: "Shot-boundary & smart scene cut detection", cost: "$0" },
  { id: "faster-whisper", name: "Faster-Whisper / whisper.cpp", role: "Word-synced caption transcription", cost: "$0" },
  { id: "birefnet", name: "BiRefNet", role: "Subject cutout compositing", cost: "$0" },
  { id: "mediarecorder", name: "WebCodecs / MediaRecorder", role: "Local browser WebM preview export", cost: "$0" },
  { id: "cmx3600-edl", name: "CMX3600 EDL", role: "Interoperable timeline export (Resolve / Premiere)", cost: "$0" },
];

const LAYOUT_ROTATION = [
  "speaker-spotlight",
  "cinematic-video",
  "kinetic-statement",
  "quote-thread",
  "vintage-dossier",
];

const TRANSITION_ROTATION = [
  "whip-pan",
  "crash-zoom-burn",
  "rack-focus",
  "shutter-snap",
  "fade",
];

const ACCENT_BY_LAYOUT = {
  "speaker-spotlight": "#e3ec58",
  "number-impact": "#f05454",
  "contrast-shift": "#e3ec58",
  "step-loop": "#52c48c",
  "quote-thread": "#d4d0c8",
  "kinetic-statement": "#f05454",
  "vintage-dossier": "#d6a461",
  "cinematic-video": "#e3ec58",
};

function decodeHtml(str = "") {
  return String(str || "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .trim();
}

function classifyLayoutForBeat(text = "", idx = 0, prev = "") {
  const s = String(text || "");
  let pick = "";
  if (idx === 0) pick = "speaker-spotlight";
  else if (/[$€£]?\d[\d.,]*(?:\s*(?:%|percent|million|billion|years?|days?|hours?|x))?/i.test(s)) {
    pick = "number-impact";
  } else if (/\b(not\s+[^,.]+,?\s*(?:but|it'?s)|instead\s+of|vs\.?|versus|between\s+\w+\s+and)\b/i.test(s)) {
    pick = "contrast-shift";
  } else if (/\b(first|second|third|step\s+\d|every\s+day)\b/i.test(s)) {
    pick = "step-loop";
  } else if (/\b(19\d{2}|20[0-3]\d|history|archive|report|document)\b/i.test(s)) {
    pick = "vintage-dossier";
  } else if (/\?|\b(people ask|they say)\b/i.test(s)) {
    pick = "quote-thread";
  } else {
    pick = LAYOUT_ROTATION[idx % LAYOUT_ROTATION.length];
  }
  if (pick === prev) {
    pick = LAYOUT_ROTATION[(idx + 2) % LAYOUT_ROTATION.length];
  }
  return pick;
}

function pickHighlight(text = "") {
  const stop = new Set([
    "the", "and", "that", "this", "with", "from", "have", "your", "they", "them",
    "what", "when", "where", "which", "will", "would", "could", "should", "into",
    "about", "just", "like", "know", "make", "than", "then", "very", "really",
  ]);
  const words = String(text || "")
    .split(/\s+/)
    .map((w) => w.replace(/[^A-Za-z0-9%$'-]/g, ""))
    .filter((w) => w.length >= 4 && !stop.has(w.toLowerCase()));
  words.sort((a, b) => b.length - a.length);
  return (words[0] || "FOCUS").toUpperCase().slice(0, 16);
}

async function fetchPageMeta(rawUrl, timeoutMs = 7000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(rawUrl, {
      headers: {
        "User-Agent": UA,
        Accept: "text/html,application/xhtml+xml,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.9",
      },
      redirect: "follow",
      signal: ctrl.signal,
    });
    const ct = String(res.headers.get("content-type") || "");
    if (!res.ok || !ct.includes("html")) {
      return { url: res.url || rawUrl, contentType: ct, title: "", image: "", video: "", description: "" };
    }
    const html = (await res.text()).slice(0, 220_000);
    const meta = (prop) => {
      const m1 = html.match(new RegExp(`(?:property|name)=["']${prop}["'][^>]+content=["']([^"']+)["']`, "i"));
      if (m1) return decodeHtml(m1[1]);
      const m2 = html.match(new RegExp(`content=["']([^"']+)["'][^>]+(?:property|name)=["']${prop}["']`, "i"));
      return m2 ? decodeHtml(m2[1]) : "";
    };
    const titleTag = (html.match(/<title[^>]*>([^<]+)<\/title>/i) || [])[1] || "";
    return {
      url: res.url || rawUrl,
      contentType: ct,
      title: meta("og:title") || meta("twitter:title") || decodeHtml(titleTag),
      image: meta("og:image") || meta("twitter:image"),
      video: meta("og:video:secure_url") || meta("og:video"),
      description: meta("og:description") || meta("description"),
    };
  } catch {
    return { url: rawUrl, contentType: "", title: "", image: "", video: "", description: "" };
  } finally {
    clearTimeout(timer);
  }
}

async function handleSearchWeb({ query = "", kind = "all", limit = 10 }) {
  const cleanQ = String(query || "").trim().slice(0, 100);
  if (!cleanQ) {
    return { ok: false, error: "Enter a search term." };
  }
  const wantImages = kind !== "video";
  const wantVideos = kind !== "image";

  const [imgRes, socRes, wisRes] = await Promise.allSettled([
    wantImages ? searchTopicVisualReferences({ topic: cleanQ, limit: Math.min(8, limit) }) : Promise.resolve([]),
    wantVideos ? searchSocialFindings(cleanQ, { subjectName: cleanQ, maxPerPlatform: 3, timeoutMs: 4500 }) : Promise.resolve({ socialVideoUrls: [], socialPosts: [] }),
    wantVideos ? discoverWisdomVideos({ query: cleanQ, limit: 4 }) : Promise.resolve({ items: [] }),
  ]);

  const results = [];
  const seen = new Set();
  const push = (item) => {
    const key = String(item?.url || "").toLowerCase().trim();
    if (!key || seen.has(key)) return;
    seen.add(key);
    results.push(item);
  };

  if (imgRes.status === "fulfilled" && Array.isArray(imgRes.value)) {
    for (const r of imgRes.value) {
      if (!r?.url) continue;
      push({
        id: `img_${results.length + 1}`,
        kind: "image",
        title: String(r.title || cleanQ).slice(0, 80),
        url: r.url,
        thumbUrl: r.thumbUrl || r.url,
        source: String(r.source || "Web Image"),
        durationSec: 4,
      });
    }
  }

  if (wisRes.status === "fulfilled" && Array.isArray(wisRes.value?.items)) {
    for (const v of wisRes.value.items) {
      if (!v?.sourceUrl) continue;
      push({
        id: `vid_${results.length + 1}`,
        kind: "video",
        title: String(v.title || cleanQ).slice(0, 80),
        url: v.directVideoUrl || v.sourceUrl,
        thumbUrl: v.thumbnailUrl || "",
        source: String(v.platform || "Video").toUpperCase(),
        durationSec: Number(v.durationSec) || 0,
      });
    }
  }

  if (socRes.status === "fulfilled") {
    const posts = Array.isArray(socRes.value?.socialPosts) ? socRes.value.socialPosts : [];
    for (const p of posts) {
      if (!p?.url) continue;
      push({
        id: `soc_${results.length + 1}`,
        kind: p.isVideoCandidate ? "video" : "article",
        title: String(p.title || cleanQ).slice(0, 80),
        url: p.url,
        thumbUrl: p.thumbnailUrl || "",
        source: String(p.platform || "Social").toUpperCase(),
        durationSec: 0,
      });
    }
  }

  return {
    ok: true,
    query: cleanQ,
    count: results.slice(0, limit).length,
    results: results.slice(0, limit),
  };
}

async function handleImportUrl({ url = "" }) {
  const cleanUrl = String(url || "").trim();
  if (!/^https?:\/\//i.test(cleanUrl)) {
    return { ok: false, error: "Enter a valid https:// URL." };
  }

  if (/\.(jpg|jpeg|png|webp|gif)(\?|$)/i.test(cleanUrl)) {
    const name = decodeURIComponent(cleanUrl.split("/").pop()?.split("?")[0] || "Web Image").slice(0, 48);
    return {
      ok: true,
      asset: {
        kind: "image",
        title: name,
        url: cleanUrl,
        thumbUrl: cleanUrl,
        source: "Direct Image",
        summary: "",
        durationSec: 4,
      },
    };
  }

  if (/\.(mp4|webm|mov)(\?|$)/i.test(cleanUrl)) {
    const name = decodeURIComponent(cleanUrl.split("/").pop()?.split("?")[0] || "Web Video").slice(0, 48);
    return {
      ok: true,
      asset: {
        kind: "video",
        title: name,
        url: cleanUrl,
        thumbUrl: "",
        source: "Direct Video",
        summary: "",
        durationSec: 6,
      },
    };
  }

  if (/pin\.it|pinterest\.|dailymotion\.com|dai\.ly|youtube\.com|youtu\.be|instagram\.com|facebook\.com|fb\.watch|tiktok\.com/i.test(cleanUrl)) {
    try {
      const info = await inspectWisdomUrl(cleanUrl);
      return {
        ok: true,
        asset: {
          kind: "video",
          title: info.title || "Imported Video",
          url: info.directVideoUrl || info.sourceUrl || cleanUrl,
          sourceUrl: info.sourceUrl || cleanUrl,
          thumbUrl: info.thumbnailUrl || "",
          source: String(info.platform || "Social").toUpperCase(),
          summary: info.speaker && info.speaker !== "Speaker" ? `Speaker: ${info.speaker}` : "",
          durationSec: Math.max(4, Math.min(20, Number(info.durationSec) || 6)),
        },
      };
    } catch {}
  }

  const meta = await fetchPageMeta(cleanUrl);
  return {
    ok: true,
    asset: {
      kind: meta.video ? "video" : meta.image ? "image" : "article",
      title: String(meta.title || new URL(cleanUrl).hostname).slice(0, 80),
      url: meta.video || meta.image || meta.url || cleanUrl,
      sourceUrl: meta.url || cleanUrl,
      thumbUrl: meta.image || "",
      source: new URL(cleanUrl).hostname.replace(/^www\./, ""),
      summary: String(meta.description || "").slice(0, 220),
      durationSec: 5,
    },
  };
}

async function handleAutoEdit({ title = "Auto Edit", script = "", clips = [], autoAttachMedia = true }) {
  let working = Array.isArray(clips) ? clips.map((c) => ({ ...c })) : [];

  if (String(script || "").trim().length >= 30) {
    const plan = splitScriptIntoChaptersAndBeats(script, { maxBeatsPerChapter: 4 });
    const built = [];
    for (const ch of plan?.chapters || []) {
      for (const b of ch.beats || []) {
        built.push({
          id: b.id || `auto_${built.length + 1}`,
          chapterTitle: ch.title || "Scene",
          headline: String(b.onScreenTitle || b.narration || "").split(/\s+/).slice(0, 7).join(" "),
          narration: b.narration || "",
          mediaQuery: b.visualQuery || title,
          mediaUrl: "",
        });
      }
    }
    if (built.length > 0) working = built;
  } else {
    // Split overly long monologue beats (>32 words) into crisp pacing cuts
    const expanded = [];
    for (const c of working) {
      const words = String(c.narration || "").trim().split(/\s+/).filter(Boolean);
      if (words.length > 34) {
        const half = Math.ceil(words.length / 2);
        const p1 = words.slice(0, half).join(" ");
        const p2 = words.slice(half).join(" ");
        expanded.push({ ...c, narration: p1, durationSec: Math.max(3, Math.round((half / 2.6) * 2) / 2) });
        expanded.push({
          ...c,
          id: `${c.id || "c"}_p2`,
          headline: p2.split(/\s+/).slice(0, 6).join(" "),
          narration: p2,
          durationSec: Math.max(3, Math.round(((words.length - half) / 2.6) * 2) / 2),
        });
      } else {
        expanded.push(c);
      }
    }
    working = expanded;
  }

  let prevLayout = "";
  let prevTrans = "";
  const structured = working.slice(0, 18).map((c, idx) => {
    const text = `${c.headline || ""} ${c.narration || ""}`;
    const layout = classifyLayoutForBeat(text, idx, prevLayout);
    prevLayout = layout;
    let transitionIn = TRANSITION_ROTATION[idx % TRANSITION_ROTATION.length];
    if (transitionIn === prevTrans) transitionIn = TRANSITION_ROTATION[(idx + 1) % TRANSITION_ROTATION.length];
    prevTrans = transitionIn;
    const wc = String(c.narration || "").trim().split(/\s+/).filter(Boolean).length;
    const durationSec = Math.max(2.5, Math.min(12, Number(c.durationSec) || Math.round(Math.max(3.5, wc / 2.7) * 2) / 2));
    return {
      ...c,
      id: c.id || `auto_${idx + 1}`,
      layout,
      transitionIn,
      highlightWord: pickHighlight(text),
      accentColor: ACCENT_BY_LAYOUT[layout] || "#e3ec58",
      colorGrade: layout === "contrast-shift" ? "editorial-light" : layout === "vintage-dossier" ? "dossier" : "teal-amber",
      durationSec,
    };
  });

  const extraAssets = [];
  if (autoAttachMedia && structured.length > 0) {
    const targets = structured.filter((c) => !c.mediaUrl).slice(0, 4);
    const fetched = await Promise.allSettled(
      targets.map((c) =>
        searchTopicVisualReferences({
          topic: `${title} ${c.mediaQuery || c.headline || ""}`.trim(),
          limit: 2,
        })
      )
    );
    fetched.forEach((res, i) => {
      if (res.status === "fulfilled" && Array.isArray(res.value) && res.value[0]?.url) {
        targets[i].mediaUrl = res.value[0].url;
        extraAssets.push({
          url: res.value[0].url,
          thumbUrl: res.value[0].thumbUrl || res.value[0].url,
          label: targets[i].headline.slice(0, 20) || "B-Roll",
          kind: "image",
        });
      }
    });
  }

  return {
    ok: true,
    clips: structured,
    assets: extraAssets,
    enginesUsed: ["auto-editor-pacing", "visual-search", "cinema-transitions"],
  };
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return jsonResponse(res, 405, { ok: false, error: "Method not allowed" });
  }
  const session = await verifySessionRequest(req);
  if (!session) {
    return jsonResponse(res, 401, { ok: false, error: "Unauthorized" });
  }

  let body = req.body;
  if (typeof body === "string") {
    try {
      body = JSON.parse(body || "{}");
    } catch {
      body = {};
    }
  }
  const action = String(body?.action || "").trim().toLowerCase();

  try {
    if (action === "status") {
      return jsonResponse(res, 200, { ok: true, engines: OPEN_SOURCE_STACK });
    }
    if (action === "search-web") {
      const out = await handleSearchWeb(body);
      return jsonResponse(res, out.ok ? 200 : 400, out);
    }
    if (action === "import-url") {
      const out = await handleImportUrl(body);
      return jsonResponse(res, out.ok ? 200 : 400, out);
    }
    if (action === "auto-edit") {
      const out = await handleAutoEdit(body);
      return jsonResponse(res, 200, out);
    }
    return jsonResponse(res, 400, { ok: false, error: `Unknown editor-hub action: ${action}` });
  } catch (err) {
    return jsonResponse(res, 500, { ok: false, error: String(err?.message || err).slice(0, 220) });
  }
}
