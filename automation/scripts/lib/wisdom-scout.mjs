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
    "life advice inspirational speech interview clip",
    "stoic wisdom mindset quote speech video",
    "Tyler the Creator advice mindset interview",
    "Kobe Bryant Mamba mentality motivational speech",
    "Denzel Washington life advice inspirational speech",
    "J Cole Kendrick Lamar life wisdom interview",
    "BruceDropEmOff real talk life advice clip",
    "Cillian Murphy Morgan Freeman quiet wisdom quote",
  ],
  stoic: [
    "stoic philosophy life advice calm speech",
    "Marcus Aurelius Seneca stoicism mindset video",
    "quiet stoic wisdom reflection speech",
    "how to stay calm under pressure stoic advice",
  ],
  musicians: [
    "Tyler the Creator creative life advice interview",
    "The Weeknd inspiration struggle interview clip",
    "Kendrick Lamar wisdom advice interview video",
    "J Cole life lessons humble interview clip",
    "Nipsey Hussle marathon wisdom motivational clip",
  ],
  celebrities: [
    "Denzel Washington life advice graduation speech",
    "Keanu Reeves humble life wisdom interview",
    "Morgan Freeman perspective on life video",
    "Kobe Bryant greatness obsession interview clip",
    "Matthew McConaughey greenlights life wisdom",
  ],
  "real-talk": [
    "BruceDropEmOff real talk life advice inspiration",
    "real talk mental health purpose podcast clip",
    "late night honest advice about growing up clip",
    "ordinary people honest life lesson interview",
  ],
  discipline: [
    "David Goggins discipline focus motivational speech",
    "stay consistent when nobody watches speech",
    "protect your peace discipline speech clip",
    "hard work patience long game interview clip",
  ],
};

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
    "The Weeknd",
    "Tyler, the Creator",
    "Tyler the Creator",
    "Kobe Bryant",
    "Denzel Washington",
    "Kendrick Lamar",
    "J. Cole",
    "J Cole",
    "Nipsey Hussle",
    "BruceDropEmOff",
    "Morgan Freeman",
    "Keanu Reeves",
    "Cillian Murphy",
    "David Goggins",
    "Matthew McConaughey",
    "A$AP Rocky",
    "Asap Rocky",
    "Marcus Aurelius",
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
      detail: "Keeps original size in black & white with captions as a Short, or select multiple clips for a Countdown.",
    };
  }
  if (sec <= 62) {
    return {
      recommendedMode: "short",
      maxLongSec: 420,
      badge: `Fits Short (${sec}s)`,
      detail: `${sec}s fits natively as a 9:16 Monochrome Short without trimming, or combine multiple clips into a Countdown.`,
    };
  }
  if (sec <= 420) {
    const mins = Math.max(2, Math.ceil(sec / 60));
    return {
      recommendedMode: "choice",
      maxLongSec: 420,
      badge: `Choose: Short or ${mins}m Long`,
      detail: `${sec}s is over the 60s Shorts cap. Trim the peak 55s highlight as a Short OR publish full monochrome (${mins}m max 7m).`,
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
  const title = cleanWisdomTitle(ogTitle, "Pinterest Monochrome Wisdom");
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
  "https://www.pinterest.com/pin/867435578262049734/",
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
    if (pin && pin.hasVideo) {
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

async function searchDailymotionWisdom(query, limit = 4) {
  const res = await fetchTextSafe(
    `https://api.dailymotion.com/videos?search=${encodeURIComponent(query)}&limit=${Math.max(4, limit * 2)}&sort=relevance&fields=id,title,duration,thumbnail_480_url,url,owner.screenname`,
    { timeoutMs: 7500 }
  );
  try {
    const data = JSON.parse(res.text || "{}");
    const out = [];
    for (const row of data?.list || []) {
      const dur = Number(row?.duration || 0);
      if (dur < 12 || dur > 600) continue;
      const title = cleanWisdomTitle(row?.title || "");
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
    return out;
  } catch {
    return [];
  }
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
    if (/reaction|full movie|official music video|lyrics|remix|vlog/i.test(title)) continue;
    const chunk = res.text.slice(m.index, Math.min(res.text.length, m.index + 1400));
    const lenM = chunk.match(/"lengthText":\{[^}]*"simpleText":"(\d+):(\d+)"/);
    const durationSec = lenM ? Number(lenM[1]) * 60 + Number(lenM[2]) : 0;
    if (durationSec > 900) continue;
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
  const pickA = String(query || "").trim() || pool[Math.floor(Math.random() * pool.length)];
  const pickB = pool[(pool.indexOf(pickA) + 1) % pool.length] || pool[0];

  const [pinHits, dmHits, ytHits, socHits] = await Promise.all([
    searchPinterestWisdomPins(pickA, 4).catch(() => []),
    searchDailymotionWisdom(pickB, 4).catch(() => []),
    searchYouTubeWisdom(pickA, 3).catch(() => []),
    searchSocialReelsWisdom(pickA, 2).catch(() => []),
  ]);

  // Prioritize bot-wall-free cloud sources first (Pinterest -> Dailymotion -> Social -> YouTube)
  const combined = [...pinHits, ...dmHits, ...socHits, ...ytHits];
  const deduped = [];
  const seenUrls = new Set();
  for (const item of combined) {
    const key = String(item.sourceUrl || "").toLowerCase().replace(/\/$/, "");
    if (!key || seenUrls.has(key)) continue;
    seenUrls.add(key);
    deduped.push({
      ...item,
      vibe: vibe || "all",
    });
    if (deduped.length >= limit) break;
  }

  return {
    vibe,
    queryUsed: pickA,
    items: deduped,
  };
}
