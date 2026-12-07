export const VIRAL_POWER_WORDS = new Set([
  "NO",
  "BRO",
  "WHAT",
  "WAIT",
  "CRAZY",
  "INSANE",
  "WILD",
  "STOP",
  "WHOA",
  "CRASHED",
  "RAGE",
  "BROKE",
  "NEVER",
  "HELL",
  "GOD",
  "DEAD",
  "CLIP",
  "CAUGHT",
  "COOKED",
  "CHAT",
  "REAL",
  "VS",
  "BREAKING",
  "NEWS",
  "BANNED",
  "SHOCKING",
  "EXPOSED",
  "HISTORIC",
  "RECORD",
  "STUNNED",
  "URGENT",
  "MILLION",
  "BILLION",
  "TRILLION",
  "FIRST",
  "WON",
  "CHAMPION",
  "UPSET",
  "SCANDAL",
  "SECRET",
  "TRUTH",
  "WARNING",
  "OUTRAGE",
  "FINALLY",
  "MASSIVE",
  "UNBELIEVABLE",
  "CHAOS",
  "VICTORY",
  "DEFEAT",
  "CONFIRMED",
  "EMERGENCY",
  "VIRAL",
  "LEGEND",
  "SHOCKER",
  "NOW",
]);

export const CATEGORY_META = {
  world: {
    id: "world",
    label: "WORLD",
    displayName: "World News",
    primary: "#EF4444",
    accent: "#FACC15",
    bgTint: "#111827",
    youtubeCategoryId: "25",
    defaultVoice: "bm_george",
    edgeVoice: "en-GB-RyanNeural",
    hashtags: ["#worldnews", "#breakingnews", "#globalnews", "#newsupdate", "#dailynews"],
  },
  sports: {
    id: "sports",
    label: "SPORTS",
    displayName: "Sports",
    primary: "#10B981",
    accent: "#FACC15",
    bgTint: "#06281E",
    youtubeCategoryId: "17",
    defaultVoice: "am_michael",
    edgeVoice: "en-US-GuyNeural",
    hashtags: ["#sportsnews", "#highlights", "#sportsshorts", "#athlete", "#breaking"],
  },
  entertainment: {
    id: "entertainment",
    label: "ENTERTAINMENT",
    displayName: "Entertainment",
    primary: "#EC4899",
    accent: "#FACC15",
    bgTint: "#280B24",
    youtubeCategoryId: "24",
    defaultVoice: "af_heart",
    edgeVoice: "en-US-JennyNeural",
    hashtags: ["#celebritynews", "#popculture", "#entertainment", "#musicnews", "#celeb"],
  },
  politics: {
    id: "politics",
    label: "POLITICS",
    displayName: "Politics",
    primary: "#3B82F6",
    accent: "#FACC15",
    bgTint: "#0B1B36",
    youtubeCategoryId: "25",
    defaultVoice: "am_adam",
    edgeVoice: "en-US-AndrewNeural",
    hashtags: ["#politics", "#worldpolitics", "#breakingnews", "#government", "#headlines"],
  },
  tech: {
    id: "tech",
    label: "TECH & VIRAL",
    displayName: "Tech & Viral",
    primary: "#8B5CF6",
    accent: "#38BDF8",
    bgTint: "#191030",
    youtubeCategoryId: "28",
    defaultVoice: "am_michael",
    edgeVoice: "en-US-GuyNeural",
    hashtags: ["#technews", "#ainews", "#innovation", "#future", "#trendingnow"],
  },
  genz: {
    id: "genz",
    label: "GEN Z · CULTURE",
    displayName: "Gen Z & Hip-Hop",
    primary: "#F59E0B",
    accent: "#FACC15",
    bgTint: "#1C1406",
    youtubeCategoryId: "24",
    defaultVoice: "am_michael",
    edgeVoice: "en-US-AndrewNeural",
    hashtags: ["#hiphopnews", "#rapnews", "#genznews", "#popculture", "#musicnews"],
  },
  campus: {
    id: "campus",
    label: "CAMPUS · SCHOOLS",
    displayName: "Schools & Campus",
    primary: "#06B6D4",
    accent: "#FACC15",
    bgTint: "#071E26",
    youtubeCategoryId: "25",
    defaultVoice: "af_heart",
    edgeVoice: "en-US-JennyNeural",
    hashtags: ["#campusnews", "#schoolnews", "#collegelife", "#studentnews", "#genz"],
  },
};

export const VALID_NEWS_REGIONS = new Set([
  "global",
  "us",
  "uk",
  "europe",
  "africa",
  "middle-east",
]);

export function normalizeNewsRegion(raw) {
  const s = String(raw || "").trim().toLowerCase();
  if (s === "usa" || s === "america" || s === "united states") return "us";
  if (s === "britain" || s === "united kingdom" || s === "england") return "uk";
  if (s === "eu") return "europe";
  if (s === "middle east" || s === "middleeast" || s === "mena") return "middle-east";
  return VALID_NEWS_REGIONS.has(s) ? s : "global";
}

