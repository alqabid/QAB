import { classifySocialUrl } from "./social-researcher.mjs";

const QUERY_STOPWORDS = new Set([
  "the", "and", "for", "with", "from", "that", "this", "into", "over", "about",
  "they", "their", "there", "where", "when", "what", "which", "while", "because",
  "could", "would", "should", "have", "been", "were", "just", "than", "then",
  "more", "most", "some", "such", "only", "very", "also", "even", "back", "still",
  "here", "make", "made", "said", "says", "want", "know", "like", "your", "every",
  "around", "through", "after", "before", "between", "under", "first", "years",
]);

/**
 * Extracts and classifies explicit user-pasted video/social URLs (X, IG, TikTok, YouTube).
 * @param {string} rawText
 */
export function parseUserMediaUrls(rawText = "") {
  const matches = String(rawText || "").match(/https?:\/\/[^\s,;'"<>\]\)]+/gi) || [];
  const seen = new Set();
  const out = [];

  for (const raw of matches) {
    const cleaned = raw.replace(/[.,!?)]+$/, "").trim();
    if (!cleaned) continue;
    const cls = classifySocialUrl(cleaned);
    const key = cls.normalizedUrl.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      url: cls.normalizedUrl,
      rawUrl: cleaned,
      platform: cls.platform,
      handle: cls.handle,
      credit: cls.creditLabel || cls.platform.toUpperCase(),
      isVideoCandidate: cls.isVideoCandidate,
    });
    if (out.length >= 20) break;
  }
  return out;
}

/**
 * Estimates spoken runtime of a script at 145 words per minute.
 */
