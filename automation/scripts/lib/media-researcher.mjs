import fs from "node:fs";
import { PATHS, runCommand, ytDlpCmd } from "./env.mjs";
import { generateFreeLlmJson } from "./free-llm.mjs";
import { extractEmbeddedXUrlsFromHtml, fetchFreeXPost, parseXPostUrl } from "./x-media.mjs";

const BLOCKED_IMAGE_RE =
  /(?:J6_coFbogxhRI9iM864NL_liGXvsQp2AupsKei7z0cNNfDvGUmWUy20nuUhkREQyrpY4bEeIBuc|favicon|sprite|\.svg(?:\?|$)|brand[_-]?logo|site[_-]?logo|default[_-]?avatar|blank|spacer|1x1|pixel|tracking|badge|icon[_-]?(?:16|24|32|48))/i;

const BLOCKED_COMMONS_TITLE_RE =
  /(?:flag|coat[_\s]of[_\s]arms|map|logo|icon|emblem|seal|signature|diagram|chart|graph|screenshot|banner|blank|stub|placeholder|\.svg$)/i;

const FILENAME_STOPWORDS = new Set([
  "the", "and", "for", "from", "with", "file", "jpg", "jpeg", "png", "webp", "photo", "portrait", "image", "crop", "cropped",
]);

