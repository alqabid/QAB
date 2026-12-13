import { GoogleGenAI } from "@google/genai";
import { toKebab } from "./env.mjs";
import { getGeminiTextModels } from "./gemini.mjs";
import { isSameStreamer } from "../authenticity.mjs";

export const VIBE_CATEGORIES = [
  "comedy",
  "sports",
  "gaming",
  "irl",
  "roast",
  "music",
];

export const CATEGORY_LABELS = {
  comedy: "1V1 COMEDY BATTLE",
  sports: "1V1 SPORTS SHOWDOWN",
  gaming: "1V1 GAMING CLASH",
  irl: "1V1 IRL CHAOS",
  roast: "1V1 ROAST BATTLE",
  music: "1V1 MUSIC SHOWDOWN",
};

const TITLE_STOPWORDS = new Set([
  "clip",
  "stream",
  "twitch",
  "live",
  "short",
  "shorts",
  "the",
  "a",
  "to",
  "of",
  "in",
  "on",
  "is",
  "it",
  "this",
  "that",
  "and",
  "for",
]);

export function normalizeSourceUrl(url, sectionStartSec = null, sectionEndSec = null) {
  const raw = String(url || "").trim();
  if (!raw) return "";
  // Preserve exact YouTube video ID (case-sensitive!) instead of stripping ?v=... into "youtube.com/watch"
  const ytMatch = /(?:youtube\.com\/(?:watch\?(?:[^#]*&)?v=|shorts\/|live\/|embed\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/.exec(raw);
  const base = ytMatch
    ? `youtube:${ytMatch[1]}`
    : raw
        .split("?")[0]
        .replace(/\/+$/, "")
        .toLowerCase();
  if (
    base &&
    typeof sectionStartSec === "number" &&
    Number.isFinite(sectionStartSec) &&
    typeof sectionEndSec === "number" &&
    Number.isFinite(sectionEndSec) &&
    sectionEndSec > sectionStartSec
  ) {
    return `${base}@${Math.floor(sectionStartSec)}-${Math.ceil(sectionEndSec)}`;
  }
  return base;
}

export function normalizeTitleKey(streamerName, title) {
  const streamerSlug = toKebab(streamerName || "");
  if (!streamerSlug) return "";
  const tokens = String(title || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w && !TITLE_STOPWORDS.has(w));
  const slug = tokens.join("-");
  if (slug.length < 6) return "";
  return `${streamerSlug}::${slug}`;
}

export function getVodMomentBuckets(videoId, vodOffset) {
  const vid = String(videoId || "").trim();
  if (!vid || typeof vodOffset !== "number" || !Number.isFinite(vodOffset)) {
    return [];
  }
  const bucket = Math.floor(vodOffset / 45);
  return [`${vid}:${bucket}`, `${vid}:${bucket - 1}`, `${vid}:${bucket + 1}`];
}

export function buildSeenTracker(processedClips = [], existingProposals = []) {
  const clipIds = new Set();
  const urls = new Set();
  const vodBuckets = new Set();
  const titleKeys = new Set();

  const indexRecord = (item) => {
    if (!item || typeof item !== "object") return;
    if (item.clipId) clipIds.add(String(item.clipId));
    const urlNorm = normalizeSourceUrl(
      item.sourceUrl,
      item.sectionStartSec,
      item.sectionEndSec
    );
    if (urlNorm) urls.add(urlNorm);
    const hasExplicitSlice =
      typeof item.sectionStartSec === "number" &&
      Number.isFinite(item.sectionStartSec) &&
      typeof item.sectionEndSec === "number" &&
      Number.isFinite(item.sectionEndSec) &&
      item.sectionEndSec > item.sectionStartSec;
    if (hasExplicitSlice) {
      const vid = String(item.videoId || "").trim();
      const offset =
        typeof item.vodOffset === "number" && Number.isFinite(item.vodOffset)
          ? item.vodOffset
          : item.sectionStartSec;
      if (vid && Number.isFinite(offset)) {
        vodBuckets.add(`${vid}:${Math.floor(offset / 45)}`);
      }
    } else {
      for (const b of getVodMomentBuckets(item.videoId, item.vodOffset)) {
        vodBuckets.add(b);
      }
    }
    const rawTk =
      item.titleKey ||
      (item.streamerName && item.title
        ? normalizeTitleKey(item.streamerName, item.title)
        : "");
    const tk =
      rawTk && hasExplicitSlice
        ? `${rawTk}@${Math.floor(item.sectionStartSec)}-${Math.ceil(item.sectionEndSec)}`
        : rawTk;
    if (tk) titleKeys.add(tk);
  };

  for (const entry of processedClips || []) {
    const st = String(entry?.status || "").toUpperCase();
    if (st === "SKIPPED_DOWNLOAD_ERROR" || st === "SKIPPED_PROCESS_ERROR") continue;
    indexRecord(entry);
  }

  // Index EVERY proposal regardless of status (PENDING, PUBLISHED, REJECTED, SKIPPED)
  for (const p of existingProposals || []) {
    if (!p || typeof p !== "object") continue;
    if (p.candidate) {
      indexRecord({
        ...p.candidate,
        sourceUrl: p.candidate.sourceUrl || p.sourceUrl,
        streamerName: p.candidate.streamerName || p.streamerName,
      });
    }
    if (p.secondaryCandidate) {
      indexRecord({
        ...p.secondaryCandidate,
        sourceUrl: p.secondaryCandidate.sourceUrl || p.secondarySourceUrl,
        streamerName: p.secondaryCandidate.streamerName || p.secondaryStreamerName,
      });
    }
    for (const comp of p.companionCandidates || []) {
      indexRecord(comp);
    }
    for (const rankExtra of p.rankingExtraCandidates || []) {
      indexRecord(rankExtra);
    }
    for (const broll of p.brollCandidates || []) {
      indexRecord(broll);
    }
  }

  const has = (candidate) => {
    if (!candidate) return false;
    if (candidate.clipId && clipIds.has(String(candidate.clipId))) return true;
    const urlNorm = normalizeSourceUrl(
      candidate.sourceUrl,
      candidate.sectionStartSec,
      candidate.sectionEndSec
    );
    if (urlNorm && urls.has(urlNorm)) return true;
    const hasExplicitSlice =
      typeof candidate.sectionStartSec === "number" &&
      Number.isFinite(candidate.sectionStartSec) &&
      typeof candidate.sectionEndSec === "number" &&
      Number.isFinite(candidate.sectionEndSec) &&
      candidate.sectionEndSec > candidate.sectionStartSec;
    if (hasExplicitSlice) {
      const vid = String(candidate.videoId || "").trim();
      const offset =
        typeof candidate.vodOffset === "number" && Number.isFinite(candidate.vodOffset)
          ? candidate.vodOffset
          : candidate.sectionStartSec;
      if (vid && Number.isFinite(offset) && vodBuckets.has(`${vid}:${Math.floor(offset / 45)}`)) {
        return true;
      }
    } else {
      const buckets = getVodMomentBuckets(candidate.videoId, candidate.vodOffset);
      if (buckets.some((b) => vodBuckets.has(b))) return true;
    }
    const rawTk =
      candidate.titleKey ||
      (candidate.streamerName && candidate.title
        ? normalizeTitleKey(candidate.streamerName, candidate.title)
        : "");
    const tk =
      rawTk && hasExplicitSlice
        ? `${rawTk}@${Math.floor(candidate.sectionStartSec)}-${Math.ceil(candidate.sectionEndSec)}`
        : rawTk;
    if (tk && titleKeys.has(tk)) return true;
    return false;
  };

  const add = (candidate) => {
    indexRecord(candidate);
  };

  return { has, add, clipIds, urls, vodBuckets, titleKeys };
}

export function detectMusicOrFiller(candidate, transcript, durationSec = 20) {
  if (candidate?.isMovieOrLongForm) {
    return { ok: true, reason: "" };
  }

  const words = transcript?.words || [];
  if (words.length < 7) {
    return {
      ok: false,
      reason: `Too few spoken words (${words.length} < 7)`,
    };
  }

  const rawCount = Number(transcript?.rawCaptionCount || 0);
  const musicCount = Number(transcript?.musicTagCount || 0);
  if (rawCount > 0 && musicCount / rawCount >= 0.38) {
    return {
      ok: false,
      reason: `Music/non-speech dominated clip (${musicCount}/${rawCount} captions)`,
    };
  }

  const safeDur = Math.max(4, Number(durationSec) || 20);
  const wps = words.length / safeDur;
  const titleClean = String(candidate?.title || "").trim();
  if (
    /^(rave|music|song|vibing|vibe|dance|intro|starting soon|brb|afk|chill|playlist|beat|dj)$/i.test(
      titleClean
    ) &&
    wps < 1.4
  ) {
    return {
      ok: false,
      reason: `Generic music/idle filler title "${titleClean}" with low speech density (${wps.toFixed(
        2
      )} wps)`,
    };
  }

  return { ok: true, reason: "" };
}

export function sanitizeHighlightWindows(rawWindows, durationSec, maxTotalSec = 42) {
  const safeDur = Math.max(4, Number(durationSec) || 15);
  const cleaned = [];

  for (const w of rawWindows || []) {
    if (!w || typeof w !== "object") continue;
    let s = Number(w.startSec);
    let e = Number(w.endSec);
    if (!Number.isFinite(s) || !Number.isFinite(e)) continue;
    s = Math.max(0, Math.min(safeDur - 4, s));
    e = Math.max(s + 4, Math.min(safeDur, e));
    if (e - s >= 4.0) {
      cleaned.push({
        startSec: Number(s.toFixed(2)),
        endSec: Number(e.toFixed(2)),
        reason: String(w.reason || "peak moment").slice(0, 60),
      });
    }
  }

  cleaned.sort((a, b) => a.startSec - b.startSec);

  const merged = [];
  for (const w of cleaned) {
    const last = merged[merged.length - 1];
    if (last && w.startSec - last.endSec < 0.8) {
      last.endSec = Number(Math.max(last.endSec, w.endSec).toFixed(2));
    } else {
      merged.push({ ...w });
    }
  }

  const capped = [];
  let accSec = 0;
  for (const w of merged.slice(0, 3)) {
    const dur = w.endSec - w.startSec;
    if (accSec + dur <= maxTotalSec) {
      capped.push(w);
      accSec += dur;
    } else {
      const remain = maxTotalSec - accSec;
      if (remain >= 4.0) {
        capped.push({
          ...w,
          endSec: Number((w.startSec + remain).toFixed(2)),
        });
        accSec += remain;
      }
      break;
    }
  }

  if (capped.length === 0) {
    const fallbackEnd = Number(Math.min(safeDur, maxTotalSec).toFixed(2));
    capped.push({
      startSec: 0,
      endSec: Math.max(4, fallbackEnd),
      reason: "full clip highlight",
    });
  }

  return capped;
}

const VIBE_KEYWORDS = {
  sports: [
    "basketball",
    "soccer",
    "football",
    "boxing",
    "sparring",
    "gym",
    "race",
    "dunk",
    "goal",
    "pushup",
    "push-up",
    "fight",
    "wrestle",
    "sprint",
    "court",
    "workout",
    "punch",
    "ring",
    "score",
    "match",
    "ball",
    "backflip",
    "olympic",
    "athletic",
  ],
  gaming: [
    "clutch",
    "kill",
    "rank",
    "fortnite",
    "valorant",
    "gta",
    "minecraft",
    "2k",
    "fifa",
    "cod",
    "boss",
    "rage",
    "respawn",
    "lobby",
    "controller",
    "aim",
    "win",
    "loss",
    "game",
    "level",
    "elden",
    "roblox",
    "warzone",
  ],
  roast: [
    "roast",
    "ratio",
    "cooked",
    "exposed",
    "beef",
    "argument",
    "fake",
    "cap",
    "pressed",
    "mad",
    "drama",
    "liar",
    "clown",
    "violated",
    "insult",
    "call out",
  ],
  irl: [
    "street",
    "mall",
    "car",
    "police",
    "flight",
    "hotel",
    "restaurant",
    "fan",
    "public",
    "outside",
    "tour",
    "city",
    "airport",
    "uber",
    "bus",
    "store",
    "club",
    "party",
    "beach",
  ],
  music: [
    "freestyle",
    "rap",
    "sing",
    "singing",
    "song",
    "concert",
    "studio",
    "beat",
    "dance",
    "crowd",
    "verse",
    "album",
    "mic",
    "remix",
  ],
  comedy: [
    "funny",
    "laugh",
    "prank",
    "troll",
    "fail",
    "skit",
    "joke",
    "crazy",
    "hilarious",
    "crying",
    "lmao",
    "dead",
    "bro",
    "what",
    "mimic",
    "impression",
  ],
};

function buildHeuristicWindows(transcript, durationSec, zoomPulses = []) {
  const safeDur = Math.max(4, Number(durationSec) || 15);
  const words = transcript?.words || [];
  const firstWordSec = words.length > 0 ? Math.max(0, words[0].startMs / 1000 - 0.4) : 0;
  const lastWordSec =
    words.length > 0 ? Math.min(safeDur, words[words.length - 1].endMs / 1000 + 0.6) : safeDur;

  // Detect any dead gap > 3.5s between speech clusters to splice two moments
  let splitGap = null;
  for (let i = 1; i < words.length; i++) {
    const gapSec = (words[i].startMs - words[i - 1].endMs) / 1000;
    if (gapSec >= 3.5) {
      const leftEnd = Math.min(safeDur, words[i - 1].endMs / 1000 + 0.5);
      const rightStart = Math.max(0, words[i].startMs / 1000 - 0.4);
      if (leftEnd - firstWordSec >= 4.0 && lastWordSec - rightStart >= 4.0) {
        splitGap = [
          { startSec: firstWordSec, endSec: leftEnd, reason: "opening highlight" },
          { startSec: rightStart, endSec: lastWordSec, reason: "reaction punchline" },
        ];
        break;
      }
    }
  }

  if (splitGap) {
    return sanitizeHighlightWindows(splitGap, safeDur);
  }

  // Otherwise skip leading dead silence > 1.5s, or center around first peak if > 24s
  const trimStart = firstWordSec > 1.5 ? firstWordSec : 0;
  if (safeDur - trimStart <= 24) {
    return sanitizeHighlightWindows(
      [{ startSec: trimStart, endSec: Math.max(trimStart + 4.5, lastWordSec), reason: "speech highlight" }],
      safeDur
    );
  }

  const peakSec = zoomPulses?.[0] ? zoomPulses[0].startFrame / 30 : (trimStart + safeDur) * 0.45;
  const winStart = Math.max(trimStart, Math.min(safeDur - 18, peakSec - 5));
  return sanitizeHighlightWindows(
    [{ startSec: winStart, endSec: Math.min(safeDur, winStart + 20), reason: "peak reaction" }],
    safeDur
  );
}

export function classifyDeterministic(candidate, transcript, durationSec = 20, zoomPulses = []) {
  const combined = `${candidate?.title || ""} ${transcript?.fullTranscript || ""}`.toLowerCase();
  let bestCategory = "comedy";
  let bestHits = 0;

  for (const cat of VIBE_CATEGORIES) {
    const hits = (VIBE_KEYWORDS[cat] || []).reduce((acc, kw) => {
      return acc + (combined.includes(kw) ? 1 : 0);
    }, 0);
    if (hits > bestHits) {
      bestHits = hits;
      bestCategory = cat;
    }
  }

  const words = transcript?.words || [];
  const exclamations = (combined.match(/[!?]/g) || []).length;
  const pulseBoost = Math.min(2, (zoomPulses || []).length * 0.5);
  const viewBoost = (candidate?.viewCount || 0) >= 500 ? 1 : 0;
  const wordScore = words.length >= 18 ? 1 : 0;
  const interestScore = Math.max(
    4,
    Math.min(9, Math.round(5 + Math.min(2, exclamations * 0.5) + pulseBoost + viewBoost + wordScore * 0.5))
  );

  return {
    interestScore,
    vibeCategory: bestCategory,
    activitySummary: String(candidate?.title || "stream highlight")
      .replace(/[^\w\s-]/g, "")
      .trim()
      .split(/\s+/)
      .slice(0, 6)
      .join(" ") || "live stream reaction",
    highlightWindows: buildHeuristicWindows(transcript, durationSec, zoomPulses),
  };
}

function formatTimestampedTranscript(transcript) {
  const words = transcript?.words || [];
  if (words.length === 0) return "(none)";
  const lines = [];
  let chunk = [];
  let chunkStart = words[0].startMs;
  for (const w of words) {
    chunk.push(w.text);
    if (chunk.length >= 8 || w.endMs - chunkStart >= 3500) {
      lines.push(
        `[${(chunkStart / 1000).toFixed(1)}s-${(w.endMs / 1000).toFixed(1)}s] ${chunk.join(" ")}`
      );
      chunk = [];
      chunkStart = w.endMs;
    }
  }
  if (chunk.length > 0) {
    const lastEnd = words[words.length - 1].endMs;
    lines.push(`[${(chunkStart / 1000).toFixed(1)}s-${(lastEnd / 1000).toFixed(1)}s] ${chunk.join(" ")}`);
  }
  return lines.slice(0, 20).join("\n");
}

export async function analyzeClipWithAI(
  candidate,
  transcript,
  durationSec = 20,
  zoomPulses = [],
  preferredTopic = ""
) {
  const fallback = classifyDeterministic(candidate, transcript, durationSec, zoomPulses);
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return fallback;

  const models = await getGeminiTextModels(apiKey);

  const peaksText = (zoomPulses || [])
    .map((p) => `${(p.startFrame / 30).toFixed(1)}s`)
    .join(", ");

  const isCustomUrl = Boolean(candidate?.isCustomYouTubeUrl);
  const topicClean = String(preferredTopic || "").trim();
  const topicLower = topicClean.toLowerCase();
  const topicGuidance = !topicClean || topicLower === "all" || topicLower === "all kinds" || topicLower === "mixed"
    ? ""
    : /\bgaming\b|\bgames\b/.test(topicLower) && !/no[\s-]?gaming/.test(topicLower)
      ? `\nUSER CLIP KIND: Gaming Moments — prioritize hype gameplay clutches, rage, or funny gaming moments (8-10 if exciting gameplay; <=4 if dull/unrelated).`
      : `\nUSER CLIP KIND: "${topicClean}" (No dry video-game gameplay!). Score pure gameplay/video-game filler <= 4 unless there is a hilarious non-gameplay IRL/comedy moment. Prioritize clips matching "${topicClean}" with 8-10.`;

  const prompt = `You are a creative, ruthless viral Shorts editor for QAB (@qabid1).
Analyze this ${Math.round(durationSec)}s ${
    isCustomUrl
      ? "YouTube video segment (could be podcast, interview, gaming, vlog, documentary, debate, or comedy)"
      : "livestream clip"
  } and pick ONLY the genuinely gripping, funny, surprising, or insightful highlight window(s) from ANYWHERE in the clip (skip boring intros, dead air, or filler).${topicGuidance}

Return strict JSON ONLY (no markdown fences):
{
  "interestScore": number 1-10 (be strict: <=5 if boring/repetitive/low-stakes filler; 7-10 if funny, chaotic, insightful, bold claim, skilled, heated debate, or strong viral reaction),
  "vibeCategory": one of "comedy" | "sports" | "gaming" | "irl" | "roast" | "music",
  "activitySummary": "3-7 lowercase words describing specifically what is happening",
  "highlightWindows": [
    {"startSec": number, "endSec": number, "reason": "short label"}
  ]
}
Rules for highlightWindows:
- Pick 1 to 3 non-overlapping windows inside [0, ${Math.round(durationSec * 10) / 10}], each >= 4.0s.
- You do NOT have to start at 0s! Jump straight to where the hook, insight, action, joke, or reaction builds and lands.

Creator / Streamer: ${candidate?.streamerName || "Creator"}
Title: ${candidate?.title || ""}
${candidate?.sliceReason ? `Selected Peak Hint: ${candidate.sliceReason}\n` : ""}Audio Peak Moments: ${peaksText || "none"}
Timestamped Transcript:
${formatTimestampedTranscript(transcript)}`;

  const ai = new GoogleGenAI({ apiKey });
  for (const model of models) {
    try {
      const res = await ai.models.generateContent({ model, contents: prompt });
      const raw = (res.text || "").trim().replace(/^```json\s*|\s*```$/g, "");
      const parsed = JSON.parse(raw);

      const catRaw = String(parsed.vibeCategory || "").trim().toLowerCase();
      const vibeCategory = VIBE_CATEGORIES.includes(catRaw)
        ? catRaw
        : fallback.vibeCategory;
      const interestScore = Math.max(
        1,
        Math.min(10, Math.round(Number(parsed.interestScore) || fallback.interestScore))
      );
      const activitySummary =
        String(parsed.activitySummary || fallback.activitySummary).trim().slice(0, 80) ||
        fallback.activitySummary;
      const highlightWindows = sanitizeHighlightWindows(
        parsed.highlightWindows,
        durationSec
      );

      return {
        interestScore,
        vibeCategory,
        activitySummary,
        highlightWindows,
      };
    } catch {
      // Try next Gemini model
    }
  }

  return fallback;
}

const RELATED_PAIR_CATEGORIES = new Set([
  "comedy::roast",
  "roast::comedy",
  "irl::sports",
  "sports::irl",
]);

export function findBestThematicPair(analyzedItems = []) {
  if (!Array.isArray(analyzedItems) || analyzedItems.length < 2) {
    return null;
  }

  let bestExact = null;
  let bestRelated = null;

  for (let i = 0; i < analyzedItems.length; i++) {
    for (let j = i + 1; j < analyzedItems.length; j++) {
      const a = analyzedItems[i];
      const b = analyzedItems[j];
      if (!a?.candidate || !b?.candidate) continue;
      if (isSameStreamer(a.candidate.streamerName, b.candidate.streamerName)) continue;

      const catA = a.curation?.vibeCategory || "comedy";
      const catB = b.curation?.vibeCategory || "comedy";
      const combinedScore =
        (a.curation?.interestScore || 6) + (b.curation?.interestScore || 6);

      if (catA === catB) {
        if (!bestExact || combinedScore > bestExact.combinedScore) {
          bestExact = {
            itemA: a,
            itemB: b,
            sharedCategory: catA,
            matchQuality: "exact",
            combinedScore,
          };
        }
      } else if (RELATED_PAIR_CATEGORIES.has(`${catA}::${catB}`)) {
        if (!bestRelated || combinedScore > bestRelated.combinedScore) {
          bestRelated = {
            itemA: a,
            itemB: b,
            sharedCategory: catA,
            matchQuality: "related",
            combinedScore,
          };
        }
      }
    }
  }

  return bestExact || bestRelated || null;
}

export function findSameStreamCompanion(primaryCandidate, candidatePool = [], seenTracker = null) {
  if (!primaryCandidate?.streamerName) return null;

  const sameStreamerUnseen = (candidatePool || []).filter((c) => {
    if (!c || c.clipId === primaryCandidate.clipId) return false;
    if (!isSameStreamer(c.streamerName, primaryCandidate.streamerName)) return false;
    if (seenTracker && seenTracker.has(c)) return false;
    return true;
  });

  if (sameStreamerUnseen.length === 0) return null;

  // Prefer a clearly separated moment from the exact same full VOD broadcast
  const distantSameVod = sameStreamerUnseen.find(
    (c) =>
      primaryCandidate.videoId &&
      c.videoId === primaryCandidate.videoId &&
      typeof primaryCandidate.vodOffset === "number" &&
      typeof c.vodOffset === "number" &&
      Math.abs(c.vodOffset - primaryCandidate.vodOffset) >= 60
  );
  if (distantSameVod) return distantSameVod;

  return sameStreamerUnseen[0];
}