export function estimateScriptRuntimeMinutes(scriptText = "") {
  const words = String(scriptText || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const wordCount = words.length;
  const estimatedSec = Math.max(20, Math.round((wordCount / 145) * 60));
  const estimatedMinutes = Number((estimatedSec / 60).toFixed(1));
  const recommendedBucket = estimatedMinutes <= 3.5 ? 3 : estimatedMinutes >= 6.8 ? 8 : 5;
  return {
    wordCount,
    estimatedSec,
    estimatedMinutes,
    recommendedBucket,
  };
}

function detectSectionHeader(line = "") {
  const trimmed = String(line || "").trim();
  if (!trimmed || trimmed.length > 90) return null;

  const md = /^#{1,3}\s+(.+)$/.exec(trimmed);
  if (md) return md[1].replace(/\s+/g, " ").trim();

  const ch = /^(?:chapter|part|section|act)\s*\d+\s*[:\-–.]\s*(.+)$/i.exec(trimmed);
  if (ch) return ch[1].replace(/\s+/g, " ").trim();

  const bracket = /^\[([A-Za-z0-9\s\-:&/]{3,50})\]$/.exec(trimmed);
  if (bracket) return bracket[1].replace(/\s+/g, " ").trim();

  if (trimmed.endsWith(":") && trimmed.split(/\s+/).length <= 8 && !/[.!?]$/.test(trimmed)) {
    return trimmed.slice(0, -1).trim();
  }

  if (
    trimmed.length >= 4 &&
    trimmed.length <= 54 &&
    trimmed === trimmed.toUpperCase() &&
    /[A-Z]{3}/.test(trimmed) &&
    !/[.!?,]/.test(trimmed)
  ) {
    return trimmed
      .toLowerCase()
      .replace(/\b\w/g, (c) => c.toUpperCase());
  }

  return null;
}

/**
 * Merges consecutive short paragraphs into cohesive ~34-65 word chunks
 * without altering or dropping a single word from the user's pasted script.
 */
export function coalesceShortParagraphs(
  paragraphs = [],
  { minWordsPerBeat = 34, maxWordsPerBeat = 65 } = {}
) {
  const merged = [];
  let buf = [];
  let bufWords = 0;

  for (const rawP of Array.isArray(paragraphs) ? paragraphs : []) {
    const clean = String(rawP || "").replace(/\s+/g, " ").trim();
    if (!clean) continue;
    const words = clean.split(/\s+/).length;

    if (buf.length > 0 && bufWords + words > maxWordsPerBeat) {
      merged.push(buf.join(" "));
      buf = [clean];
      bufWords = words;
    } else {
      buf.push(clean);
      bufWords += words;
    }

    if (bufWords >= minWordsPerBeat) {
      merged.push(buf.join(" "));
      buf = [];
      bufWords = 0;
    }
  }
  if (buf.length > 0) {
    merged.push(buf.join(" "));
  }
  return merged;
}

/**
 * Compacts consecutive micro-beats inside already-saved documentary chapters into
 * ~32-68 word beats so renders don't spawn 60+ tiny TTS & video-mount cycles.
 */
export function coalesceDocumentaryChapters(
  chapters = [],
  { minWordsPerBeat = 32, maxWordsPerBeat = 68 } = {}
) {
  if (!Array.isArray(chapters)) return [];
  return chapters
    .map((ch) => {
      const origBeats = Array.isArray(ch?.beats) ? ch.beats : [];
      if (origBeats.length <= 1) return ch;
      const wordCounts = origBeats.map((b) => String(b?.narration || "").trim().split(/\s+/).filter(Boolean).length);
      const needsCompact = wordCounts.some((w) => w > 0 && w < 22) && origBeats.length > 3;
      if (!needsCompact) return ch;

      const nextBeats = [];
      let cur = null;
      let curWords = 0;

      for (let i = 0; i < origBeats.length; i++) {
        const b = origBeats[i];
        const narr = String(b?.narration || "").replace(/\s+/g, " ").trim();
        if (!narr) continue;
        const wCount = narr.split(/\s+/).length;

        if (!cur) {
          cur = { ...b, narration: narr };
          curWords = wCount;
        } else if (curWords + wCount <= maxWordsPerBeat && curWords < minWordsPerBeat) {
          cur = {
            ...cur,
            narration: `${cur.narration} ${narr}`.trim(),
            statValue: cur.statValue || b.statValue || "",
            statLabel: cur.statLabel || b.statLabel || "",
            visualQuery: cur.visualQuery || b.visualQuery || "",
          };
          curWords += wCount;
        } else {
          nextBeats.push(cur);
          cur = { ...b, narration: narr };
          curWords = wCount;
        }
      }
      if (cur) nextBeats.push(cur);
      return { ...ch, beats: nextBeats };
    })
    .filter((ch) => (ch?.beats || []).length > 0);
}

function splitParagraphIntoChunks(paragraph = "", maxWordsPerBeat = 62) {
  const clean = String(paragraph || "").replace(/\s+/g, " ").trim();
  if (!clean) return [];
  const words = clean.split(/\s+/);
  if (words.length <= maxWordsPerBeat) return [clean];

  const sentences = clean.match(/[^.!?]+(?:[.!?]+|$)/g) || [clean];
  const chunks = [];
  let buf = [];
  let bufWords = 0;

  for (const sentRaw of sentences) {
    const sent = sentRaw.trim();
    if (!sent) continue;
    const sw = sent.split(/\s+/).length;
    if (buf.length > 0 && bufWords + sw > maxWordsPerBeat) {
      chunks.push(buf.join(" "));
      buf = [sent];
      bufWords = sw;
    } else {
      buf.push(sent);
      bufWords += sw;
    }
  }
  if (buf.length > 0) chunks.push(buf.join(" "));

  // Guarantee no single oversized chunk when punctuation is missing
  const finalChunks = [];
  for (const chunk of chunks) {
    const cw = chunk.split(/\s+/);
    if (cw.length <= maxWordsPerBeat + 12) {
      finalChunks.push(chunk);
    } else {
      for (let i = 0; i < cw.length; i += maxWordsPerBeat) {
        finalChunks.push(cw.slice(i, i + maxWordsPerBeat).join(" "));
      }
    }
  }
  return finalChunks;
}

function extractStatFromChunk(text = "") {
  const m = /(\$?\d[\d,.]*(?:\s?(?:billion|million|thousand|percent|%|M|B|K))|\b(?:19|20)\d{2}\b)/i.exec(text);
  return m ? m[1].trim().slice(0, 14) : "";
}

function buildBeatVisualQuery(chunk = "", title = "", sectionTitle = "") {
  const properPhrases = chunk.match(/\b[A-Z][a-zA-Z0-9'&-]{2,}(?:\s+[A-Z][a-zA-Z0-9'&-]{2,}){0,2}/g) || [];
  const cleanedPhrases = properPhrases
    .map((p) => p.trim())
    .filter((p) => p.length >= 4 && !QUERY_STOPWORDS.has(p.toLowerCase()));

  const baseTitle = String(title || "")
    .replace(/^(?:how|why|what|inside|the)\s+/i, "")
    .replace(/[?!.:]+/g, "")
    .trim();

  if (cleanedPhrases.length > 0) {
    const topEntity = cleanedPhrases[0];
    if (baseTitle && !topEntity.toLowerCase().includes(baseTitle.toLowerCase().slice(0, 8))) {
      return `${baseTitle.split(/\s+/).slice(0, 3).join(" ")} ${topEntity} video footage`.trim();
    }
    return `${topEntity} interview OR clip`.trim();
  }

  const keywords = chunk
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 5 && !QUERY_STOPWORDS.has(w));
  const lead = baseTitle || sectionTitle || "story";
  return `${lead.split(/\s+/).slice(0, 4).join(" ")} ${keywords.slice(0, 3).join(" ")}`.trim();
}

