import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { renderMedia, selectComposition } from "@remotion/renderer";
import {
  PATHS,
  ffmpegPath,
  loadProcessedClips,
  probeMedia,
  runCommand,
  toKebab,
  tokens,
} from "./lib/env.mjs";
import { synthesizeSpeechToMp3 } from "./lib/tts.mjs";
import { generateFreeLlmJson } from "./lib/free-llm.mjs";
import {
  CATEGORY_META,
  buildViralHashtagsAndTags,
  enrichCaptionWordEmphasis,
  normalizeNewsCategory,
  normalizeNewsRegion,
} from "./lib/viral-meta.mjs";
import { transcribeClip } from "./transcribe.mjs";
import { downloadClipToPath, downloadNewsVideoClip, queryYtDlpPlaylist } from "./scout.mjs";
import { buildCaptionPages } from "./direct.mjs";
import { getBundleUrl } from "./render-short.mjs";
import { checkYouTubeAuthFiles, uploadShortToYouTube } from "./upload-youtube.mjs";

const NEWS_QUEUE_PATH = path.join(PATHS.root || PATHS.workspace, "_queue", "news.json");
const FPS = 30;

const FEED_SOURCES = {
  world: [
    { name: "Google Trends US", url: "https://trends.google.com/trending/rss?geo=US" },
    { name: "Sky News World", url: "https://feeds.skynews.com/feeds/rss/world.xml" },
    { name: "BBC World", url: "https://feeds.bbci.co.uk/news/world/rss.xml" },
    {
      name: "Google News World",
      url: "https://news.google.com/rss/headlines/section/topic/WORLD?hl=en-US&gl=US&ceid=US:en",
    },
  ],
  sports: [
    { name: "Sky News Sports", url: "https://feeds.skynews.com/feeds/rss/sports.xml" },
    { name: "BBC Sport", url: "https://feeds.bbci.co.uk/sport/rss.xml" },
    { name: "ESPN Top News", url: "https://www.espn.com/espn/rss/news" },
    {
      name: "Google News Sports",
      url: "https://news.google.com/rss/headlines/section/topic/SPORTS?hl=en-US&gl=US&ceid=US:en",
    },
  ],
  entertainment: [
    { name: "Sky News Entertainment", url: "https://feeds.skynews.com/feeds/rss/entertainment.xml" },
    {
      name: "BBC Entertainment",
      url: "https://feeds.bbci.co.uk/news/entertainment_and_arts/rss.xml",
    },
    {
      name: "Google News Entertainment",
      url: "https://news.google.com/rss/headlines/section/topic/ENTERTAINMENT?hl=en-US&gl=US&ceid=US:en",
    },
  ],
  politics: [
    { name: "Sky News Politics", url: "https://feeds.skynews.com/feeds/rss/politics.xml" },
    { name: "BBC Politics", url: "https://feeds.bbci.co.uk/news/politics/rss.xml" },
    {
      name: "Google News Politics",
      url: "https://news.google.com/rss/search?q=global+politics+OR+election+OR+summit+when:2d&hl=en-US&gl=US&ceid=US:en",
    },
  ],
  tech: [
    { name: "Sky News Tech", url: "https://feeds.skynews.com/feeds/rss/technology.xml" },
    { name: "BBC Technology", url: "https://feeds.bbci.co.uk/news/technology/rss.xml" },
    {
      name: "Google News Tech",
      url: "https://news.google.com/rss/headlines/section/topic/TECHNOLOGY?hl=en-US&gl=US&ceid=US:en",
    },
  ],
  genz: [
    {
      name: "Google News Rap & Culture",
      url: "https://news.google.com/rss/search?q=(rapper+OR+hip-hop+OR+Drake+OR+Kendrick+OR+Travis+Scott+OR+Playboi+Carti+OR+Billboard+OR+musician+OR+NBA+OR+NFL)+when:2d&hl=en-US&gl=US&ceid=US:en",
    },
    { name: "XXL Mag", url: "https://www.xxlmag.com/feed/" },
    {
      name: "Google News Music & Athletes",
      url: "https://news.google.com/rss/search?q=(Afrobeats+OR+UK+rap+OR+Central+Cee+OR+Burna+Boy+OR+Tyla+OR+NBA+player+OR+athlete)+news+when:2d&hl=en-US&gl=US&ceid=US:en",
    },
  ],
  campus: [
    {
      name: "Google News Campus US",
      url: "https://news.google.com/rss/search?q=(university+OR+college+OR+high+school+OR+students+OR+campus+OR+NCAA)+news+when:2d&hl=en-US&gl=US&ceid=US:en",
    },
    {
      name: "Google News Campus UK & World",
      url: "https://news.google.com/rss/search?q=(students+OR+university+campus+OR+school)+UK+OR+Europe+OR+Africa+when:2d&hl=en-GB&gl=GB&ceid=GB:en",
    },
  ],
};

const REGION_FEEDS = {
  us: [
    { name: "Google Trends US", url: "https://trends.google.com/trending/rss?geo=US" },
    {
      name: "Google News US",
      url: "https://news.google.com/rss/headlines/section/topic/NATION?hl=en-US&gl=US&ceid=US:en",
    },
    { name: "ESPN Top News", url: "https://www.espn.com/espn/rss/news" },
    {
      name: "Google News US Culture",
      url: "https://news.google.com/rss/search?q=(US+rapper+OR+NBA+OR+NFL+OR+college+campus+OR+musician)+when:2d&hl=en-US&gl=US&ceid=US:en",
    },
  ],
  uk: [
    { name: "Google Trends UK", url: "https://trends.google.com/trending/rss?geo=GB" },
    { name: "BBC UK", url: "https://feeds.bbci.co.uk/news/uk/rss.xml" },
    { name: "Sky News UK", url: "https://feeds.skynews.com/feeds/rss/uk.xml" },
    {
      name: "Google News UK",
      url: "https://news.google.com/rss/search?q=UK+OR+London+OR+Manchester+when:2d&hl=en-GB&gl=GB&ceid=GB:en",
    },
  ],
  europe: [
    { name: "BBC Europe", url: "https://feeds.bbci.co.uk/news/world/europe/rss.xml" },
    {
      name: "Google News Europe",
      url: "https://news.google.com/rss/search?q=(Europe+OR+EU+OR+France+OR+Germany+OR+Spain)+news+when:2d&hl=en-GB&gl=GB&ceid=GB:en",
    },
  ],
  africa: [
    { name: "Google Trends Nigeria", url: "https://trends.google.com/trending/rss?geo=NG" },
    { name: "Google Trends South Africa", url: "https://trends.google.com/trending/rss?geo=ZA" },
    { name: "BBC Africa", url: "https://feeds.bbci.co.uk/news/world/africa/rss.xml" },
    {
      name: "Google News Africa",
      url: "https://news.google.com/rss/search?q=(Africa+OR+Nigeria+OR+Ghana+OR+South+Africa+OR+Kenya+OR+Afrobeats)+news+when:2d&hl=en-US&gl=US&ceid=US:en",
    },
  ],
  "middle-east": [
    { name: "Google Trends UAE", url: "https://trends.google.com/trending/rss?geo=AE" },
    { name: "BBC Middle East", url: "https://feeds.bbci.co.uk/news/world/middle_east/rss.xml" },
    { name: "Al Jazeera", url: "https://www.aljazeera.com/xml/rss/all.xml" },
    {
      name: "Google News Middle East",
      url: "https://news.google.com/rss/search?q=(Middle+East+OR+Dubai+OR+Saudi+OR+Israel+OR+Qatar+OR+Egypt)+when:2d&hl=en-US&gl=US&ceid=US:en",
    },
  ],
};

const FLUFF_HEADLINE_RE =
  /\b(pied-à-terre|lacquered walls|home decor|interior design|recipe|horoscope|crossword|wordle|gift guide|buying guide|best deals|holiday deals|core rules|warhammer|legions imperialis|might have bluetooth|lost tapes|five decades|a year later)\b/i;

const NON_ENTITY_STOPWORDS = new Set([
  "The", "This", "That", "After", "Before", "Amid", "Over", "Under", "Inside", "Breaking",
  "World", "Sports", "News", "Politics", "Entertainment", "Watch", "Live", "Why", "How",
  "What", "When", "Where", "Could", "Would", "Should", "First", "New", "Report", "Reports",
  "Reveals", "Says", "Said", "Gets", "Make", "Makes", "Monday", "Tuesday", "Wednesday",
  "Thursday", "Friday", "Saturday", "Sunday", "January", "February", "March", "April",
  "May", "June", "July", "August", "September", "October", "November", "December",
  "Google News", "BBC News", "BBC Sport", "Associated Press", "Reuters", "ESPN", "CNN",
  "Euro", "Dollar", "Pound", "Champions", "Premier", "League", "World Cup",
  "United States", "United Kingdom", "Breaking News", "Sky News", "Fox News", "The Guardian",
  "Daily Mail", "New York", "Behind", "Page Six", "Al Jazeera", "ANI News", "NBC News",
  "Ars Technica", "TrueAchievements", "TradingView", "Newsday", "Deccan Herald",
]);

const EDGE_ENTITY_STOPWORDS = new Set([
  "the", "see", "can", "for", "right", "you", "how", "why", "behind", "after", "before",
  "amid", "over", "under", "new", "news", "post", "herald", "times", "journal", "six",
  "sport", "sports", "ap", "bbc", "reuters", "al", "jazeera", "ani", "nbc", "cnn", "espn",
  "sky", "ars", "technica", "trueachievements", "tradingview", "newsday", "press", "play",
  "watch", "live", "read", "more", "here", "what", "who", "where", "when", "will", "says",
  "said", "tells", "with", "from", "into", "about", "tries", "save", "his", "her", "free",
  "mother", "woman", "london", "deccan", "global", "invest", "page",
]);

const TOPIC_STOPWORDS = new Set([
  "says", "said", "after", "over", "with", "from", "into", "that", "this", "will", "have",
  "been", "amid", "news", "report", "reports", "update", "live", "watch", "breaking",
  "could", "would", "should", "about", "their", "there", "they", "what", "when", "where",
  "which", "while", "more", "than", "then", "also", "just", "most", "some", "into", "onto",
  "against", "during", "first", "latest", "story", "Video", "video",
]);

const BANNED_OPENING_RE =
  /^(?:here(?:'s| is)\s+what\s+(?:just\s+)?happened|everyone\s+is\s+talking\s+about|you\s+won(?:'|o)?t\s+believe|breaking\s+news(?:\s+today)?|today\s+we(?:'re|\s+are)\s+(?:talking|looking)\s+(?:about|at)|in\s+shocking\s+news|let(?:'s| us)\s+(?:take\s+a\s+look|dive\s+in)|in\s+a\s+(?:stunning|shocking)\s+turn)[,:.\s-]+/i;

const CLICHE_FILLER_RE =
  /\b(?:only\s+time\s+will\s+tell|everyone\s+is\s+(?:now\s+)?watching\s+(?:closely\s+)?(?:to\s+see\s+)?how\s+this|reminds\s+us\s+all\s+of|comment\s+below|what\s+do\s+you\s+think|stay\s+tuned\s+for\s+more)\b/i;

