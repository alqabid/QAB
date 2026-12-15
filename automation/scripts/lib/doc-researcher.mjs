import { searchSocialFindings } from "./social-researcher.mjs";

const WIKI_UA = "QABDocumentaryStudio/1.0 (https://github.com/alqabid/QAB)";

function decodeHtmlEntities(str = "") {
  return String(str || "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n) || 32))
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

async function fetchJsonSafe(url, { timeoutMs = 9000, headers = {} } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent": WIKI_UA,
        Accept: "application/json",
        ...headers,
      },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchTextSafe(url, { timeoutMs = 9000, headers = {} } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent": WIKI_UA,
        ...headers,
      },
      signal: controller.signal,
    });
    if (!res.ok) return "";
    return await res.text();
  } catch {
    return "";
  } finally {
    clearTimeout(timer);
  }
}

function getClaimStrings(claims, pid) {
  const arr = Array.isArray(claims?.[pid]) ? claims[pid] : [];
  const out = [];
  for (const item of arr) {
    if (item?.rank === "deprecated") continue;
    const val = item?.mainsnak?.datavalue?.value;
    if (typeof val === "string" && val.trim()) {
      out.push(val.trim());
    }
  }
  return out;
}

function getClaimEntityIds(claims, pid, limit = 6) {
  const arr = Array.isArray(claims?.[pid]) ? claims[pid] : [];
  const out = [];
  for (const item of arr) {
    if (item?.rank === "deprecated") continue;
    const id = item?.mainsnak?.datavalue?.value?.id;
    if (typeof id === "string" && /^Q\d+$/.test(id)) {
      out.push(id);
      if (out.length >= limit) break;
    }
  }
  return out;
}

function formatWikidataTime(claims, pid) {
  const arr = Array.isArray(claims?.[pid]) ? claims[pid] : [];
  for (const item of arr) {
    if (item?.rank === "deprecated") continue;
    const raw = item?.mainsnak?.datavalue?.value?.time;
    if (typeof raw !== "string") continue;
    const m = raw.match(/^[+-]?(\d{4})-(\d{2})-(\d{2})/);
    if (!m) continue;
    const [, y, mo, d] = m;
    if (mo === "00" || d === "00") return y;
    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const mName = months[Math.max(0, Math.min(11, Number(mo) - 1))] || mo;
    return `${mName} ${Number(d)}, ${y}`;
  }
  return "";
}

function formatFollowers(n) {
  const num = Number(n);
  if (!Number.isFinite(num) || num <= 0) return "";
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  if (num >= 1_000) return `${(num / 1_000).toFixed(1).replace(/\.0$/, "")}K`;
  return String(Math.round(num));
}

export function extractVerifiedSocialsFromClaims(claims = {}, qid = "") {
  const socials = [];
  const seen = new Set();
  const sourceTag = qid ? `Verified via Wikidata (${qid})` : "Verified via Wikidata";

  const addSocial = (entry) => {
    const key = `${entry.platform}:${String(entry.url || "").toLowerCase()}`;
    if (!entry.url || seen.has(key)) return;
    seen.add(key);
    socials.push(entry);
  };

  for (const handle of getClaimStrings(claims, "P2002").slice(0, 2)) {
    const clean = handle.replace(/^@+/, "").trim();
    if (!clean) continue;
    addSocial({
      platform: "x",
      label: "X (Twitter)",
      handle: `@${clean}`,
      url: `https://x.com/${encodeURIComponent(clean)}`,
      verifiedSource: sourceTag,
    });
  }

  for (const handle of getClaimStrings(claims, "P2003").slice(0, 2)) {
    const clean = handle.replace(/^@+/, "").trim();
    if (!clean) continue;
    addSocial({
      platform: "instagram",
      label: "Instagram",
      handle: `@${clean}`,
      url: `https://www.instagram.com/${encodeURIComponent(clean)}/`,
      verifiedSource: sourceTag,
    });
  }

  for (const chId of getClaimStrings(claims, "P2397").slice(0, 2)) {
    const clean = chId.trim();
    if (!clean) continue;
    addSocial({
      platform: "youtube",
      label: "YouTube",
      handle: clean.startsWith("UC") ? `Channel ${clean.slice(0, 12)}…` : clean,
      url: `https://www.youtube.com/channel/${encodeURIComponent(clean)}`,
      verifiedSource: sourceTag,
    });
  }

  for (const handle of getClaimStrings(claims, "P7085").slice(0, 2)) {
    const clean = handle.replace(/^@+/, "").trim();
    if (!clean) continue;
    addSocial({
      platform: "tiktok",
      label: "TikTok",
      handle: `@${clean}`,
      url: `https://www.tiktok.com/@${encodeURIComponent(clean)}`,
      verifiedSource: sourceTag,
    });
  }

  for (const handle of getClaimStrings(claims, "P2013").slice(0, 1)) {
    const clean = handle.trim();
    if (!clean) continue;
    addSocial({
      platform: "facebook",
      label: "Facebook",
      handle: clean,
      url: `https://www.facebook.com/${encodeURIComponent(clean)}`,
      verifiedSource: sourceTag,
    });
  }

  for (const spId of getClaimStrings(claims, "P1902").slice(0, 1)) {
    const clean = spId.trim();
    if (!clean) continue;
    addSocial({
      platform: "spotify",
      label: "Spotify",
      handle: "Verified Artist",
      url: `https://open.spotify.com/artist/${encodeURIComponent(clean)}`,
      verifiedSource: sourceTag,
    });
  }

  for (const site of getClaimStrings(claims, "P856").slice(0, 2)) {
    if (!/^https?:\/\//i.test(site)) continue;
    let host = site;
    try {
      host = new URL(site).hostname.replace(/^www\./i, "");
    } catch {}
    addSocial({
      platform: "website",
      label: "Official Website",
      handle: host,
      url: site,
      verifiedSource: sourceTag,
    });
  }

  return socials;
}

async function resolveWikidataLabels(qids = []) {
  const unique = Array.from(new Set(qids.filter((q) => /^Q\d+$/.test(q)))).slice(0, 40);
  if (unique.length === 0) return {};
  const url = `https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${encodeURIComponent(
    unique.join("|")
  )}&props=labels&languages=en&format=json`;
  const data = await fetchJsonSafe(url, { timeoutMs: 8000 });
  const map = {};
  for (const qid of unique) {
    const label = data?.entities?.[qid]?.labels?.en?.value;
    if (label) map[qid] = label;
  }
  return map;
}

async function enrichXSocialViaFxTwitter(social) {
  if (!social || social.platform !== "x") return social;
  const handle = String(social.handle || "").replace(/^@+/, "").trim();
  if (!handle) return social;
  const data = await fetchJsonSafe(`https://api.fxtwitter.com/${encodeURIComponent(handle)}`, {
    timeoutMs: 5000,
    headers: { "User-Agent": WIKI_UA },
  });
  const user = data?.user;
  if (!user) return social;
  return {
    ...social,
    followers: formatFollowers(user.followers) || social.followers,
    bio: String(user.description || "").replace(/\s+/g, " ").trim().slice(0, 180) || social.bio,
    avatarUrl: user.avatar_url || social.avatarUrl || "",
    verifiedSource: user.verification?.verified
      ? `${social.verifiedSource} · X Verified`
      : social.verifiedSource,
  };
}

async function searchWikimediaCommons(query, limit = 10) {
  const url = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(
    query
  )}&gsrlimit=${Math.min(18, Math.max(4, limit + 4))}&prop=imageinfo&iiprop=url|size|mime|extmetadata&iiurlwidth=1600&format=json`;
  const data = await fetchJsonSafe(url, { timeoutMs: 9000 });
  const pages = Object.values(data?.query?.pages || {});
  const results = [];
  for (const p of pages) {
    const info = Array.isArray(p?.imageinfo) ? p.imageinfo[0] : null;
    if (!info) continue;
    const mime = String(info.mime || "").toLowerCase();
    if (!mime.includes("jpeg") && !mime.includes("png")) continue;
    const width = Number(info.thumbwidth || info.width || 0);
    const height = Number(info.thumbheight || info.height || 0);
    if (width < 580 || height < 360) continue;
    const titleLower = String(p.title || "").toLowerCase();
    if (/(logo|icon|flag|map|coat_of_arms|signature|autograph|wordmark)/i.test(titleLower)) continue;
    const artist = decodeHtmlEntities(info?.extmetadata?.Artist?.value || "");
    const license = decodeHtmlEntities(info?.extmetadata?.LicenseShortName?.value || "");
    results.push({
      title: String(p.title || "").replace(/^File:/i, ""),
      url: info.thumburl || info.url,
      fullUrl: info.descriptionurl || info.url,
      width,
      height,
      artist: artist.slice(0, 80),
      license: license || "Wikimedia Commons",
    });
    if (results.length >= limit) break;
  }
  return results;
}

async function fetchGoogleNewsForTopic(topic, limit = 8) {
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(
    topic
  )}&hl=en-US&gl=US&ceid=US:en`;
  const xml = await fetchTextSafe(url, { timeoutMs: 8500 });
  if (!xml) return [];
  const items = [];
  const itemRe = /<item>([\s\S]*?)<\/item>/gi;
  let m;
  while ((m = itemRe.exec(xml)) !== null) {
    const block = m[1];
    const title = decodeHtmlEntities((block.match(/<title>([\s\S]*?)<\/title>/i) || [])[1] || "");
    const link = decodeHtmlEntities((block.match(/<link>([\s\S]*?)<\/link>/i) || [])[1] || "");
    const pubDate = decodeHtmlEntities((block.match(/<pubDate>([\s\S]*?)<\/pubDate>/i) || [])[1] || "");
    const source = decodeHtmlEntities((block.match(/<source[^>]*>([\s\S]*?)<\/source>/i) || [])[1] || "");
    if (!title || !link) continue;
    items.push({
      title: title.replace(/\s+-\s+[^-]+$/, "").trim() || title,
      link,
      source: source || "Google News",
      pubDate: pubDate ? new Date(pubDate).toISOString().slice(0, 10) : "",
      engine: "Google News",
    });
    if (items.length >= limit) break;
  }
  return items;
}

