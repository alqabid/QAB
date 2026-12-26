/**
 * Zero-cost Trending 3-5 Minute Long-Form Topic Discovery Engine.
 * Pulls live signals from Google News RSS, Wikipedia Featured/Most-Read API,
 * and Reddit public RSS (zero paid APIs, zero keys required).
 *
 * Parity twin: kept identical between automation/scripts/lib/trending-topics.mjs
 * and docs/api/_trending-topics.js.
 */

export const TRENDING_VIDEO_CATEGORIES = [
  { id: "all", label: "All Trending", rssQuery: "trending technology business world entertainment" },
  { id: "tech", label: "Tech & AI", rssQuery: "artificial intelligence tech launch chip startup" },
  { id: "business", label: "Business", rssQuery: "market economy billion company merger scandal" },
  { id: "world", label: "World", rssQuery: "global breaking investigation policy summit" },
  { id: "entertainment", label: "Culture", rssQuery: "movie music viral creator streaming tour" },
  { id: "sports", label: "Sports", rssQuery: "championship nba nfl football ufc record" },
  { id: "science", label: "Science", rssQuery: "space nasa discovery breakthrough medicine climate" },
];

const GOOGLE_RSS_FEEDS = {
  all: "https://news.google.com/rss?hl=en-US&gl=US&ceid=US:en",
  tech: "https://news.google.com/rss/headlines/section/topic/TECHNOLOGY?hl=en-US&gl=US&ceid=US:en",
  business: "https://news.google.com/rss/headlines/section/topic/BUSINESS?hl=en-US&gl=US&ceid=US:en",
  world: "https://news.google.com/rss/headlines/section/topic/WORLD?hl=en-US&gl=US&ceid=US:en",
  entertainment: "https://news.google.com/rss/headlines/section/topic/ENTERTAINMENT?hl=en-US&gl=US&ceid=US:en",
  sports: "https://news.google.com/rss/headlines/section/topic/SPORTS?hl=en-US&gl=US&ceid=US:en",
  science: "https://news.google.com/rss/headlines/section/topic/SCIENCE?hl=en-US&gl=US&ceid=US:en",
};

const REDDIT_FEEDS = {
  all: "https://www.reddit.com/r/technology+worldnews+todayilearned/top/.rss?t=day",
  tech: "https://www.reddit.com/r/technology+artificial/top/.rss?t=day",
  business: "https://www.reddit.com/r/economics+business/top/.rss?t=day",
  world: "https://www.reddit.com/r/worldnews/top/.rss?t=day",
  entertainment: "https://www.reddit.com/r/movies+music+popculturechat/top/.rss?t=day",
  sports: "https://www.reddit.com/r/sports/top/.rss?t=day",
  science: "https://www.reddit.com/r/science+space/top/.rss?t=day",
};

