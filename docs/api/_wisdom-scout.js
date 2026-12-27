const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

export const WISDOM_VIBES = [
  { id: "all", label: "All Wisdom" },
  { id: "stoic", label: "Stoic & Mindset" },
  { id: "musicians", label: "Musicians & Artists" },
  { id: "celebrities", label: "Celebrities & Icons" },
  { id: "real-talk", label: "Real Talk & Podcast" },
  { id: "discipline", label: "Discipline & Focus" },
];

const VIBE_QUERY_POOLS = {
  all: [
    "Denzel Washington graduation speech life lessons inspirational",
    "Steve Harvey motivational speech jump faith advice",
    "Jim Rohn discipline personal development speech",
    "Les Brown motivational speech greatness life lessons",
    "Eric Thomas motivational speech success mindset",
    "Morgan Freeman life lessons wisdom interview",
    "Kobe Bryant mamba mentality failure interview speech",
    "David Goggins discipline mental toughness speech",
  ],
  stoic: [
    "stoic wisdom full speech life lessons how to handle failure",
    "Marcus Aurelius stoicism practical life advice speech",
    "emotional discipline staying calm under pressure speech",
    "Stoic mindset overcoming hard times practical advice",
  ],
  musicians: [
    "Pharrell Williams creative advice wisdom interview",
    "Tyler the Creator inspiring speech overcoming self doubt",
    "Andre 3000 life lessons wisdom interview",
    "Kendrick Lamar mindset creative discipline interview",
    "Kobe Bryant mindset discipline interview speech",
  ],
  celebrities: [
    "Denzel Washington powerful graduation life advice speech",
    "Steve Harvey life purpose jump speech full message",
    "Morgan Freeman perspective on life wisdom interview",
    "Kobe Bryant greatness failure mindset full interview",
    "Matthew McConaughey greenlights life lessons speech",
  ],
  "real-talk": [
    "real life lessons painful truth motivational speech",
    "honest conversation about purpose struggle life advice",
    "life story overcoming rejection motivational speech",
    "practical wisdom about friends time and mindset speech",
  ],
  discipline: [
    "David Goggins discipline overcoming pain full speech",
    "stay consistent when nobody believes in you speech",
    "patience focus building your life quietly speech",
    "Jocko Willink accountability discipline life lessons",
  ],
};

const SHALLOW_TERM_RE =
  /\b(funny|memes?|pranks?|skit|comedy|dance|wallpaper|aesthetic\s+loop|reaction|lyrics?|lyric\s+video|official\s+music\s+video|official\s+video|official\s+audio|music\s+video|full\s+song|song|track|remix|diss|beef|cancel(?:led|ed|ing)?|drama|gossip|freestyle|type\s+beat|instrumental|album|single|vevo|feat\.?|ft\.?|prod\.?|concert|tour\s+vlog|playlist|lo-?fi|mixtape|trailer|pictures?|pics|unboxing|mukbang)\b/i;
const SPEECH_WISDOM_SIGNAL_RE =
  /\b(speech|speeches|motivational|motivation|wisdom|life\s+lessons?|lessons?|advice|mindset|stoic(?:ism)?|discipline|graduation|commencement|interview|podcast|talk|tedx?|sermon|inspiring|inspirational|mentality|purpose|overcom(?:e|ing)|failure|success|habits?|perspective|truth|philosophy|principles?|character|faith|resilience|growth)\b/i;
const DEEP_WISDOM_RE =
  /\b(speech|lessons?|advice|story|stories|graduation|interview|mindset|discipline|failure|fail|purpose|truth|wisdom|regret|perspective|overcom(?:e|ing)|patience|respect|struggle|inspire|inspirational|life|meaning|change)\b/gi;