async function fetchBingNewsForTopic(topic, limit = 6) {
  const url = `https://www.bing.com/news/search?q=${encodeURIComponent(topic)}&format=rss`;
  const xml = await fetchTextSafe(url, { timeoutMs: 8000 });
  if (!xml) return [];
  const items = [];
  const itemRe = /<item>([\s\S]*?)<\/item>/gi;
  let m;
  while ((m = itemRe.exec(xml)) !== null) {
    const block = m[1];
    const title = decodeHtmlEntities((block.match(/<title>([\s\S]*?)<\/title>/i) || [])[1] || "");
    const rawLink = decodeHtmlEntities((block.match(/<link>([\s\S]*?)<\/link>/i) || [])[1] || "");
    const desc = decodeHtmlEntities((block.match(/<description>([\s\S]*?)<\/description>/i) || [])[1] || "");
    const pubDate = decodeHtmlEntities((block.match(/<pubDate>([\s\S]*?)<\/pubDate>/i) || [])[1] || "");
    const source = decodeHtmlEntities((block.match(/<News:Source>([\s\S]*?)<\/News:Source>/i) || [])[1] || "");
    let link = rawLink;
    try {
      const u = new URL(rawLink);
      const unwrapped = u.searchParams.get("url");
      if (unwrapped && /^https?:\/\//i.test(unwrapped)) link = unwrapped;
    } catch {}
    if (!title || !link) continue;
    items.push({
      title,
      link,
      snippet: desc.slice(0, 200),
      source: source || "Bing News",
      pubDate: pubDate ? new Date(pubDate).toISOString().slice(0, 10) : "",
      engine: "Bing News",
    });
    if (items.length >= limit) break;
  }
  return items;
}

export function decodeDuckDuckGoHref(rawHref = "") {
  const s = decodeHtmlEntities(rawHref || "");
  if (!s) return "";
  try {
    const u = s.startsWith("//") ? new URL(`https:${s}`) : new URL(s, "https://duckduckgo.com");
    const uddg = u.searchParams.get("uddg");
    if (uddg && /^https?:\/\//i.test(uddg)) return uddg;
    if (/^https?:\/\//i.test(u.href) && !u.hostname.includes("duckduckgo.com")) return u.href;
  } catch {}
  return /^https?:\/\//i.test(s) ? s : "";
}

async function searchDuckDuckGoWeb(query, limit = 6) {
  const htmlUrl = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`;
  const iaUrl = `https://api.duckduckgo.com/?q=${encodeURIComponent(query)}&format=json&no_redirect=1&skip_disambig=1`;

  const [html, ia] = await Promise.all([
    fetchTextSafe(htmlUrl, {
      timeoutMs: 8500,
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36",
        Accept: "text/html",
      },
    }),
    fetchJsonSafe(iaUrl, { timeoutMs: 6500 }),
  ]);

  const results = [];
  const seen = new Set();

  if (ia?.AbstractText && ia?.AbstractURL) {
    seen.add(ia.AbstractURL.toLowerCase());
    results.push({
      title: ia.Heading || query,
      url: ia.AbstractURL,
      snippet: String(ia.AbstractText).slice(0, 220),
      engine: "DuckDuckGo Instant",
      date: "",
    });
  }

  if (html) {
    const linkRe = /<a[^>]*class="[^"]*result__a[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
    const snipRe = /<a[^>]*class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/a>|<div[^>]*class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/div>/gi;
    const snippets = [];
    let sm;
    while ((sm = snipRe.exec(html)) !== null) {
      snippets.push(decodeHtmlEntities(sm[1] || sm[2] || ""));
    }
    let lm;
    let idx = 0;
    while ((lm = linkRe.exec(html)) !== null) {
      const url = decodeDuckDuckGoHref(lm[1]);
      const title = decodeHtmlEntities(lm[2]);
      const snippet = snippets[idx] || "";
      idx++;
      if (!url || !title || seen.has(url.toLowerCase())) continue;
      seen.add(url.toLowerCase());
      results.push({ title, url, snippet: snippet.slice(0, 220), engine: "DuckDuckGo Web", date: "" });
      if (results.length >= limit) break;
    }
  }

  return { results, instantTopics: Array.isArray(ia?.RelatedTopics) ? ia.RelatedTopics : [] };
}

async function searchRedditTopics(query, limit = 4) {
  const url = `https://www.reddit.com/search.json?q=${encodeURIComponent(query)}&sort=relevance&limit=${limit}`;
  const data = await fetchJsonSafe(url, { timeoutMs: 6500 });
  const children = Array.isArray(data?.data?.children) ? data.data.children : [];
  return children
    .map((c) => c?.data)
    .filter((d) => d && d.title && d.permalink && !d.over_18)
    .slice(0, limit)
    .map((d) => ({
      title: String(d.title).slice(0, 140),
      url: `https://www.reddit.com${d.permalink}`,
      snippet: String(d.selftext || "").replace(/\s+/g, " ").trim().slice(0, 180) || `r/${d.subreddit || "all"} discussion`,
      engine: `Reddit (r/${d.subreddit || "discussion"})`,
      date: d.created_utc ? new Date(d.created_utc * 1000).toISOString().slice(0, 10) : "",
    }));
}

const TIER1_HOST_SUFFIXES = [
  "reuters.com", "apnews.com", "bbc.com", "bbc.co.uk", "britannica.com",
  "espn.com", "nba.com", "nytimes.com", "wsj.com", "washingtonpost.com",
  "theguardian.com", "npr.org", "bloomberg.com", "ft.com", "economist.com",
  "forbes.com", "cnbc.com", "cnn.com", "cbsnews.com", "nbcnews.com",
  "abcnews.go.com", "aljazeera.com", "time.com", "nature.com", "science.org",
  "billboard.com", "rollingstone.com", "variety.com", "hollywoodreporter.com",
  "techcrunch.com", "theverge.com", "wired.com", "arstechnica.com", "latimes.com",
  "nymag.com", "wikipedia.org", "wikidata.org", "wikinews.org", "people.com",
];

const TIER1_PUBLISHER_RE =
  /\b(reuters|associated press|ap news|bbc|britannica|espn|nba|new york times|wall street journal|washington post|the guardian|npr|bloomberg|financial times|economist|forbes|cnbc|cnn|cbs news|nbc news|abc news|al jazeera|time magazine|nature|science|billboard|rolling stone|variety|hollywood reporter|techcrunch|the verge|wired|ars technica|los angeles times|la times|new york magazine|nymag|wikipedia|wikidata|wikinews|yahoo sports|people)\b/i;

const TIER2_HOST_SUFFIXES = [
  "usatoday.com", "independent.co.uk", "telegraph.co.uk", "sky.com", "dw.com",
  "france24.com", "theathletic.com", "bleacherreport.com", "complex.com",
  "pitchfork.com", "genius.com", "imdb.com", "biography.com", "history.com",
  "investopedia.com", "businessinsider.com", "vox.com", "axios.com", "politico.com",
  "news.ycombinator.com", "sports.yahoo.com", "yahoo.com", "deadline.com", "hellomagazine.com",
];

const TIER2_PUBLISHER_RE =
  /\b(usa today|independent|telegraph|sky news|dw|deutsche welle|france 24|the athletic|bleacher report|complex|pitchfork|genius|imdb|biography|history\.com|investopedia|business insider|vox|axios|politico|yahoo|deadline|hello!)\b/i;

const LOW_TRUST_HOST_RE =
  /(^|\.)(pinterest\.|quora\.com|brainly\.|chegg\.com|coursehero\.com|answers\.com|tiktok\.com|facebook\.com|instagram\.com|[^.]+\.(xyz|top|click|buzz))$/i;

const SPAM_SIGNAL_RE = /\b(mp3 download|free lyrics|hd wallpaper)\b/i;

const CONSENSUS_STOPWORDS = new Set([
  "the", "and", "for", "with", "from", "that", "this", "into", "over", "about",
  "what", "when", "where", "which", "while", "whose", "will", "were", "have",
  "been", "being", "their", "there", "they", "them", "than", "then", "also",
  "more", "most", "many", "some", "such", "only", "after", "before", "during",
  "under", "between", "through", "because", "could", "would", "should", "said",
  "says", "explain", "explained", "happened", "happen", "know", "heres", "news",
]);

function extractHostnameSafe(rawUrl = "") {
  try {
    return new URL(String(rawUrl || "").trim()).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return "";
  }
}

function hostMatchesList(host = "", list = []) {
  if (!host) return false;
  return list.some((sfx) => host === sfx || host.endsWith(`.${sfx}`));
}

export function scoreSourceLegitimacy(item = {}) {
  const rawUrl = String(item?.url || item?.link || "").trim();
  const host = extractHostnameSafe(rawUrl);
  const pubText = `${item?.source || ""} ${item?.publisher || ""} ${item?.engine || ""}`.trim();
  const titleText = String(item?.title || "").trim();

  if (
    LOW_TRUST_HOST_RE.test(host) ||
    SPAM_SIGNAL_RE.test(`${titleText} ${rawUrl}`)
  ) {
    return { score: 15, tier: "low-trust", domain: host || "unknown", reason: "Content farm, social, or low-trust domain" };
  }
  if (/\.(gov|edu|int)$/i.test(host) || /\.(gov|edu)\.[a-z]{2}$/i.test(host)) {
    return { score: 96, tier: "tier-1-verified", domain: host, reason: "Official government/academic domain" };
  }
  if (hostMatchesList(host, TIER1_HOST_SUFFIXES) || TIER1_PUBLISHER_RE.test(pubText)) {
    return { score: 92, tier: "tier-1-verified", domain: host || pubText || "tier1", reason: "Established major wire, reference, or broadcast outlet" };
  }
  if (hostMatchesList(host, TIER2_HOST_SUFFIXES) || TIER2_PUBLISHER_RE.test(pubText)) {
    return { score: 78, tier: "tier-2-reputable", domain: host || pubText || "tier2", reason: "Reputable specialist or regional press outlet" };
  }
  if (host === "reddit.com" || /\breddit\b/i.test(pubText)) {
    return { score: 48, tier: "tier-3-general", domain: host || "reddit.com", reason: "Community discussion thread" };
  }
  return { score: 52, tier: "tier-3-general", domain: host || pubText || "web", reason: "General web publication" };
}

function canonicalizeSourceUrl(rawUrl = "") {
  const str = String(rawUrl || "").trim();
  if (!str) return "";
  try {
    const u = new URL(str);
    if (u.hostname.toLowerCase() === "news.google.com") return u.href;
    for (const k of [...u.searchParams.keys()]) {
      if (/^(utm_|fbclid|gclid|oc|si|ref)/i.test(k)) u.searchParams.delete(k);
    }
    return u.href.toLowerCase().replace(/\/$/, "");
  } catch {
    return str.toLowerCase();
  }
}

function titleTokensForCluster(title = "") {
  return String(title || "")
    .toLowerCase()
    .replace(/\s+-\s+[^-]+$/, "")
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3 && !CONSENSUS_STOPWORDS.has(w));
}

function jaccardSimilarity(a = [], b = []) {
  if (!a.length || !b.length) return 0;
  const setA = new Set(a);
  const setB = new Set(b);
  let inter = 0;
  for (const w of setA) {
    if (setB.has(w)) inter++;
  }
  const union = setA.size + setB.size - inter;
  return union > 0 ? inter / union : 0;
}

function normalizeEngineLabel(item = {}) {
  const eng = String(item?.engine || item?.source || "Web").trim();
  return eng.split("·")[0].split("(")[0].trim() || "Web";
}

export function verifyWebConsensus(rawItems = [], { topic = "", coreSubject = "" } = {}) {
  const items = Array.isArray(rawItems) ? rawItems : [];
  const topicWords = new Set(
    `${topic} ${coreSubject}`
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 3 && !CONSENSUS_STOPWORDS.has(w))
  );

  const clusters = [];
  for (const raw of items) {
    const url = String(raw?.url || raw?.link || "").trim();
    const title = String(raw?.title || "").trim();
    if (!url || !title) continue;

    const legitimacy = scoreSourceLegitimacy({ ...raw, url, title });
    if (legitimacy.tier === "low-trust") continue;

    const cUrl = canonicalizeSourceUrl(url);
    const tToks = titleTokensForCluster(title);
    const engLabel = normalizeEngineLabel(raw);
    const outletKey = String(raw?.source || legitimacy.domain || engLabel).toLowerCase().trim();

    let match = clusters.find(
      (cl) =>
        cl.urls.has(cUrl) ||
        (tToks.length >= 3 && jaccardSimilarity(cl.tokens, tToks) >= 0.65)
    );

    if (match) {
      match.urls.add(cUrl);
      match.engines.add(engLabel);
      if (outletKey) match.outlets.add(outletKey);
      const preferNewUrl =
        legitimacy.score > match.legitimacy.score ||
        (match.url.includes("news.google.com") && !url.includes("news.google.com"));
      if (preferNewUrl) {
        match.url = url;
        match.legitimacy = legitimacy;
        if (raw.source) match.source = raw.source;
      }
      if (String(raw.snippet || "").length > match.snippet.length) {
        match.snippet = String(raw.snippet || "").trim();
      }
      if (!match.date && (raw.date || raw.pubDate)) {
        match.date = raw.date || raw.pubDate;
      }
    } else {
      clusters.push({
        title: title.slice(0, 150),
        url,
        snippet: String(raw.snippet || "").replace(/\s+/g, " ").trim().slice(0, 220),
        source: String(raw.source || "").trim(),
        engine: String(raw.engine || engLabel).trim(),
        date: String(raw.date || raw.pubDate || "").trim(),
        legitimacy,
        tokens: tToks,
        urls: new Set([cUrl]),
        engines: new Set([engLabel]),
        outlets: new Set(outletKey ? [outletKey] : [engLabel]),
      });
    }
  }

  // Extract common recurring factual terms & years corroborated across distinct Tier-1/Tier-2 outlets
  const termCounts = new Map();
  for (const cl of clusters) {
    if (cl.legitimacy.tier !== "tier-1-verified" && cl.legitimacy.tier !== "tier-2-reputable") {
      continue;
    }
    const text = `${cl.title} ${cl.snippet}`.toLowerCase();
    const seenInCluster = new Set();
    for (const yr of text.match(/\b(?:19|20)\d{2}\b/g) || []) {
      seenInCluster.add(yr);
    }
    for (const w of text.split(/[^a-z0-9]+/)) {
      if (w.length >= 4 && !CONSENSUS_STOPWORDS.has(w) && !topicWords.has(w)) {
        seenInCluster.add(w);
      }
    }
    for (const term of seenInCluster) {
      termCounts.set(term, (termCounts.get(term) || 0) + 1);
    }
  }

  const commonFacts = [...termCounts.entries()]
    .filter(([, count]) => count >= 2)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 12)
    .map(([term, sourceCount]) => ({ term, sourceCount }));
  const commonTermSet = new Set(commonFacts.map((f) => f.term));

  const rankedSources = [];
  const enginesWithHitsSet = new Set();
  for (const cl of clusters) {
    const corroborationCount = Math.max(cl.engines.size, cl.outlets.size);
    const bodyLow = `${cl.title} ${cl.snippet}`.toLowerCase();
    const bodyTokens = new Set(bodyLow.split(/[^a-z0-9]+/).filter((w) => w.length >= 3));

    let topicHits = 0;
    for (const tw of topicWords) {
      const stem = tw.length >= 4 && tw.endsWith("s") ? tw.slice(0, -1) : tw;
      if (bodyTokens.has(tw) || bodyTokens.has(stem) || bodyLow.includes(stem)) topicHits++;
    }
    const topicRelevance = topicWords.size
      ? Math.min(100, Math.round((topicHits / Math.max(1, Math.min(3, topicWords.size))) * 100))
      : 60;

    if (topicWords.size > 0 && topicRelevance === 0 && corroborationCount < 2 && cl.legitimacy.score < 80) {
      continue;
    }

    let commonOverlap = 0;
    for (const cf of commonTermSet) {
      if (bodyTokens.has(cf)) commonOverlap++;
    }
    const commonnessScore = Math.min(
      100,
      (corroborationCount - 1) * 35 + commonOverlap * 22 + (corroborationCount >= 2 ? 25 : 0)
    );
    const trustScore = Math.round(
      cl.legitimacy.score * 0.5 + commonnessScore * 0.3 + topicRelevance * 0.2
    );

    const enginesMatched = [...cl.engines];
    for (const e of enginesMatched) enginesWithHitsSet.add(e);

    rankedSources.push({
      title: cl.title,
      url: cl.url,
      snippet: cl.snippet,
      source: cl.source || cl.legitimacy.domain,
      engine: cl.engine,
      date: cl.date,
      legitimacyScore: cl.legitimacy.score,
      legitimacyTier: cl.legitimacy.tier,
      domain: cl.legitimacy.domain,
      corroborationCount,
      commonnessScore,
      topicRelevance,
      trustScore,
      enginesMatched,
    });
  }

  rankedSources.sort((a, b) => b.trustScore - a.trustScore || b.corroborationCount - a.corroborationCount);

  const verifiedSourceCount = rankedSources.filter(
    (s) => s.legitimacyTier === "tier-1-verified" || s.legitimacyTier === "tier-2-reputable"
  ).length;
  const tier1Count = rankedSources.filter((s) => s.legitimacyTier === "tier-1-verified").length;
  const corroboratedCount = rankedSources.filter(
    (s) => s.corroborationCount >= 2 || s.commonnessScore >= 50
  ).length;
  const enginesWithHits = [...enginesWithHitsSet];
  const topTerms = commonFacts.slice(0, 5).map((f) => `${f.term} (${f.sourceCount}x)`).join(", ");
  const consensusSummary = `${verifiedSourceCount} verified sources (${tier1Count} Tier-1) across ${enginesWithHits.length} engines${
    topTerms ? `; recurring consensus terms: ${topTerms}` : ""
  }.`;

  return {
    rankedSources,
    commonFacts,
    verifiedSourceCount,
    tier1Count,
    corroboratedCount,
    enginesWithHits,
    consensusSummary,
  };
}

