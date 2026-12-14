import fs from "node:fs";
import path from "node:path";
import { ffmpegPath, probeMedia, runCommand } from "./env.mjs";

const UA = "QABDocumentaryEngine/1.0 (https://qab-studio-sage.vercel.app)";

const MUSICIAN_RE =
  /\b(singer|rapper|musician|songwriter|record producer|music producer|disc jockey|dj|vocalist|composer|recording artist|afrobeats artist|pop star|hip hop artist)\b/i;

const LEADING_PREFIX_RE =
  /^(?:the\s+)?(?:complete\s+|full\s+|secret\s+|true\s+|untold\s+)?(?:history|story|tale|biography|chronicle|rise|fall|rise\s+and\s+fall|evolution|origins|truth)\s+(?:of|about|behind)\s+/i;

const GENERIC_CLICHE_RE =
  /^(?:the\s+)?(?:untold\s+story|story)\s+of\b/i;

const QUERY_STOPWORDS = new Set([
  "The",
  "This",
  "That",
  "These",
  "Those",
  "When",
  "Where",
  "While",
  "After",
  "Before",
  "During",
  "Since",
  "Until",
  "However",
  "Although",
  "Because",
  "Through",
  "Inside",
  "Beyond",
  "Against",
  "Between",
  "Another",
  "Chapter",
  "Origins",
  "Early",
  "Full",
  "Story",
  "History",
  "Rise",
  "Fall",
  "Born",
  "Later",
  "First",
  "Second",
  "Third",
  "Many",
  "Most",
  "Some",
  "With",
  "From",
  "Into",
  "Over",
  "Under",
  "Their",
  "About",
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
]);

/**
 * Strips redundant framing prefixes like "History of" cleanly to uncover the real subject.
 */
export function extractCoreSubject(rawInput = "") {
  let clean = String(rawInput || "").replace(/\s+/g, " ").trim();
  for (let i = 0; i < 3; i++) {
    const stripped = clean.replace(LEADING_PREFIX_RE, "").trim();
    if (!stripped || stripped === clean) break;
    clean = stripped;
  }
  return clean.replace(/^the\s+(?=[A-Z0-9])/i, (m) => (clean.split(/\s+/).length >= 3 ? "" : m)).trim() || String(rawInput || "").trim();
}

/**
 * Generates sharp, natural editorial YouTube titles & clean hook words tailored to user intent
 * (never outputting "Untold Story of History of ...").
 */
export function craftSmartDocumentaryPackaging({
  topic = "",
  canonicalTitle = "",
  subjectType = "topic",
  research = {},
  tone = "investigative",
} = {}) {
  const rawTopic = String(topic || "").trim();
  const rawCanonical = String(canonicalTitle || "").trim();
  const baseSubject = extractCoreSubject(rawCanonical || rawTopic) || extractCoreSubject(rawTopic) || "This Subject";
  const isMusician = detectMusicianSubject(research, `${rawTopic} ${baseSubject}`);

  let intent = "general";
  if (/\bhistory\b|\bevolution\b|\borigin/i.test(rawTopic)) intent = "history";
  else if (/\brise\b|\bfall\b/i.test(rawTopic)) intent = "chronicle";
  else if (isMusician) intent = "musician";
  else if (subjectType === "person") intent = "person";
  else if (tone === "tech-empire") intent = "tech";

  const hashSeed = `${rawTopic}:${baseSubject}`;
  let h = 0;
  for (let i = 0; i < hashSeed.length; i++) h = (h * 31 + hashSeed.charCodeAt(i)) >>> 0;

  const templates = {
    history: [
      `How ${baseSubject} Changed Everything`,
      `${baseSubject}: How It Actually Started`,
      `Why ${baseSubject} Was Never Supposed to Work`,
      `Inside the Creation of ${baseSubject}`,
    ],
    chronicle: [
      `How ${baseSubject} Took Over — And What Happened Next`,
      `${baseSubject}: The Turning Points Nobody Expected`,
      `Inside the Era That Defined ${baseSubject}`,
    ],
    musician: [
      `How ${baseSubject} Changed the Sound Forever`,
      `${baseSubject}: From Zero to Sold-Out Stadiums`,
      `Inside ${baseSubject}'s Global Takeover`,
    ],
    person: [
      `How ${baseSubject} Built an Empire Nobody Believed In`,
      `${baseSubject}: The Decisions That Changed Everything`,
      `Inside the Mind of ${baseSubject}`,
    ],
    tech: [
      `How ${baseSubject} Disrupted an Entire Industry`,
      `${baseSubject}: Code, Ambition & Global Scale`,
      `Why ${baseSubject} Beat Every Competitor`,
    ],
    general: [
      `How ${baseSubject} Reshaped the Modern World`,
      `Why ${baseSubject} Still Matters More Than Ever`,
      `${baseSubject}: What Actually Happened`,
    ],
  };

  const choices = templates[intent] || templates.general;
  const youtubeTitle = choices[h % choices.length];

  const subjectTokens = baseSubject
    .replace(/[^A-Za-z0-9\s-]/g, " ")
    .trim()
    .split(/\s+/)
    .filter((w) => w.length >= 2);
  const displayWord =
    subjectTokens.length >= 2 && (subjectTokens[0].length + subjectTokens[1].length) <= 13
      ? `${subjectTokens[0]} ${subjectTokens[1]}`.toLowerCase()
      : (subjectTokens[0] || "story").toLowerCase();

  return {
    coreSubject: baseSubject,
    youtubeTitle,
    displayWord,
    thumbHeadline: baseSubject.slice(0, 32),
  };
}