function escapeRegExp(s = "") {
  return String(s || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function normEntityText(str = "") {
  return String(str || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/file:|https?:\/\/[^\s]+/gi, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function matchesEntityInFilename(text = "", entityName = "") {
  const hay = normEntityText(text);
  const nameTokens = normEntityText(entityName)
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !FILENAME_STOPWORDS.has(w));
  if (!hay || nameTokens.length === 0) return false;
  const hasWord = (tok) => new RegExp(`(?:^| )${escapeRegExp(tok)}(?:$| )`).test(hay);
  if (nameTokens.length <= 2) {
    return nameTokens.every(hasWord);
  }
  const lastTok = nameTokens[nameTokens.length - 1];
  const hitCount = nameTokens.filter(hasWord).length;
  return hasWord(lastTok) && hitCount >= 2;
}

const BLOCKED_QUERY_NOISE_RE =
  /\b(fortnite|minecraft|roblox|gta|music video|lyric video|visualizer|type beat|parody|spoof|concept trailer|reaction)\b/i;

function decodeHtmlAttr(raw = "") {
  return String(raw || "")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .trim();
}

function isUsableEditorialImageUrl(rawUrl = "") {
  const clean = String(rawUrl || "").trim();
  if (!/^https?:\/\//i.test(clean)) return false;
  if (clean.length > 900) return false;
  if (BLOCKED_IMAGE_RE.test(clean)) return false;
  return true;
}

/**
 * Extracts embedded article video sources (og:video, <video>/<source> MP4s, YouTube & Dailymotion iframes).
 */
export function extractArticleVideosFromHtml(html = "", baseUrl = "", max = 3) {
  const out = [];
  const seen = new Set();
  const addVideo = (rawUrl, kind) => {
    const clean = decodeHtmlAttr(rawUrl);
    if (!clean) return;
    try {
      const resolved = baseUrl ? new URL(clean, baseUrl).href : clean;
      if (!/^https?:\/\//i.test(resolved)) return;
      const key = resolved.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      out.push({ url: resolved, kind });
    } catch {}
  };

  for (const tag of html.match(/<meta\b[^>]{4,600}>/gi) || []) {
    const propMatch = /(?:property|name)\s*=\s*["']([^"']+)["']/i.exec(tag);
    const key = String(propMatch?.[1] || "").toLowerCase().trim();
    if (
      key !== "og:video" &&
      key !== "og:video:url" &&
      key !== "og:video:secure_url" &&
      key !== "twitter:player:stream"
    ) {
      continue;
    }
    const contentMatch = /content\s*=\s*["']([^"']+)["']/i.exec(tag);
    if (contentMatch?.[1] && /\.(?:mp4|m3u8|mov|webm)(?:\?|$)/i.test(contentMatch[1])) {
      addVideo(contentMatch[1], "direct");
    }
  }

  for (const m of String(html || "").matchAll(/<(?:video|source)\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/gi)) {
    if (/\.(?:mp4|m3u8|mov|webm)(?:\?|$)/i.test(m[1])) {
      addVideo(m[1], "direct");
    }
  }

  for (const m of String(html || "").matchAll(
    /https?:\/\/(?:www\.)?(?:youtube\.com\/embed\/|youtu\.be\/)([A-Za-z0-9_-]{11})/gi
  )) {
    addVideo(`https://www.youtube.com/watch?v=${m[1]}`, "youtube");
  }

  for (const m of String(html || "").matchAll(
    /https?:\/\/(?:www\.)?dailymotion\.com\/embed\/video\/([A-Za-z0-9]+)/gi
  )) {
    addVideo(`https://www.dailymotion.com/video/${m[1]}`, "dailymotion");
  }

  return out.slice(0, max);
}

/**
 * Resolves Google News / publisher redirects where possible and extracts
 * editorial article photos (og:image, twitter:image, itemprop=image), X links, and embedded videos.
 */
export async function scrapeArticleBundle(sourceUrl, { timeoutMs = 9000 } = {}) {
  const raw = String(sourceUrl || "").trim();
  if (!/^https?:\/\//i.test(raw)) return { images: [], xUrls: [], articleVideos: [] };

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), Math.max(2500, Number(timeoutMs) || 9000));
  try {
    const res = await fetch(raw, {
      redirect: "follow",
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.9",
      },
      signal: ctrl.signal,
    });
    if (!res.ok) return { images: [], xUrls: [], articleVideos: [] };
    const ctype = String(res.headers.get("content-type") || "").toLowerCase();
    if (ctype && !ctype.includes("html") && !ctype.includes("xml") && !ctype.includes("text")) {
      return { images: [], xUrls: [], articleVideos: [] };
    }
    const html = await res.text();
    const baseUrl = res.url || raw;
    const found = [];
    const seen = new Set();

    const pushUrl = (candidate) => {
      const decoded = decodeHtmlAttr(candidate);
      if (!decoded) return;
      try {
        const resolved = new URL(decoded, baseUrl).href;
        if (!isUsableEditorialImageUrl(resolved)) return;
        const key = resolved.toLowerCase();
        if (seen.has(key)) return;
        seen.add(key);
        found.push(resolved);
      } catch {
        // ignore invalid URL
      }
    };

    const metaTags = html.match(/<meta\b[^>]{4,600}>/gi) || [];
    for (const tag of metaTags) {
      const propMatch = /(?:property|name|itemprop)\s*=\s*["']([^"']+)["']/i.exec(tag);
      const key = String(propMatch?.[1] || "").toLowerCase().trim();
      if (
        key !== "og:image" &&
        key !== "og:image:url" &&
        key !== "og:image:secure_url" &&
        key !== "twitter:image" &&
        key !== "twitter:image:src" &&
        key !== "image"
      ) {
        continue;
      }
      const contentMatch = /content\s*=\s*["']([^"']+)["']/i.exec(tag);
      if (contentMatch?.[1]) pushUrl(contentMatch[1]);
    }

    if (found.length === 0) {
      const linkTags = html.match(/<link\b[^>]{4,400}>/gi) || [];
      for (const tag of linkTags) {
        if (!/rel\s*=\s*["']image_src["']/i.test(tag)) continue;
        const hrefMatch = /href\s*=\s*["']([^"']+)["']/i.exec(tag);
        if (hrefMatch?.[1]) pushUrl(hrefMatch[1]);
      }
    }

    const xUrls = extractEmbeddedXUrlsFromHtml(html, 3);
    const articleVideos = extractArticleVideosFromHtml(html, baseUrl, 3);
    return { images: found.slice(0, 4), xUrls, articleVideos };
  } catch {
    return { images: [], xUrls: [], articleVideos: [] };
  } finally {
    clearTimeout(timer);
  }
}

export async function scrapeArticleImages(sourceUrl, { timeoutMs = 9000 } = {}) {
  const bundle = await scrapeArticleBundle(sourceUrl, { timeoutMs });
  return bundle.images;
}

/**
 * Searches Wikimedia Commons File namespace for real editorial / public-appearance
 * photos of a public figure or news subject (helps when Wikipedia summary lacks a lead image).
 */
export async function searchWikimediaCommonsImages(query, { limit = 4, timeoutMs = 8000 } = {}) {
  const cleanQ = String(query || "").replace(/[^\w\s'.-]/g, " ").trim();
  if (!cleanQ || cleanQ.length < 3) return [];

  const endpoint =
    `https://commons.wikimedia.org/w/api.php?action=query` +
    `&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(cleanQ)}&gsrlimit=8` +
    `&prop=imageinfo&iiprop=url|size|mime|extmetadata&iiurlwidth=1280&format=json&origin=*`;

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), Math.max(2500, Number(timeoutMs) || 8000));
  try {
    const res = await fetch(endpoint, {
      headers: {
        "User-Agent": "QAB-NewsStudio/1.0 (https://github.com/alqabid/QAB)",
        Accept: "application/json",
      },
      signal: ctrl.signal,
    });
    if (!res.ok) return [];
    const json = await res.json();
    const pages = Object.values(json?.query?.pages || {});
    const out = [];
    for (const p of pages) {
      const title = String(p?.title || "");
      if (!title || BLOCKED_COMMONS_TITLE_RE.test(title)) continue;
      const info = Array.isArray(p?.imageinfo) ? p.imageinfo[0] : null;
      if (!info) continue;
      const extDesc = String(info?.extmetadata?.ImageDescription?.value || "").replace(/<[^>]+>/g, " ");
      const extObj = String(info?.extmetadata?.ObjectName?.value || "").replace(/<[^>]+>/g, " ");
      if (!matchesEntityInFilename(`${title} ${extDesc} ${extObj}`, cleanQ)) continue;
      const mime = String(info.mime || "").toLowerCase();
      if (!mime.startsWith("image/") || mime.includes("svg") || mime.includes("tiff")) continue;
      const w = Number(info.width || 0);
      const h = Number(info.height || 0);
      if (w < 400 || h < 300) continue;
      const chosenUrl = info.thumburl || info.url || "";
      if (!isUsableEditorialImageUrl(chosenUrl)) continue;
      out.push({
        imageUrl: chosenUrl,
        credit: "Wikimedia Commons",
        width: w,
        height: h,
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
 * Generates targeted YouTube & Dailymotion appearance queries for a story's named
 * public figures so news videos show the real person talking, performing, or at events
 * even when exact breaking-day footage isn't uploaded yet.
 */
export async function buildAiResearchQueries({ story = {}, persons = [], beats = [] } = {}) {
  const headline = String(story?.headline || "").trim();
  const region = String(story?.region || "global").toLowerCase();
  const category = String(story?.category || "world").toLowerCase();
  const leadPerson = String(persons[0] || story?.subjects?.[0]?.name || "").trim();
  const secondPerson = String(persons[1] || story?.subjects?.[1]?.name || "").trim();

  const deterministic = [];
  if (leadPerson) {
    deterministic.push(`${leadPerson} interview`);
    deterministic.push(`${leadPerson} speaking`);
    deterministic.push(`${leadPerson} live appearance`);
    if (region === "africa") {
      deterministic.push(`${leadPerson} Channels TV Arise News`);
      if (category === "entertainment" || category === "genz") {
        deterministic.push(`${leadPerson} Nigeria Ghana interview`);
      }
    } else if (region === "uk") {
      deterministic.push(`${leadPerson} UK interview`);
    } else if (region === "middle-east") {
      deterministic.push(`${leadPerson} Al Jazeera Sky News Arabia`);
    }
    deterministic.push(`${leadPerson} press conference`);
    if (secondPerson) {
      deterministic.push(`${secondPerson} interview`);
    }
  } else {
    const shortHead = headline
      .replace(/[^\w\s-]/g, " ")
      .trim()
      .split(/\s+/)
      .slice(0, 5)
      .join(" ");
    if (shortHead) {
      deterministic.push(`${shortHead} interview`);
      deterministic.push(`${shortHead} news report`);
    }
  }

  let llmQueries = [];
  if (headline && (leadPerson || beats.length > 0)) {
    try {
      const llm = await generateFreeLlmJson({
        systemPrompt: `You are an editorial broadcast researcher locating authentic real-life video appearances (interviews, press conferences, speeches, red carpet, live shows, news clips) of the named people in a news story.
Return strict JSON ONLY: { "queries": ["string", ...] } with 4 to 6 short YouTube search queries (3 to 7 words each).
Rules:
- ALWAYS include the exact person's full name in each query when a person is named.
- Target interviews, podcasts, press conferences, concerts, rallies, or news coverage — NEVER music videos, lyrics, trailers, gaming/Fortnite, or parodies.`,
        userPrompt: `Headline: ${headline}
Region: ${region} | Category: ${category}
People: ${persons.join(", ") || "none"}
Summary: ${String(story?.summary || "").slice(0, 220)}`,
      });
      if (Array.isArray(llm?.data?.queries)) {
        llmQueries = llm.data.queries
          .map((q) => String(q || "").replace(/["']/g, "").trim())
          .filter((q) => q.length >= 4 && !BLOCKED_QUERY_NOISE_RE.test(q));
      }
    } catch {
      // Deterministic fallback queries below still run cleanly
    }
  }

  const seen = new Set();
  const merged = [];
  for (const q of [...llmQueries, ...deterministic]) {
    const clean = String(q || "").replace(/\s+/g, " ").trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(clean);
    if (merged.length >= 6) break;
  }
  return merged;
}

async function runFallbackYtDlpFlatSearch(target, limit = 8) {
  const args = [
    "--ignore-config",
    "--no-warnings",
    "--extractor-args",
    "youtube:player_client=web,-android_sdkless",
    "--flat-playlist",
    "--dump-single-json",
    "--playlist-end",
    String(limit),
    target,
  ];
  if (PATHS.youtubeCookiesTxt && fsOrNullExists(PATHS.youtubeCookiesTxt)) {
    args.unshift("--cookies", PATHS.youtubeCookiesTxt);
  }
  try {
    const { stdout } = await runCommand(ytDlpCmd, args, { capture: true });
    const parsed = JSON.parse(String(stdout || "").replace(/^\uFEFF/, ""));
    return Array.isArray(parsed?.entries) ? parsed.entries : [];
  } catch {
    return [];
  }
}

function fsOrNullExists(p) {
  try {
    return Boolean(p && fs.existsSync(p));
  } catch {
    return false;
  }
}

/**
 * Searches YouTube across `This Year` (sp=EgQIBRAB) and general person appearances
 * for verified interviews, speeches, press conferences, and public appearances.
 */
export async function searchYouTubePersonAppearances(
  query,
  { limit = 8, filterFn = null, queryPlaylist = null } = {}
) {
  const cleanQ = String(query || "").trim();
  if (!cleanQ) return [];
  const runSearch = typeof queryPlaylist === "function" ? queryPlaylist : runFallbackYtDlpFlatSearch;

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

  const countValid = () =>
    typeof filterFn === "function" ? combined.filter((r) => filterFn(r)).length : combined.length;

  // 1. This Year YouTube search (sp=EgQIBRAB)
  const yearUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(cleanQ)}&sp=EgQIBRAB`;
  const yearRows = await runSearch(yearUrl, limit).catch(() => []);
  pushUnique(yearRows, "year");

  // 2. General ytsearch fallback for interviews/appearances of public figures with sparse recent uploads
  if (countValid() < 2) {
    const genRows = await runSearch(`ytsearch${limit}:${cleanQ}`, limit).catch(() => []);
    pushUnique(genRows, "appearance");
  }

  return combined;
}

/**
 * Searches Dailymotion over a broader window (default 365 days) for real interviews
 * and broadcast appearances of named people.
 */
export async function searchDailymotionPersonAppearances(query, { limit = 6, maxDays = 365 } = {}) {
  const cleanQ = String(query || "").trim();
  if (!cleanQ) return [];
  const createdAfter = Math.floor(Date.now() / 1000) - Math.max(7, Number(maxDays) || 365) * 86400;
  const dmUrl =
    `https://api.dailymotion.com/videos?search=${encodeURIComponent(cleanQ)}` +
    `&languages=en&created_after=${createdAfter}&fields=id,title,language,duration,owner.screenname,url&limit=${limit}&sort=relevance`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetch(dmUrl, {
      headers: { "User-Agent": "Mozilla/5.0" },
      signal: ctrl.signal,
    });
    if (!res.ok) return [];
    const json = await res.json();
    return Array.isArray(json?.list)
      ? json.list.filter((v) => !v?.language || /^en/i.test(String(v.language)))
      : [];
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Collects open-web editorial photos (article og:image/twitter:image + Wikipedia + Wikimedia Commons)
 * for named people and story coverage.
 */
export async function gatherEditorialVisuals({
  story = {},
  persons = [],
  resolveWikipediaPortrait = null,
} = {}) {
  const cleanPersons = (Array.isArray(persons) ? persons : [])
    .map((p) => String(p || "").trim())
    .filter(Boolean)
    .slice(0, 3);

  const [articleBundle, personHits] = await Promise.all([
    story?.sourceUrl && !parseXPostUrl(story.sourceUrl)
      ? scrapeArticleBundle(story.sourceUrl, { timeoutMs: 8000 })
      : Promise.resolve({ images: [], xUrls: [] }),
    Promise.all(
      cleanPersons.map(async (name) => {
        const urls = [];
        const credits = [];
        if (typeof resolveWikipediaPortrait === "function") {
          const wiki = await resolveWikipediaPortrait(name).catch(() => null);
          if (wiki?.imageUrl && isUsableEditorialImageUrl(wiki.imageUrl)) {
            urls.push(wiki.imageUrl);
            credits.push(`${name} · Wikipedia`);
          }
        }
        if (urls.length < 2) {
          const commons = await searchWikimediaCommonsImages(name, { limit: 2 }).catch(() => []);
          for (const hit of commons) {
            if (!urls.includes(hit.imageUrl)) {
              urls.push(hit.imageUrl);
              credits.push(`${name} · Wikimedia`);
            }
          }
        }
        return { name, urls, credits };
      })
    ),
  ]);

  const articleImages = articleBundle.images || [];
  const candidateXUrls = Array.from(
    new Set(
      [
        story?.xPostUrl,
        parseXPostUrl(story?.videoRefUrl) ? story.videoRefUrl : "",
        ...(articleBundle.xUrls || []),
      ]
        .map((u) => String(u || "").trim())
        .filter((u) => Boolean(parseXPostUrl(u)))
    )
  ).slice(0, 2);

  const resolvedXPosts = (
    await Promise.all(candidateXUrls.map((xu) => fetchFreeXPost(xu, { timeoutMs: 7000 }).catch(() => null)))
  ).filter(Boolean);

  const personImages = new Map();
  const allEditorialImages = [];
  const seen = new Set();

  const xVideos = [];
  const seenVideos = new Set();
  for (const xv of Array.isArray(story?.xMediaVideos) ? story.xMediaVideos : []) {
    if (xv?.url && !seenVideos.has(xv.url)) {
      seenVideos.add(xv.url);
      xVideos.push({
        url: xv.url,
        thumbnailUrl: xv.thumbnailUrl || "",
        duration: Number(xv.duration || 0),
        credit: xv.credit || story?.sourceName || "X Video",
        statusId: xv.statusId || "",
      });
    }
  }

  for (const post of resolvedXPosts) {
    const xCredit = `@${post.screenName} · X`;
    for (const v of post.videos || []) {
      if (v?.url && !seenVideos.has(v.url)) {
        seenVideos.add(v.url);
        xVideos.push({
          url: v.url,
          thumbnailUrl: v.thumbnailUrl || "",
          duration: Number(v.duration || 0),
          credit: xCredit,
          statusId: post.statusId,
        });
      }
    }
    for (const imgUrl of post.photos || []) {
      const key = String(imgUrl || "").toLowerCase();
      if (!key || seen.has(key) || !isUsableEditorialImageUrl(imgUrl)) continue;
      seen.add(key);
      allEditorialImages.push({
        url: imgUrl,
        credit: xCredit,
        person: cleanPersons[0] || post.authorName || "",
      });
    }
  }

  for (const xp of Array.isArray(story?.xMediaPhotos) ? story.xMediaPhotos : []) {
    const key = String(xp || "").toLowerCase();
    if (!key || seen.has(key) || !isUsableEditorialImageUrl(xp)) continue;
    seen.add(key);
    allEditorialImages.push({
      url: xp,
      credit: String(story?.sourceName || "X Post").slice(0, 32),
      person: cleanPersons[0] || "",
    });
  }

  for (const hit of personHits) {
    if (hit.urls.length > 0) {
      personImages.set(hit.name.toLowerCase(), hit.urls);
      hit.urls.forEach((url, idx) => {
        const key = url.toLowerCase();
        if (seen.has(key)) return;
        seen.add(key);
        allEditorialImages.push({
          url,
          credit: hit.credits[idx] || hit.name,
          person: hit.name,
        });
      });
    }
  }

  for (const url of articleImages) {
    const key = url.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    allEditorialImages.push({
      url,
      credit: String(story?.sourceName || "Editorial Photo").slice(0, 32),
      person: cleanPersons[0] || "",
    });
  }

  const xContext = resolvedXPosts
    .map((p) => `@${p.screenName}: ${p.text}`)
    .join(" | ")
    .slice(0, 360);

  return {
    articleImages,
    personImages,
    allEditorialImages,
    xVideos,
    articleVideos: articleBundle.articleVideos || [],
    xContext,
  };
}
