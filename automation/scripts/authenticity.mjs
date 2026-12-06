import { loadPermissions, toKebab } from "./lib/env.mjs";

const STREAMER_ALIASES = {
  "kai-cenat": ["kai cenat", "kaicenat", "cenat"],
  ishowspeed: ["ishowspeed", "speed"],
  "duke-dennis": ["duke dennis", "dukedennis"],
  "adin-ross": ["adin ross", "adinross", "adin"],
  ray: ["rayasianboy", "streamer ray"],
  rakai: ["rakai", "2xrakai"],
  tota: ["totamc", "tota"],
  "n3on-nick": ["n3on", "neon"],
  tylil: ["thetylilshow", "tylil"],
  shank: ["shank"],
};

// Map common handle slugs / names cleanly onto canonical roster keys
const ALIAS_TO_KEY = new Map();
for (const [key, aliases] of Object.entries(STREAMER_ALIASES)) {
  ALIAS_TO_KEY.set(key, key);
  for (const a of aliases) {
    ALIAS_TO_KEY.set(toKebab(a), key);
    ALIAS_TO_KEY.set(a.toLowerCase().replace(/[^a-z0-9]/g, ""), key);
  }
}

const STOPWORDS = new Set([
  "this",
  "that",
  "with",
  "from",
  "have",
  "just",
  "what",
  "when",
  "where",
  "which",
  "their",
  "there",
  "about",
  "after",
  "before",
  "being",
  "would",
  "could",
  "should",
  "into",
  "over",
  "stream",
  "streamer",
  "live",
  "video",
  "clip",
  "youtube",
  "twitch",
  "news",
  "breaking",
  "fans",
  "reacts",
  "online",
  "today",
  "watch",
]);