/**
 * Ensures any LLM-supplied documentary title avoids repetitive clichés or duplicated "History of" phrasing.
 */
export function sanitizeDocumentaryTitle(rawTitle = "", opts = {}) {
  const clean = String(rawTitle || "").replace(/#shorts/gi, "").replace(/\s+/g, " ").trim();
  const crafted = craftSmartDocumentaryPackaging(opts);
  if (!clean || clean.length < 10) return crafted.youtubeTitle;
  if (GENERIC_CLICHE_RE.test(clean) || /\bhistory of\s+(?:the\s+)?history of\b/i.test(clean) || /untold story of.*history of/i.test(clean)) {
    return crafted.youtubeTitle;
  }
  return clean.slice(0, 72);
}

const SMALL_TITLE_WORDS = new Set([
  "a", "an", "and", "as", "at", "but", "by", "for", "from", "in", "into",
  "nor", "of", "on", "or", "over", "per", "the", "to", "via", "vs", "with",
]);

/**
 * Returns true when the user typed a descriptive multi-word documentary title (>= 3 words)
 * or contains title punctuation (colon, question mark, year/number context) rather than just a bare name.
 */
export function isExplicitDocumentaryTitle(raw = "") {
  const clean = String(raw || "").replace(/\s+/g, " ").trim();
  if (!clean) return false;
  const words = clean.split(/\s+/).filter(Boolean);
  if (words.length >= 3) return true;
  if (/[:?!]/.test(clean) && words.length >= 2) return true;
  return false;
}

/**
 * Lightly formats a user-typed title: preserves explicit casing if mixed-case,
 * or converts all-lowercase inputs into clean Title Case without rewriting words.
 */
export function formatUserDocumentaryTitle(raw = "") {
  const clean = String(raw || "").replace(/#shorts/gi, "").replace(/\s+/g, " ").trim();
  if (!clean) return "";
  const hasUpper = /[A-Z]/.test(clean);
  if (hasUpper) return clean.slice(0, 100);
  const words = clean.split(/\s+/);
  const titled = words.map((word, idx) => {
    const lower = word.toLowerCase();
    if (idx > 0 && idx < words.length - 1 && SMALL_TITLE_WORDS.has(lower)) {
      return lower;
    }
    return lower.replace(/^[a-z]/, (c) => c.toUpperCase());
  });
  return titled.join(" ").slice(0, 100);
}

/**
 * Resolves the final documentary title:
 * - If the user typed an explicit multi-word title, keep it locked verbatim (with optional Title Case if all lowercase).
 * - Otherwise preserve valid non-cliché LLM titles or fall back to smart packaging.
 */
export function resolveDocumentaryTitle({
  topic = "",
  llmTitle = "",
  canonicalTitle = "",
  subjectType = "topic",
  research = null,
  tone = "investigative",
} = {}) {
  const cleanTopic = String(topic || "").replace(/\s+/g, " ").trim();
  if (isExplicitDocumentaryTitle(cleanTopic)) {
    return formatUserDocumentaryTitle(cleanTopic);
  }
  return sanitizeDocumentaryTitle(llmTitle, {
    topic: cleanTopic,
    canonicalTitle,
    subjectType,
    research,
    tone,
  });
}

/**
 * Returns true if the documentary subject is primarily a musician, singer, rapper, or producer.
 */
export function detectMusicianSubject(research = {}, topic = "") {
  const occs = Array.isArray(research?.bioFacts?.occupations) ? research.bioFacts.occupations.join(" ") : "";
  const desc = String(research?.description || "");
  const extract = String(research?.extract || "").slice(0, 1200);
  const combined = `${topic} ${desc} ${occs} ${extract}`;
  if (MUSICIAN_RE.test(`${topic} ${desc} ${occs}`)) return true;
  if (Array.isArray(research?.verifiedSocials) && research.verifiedSocials.some((s) => s?.platform === "spotify")) {
    return /\b(album|song|singles|discography|tour|record|grammy|billboard|music)\b/i.test(combined);
  }
  return false;
}

/**
 * Reads image pixel dimensions natively from PNG, JPEG, or WebP headers without spawning external tools.
 */
export function readImageDimensions(filePath) {
  try {
    if (!filePath || !fs.existsSync(filePath)) return null;
    const buf = fs.readFileSync(filePath);
    if (buf.length < 24) return null;

    // PNG signature + IHDR chunk
    if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
      const width = buf.readUInt32BE(16);
      const height = buf.readUInt32BE(20);
      if (width > 0 && height > 0) return { width, height, aspectRatio: Number((width / height).toFixed(3)) };
    }

    // JPEG SOF0..SOF3 scan
    if (buf[0] === 0xff && buf[1] === 0xd8) {
      let i = 2;
      while (i + 9 < buf.length) {
        if (buf[i] !== 0xff) {
          i++;
          continue;
        }
        const marker = buf[i + 1];
        if (marker === 0xd8 || marker === 0xd9 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
          i += 2;
          continue;
        }
        const segLen = buf.readUInt16BE(i + 2);
        if ((marker >= 0xc0 && marker <= 0xc3) || (marker >= 0xc5 && marker <= 0xc7)) {
          const height = buf.readUInt16BE(i + 5);
          const width = buf.readUInt16BE(i + 7);
          if (width > 0 && height > 0) return { width, height, aspectRatio: Number((width / height).toFixed(3)) };
        }
        if (segLen < 2) break;
        i += 2 + segLen;
      }
    }

    // WebP RIFF container
    if (buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP" && buf.length >= 30) {
      const chunk = buf.toString("ascii", 12, 16);
      if (chunk === "VP8 " && buf.length >= 30) {
        const width = buf.readUInt16LE(26) & 0x3fff;
        const height = buf.readUInt16LE(28) & 0x3fff;
        if (width > 0 && height > 0) return { width, height, aspectRatio: Number((width / height).toFixed(3)) };
      } else if (chunk === "VP8L" && buf.length >= 25) {
        const b = buf.readUInt32LE(21);
        const width = (b & 0x3fff) + 1;
        const height = ((b >> 14) & 0x3fff) + 1;
        if (width > 0 && height > 0) return { width, height, aspectRatio: Number((width / height).toFixed(3)) };
      } else if (chunk === "VP8X" && buf.length >= 30) {
        const width = 1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16));
        const height = 1 + (buf[27] | (buf[28] << 8) | (buf[29] << 16));
        if (width > 0 && height > 0) return { width, height, aspectRatio: Number((width / height).toFixed(3)) };
      }
    }
  } catch {}
  return null;
}