export function extractTopicTokens(headline = "") {
  return String(headline || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/['’]s\b/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !TOPIC_STOPWORDS.has(w));
}

export function isSimilarHeadline(a = "", b = "") {
  const normA = String(a || "").toLowerCase().trim();
  const normB = String(b || "").toLowerCase().trim();
  if (!normA || !normB) return false;
  if (normA === normB) return true;
  const setA = new Set(extractTopicTokens(normA));
  const setB = new Set(extractTopicTokens(normB));
  if (setA.size === 0 || setB.size === 0) return false;
  let shared = 0;
  for (const tok of setA) {
    if (setB.has(tok)) shared++;
  }
  const union = setA.size + setB.size - shared;
  const jaccard = shared / Math.max(1, union);
  const minSize = Math.min(setA.size, setB.size);
  return jaccard >= 0.5 || shared >= 4 || (minSize <= 5 && shared >= 3);
}

export function sanitizeNewsBeats(rawBeats = [], headline = "", sourceName = "") {
  const kept = [];
  const prevSets = [];
  const cleanHead = String(headline || "").trim();
  const cleanSrc = String(sourceName || "").toLowerCase().trim();

  for (const raw of Array.isArray(rawBeats) ? rawBeats : []) {
    let txt = String(raw?.text || "").replace(/\s+/g, " ").trim();
    txt = txt.replace(BANNED_OPENING_RE, "").trim();
    if (!txt) continue;
    const normTxt = txt.toLowerCase().replace(/[.!?]+$/, "").trim();
    if (cleanSrc && normTxt === cleanSrc) continue;
    const wordCount = txt.split(/\s+/).filter(Boolean).length;
    if (wordCount < 4) continue;

    txt = txt.charAt(0).toUpperCase() + txt.slice(1);

    const tokensSet = new Set(extractTopicTokens(txt));
    const isDuplicate = prevSets.some((prev) => {
      if (tokensSet.size === 0 || prev.size === 0) return false;
      let shared = 0;
      for (const tok of tokensSet) if (prev.has(tok)) shared++;
      const jaccard = shared / Math.max(1, tokensSet.size + prev.size - shared);
      return jaccard >= 0.52;
    });
    if (isDuplicate) continue;

    prevSets.push(tokensSet);
    kept.push({ ...raw, text: txt });
  }

  // Drop empty cliché filler beats unless doing so leaves fewer than 2 beats
  const nonFiller = kept.filter((b) => !CLICHE_FILLER_RE.test(b.text));
  const finalBeats = nonFiller.length >= 2 ? nonFiller : kept;

  if (finalBeats.length === 0 && cleanHead) {
    finalBeats.push({ id: "beat-1", text: cleanHead });
  }

  return finalBeats.map((b, idx) => ({
    ...b,
    id: b.id || `beat-${idx + 1}`,
    layout: b.layout || (idx % 2 === 1 ? "split" : "full"),
    transition: "none",
    sfx: b.sfx || (idx === 0 ? "boom" : "none"),
  }));
}

function readJsonSafe(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch {
    return fallback;
  }
}

const ARCHIVED_NEWS_STATUSES = new Set([
  "PUBLISHED",
  "DISMISSED",
  "RENDERED",
  "SKIPPED_NO_VIDEO",
  "FAILED",
  "CLEARED",
]);
const STALE_APPROVED_NEWS_MS = 30 * 60 * 1000;
const STALE_PENDING_NEWS_MS = 36 * 3600 * 1000;

function readNewsDb({ activePublishId = "" } = {}) {
  const raw = readJsonSafe(NEWS_QUEUE_PATH, { updatedAt: "", stories: [], history: [] });
  const historyMap = new Map();
  for (const h of Array.isArray(raw.history) ? raw.history : []) {
    if (h?.id && !historyMap.has(h.id)) historyMap.set(h.id, h);
  }
  const activeStories = [];
  const now = Date.now();
  for (const s of Array.isArray(raw.stories) ? raw.stories : []) {
    if (!s?.id) continue;
    const stUpper = String(s.status || "PENDING").toUpperCase();
    const approvedTs = Date.parse(s.updatedAt || s.createdAt || "");
    const isStaleApproved =
      stUpper === "APPROVED" &&
      s.id !== activePublishId &&
      !Number.isNaN(approvedTs) &&
      now - approvedTs > STALE_APPROVED_NEWS_MS;
    const pubTs = Date.parse(s.pubDate || s.createdAt || "");
    const isExpiredPending =
      stUpper === "PENDING" &&
      s.id !== activePublishId &&
      !Number.isNaN(pubTs) &&
      now - pubTs > STALE_PENDING_NEWS_MS;
    if (isExpiredPending) continue;
    if (ARCHIVED_NEWS_STATUSES.has(stUpper) || isStaleApproved) {
      if (!historyMap.has(s.id)) {
        historyMap.set(s.id, {
          id: s.id,
          headline: s.headline,
          category: s.category || "world",
          status: isStaleApproved ? "CLEARED" : stUpper,
          youtubeUrl: s.youtubeUrl || "",
          finishedAt: s.updatedAt || new Date().toISOString(),
        });
      }
    } else if (!historyMap.has(s.id)) {
      activeStories.push(s);
    }
  }
  return {
    updatedAt: raw.updatedAt || "",
    stories: activeStories,
    history: Array.from(historyMap.values()).slice(0, 500),
  };
}

function writeNewsDb(db) {
  fs.mkdirSync(path.dirname(NEWS_QUEUE_PATH), { recursive: true });
  const history = (db.history || []).slice(0, 500);
  fs.writeFileSync(
    NEWS_QUEUE_PATH,
    JSON.stringify(
      {
        updatedAt: new Date().toISOString(),
        stories: (db.stories || []).slice(0, 45),
        history,
      },
      null,
      2
    ),
    "utf8"
  );
}

function decodeHtml(str) {
  return String(str || "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractXmlTag(block, tag) {
  const m = block.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, "i"));
  return m ? m[1].trim() : "";
}

function extractRssImage(block) {
  const patterns = [
    /<media:thumbnail[^>]+url=["']([^"']+)["']/i,
    /<media:content[^>]+url=["']([^"']+)["']/i,
    /<enclosure[^>]+url=["']([^"']+\.(?:jpg|jpeg|png|webp)[^"']*)["']/i,
    /<ht:picture>([^<]+)<\/ht:picture>/i,
  ];
  for (const re of patterns) {
    const m = block.match(re);
    if (m?.[1] && /^https?:\/\//i.test(m[1])) {
      return decodeHtml(m[1]);
    }
  }
  const imgTag = block.match(/src=["'](https?:\/\/[^"']+\.(?:jpg|jpeg|png|webp)[^"']*)["']/i);
  return imgTag?.[1] || "";
}

function parseFeedXml(xml, feedName, category) {
  const items = [];
  const matches = String(xml || "").matchAll(/<item>([\s\S]*?)<\/item>/gi);
  for (const m of matches) {
    const block = m[1];
    const pubDate = decodeHtml(extractXmlTag(block, "pubDate"));
    const parsedTs = pubDate ? Date.parse(pubDate) : NaN;
    const approxTraffic = decodeHtml(extractXmlTag(block, "ht:approx_traffic"));
    const newsBlock = extractXmlTag(block, "ht:news_item");

    if (newsBlock) {
      const nt = decodeHtml(extractXmlTag(newsBlock, "ht:news_item_title"));
      const nu = decodeHtml(extractXmlTag(newsBlock, "ht:news_item_url"));
      const ns = decodeHtml(extractXmlTag(newsBlock, "ht:news_item_source"));
      const np = decodeHtml(extractXmlTag(newsBlock, "ht:news_item_picture")) || extractRssImage(block);
      if (nt && nt.length >= 14) {
        items.push({
          category,
          headline: nt,
          sourceName: ns || feedName,
          sourceUrl: nu || decodeHtml(extractXmlTag(block, "link")),
          pubDate,
          pubTimestamp: Number.isNaN(parsedTs) ? Date.now() : parsedTs,
          summary: decodeHtml(extractXmlTag(newsBlock, "ht:news_item_snippet")).slice(0, 280),
          heroImageUrl: np,
          isTrending: true,
          approxTraffic,
        });
        continue;
      }
    }

    const rawTitle = decodeHtml(extractXmlTag(block, "title"));
    if (!rawTitle || rawTitle.length < 14) continue;
    const link = decodeHtml(extractXmlTag(block, "link"));
    const rawDesc = extractXmlTag(block, "description");
    const explicitSource = decodeHtml(extractXmlTag(block, "source"));
    const heroImageUrl = extractRssImage(block);

    let headline = rawTitle;
    let sourceName = explicitSource || feedName;
    const dashIdx = rawTitle.lastIndexOf(" - ");
    if (dashIdx > 18) {
      headline = rawTitle.slice(0, dashIdx).trim();
      if (!explicitSource) {
        sourceName = rawTitle.slice(dashIdx + 3).trim();
      }
    }

    const isGoogleLinkSoup =
      /<ol|<li|news\.google\.com\/rss\/articles|&nbsp;<font/i.test(rawDesc);
    const decodedDesc = isGoogleLinkSoup ? "" : decodeHtml(rawDesc).slice(0, 320);
    const cleanSummary =
      !decodedDesc ||
      decodedDesc.length < 28 ||
      decodedDesc.toLowerCase() === sourceName.toLowerCase() ||
      decodedDesc.toLowerCase() === `${sourceName.toLowerCase()} see`
        ? ""
        : decodedDesc;

    items.push({
      category,
      headline,
      sourceName,
      sourceUrl: link,
      pubDate,
      pubTimestamp: Number.isNaN(parsedTs) ? Date.now() : parsedTs,
      summary: cleanSummary,
      heroImageUrl,
      isTrending: false,
      approxTraffic: "",
    });
  }
  return items;
}

export function extractNamedEntities(text = "") {
  const clean = String(text || "").replace(/['’]s\b/g, "");
  const found = [];
  const seen = new Set();

  // Multi-word Proper Nouns first (e.g. "Taylor Swift", "Kylian Mbappe", "White House")
  const multiRe = /\b([A-Z][a-zA-Z0-9-]{1,16}(?:\s+(?:de|van|von|al-|El|Mc|O')?[A-Z][a-zA-Z0-9-]{1,16}){1,2})\b/g;
  for (const m of clean.matchAll(multiRe)) {
    const candidate = m[1].trim();
    if (NON_ENTITY_STOPWORDS.has(candidate)) continue;
    const words = candidate.split(/\s+/);
    const first = words[0]?.toLowerCase() || "";
    const last = words[words.length - 1]?.toLowerCase() || "";
    if (EDGE_ENTITY_STOPWORDS.has(first) || EDGE_ENTITY_STOPWORDS.has(last)) continue;
    const key = candidate.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    found.push(candidate);
  }

  // Known acronyms / single capitalized power nouns if still fewer than 3
  const singleRe = /\b([A-Z][a-zA-Z]{2,15}|NBA|NFL|UFC|FIFA|UEFA|NASA|NATO|UN|AI)\b/g;
  for (const m of clean.matchAll(singleRe)) {
    if (found.length >= 4) break;
    const candidate = m[1].trim();
    if (NON_ENTITY_STOPWORDS.has(candidate) || EDGE_ENTITY_STOPWORDS.has(candidate.toLowerCase())) continue;
    const key = candidate.toLowerCase();
    if (Array.from(seen).some((s) => s.includes(key))) continue;
    seen.add(key);
    found.push(candidate);
  }

  return found.slice(0, 4);
}

const wikiCache = new Map();

export async function resolveWikipediaPortrait(entityName) {
  const key = String(entityName || "").trim().toLowerCase();
  if (!key || key.length < 2) return null;
  if (wikiCache.has(key)) return wikiCache.get(key);

  const headers = {
    "User-Agent": "QAB-NewsStudio/1.0 (https://github.com/alqabid/QAB)",
    Accept: "application/json",
  };

  try {
    const searchCtrl = new AbortController();
    const searchTimer = setTimeout(() => searchCtrl.abort(), 5000);
    const searchUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
      entityName
    )}&srlimit=1&format=json`;
    const sRes = await fetch(searchUrl, { headers, signal: searchCtrl.signal });
    clearTimeout(searchTimer);
    if (!sRes.ok) {
      wikiCache.set(key, null);
      return null;
    }
    const sJson = await sRes.json();
    const hitTitle = sJson?.query?.search?.[0]?.title;
    if (!hitTitle) {
      wikiCache.set(key, null);
      return null;
    }

    const sumCtrl = new AbortController();
    const sumTimer = setTimeout(() => sumCtrl.abort(), 5000);
    const sumUrl = `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(
      hitTitle.replace(/ /g, "_")
    )}`;
    const sumRes = await fetch(sumUrl, { headers, signal: sumCtrl.signal });
    clearTimeout(sumTimer);
    if (!sumRes.ok) {
      wikiCache.set(key, null);
      return null;
    }
    const summary = await sumRes.json();
    const desc = String(summary.description || "");
    if (
      /\b(newspaper|news agency|television network|website|magazine|publication|broadcasting|currency|banknote|calendar year|day of the week|disambiguation|month of the year|unit of)\b/i.test(
        desc
      )
    ) {
      wikiCache.set(key, null);
      return null;
    }
    const imageUrl = summary?.originalimage?.source || summary?.thumbnail?.source || "";
    const result = imageUrl
      ? {
          name: entityName,
          canonicalTitle: summary.title || hitTitle,
          role: desc.slice(0, 46),
          imageUrl,
        }
      : null;
    wikiCache.set(key, result);
    return result;
  } catch {
    wikiCache.set(key, null);
    return null;
  }
}

const GENERIC_NEWS_STOPWORDS = new Set([
  "news", "clip", "clips", "video", "footage", "interview", "press", "conference",
  "live", "watch", "report", "reports", "today", "breaking", "official", "speech",
  "remarks", "statement", "world", "politics", "sports", "entertainment", "tech",
  "calls", "says", "said", "tells", "over", "with", "from", "about", "that", "this",
  "will", "have", "been", "after", "before", "amid", "into", "more", "peer", "cover",
  "under", "their", "would", "could", "should", "update", "story", "latest",
]);

export function extractDistinctiveTopicWords(text = "") {
  const tokensList = String(text || "")
    .toLowerCase()
    .replace(/['’]s\b/g, "")
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 4 && !GENERIC_NEWS_STOPWORDS.has(w));
  return Array.from(new Set(tokensList));
}

const OLD_VIDEO_REFERENCE_RE =
  /\b(throwback|old video|old clip|resurfaced|from 19\d\d|from 20[01]\d|from 202[0-4]|years ago|decades ago|archive footage|classic clip|lost tapes)\b/i;

export function storyReferencesOldVideo(story = {}) {
  const txt = `${story?.headline || ""} ${story?.summary || ""}`;
  return OLD_VIDEO_REFERENCE_RE.test(txt);
}

const ARCHIVE_OR_FAKE_TITLE_RE =
  /\b(19\d\d|200\d|201\d|2020|2021|2022|2023|2024|history of|archive|archival|throwback|documentary|compilation|full movie|trailer|gameplay|reaction|podcast|top 10|explained in \d+)\b/i;

export function isModernIncidentTitle(title = "", headline = "", { allowOlderReference = false } = {}) {
  const t = String(title || "");
  if (!t.trim()) return false;
  if (allowOlderReference) return true;
  const h = String(headline || "").toLowerCase();
  if (/\b2025\b/.test(t) && !h.includes("2025")) return false;
  const match = t.match(ARCHIVE_OR_FAKE_TITLE_RE);
  if (!match) return true;
  // Allow the term only if the headline itself explicitly refers to that year/term
  for (const m of t.matchAll(new RegExp(ARCHIVE_OR_FAKE_TITLE_RE.source, "gi"))) {
    const token = String(m[0] || "").toLowerCase();
    if (token && !h.includes(token)) return false;
  }
  return true;
}

export function scoreCandidateTitleRelevance(title = "", story = {}, beatQuery = "") {
  const candTitle = String(title || "").toLowerCase();
  if (!candTitle) return { hits: 0, score: 0, entityMatch: false };
  const subjectNames = (story?.subjects || []).map((s) => s?.name || "").filter(Boolean);
  const keywords = extractDistinctiveTopicWords(
    `${beatQuery || ""} ${story?.headline || ""} ${subjectNames.join(" ")}`
  );
  if (keywords.length === 0) return { hits: 1, score: 1, entityMatch: false };

  let hits = 0;
  for (const kw of keywords) {
    if (candTitle.includes(kw)) hits++;
  }

  let entityMatch = false;
  for (const fullName of subjectNames) {
    const parts = String(fullName)
      .toLowerCase()
      .split(/\s+/)
      .filter((p) => p.length >= 4);
    if (parts.some((p) => candTitle.includes(p))) {
      entityMatch = true;
      break;
    }
  }

  return { hits, score: hits * 6 + (entityMatch ? 5 : 0), entityMatch };
}

async function searchYouTubeRecentNews(query, { limit = 8, allowOlderReference = false } = {}) {
  const cleanQ = String(query || "").trim();
  if (!cleanQ) return [];
  const seen = new Set();
  const combined = [];

  const pushUnique = (rows, tier) => {
    for (const r of Array.isArray(rows) ? rows : []) {
      const id = String(r?.id || r?.webpage_url || r?.url || "");
      if (!id || seen.has(id)) continue;
      seen.add(id);
      combined.push({ ...r, recencyTier: tier });
    }
  };

  // Tier A: TODAY (last 24 hours) native YouTube search filter
  const todayUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(cleanQ)}&sp=EgQIAhAB`;
  const todayRows = await queryYtDlpPlaylist(todayUrl, limit).catch(() => []);
  pushUnique(todayRows, "today");

  // Tier B: THIS WEEK (last 7 days) if fewer than 3 Today candidates
  if (combined.length < 3) {
    const weekUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(cleanQ)}&sp=EgQIAxAB`;
    const weekRows = await queryYtDlpPlaylist(weekUrl, limit).catch(() => []);
    pushUnique(weekRows, "week");
  }

  // Tier C: THIS MONTH (last 30 days) ONLY if still fewer than 2 candidates
  if (combined.length < 2) {
    const monthUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(cleanQ)}&sp=EgQIBBAB`;
    const monthRows = await queryYtDlpPlaylist(monthUrl, limit).catch(() => []);
    pushUnique(monthRows, "month");
  }

  // Undated fallback ONLY when the news story explicitly references an older/archival video
  if (allowOlderReference && combined.length < 2) {
    const yrRows = await queryYtDlpPlaylist(`ytsearch6:${cleanQ}`, 6).catch(() => []);
    pushUnique(yrRows, "archive");
  }

  return combined;
}

const VALID_NEWS_STYLES = new Set([
  "tabloid-brief",
  "genz-culture",
  "split-broadcast",
  "direct-clip",
  "deep-brief",
]);

export function normalizeNewsStyle(raw) {
  const s = String(raw || "").trim().toLowerCase();
  return VALID_NEWS_STYLES.has(s) ? s : "tabloid-brief";
}

export async function generateAddictiveNewsScript({
  headline,
  summary,
  sourceName,
  category,
  subjects = [],
  newsStyle = "tabloid-brief",
}) {
  const resolvedStyle = normalizeNewsStyle(newsStyle);
  const catMeta = CATEGORY_META[normalizeNewsCategory(category)] || CATEGORY_META.world;
  const subjectNames = subjects.map((s) => s.name).filter(Boolean);
  const viralMeta = buildViralHashtagsAndTags({
    category: catMeta.id,
    entities: subjectNames,
    headline,
  });

  const cleanHeadline = String(headline || "Breaking Global Story").trim();
  const cleanSummary = String(summary || "").trim();
  const headKeywords = cleanHeadline
    .replace(/[^\w\s-]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 3)
    .slice(0, 5)
    .join(" ");
  const distinctiveWords = extractDistinctiveTopicWords(`${cleanHeadline} ${subjectNames.join(" ")}`);
  const distinctivePhrase = distinctiveWords.slice(0, 4).join(" ") || headKeywords;
  const useSummary =
    cleanSummary.length > 24 && !isSimilarHeadline(cleanHeadline, cleanSummary);
  const rawFallbackBeats = [
    {
      id: "beat-1",
      text: `${cleanHeadline}.`,
      layout: "full",
      speakerName: subjects[0]?.name || "",
      speakerRole: subjects[0]?.role || sourceName || "",
      subjects: subjects.slice(0, 1).map((s) => ({ name: s.name, role: s.role, imageUrl: s.imageUrl })),
      videoQuery: `${subjectNames[0] || distinctivePhrase} news footage`,
      visualPrompt: `News broadcast footage for ${cleanHeadline}`,
      transition: "none",
      sfx: "boom",
    },
    ...(useSummary
      ? [
          {
            id: "beat-2",
            text: cleanSummary.slice(0, 185),
            layout: resolvedStyle === "tabloid-brief" ? "full" : "split",
            speakerName: subjects[1]?.name || subjects[0]?.name || "",
            speakerRole: subjects[1]?.role || subjects[0]?.role || sourceName || "",
            subjects: subjects.slice(0, 2).map((s) => ({ name: s.name, role: s.role, imageUrl: s.imageUrl })),
            videoQuery: `${subjectNames[1] || distinctivePhrase} news`,
            visualPrompt: `Direct news footage showing key figures in ${cleanHeadline}`,
            transition: "none",
            sfx: "none",
          },
        ]
      : []),
  ];
  const fallbackBeats = sanitizeNewsBeats(rawFallbackBeats, cleanHeadline, sourceName);

  const defaultVideoQueries = Array.from(
    new Set([
      ...(subjectNames[0] ? [`${subjectNames[0]} interview speech news`] : []),
      `${headKeywords} news clip`,
      ...(subjectNames[1] ? [`${subjectNames[1]} news interview`] : []),
    ])
  ).slice(0, 4);

  const fallback = {
    newsStyle: resolvedStyle,
    hookHeadline: cleanHeadline.toUpperCase().slice(0, 56),
    viralTitle: `${cleanHeadline.slice(0, 82)} #shorts`,
    summary: cleanSummary || cleanHeadline,
    hashtags: viralMeta.hashtagsArray,
    youtubeDescription: [
      cleanHeadline,
      "",
      `Reported via ${sourceName || "Global News Desk"}.`,
      "",
      `Follow ${tokens.channel.handle} for fast daily world news.`,
      viralMeta.hashtagsLine,
    ].join("\n"),
    youtubeTags: viralMeta.youtubeTags,
    videoQueries: defaultVideoQueries,
    beats: fallbackBeats,
    provider: "deterministic-fallback",
  };

  const subjectHint =
    subjects.length > 0
      ? subjects.map((s) => `${s.name}${s.role ? ` (${s.role})` : ""}`).join(", ")
      : "Key public figures mentioned in headline";
  const beatRangeHint = resolvedStyle === "deep-brief" ? "4 to 6" : "3 to 5";
  const maxBeats = resolvedStyle === "deep-brief" ? 6 : 5;
  const styleVoiceGuide =
    resolvedStyle === "genz-culture"
      ? "GEN Z CULTURE DESK (Complex / RapTV / Bleacher Report / Pubity pace): Fast, rhythmic, modern everyday speech covering music/rappers, athletes, students & viral culture — crisp, authentic, zero stiff news-anchor stiffness and zero forced cringe slang."
      : "High-impact broadcast news producer (The Sun / Sky News Shorts style) for QAB (@qabid1).";

  const systemPrompt = `You are a ${styleVoiceGuide}
Write a straightforward, punchy ${resolvedStyle === "deep-brief" ? "35-55" : "20-38"} second news Short based ONLY on verified facts provided.
STRICT RULES:
1. START DIRECTLY WITH THE NEWS FACT AT SECOND 0: Beat 1 must state WHO did WHAT right away. NEVER start with meta-intros ("Here is what happened", "You won't believe", "Everyone is talking about", "Breaking news today", "Today we look at").
2. ZERO REPETITION ACROSS BEATS: Every beat MUST deliver NEW information (Beat 1 = core lead fact; Beat 2 = exact quote, trigger, or key figure response; Beat 3+ = concrete impact, counter-reaction, or next step). NEVER rephrase Beat 1 in Beat 2. NEVER pad with empty clichés ("only time will tell", "everyone is watching", "reminds us all", "comment below").
3. Use ${beatRangeHint} tight spoken beats (10-17 words each). Map exact speakerName/speakerRole/subjectNames onto each beat.
4. For EVERY beat, include a specific 3-6 word "videoQuery" naming the EXACT CURRENT INCIDENT, key people, and location for THAT beat (e.g. "Kendrick Lamar concert statement", "NBA player postgame interview", "University student protest campus") — never generic phrases like "dramatic footage" — plus 3-4 overall "videoQueries".
5. Return strict JSON ONLY with keys: hookHeadline, viralTitle (<= 90 chars ending with #shorts), summary (1 crisp factual sentence), hashtags (8-12 viral hashtags array), videoQueries (string[]), beats (array of { id, text, layout: "full"|"split", videoQuery: string, speakerName: string, speakerRole: string, subjectNames: string[], visualPrompt }).`;

  const userPrompt = `Style: ${resolvedStyle}
Category: ${catMeta.displayName}
Source: ${sourceName}
Headline: ${cleanHeadline}
Details: ${cleanSummary || "(use headline facts accurately)"}
Named People In Story: ${subjectHint}`;

  const llm = await generateFreeLlmJson({ systemPrompt, userPrompt });
  if (!llm?.data || !Array.isArray(llm.data.beats) || llm.data.beats.length < 2) {
    return fallback;
  }

  const d = llm.data;
  const rawLlmBeats = d.beats.slice(0, maxBeats).map((b, idx) => {
    const wantedNames = Array.isArray(b.subjectNames) ? b.subjectNames : [];
    const matchedSubjects = [];
    for (const wn of wantedNames) {
      const hit = subjects.find((s) => s.name.toLowerCase() === String(wn).toLowerCase());
      if (hit) matchedSubjects.push({ name: hit.name, role: hit.role, imageUrl: hit.imageUrl });
    }
    if (matchedSubjects.length === 0 && subjects.length > 0) {
      const pick = subjects[idx % subjects.length];
      matchedSubjects.push({ name: pick.name, role: pick.role, imageUrl: pick.imageUrl });
    }
    const beatQuery = String(
      b.videoQuery || `${matchedSubjects[0]?.name || headKeywords} news clip`
    ).trim();
    return {
      id: b.id || `beat-${idx + 1}`,
      text: String(b.text || "").trim() || cleanHeadline,
      layout:
        resolvedStyle === "tabloid-brief" || resolvedStyle === "genz-culture"
          ? "full"
          : b.layout === "split" || idx % 2 === 1
            ? "split"
            : "full",
      videoQuery: beatQuery,
      speakerName: String(b.speakerName || matchedSubjects[0]?.name || "").trim(),
      speakerRole: String(b.speakerRole || matchedSubjects[0]?.role || "").trim(),
      subjects: matchedSubjects.slice(0, 2),
      visualPrompt: String(b.visualPrompt || `Editorial footage for ${cleanHeadline}`).trim(),
      transition: "none",
      sfx: idx === 0 ? "boom" : "none",
    };
  });
  const resolvedBeats = sanitizeNewsBeats(rawLlmBeats, cleanHeadline, sourceName);
  const videoQueries = Array.from(
    new Set([
      ...resolvedBeats.map((b) => String(b.videoQuery || "").trim()).filter(Boolean),
      ...(Array.isArray(d.videoQueries) ? d.videoQueries.map((q) => String(q || "").trim()).filter(Boolean) : []),
      ...defaultVideoQueries,
    ])
  ).slice(0, 6);

  const mergedTags = Array.from(
    new Set([
      ...(Array.isArray(d.hashtags) ? d.hashtags.map((h) => (String(h).startsWith("#") ? String(h) : `#${h}`)) : []),
      ...viralMeta.hashtagsArray,
    ])
  ).slice(0, 12);

  return {
    newsStyle: resolvedStyle,
    hookHeadline: String(d.hookHeadline || fallback.hookHeadline).toUpperCase().slice(0, 60),
    viralTitle: String(d.viralTitle || fallback.viralTitle).slice(0, 95),
    summary: String(d.summary || fallback.summary).slice(0, 240),
    hashtags: mergedTags,
    youtubeDescription: [
      cleanHeadline,
      "",
      String(d.summary || cleanSummary || "").trim(),
      `Reported via ${sourceName || "Global News Desk"}.`,
      "",
      `Follow ${tokens.channel.handle} for fast daily world news.`,
      mergedTags.join(" "),
    ]
      .filter(Boolean)
      .join("\n"),
    youtubeTags: Array.from(
      new Set([...viralMeta.youtubeTags, ...mergedTags.map((h) => h.replace(/^#/, ""))])
    ).slice(0, 20),
    videoQueries,
    beats: resolvedBeats,
    provider: llm.provider,
  };
}

export async function scoutWorldwideNews({
  category = "all",
  region = "global",
  newsStyle = "",
  limit = 8,
} = {}) {
  const catFilter = category && category !== "all" ? normalizeNewsCategory(category) : "all";
  const resolvedRegion = normalizeNewsRegion(region);
  const targetCategories =
    catFilter === "all"
      ? ["world", "sports", "entertainment", "politics", "tech", "genz", "campus"]
      : [catFilter];

  const feedSpecs = [];
  if (resolvedRegion !== "global" && REGION_FEEDS[resolvedRegion]) {
    if (catFilter === "genz" || catFilter === "campus") {
      for (const f of FEED_SOURCES[catFilter] || []) {
        feedSpecs.push({ ...f, feedCategory: catFilter, feedRegion: resolvedRegion });
      }
      if (catFilter === "genz" && resolvedRegion === "us") {
        const usCulture = REGION_FEEDS.us.find((f) => /culture/i.test(f.name));
        if (usCulture) feedSpecs.push({ ...usCulture, feedCategory: "genz", feedRegion: "us" });
      }
    } else {
      const fallbackCat = catFilter === "all" ? "world" : catFilter;
      for (const f of REGION_FEEDS[resolvedRegion]) {
        feedSpecs.push({ ...f, feedCategory: fallbackCat, feedRegion: resolvedRegion });
      }
    }
  } else {
    for (const cat of targetCategories) {
      for (const f of FEED_SOURCES[cat] || []) {
        feedSpecs.push({ ...f, feedCategory: cat, feedRegion: "global" });
      }
    }
  }

  const feedJobs = feedSpecs.map((feed) =>
    (async () => {
      try {
        const ctrl = new AbortController();
        const t = setTimeout(() => ctrl.abort(), 8000);
        const res = await fetch(feed.url, {
          headers: { "User-Agent": "Mozilla/5.0 (compatible; QAB-NewsScout/1.0)" },
          signal: ctrl.signal,
        });
        clearTimeout(t);
        if (!res.ok) return [];
        const xml = await res.text();
        return parseFeedXml(xml, feed.name, feed.feedCategory).map((it) => ({
          ...it,
          region: feed.feedRegion || resolvedRegion,
        }));
      } catch {
        return [];
      }
    })()
  );

  const rawLists = await Promise.all(feedJobs);
  const allItems = rawLists.flat();

  const db = readNewsDb();
  const existingMap = new Map((db.stories || []).map((s) => [s.id, s]));
  const historyIds = new Set((db.history || []).map((h) => h.id));
  const priorHeadlines = [
    ...(db.stories || []).map((s) => s.headline),
    ...(db.history || []).map((h) => h.headline),
  ].filter(Boolean);
  const processedList = loadProcessedClips();
  const processedSet = new Set(processedList.map((x) => x.clipId));

  const now = Date.now();
  const collectFreshDeduped = (maxAgeMs) => {
    const out = [];
    const batchSeen = new Set();
    for (const item of allItems) {
      if (item.pubTimestamp && now - item.pubTimestamp > maxAgeMs) continue;
      if (FLUFF_HEADLINE_RE.test(item.headline || "")) continue;
      const hash = crypto
        .createHash("sha1")
        .update(item.headline.toLowerCase())
        .digest("hex")
        .slice(0, 10);
      const id = `wn_${hash}`;
      if (batchSeen.has(id) || existingMap.has(id) || historyIds.has(id)) continue;
      if (processedSet.has(`worldnews:${id}`)) continue;
      if (processedList.some((p) => p?.title && isSimilarHeadline(p.title, item.headline))) continue;
      if (priorHeadlines.some((prev) => isSimilarHeadline(prev, item.headline))) continue;
      if (out.some((prev) => isSimilarHeadline(prev.headline, item.headline))) continue;
      batchSeen.add(id);
      out.push({ ...item, id });
    }
    return out;
  };

  // Sort trending & newest first across all feeds
  allItems.sort((a, b) => {
    const tDiff = (b.isTrending ? 1 : 0) - (a.isTrending ? 1 : 0);
    if (tDiff !== 0) return tDiff;
    return (b.pubTimestamp || 0) - (a.pubTimestamp || 0);
  });

  let deduped = collectFreshDeduped(24 * 3600 * 1000);
  if (deduped.length < 3) {
    deduped = collectFreshDeduped(36 * 3600 * 1000);
  }

  // Interleave categories when scouting "all" across global feeds
  const picks = [];
  if (catFilter === "all" && resolvedRegion === "global") {
    const byCat = Object.fromEntries(targetCategories.map((c) => [c, deduped.filter((x) => x.category === c)]));
    let round = 0;
    while (picks.length < limit && round < 10) {
      let pushed = false;
      for (const c of targetCategories) {
        if (byCat[c][round] && picks.length < limit) {
          picks.push(byCat[c][round]);
          pushed = true;
        }
      }
      if (!pushed) break;
      round++;
    }
  } else {
    picks.push(...deduped.slice(0, limit));
  }

  const enrichedStories = [];
  for (const cand of picks) {
    let entityNames = extractNamedEntities(cand.headline);
    if (entityNames.length === 0 && cand.summary) {
      entityNames = extractNamedEntities(cand.summary);
    }
    const portraits = (
      await Promise.all(entityNames.slice(0, 3).map((name) => resolveWikipediaPortrait(name)))
    ).filter(Boolean);

    const requestedCandStyle =
      newsStyle && VALID_NEWS_STYLES.has(String(newsStyle).toLowerCase())
        ? String(newsStyle).toLowerCase()
        : cand.category === "genz" || cand.category === "campus"
          ? "genz-culture"
          : "tabloid-brief";

    const scripted = await generateAddictiveNewsScript({
      headline: cand.headline,
      summary: cand.summary,
      sourceName: cand.sourceName,
      category: cand.category,
      subjects: portraits,
      newsStyle: requestedCandStyle,
    });

    enrichedStories.push({
      id: cand.id,
      category: cand.category,
      region: cand.region || resolvedRegion,
      newsStyle: scripted.newsStyle || requestedCandStyle,
      headline: cand.headline,
      hookHeadline: scripted.hookHeadline,
      viralTitle: scripted.viralTitle,
      summary: scripted.summary,
      sourceName: cand.sourceName,
      sourceUrl: cand.sourceUrl,
      pubDate: cand.pubDate,
      isTrending: Boolean(cand.isTrending),
      createdAt: new Date().toISOString(),
      heroImageUrl: cand.heroImageUrl || portraits[0]?.imageUrl || "",
      subjects: portraits,
      hashtags: scripted.hashtags,
      youtubeTags: scripted.youtubeTags,
      youtubeDescription: scripted.youtubeDescription,
      videoQueries: scripted.videoQueries || [],
      beats: scripted.beats,
      llmProvider: scripted.provider,
      status: "PENDING",
      youtubeUrl: "",
    });
  }

  if (enrichedStories.length > 0) {
    const merged = [...enrichedStories, ...(db.stories || [])];
    writeNewsDb({ ...db, stories: merged });
  }

  console.log(
    `[WORLD-NEWS] Scout complete (category=${catFilter}, region=${resolvedRegion}) | Fetched ${allItems.length} RSS items | Added ${enrichedStories.length} fresh stories.`
  );
  return { added: enrichedStories.length, stories: enrichedStories };
}

async function downloadImageSafe(url, outAbs) {
  if (!url || !/^https?:\/\//i.test(url)) return false;
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 12_000);
    const res = await fetch(url, {
      headers: {
        "User-Agent": "QAB-NewsStudio/1.0 (https://github.com/alqabid/QAB)",
        Accept: "image/*,*/*",
      },
      signal: ctrl.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return false;
    const ctype = (res.headers.get("content-type") || "").toLowerCase();
    if (!ctype.includes("image")) return false;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 1500) return false;
    fs.mkdirSync(path.dirname(outAbs), { recursive: true });
    fs.writeFileSync(outAbs, buf);
    return true;
  } catch {
    return false;
  }
}

function buildDemoNewsStory() {
  return {
    id: "demo-world-news-1",
    category: "sports",
    headline: "Rookie Shocks Champions With Historic Overtime Game Winner",
    hookHeadline: "HE SILENCED THE ENTIRE ARENA",
    viralTitle: "Nobody Believed This Rookie Until The Final Second 🤯 #shorts",
    summary:
      "Fans went wild worldwide after a 19-year-old rookie stunned the reigning champions with an impossible buzzer shot.",
    sourceName: "Global Sports Desk",
    sourceUrl: "",
    subjects: [
      { name: "Marcus Vance", role: "19-Year-Old Rookie" },
      { name: "Victor Sterling", role: "Defending MVP" },
    ],
    hashtags: ["#shorts", "#sportsnews", "#viral", "#trending", "#buzzerbeater", "#fyp"],
    youtubeTags: ["shorts", "sports news", "buzzer beater", "viral", "qab"],
    youtubeDescription: "Historic overtime finish! #shorts #sportsnews #viral",
    beats: [
      {
        id: "beat-1",
        layout: "full",
        text: "Rookie guard Marcus Vance drained a deep overtime buzzer-beater to defeat the defending champions 120 to 119.",
        speakerName: "Marcus Vance",
        speakerRole: "19-Year-Old Rookie Guard",
        subjects: [{ name: "Marcus Vance", role: "19-Year-Old Rookie Guard" }],
        transition: "none",
        sfx: "boom",
      },
      {
        id: "beat-2",
        layout: "split",
        text: "Reigning MVP Victor Sterling scored 38 points before watching the final shot fall from 30 feet out.",
        speakerName: "Victor Sterling",
        speakerRole: "Defending League MVP",
        subjects: [
          { name: "Marcus Vance", role: "19-Year-Old Rookie Guard" },
          { name: "Victor Sterling", role: "Defending League MVP" },
        ],
        transition: "none",
        sfx: "none",
      },
      {
        id: "beat-3",
        layout: "full",
        text: "Team officials confirmed the win locks in the franchise's first playoff berth in nine seasons.",
        speakerName: "Marcus Vance",
        speakerRole: "Postgame Press Conference",
        subjects: [{ name: "Marcus Vance", role: "Postgame Press Conference" }],
        transition: "none",
        sfx: "none",
      },
    ],
  };
}

async function normalizeClipForRemotion(inputPath, outPath) {
  await runCommand(ffmpegPath, [
    "-y",
    "-i",
    inputPath,
    "-an",
    "-vf",
    "fps=30,scale='if(gt(iw,ih),min(1920,iw),min(1080,iw))':-2,unsharp=5:5:0.4:3:3:0.0",
    "-c:v",
    "libx264",
    "-preset",
    "veryfast",
    "-crf",
    "19",
    "-g",
    "15",
    "-bf",
    "0",
    "-pix_fmt",
    "yuv420p",
    "-movflags",
    "+faststart",
    outPath,
  ]);
}

async function fetchBeatMatchedVideoClips({
  story,
  beats = [],
  workDir,
  projectId,
  isDemo,
}) {
  const clips = [];
  const beatCount = Math.max(1, beats.length);
  const beatClipMap = new Array(beatCount).fill(null);

  if (isDemo) {
    // Synthesize two visually distinct 18s 30fps clips so demos verify both full-bleed cuts and 50/50 split-screen
    const specs = [
      {
        filename: "clip-1.mp4",
        lavfi: "testsrc2=size=1280x720:rate=30:duration=18",
        vf: "eq=brightness=-0.08:saturation=0.9,gblur=sigma=0.8",
        credit: "Global Sports Feed",
      },
      {
        filename: "clip-2.mp4",
        lavfi: "testsrc=size=1280x720:rate=30:duration=18",
        vf: "hue=h=160:s=0.85,eq=brightness=-0.12",
        credit: "Arena Courtside Cam",
      },
    ];
    for (const sp of specs) {
      const outAbs = path.join(workDir, sp.filename);
      await runCommand(ffmpegPath, [
        "-y",
        "-f",
        "lavfi",
        "-i",
        sp.lavfi,
        "-vf",
        sp.vf,
        "-an",
        "-r",
        "30",
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-crf",
        "22",
        "-g",
        "15",
        "-bf",
        "0",
        "-pix_fmt",
        "yuv420p",
        "-movflags",
        "+faststart",
        outAbs,
      ]);
      if (fs.existsSync(outAbs)) {
        const info = await probeMedia(outAbs);
        clips.push({
          filePath: outAbs,
          filename: sp.filename,
          relPath: `work/${projectId}/${sp.filename}`,
          durationSec: info.durationSec || 18,
          credit: sp.credit,
        });
      }
    }
    for (let i = 0; i < beatCount; i++) {
      beatClipMap[i] = clips.length ? clips[i % clips.length] : null;
    }
    return { clips, beatClipMap };
  }

  const usedVideoIds = new Set();
  const downloadedUrls = new Set();
  let nextClipIdx = 1;

  const tryDownloadYtOrDm = async ({
    targetUrl,
    totalDur = 60,
    credit = story.sourceName || "News Footage",
    useImpersonate = false,
    maxAgeDays = 0,
  }) => {
    if (!targetUrl || downloadedUrls.has(targetUrl)) return null;
    downloadedUrls.add(targetUrl);
    const idx = nextClipIdx++;
    const rawAbs = path.join(workDir, `clip-${idx}-raw.mp4`);
    const finalAbs = path.join(workDir, `clip-${idx}.mp4`);
    const startSec = totalDur <= 42 ? 0 : totalDur <= 90 ? 2 : 7;
    const endSec =
      totalDur > 0 ? Math.min(totalDur, startSec + 22) : startSec + 22;
    try {
      await downloadNewsVideoClip(targetUrl, rawAbs, {
        startSec,
        endSec,
        totalDurationSec: totalDur || 60,
        useImpersonate,
        maxAgeDays,
      });
      if (!fs.existsSync(rawAbs)) return null;
      await normalizeClipForRemotion(rawAbs, finalAbs);
      try {
        if (fs.existsSync(rawAbs)) fs.unlinkSync(rawAbs);
      } catch {}
      if (!fs.existsSync(finalAbs)) return null;
      const info = await probeMedia(finalAbs);
      if (
        !info.videoCodec ||
        (info.durationSec || 0) < 3 ||
        Math.min(info.width || 0, info.height || 0) < 480
      ) {
        console.warn(
          `[WORLD-NEWS] Rejecting low-res or invalid clip (${info.width || 0}x${info.height || 0}, dur=${info.durationSec || 0}s).`
        );
        try {
          fs.unlinkSync(finalAbs);
        } catch {}
        return null;
      }
      return {
        filePath: finalAbs,
        filename: `clip-${idx}.mp4`,
        relPath: `work/${projectId}/clip-${idx}.mp4`,
        durationSec: info.durationSec || 15,
        width: info.width || 1280,
        height: info.height || 720,
        isVertical: (info.height || 0) > (info.width || 0),
        credit: String(credit || story.sourceName || "News Footage").slice(0, 32),
      };
    } catch (err) {
      console.warn(`[WORLD-NEWS] Clip fetch skipped (${targetUrl.slice(0, 55)}): ${err.message}`);
      return null;
    }
  };

  const headClean = String(story.headline || "")
    .replace(/[^\w\s-]/g, " ")
    .trim()
    .split(/\s+/)
    .slice(0, 5)
    .join(" ");
  const distinctivePhrase =
    extractDistinctiveTopicWords(
      `${story.headline || ""} ${(story.subjects || []).map((s) => s?.name || "").join(" ")}`
    )
      .slice(0, 4)
      .join(" ") || headClean;
  const personA = story.subjects?.[0]?.name || "";
  const currentYear = new Date().getUTCFullYear();
  const allowOlderReference = storyReferencesOldVideo(story);
  const topAgencyRe =
    /afp|reuters|associated press|france 24|euronews|sky news|bbc|60 minutes|cbs|nbc|abc|cnn|fox news|the sun|al jazeera|guardian|dw news|espn|itv|channel 4|global news|ctv/i;
  const trustedRe =
    /sky|bbc|reuters|ap|espn|cnn|nbc|cbs|abc|fox|the sun|forces news|al jazeera|euronews|afp|france 24|odn|official|sport|news/i;

  try {
    // Priority #0: Manual Video Reference URL anchors Beat 0
    const manualUrl = String(story.videoRefUrl || "").trim();
    if (manualUrl) {
      const manualClip = await tryDownloadYtOrDm({
        targetUrl: manualUrl,
        totalDur: 60,
        credit: story.sourceName || "Submitted Clip",
      });
      if (manualClip) {
        clips.push(manualClip);
        beatClipMap[0] = manualClip;
      }
    }

    // Per-beat dedicated shot matching: Tier 1 Today/Recent YouTube -> Tier 2 Recent Dailymotion
    for (let bi = 0; bi < beatCount; bi++) {
      if (beatClipMap[bi]) continue;
      const b = beats[bi] || {};
      const beatSubj = b.subjects?.[0]?.name || "";
      const beatQueries = Array.from(
        new Set(
          [
            b.videoQuery,
            story.videoQueries?.[bi],
            `${distinctivePhrase} ${currentYear}`,
            beatSubj ? `${beatSubj} ${distinctivePhrase}` : "",
            `${distinctivePhrase} news`,
          ]
            .map((q) => String(q || "").trim())
            .filter(Boolean)
        )
      ).slice(0, 2);

      for (const q of beatQueries) {
        if (beatClipMap[bi]) break;
        const results = await searchYouTubeRecentNews(q, { limit: 8, allowOlderReference });
        console.log(`[WORLD-NEWS] Beat ${bi + 1} Tier 1 YT (${allowOlderReference ? "ref" : "today-first"}) "${q}" -> ${results.length} candidate(s)`);
        const ranked = results
          .filter(
            (r) =>
              (r?.webpage_url || r?.url || r?.id) &&
              !r?.is_live &&
              !usedVideoIds.has(String(r.id || r.webpage_url || "")) &&
              isModernIncidentTitle(r.title, story.headline, { allowOlderReference }) &&
              (typeof r?.duration !== "number" || (r.duration >= 12 && r.duration <= 1200))
          )
          .map((r) => ({
            r,
            rel: scoreCandidateTitleRelevance(r.title, story, q),
          }))
          .filter(({ rel }) => rel.hits >= 1)
          .sort((a, bItem) => {
            const chA = `${a.r.uploader || ""} ${a.r.channel || ""}`;
            const chB = `${bItem.r.uploader || ""} ${bItem.r.channel || ""}`;
            const recWeight = { today: 10, week: 6, month: 2, archive: 0 };
            const recA = recWeight[a.r.recencyTier] ?? 0;
            const recB = recWeight[bItem.r.recencyTier] ?? 0;
            const agA = topAgencyRe.test(chA) ? 4 : trustedRe.test(chA) ? 2 : 0;
            const agB = topAgencyRe.test(chB) ? 4 : trustedRe.test(chB) ? 2 : 0;
            const durA =
              typeof a.r.duration === "number" && a.r.duration >= 15 && a.r.duration <= 110
                ? 3
                : typeof a.r.duration === "number" && a.r.duration <= 240
                  ? 1
                  : 0;
            const durB =
              typeof bItem.r.duration === "number" && bItem.r.duration >= 15 && bItem.r.duration <= 110
                ? 3
                : typeof bItem.r.duration === "number" && bItem.r.duration <= 240
                  ? 1
                  : 0;
            return bItem.rel.score + recB + agB + durB - (a.rel.score + recA + agA + durA);
          })
          .map(({ r }) => r);

        for (const pick of ranked.slice(0, 2)) {
          const vidKey = String(pick.id || pick.webpage_url || "");
          if (vidKey) usedVideoIds.add(vidKey);
          const targetUrl =
            pick.webpage_url || pick.url || (pick.id ? `https://www.youtube.com/watch?v=${pick.id}` : "");
          const clipMaxAgeDays = allowOlderReference ? 0 : pick.recencyTier === "month" ? 31 : 15;
          const clipObj = await tryDownloadYtOrDm({
            targetUrl,
            totalDur: Number(pick.duration || 60),
            credit: String(pick.uploader || pick.channel || story.sourceName || "News Footage"),
            maxAgeDays: clipMaxAgeDays,
          });
          if (clipObj) {
            clips.push(clipObj);
            beatClipMap[bi] = clipObj;
            break;
          }
        }
      }

      // Tier 2: Dailymotion Recent 7-day fallback (or 365d when story references an old clip)
      if (!beatClipMap[bi] && clips.length < 3) {
        const dmDays = allowOlderReference ? 365 : 7;
        const createdAfter = Math.floor(Date.now() / 1000) - dmDays * 86400;
        for (const q of beatQueries.slice(0, 2)) {
          if (beatClipMap[bi]) break;
          try {
            const dmUrl = `https://api.dailymotion.com/videos?search=${encodeURIComponent(
              q
            )}&created_after=${createdAfter}&fields=id,title,duration,owner.screenname,url&limit=6&sort=relevance`;
            const dmRes = await fetch(dmUrl, { headers: { "User-Agent": "Mozilla/5.0" } });
            if (!dmRes.ok) continue;
            const dmJson = await dmRes.json();
            const candidates = (dmJson?.list || [])
              .filter(
                (v) =>
                  v?.id &&
                  !usedVideoIds.has(`dm:${v.id}`) &&
                  isModernIncidentTitle(v.title, story.headline, { allowOlderReference }) &&
                  Number(v.duration || 0) >= 12 &&
                  Number(v.duration || 0) <= 420
              )
              .map((v) => ({
                v,
                rel: scoreCandidateTitleRelevance(v.title, story, q),
              }))
              .filter(({ rel }) => rel.hits >= 1)
              .sort((a, bItem) => bItem.rel.score - a.rel.score)
              .map(({ v }) => v);
            console.log(`[WORLD-NEWS] Beat ${bi + 1} Tier 2 Dailymotion (${dmDays}d) "${q}" -> ${candidates.length} relevant candidate(s)`);
            for (const v of candidates.slice(0, 2)) {
              usedVideoIds.add(`dm:${v.id}`);
              const clipObj = await tryDownloadYtOrDm({
                targetUrl: v.url || `https://www.dailymotion.com/video/${v.id}`,
                totalDur: Number(v.duration || 60),
                credit: String(v["owner.screenname"] || "Dailymotion News"),
                useImpersonate: true,
                maxAgeDays: allowOlderReference ? 0 : dmDays + 1,
              });
              if (clipObj) {
                clips.push(clipObj);
                beatClipMap[bi] = clipObj;
                break;
              }
            }
          } catch (err) {
            console.warn(`[WORLD-NEWS] Dailymotion query skipped: ${err.message}`);
          }
        }
      }
    }
  } catch (err) {
    console.warn(`[WORLD-NEWS] Multi-clip video sourcing note: ${err.message}`);
  }

  for (let i = 0; i < beatCount; i++) {
    if (!beatClipMap[i] && clips.length > 0) {
      beatClipMap[i] = clips[i % clips.length];
    }
  }

  return { clips, beatClipMap };
}

async function fetchDirectConversationClip({ story, workDir, projectId }) {
  const headClean = String(story.headline || "")
    .replace(/[^\w\s-]/g, " ")
    .trim()
    .split(/\s+/)
    .slice(0, 5)
    .join(" ");
  const personA = story.subjects?.[0]?.name || "";
  const queries = Array.from(
    new Set(
      [
        personA ? `${personA} interview remarks statement` : "",
        `${headClean} press conference interview`,
        ...(Array.isArray(story.videoQueries) ? story.videoQueries : []),
      ]
        .map((q) => String(q || "").trim())
        .filter(Boolean)
    )
  ).slice(0, 3);

  const candidates = [];
  if (story.videoRefUrl) {
    candidates.push({
      url: String(story.videoRefUrl).trim(),
      duration: 60,
      credit: story.sourceName || "Submitted Clip",
    });
  }

  const allowOlderReference = storyReferencesOldVideo(story);
  const trustedRe =
    /sky|bbc|reuters|ap|espn|cnn|nbc|cbs|abc|fox|the sun|c-span|associated press|news/i;
  for (const q of queries) {
    if (candidates.length >= 4) break;
    const rows = await searchYouTubeRecentNews(q, { limit: 8, allowOlderReference });
    const ranked = rows
      .filter(
        (r) =>
          (r?.webpage_url || r?.url || r?.id) &&
          !r?.is_live &&
          isModernIncidentTitle(r.title, story.headline, { allowOlderReference }) &&
          typeof r?.duration === "number" &&
          r.duration >= 20 &&
          r.duration <= 300
      )
      .map((r) => ({
        r,
        rel: scoreCandidateTitleRelevance(r.title, story, q),
      }))
      .filter(({ rel }) => rel.hits >= 1)
      .sort((a, bItem) => {
        const at = trustedRe.test(`${a.r.uploader || ""} ${a.r.channel || ""}`) ? 2 : 0;
        const bt = trustedRe.test(`${bItem.r.uploader || ""} ${bItem.r.channel || ""}`) ? 2 : 0;
        const recWeight = { today: 10, week: 6, month: 2, archive: 0 };
        const recA = recWeight[a.r.recencyTier] ?? 0;
        const recB = recWeight[bItem.r.recencyTier] ?? 0;
        return bItem.rel.score + recB + bt - (a.rel.score + recA + at);
      })
      .map(({ r }) => r);
    for (const r of ranked.slice(0, 2)) {
      const targetUrl =
        r.webpage_url || r.url || (r.id ? `https://www.youtube.com/watch?v=${r.id}` : "");
      if (targetUrl && !candidates.some((c) => c.url === targetUrl)) {
        candidates.push({
          url: targetUrl,
          duration: Number(r.duration || 45),
          credit: String(r.uploader || r.channel || story.sourceName || "News Feed"),
          maxAgeDays: allowOlderReference ? 0 : r.recencyTier === "month" ? 31 : 15,
        });
      }
    }
  }

  for (let ci = 0; ci < Math.min(3, candidates.length); ci++) {
    const cand = candidates[ci];
    const rawAbs = path.join(workDir, `direct-${ci + 1}-raw.mp4`);
    const finalAbs = path.join(workDir, `direct-${ci + 1}.mp4`);
    const wavAbs = path.join(workDir, `direct-${ci + 1}.wav`);
    const startSec = cand.duration > 48 ? 6 : 0;
    const endSec = Math.min(cand.duration, startSec + 36);
    try {
      await downloadClipToPath(
        {
          sourceType: "url",
          sourceUrl: cand.url,
          sectionStartSec: startSec,
          sectionEndSec: endSec,
          totalDurationSec: cand.duration,
          maxAgeDays: cand.maxAgeDays || 0,
        },
        rawAbs
      );
      if (!fs.existsSync(rawAbs)) continue;

      await runCommand(ffmpegPath, [
        "-y",
        "-i",
        rawAbs,
        "-t",
        "36",
        "-vf",
        "fps=30,scale='if(gt(iw,ih),min(1920,iw),min(1080,iw))':-2",
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-crf",
        "19",
        "-g",
        "15",
        "-bf",
        "0",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        "-b:a",
        "192k",
        "-movflags",
        "+faststart",
        finalAbs,
      ]);
      try {
        if (fs.existsSync(rawAbs)) fs.unlinkSync(rawAbs);
      } catch {}
      if (!fs.existsSync(finalAbs)) continue;

      const info = await probeMedia(finalAbs);
      if (
        !info.videoCodec ||
        !info.hasAudio ||
        (info.durationSec || 0) < 8 ||
        Math.min(info.width || 0, info.height || 0) < 480
      ) {
        continue;
      }

      await runCommand(ffmpegPath, [
        "-y",
        "-i",
        finalAbs,
        "-vn",
        "-acodec",
        "pcm_s16le",
        "-ar",
        "16000",
        "-ac",
        "1",
        wavAbs,
      ]);
      const whDir = path.join(workDir, `wh-direct-${ci + 1}`);
      fs.mkdirSync(whDir, { recursive: true });
      const tr = await transcribeClip(wavAbs, whDir).catch(() => ({ words: [] }));
      try {
        if (fs.existsSync(wavAbs)) fs.unlinkSync(wavAbs);
      } catch {}

      const words = Array.isArray(tr?.words) ? tr.words : [];
      if (words.length < 16) {
        console.log(
          `[WORLD-NEWS] Direct clip candidate ${ci + 1} had only ${words.length} transcribed words (<16); trying next.`
        );
        continue;
      }

      return {
        filePath: finalAbs,
        filename: `direct-${ci + 1}.mp4`,
        relPath: `work/${projectId}/direct-${ci + 1}.mp4`,
        durationSec: info.durationSec,
        credit: String(cand.credit || story.sourceName || "News Feed").slice(0, 32),
        words,
      };
    } catch (err) {
      console.warn(`[WORLD-NEWS] Direct conversation clip attempt failed: ${err.message}`);
    }
  }

  return null;
}

export async function publishWorldNews({
  newsId = "",
  newsStyle = "",
  requireRealVideo = true,
  isDemo = false,
  isDry = false,
} = {}) {
  const db = readNewsDb({ activePublishId: newsId });
  let story = null;
  if (isDemo) {
    story = buildDemoNewsStory();
  } else if (newsId) {
    story = (db.stories || []).find((s) => s.id === newsId) || null;
  } else {
    story =
      (db.stories || []).find((s) => s.status === "APPROVED") ||
      (db.stories || []).find((s) => s.status === "PENDING") ||
      null;
  }

  if (!story) {
    throw new Error(`News story "${newsId || "APPROVED"}" not found in _queue/news.json.`);
  }

  try {

  const category = normalizeNewsCategory(story.category);
  const catMeta = CATEGORY_META[category] || CATEGORY_META.world;
  let resolvedStyle = normalizeNewsStyle(
    newsStyle && newsStyle !== "auto" ? newsStyle : story.newsStyle || "tabloid-brief"
  );

  const badDescRe =
    /\b(newspaper|news agency|television network|website|magazine|publication|broadcasting|currency|banknote|calendar year|day of the week|disambiguation|month of the year|unit of)\b/i;
  if (Array.isArray(story.subjects)) {
    story = {
      ...story,
      subjects: story.subjects.filter(
        (s) =>
          s?.name &&
          !NON_ENTITY_STOPWORDS.has(s.name) &&
          !badDescRe.test(String(s.role || ""))
      ),
    };
  }

  const projectId = `${new Date().toISOString().slice(0, 10)}_${toKebab(story.headline || story.id).slice(0, 34)}-${isDemo ? "newsdemo" : "news"}`;
  const workDir = path.join(PATHS.automation, ".tmp-autopilot", projectId);
  fs.mkdirSync(workDir, { recursive: true });

  console.log(`[WORLD-NEWS] Producing "${story.headline}" (${catMeta.label}, style=${resolvedStyle}, demo=${isDemo})...`);

  const portraitCache = new Map();
  const mediaFiles = {};
  let imgCounter = 0;

  const extraEntityWords = [
    ...(story.subjects || []).map((s) => s.name),
    ...(story.headline || "").split(/\s+/).filter((w) => w.length >= 5),
  ];

  let renderedBeats = [];
  let effectiveMusicRel;
  let effectiveMusicVolume = 0.08;

  // Attempt Direct Conversation / Interview Clip mode when requested
  let directClipUsed = false;
  if (resolvedStyle === "direct-clip" && !isDemo) {
    const directRes = await fetchDirectConversationClip({ story, workDir, projectId });
    if (directRes) {
      directClipUsed = true;
      mediaFiles[directRes.filename] = directRes.filePath;
      effectiveMusicVolume = 0;

      const totalMs = Math.max(8000, Math.round(directRes.durationSec * 1000));
      const beatCount = directRes.durationSec >= 18 ? 3 : 2;
      const chunkMs = totalMs / beatCount;
      for (let i = 0; i < beatCount; i++) {
        const winStartMs = Math.round(i * chunkMs);
        const winEndMs = Math.round((i + 1) * chunkMs);
        const startFrame = Math.min(
          Math.max(0, Math.floor(directRes.durationSec * FPS) - 60),
          Math.round((winStartMs / 1000) * FPS)
        );
        const beatFrames = Math.max(
          48,
          Math.round(((winEndMs - winStartMs) / 1000) * FPS)
        );
        const sliceWords = directRes.words
          .filter((w) => w.startMs >= winStartMs && w.startMs < winEndMs)
          .map((w) => ({
            ...w,
            startMs: Math.max(0, w.startMs - winStartMs),
            endMs: Math.max(40, w.endMs - winStartMs),
          }));
        const enriched = enrichCaptionWordEmphasis(sliceWords, extraEntityWords);
        const captions = buildCaptionPages(enriched, extraEntityWords);
        renderedBeats.push({
          id: `beat-${i + 1}`,
          layout: "full",
          keepOriginalAudio: true,
          text: sliceWords.map((w) => w.text).join(" ") || story.headline,
          bgVideoSrc: directRes.relPath,
          bgVideoStartFrame: startFrame,
          videoCredit: directRes.credit,
          speakerName: story.subjects?.[0]?.name || "",
          speakerRole: story.subjects?.[0]?.role || "",
          subjects: story.subjects?.slice(0, 1) || [],
          highlightStat: "",
          lowerThird: "",
          motion: "none",
          transition: "none",
          transitionFrames: 0,
          sfx: "none",
          durationInFrames: beatFrames,
          audioSrc: undefined,
          captions,
        });
      }
      console.log(
        `[WORLD-NEWS] Direct conversation clip locked (${directRes.durationSec.toFixed(1)}s, ${directRes.words.length} transcribed words).`
      );
    } else {
      console.log(`[WORLD-NEWS] No clear direct conversation clip found; falling back to tabloid-brief.`);
      resolvedStyle = "tabloid-brief";
    }
  }

  if (!directClipUsed) {
    const needsExpand =
      !isDemo &&
      ((story.beats?.length || 0) < 3 ||
        (resolvedStyle === "deep-brief" && (story.beats?.length || 0) < 4) ||
        !(story.beats || []).some((b) => String(b?.videoQuery || "").trim()));
    if (needsExpand) {
      try {
        const expanded = await generateAddictiveNewsScript({
          headline: story.headline,
          summary: story.summary,
          sourceName: story.sourceName,
          category,
          subjects: story.subjects || [],
          newsStyle: resolvedStyle,
        });
        story = {
          ...story,
          hookHeadline: expanded.hookHeadline || story.hookHeadline,
          viralTitle: expanded.viralTitle || story.viralTitle,
          summary: expanded.summary || story.summary,
          hashtags: expanded.hashtags?.length ? expanded.hashtags : story.hashtags,
          youtubeTags: expanded.youtubeTags?.length ? expanded.youtubeTags : story.youtubeTags,
          youtubeDescription: expanded.youtubeDescription || story.youtubeDescription,
          videoQueries: expanded.videoQueries || story.videoQueries || [],
          beats: expanded.beats?.length ? expanded.beats : story.beats,
          llmProvider: expanded.provider,
        };
      } catch (err) {
        console.warn(`[WORLD-NEWS] Story auto-expansion skipped: ${err.message}`);
      }
    }

    // Resolve/download real photos for every named subject (fallback portraits only)
    if (isDemo) {
      for (const s of story.subjects || []) {
        const pName = `demo-portrait-${++imgCounter}.jpg`;
        const pAbs = path.join(workDir, pName);
        const col = imgCounter % 2 === 1 ? "#1e3a8a" : "#7c2d12";
        await runCommand(ffmpegPath, [
          "-y",
          "-f",
          "lavfi",
          "-i",
          `color=c=${col}:s=600x720:d=1`,
          "-frames:v",
          "1",
          pAbs,
        ]);
        if (fs.existsSync(pAbs)) {
          mediaFiles[pName] = pAbs;
          portraitCache.set(s.name.toLowerCase(), `work/${projectId}/${pName}`);
        }
      }
    } else {
      const allSubjects = [];
      for (const s of story.subjects || []) allSubjects.push(s);
      for (const b of story.beats || []) {
        for (const s of b.subjects || []) allSubjects.push(s);
      }
      for (const subj of allSubjects) {
        const key = String(subj?.name || "").trim().toLowerCase();
        if (!key || portraitCache.has(key)) continue;
        let imgUrl = subj.imageUrl || "";
        if (!imgUrl) {
          const wikiHit = await resolveWikipediaPortrait(subj.name);
          if (wikiHit?.imageUrl) imgUrl = wikiHit.imageUrl;
        }
        if (imgUrl) {
          const fname = `subj-${++imgCounter}.jpg`;
          const abs = path.join(workDir, fname);
          if (await downloadImageSafe(imgUrl, abs)) {
            mediaFiles[fname] = abs;
            portraitCache.set(key, `work/${projectId}/${fname}`);
          }
        }
      }
    }

    let sharedHeroBgRel;
    if (!isDemo && story.heroImageUrl) {
      const heroAbs = path.join(workDir, "hero-bg.jpg");
      if (await downloadImageSafe(story.heroImageUrl, heroAbs)) {
        mediaFiles["hero-bg.jpg"] = heroAbs;
        sharedHeroBgRel = `work/${projectId}/hero-bg.jpg`;
      }
    }

    const rawBeatsInput =
      Array.isArray(story.beats) && story.beats.length > 0 ? story.beats : buildDemoNewsStory().beats;
    const rawBeats = sanitizeNewsBeats(rawBeatsInput, story.headline, story.sourceName);

    const { clips: videoClips, beatClipMap } = await fetchBeatMatchedVideoClips({
      story,
      beats: rawBeats,
      workDir,
      projectId,
      isDemo,
    });
    for (const clip of videoClips) {
      mediaFiles[clip.filename] = clip.filePath;
    }
    console.log(
      `[WORLD-NEWS] Sourced ${videoClips.length} real moving video clip(s)${
        videoClips.length ? ` (${videoClips.map((c) => `${c.filename}:${c.durationSec.toFixed(1)}s`).join(", ")})` : ""
      }.`
    );

    if (requireRealVideo && !isDemo && videoClips.length === 0) {
      console.warn(`[WORLD-NEWS] Skipping "${story.headline}" — 0 verified real video clips available.`);
      try {
        fs.rmSync(workDir, { recursive: true, force: true });
      } catch {}
      return { skippedNoVideo: true, storyId: story.id, headline: story.headline };
    }

    for (let i = 0; i < rawBeats.length; i++) {
      const b = rawBeats[i];
      const beatKey = `beat-${i + 1}`;
      const text = String(b.text || "").trim() || story.headline;

      const voAbs = path.join(workDir, `${beatKey}.mp3`);
      const synth = await synthesizeSpeechToMp3({
        text,
        outMp3Path: voAbs,
        voice: resolvedStyle === "genz-culture" ? "en-US-AndrewNeural" : catMeta.edgeVoice,
        kokoroVoice: resolvedStyle === "genz-culture" ? "am_michael" : catMeta.defaultVoice,
        speed: resolvedStyle === "genz-culture" ? 1.12 : 1.07,
      });

      let durSec = Math.max(2.4, text.split(/\s+/).length / 2.65 + 0.55);
      let audioRel;
      let words = [];
      if (synth.ok && fs.existsSync(voAbs)) {
        const info = await probeMedia(voAbs);
        if (info.durationSec > 0.5) durSec = info.durationSec + 0.3;
        mediaFiles[`${beatKey}.mp3`] = voAbs;
        audioRel = `work/${projectId}/${beatKey}.mp3`;
        try {
          const whDir = path.join(workDir, `wh-${beatKey}`);
          fs.mkdirSync(whDir, { recursive: true });
          const tr = await transcribeClip(voAbs, whDir);
          words = tr.words || [];
        } catch {}
      }

      if (words.length < 2) {
        const tokensList = text.split(/\s+/).filter(Boolean);
        const totalMs = Math.round(durSec * 1000) - 80;
        const step = Math.max(120, Math.floor(totalMs / Math.max(1, tokensList.length)));
        words = tokensList.map((w, j) => ({
          text: w,
          startMs: j * step,
          endMs: j === tokensList.length - 1 ? totalMs : (j + 1) * step,
        }));
      }

      const enrichedWords = enrichCaptionWordEmphasis(words, extraEntityWords);
      const captions = buildCaptionPages(enrichedWords, extraEntityWords);

      const bgRel = sharedHeroBgRel;

      const mappedSubjects = (b.subjects || []).map((s) => ({
        name: s.name,
        role: s.role,
        imageSrc: portraitCache.get(String(s.name || "").toLowerCase()) || undefined,
        accentColor: i % 2 === 0 ? catMeta.primary : catMeta.accent,
      }));

      const beatDurationFrames = Math.max(48, Math.round(durSec * FPS));
      let bgVideoSrc;
      let bgVideoStartFrame = 0;
      let secondaryVideoSrc;
      let secondaryVideoStartFrame = 0;
      let videoCredit = "";
      const desiredLayout = b.layout || (i % 2 === 1 ? "split" : "full");
      let beatLayout = "full";

      const primaryClip = beatClipMap[i] || (videoClips.length ? videoClips[i % videoClips.length] : null);
      if (primaryClip) {
        const pTotalFrames = Math.floor((primaryClip.durationSec || 15) * FPS);
        const pMaxStart = Math.max(0, pTotalFrames - beatDurationFrames - 10);
        bgVideoSrc = primaryClip.relPath;
        bgVideoStartFrame = pMaxStart > 0 ? Math.min(pMaxStart, Math.round(i * 3.2 * FPS) % pMaxStart) : 0;
        videoCredit = primaryClip.credit || story.sourceName || "";

        if (
          resolvedStyle !== "tabloid-brief" &&
          resolvedStyle !== "genz-culture" &&
          desiredLayout === "split" &&
          (videoClips.length >= 2 || primaryClip.durationSec >= 14)
        ) {
          const secondaryClip =
            videoClips.length >= 2 ? videoClips[(i + 1) % videoClips.length] : primaryClip;
          const sTotalFrames = Math.floor((secondaryClip.durationSec || 15) * FPS);
          const sMaxStart = Math.max(0, sTotalFrames - beatDurationFrames - 10);
          beatLayout = "split";
          secondaryVideoSrc = secondaryClip.relPath;
          secondaryVideoStartFrame =
            sMaxStart > 0
              ? Math.min(
                  sMaxStart,
                  videoClips.length >= 2
                    ? Math.round((i + 0.5) * 2.5 * FPS) % sMaxStart
                    : (bgVideoStartFrame + 6 * FPS) % sMaxStart
                )
              : 0;
        }
      }

      const speakerName = String(b.speakerName || "").trim() || mappedSubjects[0]?.name || "";
      const speakerRole = String(b.speakerRole || "").trim() || mappedSubjects[0]?.role || "";

      renderedBeats.push({
        id: b.id || beatKey,
        layout: beatLayout,
        text,
        videoQuery: b.videoQuery || "",
        visualPrompt: b.visualPrompt,
        bgImageSrc: bgRel,
        bgVideoSrc,
        bgVideoStartFrame,
        secondaryVideoSrc,
        secondaryVideoStartFrame,
        videoCredit,
        speakerName,
        speakerRole,
        subjects: mappedSubjects,
        highlightStat: b.highlightStat || "",
        lowerThird: b.lowerThird || "",
        motion: b.motion || "zoom-in",
        transition: "none",
        transitionFrames: 0,
        sfx: b.sfx || (i === 0 ? "boom" : "none"),
        durationInFrames: beatDurationFrames,
        audioSrc: audioRel,
        captions,
      });
    }

    const musicDir = path.join(PATHS.automation, "public", "audio", "music");
    if (fs.existsSync(musicDir)) {
      const tracks = fs.readdirSync(musicDir).filter((f) => /\.(mp3|wav|m4a)$/i.test(f));
      if (tracks.length > 0) {
        effectiveMusicRel = `audio/music/${tracks[Math.floor(Math.random() * tracks.length)]}`;
      }
    }
  }

  const serveUrl = await getBundleUrl();
  const publicStageDir = path.join(serveUrl, "public", "work", projectId);
  fs.mkdirSync(publicStageDir, { recursive: true });
  for (const [fname, srcAbs] of Object.entries(mediaFiles)) {
    if (srcAbs && fs.existsSync(srcAbs)) {
      fs.copyFileSync(srcAbs, path.join(publicStageDir, fname));
    }
  }

  const inputProps = {
    projectId,
    category,
    region: normalizeNewsRegion(story.region),
    newsStyle: resolvedStyle,
    headline: story.headline,
    kicker: "BREAKING",
    sourceName: story.sourceName || "QAB News Desk",
    brandName: tokens.brand.displayName,
    brandHandle: tokens.channel.handle,
    fps: FPS,
    durationInFrames: 0,
    beats: renderedBeats,
    musicSrc: effectiveMusicRel,
    musicBaseVolume: effectiveMusicVolume,
  };

  const composition = await selectComposition({
    serveUrl,
    id: "QabNewsShort",
    inputProps,
  });

  const exportsDir = path.join(PATHS.shortsDir, projectId, "04_exports");
  fs.mkdirSync(exportsDir, { recursive: true });
  const rawMp4 = path.join(exportsDir, `${projectId}_PREMASTER.mp4`);
  const finalMp4 = path.join(exportsDir, `${projectId}_FINAL.mp4`);
  const thumbJpg = path.join(exportsDir, `${projectId}_THUMB.jpg`);

  console.log(`[WORLD-NEWS] Rendering ${composition.durationInFrames} frames (${(composition.durationInFrames / FPS).toFixed(1)}s) @ 1080x1920...`);
  let lastPct = -1;
  await renderMedia({
    composition,
    serveUrl,
    codec: "h264",
    crf: 18,
    pixelFormat: "yuv420p",
    outputLocation: rawMp4,
    inputProps,
    onProgress: ({ progress }) => {
      const pct = Math.floor(progress * 100);
      if (pct >= lastPct + 20 || pct === 100) {
        lastPct = pct;
        console.log(`[WORLD-NEWS] Render progress: ${pct}%`);
      }
    },
  });

  await runCommand(ffmpegPath, [
    "-y",
    "-i",
    rawMp4,
    "-c:v",
    "copy",
    "-af",
    "loudnorm=I=-14:TP=-1.0:LRA=11",
    "-c:a",
    "aac",
    "-b:a",
    "192k",
    finalMp4,
  ]);
  if (fs.existsSync(rawMp4)) fs.unlinkSync(rawMp4);

  await runCommand(ffmpegPath, [
    "-y",
    "-ss",
    "1.2",
    "-i",
    finalMp4,
    "-frames:v",
    "1",
    "-q:v",
    "3",
    thumbJpg,
  ]);

  fs.rmSync(publicStageDir, { recursive: true, force: true });
  console.log(`[WORLD-NEWS] Final MP4 ready: ${finalMp4}`);

  let youtubeUrl = "";
  if (!isDry && !isDemo && checkYouTubeAuthFiles().ready) {
    const viral = buildViralHashtagsAndTags({
      category,
      entities: (story.subjects || []).map((s) => s.name),
      headline: story.headline,
      baseTags: story.youtubeTags || [],
    });
    if (!process.env.YOUTUBE_CATEGORY_ID) {
      process.env.YOUTUBE_CATEGORY_ID = viral.youtubeCategoryId;
    }
    const up = await uploadShortToYouTube({
      projectId,
      videoPath: finalMp4,
      thumbnailPath: thumbJpg,
      formatLabel: `World News · ${catMeta.displayName}`,
      candidate: {
        clipId: `worldnews:${story.id}`,
        streamerName: story.subjects?.[0]?.name || catMeta.displayName,
        streamerHandle: story.sourceName || tokens.channel.handle,
        platform: "NEWS",
        sourceUrl: story.sourceUrl || "",
        title: story.headline,
      },
      direction: {
        hookHeadline: story.hookHeadline || story.headline.toUpperCase(),
        youtubeTitle: story.viralTitle || `${story.headline.slice(0, 82)} #shorts`,
        youtubeDescription:
          story.youtubeDescription || `${story.headline}\n\n${viral.hashtagsLine}`,
        tags: viral.youtubeTags,
      },
    });
    youtubeUrl = up?.youtubeUrl || "";
  }

  if (!isDemo && !isDry && Array.isArray(db.stories)) {
    const finalStatus = youtubeUrl ? "PUBLISHED" : "RENDERED";
    const remaining = db.stories.filter((s) => s.id !== story.id);
    const nextHistory = [
      {
        id: story.id,
        headline: story.headline,
        category,
        newsStyle: resolvedStyle,
        status: finalStatus,
        youtubeUrl: youtubeUrl || "",
        finishedAt: new Date().toISOString(),
      },
      ...(db.history || []).filter((h) => h?.id && h.id !== story.id),
    ];
    writeNewsDb({ ...db, stories: remaining, history: nextHistory });
    console.log(`[WORLD-NEWS] Archived "${story.headline}" (${finalStatus}, ${resolvedStyle}) and cleared from active desk.`);

    try {
      await scoutWorldwideNews({ category: "all", limit: 6 });
    } catch (err) {
      console.warn(`[WORLD-NEWS] Post-publish replenishment warning: ${err.message}`);
    }
  }

  return { projectId, finalMp4, thumbJpg, youtubeUrl, newsStyle: resolvedStyle };
  } catch (err) {
    if (!isDemo && !isDry && story?.id) {
      try {
        const curDb = readNewsDb({ activePublishId: story.id });
        const remaining = (curDb.stories || []).filter((s) => s.id !== story.id);
        const nextHistory = [
          {
            id: story.id,
            headline: story.headline || "",
            category: normalizeNewsCategory(story.category),
            status: "FAILED",
            youtubeUrl: "",
            finishedAt: new Date().toISOString(),
          },
          ...(curDb.history || []).filter((h) => h?.id && h.id !== story.id),
        ];
        writeNewsDb({ ...curDb, stories: remaining, history: nextHistory });
        console.warn(`[WORLD-NEWS] Marked failed story "${story.headline}" as FAILED in history.`);
      } catch {}
    }
    throw err;
  }
}

export function scoreStoryForAutopilot(story) {
  if (!story) return 0;
  let score = 0;
  if (story.status === "APPROVED") score += 100;
  if (story.isTrending) score += 5;
  if (String(story.videoRefUrl || "").trim()) score += 3;
  if (Array.isArray(story.subjects) && story.subjects.length > 0) score += 2;
  if (
    /\b(says|tells|warns|slams|speaks|interview|video|watch|captured|moment|summons|announces)\b/i.test(
      story.headline || ""
    )
  ) {
    score += 2;
  }
  const ageHrs = story.pubDate
    ? Math.max(0, (Date.now() - Date.parse(story.pubDate)) / 3_600_000)
    : 12;
  if (!Number.isNaN(ageHrs)) {
    if (ageHrs <= 6) score += 3;
    else if (ageHrs <= 12) score += 2;
    else if (ageHrs <= 24) score += 1;
  }
  if (String(story.summary || "").length > 40) score += 1;
  if (Array.isArray(story.beats) && story.beats.length >= 3) score += 1;
  return score;
}

export function selectAutopilotNewsStyle(story, requestedStyle = "auto") {
  const req = String(requestedStyle || "").trim().toLowerCase();
  if (req && req !== "auto" && VALID_NEWS_STYLES.has(req)) return req;
  if (story?.category === "genz" || story?.category === "campus") {
    return "genz-culture";
  }
  const h = String(story?.headline || "");
  if (
    /\b(interview|press conference|tells|speaks|remarks|quote)\b/i.test(h) &&
    (story?.videoRefUrl || (story?.subjects?.length || 0) > 0)
  ) {
    return "direct-clip";
  }
  if (String(story?.summary || "").length > 170 && (story?.subjects?.length || 0) >= 2) {
    return "deep-brief";
  }
  return "tabloid-brief";
}

export async function runWorldNewsAutopilot({
  category = "all",
  region = "global",
  maxPosts = 1,
  newsStyle = "auto",
  isDemo = false,
  isDry = false,
} = {}) {
  const catFilter = category && category !== "all" ? normalizeNewsCategory(category) : "all";
  const resolvedRegion = normalizeNewsRegion(region);
  let db = readNewsDb();
  const matchesFilter = (s) =>
    (s.status === "APPROVED" || s.status === "PENDING") &&
    (catFilter === "all" || normalizeNewsCategory(s.category) === catFilter) &&
    (resolvedRegion === "global" || normalizeNewsRegion(s.region) === resolvedRegion);
  let pool = (db.stories || []).filter(matchesFilter);

  if (pool.length < 3 && !isDemo) {
    console.log(
      `[WORLD-NEWS] Autopilot scouting fresh stories (category=${catFilter}, region=${resolvedRegion})...`
    );
    await scoutWorldwideNews({ category: catFilter, region: resolvedRegion, newsStyle, limit: 8 });
    db = readNewsDb();
    pool = (db.stories || []).filter(matchesFilter);
  }

  const ranked = [...pool].sort((a, b) => scoreStoryForAutopilot(b) - scoreStoryForAutopilot(a));
  const limitPosts = Math.max(1, Math.min(3, Number(maxPosts) || 1));
  const maxAttempts = Math.min(ranked.length, Math.max(4, limitPosts * 4));
  const results = [];
  let publishedCount = 0;

  for (let idx = 0; idx < maxAttempts && publishedCount < limitPosts; idx++) {
    const cand = ranked[idx];
    const pickedStyle = selectAutopilotNewsStyle(cand, newsStyle);
    console.log(
      `[WORLD-NEWS] Autopilot attempt ${idx + 1}/${maxAttempts}: "${cand.headline}" (score=${scoreStoryForAutopilot(
        cand
      )}, style=${pickedStyle})`
    );
    const res = await publishWorldNews({
      newsId: cand.id,
      newsStyle: pickedStyle,
      requireRealVideo: !isDemo,
      isDemo,
      isDry,
    });
    if (res?.skippedNoVideo) {
      if (!isDemo && !isDry) {
        const curDb = readNewsDb();
        const remaining = (curDb.stories || []).filter((s) => s.id !== cand.id);
        const nextHistory = [
          {
            id: cand.id,
            headline: cand.headline,
            category: normalizeNewsCategory(cand.category),
            status: "SKIPPED_NO_VIDEO",
            youtubeUrl: "",
            finishedAt: new Date().toISOString(),
          },
          ...(curDb.history || []).filter((h) => h?.id && h.id !== cand.id),
        ];
        writeNewsDb({ ...curDb, stories: remaining, history: nextHistory });
      }
      continue;
    }
    results.push(res);
    publishedCount++;
  }

  console.log(
    `[WORLD-NEWS] Autopilot finished: published=${publishedCount}/${limitPosts} story(ies).`
  );
  return { publishedCount, results };
}

const isMain =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  const argv = process.argv.slice(2);
  const isScout = argv.includes("--scout");
  const isAutopilot = argv.includes("--autopilot");
  const isDemo = argv.includes("--demo");
  const isDry = argv.includes("--dry-run") || isDemo;
  const catArg =
    argv.find((a) => a.startsWith("--category="))?.split("=")[1] ||
    process.env.NEWS_CATEGORY ||
    "all";
  const regionArg =
    argv.find((a) => a.startsWith("--region="))?.split("=")[1] ||
    process.env.NEWS_REGION ||
    "global";
  const idArg =
    argv.find((a) => a.startsWith("--publish-id="))?.split("=")[1] ||
    process.env.NEWS_ID ||
    "";
  const styleArg =
    argv.find((a) => a.startsWith("--style="))?.split("=")[1] ||
    process.env.NEWS_STYLE ||
    (isAutopilot ? "auto" : "tabloid-brief");
  const maxPostsArg = Number(
    argv.find((a) => a.startsWith("--max-posts="))?.split("=")[1] ||
      process.env.NEWS_MAX_POSTS ||
      "1"
  );

  if (isScout) {
    await scoutWorldwideNews({ category: catArg, region: regionArg, newsStyle: styleArg, limit: 8 });
  } else if (isAutopilot) {
    await runWorldNewsAutopilot({
      category: catArg,
      region: regionArg,
      maxPosts: maxPostsArg,
      newsStyle: styleArg,
      isDemo,
      isDry,
    });
  } else {
    await publishWorldNews({ newsId: idArg, newsStyle: styleArg, isDemo, isDry });
  }
}
