const REGION_TREND_SLUGS = {
  global: ["united-states", "united-kingdom", "nigeria"],
  us: ["united-states"],
  uk: ["united-kingdom"],
  africa: ["nigeria", "south-africa", "ghana", "kenya"],
  europe: ["united-kingdom", "france", "germany"],
  "middle-east": ["united-arab-emirates", "saudi-arabia"],
};

const REGION_LOCALE_PARAMS = {
  global: "hl=en-US&gl=US&ceid=US:en",
  us: "hl=en-US&gl=US&ceid=US:en",
  uk: "hl=en-GB&gl=GB&ceid=GB:en",
  africa: "hl=en-NG&gl=NG&ceid=NG:en",
  europe: "hl=en-GB&gl=GB&ceid=GB:en",
  "middle-east": "hl=en-US&gl=US&ceid=US:en",
};

const TREND_SPAM_RE =
  /\b(happy\s*birthday|good\s*morning|good\s*night|friday\s*feeling|throwback\s*thursday|tbt|follow\s*back|giveaway|promo\s*code|discount|road\s*trip\s*ready|wild\s*wings|talk\s*masta|dialdirect|ott4me|monday\s*motivation|wisdom\s*wednesday|sunday\s*service)\b/i;

const DAY_ONLY_RE =
  /^(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|today|tonight|morning|weekend|number\s+\d+|\d+)$/i;

function decodeHtmlEntities(raw = "") {
  return String(raw || "")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .trim();
}

/**
 * Cleans an X (Twitter) trending topic or hashtag into a searchable news query,
 * rejecting promo hashtags, greetings, and non-Latin-only scripts.
 */
export function cleanXTrendTopic(raw = "") {
  const rawTrend = decodeHtmlEntities(raw).replace(/\s+/g, " ").trim();
  if (!rawTrend || rawTrend.length < 3 || rawTrend.length > 60) return null;

  // Must contain Latin letters to match English news feeds reliably
  if (!/[A-Za-z]{3,}/.test(rawTrend)) return null;

  const isHash = rawTrend.startsWith("#");
  let body = rawTrend.replace(/^#+/, "").trim();

  // Split CamelCase / PascalCase hashtags and underscores into natural words
  body = body
    .replace(/_/g, " ")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .replace(/\s+/g, " ")
    .trim();

  if (!body || body.length < 4) return null;
  if (TREND_SPAM_RE.test(body)) return null;
  if (DAY_ONLY_RE.test(body)) return null;

  const words = body.split(/\s+/).filter(Boolean);
  if (!isHash && words.length === 1 && body.length < 5) return null;
  if (words.every((w) => /^\d+$/.test(w))) return null;

  // Filter obvious ad/promo glued hashtags like GloTalkMasta or LoveDialdirect (no spaces and low vowel/word structure isn't news)
  if (/^(?:love|buy|win|shop|free|best|new)\s+[a-z0-9]+$/i.test(body) && isHash) {
    return null;
  }

  return {
    rawTrend,
    searchQuery: body,
  };
}

/**
 * Fetches real live trending topics on X (Twitter) by region from getdaytrends.com.
 */
export async function fetchLiveXTrends(region = "global", { limit = 6, timeoutMs = 7000 } = {}) {
  const normRegion = String(region || "global").toLowerCase();
  const slugs = REGION_TREND_SLUGS[normRegion] || REGION_TREND_SLUGS.global;

  const jobs = slugs.map(async (slug) => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), Math.max(2500, Number(timeoutMs) || 7000));
    try {
      const res = await fetch(`https://getdaytrends.com/${slug}/`, {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
          "Accept-Language": "en-US,en;q=0.9",
        },
        signal: ctrl.signal,
      });
      if (!res.ok) return [];
      const html = await res.text();
      const hits = [];
      for (const m of html.matchAll(/<td class="main"><a[^>]*>([^<]+)</gi)) {
        const cleaned = cleanXTrendTopic(m[1]);
        if (cleaned) {
          hits.push({ ...cleaned, region: normRegion, countrySlug: slug });
        }
        if (hits.length >= 10) break;
      }
      return hits;
    } catch {
      return [];
    } finally {
      clearTimeout(timer);
    }
  });

  const lists = await Promise.all(jobs);
  const out = [];
  const seen = new Set();

  // Interleave across countries for balanced global / regional X coverage
  let round = 0;
  while (out.length < limit && round < 10) {
    let addedInRound = false;
    for (const list of lists) {
      if (out.length >= limit) break;
      const item = list[round];
      if (!item) continue;
      addedInRound = true;
      const key = item.searchQuery.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(item);
    }
    if (!addedInRound) break;
    round++;
  }

  return out;
}

/**
 * Builds Google News RSS feed entries sourced from live X (Twitter) trends
 * plus a regional viral-on-X news query feed.
 */
export async function buildXNewsFeedSpecs(region = "global", category = "all") {
  const normRegion = String(region || "global").toLowerCase();
  const normCat = category && category !== "all" ? category : "world";
  const locale = REGION_LOCALE_PARAMS[normRegion] || REGION_LOCALE_PARAMS.global;

  const liveTrends = await fetchLiveXTrends(normRegion, { limit: 4 }).catch(() => []);
  const specs = [];

  for (const t of liveTrends) {
    specs.push({
      name: `X Trending · ${t.rawTrend}`,
      url: `https://news.google.com/rss/search?q=${encodeURIComponent(
        `"${t.searchQuery}"`
      )}+when:1d&${locale}`,
      feedCategory: normCat,
      feedRegion: normRegion,
      isXTrend: true,
      xTrendTopic: t.rawTrend,
    });
  }

  const regionalHint =
    normRegion === "africa"
      ? `+(Nigeria+OR+Ghana+OR+Kenya+OR+"South+Africa"+OR+Africa)`
      : normRegion === "uk"
        ? `+(UK+OR+Britain+OR+London)`
        : normRegion === "europe"
          ? `+(Europe+OR+France+OR+Germany+OR+Spain)`
          : normRegion === "middle-east"
            ? `+("Middle+East"+OR+Dubai+OR+UAE+OR+Saudi)`
            : "";

  specs.push({
    name: "X (Twitter) Viral News",
    url: `https://news.google.com/rss/search?q=(%22trending+on+X%22+OR+%22viral+on+X%22+OR+%22on+X,+formerly+Twitter%22+OR+%22posted+on+X%22)${regionalHint}+when:1d&${locale}`,
    feedCategory: normCat,
    feedRegion: normRegion,
    isXTrend: true,
    xTrendTopic: "Viral on X",
  });

  const nicheTerms =
    normCat === "sports"
      ? `(athlete+OR+football+OR+NBA+OR+NFL+OR+soccer+OR+UFC)`
      : normCat === "tech"
        ? `(AI+OR+OpenAI+OR+Apple+OR+Tesla+OR+Nvidia+OR+gaming)`
        : normCat === "politics"
          ? `(president+OR+election+OR+minister+OR+government+OR+summit)`
          : `(Afrobeats+OR+hip-hop+OR+rapper+OR+celebrity+OR+singer+OR+movie+OR+streamer)`;

  specs.push({
    name: "X (Twitter) Culture & Videos",
    url: `https://news.google.com/rss/search?q=(%22video+posted+on+X%22+OR+%22shared+on+X%22+OR+%22reacts+on+X%22+OR+%22sparks+debate+on+X%22)+${nicheTerms}${regionalHint}+when:1d&${locale}`,
    feedCategory: normCat,
    feedRegion: normRegion,
    isXTrend: true,
    xTrendTopic: "Trending on X",
  });

  return specs;
}