/**
 * Extracts entity/location/event-specific visual search queries from a beat's spoken narration
 * so visuals match what is actually mentioned in that beat.
 */
export function extractBeatVisualQueries(beat = {}, canonicalTitle = "", research = {}) {
  const narration = String(beat?.narration || "").trim();
  const title = String(beat?.onScreenTitle || "").trim();
  const subject = extractCoreSubject(canonicalTitle || research?.canonicalTitle || "");
  const subjectWords = new Set(subject.toLowerCase().split(/\s+/).filter(Boolean));

  const entities = [];
  const seen = new Set();

  const capRe = /\b([A-Z][A-Za-z0-9'’.-]+(?:\s+(?:of|the|for|and|in|at|de|la)?\s*[A-Z][A-Za-z0-9'’.-]+){0,3})\b/g;
  const textPool = `${title}. ${narration}`;
  for (const m of textPool.matchAll(capRe)) {
    const raw = m[1].trim().replace(/[.,;:!?]+$/, "");
    if (!raw || raw.length < 3) continue;
    const firstWord = raw.split(/\s+/)[0];
    if (QUERY_STOPWORDS.has(raw) || (raw.split(/\s+/).length === 1 && QUERY_STOPWORDS.has(firstWord))) {
      continue;
    }
    const lower = raw.toLowerCase();
    if (subject && subject.toLowerCase().includes(lower) && raw.split(/\s+/).length === 1) continue;
    if (raw.split(/\s+/).every((w) => subjectWords.has(w.toLowerCase()))) continue;
    if (seen.has(lower)) continue;
    seen.add(lower);
    entities.push(raw);
  }

  const queries = [];
  const explicit = String(beat?.visualQuery || "").trim();
  for (const ent of entities.slice(0, 2)) {
    queries.push(subject ? `${ent} ${subject}` : ent);
  }
  if (explicit && !queries.some((q) => q.toLowerCase() === explicit.toLowerCase())) {
    queries.push(explicit);
  }
  if (queries.length === 0 && (title || subject)) {
    queries.push(`${subject} ${title}`.trim());
  }
  return queries.slice(0, 3);
}