async function searchGoogleWebViaGeminiOrCse(query, limit = 6) {
  const cseKey = process.env.GOOGLE_CSE_KEY?.trim();
  const cseCx = process.env.GOOGLE_CSE_CX?.trim();
  if (cseKey && cseCx) {
    const data = await fetchJsonSafe(
      `https://www.googleapis.com/customsearch/v1?key=${encodeURIComponent(cseKey)}&cx=${encodeURIComponent(
        cseCx
      )}&q=${encodeURIComponent(query)}&num=${Math.min(10, Math.max(1, limit))}`,
      { timeoutMs: 7000 }
    );
    const items = Array.isArray(data?.items) ? data.items : [];
    return {
      results: items
        .filter((it) => it?.link && it?.title)
        .map((it) => ({
          title: String(it.title).slice(0, 140),
          url: String(it.link),
          snippet: String(it.snippet || "").replace(/\s+/g, " ").trim().slice(0, 220),
          source: extractHostnameSafe(it.link) || "Google Search",
          engine: "Google Web",
          date: "",
        })),
      groundedSummary: "",
    };
  }

  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  if (!geminiKey) return { results: [], groundedSummary: "" };

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 7500);
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(
        geminiKey
      )}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                {
                  text: `Search Google Web for "${query}" and summarize the top factual consensus findings concisely with key dates and facts.`,
                },
              ],
            },
          ],
          tools: [{ google_search: {} }],
          generationConfig: { temperature: 0.2, maxOutputTokens: 320 },
        }),
        signal: ctrl.signal,
      }
    );
    if (!res.ok) return { results: [], groundedSummary: "" };
    const payload = await res.json();
    const cand = payload?.candidates?.[0];
    const groundedSummary = String(cand?.content?.parts?.[0]?.text || "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 420);
    const chunks = Array.isArray(cand?.groundingMetadata?.groundingChunks)
      ? cand.groundingMetadata.groundingChunks
      : [];
    const results = chunks
      .map((c) => c?.web)
      .filter((w) => w && w.uri && /^https?:\/\//i.test(w.uri))
      .slice(0, limit)
      .map((w) => ({
        title: String(w.title || extractHostnameSafe(w.uri) || "Google Result").slice(0, 140),
        url: String(w.uri),
        snippet: groundedSummary.slice(0, 200),
        source: String(w.title || extractHostnameSafe(w.uri) || "Google Search"),
        engine: "Google Web",
        date: "",
      }));
    return { results, groundedSummary };
  } catch {
    return { results: [], groundedSummary: "" };
  } finally {
    clearTimeout(timer);
  }
}