export function normalizeNewsCategory(raw) {
  const s = String(raw || "").trim().toLowerCase();
  if (
    s.includes("genz") ||
    s.includes("gen z") ||
    s.includes("rap") ||
    s.includes("hiphop") ||
    s.includes("hip-hop") ||
    s.includes("culture") ||
    s.includes("musician")
  ) {
    return "genz";
  }
  if (
    s.includes("campus") ||
    s.includes("school") ||
    s.includes("college") ||
    s.includes("student") ||
    s.includes("university") ||
    s.includes("ncaa")
  ) {
    return "campus";
  }
  if (s.includes("sport") || s.includes("nba") || s.includes("nfl") || s.includes("football") || s.includes("soccer") || s.includes("ufc") || s.includes("f1")) {
    return "sports";
  }
  if (s.includes("entertain") || s.includes("music") || s.includes("celeb") || s.includes("movie") || s.includes("film") || s.includes("showbiz") || s.includes("creator")) {
    return "entertainment";
  }
  if (s.includes("politic") || s.includes("election") || s.includes("congress") || s.includes("parliament") || s.includes("president") || s.includes("government")) {
    return "politics";
  }
  if (s.includes("tech") || s.includes("ai") || s.includes("science") || s.includes("space")) {
    return "tech";
  }
  return "world";
}

function toHashtagToken(raw) {
  const cleaned = String(raw || "")
    .replace(/['’]s\b/gi, "")
    .replace(/[^a-zA-Z0-9\s]/g, " ")
    .trim();
  if (!cleaned) return "";
  const compact = cleaned
    .split(/\s+/)
    .slice(0, 3)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join("");
  if (compact.length < 2 || compact.length > 26) return "";
  return `#${compact}`;
}

/**
 * Generates high-reach viral hashtags and YouTube SEO tags combining named entities,
 * category tags, and evergreen Shorts discovery tags.
 */
export function buildViralHashtagsAndTags({
  category = "world",
  entities = [],
  headline = "",
  baseTags = [],
} = {}) {
  const cat = CATEGORY_META[normalizeNewsCategory(category)] || CATEGORY_META.world;
  const tagSet = new Set(["#shorts", "#viral", "#trending"]);

  for (const h of cat.hashtags) {
    tagSet.add(h.toLowerCase());
  }

  for (const ent of entities || []) {
    const name = typeof ent === "string" ? ent : ent?.name;
    const h = toHashtagToken(name);
    if (h) tagSet.add(h);
  }

  const extraKeywords = String(headline || "")
    .match(/\b[A-Z][a-z]{3,14}(?:\s+[A-Z][a-z]{3,14})?\b/g) || [];
  for (const kw of extraKeywords.slice(0, 4)) {
    const h = toHashtagToken(kw);
    if (h && !["Breaking", "Report", "Watch", "Today"].includes(h.slice(1))) {
      tagSet.add(h);
    }
  }

  tagSet.add("#fyp");
  tagSet.add("#news");

  const hashtagsArray = Array.from(tagSet).slice(0, 12);
  const hashtagsLine = hashtagsArray.join(" ");

  const youtubeTagSet = new Set([
    "shorts",
    "viral",
    "trending",
    "breaking news",
    cat.displayName.toLowerCase(),
    "daily news",
    "qab",
  ]);
  for (const ent of entities || []) {
    const name = String(typeof ent === "string" ? ent : ent?.name || "").trim();
    if (name.length >= 2) youtubeTagSet.add(name);
  }
  for (const t of baseTags || []) {
    const clean = String(t || "").replace(/^#/, "").trim();
    if (clean.length >= 2) youtubeTagSet.add(clean);
  }
  for (const h of hashtagsArray) {
    youtubeTagSet.add(h.replace(/^#/, ""));
  }

  return {
    hashtagsLine,
    hashtagsArray,
    youtubeTags: Array.from(youtubeTagSet).slice(0, 20),
    youtubeCategoryId: cat.youtubeCategoryId,
  };
}

const NUMBER_OR_STAT_RE = /^[$£€]?\d[\d.,]*[%KMBT+]?$/i;

/**
 * Enriches timed word tokens with high-retention emphasis flags (`volt` / `crimson`)
 * on named people, numbers/stats, exclamation words, and viral power words.
 */
export function enrichCaptionWordEmphasis(words = [], extraHighlights = []) {
  const extraSet = new Set(
    (extraHighlights || [])
      .map((w) => String(w || "").replace(/[^A-Z0-9]/gi, "").toUpperCase())
      .filter((w) => w.length >= 2)
  );
  return (words || []).map((w, idx) => {
    const raw = String(w.text || "").trim();
    const upperClean = raw.replace(/[^A-Z0-9]/gi, "").toUpperCase();
    let emphasis = w.emphasis || "normal";
    if (
      NUMBER_OR_STAT_RE.test(raw.replace(/[.,!?]+$/, "")) ||
      raw.includes("!") ||
      extraSet.has(upperClean) ||
      VIRAL_POWER_WORDS.has(upperClean)
    ) {
      emphasis = idx % 4 === 1 && VIRAL_POWER_WORDS.has(upperClean) ? "crimson" : "volt";
    }
    return {
      ...w,
      text: raw.toUpperCase(),
      emphasis,
    };
  });
}