const NON_LATIN_RE = /[\u0400-\u04FF\u0600-\u06FF\u0900-\u097F\u3040-\u30FF\u4E00-\u9FFF\uAC00-\uD7AF]/;
const NON_ENGLISH_PHRASE_RE =
  /\b(lebensberatung|pourquoi|comment|dans\s+la|les\s+secrets|c['’]est|aujourd['’]hui|avec\s+des|tout\s+le|allo\s+trends|conseils|motivation\s+fr|vid[eé]o\s+de|como\s+hacer|para\s+tu\s+vida|porque\s+no|das\s+leben|wie\s+man|d[eé]veloppement\s+personnel|succ[eè]s|bonheur|citation\s+du|la\s+vie\s+est|apprendre|parler|ecouter|[eé]couter)\b/i;
const NON_ENGLISH_FUNC_RE =
  /\b(avec|dans|pour|sont|mais|cette|chez|nous|vous|tr[eè]s|[eê]tre|nicht|oder|durch|sobre|entre|cuando|una|del|las|los|les|des|une|que|est|sur|aux|qui|ein|eine|der|die|das|und|mit|für|ist|von|nicht|el\s+exito|la\s+vida)\b/gi;
const ENGLISH_FUNC_RE =
  /\b(the|and|you|your|that|with|this|for|from|have|will|are|not|but|what|when|who|how|about|into|they|them|their|just|life|time|people|never|always|make|know|think|because|through|every|should|would|could)\b/gi;

/**
 * Rejects non-Latin, French, German, Spanish, or Portuguese titles/transcripts
 * so English channels never silently ingest foreign-language clips.
 */
export function isLikelyEnglishText(text = "") {
  const clean = String(text || "").trim();
  if (!clean) return true;
  if (NON_LATIN_RE.test(clean)) return false;
  if (NON_ENGLISH_PHRASE_RE.test(clean)) return false;
  const nonEnMatches = clean.match(NON_ENGLISH_FUNC_RE) || [];
  const enMatches = clean.match(ENGLISH_FUNC_RE) || [];
  if (nonEnMatches.length >= 2 && nonEnMatches.length >= enMatches.length) return false;
  return true;
}

/**
 * Strict gate ensuring Wisdom Studio only ingests genuine English motivational speeches,
 * interviews, and wisdom lessons (never bare artist names, songs, diss tracks, or gossip).
 */
export function isSpeechWisdomCandidate(title = "", durationSec = 0) {
  const clean = String(title || "").replace(/\s+/g, " ").trim();
  if (!clean) return false;
  if (!isLikelyEnglishText(clean)) return false;
  if (SHALLOW_TERM_RE.test(clean)) return false;
  const words = clean.split(/\s+/).filter((w) => /[A-Za-z0-9]/.test(w));
  if (words.length < 3) return false;
  if (!SPEECH_WISDOM_SIGNAL_RE.test(clean)) return false;
  const dur = Number(durationSec || 0);
  if (dur > 0 && dur < 18) return false;
  return true;
}

/**
 * Canonical URL key for permanent posted-video deduplication across Wisdom Studio & CI.
 */