/**
 * Queries Wikimedia Commons API for real CC/Public-Domain archival videos (.webm / .mp4)
 * as a zero-key, bot-wall-free video source alongside YouTube and Dailymotion.
 */
export async function searchWikimediaVideos(query, limit = 4) {
  const cleanQ = String(query || "").trim();
  if (!cleanQ) return [];
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const url =
      `https://commons.wikimedia.org/w/api.php?action=query&generator=search` +
      `&gsrnamespace=6&gsrsearch=${encodeURIComponent(`${cleanQ} filetype:video`)}` +
      `&gsrlimit=${Math.min(10, Math.max(2, limit * 2))}&prop=imageinfo&iiprop=url|mime|size|extmetadata&format=json`;
    const res = await fetch(url, {
      headers: { "User-Agent": UA, Accept: "application/json" },
      signal: ctrl.signal,
    });
    if (!res.ok) return [];
    const data = await res.json();
    const pages = Object.values(data?.query?.pages || {});
    const out = [];
    for (const p of pages) {
      const ii = p?.imageinfo?.[0];
      if (!ii?.url || !/^https?:\/\//i.test(ii.url)) continue;
      const mime = String(ii.mime || "").toLowerCase();
      if (!mime.startsWith("video/") && !/\.(webm|mp4|ogv)(\?|$)/i.test(ii.url)) continue;
      if (Number(ii.size || 0) > 75_000_000) continue; // skip huge multi-GB raw dumps
      const author = String(ii.extmetadata?.Artist?.value || "")
        .replace(/<[^>]+>/g, "")
        .trim()
        .slice(0, 42);
      out.push({
        url: ii.url,
        width: Number(ii.width || 0),
        height: Number(ii.height || 0),
        title: String(p.title || "").replace(/^File:/i, "").slice(0, 80),
        credit: author ? `Wikimedia Commons · ${author}` : "Wikimedia Commons",
      });
      if (out.length >= limit) break;
    }
    return out;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Generates an original 16:9 cinema B-roll video clip using free Hugging Face router video models
 * (Wan2.1 / LTX-Video / CogVideoX) when HF_TOKEN is configured, normalized to 1920x1080 H.264 MP4.
 */
export async function generateFreeAiVideo({ prompt, outMp4Path, hfToken = process.env.HF_TOKEN } = {}) {
  const token = String(hfToken || "").trim();
  const cleanPrompt = String(prompt || "").trim();
  if (!token || !cleanPrompt || !outMp4Path) return null;

  const models = [
    "Lightricks/LTX-Video",
    "Wan-AI/Wan2.1-T2V-14B",
    "THUDM/CogVideoX-5b",
  ];
  const fullPrompt = `${cleanPrompt}, 35mm documentary film cinematography, natural realistic motion, moody ambient lighting, shallow depth of field, zero text, no watermarks`;

  for (const model of models) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 45_000);
    try {
      const res = await fetch(`https://router.huggingface.co/hf-inference/models/${model}`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          inputs: fullPrompt,
          parameters: { num_frames: 49, width: 768, height: 432 },
        }),
        signal: ctrl.signal,
      });
      clearTimeout(timer);
      if (!res.ok) continue;
      const ctype = String(res.headers.get("content-type") || "").toLowerCase();
      if (ctype.includes("json") || ctype.includes("text")) continue;
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length < 40_000) continue;

      const rawPath = `${outMp4Path}.raw.mp4`;
      fs.mkdirSync(path.dirname(outMp4Path), { recursive: true });
      fs.writeFileSync(rawPath, buf);

      await runCommand(ffmpegPath, [
        "-y",
        "-i",
        rawPath,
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
        outMp4Path,
      ]);
      if (fs.existsSync(rawPath)) fs.unlinkSync(rawPath);
      if (fs.existsSync(outMp4Path) && fs.statSync(outMp4Path).size > 25_000) {
        const probe = await probeMedia(outMp4Path).catch(() => null);
        return {
          path: outMp4Path,
          model,
          durationSec: probe?.durationSec || 3,
          credit: `AI Cinema (${model.split("/")[0]})`,
        };
      }
    } catch {
      clearTimeout(timer);
    }
  }
  return null;
}

