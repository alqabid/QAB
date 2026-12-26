/**
 * Zero-cost Multi-Source Real Visual Reference Searcher.
 * Searches Bing Images, Wikipedia PageImages, and Wikimedia Commons in parallel
 * so thumbnails always use REAL photos/posters of the actual person, film, or topic.
 *
 * Parity twin: kept identical between automation/scripts/lib/visual-search.mjs
 * and docs/api/_visual-search.js.
 */

const BLOCKED_STOCK_DOMAINS_RE =
  /\b(shutterstock|gettyimages|alamy|istockphoto|dreamstime|123rf|depositphotos|vecteezy|stock\.adobe|plus\.unsplash\.com\/premium|static\.wixstatic\.com)\b/i;

const WIKI_DISAMBIG_RE =
  /\s*\((?:\d{4}\s+)?(?:film|movie|tv series|television series|album|song|single|video game|book|novel|singer|rapper|actor|actress|musician|politician|footballer|basketball player|company|band|brand|disambiguation|american football|association football|cricketer|boxer|youtuber|streamer|entrepreneur|billionaire)\)\s*$/i;

/**
 * Strips Wikipedia disambiguation suffixes like "(2026 film)" or "(musician)"
 * while keeping the clean readable subject name ("King (2026 film)" -> "King").
 */
