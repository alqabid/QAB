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
  const xml = await fetchTextSafe(url, { timeoutMs: 9000 });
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
      source: source || "News Report",
      pubDate: pubDate ? new Date(pubDate).toISOString().slice(0, 10) : "",
    });
    if (items.length >= limit) break;
  }
  return items;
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

  const searchUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
    cleanTopic
  )}&srlimit=3&format=json`;
  const searchData = await fetchJsonSafe(searchUrl);
  const canonicalTitle = searchData?.query?.search?.[0]?.title || cleanTopic;

  const [pageData, sectionsData, commonsImages, newsArticles] = await Promise.all([
    fetchJsonSafe(
      `https://en.wikipedia.org/w/api.php?action=query&titles=${encodeURIComponent(
        canonicalTitle
      )}&prop=pageprops|pageimages|extracts|info&inprop=url&explaintext=1&exchars=14000&piprop=original|thumbnail&pithumbsize=1200&format=json`
    ),
    fetchJsonSafe(
      `https://en.wikipedia.org/w/api.php?action=parse&page=${encodeURIComponent(
        canonicalTitle
      )}&prop=sections&format=json`
    ),
    searchWikimediaCommons(canonicalTitle, maxImages),
    fetchGoogleNewsForTopic(cleanTopic, maxNews),
  ]);

  const pageObj = Object.values(pageData?.query?.pages || {})[0] || null;
  const isMissingPage = !pageObj || Boolean(pageObj.missing);
  const qid = !isMissingPage ? pageObj?.pageprops?.wikibase_item || "" : "";
  const wikipediaUrl = !isMissingPage ? pageObj?.fullurl || "" : "";
  const fullExtract = !isMissingPage ? String(pageObj?.extract || "").trim() : "";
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
    wikidataUrl: qid ? `https://www.wikidata.org/wiki/${qid}` : "",
    summary: fullExtract.split("\n\n").slice(0, 2).join(" ").trim(),
    extract: fullExtract,
    sections: sectionHeadings,
    bioFacts,
    verifiedSocials,
    images,
    leadImageUrl,
    news: newsArticles,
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