/**
 * Downloads a verified editorial image for an entity or place mentioned in a narration beat
 * via Wikipedia REST Summary + Wikimedia Commons Search (preferring landscape photos for 16:9).
 */
export async function fetchBeatEntityImage(query, outPath, { preferLandscape = true } = {}) {
  const cleanQ = String(query || "").trim();
  if (!cleanQ) return null;

  const fetchJson = async (url, timeoutMs = 7000) => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        headers: { "User-Agent": UA, Accept: "application/json" },
        signal: ctrl.signal,
      });
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  };

  const candidates = [];

  try {
    // 1. Wikimedia Commons bitmap search (returns exact pixel width/height)
    const commonsUrl =
      `https://commons.wikimedia.org/w/api.php?action=query&generator=search` +
      `&gsrnamespace=6&gsrsearch=${encodeURIComponent(`${cleanQ} filetype:bitmap`)}` +
      `&gsrlimit=6&prop=imageinfo&iiprop=url|mime|dimensions&format=json`;
    const cRes = await fetchJson(commonsUrl);
    for (const p of Object.values(cRes?.query?.pages || {})) {
      const ii = p?.imageinfo?.[0];
      const w = Number(ii?.width || 0);
      const h = Number(ii?.height || 0);
      if (!ii?.url || !w || !h || w < 640 || h < 420) continue;
      const mime = String(ii.mime || "").toLowerCase();
      if (!mime.startsWith("image/") || mime.includes("svg") || /\.svg(\?|$)/i.test(ii.url)) continue;
      const ar = w / h;
      const score = (ar >= 1.25 && preferLandscape ? 100 : 10) + Math.min(w, 2400) / 100;
      candidates.push({
        url: ii.url,
        credit: String(p.title || cleanQ).replace(/^File:/i, "").slice(0, 48),
        score,
      });
    }

    // 2. Wikipedia article lead image fallback
    const searchUrl =
      `https://en.wikipedia.org/w/api.php?action=opensearch&search=${encodeURIComponent(cleanQ)}` +
      `&limit=3&namespace=0&format=json`;
    const osRes = await fetchJson(searchUrl);
    const titles = Array.isArray(osRes?.[1]) ? osRes[1] : [];

    for (const pageTitle of titles) {
      const summaryUrl = `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(
        String(pageTitle).replace(/\s+/g, "_")
      )}`;
      const summary = await fetchJson(summaryUrl);
      const orig = summary?.originalimage || summary?.thumbnail;
      const imgUrl = orig?.source || "";
      if (!imgUrl || !/^https?:\/\//i.test(imgUrl) || /\.svg(\?|$)/i.test(imgUrl)) continue;
      const w = Number(orig?.width || 800);
      const h = Number(orig?.height || 600);
      const ar = w / Math.max(1, h);
      const score = (ar >= 1.25 && preferLandscape ? 90 : 15) + Math.min(w, 2000) / 100;
      candidates.push({ url: imgUrl, credit: String(pageTitle), score });
    }

    candidates.sort((a, b) => b.score - a.score);

    for (const cand of candidates.slice(0, 4)) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 9000);
      try {
        const imgRes = await fetch(cand.url, {
          headers: { "User-Agent": UA, Accept: "image/*" },
          signal: ctrl.signal,
        });
        if (!imgRes.ok) continue;
        const ctype = String(imgRes.headers.get("content-type") || "").toLowerCase();
        if (!ctype.startsWith("image/") || ctype.includes("svg")) continue;
        const buf = Buffer.from(await imgRes.arrayBuffer());
        if (buf.length < 14_000) continue;
        fs.mkdirSync(path.dirname(outPath), { recursive: true });
        fs.writeFileSync(outPath, buf);
        const dims = readImageDimensions(outPath) || { width: 1280, height: 720, aspectRatio: 1.778 };
        return {
          path: outPath,
          credit: cand.credit,
          width: dims.width,
          height: dims.height,
          aspectRatio: dims.aspectRatio,
        };
      } catch {
        continue;
      } finally {
        clearTimeout(timer);
      }
    }
  } catch {}
  return null;
}