async function searchHackerNewsPress(query, limit = 5) {
  const data = await fetchJsonSafe(
    `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(query)}&tags=story&hitsPerPage=${limit}`,
    { timeoutMs: 5500 }
  );
  const hits = Array.isArray(data?.hits) ? data.hits : [];
  return hits
    .filter((h) => h && h.title && /^https?:\/\//i.test(String(h.url || "")))
    .slice(0, limit)
    .map((h) => ({
      title: String(h.title).slice(0, 140),
      url: String(h.url),
      snippet: `${h.points || 0} pts / ${h.num_comments || 0} comments press link on ${extractHostnameSafe(h.url)}`,
      source: extractHostnameSafe(h.url) || "Press",
      engine: "Hacker News Press",
      date: h.created_at ? String(h.created_at).slice(0, 10) : "",
    }));
}

async function searchWikinewsArticles(query, limit = 4) {
  const data = await fetchJsonSafe(
    `https://en.wikinews.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
      query
    )}&srlimit=${limit}&format=json`,
    { timeoutMs: 5000 }
  );
  const hits = Array.isArray(data?.query?.search) ? data.query.search : [];
  return hits
    .filter((h) => h?.title)
    .slice(0, limit)
    .map((h) => ({
      title: String(h.title).slice(0, 140),
      url: `https://en.wikinews.org/wiki/${encodeURIComponent(String(h.title).replace(/\s+/g, "_"))}`,
      snippet: decodeHtmlEntities(String(h.snippet || "")).slice(0, 200),
      source: "Wikinews",
      engine: "Wikinews",
      date: h.timestamp ? String(h.timestamp).slice(0, 10) : "",
    }));
}

async function fetchArticleLeadExcerpt(url, timeoutMs = 3500) {
  const cleanUrl = String(url || "").trim();
  if (!/^https?:\/\//i.test(cleanUrl)) return "";
  const host = extractHostnameSafe(cleanUrl);
  if (!host || host === "news.google.com" || host.endsWith("wikipedia.org")) return "";
  const html = await fetchTextSafe(cleanUrl, {
    timeoutMs,
    headers: {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      Accept: "text/html,application/xhtml+xml",
    },
  });
  if (!html || html.length < 300) return "";
  const trimmed = html.slice(0, 120_000).replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ");
  const metaDesc =
    (trimmed.match(/<meta[^>]+(?:name|property)=["'](?:description|og:description)["'][^>]+content=["']([^"']+)["']/i) || [])[1] ||
    (trimmed.match(/<meta[^>]+content=["']([^"']+)["'][^>]+(?:name|property)=["'](?:description|og:description)["']/i) || [])[1] ||
    "";
  const paras = [];
  const pRe = /<p\b[^>]*>([\s\S]*?)<\/p>/gi;
  let pm;
  while ((pm = pRe.exec(trimmed)) !== null) {
    const txt = decodeHtmlEntities(pm[1]).replace(/\s+/g, " ").trim();
    if (txt.length >= 70 && !/\b(cookie|subscribe|sign in|all rights reserved|javascript)\b/i.test(txt)) {
      paras.push(txt);
      if (paras.length >= 2) break;
    }
  }
  const combined = [decodeHtmlEntities(metaDesc).trim(), ...paras]
    .filter(Boolean)
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
  return combined.slice(0, 480);
}

export async function multiEngineWebSearch(query, { maxResults = 16, coreSubject = "" } = {}) {
  const cleanQ = String(query || "").trim();
  if (!cleanQ) {
    return {
      webResults: [],
      rawResults: [],
      instantTopics: [],
      bingNews: [],
      googleNews: [],
      googleWeb: [],
      googleSummary: "",
      consensus: verifyWebConsensus([], {}),
      enginesQueried: [],
    };
  }

  const pressQuery = coreSubject && coreSubject.length >= 3 ? coreSubject : cleanQ;
  const [googleWebPack, ddg, googleNews, bingNews, hnPress, wikinews, reddit] = await Promise.all([
    searchGoogleWebViaGeminiOrCse(cleanQ, 6),
    searchDuckDuckGoWeb(cleanQ, 6),
    fetchGoogleNewsForTopic(cleanQ, 6),
    fetchBingNewsForTopic(cleanQ, 5),
    searchHackerNewsPress(pressQuery, 5),
    searchWikinewsArticles(cleanQ, 4),
    searchRedditTopics(cleanQ, 4),
  ]);

  const rawResults = [
    ...(googleWebPack.results || []),
    ...(ddg.results || []),
    ...bingNews.map((n) => ({ ...n, url: n.link, engine: `Bing News · ${n.source}` })),
    ...googleNews.map((n) => ({ ...n, url: n.link, engine: `Google News · ${n.source}` })),
    ...hnPress,
    ...wikinews,
    ...reddit,
  ];

  const consensus = verifyWebConsensus(rawResults, {
    topic: cleanQ,
    coreSubject: coreSubject || extractEntityQueryFromTitle(cleanQ),
  });

  const enginesQueried = [
    ...(googleWebPack.results?.length ? ["Google Web"] : []),
    "Google News",
    "DuckDuckGo",
    "Bing News",
    "Hacker News Press",
    "Wikinews",
    "Reddit",
    "Wikipedia",
    "Wikidata",
  ];

  return {
    webResults: consensus.rankedSources.slice(0, maxResults),
    rawResults,
    instantTopics: ddg.instantTopics,
    googleNews,
    bingNews,
    googleWeb: googleWebPack.results || [],
    googleSummary: googleWebPack.groundedSummary || "",
    consensus,
    enginesQueried,
  };
}

const WIKI_TITLE_STOPWORDS = new Set([
  "the", "and", "for", "with", "from", "that", "this", "into", "over", "about",
  "how", "why", "what", "when", "who", "was", "were", "are", "his", "her",
  "their", "its", "your", "our", "all", "new", "real", "true", "story", "history",
  "rise", "fall", "collapse", "inside", "behind", "actually", "became", "changed",
  "happened", "happen", "happening", "killed", "death", "died", "dead", "secret",
  "secrets", "truth", "dark", "side", "life", "career", "crazy", "insane", "never",
  "ever", "will", "does", "did", "could", "would", "should", "world", "people",
  "money", "years", "million", "billion", "now", "today", "really", "whatever",
  "where", "everything", "forever", "went", "wrong", "downfall", "mystery",
  "tragedy", "explained", "untold",
]);

function escapeRegExp(str = "") {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function extractEntityQueryFromTitle(rawTitle = "") {
  let s = String(rawTitle || "").trim().replace(/^["'“”]+|["'“”]+$/g, "");
  if (!s) return "";
  s = s.split(/[:|—–]/)[0].replace(/[?!.…]+$/g, "").trim();
  const leadRe =
    /^(?:the\s+)?(?:real\s+|true\s+|untold\s+|dark\s+)?(?:what\s+(?:really\s+|actually\s+)?happened\s+to|whatever\s+happened\s+to|where\s+is|who\s+(?:is|was|killed)|why\s+(?:did|does|is|was)|how\s+(?:did|does|to)|how|why|the\s+truth\s+(?:about|behind)|truth\s+(?:about|behind)|dark\s+side\s+of|rise\s+and\s+fall\s+of|rise\s+of|fall\s+of|collapse\s+of|downfall\s+of|death\s+of|tragedy\s+of|mystery\s+of|history\s+of|evolution\s+of|story\s+of|biography\s+of|documentary\s+(?:on|about)|inside\s+(?:the\s+(?:mind|world|rise|collapse|empire|death|life)\s+of)?|behind\s+(?:the\s+scenes\s+of)?)\s+/i;
  for (let i = 0; i < 2; i++) {
    const next = s.replace(leadRe, "").trim();
    if (!next || next === s) break;
    s = next;
  }
  const tailRe =
    /\s+(?:now|today|actually|really|die|died|dead|die\s+from|collapse|collapsed|fail|failed|happen|happened|explained)\s*$/i;
  for (let i = 0; i < 2; i++) {
    const next = s.replace(tailRe, "").trim();
    if (!next || next === s) break;
    s = next;
  }
  const tokens = s.split(/\s+/).filter(Boolean);
  if (tokens.length >= 4) {
    const stopVerbs = new Set([
      "became", "changed", "built", "destroyed", "collapsed", "failed", "dominated",
      "took", "over", "made", "won", "lost", "created", "invented", "revolutionized",
      "everything", "forever", "actually", "secretly", "really", "billion", "million",
    ]);
    const filtered = tokens.filter(
      (t, i) => !(i > 0 && stopVerbs.has(t.toLowerCase().replace(/[^a-z]/g, "")))
    );
    if (filtered.length >= 1) s = filtered.slice(0, 4).join(" ");
  }
  return s.trim() || String(rawTitle || "").trim();
}

export function isRelevantWikipediaMatch(query = "", candidateTitle = "", entityHint = "") {
  const qClean = String(query || "").toLowerCase().trim();
  const cClean = String(candidateTitle || "").toLowerCase().trim();
  if (!qClean || !cClean) return false;
  if (/\(disambiguation\)/i.test(cClean)) return false;
  if (/^(?:list|index)\s+of\b/i.test(cClean) && !/^(?:list|index)\s+of\b/i.test(qClean)) {
    return false;
  }
  if (
    /\((?:album|song|ep|mixtape|single|film|movie|tv series|television series|video game|novel|book)\)/i.test(cClean) &&
    !/\b(?:album|song|music|track|single|film|movie|series|show|game|novel|book)\b/i.test(qClean)
  ) {
    return false;
  }
  const sourceText = String(entityHint || extractEntityQueryFromTitle(qClean) || qClean).toLowerCase();
  const entityTokens = [
    ...new Set(
      sourceText
        .split(/[^a-z0-9]+/)
        .filter((t) => t.length >= 3 && !WIKI_TITLE_STOPWORDS.has(t))
    ),
  ];
  const cWords = cClean.split(/[^a-z0-9]+/).filter(Boolean);
  if (entityTokens.length === 0) return cClean === qClean || cClean.includes(qClean);

  let matched = 0;
  for (const tok of entityTokens) {
    const stem = tok.length >= 4 && tok.endsWith("s") ? tok.slice(0, -1) : tok;
    const tokRe = new RegExp(`\\b${escapeRegExp(stem)}`, "i");
    const hit =
      tokRe.test(cClean) ||
      cWords.some(
        (w) =>
          w === tok ||
          w === stem ||
          (tok.length >= 4 && w.startsWith(tok)) ||
          (stem.length >= 4 && w.startsWith(stem))
      );
    if (hit) matched++;
  }
  if (entityTokens.length === 1) return matched === 1;
  if (entityTokens.length === 2) return matched === 2;
  if (matched >= Math.ceil(entityTokens.length * 0.65)) return true;

  const cBaseWords = cClean
    .replace(/\([^)]*\)/g, " ")
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 2 && !WIKI_TITLE_STOPWORDS.has(w));
  if (cBaseWords.length === 1) {
    const firstTok = entityTokens[0];
    const firstStem = firstTok.length >= 4 && firstTok.endsWith("s") ? firstTok.slice(0, -1) : firstTok;
    const cw = cBaseWords[0];
    if (cw === firstTok || cw === firstStem || (firstTok.length >= 4 && cw.startsWith(firstTok))) {
      return true;
    }
  }
  return false;
}

export function evaluateDisambiguationNeed(query, candidates = []) {
  const normQ = String(query || "").toLowerCase().trim().replace(/\s+/g, " ");
  if (!normQ || candidates.length === 0) return false;
  const top = candidates[0];
  if (top?.isDisambiguation) return true;
  const wordCount = normQ.split(/\s+/).length;
  // Explicit multi-word documentary titles (3+ words) proceed directly unless the top match is a disambiguation page
  if (wordCount >= 3) return false;
  if (candidates.length === 1) return false;

  const topTitleNorm = String(top?.title || "").toLowerCase().trim();
  const isSingleWord = wordCount === 1;
  // Single-word queries like "Jordan", "Apple", "Tesla", "Drake" frequently have multiple famous meanings
  if (isSingleWord && candidates.length >= 2) return true;

  // If top result is NOT an exact match to the user's query, show choices so they pick accurately
  if (topTitleNorm !== normQ) return true;

  // Even when top title matches, check if another strong candidate shares a non-trivial disambiguation or person/company split
  const strongCompetitor = candidates.slice(1, 4).some((c) => {
    const ct = String(c?.title || "").toLowerCase();
    return ct === normQ || ct.startsWith(`${normQ} (`) || (isSingleWord && ct.includes(normQ));
  });
  return strongCompetitor;
}

/**
 * Searches across Wikipedia, Wikidata Entity Search, DuckDuckGo, Google News, Bing News, and Reddit
 * to return selectable matching entities & web references before drafting.
 */
export async function searchDocumentaryCandidates(query) {
  const cleanQ = String(query || "").trim();
  if (!cleanQ) throw new Error("Search query cannot be empty.");

  const [wikiData, wdData, webBundle] = await Promise.all([
    fetchJsonSafe(
      `https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(
        cleanQ
      )}&gsrlimit=6&prop=pageprops|pageimages|extracts|description|info&inprop=url&exintro=1&exsentences=2&explaintext=1&piprop=thumbnail&pithumbsize=320&format=json`
    ),
    fetchJsonSafe(
      `https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${encodeURIComponent(
        cleanQ
      )}&language=en&limit=6&format=json`
    ),
    multiEngineWebSearch(cleanQ, { maxResults: 10 }),
  ]);

  const byKey = new Map();
  const wikiPages = Object.values(wikiData?.query?.pages || {}).sort(
    (a, b) => (Number(a?.index) || 99) - (Number(b?.index) || 99)
  );

  for (const p of wikiPages) {
    const title = String(p?.title || "").trim();
    if (!title) continue;
    const qid = p?.pageprops?.wikibase_item || "";
    const isDisambiguation =
      Boolean(p?.pageprops?.disambiguation) || /\(disambiguation\)/i.test(title);
    const key = qid || title.toLowerCase();
    byKey.set(key, {
      id: qid || title,
      title,
      wikipediaTitle: title,
      qid,
      description: String(p?.description || "").trim(),
      snippet: String(p?.extract || "").replace(/\s+/g, " ").trim().slice(0, 190),
      imageUrl: p?.thumbnail?.source || "",
      url: p?.fullurl || `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/\s+/g, "_"))}`,
      engines: ["Wikipedia", ...(qid ? ["Wikidata"] : [])],
      isDisambiguation,
      score: 100 - (Number(p?.index) || 50) - (isDisambiguation ? 40 : 0),
    });
  }

  for (let i = 0; i < (wdData?.search || []).length; i++) {
    const w = wdData.search[i];
    const qid = String(w?.id || "").trim();
    const label = String(w?.label || "").trim();
    if (!qid || !label) continue;
    const isDisambiguation = /wikimedia disambiguation page/i.test(w?.description || "");
    const existing = byKey.get(qid) || byKey.get(label.toLowerCase());
    if (existing) {
      if (!existing.engines.includes("Wikidata")) existing.engines.push("Wikidata");
      if (!existing.description && w.description) existing.description = w.description;
      existing.qid = existing.qid || qid;
    } else {
      byKey.set(qid, {
        id: qid,
        title: label,
        wikipediaTitle: "",
        qid,
        description: String(w?.description || "").trim(),
        snippet: String(w?.description || "").trim(),
        imageUrl: "",
        url: w?.concepturi || `https://www.wikidata.org/wiki/${qid}`,
        engines: ["Wikidata"],
        isDisambiguation,
        score: 70 - i * 4 - (isDisambiguation ? 45 : 0),
      });
    }
  }

  const candidates = Array.from(byKey.values())
    .filter((c) => !c.isDisambiguation || byKey.size <= 1)
    .sort((a, b) => b.score - a.score)
    .slice(0, 6);

  // Check if any web search engine also mentions top candidate to display multi-engine badges cleanly
  for (const cand of candidates) {
    const low = cand.title.toLowerCase();
    for (const wr of webBundle.webResults) {
      const hay = `${wr.title} ${wr.snippet}`.toLowerCase();
      if (hay.includes(low)) {
        const engTag = wr.engine.split("·")[0].trim();
        if (engTag && !cand.engines.includes(engTag)) cand.engines.push(engTag);
      }
    }
  }

  const rawTopIsDisambig = wikiPages[0] && (Boolean(wikiPages[0]?.pageprops?.disambiguation) || /\(disambiguation\)/i.test(wikiPages[0]?.title || ""));
  const needsDisambiguation = Boolean(rawTopIsDisambig) || evaluateDisambiguationNeed(cleanQ, candidates);

  return {
    query: cleanQ,
    needsDisambiguation,
    candidates,
    webResults: webBundle.webResults,
    enginesQueried: webBundle.enginesQueried,
  };
}

export function buildBibliography(research = {}) {
  const sources = [];
  const seenUrls = new Set();
  const pushSource = (entry) => {
    const url = String(entry?.url || "").trim();
    if (!url || seenUrls.has(url.toLowerCase())) return;
    seenUrls.add(url.toLowerCase());
    sources.push({
      id: sources.length + 1,
      title: String(entry.title || "Source").slice(0, 140),
      publisher: String(entry.publisher || "Reference").slice(0, 60),
      url,
      date: entry.date || "",
      type: entry.type || "encyclopedia",
      ...(entry.legitimacyTier ? { legitimacyTier: entry.legitimacyTier } : {}),
      ...(entry.corroborationCount ? { corroborationCount: entry.corroborationCount } : {}),
    });
  };

  if (research.wikipediaUrl) {
    pushSource({
      title: `${research.canonicalTitle || research.topic || "Subject"} — Wikipedia`,
      publisher: "Wikipedia",
      url: research.wikipediaUrl,
      type: "encyclopedia",
    });
  }
  if (research.secondaryWikipediaUrl && research.secondaryWikipediaTitle) {
    pushSource({
      title: `${research.secondaryWikipediaTitle} — Wikipedia`,
      publisher: "Wikipedia",
      url: research.secondaryWikipediaUrl,
      type: "encyclopedia",
    });
  }

  if (research.wikidataUrl) {
    pushSource({
      title: `${research.canonicalTitle || research.topic || "Subject"} (${research.qid}) Structured Record`,
      publisher: "Wikidata",
      url: research.wikidataUrl,
      type: "wikidata",
    });
  }

  for (const s of Array.isArray(research.verifiedSocials) ? research.verifiedSocials : []) {
    if (s.platform === "website" || s.platform === "x" || s.platform === "youtube" || s.platform === "instagram") {
      pushSource({
        title: `${research.canonicalTitle || research.topic || "Subject"} — Official ${s.label} (${s.handle})`,
        publisher: s.label,
        url: s.url,
        type: "official",
      });
    }
  }

  for (const article of (Array.isArray(research.news) ? research.news : []).slice(0, 5)) {
    pushSource({
      title: article.title,
      publisher: article.source || "News",
      url: article.link,
      date: article.pubDate || "",
      type: "news",
    });
  }

  for (const img of (Array.isArray(research.images) ? research.images : []).slice(0, 3)) {
    pushSource({
      title: `Archival Media: ${img.title}`,
      publisher: img.license || "Wikimedia Commons",
      url: img.fullUrl || img.url,
      type: "media",
    });
  }

  for (const web of (Array.isArray(research.webResults) ? research.webResults : []).slice(0, 8)) {
    pushSource({
      title: web.title,
      publisher: web.source || web.engine || "Web Search",
      url: web.url,
      date: web.date || "",
      type: "news",
      legitimacyTier: web.legitimacyTier || "",
      corroborationCount: Number(web.corroborationCount || 1),
    });
  }

  for (const sp of (Array.isArray(research.socialPosts) ? research.socialPosts : []).slice(0, 5)) {
    pushSource({
      title: sp.title || sp.snippet || `${sp.creditLabel || sp.platform} post`,
      publisher: sp.creditLabel || String(sp.platform || "Social").toUpperCase(),
      url: sp.url,
      type: "social",
      legitimacyTier: "social-verified",
    });
  }

  return sources;
}

export function formatTimestampSec(totalSec = 0) {
  const sec = Math.max(0, Math.floor(Number(totalSec) || 0));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function formatYouTubeDocumentaryDescription({
  summary = "",
  chapters = [],
  socials = [],
  bibliography = [],
  topic = "",
  hashtags = [],
} = {}) {
  const parts = [];
  if (summary) parts.push(summary.trim());

  if (Array.isArray(chapters) && chapters.length > 0) {
    const chLines = ["CHAPTERS:"];
    let lastSec = -1;
    chapters.forEach((ch, idx) => {
      let sec = idx === 0 ? 0 : Math.max(lastSec + 1, Math.round(Number(ch.startSec || 0)));
      lastSec = sec;
      chLines.push(`${formatTimestampSec(sec)} — ${ch.title || `Chapter ${idx + 1}`}`);
    });
    parts.push(chLines.join("\n"));
  }

  if (Array.isArray(socials) && socials.length > 0) {
    const socLines = [`VERIFIED OFFICIAL SOCIALS & LINKS${topic ? ` (${topic})` : ""}:`];
    for (const s of socials) {
      socLines.push(`• ${s.label}: ${s.handle} — ${s.url} (${s.verifiedSource || "Verified"})`);
    }
    parts.push(socLines.join("\n"));
  }

  if (Array.isArray(bibliography) && bibliography.length > 0) {
    const bibLines = ["SOURCES & BIBLIOGRAPHY:"];
    for (const src of bibliography.slice(0, 12)) {
      bibLines.push(
        `[${src.id}] ${src.publisher}${src.date ? ` (${src.date})` : ""}: ${src.title} — ${src.url}`
      );
    }
    parts.push(bibLines.join("\n"));
  }

  const tagLine =
    Array.isArray(hashtags) && hashtags.length > 0
      ? hashtags.join(" ")
      : "#documentary #biography #videoessay";
  parts.push(tagLine);

  return parts.join("\n\n").slice(0, 4900);
}

/**
 * Researches a person or non-person topic across Wikipedia, Wikidata (for verified legit socials & claims),
 * Wikimedia Commons, and Google News RSS at zero cost.
 */
export async function researchDocumentaryTopic(topic, options = {}) {
  const cleanTopic = String(topic || "").trim();
  if (!cleanTopic) throw new Error("Documentary topic cannot be empty.");

  const requestedType =
    options.subjectType === "person" || options.subjectType === "topic"
      ? options.subjectType
      : "auto";
  const maxImages = Number(options.maxImages) || 10;
  const maxNews = Number(options.maxNews) || 8;
  const selectedTitle = String(options.selectedTitle || "").trim();
  const selectedQid = String(options.selectedQid || "").trim();
  const titlePlan = options.titlePlan && typeof options.titlePlan === "object" ? options.titlePlan : null;

  const entityQuery = String(titlePlan?.coreSubject || extractEntityQueryFromTitle(cleanTopic)).trim();
  let matchedWikiTitle = selectedTitle;
  if (!matchedWikiTitle) {
    const wikiQueue = [];
    const seenWq = new Set();
    for (const q of [
      ...(Array.isArray(titlePlan?.wikiQueries) ? titlePlan.wikiQueries : []),
      entityQuery,
      extractEntityQueryFromTitle(cleanTopic),
      cleanTopic,
    ]) {
      const val = String(q || "").trim();
      const key = val.toLowerCase();
      if (val && !seenWq.has(key)) {
        seenWq.add(key);
        wikiQueue.push(val);
      }
    }
    for (const wq of wikiQueue) {
      const searchUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
        wq
      )}&srlimit=5&format=json`;
      const searchData = await fetchJsonSafe(searchUrl);
      const hits = searchData?.query?.search || [];
      const relevant = hits.find((h) => isRelevantWikipediaMatch(cleanTopic, h?.title, wq));
      if (relevant?.title) {
        matchedWikiTitle = relevant.title;
        break;
      }
    }
  }
  const hasWikiMatch = Boolean(matchedWikiTitle);
  const canonicalTitle = matchedWikiTitle || entityQuery || cleanTopic;

  const angleWebQuery = Array.isArray(titlePlan?.webQueries) ? String(titlePlan.webQueries[0] || "").trim() : "";
  const runAngleWeb = Boolean(angleWebQuery && angleWebQuery.toLowerCase() !== cleanTopic.toLowerCase());
  const secondaryWikiQuery =
    Array.isArray(titlePlan?.wikiQueries) &&
    titlePlan.wikiQueries[1] &&
    String(titlePlan.wikiQueries[1]).trim().toLowerCase() !== canonicalTitle.toLowerCase()
      ? String(titlePlan.wikiQueries[1]).trim()
      : "";

  const [pageData, sectionsData, commonsImages, webBundle, angleWebBundle, secondaryWikiSearch] = await Promise.all([
    hasWikiMatch
      ? fetchJsonSafe(
          `https://en.wikipedia.org/w/api.php?action=query&titles=${encodeURIComponent(
            matchedWikiTitle
          )}&prop=pageprops|pageimages|extracts|info&inprop=url&explaintext=1&exchars=14000&piprop=original|thumbnail&pithumbsize=1200&format=json`
        )
      : Promise.resolve(null),
    hasWikiMatch
      ? fetchJsonSafe(
          `https://en.wikipedia.org/w/api.php?action=parse&page=${encodeURIComponent(
            matchedWikiTitle
          )}&prop=sections&format=json`
        )
      : Promise.resolve(null),
    searchWikimediaCommons(hasWikiMatch ? matchedWikiTitle : entityQuery || cleanTopic, maxImages),
    multiEngineWebSearch(cleanTopic, {
      maxResults: 16,
      coreSubject: entityQuery,
    }),
    runAngleWeb
      ? multiEngineWebSearch(angleWebQuery, {
          maxResults: 10,
          coreSubject: entityQuery,
        })
      : Promise.resolve(null),
    secondaryWikiQuery
      ? fetchJsonSafe(
          `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
            secondaryWikiQuery
          )}&srlimit=3&format=json`
        )
      : Promise.resolve(null),
  ]);

  let secondaryWikipediaTitle = "";
  let secondaryWikipediaUrl = "";
  let secondaryExtract = "";
  const secHit = (secondaryWikiSearch?.query?.search || []).find(
    (h) =>
      h?.title &&
      h.title.toLowerCase() !== canonicalTitle.toLowerCase() &&
      isRelevantWikipediaMatch(secondaryWikiQuery, h.title, secondaryWikiQuery)
  );
  if (secHit?.title) {
    const secPageData = await fetchJsonSafe(
      `https://en.wikipedia.org/w/api.php?action=query&titles=${encodeURIComponent(
        secHit.title
      )}&prop=extracts|info&inprop=url&explaintext=1&exchars=7000&format=json`
    );
    const secObj = Object.values(secPageData?.query?.pages || {})[0] || null;
    if (secObj && !secObj.missing && String(secObj.extract || "").trim().length > 120) {
      secondaryWikipediaTitle = secObj.title || secHit.title;
      secondaryWikipediaUrl = secObj.fullurl || "";
      secondaryExtract = String(secObj.extract || "").trim();
    }
  }

  const combinedRawWeb = [
    ...(angleWebBundle?.rawResults || []),
    ...(webBundle.rawResults || []),
  ];
  const combinedConsensus = verifyWebConsensus(combinedRawWeb, {
    topic: cleanTopic,
    coreSubject: entityQuery || canonicalTitle,
  });
  const mergedWebResults = combinedConsensus.rankedSources.slice(0, 16);

  const leadCandidateUrls = mergedWebResults
    .filter(
      (s) =>
        (s.legitimacyTier === "tier-1-verified" || s.legitimacyTier === "tier-2-reputable") &&
        s.url &&
        !s.url.includes("wikipedia.org") &&
        !s.url.includes("news.google.com")
    )
    .slice(0, 2);
  const fetchedLeads = await Promise.all(
    leadCandidateUrls.map(async (src) => ({
      source: src.source || src.domain,
      title: src.title,
      excerpt: await fetchArticleLeadExcerpt(src.url, 3500),
    }))
  );

  const mergedNewsMap = new Map();
  for (const n of [
    ...(angleWebBundle?.googleNews || []),
    ...(angleWebBundle?.bingNews || []),
    ...(webBundle.googleNews || []),
    ...(webBundle.bingNews || []),
  ]) {
    const k = String(n?.title || "").toLowerCase().trim();
    if (k && !mergedNewsMap.has(k)) mergedNewsMap.set(k, n);
  }

  const pageObj = Object.values(pageData?.query?.pages || {})[0] || null;
  const isMissingPage = !hasWikiMatch || !pageObj || Boolean(pageObj.missing);
  const qid = (!isMissingPage && pageObj?.pageprops?.wikibase_item) || selectedQid || "";
  const newsArticles = Array.from(mergedNewsMap.values()).slice(0, maxNews);
  const wikipediaUrl = !isMissingPage ? pageObj?.fullurl || "" : "";
  const rawWikiExtract = !isMissingPage ? String(pageObj?.extract || "").trim() : "";

  const openWebHeader = `=== VERIFIED OPEN-WEB CONSENSUS (${combinedConsensus.verifiedSourceCount} verified sources across ${
    combinedConsensus.enginesWithHits.join(", ") || "Open Web"
  }) ===`;
  const openWebLines = [
    openWebHeader,
    combinedConsensus.consensusSummary,
    webBundle.googleSummary || angleWebBundle?.googleSummary
      ? `Google Search Summary: ${webBundle.googleSummary || angleWebBundle?.googleSummary}`
      : "",
    ...mergedWebResults.slice(0, 8).map(
      (w) =>
        `[${w.legitimacyTier} | ${w.corroborationCount}x | ${w.source || w.engine}] ${w.title}${
          w.snippet ? ` — ${w.snippet}` : ""
        }`
    ),
    ...fetchedLeads
      .filter((l) => l.excerpt)
      .map((l) => `[ARTICLE EXCERPT · ${l.source}] ${l.excerpt}`),
  ].filter(Boolean);
  const openWebBlock = openWebLines.join("\n");

  const combinedWikiExtract = [
    rawWikiExtract ? `=== ENCYCLOPEDIA & EVENT BACKGROUND ===\n${rawWikiExtract}` : "",
    secondaryExtract ? `=== ANGLE DOSSIER: ${secondaryWikipediaTitle} ===\n${secondaryExtract}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
  const fullExtract = [openWebBlock, combinedWikiExtract].filter(Boolean).join("\n\n");
  const leadImageUrl = !isMissingPage
    ? pageObj?.original?.source || pageObj?.thumbnail?.source || ""
    : "";

  const sectionHeadings = (sectionsData?.parse?.sections || [])
    .filter((s) => Number(s.toclevel) === 1 && !/references|external links|see also|notes|bibliography/i.test(s.line || ""))
    .map((s) => decodeHtmlEntities(s.line || ""))
    .filter(Boolean)
    .slice(0, 10);

  let detectedType = "topic";
  let description = "";
  let verifiedSocials = [];
  const bioFacts = {};

  if (qid) {
    const wdData = await fetchJsonSafe(
      `https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${encodeURIComponent(
        qid
      )}&props=claims|descriptions|labels&languages=en&format=json`
    );
    const entity = wdData?.entities?.[qid];
    const claims = entity?.claims || {};
    description = entity?.descriptions?.en?.value || "";

    const instanceIds = getClaimEntityIds(claims, "P31", 8);
    if (instanceIds.includes("Q5")) {
      detectedType = "person";
    }

    verifiedSocials = extractVerifiedSocialsFromClaims(claims, qid);

    const born = formatWikidataTime(claims, "P569");
    const died = formatWikidataTime(claims, "P570");
    const founded = formatWikidataTime(claims, "P571");
    const dissolved = formatWikidataTime(claims, "P576");
    if (born) bioFacts.born = born;
    if (died) bioFacts.died = died;
    if (founded) bioFacts.founded = founded;
    if (dissolved) bioFacts.dissolved = dissolved;

    const citIds = getClaimEntityIds(claims, "P27", 3);
    const countryIds = getClaimEntityIds(claims, "P17", 3);
    const occIds = getClaimEntityIds(claims, "P106", 5);
    const indIds = getClaimEntityIds(claims, "P452", 4);
    const awardIds = getClaimEntityIds(claims, "P166", 6);
    const founderIds = getClaimEntityIds(claims, "P112", 4);

    const labelsMap = await resolveWikidataLabels([
      ...citIds,
      ...countryIds,
      ...occIds,
      ...indIds,
      ...awardIds,
      ...founderIds,
    ]);

    const mapLabels = (ids) => ids.map((id) => labelsMap[id]).filter(Boolean);
    if (citIds.length) bioFacts.nationality = mapLabels(citIds);
    if (countryIds.length && !bioFacts.nationality) bioFacts.country = mapLabels(countryIds);
    if (occIds.length) bioFacts.occupations = mapLabels(occIds);
    if (indIds.length) bioFacts.industry = mapLabels(indIds);
    if (awardIds.length) bioFacts.awards = mapLabels(awardIds);
    if (founderIds.length) bioFacts.founders = mapLabels(founderIds);
  }

  // Optional non-fatal enrichment of primary verified X account
  if (verifiedSocials.length > 0) {
    verifiedSocials = await Promise.all(
      verifiedSocials.map((s) => (s.platform === "x" ? enrichXSocialViaFxTwitter(s) : s))
    );
  }

  const socialBundle = await searchSocialFindings(cleanTopic, {
    subjectName: canonicalTitle,
    verifiedSocials,
    extraQueries: titlePlan?.webQueries?.slice(0, 2) || [],
    maxPerPlatform: 4,
  }).catch(() => ({
    socialPosts: [],
    socialVideoUrls: [],
    platformCounts: { x: 0, instagram: 0, tiktok: 0, youtube: 0 },
    enginesQueried: [],
  }));

  const socialTextBlock =
    (socialBundle.socialPosts || []).length > 0
      ? [
          `=== VERIFIED SOCIAL MEDIA FINDINGS (X / INSTAGRAM / TIKTOK / YOUTUBE) ===`,
          ...socialBundle.socialPosts.slice(0, 8).map(
            (p) =>
              `[${p.creditLabel || String(p.platform || "").toUpperCase()}] ${p.title}${
                p.snippet ? ` - ${p.snippet}` : ""
              }`
          ),
        ].join("\n")
      : "";
  const fullExtractWithSocials = [fullExtract, socialTextBlock].filter(Boolean).join("\n\n");

  const subjectType = requestedType === "auto" ? detectedType : requestedType;

  // Build deduplicated image list (lead portrait first)
  const images = [];
  const seenImg = new Set();
  if (leadImageUrl && !/\.svg(\?|$)/i.test(leadImageUrl)) {
    seenImg.add(leadImageUrl);
    images.push({
      title: `${canonicalTitle} Portrait`,
      url: leadImageUrl,
      fullUrl: wikipediaUrl || leadImageUrl,
      license: "Wikipedia / Wikimedia",
    });
  }
  for (const img of commonsImages) {
    if (!seenImg.has(img.url)) {
      seenImg.add(img.url);
      images.push(img);
    }
  }

  const research = {
    topic: cleanTopic,
    canonicalTitle,
    subjectType,
    qid,
    description,
    wikipediaUrl,
    secondaryWikipediaTitle,
    secondaryWikipediaUrl,
    wikidataUrl: qid ? `https://www.wikidata.org/wiki/${qid}` : "",
    summary: fullExtractWithSocials.split("\n\n").slice(0, 2).join(" ").trim(),
    extract: fullExtractWithSocials,
    sections: sectionHeadings,
    bioFacts,
    verifiedSocials,
    socialPosts: socialBundle.socialPosts || [],
    socialVideoUrls: socialBundle.socialVideoUrls || [],
    socialPlatformCounts: socialBundle.platformCounts || { x: 0, instagram: 0, tiktok: 0, youtube: 0 },
    images,
    leadImageUrl,
    news: newsArticles,
    webResults: mergedWebResults,
    enginesQueried: [
      ...new Set([
        ...(webBundle.enginesQueried || []),
        ...(angleWebBundle?.enginesQueried || []),
        ...(socialBundle.enginesQueried || []),
      ]),
    ],
    consensus: {
      verifiedSourceCount: combinedConsensus.verifiedSourceCount,
      tier1Count: combinedConsensus.tier1Count,
      corroboratedCount: combinedConsensus.corroboratedCount,
      enginesWithHits: combinedConsensus.enginesWithHits,
      commonFacts: combinedConsensus.commonFacts,
      consensusSummary: combinedConsensus.consensusSummary,
    },
    titleBreakdown: titlePlan,
  };

  research.bibliography = buildBibliography(research);
  return research;
}

export function buildDemoDocumentaryResearch() {
  const research = {
    topic: "Burna Boy",
    canonicalTitle: "Burna Boy",
    subjectType: "person",
    qid: "Q16199441",
    description: "Nigerian singer, songwriter, and record producer",
    wikipediaUrl: "https://en.wikipedia.org/wiki/Burna_Boy",
    wikidataUrl: "https://www.wikidata.org/wiki/Q16199441",
    summary:
      "Damini Ebunoluwa Ogulu, known professionally as Burna Boy, rose from Port Harcourt and London to win a Grammy Award and headline global stadium tours.",
    extract:
      "Damini Ebunoluwa Ogulu MFR (born 2 July 1991), known professionally as Burna Boy, is a Nigerian singer, songwriter, and record producer. He gained recognition in 2012 after releasing Like to Party, rose globally with African Giant in 2019, and won the Grammy Award for Best Global Music Album with Twice as Tall in 2021.",
    sections: ["Early life", "Career", "2018-2020: African Giant", "2021-present: Global Stadiums"],
    bioFacts: {
      born: "Jul 2, 1991",
      nationality: ["Nigeria"],
      occupations: ["Singer", "Songwriter", "Record producer"],
      awards: ["Grammy Award for Best Global Music Album"],
    },
    verifiedSocials: [
      {
        platform: "x",
        label: "X (Twitter)",
        handle: "@burnaboy",
        url: "https://x.com/burnaboy",
        verifiedSource: "Verified via Wikidata (Q16199441)",
        followers: "7.8M",
        bio: "Spaceship Collective",
      },
      {
        platform: "instagram",
        label: "Instagram",
        handle: "@burnaboygram",
        url: "https://www.instagram.com/burnaboygram/",
        verifiedSource: "Verified via Wikidata (Q16199441)",
      },
      {
        platform: "youtube",
        label: "YouTube",
        handle: "Official Channel",
        url: "https://www.youtube.com/channel/UCEzDdKv0V3F0S2J6W0z",
        verifiedSource: "Verified via Wikidata (Q16199441)",
      },
      {
        platform: "website",
        label: "Official Website",
        handle: "onaspaceship.com",
        url: "https://www.onaspaceship.com",
        verifiedSource: "Verified via Wikidata (Q16199441)",
      },
    ],
    images: [],
    leadImageUrl: "",
    news: [
      {
        title: "Burna Boy sells out stadium world tour dates across Europe and North America",
        link: "https://news.google.com/articles/demo-burna-tour",
        source: "Billboard",
        pubDate: "2025-07-12",
      },
    ],
  };
  research.bibliography = buildBibliography(research);
  return research;
}