/**
 * Splits a user-pasted script into structured chapters and ~12-26s visual beats,
 * preserving the user's pasted wording verbatim on every beat.
 */
export function splitScriptIntoChaptersAndBeats(
  scriptText = "",
  title = "",
  { videoFormat = "documentary", maxWordsPerBeat = 62 } = {}
) {
  const lines = String(scriptText || "").replace(/\r\n/g, "\n").split("\n");
  const sections = [];
  let curTitle = "";
  let paraBuf = [];

  const flushParagraph = (target) => {
    const joined = paraBuf.map((l) => l.trim()).filter(Boolean).join(" ");
    if (joined) target.paragraphs.push(joined);
    paraBuf = [];
  };

  let activeSec = { title: "", paragraphs: [] };
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      flushParagraph(activeSec);
      continue;
    }
    const header = detectSectionHeader(line);
    if (header) {
      flushParagraph(activeSec);
      if (activeSec.paragraphs.length > 0) {
        sections.push(activeSec);
      }
      curTitle = header;
      activeSec = { title: curTitle, paragraphs: [] };
    } else {
      paraBuf.push(line);
    }
  }
  flushParagraph(activeSec);
  if (activeSec.paragraphs.length > 0) {
    sections.push(activeSec);
  }

  // When no explicit headings were provided, group chunks cleanly into 3-6 logical chapters
  let rawGroups = sections;
  if (sections.length === 1 && !sections[0].title) {
    const coalesced = coalesceShortParagraphs(sections[0].paragraphs, {
      minWordsPerBeat: 34,
      maxWordsPerBeat,
    });
    const allChunks = [];
    for (const p of coalesced) {
      allChunks.push(...splitParagraphIntoChunks(p, maxWordsPerBeat));
    }
    const targetChapters = Math.max(2, Math.min(6, Math.ceil(allChunks.length / 2)));
    const perChap = Math.max(1, Math.ceil(allChunks.length / targetChapters));
    const defaultLabels =
      videoFormat === "video-essay"
        ? ["The Hook", "The Shift", "Closer Look", "Hidden Pattern", "Real Impact", "Final Takeaway"]
        : videoFormat === "breakdown"
          ? ["Opening Context", "Key Moment", "Evidence & Clips", "Ripple Effect", "Verdict", "Outro"]
          : ["Opening Hook", "Setting the Stage", "Turning Point", "Deep Dive", "Aftermath", "Conclusion"];

    rawGroups = [];
    for (let i = 0; i < allChunks.length; i += perChap) {
      const idx = Math.floor(i / perChap);
      rawGroups.push({
        title: defaultLabels[idx] || `Part ${idx + 1}`,
        chunks: allChunks.slice(i, i + perChap),
      });
    }
  } else {
    rawGroups = sections.map((sec, idx) => {
      const coalesced = coalesceShortParagraphs(sec.paragraphs, {
        minWordsPerBeat: 34,
        maxWordsPerBeat,
      });
      const chunks = [];
      for (const p of coalesced) {
        chunks.push(...splitParagraphIntoChunks(p, maxWordsPerBeat));
      }
      return {
        title: sec.title || (idx === 0 ? "Opening Hook" : `Part ${idx + 1}`),
        chunks,
      };
    });
  }

  const layoutCycle = ["cinema-broll", "narrative-flow", "impact-word", "quote-spotlight", "timeline-arc"];
  let elapsedSec = 0;
  let globalIdx = 0;

  return rawGroups
    .filter((g) => g.chunks.length > 0)
    .map((group, cIdx) => {
      const startSec = Math.round(elapsedSec);
      const beats = group.chunks.map((chunkText, bIdx) => {
        globalIdx++;
        const words = chunkText.split(/\s+/).filter(Boolean).length;
        elapsedSec += Math.max(4, Math.round((words / 145) * 60));

        const stat = extractStatFromChunk(chunkText);
        let layout = bIdx === 0 && cIdx === 0 ? "narrative-flow" : layoutCycle[globalIdx % layoutCycle.length];
        if (stat && globalIdx > 1 && globalIdx % 3 === 1) {
          layout = "impact-word";
        }
        const visQuery = buildBeatVisualQuery(chunkText, title, group.title);

        return {
          id: `ch-${cIdx + 1}-b${bIdx + 1}`,
          layout,
          narration: chunkText,
          visualQuery: visQuery,
          aiVideoPrompt: `Widescreen 35mm film visual depicting: ${group.title} - ${chunkText.slice(0, 120)}`,
          emphasisWords: stat ? [stat] : [],
          onScreenTitle: group.title.slice(0, 44),
          statValue: layout === "impact-word" ? stat || `PT.${cIdx + 1}` : "",
          statLabel: layout === "impact-word" ? group.title.slice(0, 42) : "",
          citationIds: [1],
        };
      });

      return {
        id: `ch-${cIdx + 1}`,
        number: cIdx + 1,
        title: group.title,
        eraLabel: cIdx === 0 ? "OPENING" : `PART ${String(cIdx + 1).padStart(2, "0")}`,
        startSec,
        summary: group.chunks[0]?.slice(0, 140) || "",
        beats,
      };
    });
}

/**
 * Extracts ranked search queries across all beats of a user-provided script
 * so deep social + YouTube + web research finds relevant clips for every segment.
 */
export function extractScriptSearchQueries(title = "", beats = [], maxQueries = 12) {
  const seen = new Set();
  const queries = [];
  const cleanTitle = String(title || "").trim();
  if (cleanTitle) {
    seen.add(cleanTitle.toLowerCase());
    queries.push(cleanTitle);
  }

  for (const b of Array.isArray(beats) ? beats : []) {
    const q = String(b?.visualQuery || "").trim() || buildBeatVisualQuery(b?.narration || "", cleanTitle, b?.onScreenTitle || "");
    const key = q.toLowerCase();
    if (q && !seen.has(key)) {
      seen.add(key);
      queries.push(q);
      if (queries.length >= maxQueries) break;
    }
  }
  return queries;
}