/**
 * Extracts a clean, complete sentence/clause from narration without mid-sentence truncation.
 */
export function pickCleanEditorialHighlight(narration = "", fallbackTitle = "") {
  const text = String(narration || "").replace(/\s+/g, " ").trim();
  if (!text) return String(fallbackTitle || "").trim();
  const sentences = text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 24);
  if (sentences.length > 0) {
    const ideal = sentences.find((s) => s.length >= 38 && s.length <= 135) || sentences[0];
    if (ideal.length <= 145) return ideal;
    const sliced = ideal.slice(0, 142).replace(/\s+\S*$/, "");
    return `${sliced}…`;
  }
  if (text.length <= 145) return text;
  return `${text.slice(0, 142).replace(/\s+\S*$/, "")}…`;
}

/**
 * Fetches up to `maxSnippets` official 30s iTunes track previews for musician subjects,
 * transcodes cleanly to faded 6-second MP3 snippets + downloads album cover art.
 */
export async function fetchArtistMusicSnippets({
  artistName,
  beats = [],
  workDir,
  publicStageDir,
  projectId,
  maxSnippets = 2,
}) {
  const artist = String(artistName || "").trim();
  if (!artist || !Array.isArray(beats) || beats.length === 0) return [];

  const results = [];
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 9000);
  let tracks = [];
  try {
    const url = `https://itunes.apple.com/search?term=${encodeURIComponent(artist)}&media=music&entity=song&limit=12`;
    const res = await fetch(url, { headers: { "User-Agent": UA }, signal: ctrl.signal });
    if (res.ok) {
      const data = await res.json();
      const artistLower = artist.toLowerCase();
      const firstToken = artistLower.split(/\s+/)[0];
      tracks = (Array.isArray(data?.results) ? data.results : []).filter((t) => {
        const ta = String(t?.artistName || "").toLowerCase();
        return Boolean(t?.previewUrl && t?.trackName) && (ta.includes(artistLower) || (firstToken.length >= 3 && ta.includes(firstToken)));
      });
    }
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }

  if (tracks.length === 0) return [];

  const usedBeatIndices = new Set();
  const musicBeatOrder = beats
    .map((b, idx) => {
      const txt = `${b?.onScreenTitle || ""} ${b?.narration || ""}`.toLowerCase();
      const score =
        (/\b(song|single|album|track|hit|music|grammy|stadium|tour|concert|chart|spotify|stream|voice|sound)\b/.test(txt) ? 4 : 0) +
        (idx >= 1 && idx < beats.length - 1 ? 2 : 0);
      return { idx, score, txt };
    })
    .sort((a, b) => b.score - a.score);

  const usedTrackIds = new Set();

  for (let pass = 0; pass < 2 && results.length < maxSnippets; pass++) {
    for (const track of tracks) {
      if (results.length >= maxSnippets) break;
      const trackId = String(track.trackId || track.trackName);
      if (usedTrackIds.has(trackId)) continue;

      const cleanTrack = String(track.trackName || "").replace(/\s*\([^)]*\)\s*/g, " ").trim().toLowerCase();
      let targetIdx = -1;

      if (pass === 0 && cleanTrack.length >= 4) {
        const hit = musicBeatOrder.find((m) => !usedBeatIndices.has(m.idx) && m.txt.includes(cleanTrack));
        if (hit) targetIdx = hit.idx;
        else continue;
      } else if (pass === 1) {
        const hit = musicBeatOrder.find((m) => !usedBeatIndices.has(m.idx));
        if (hit) targetIdx = hit.idx;
      }

      if (targetIdx < 0) continue;

      const idxLabel = results.length + 1;
      const rawM4a = path.join(workDir, `snippet-${idxLabel}.m4a`);
      const outMp3 = path.join(publicStageDir, `music-snippet-${idxLabel}.mp3`);
      const outCover = path.join(publicStageDir, `music-cover-${idxLabel}.jpg`);

      try {
        const ac = new AbortController();
        const at = setTimeout(() => ac.abort(), 10000);
        const audioRes = await fetch(track.previewUrl, { headers: { "User-Agent": UA }, signal: ac.signal });
        clearTimeout(at);
        if (!audioRes.ok) continue;
        const buf = Buffer.from(await audioRes.arrayBuffer());
        if (buf.length < 15_000) continue;
        fs.mkdirSync(workDir, { recursive: true });
        fs.writeFileSync(rawM4a, buf);

        await runCommand(ffmpegPath, [
          "-y",
          "-i",
          rawM4a,
          "-t",
          "6",
          "-af",
          "afade=t=in:st=0:d=0.6,afade=t=out:st=4.8:d=1.2,highpass=f=70,loudnorm=I=-16",
          "-c:a",
          "libmp3lame",
          "-b:a",
          "160k",
          outMp3,
        ]);
        if (!fs.existsSync(outMp3) || fs.statSync(outMp3).size < 10_000) continue;

        let coverRel = "";
        const artUrl = String(track.artworkUrl100 || track.artworkUrl60 || "").replace(/100x100bb/i, "600x600bb");
        if (artUrl) {
          try {
            const ic = new AbortController();
            const it = setTimeout(() => ic.abort(), 7000);
            const artRes = await fetch(artUrl, { headers: { "User-Agent": UA }, signal: ic.signal });
            clearTimeout(it);
            if (artRes.ok) {
              const ib = Buffer.from(await artRes.arrayBuffer());
              if (ib.length > 5_000) {
                fs.writeFileSync(outCover, ib);
                coverRel = `doc-assets/${projectId}/music-cover-${idxLabel}.jpg`;
              }
            }
          } catch {}
        }

        usedBeatIndices.add(targetIdx);
        usedTrackIds.add(trackId);
        const relYear = String(track.releaseDate || "").slice(0, 4);
        results.push({
          matchedBeatIndex: targetIdx,
          audioRel: `doc-assets/${projectId}/music-snippet-${idxLabel}.mp3`,
          coverRel: coverRel || undefined,
          trackName: String(track.trackName || "").trim(),
          artistName: String(track.artistName || artist).trim(),
          releaseYear: /^\d{4}$/.test(relYear) ? relYear : undefined,
        });
      } catch {}
    }
  }

  return results;
}