export function stripWikiDisambiguation(raw = "") {
  return String(raw || "")
    .replace(WIKI_DISAMBIG_RE, "")
    .replace(/\s*\(disambiguation\)\s*$/i, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Rejects watermarked stock domains, vector SVGs, GIFs, and tiny tracking URLs.
 */
export function isBlockedStockImageUrl(url = "") {
  const s = String(url || "").trim();
  if (!/^https?:\/\//i.test(s)) return true;
  if (BLOCKED_STOCK_DOMAINS_RE.test(s)) return true;
  if (/\.(?:svg|gif|ico|bmp)(?:$|\?)/i.test(s)) return true;
  if (/(?:pixel|beacon|spacer|1x1|blank|avatar_default|sprite)/i.test(s)) return true;
  return false;
}

/**
 * Parses high-res image candidates out of Bing Images search HTML.
 */
export function parseBingImageHtml(html = "", { maxResults = 12 } = {}) {
  const out = [];
  const seen = new Set();
  const str = String(html || "");
  if (!str) return out;

  // Bing encodes result metadata JSON inside m="..." attributes with &quot; escapes
  const murlMatches = str.matchAll(/murl&quot;:&quot;(https?:[^&"]+)&quot;/gi);
  for (const m of murlMatches) {
    const rawUrl = m[1]
      .replace(/\\u002f/gi, "/")
      .replace(/\\\//g, "/")
      .replace(/&amp;/g, "&")
      .trim();
    const key = rawUrl.toLowerCase();
    if (seen.has(key) || isBlockedStockImageUrl(rawUrl)) continue;
    seen.add(key);
    out.push({
      url: rawUrl,
      source: "bing-images",
      title: "",
    });
    if (out.length >= maxResults) break;
  }
  return out;
}

async function fetchTextSafe(url, timeoutMs = 6500, headers = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        Accept: "text/html,application/json,application/xhtml+xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.9",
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

async function searchBingImages(query, limit = 8) {
  const url = `https://www.bing.com/images/search?q=${encodeURIComponent(query)}&form=HDRSC2&first=1&safesearch=Moderate`;
  const html = await fetchTextSafe(url, 6500);
  return parseBingImageHtml(html, { maxResults: limit });
}

async function searchWikipediaPageImages(query, limit = 4) {
  const url =
    `https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(query)}` +
    `&gsrlimit=${limit}&prop=pageimages&piprop=original|thumbnail&pithumbsize=1280&format=json&origin=*`;
  const raw = await fetchTextSafe(url, 5500, { "User-Agent": "QABStudioVisualSearch/1.0" });
  if (!raw) return [];
  try {
    const data = JSON.parse(raw);
    const pages = Object.values(data?.query?.pages || {});
    return pages
      .map((p) => ({
        url: p?.original?.source || p?.thumbnail?.source || "",
        source: "wikipedia",
        title: String(p?.title || ""),
      }))
      .filter((x) => x.url && !isBlockedStockImageUrl(x.url));
  } catch {
    return [];
  }
}

async function searchWikimediaCommonsImages(query, limit = 4) {
  const url =
    `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(query)}` +
    `&gsrlimit=${limit}&prop=imageinfo&iiprop=url|mime|size&iiurlwidth=1280&format=json&origin=*`;
  const raw = await fetchTextSafe(url, 5500, { "User-Agent": "QABStudioVisualSearch/1.0" });
  if (!raw) return [];
  try {
    const data = JSON.parse(raw);
    const pages = Object.values(data?.query?.pages || {});
    return pages
      .map((p) => {
        const info = p?.imageinfo?.[0];
        const mime = String(info?.mime || "").toLowerCase();
        if (!mime.startsWith("image/") || mime.includes("svg") || mime.includes("gif")) return null;
        if (Number(info?.width || 0) > 0 && Number(info?.width || 0) < 500) return null;
        return {
          url: info?.thumburl || info?.url || "",
          source: "wikimedia",
          title: String(p?.title || "").replace(/^File:/i, ""),
        };
      })
      .filter((x) => x && x.url && !isBlockedStockImageUrl(x.url));
  } catch {
    return [];
  }
}

/**
 * Searches real high-res reference photos & posters across Bing Images, Wikipedia PageImages,
 * and Wikimedia Commons (zero API keys, zero cost).
 */
export async function searchTopicVisualReferences({
  topic = "",
  title = "",
  subjectType = "topic",
  extraTerms = "",
  limit = 6,
} = {}) {
  const rawTopic = String(topic || title || "").trim();
  const cleanName = stripWikiDisambiguation(rawTopic);
  if (!cleanName) return [];

  const hasFilmHint = /\b(film|movie|trailer|poster|series|season)\b/i.test(`${rawTopic} ${title}`);
  const isPerson = String(subjectType || "").toLowerCase() === "person";
  const bingQuery = [
    rawTopic.replace(/[()]/g, " ").replace(/\s+/g, " ").trim(),
    extraTerms || (hasFilmHint ? "official poster wallpaper" : isPerson ? "portrait photo" : "wallpaper editorial"),
  ]
    .filter(Boolean)
    .join(" ")
    .trim();

  const [bingRes, wikiRes, commonsRes] = await Promise.all([
    searchBingImages(bingQuery, Math.max(8, limit + 4)),
    searchWikipediaPageImages(cleanName, 4),
    searchWikimediaCommonsImages(cleanName, 4),
  ]);

  const seen = new Set();
  const merged = [];
  // Prioritize Bing real photos/posters (great for movies, current news, portraits), then Wiki/Commons
  for (const item of [...bingRes, ...wikiRes, ...commonsRes]) {
    const key = String(item?.url || "").toLowerCase();
    if (!key || seen.has(key) || isBlockedStockImageUrl(item.url)) continue;
    seen.add(key);
    merged.push(item);
    if (merged.length >= limit) break;
  }
  return merged;
}

/**
 * Safely fetches an external image URL and converts it into a validated Buffer + data URL.
 */
export async function fetchImageBufferSafe(url, { timeoutMs = 8000, maxBytes = 8 * 1024 * 1024 } = {}) {
  if (!url || isBlockedStockImageUrl(url)) return null;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        Accept: "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
      },
    });
    if (!res.ok) return null;
    const ctype = String(res.headers.get("content-type") || "").toLowerCase().split(";")[0].trim();
    if (!ctype.startsWith("image/") || ctype.includes("svg")) return null;
    const arr = await res.arrayBuffer();
    if (arr.byteLength < 6000 || arr.byteLength > maxBytes) return null;
    const buffer = Buffer.from(arr);
    const dataUrl = `data:${ctype};base64,${buffer.toString("base64")}`;
    return { buffer, mimeType: ctype, dataUrl };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