export function normalizeWisdomUrlKey(rawUrl = "") {
  const s = String(rawUrl || "").trim();
  if (!s) return "";
  try {
    const u = new URL(s);
    const host = u.hostname.toLowerCase().replace(/^www\./, "");
    if (host === "youtu.be") {
      const id = u.pathname.replace(/^\/+|\/+$/g, "").split("/")[0];
      if (id) return `https://www.youtube.com/watch?v=${id.toLowerCase()}`;
    }
    if (host.endsWith("youtube.com")) {
      const shortsM = u.pathname.match(/^\/shorts\/([A-Za-z0-9_-]+)/i);
      if (shortsM) return `https://www.youtube.com/watch?v=${shortsM[1].toLowerCase()}`;
      const v = u.searchParams.get("v");
      if (v) return `https://www.youtube.com/watch?v=${v.toLowerCase()}`;
    }
    if (host.includes("pinterest.")) {
      const pinM = u.pathname.match(/\/pin\/(\d+)/i);
      if (pinM) return `https://www.pinterest.com/pin/${pinM[1]}`;
    }
    u.hash = "";
    return `${u.protocol}//${host}${u.pathname.replace(/\/+$/, "")}${u.search}`.toLowerCase();
  } catch {
    return s.toLowerCase().replace(/#.*$/, "").replace(/\/+$/, "");
  }
}

/**
 * Scores wisdom candidates so deep speeches, relatable life lessons, and meaningful
 * stories rank above shallow clips or meme titles.
 */
export function scoreWisdomCandidateRelevance(item = {}) {
  const title = String(item?.title || "");
  const dur = Math.max(0, Number(item?.durationSec || 0));
  let score = 45;

  const deepHits = new Set((title.match(DEEP_WISDOM_RE) || []).map((x) => x.toLowerCase()));
  score += Math.min(35, deepHits.size * 7);

  if (SHALLOW_TERM_RE.test(title)) {
    score -= 40;
  }

  if (dur >= 25 && dur <= 420) {
    score += 20;
  } else if (dur > 0 && dur < 18) {
    score -= 18;
  }

  if (item?.speaker && item.speaker !== "Speaker") {
    score += 6;
  }

  return Math.max(0, Math.min(100, score));
}

function decodeHtmlEntities(str = "") {
  return String(str)
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .trim();
}

function cleanWisdomTitle(raw = "", fallback = "Monochrome Wisdom Clip") {
  let clean = decodeHtmlEntities(String(raw || ""))
    .replace(/\s*\|\s*Pinterest.*$/i, "")
    .replace(/\s*[-–|]\s*Instagram.*$/i, "")
    .replace(/\s*\[Video\]\s*/gi, " ")
    .replace(/#[a-z0-9_]+/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (clean.includes("|")) {
    const first = clean.split("|")[0].trim();
    if (first.length >= 4) clean = first;
  }
  return clean.slice(0, 96) || fallback;
}

function guessSpeakerFromTitle(title = "") {
  const known = [
    "Denzel Washington",
    "Steve Harvey",
    "Jim Rohn",
    "Les Brown",
    "Eric Thomas",
    "Morgan Freeman",
    "Kobe Bryant",
    "David Goggins",
    "Jocko Willink",
    "Matthew McConaughey",
    "Marcus Aurelius",
    "Seneca",
    "Epictetus",
    "Simon Sinek",
    "Mel Robbins",
    "Jordan Peterson",
    "Keanu Reeves",
    "Cillian Murphy",
    "Pharrell Williams",
    "Tyler, the Creator",
    "Tyler the Creator",
    "Kendrick Lamar",
    "J. Cole",
    "J Cole",
    "Nipsey Hussle",
  ];
  const low = String(title || "").toLowerCase();
  for (const name of known) {
    if (low.includes(name.toLowerCase())) return name;
  }
  const byMatch = String(title || "").match(/^([A-Z][a-z]+(?:\s+[A-Z][a-z.'-]+){0,2})\s*[-:|]/);
  return byMatch ? byMatch[1].trim() : "Speaker";
}

function buildWisdomId(prefix = "wis", seedStr = "") {
  const slug = String(seedStr || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "")
    .slice(0, 10);
  return `${prefix}_${slug || "clip"}_${Date.now().toString(36).slice(-4)}`;
}

/**
 * Recommends Short (9:16), Creator Choice, or Long (up to 7m 16:9) based on source duration.
 */
export function adviseWisdomFormat(durationSec = 0) {
  const sec = Math.max(0, Math.round(Number(durationSec) || 0));
  if (sec <= 0) {
    return {
      recommendedMode: "short",
      maxLongSec: 420,
      badge: "Native Short Size",
      detail: "Keeps original color in crisp clarity with synced captions as a Short, or select multiple clips for a Countdown.",
    };
  }
  if (sec <= 62) {
    return {
      recommendedMode: "short",
      maxLongSec: 420,
      badge: `Fits Short (${sec}s)`,
      detail: `${sec}s fits natively as a 9:16 Full-Color Wisdom Short without trimming, or combine multiple clips into a Countdown.`,
    };
  }
  if (sec <= 420) {
    const mins = Math.max(2, Math.ceil(sec / 60));
    return {
      recommendedMode: "choice",
      maxLongSec: 420,
      badge: `Choose: Short or ${mins}m Long`,
      detail: `${sec}s is over the 60s Shorts cap. Trim the peak 55s highlight as a Short OR publish full-color wisdom (${mins}m max 7m).`,
    };
  }
  return {
    recommendedMode: "long",
    maxLongSec: 420,
    badge: "Long Clip (>7m)",
    detail: `${Math.round(sec / 60)}m exceeds the 7m ceiling. Extract the strongest 55s as a Short OR cap Long edit at 7 minutes.`,
  };
}

/**
 * Pure extractor for Pinterest pin HTML: pulls direct v1.pinimg.com MP4/HLS video stream & metadata.
 */
export function extractPinterestMediaFromHtml(html = "", finalUrl = "") {
  const src = String(html || "");
  const unescaped = src.replace(/\\u002F/gi, "/").replace(/\\\//g, "/");
  const mp4Matches = Array.from(
    unescaped.matchAll(/https:\/\/v1\.pinimg\.com\/videos\/[^"'\s<>]+\.mp4(?:\?[^"'\s<>]*)?/gi),
    (m) => m[0]
  );
  const bestMp4 =
    mp4Matches.find((u) => /_720w\.mp4/i.test(u)) ||
    mp4Matches.find((u) => /_540w\.mp4/i.test(u)) ||
    mp4Matches[0] ||
    "";
  const hlsMatch = unescaped.match(/https:\/\/v1\.pinimg\.com\/videos\/[^"'\s<>]+\.m3u8(?:\?[^"'\s<>]*)?/i);
  const hlsVideoUrl = (hlsMatch && hlsMatch[0]) || "";
  const directVideoUrl = bestMp4 || hlsVideoUrl || "";

  const ogTitle =
    (src.match(/property=["']og:title["'][^>]+content=["']([^"']+)["']/i) || [])[1] ||
    (src.match(/<title[^>]*>([^<]+)<\/title>/i) || [])[1] ||
    "";
  const ogImage =
    (src.match(/property=["']og:image["'][^>]+content=["']([^"']+)["']/i) || [])[1] ||
    (unescaped.match(/https:\/\/i\.pinimg\.com\/(?:originals|736x|564x)\/[^"'\s<>]+\.(?:jpg|jpeg|png|webp)/i) || [])[0] ||
    "";

  const normalizedUrl = String(finalUrl || "").replace(/\/sent\/?(?:\?.*)?$/i, "/");
  const pinIdMatch = normalizedUrl.match(/\/pin\/(\d+)/i);
  const title = cleanWisdomTitle(ogTitle, "Wisdom Speech Clip");
  return {
    pinId: pinIdMatch ? pinIdMatch[1] : "",
    sourceUrl: normalizedUrl,
    directVideoUrl,
    hlsVideoUrl,
    thumbnailUrl: decodeHtmlEntities(ogImage),
    title,
    speaker: guessSpeakerFromTitle(title),
    hasVideo: Boolean(directVideoUrl || hlsVideoUrl),
  };
}

async function fetchTextSafe(url, { timeoutMs = 8000 } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent": UA,
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,application/json;q=0.8,*/*;q=0.5",
        "Accept-Language": "en-US,en;q=0.9",
      },
      redirect: "follow",
      signal: ctrl.signal,
    });
    const text = await res.text().catch(() => "");
    return { ok: res.ok, url: res.url || url, status: res.status, text };
  } catch {
    return { ok: false, url, status: 0, text: "" };
  } finally {
    clearTimeout(timer);
  }
}

export async function resolvePinterestPinVideo(pinUrl, { timeoutMs = 9000 } = {}) {
  const raw = String(pinUrl || "").trim();
  if (!/^https?:\/\//i.test(raw)) return null;
  const page = await fetchTextSafe(raw, { timeoutMs });
  if (!page.text) return null;
  const meta = extractPinterestMediaFromHtml(page.text, page.url || raw);
  if (!meta.hasVideo && !meta.thumbnailUrl) return null;
  return meta;
}

export async function inspectWisdomUrl(rawUrl = "", vibeHint = "all") {
  const cleanUrl = String(rawUrl || "").trim();
  if (!/^https?:\/\//i.test(cleanUrl)) {
    throw new Error("Enter a valid https:// video link.");
  }

  let platform = "web";
  if (/pin\.it|pinterest\./i.test(cleanUrl)) platform = "pinterest";
  else if (/instagram\.com/i.test(cleanUrl)) platform = "instagram";
  else if (/facebook\.com|fb\.watch/i.test(cleanUrl)) platform = "facebook";
  else if (/dailymotion\.com|dai\.ly/i.test(cleanUrl)) platform = "dailymotion";
  else if (/youtube\.com|youtu\.be/i.test(cleanUrl)) platform = "youtube";
  else if (/tiktok\.com/i.test(cleanUrl)) platform = "tiktok";

  if (platform === "pinterest") {
    const pin = await resolvePinterestPinVideo(cleanUrl, { timeoutMs: 9500 });
    const title = pin?.title || "Pinterest Wisdom Clip";
    const durationSec = 0;
    return {
      id: buildWisdomId("wis_pin", pin?.pinId || title),
      platform: "pinterest",
      vibe: vibeHint || "real-talk",
      title,
      speaker: pin?.speaker || guessSpeakerFromTitle(title),
      sourceUrl: pin?.sourceUrl || cleanUrl,
      directVideoUrl: pin?.directVideoUrl || "",
      hlsVideoUrl: pin?.hlsVideoUrl || "",
      thumbnailUrl: pin?.thumbnailUrl || "",
      durationSec,
      formatAdvice: adviseWisdomFormat(durationSec),
      status: "READY",
      createdAt: new Date().toISOString(),
    };
  }

  if (platform === "dailymotion") {
    const idMatch = cleanUrl.match(/dailymotion\.com\/video\/([a-z0-9]+)|dai\.ly\/([a-z0-9]+)/i);
    const dmId = idMatch ? (idMatch[1] || idMatch[2]) : "";
    let dmMeta = null;
    if (dmId) {
      const api = await fetchTextSafe(
        `https://api.dailymotion.com/video/${dmId}?fields=id,title,duration,thumbnail_480_url,url,owner.screenname`,
        { timeoutMs: 7000 }
      );
      try {
        dmMeta = JSON.parse(api.text || "{}");
      } catch {}
    }
    const title = cleanWisdomTitle(dmMeta?.title || "Dailymotion Wisdom Clip");
    const durationSec = Math.max(0, Number(dmMeta?.duration || 0));
    return {
      id: buildWisdomId("wis_dm", dmId || title),
      platform: "dailymotion",
      vibe: vibeHint || "stoic",
      title,
      speaker: dmMeta?.["owner.screenname"] || guessSpeakerFromTitle(title),
      sourceUrl: dmMeta?.url || cleanUrl,
      directVideoUrl: "",
      thumbnailUrl: dmMeta?.thumbnail_480_url || "",
      durationSec,
      formatAdvice: adviseWisdomFormat(durationSec),
      status: "READY",
      createdAt: new Date().toISOString(),
    };
  }

  const page = await fetchTextSafe(cleanUrl, { timeoutMs: 8000 });
  const ogTitle =
    (page.text.match(/property=["']og:title["'][^>]+content=["']([^"']+)["']/i) || [])[1] ||
    (page.text.match(/<title[^>]*>([^<]+)<\/title>/i) || [])[1] ||
    `${platform.toUpperCase()} Inspirational Clip`;
  const ogImg =
    (page.text.match(/property=["']og:image["'][^>]+content=["']([^"']+)["']/i) || [])[1] || "";
  const durMatch = page.text.match(/"lengthSeconds"\s*:\s*"?(\d+)"?/i);
  const durationSec = durMatch ? Number(durMatch[1]) : 0;
  const title = cleanWisdomTitle(ogTitle, `${platform} Wisdom Clip`);

  return {
    id: buildWisdomId(`wis_${platform.slice(0, 3)}`, cleanUrl),
    platform,
    vibe: vibeHint || "real-talk",
    title,
    speaker: guessSpeakerFromTitle(title),
    sourceUrl: cleanUrl,
    directVideoUrl: "",
    thumbnailUrl: decodeHtmlEntities(ogImg),
    durationSec,
    formatAdvice: adviseWisdomFormat(durationSec),
    status: "READY",
    createdAt: new Date().toISOString(),
  };
}

const PINTEREST_WISDOM_SEEDS = [
  "https://www.pinterest.com/pin/1142084786799251085/",
  "https://www.pinterest.com/pin/485403666110786504/",
  "https://www.pinterest.com/pin/753438212697804310/",
];

async function searchPinterestWisdomPins(query, limit = 4) {
  const q = `site:pinterest.com/pin/ ${query} video`;
  const urls = [];
  const seen = new Set();

  // 1. Direct Pinterest public search SSR pin extraction
  const pinDirect = await fetchTextSafe(
    `https://www.pinterest.com/search/pins/?q=${encodeURIComponent(query)}`,
    { timeoutMs: 7500 }
  );
  if (pinDirect.text) {
    for (const m of pinDirect.text.matchAll(/"\/pin\/(\d{8,20})\/?"/g)) {
      const clean = `https://www.pinterest.com/pin/${m[1]}/`;
      if (!seen.has(clean)) {
        seen.add(clean);
        urls.push(clean);
      }
    }
  }

  // 2. DuckDuckGo & Bing site:pinterest.com fallback
  if (urls.length < limit) {
    const ddg = await fetchTextSafe(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(q)}`, {
      timeoutMs: 7500,
    });
    if (ddg.text) {
      for (const m of ddg.text.matchAll(/https?:\/\/(?:www\.)?pinterest\.com\/pin\/\d+[^\s"'<&]*/gi)) {
        const clean = m[0].replace(/["')>]+$/, "").split("?")[0];
        if (!seen.has(clean)) {
          seen.add(clean);
          urls.push(clean);
        }
      }
    }
  }

  if (urls.length < limit) {
    const bing = await fetchTextSafe(`https://www.bing.com/search?q=${encodeURIComponent(q)}&format=rss`, {
      timeoutMs: 7500,
    });
    if (bing.text) {
      for (const m of bing.text.matchAll(/https?:\/\/(?:www\.)?pinterest\.com\/pin\/\d+[^\s"'<&]*/gi)) {
        const clean = m[0].replace(/["')>]+$/, "").split("?")[0];
        if (!seen.has(clean)) {
          seen.add(clean);
          urls.push(clean);
        }
      }
    }
  }

  // 3. Verified curated Pinterest monochrome wisdom seed pins when search engines rate-limit
  for (const seedPin of PINTEREST_WISDOM_SEEDS) {
    if (!seen.has(seedPin)) {
      seen.add(seedPin);
      urls.push(seedPin);
    }
  }

  const out = [];
  const checks = await Promise.all(
    urls.slice(0, Math.min(10, limit * 2 + 2)).map((u) => resolvePinterestPinVideo(u, { timeoutMs: 8000 }))
  );
  for (const pin of checks) {
    if (pin && pin.hasVideo && isSpeechWisdomCandidate(pin.title, 0)) {
      out.push({
        id: buildWisdomId("wis_pin", pin.pinId || pin.title),
        platform: "pinterest",
        title: pin.title,
        speaker: pin.speaker,
        sourceUrl: pin.sourceUrl,
        directVideoUrl: pin.directVideoUrl,
        hlsVideoUrl: pin.hlsVideoUrl || "",
        thumbnailUrl: pin.thumbnailUrl,
        durationSec: 0,
        formatAdvice: adviseWisdomFormat(0),
        status: "READY",
        createdAt: new Date().toISOString(),
      });
      if (out.length >= limit) break;
    }
  }
  return out;
}

export async function searchDailymotionWisdom(query, limit = 4) {
  const cleanQuery = String(query || "").trim();
  const words = cleanQuery.split(/\s+/).filter(Boolean);
  const queryAttempts = [cleanQuery];
  if (words.length > 3) {
    queryAttempts.push(words.slice(0, 3).join(" "));
  }
  const seenIds = new Set();
  const out = [];

  for (const q of queryAttempts) {
    if (!q) continue;
    const res = await fetchTextSafe(
      `https://api.dailymotion.com/videos?search=${encodeURIComponent(q)}&languages=en&limit=${Math.max(4, limit * 2)}&sort=relevance&fields=id,title,language,duration,thumbnail_480_url,url,owner.screenname`,
      { timeoutMs: 7500 }
    );
    try {
      const data = JSON.parse(res.text || "{}");
      for (const row of data?.list || []) {
        if (!row?.id || seenIds.has(row.id)) continue;
        const dur = Number(row?.duration || 0);
        if (dur < 22 || dur > 600) continue;
        if (row?.language && !/^en/i.test(String(row.language))) continue;
        const title = cleanWisdomTitle(row?.title || "");
        if (!isSpeechWisdomCandidate(title, dur)) continue;
        if (!isLikelyEnglishText(row?.["owner.screenname"] || "")) continue;
        seenIds.add(row.id);
        out.push({
          id: buildWisdomId("wis_dm", row.id || title),
          platform: "dailymotion",
          title,
          speaker: row?.["owner.screenname"] || guessSpeakerFromTitle(title),
          sourceUrl: row.url || `https://www.dailymotion.com/video/${row.id}`,
          directVideoUrl: "",
          thumbnailUrl: row.thumbnail_480_url || "",
          durationSec: dur,
          formatAdvice: adviseWisdomFormat(dur),
          status: "READY",
          createdAt: new Date().toISOString(),
        });
        if (out.length >= limit) break;
      }
      if (out.length > 0) break;
    } catch {}
  }
  return out;
}

async function searchYouTubeWisdom(query, limit = 4) {
  const res = await fetchTextSafe(
    `https://www.youtube.com/results?search_query=${encodeURIComponent(`${query} motivational speech`)}`,
    { timeoutMs: 8000 }
  );
  if (!res.text) return [];
  const out = [];
  const seen = new Set();
  for (const m of res.text.matchAll(
    /"videoId":"([A-Za-z0-9_-]{11})"[\s\S]{0,420}?"title":\{"runs":\[\{"text":"([^"]{6,120})"\}/g
  )) {
    const id = m[1];
    if (seen.has(id)) continue;
    seen.add(id);
    const title = cleanWisdomTitle(m[2]);
    if (/full movie|vlog/i.test(title)) continue;
    const chunk = res.text.slice(m.index, Math.min(res.text.length, m.index + 1400));
    const lenM = chunk.match(/"lengthText":\{[^}]*"simpleText":"(\d+):(\d+)"/);
    const durationSec = lenM ? Number(lenM[1]) * 60 + Number(lenM[2]) : 0;
    if (durationSec > 900) continue;
    if (!isSpeechWisdomCandidate(title, durationSec)) continue;
    out.push({
      id: buildWisdomId("wis_yt", id),
      platform: "youtube",
      title,
      speaker: guessSpeakerFromTitle(title),
      sourceUrl: `https://www.youtube.com/watch?v=${id}`,
      directVideoUrl: "",
      thumbnailUrl: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
      durationSec,
      formatAdvice: adviseWisdomFormat(durationSec),
      status: "READY",
      createdAt: new Date().toISOString(),
    });
    if (out.length >= limit) break;
  }
  return out;
}

async function searchSocialReelsWisdom(query, limit = 3) {
  const q = `(site:instagram.com/reel OR site:facebook.com/reel) ${query}`;
  const bing = await fetchTextSafe(`https://www.bing.com/search?q=${encodeURIComponent(q)}&format=rss`, {
    timeoutMs: 7500,
  });
  if (!bing.text) return [];
  const out = [];
  const seen = new Set();
  for (const itemM of bing.text.matchAll(/<item>[\s\S]*?<title>([\s\S]*?)<\/title>[\s\S]*?<link>(https?:\/\/[^<]+)<\/link>[\s\S]*?<\/item>/gi)) {
    const link = decodeHtmlEntities(itemM[2]);
    if (!/instagram\.com\/reel|facebook\.com\/(?:reel|watch)/i.test(link) || seen.has(link)) continue;
    seen.add(link);
    const plat = /instagram\.com/i.test(link) ? "instagram" : "facebook";
    const title = cleanWisdomTitle(itemM[1], `${plat.toUpperCase()} Wisdom Reel`);
    if (!isSpeechWisdomCandidate(title, 0)) continue;
    out.push({
      id: buildWisdomId(`wis_${plat.slice(0, 2)}`, link),
      platform: plat,
      title,
      speaker: guessSpeakerFromTitle(title),
      sourceUrl: link,
      directVideoUrl: "",
      thumbnailUrl: "",
      durationSec: 0,
      formatAdvice: adviseWisdomFormat(0),
      status: "READY",
      createdAt: new Date().toISOString(),
    });
    if (out.length >= limit) break;
  }
  return out;
}

/**
 * Randomly samples vibe-aligned queries across Pinterest, Dailymotion, YouTube, Instagram & Facebook
 * to surface authentic inspirational / stoic / artist / real-talk video clips.
 */
export async function discoverWisdomVideos({ vibe = "all", query = "", limit = 10 } = {}) {
  const pool = VIBE_QUERY_POOLS[vibe] || VIBE_QUERY_POOLS.all;
  const explicitQuery = String(query || "").trim();
  const pickA = explicitQuery || pool[Math.floor(Math.random() * pool.length)];
  const pickB = explicitQuery || pool[(pool.indexOf(pickA) + 1) % pool.length] || pool[0];

  const [pinHits, dmHits, ytHits, socHits] = await Promise.all([
    searchPinterestWisdomPins(pickA, 4).catch(() => []),
    searchDailymotionWisdom(pickB, explicitQuery ? 6 : 4).catch(() => []),
    searchYouTubeWisdom(pickA, 3).catch(() => []),
    searchSocialReelsWisdom(pickA, 2).catch(() => []),
  ]);

  const combined = [...pinHits, ...dmHits, ...socHits, ...ytHits];
  const deduped = [];
  const seenUrls = new Set();
  for (const item of combined) {
    const key = String(item.sourceUrl || "").toLowerCase().replace(/\/$/, "");
    if (!key || seenUrls.has(key) || !isSpeechWisdomCandidate(item.title, item.durationSec)) continue;
    seenUrls.add(key);
    deduped.push({
      ...item,
      vibe: vibe || "all",
      wisdomScore: scoreWisdomCandidateRelevance(item),
    });
  }

  const platformOrder = { pinterest: 4, dailymotion: 3, instagram: 2, facebook: 2, youtube: 1 };
  deduped.sort((a, b) => {
    const diff = Number(b.wisdomScore || 0) - Number(a.wisdomScore || 0);
    if (diff !== 0) return diff;
    return (platformOrder[b.platform] || 0) - (platformOrder[a.platform] || 0);
  });

  return {
    vibe,
    queryUsed: pickA,
    items: deduped.slice(0, limit),
  };
}