/**
 * Deterministically picks a smooth ambient soundtrack tailored to documentary tone & subject,
 * varying smoothly across different documentaries.
 */
export function pickDocumentaryScore({ tone = "investigative", isMusician = false, topic = "", musicDir = "" } = {}) {
  const tonePools = {
    investigative: ["doc-noir-piano.mp3", "doc-rise-tension.mp3"],
    prestige: ["doc-warm-biography.mp3", "doc-noir-piano.mp3"],
    "rise-and-fall": ["doc-rise-tension.mp3", "doc-noir-piano.mp3"],
    "tech-empire": ["doc-tech-ambient.mp3", "doc-noir-piano.mp3"],
  };
  const pool = isMusician
    ? ["doc-soul-lofi.mp3", "doc-warm-biography.mp3"]
    : tonePools[tone] || ["doc-noir-piano.mp3", "doc-warm-biography.mp3"];

  const topicStr = String(topic || "");
  let hash = 0;
  for (let i = 0; i < topicStr.length; i++) {
    hash = (hash * 31 + topicStr.charCodeAt(i)) >>> 0;
  }

  const ordered = [];
  for (let i = 0; i < pool.length; i++) {
    ordered.push(pool[(hash + i) % pool.length]);
  }
  ordered.push("doc-noir-piano.mp3", "cinema-drama-bed.mp3");

  for (const file of ordered) {
    if (!musicDir || fs.existsSync(path.join(musicDir, file))) {
      return `audio/music/${file}`;
    }
  }
  return undefined;
}