function decodeHtmlEntities(str = "") {
  return String(str || "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizeTrendingTopicKey(title = "") {
  return String(title || "")
    .toLowerCase()
    .replace(/\s*-\s*[a-z0-9 .,'&]{2,36}$/i, "")
    .replace(/\b(live updates?|breaking news?|watch live|highlights?|full video|podcast)\b/gi, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .slice(0, 10)
    .join(" ");
}

function inferStyleForTopic(title = "", category = "all") {
  const hay = `${title} ${category}`.toLowerCase();
  if (/\b(ai|chip|gpu|nvidia|apple|openai|google|robot|space|nasa|spacex|crypto|bitcoin|cyber|hack|tech)\b/.test(hay)) {
    return "tech-blueprint";
  }
  if (/\b(economy|inflation|bank|market|stock|billion|tariff|crash|money|finance|science|climate|energy|health|why|how)\b/.test(hay)) {
    return "animated-explainer";
  }
  if (/\b(arrest|fraud|scandal|lawsuit|trial|secret|mystery|collapse|empire|investigation|missing|war)\b/.test(hay)) {
    return "noir-chronicle";
  }
  if (/\b(music|album|movie|viral|meme|tiktok|youtube|streamer|gaming|esports|tour|celebrity)\b/.test(hay)) {
    return "stylized-cartoon";
  }
  if (category === "business" || category === "world" || category === "sports") {
    return "kinetic-editorial";
  }
  return "cinematic-hybrid";
}

function inferToneForTopic(title = "", category = "all") {
  const hay = `${title} ${category}`.toLowerCase();
  if (/\b(ai|chip|nvidia|openai|apple|space|nasa|spacex|robot|tech)\b/.test(hay)) return "tech-empire";
  if (/\b(crash|collapse|scandal|fraud|loss|bankrupt|fall|ban)\b/.test(hay)) return "rise-and-fall";
  if (/\b(secret|lawsuit|trial|arrest|mystery|investigation|leak)\b/.test(hay)) return "investigative";
  return "prestige";
}

function inferDurationMinutes(score = 0, title = "") {
  const len = String(title || "").length;
  if (score >= 82 || len >= 68) return 5;
  if (score >= 66) return 4;
  return 3;
}

/**
 * Scores a candidate headline for 3-5 minute explanatory/documentary long-form fit.
 * Filters out thin clickbait, live scores, coupon spam, and overly short headlines.
 */
export function scoreLongFormTrendWorthiness(item = {}) {
  const rawTitle = String(item?.title || "").trim();
  if (rawTitle.length < 18 || rawTitle.length > 180) return 0;

  const low = rawTitle.toLowerCase();
  // Hard reject low-value live tickers, deals, horoscopes, weather alerts
  if (
    /\b(deal of the day|discount code|coupon|promo code|horoscope|wordle|connections hints?|live score|box score|odds and picks|where to watch|weather forecast)\b/.test(
      low
    )
  ) {
    return 0;
  }

  let score = 46;
  // Strong explanatory/narrative hooks ideal for 3-5 min essays
  if (/\b(why|how|rise|fall|collapse|inside|behind|history|explained|battle|future|secret|crisis|shift|ban|verdict|launch)\b/.test(low)) {
    score += 18;
  }
  // Numbers/scale make killer animated data overlays
  if (/(\$\d|\d+\s?(?:billion|million|trillion|%|percent)|\b20\d{2}\b)/i.test(rawTitle)) {
    score += 14;
  }
  // High-curiosity entity domains
  if (/\b(ai|openai|google|apple|meta|nvidia|tesla|spacex|nasa|microsoft|amazon|bitcoin|crypto|youtube|tiktok|netflix|fifa|nba|nfl|ufc|fed|bank)\b/.test(low)) {
    score += 12;
  }
  // Source reliability bonus
  const src = String(item?.source || "").toLowerCase();
  if (/reuters|ap news|associated press|bbc|bloomberg|financial times|the verge|techcrunch|wired|ars technica|nature|wikipedia|cnbc|npr|guardian/.test(src)) {
    score += 10;
  }
  if (item?.origin === "wikipedia-mostread") score += 8;
  if (item?.origin === "reddit") score += 5;

  // Prefer crisp titles with 5-16 words
  const wc = rawTitle.split(/\s+/).length;
  if (wc >= 6 && wc <= 15) score += 6;
  else if (wc < 4) score -= 12;

  return Math.max(0, Math.min(100, Math.round(score)));
}

function cleanHeadline(raw = "") {
  return decodeHtmlEntities(raw)
    .replace(/\s+-\s+[^-]{2,38}$/, "")
    .replace(/\s+\|\s+[^|]{2,38}$/, "")
    .trim();
}

function parseRssItems(xml = "", { origin = "rss", category = "all", defaultSource = "News" } = {}) {
  const out = [];
  const itemBlocks = String(xml || "").match(/<item[\s\S]*?<\/item>/gi) || [];
  for (const block of itemBlocks) {
    const titleMatch = block.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const linkMatch = block.match(/<link[^>]*>([\s\S]*?)<\/link>/i);
    const sourceMatch = block.match(/<source[^>]*>([\s\S]*?)<\/source>/i);
    const pubMatch = block.match(/<pubDate[^>]*>([\s\S]*?)<\/pubDate>/i);
    const descMatch = block.match(/<description[^>]*>([\s\S]*?)<\/description>/i);
    const rawTitle = decodeHtmlEntities(titleMatch?.[1] || "");
    const title = cleanHeadline(rawTitle);
    const url = decodeHtmlEntities(linkMatch?.[1] || "");
    if (!title || !/^https?:\/\//i.test(url)) continue;
    out.push({
      title,
      url,
      source: decodeHtmlEntities(sourceMatch?.[1] || defaultSource) || defaultSource,
      publishedAt: pubMatch?.[1] ? new Date(pubMatch[1]).toISOString() : new Date().toISOString(),
      summary: decodeHtmlEntities(descMatch?.[1] || "").slice(0, 240),
      category,
      origin,
    });
  }
  // Atom feed support (Reddit .rss uses <entry>)
  if (out.length === 0) {
    const entries = String(xml || "").match(/<entry[\s\S]*?<\/entry>/gi) || [];
    for (const block of entries) {
      const titleMatch = block.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
      const linkMatch = block.match(/<link[^>]+href="([^"]+)"/i);
      const updMatch = block.match(/<updated[^>]*>([\s\S]*?)<\/updated>/i);
      const title = cleanHeadline(decodeHtmlEntities(titleMatch?.[1] || ""));
      const url = decodeHtmlEntities(linkMatch?.[1] || "");
      if (!title || !/^https?:\/\//i.test(url)) continue;
      out.push({
        title,
        url,
        source: defaultSource,
        publishedAt: updMatch?.[1] ? new Date(updMatch[1]).toISOString() : new Date().toISOString(),
        summary: "",
        category,
        origin,
      });
    }
  }
  return out;
}

async function fetchTextWithTimeout(url, timeoutMs = 8000, headers = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: {
        "User-Agent": "QABStudioTrendScout/1.0 (https://github.com/alqabid/QAB)",
        Accept: "application/rss+xml, application/xml, application/json, text/xml;q=0.9, */*;q=0.8",
        ...headers,
      },
    });
    if (!res.ok) return "";
    return await res.text();
  } catch {
    return "";
  } finally {
    clearTimeout(timer);
  }
}

async function fetchWikipediaMostRead(timeoutMs = 7000) {
  const d = new Date(Date.now() - 24 * 3600 * 1000);
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(d.getUTCDate()).padStart(2, "0");
  const url = `https://en.wikipedia.org/api/rest_v1/feed/featured/${yyyy}/${mm}/${dd}`;
  const raw = await fetchTextWithTimeout(url, timeoutMs, { Accept: "application/json" });
  if (!raw) return [];
  try {
    const data = JSON.parse(raw);
    const articles = Array.isArray(data?.mostread?.articles) ? data.mostread.articles : [];
    return articles
      .filter((a) => {
        const t = String(a?.normalizedtitle || a?.title || "");
        if (!t || /^(Main Page|Special:|Deaths in \d|List of )/i.test(t)) return false;
        if (/\b(filmography|discography|bibliography|videography|season \d+|episode list)\b/i.test(t)) return false;
        return Number(a?.views || 0) >= 80_000;
      })
      .slice(0, 8)
      .map((a) => {
        const name = String(a.normalizedtitle || a.title || "").replace(/_/g, " ").trim();
        const desc = String(a.description || a.extract || "").slice(0, 180).trim();
        return {
          title: `${name}: ${desc || "The Full Story"}`.slice(0, 110),
          topic: name,
          url: a?.content_urls?.desktop?.page || `https://en.wikipedia.org/wiki/${encodeURIComponent(name)}`,
          source: "Wikipedia Trending",
          publishedAt: new Date().toISOString(),
          summary: desc,
          category: "world",
          origin: "wikipedia-mostread",
          views: Number(a.views || 0),
        };
      });
  } catch {
    return [];
  }
}

function makeStableId(key = "", idx = 0) {
  let hash = 2166136261;
  const s = `${key}:${idx}`;
  for (let i = 0; i < s.length; i++) {
    hash ^= s.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `trend_${(hash >>> 0).toString(36)}`;
}

/**
 * Discovers, deduplicates, scores, and enriches trending 3-5 minute video topics
 * from free public RSS/API sources with zero API keys required.
 */
export async function discoverTrendingLongFormTopics({
  category = "all",
  query = "",
  limit = 10,
  excludeKeys = [],
} = {}) {
  const cat = String(category || "all").trim().toLowerCase();
  const safeCat = GOOGLE_RSS_FEEDS[cat] ? cat : "all";
  const maxItems = Math.max(3, Math.min(20, Number(limit) || 10));
  const excluded = new Set(
    (Array.isArray(excludeKeys) ? excludeKeys : []).map((k) => normalizeTrendingTopicKey(k)).filter(Boolean)
  );

  const rssUrl = query
    ? `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=en-US&gl=US&ceid=US:en`
    : GOOGLE_RSS_FEEDS[safeCat];
  const redditUrl = query ? "" : REDDIT_FEEDS[safeCat];

  const [googleXml, redditXml, wikiItems] = await Promise.all([
    fetchTextWithTimeout(rssUrl, 8500),
    redditUrl ? fetchTextWithTimeout(redditUrl, 7500) : Promise.resolve(""),
    !query && (safeCat === "all" || safeCat === "world" || safeCat === "entertainment")
      ? fetchWikipediaMostRead(7500)
      : Promise.resolve([]),
  ]);

  const rawCandidates = [
    ...parseRssItems(googleXml, { origin: "google-news", category: safeCat, defaultSource: "Google News" }).slice(0, 24),
    ...parseRssItems(redditXml, { origin: "reddit", category: safeCat, defaultSource: "Reddit Trending" }).slice(0, 12),
    ...wikiItems,
  ];

  const seenKeys = new Set();
  const ranked = [];

  for (const cand of rawCandidates) {
    const key = normalizeTrendingTopicKey(cand.topic || cand.title);
    if (!key || seenKeys.has(key) || excluded.has(key)) continue;
    const score = scoreLongFormTrendWorthiness(cand);
    if (score < 42) continue;
    seenKeys.add(key);

    const visualStyle = inferStyleForTopic(cand.title, safeCat);
    const tone = inferToneForTopic(cand.title, safeCat);
    const durationMinutes = inferDurationMinutes(score, cand.title);
    const isAnimated = visualStyle !== "cinematic-hybrid" && visualStyle !== "noir-chronicle";

    ranked.push({
      id: makeStableId(key, ranked.length),
      key,
      title: cand.title.slice(0, 110),
      topic: (cand.topic || cand.title).slice(0, 96),
      summary: cand.summary || `Trending ${safeCat} story sourced from ${cand.source}.`,
      source: cand.source,
      origin: cand.origin,
      url: cand.url,
      category: cand.category || safeCat,
      publishedAt: cand.publishedAt,
      score,
      durationMinutes,
      visualStyle,
      tone,
      modeBadge: isAnimated ? "Animated + Clips" : "Cinema Hybrid",
    });
  }

  ranked.sort((a, b) => b.score - a.score);
  // Balance source diversity so Wikipedia Most-Read enriches without crowding out breaking news
  const wikiCap = Math.max(2, Math.floor(maxItems * 0.35));
  const picked = [];
  const deferred = [];
  let wikiUsed = 0;
  for (const item of ranked) {
    if (item.origin === "wikipedia-mostread") {
      if (wikiUsed >= wikiCap) {
        deferred.push(item);
        continue;
      }
      wikiUsed++;
    }
    picked.push(item);
    if (picked.length >= maxItems) break;
  }
  const items = [...picked, ...deferred].slice(0, maxItems);

  return {
    category: safeCat,
    query: String(query || "").trim(),
    fetchedAt: new Date().toISOString(),
    sourcesChecked: [
      googleXml ? "Google News RSS" : null,
      redditXml ? "Reddit Public RSS" : null,
      wikiItems.length ? "Wikipedia Most-Read" : null,
    ].filter(Boolean),
    items,
  };
}