function getRosterEntries() {
  const rows = loadPermissions();
  const map = new Map();
  for (const row of rows) {
    const key = normalizeStreamerKey(row.Streamer_Name);
    if (!key) continue;
    const baseAliases = STREAMER_ALIASES[key] || [row.Streamer_Name.toLowerCase()];
    const handleClean = String(row.Channel_Handle_Or_URL || "")
      .replace(/^@/, "")
      .replace(/^https?:\/\/(www\.)?(twitch\.tv|youtube\.com|kick\.com)\//i, "")
      .split("/")[0]
      .trim()
      .toLowerCase();
    const aliases = new Set(baseAliases);
    if (handleClean && handleClean.length >= 4) {
      aliases.add(handleClean);
    }
    aliases.add(row.Streamer_Name.toLowerCase());
    map.set(key, Array.from(aliases));
  }
  for (const [key, aliases] of Object.entries(STREAMER_ALIASES)) {
    if (!map.has(key)) {
      map.set(key, aliases);
    }
  }
  return map;
}

export function normalizeStreamerKey(name) {
  const raw = String(name || "")
    .replace(/^@/, "")
    .trim();
  if (!raw) return "";
  const kebab = toKebab(raw);
  const compact = raw.toLowerCase().replace(/[^a-z0-9]/g, "");
  const direct = ALIAS_TO_KEY.get(kebab) || ALIAS_TO_KEY.get(compact);
  if (direct) return direct;
  const stripped = raw
    .replace(/\b(?:live|clips|vods|tv|official|shorts|highlights|extra|gaming|streams?)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (stripped && stripped.toLowerCase() !== raw.toLowerCase()) {
    const sKebab = toKebab(stripped);
    const sCompact = stripped.toLowerCase().replace(/[^a-z0-9]/g, "");
    const strippedHit = ALIAS_TO_KEY.get(sKebab) || ALIAS_TO_KEY.get(sCompact);
    if (strippedHit) return strippedHit;
  }
  return kebab;
}

export function isSameStreamer(nameA, nameB) {
  const a = normalizeStreamerKey(nameA);
  const b = normalizeStreamerKey(nameB);
  return Boolean(a && b && a === b);
}

export function filterStrictlyMatchingBroll(newsItem, clipCandidates = []) {
  const targets = new Set();
  if (newsItem?.streamerName) targets.add(normalizeStreamerKey(newsItem.streamerName));
  for (const m of newsItem?.matchedStreamers || []) {
    targets.add(normalizeStreamerKey(m));
  }
  targets.delete("");
  if (targets.size === 0) return [];

  return (clipCandidates || []).filter((clip) => {
    const clipKey = normalizeStreamerKey(clip?.streamerName || clip?.candidate?.streamerName || "");
    return Boolean(clipKey && targets.has(clipKey));
  });
}

export function findMentionedRosterStreamers(text) {
  const lower = String(text || "").toLowerCase();
  if (!lower) return [];
  const roster = getRosterEntries();
  const foundKeys = [];

  for (const [key, aliases] of roster.entries()) {
    // Avoid matching standalone common word "ray" or "speed" in arbitrary prose
    // unless distinct handle/full name, EXCEPT "ishowspeed" or "speed" (used cleanly for Speed)
    const hit = aliases.some((alias) => {
      if (alias === "ray" || alias === "nick" || alias === "speed") return false;
      const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      return new RegExp(`\\b${escaped}\\b`, "i").test(lower);
    });
    if (hit) foundKeys.push(key);
  }
  return foundKeys;
}

function extractMeaningfulKeywords(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !STOPWORDS.has(w));
}

export function validateDirectionAuthenticity({
  format = "clip",
  allowedStreamers = [],
  sourceText = "",
  direction = {},
}) {
  const reasons = [];
  const allowedKeys = new Set(
    allowedStreamers.map((s) => normalizeStreamerKey(s)).filter(Boolean)
  );
  // Also allow roster names mentioned inside channel names (e.g. "Kai Cenat Live") or source material
  for (const s of allowedStreamers) {
    for (const k of findMentionedRosterStreamers(s)) {
      allowedKeys.add(k);
    }
  }
  for (const k of findMentionedRosterStreamers(sourceText)) {
    allowedKeys.add(k);
  }

  const generatedFieldsText = [
    direction.youtubeTitle,
    direction.hookHeadline,
    direction.thumbKicker,
    direction.thumbHeadlineText,
    direction.introVoText,
    direction.bridgeVoText,
    direction.outroVoText,
    direction.newsScript,
  ]
    .filter(Boolean)
    .join(" ");

  const mentionedInOutput = findMentionedRosterStreamers(generatedFieldsText);
  const disallowedMentions = mentionedInOutput.filter((k) => !allowedKeys.has(k));
  if (disallowedMentions.length > 0) {
    reasons.push(
      `Generated text references unrelated streamer(s): ${disallowedMentions.join(", ")}`
    );
  }

  if (format === "comparison") {
    const distinctAllowed = Array.from(
      new Set(allowedStreamers.map((s) => normalizeStreamerKey(s)).filter(Boolean))
    );
    if (distinctAllowed.length < 2) {
      reasons.push("Comparison requires 2 distinct streamers");
    }
  }

  if (format === "news") {
    const primaryKey = normalizeStreamerKey(allowedStreamers[0]);
    const scriptText = String(direction.newsScript || "");
    const scriptMentions = findMentionedRosterStreamers(scriptText);
    const shortNameHit =
      allowedStreamers[0] &&
      new RegExp(
        `\\b${allowedStreamers[0].toLowerCase().split(/\s+/)[0].replace(/[^a-z0-9]/g, "")}\\b`,
        "i"
      ).test(scriptText);
    const primaryAliases = STREAMER_ALIASES[primaryKey] || [];
    const primaryAliasHit = primaryAliases.some((a) => {
      const escaped = a.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      return new RegExp(`\\b${escaped}\\b`, "i").test(scriptText);
    });
    if (primaryKey && !scriptMentions.includes(primaryKey) && !shortNameHit && !primaryAliasHit) {
      reasons.push(`News script failed to name ${allowedStreamers[0]}`);
    }

    const srcKeywords = new Set(extractMeaningfulKeywords(sourceText));
    const scriptKeywords = extractMeaningfulKeywords(scriptText);
    const overlap = scriptKeywords.filter((w) => srcKeywords.has(w));
    if (srcKeywords.size >= 3 && overlap.length < 2) {
      reasons.push("News script lacks keyword grounding in the real article headline/summary");
    }
  }

  return {
    ok: reasons.length === 0,
    reasons,
  };
}

export function assertJobAuthentic(job) {
  if (!job || !job.candidate) {
    throw new Error("Authenticity check failed: missing job candidate.");
  }

  if (job.format === "news") {
    const allowedTargets = new Set(
      [job.candidate.streamerName, ...(job.candidate.matchedStreamers || [])]
        .map((s) => normalizeStreamerKey(s))
        .filter(Boolean)
    );
    const brollNames = job.brollStreamers || [];
    if (brollNames.length === 0) {
      throw new Error(
        `Authenticity check blocked NEWS Short "${job.candidate.headline}": 0 matching footage clips for ${job.candidate.streamerName}.`
      );
    }
    for (const bgName of brollNames) {
      if (!allowedTargets.has(normalizeStreamerKey(bgName))) {
        throw new Error(
          `Authenticity check blocked mismatch: NEWS voiceover is for ${job.candidate.streamerName}, but footage belongs to ${bgName}.`
        );
      }
    }
  } else if (job.format === "comparison") {
    if (!job.secondaryCandidate) {
      throw new Error("Authenticity check failed: comparison missing second streamer.");
    }
    if (isSameStreamer(job.candidate.streamerName, job.secondaryCandidate.streamerName)) {
      throw new Error(
        `Authenticity check failed: comparison paired ${job.candidate.streamerName} with themselves.`
      );
    }
  } else if (job.format === "ranking") {
    const allowed = [
      job.candidate.streamerName,
      ...(job.rankingExtraCandidates || []).map((c) => c.streamerName),
    ].filter(Boolean);
    const dirCheck = validateDirectionAuthenticity({
      format: "clip",
      allowedStreamers: allowed,
      sourceText: `${job.candidate.title || ""} ${job.sourceTranscriptText || ""}`,
      direction: job.direction || {},
    });
    if (!dirCheck.ok) {
      throw new Error(`Authenticity check blocked RANKING: ${dirCheck.reasons.join("; ")}`);
    }
  } else if (job.format === "cartoon") {
    const allowed = [
      job.candidate.streamerName,
      job.secondaryCandidate?.streamerName,
      ...(job.secondaryCandidates || []).map((c) => c.streamerName),
    ].filter(Boolean);
    const dirCheck = validateDirectionAuthenticity({
      format: "clip",
      allowedStreamers: allowed,
      sourceText: `${job.candidate.title || ""} ${job.sourceTranscriptText || ""}`,
      direction: job.direction || {},
    });
    if (!dirCheck.ok) {
      throw new Error(`Authenticity check blocked CARTOON: ${dirCheck.reasons.join("; ")}`);
    }
  } else {
    const allowed = [job.candidate.streamerName];
    const dirCheck = validateDirectionAuthenticity({
      format: "clip",
      allowedStreamers: allowed,
      sourceText: `${job.candidate.title || ""} ${job.sourceTranscriptText || ""}`,
      direction: job.direction || {},
    });
    if (!dirCheck.ok) {
      throw new Error(`Authenticity check blocked CLIP: ${dirCheck.reasons.join("; ")}`);
    }
  }

  return true;
}
