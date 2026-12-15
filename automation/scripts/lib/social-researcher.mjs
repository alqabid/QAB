import { fetchFreeXPost } from "./x-media.mjs";

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

function decodeHtmlEntities(raw = "") {
  return String(raw || "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16) || 32))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(parseInt(dec, 10) || 32))
    .replace(/\s+/g, " ")
    .trim();
}

function decodeDdgUrl(rawHref = "") {
  const href = String(rawHref || "").trim();
  if (!href) return "";
  try {
    const full = href.startsWith("//") ? `https:${href}` : href.startsWith("/") ? `https://duckduckgo.com${href}` : href;
    const u = new URL(full);
    const uddg = u.searchParams.get("uddg");
    if (uddg && /^https?:\/\//i.test(uddg)) return uddg;
    if (/^https?:\/\//i.test(full) && !u.hostname.endsWith("duckduckgo.com")) return full;
  } catch {}
  return /^https?:\/\//i.test(href) ? href : "";
}

/**
 * Classifies any social or video URL across TikTok, Instagram, X, YouTube, Reddit, or general Web.
 * @param {string} rawUrl
 */
export function classifySocialUrl(rawUrl = "") {
  const clean = String(rawUrl || "").trim();
  if (!/^https?:\/\//i.test(clean)) {
    return {
      platform: "web",
      handle: "",
      isVideoCandidate: false,
      normalizedUrl: clean,
      creditLabel: "",
    };
  }

  let parsed;
  try {
    parsed = new URL(clean);
  } catch {
    return {
      platform: "web",
      handle: "",
      isVideoCandidate: false,
      normalizedUrl: clean,
      creditLabel: "",
    };
  }

  const host = parsed.hostname.replace(/^www\./i, "").replace(/^m\./i, "").replace(/^mobile\./i, "").toLowerCase();
  const pathname = parsed.pathname || "/";

  // TikTok
  if (host === "tiktok.com" || host === "vm.tiktok.com" || host === "vt.tiktok.com") {
    const handleMatch = /^\/@([A-Za-z0-9_.-]+)/i.exec(pathname);
    const handle = handleMatch?.[1] || "";
    const isVideo = /\/video\/\d+/i.test(pathname) || host !== "tiktok.com";
    return {
      platform: "tiktok",
      handle: handle ? `@${handle}` : "",
      isVideoCandidate: isVideo,
      normalizedUrl: parsed.href.split("?")[0],
      creditLabel: handle ? `TikTok · @${handle}` : "TikTok",
    };
  }

  // Instagram
  if (host === "instagram.com" || host === "instagr.am") {
    const isReelOrPost = /^\/(?:reel|reels|tv|p)\/[A-Za-z0-9_-]+/i.test(pathname);
    const userReel = /^\/([A-Za-z0-9_.]+)\/(?:reel|reels|p)\/[A-Za-z0-9_-]+/i.exec(pathname);
    const profileMatch = !isReelOrPost ? /^\/([A-Za-z0-9_.]+)\/?$/i.exec(pathname) : null;
    const rawHandle = userReel?.[1] || profileMatch?.[1] || "";
    const handle = rawHandle && !/^(?:reel|reels|p|tv|explore|stories)$/i.test(rawHandle) ? `@${rawHandle}` : "";
    const cleanUrl = `https://www.instagram.com${pathname.replace(/\/+$/, "")}/`;
    return {
      platform: "instagram",
      handle,
      isVideoCandidate: Boolean(isReelOrPost || userReel),
      normalizedUrl: cleanUrl,
      creditLabel: handle ? `Instagram · ${handle}` : "Instagram Reel",
    };
  }

  // X / Twitter
  if (/^(?:x\.com|twitter\.com|fxtwitter\.com|vxtwitter\.com|fixupx\.com)$/i.test(host)) {
    const statusMatch = /^\/([A-Za-z0-9_]{1,30})\/status\/(\d{5,25})/i.exec(pathname);
    if (statusMatch) {
      const user = statusMatch[1];
      const sid = statusMatch[2];
      const canonical = `https://x.com/${user}/status/${sid}`;
      const handle = user.toLowerCase() === "i" ? "" : `@${user}`;
      return {
        platform: "x",
        handle,
        isVideoCandidate: true,
        normalizedUrl: canonical,
        creditLabel: handle ? `X · ${handle}` : "X",
      };
    }
    const profMatch = /^\/([A-Za-z0-9_]{1,30})\/?$/i.exec(pathname);
    const user = profMatch?.[1] || "";
    const handle = user && !/^(?:search|explore|home|i|intent|hashtag)$/i.test(user) ? `@${user}` : "";
    return {
      platform: "x",
      handle,
      isVideoCandidate: false,
      normalizedUrl: `https://x.com${pathname}`,
      creditLabel: handle ? `X · ${handle}` : "X",
    };
  }

  // YouTube
  if (host === "youtube.com" || host === "youtu.be" || host === "music.youtube.com") {
    let vid = "";
    if (host === "youtu.be") {
      vid = pathname.replace(/^\//, "").split("/")[0] || "";
    } else if (/^\/shorts\/([A-Za-z0-9_-]{8,16})/i.test(pathname)) {
      vid = /^\/shorts\/([A-Za-z0-9_-]{8,16})/i.exec(pathname)?.[1] || "";
    } else if (pathname === "/watch") {
      vid = parsed.searchParams.get("v") || "";
    }
    return {
      platform: "youtube",
      handle: "",
      isVideoCandidate: Boolean(vid),
      normalizedUrl: vid ? `https://www.youtube.com/watch?v=${vid}` : parsed.href,
      creditLabel: "YouTube",
    };
  }

  // Reddit
  if (host.endsWith("reddit.com")) {
    return {
      platform: "reddit",
      handle: "",
      isVideoCandidate: false,
      normalizedUrl: parsed.href.split("?")[0],
      creditLabel: "Reddit",
    };
  }

  return {
    platform: "web",
    handle: "",
    isVideoCandidate: /\.(?:mp4|webm|mov)(?:\?|$)/i.test(pathname),
    normalizedUrl: parsed.href,
    creditLabel: host.replace(/^www\./i, ""),
  };
}

/**
 * Generates multi-platform search queries covering TikTok, Instagram, X, and YouTube.
 */
export function buildSocialSearchQueries(topic = "", { subjectName = "", verifiedSocials = [] } = {}) {
  const baseSubject = String(subjectName || topic || "")
    .replace(/["?!.…]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!baseSubject) return [];

  const queries = [];
  const handleByPlatform = {};
  for (const s of Array.isArray(verifiedSocials) ? verifiedSocials : []) {
    const plat = String(s?.platform || "").toLowerCase();
    const rawHandle = String(s?.handle || "").replace(/^@/, "").trim();
    if (plat && rawHandle && !rawHandle.includes(" ") && !handleByPlatform[plat]) {
      handleByPlatform[plat] = rawHandle;
    }
  }

  // TikTok queries (prefer video posts)
  queries.push({
    platform: "tiktok",
    query: `site:tiktok.com "${baseSubject}" video`,
  });
  if (handleByPlatform.tiktok) {
    queries.push({
      platform: "tiktok",
      query: `site:tiktok.com/@${handleByPlatform.tiktok} "${baseSubject}"`,
    });
  }

  // Instagram Reels & posts
  queries.push({
    platform: "instagram",
    query: `site:instagram.com/reel "${baseSubject}"`,
  });
  queries.push({
    platform: "instagram",
    query: handleByPlatform.instagram
      ? `site:instagram.com/${handleByPlatform.instagram}`
      : `site:instagram.com "${baseSubject}" reel`,
  });

  // X (Twitter) status posts & threads
  queries.push({
    platform: "x",
    query: `site:x.com "${baseSubject}" status`,
  });
  if (handleByPlatform.x) {
    queries.push({
      platform: "x",
      query: `site:x.com/${handleByPlatform.x}/status`,
    });
  }

  // YouTube interviews / clips / breakdown
  queries.push({
    platform: "youtube",
    query: `site:youtube.com/watch "${baseSubject}" interview OR documentary`,
  });

  return queries;
}

async function fetchTextWithTimeout(url, timeoutMs = 4500) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), Math.max(1500, timeoutMs));
  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent": UA,
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.9",
      },
      signal: ctrl.signal,
    });
    if (!res.ok) return "";
    return await res.text();
  } catch {
    return "";
  } finally {
    clearTimeout(timer);
  }
}

async function searchDuckDuckGoHtml(query, timeoutMs = 4500) {
  const url = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`;
  const html = await fetchTextWithTimeout(url, timeoutMs);
  if (!html) return [];
  const results = [];
  const blockRe = /<a[^>]+class=["'][^"']*result__a[^"']*["'][^>]+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>([\s\S]{0,600})/gi;
  let m;
  while ((m = blockRe.exec(html)) !== null) {
    const resolvedUrl = decodeDdgUrl(m[1]);
    const title = decodeHtmlEntities(m[2]);
    const tail = m[3] || "";
    const snipMatch = /class=["'][^"']*result__snippet[^"']*["'][^>]*>([\s\S]*?)<\/(?:a|div|span)>/i.exec(tail);
    const snippet = snipMatch ? decodeHtmlEntities(snipMatch[1]) : "";
    if (resolvedUrl && title) {
      results.push({ url: resolvedUrl, title, snippet, engine: "DuckDuckGo Social" });
      if (results.length >= 8) break;
    }
  }
  return results;
}

async function searchBingRss(query, timeoutMs = 4500) {
  const url = `https://www.bing.com/search?format=rss&q=${encodeURIComponent(query)}`;
  const xml = await fetchTextWithTimeout(url, timeoutMs);
  if (!xml || !xml.includes("<item>")) return [];
  const results = [];
  for (const block of xml.split(/<item>/i).slice(1)) {
    const title = decodeHtmlEntities((block.match(/<title>([\s\S]*?)<\/title>/i) || [])[1] || "");
    const link = decodeHtmlEntities((block.match(/<link>([\s\S]*?)<\/link>/i) || [])[1] || "").trim();
    const desc = decodeHtmlEntities((block.match(/<description>([\s\S]*?)<\/description>/i) || [])[1] || "");
    if (/^https?:\/\//i.test(link) && title) {
      results.push({ url: link, title, snippet: desc, engine: "Bing Social" });
      if (results.length >= 8) break;
    }
  }
  return results;
}

async function searchYouTubeHtmlDirect(query, limit = 5, timeoutMs = 5000) {
  const cleanQ = String(query || "").trim();
  if (!cleanQ) return [];
  const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(cleanQ)}`;
  const html = await fetchTextWithTimeout(url, timeoutMs);
  if (!html) return [];
  const results = [];
  const seen = new Set();
  const re = /"videoRenderer":\{"videoId":"([A-Za-z0-9_-]{11})"[\s\S]{0,1600}?"title":\{"runs":\[\{"text":"((?:[^"\\]|\\.)+)"\}/g;
  let m;
  while ((m = re.exec(html)) !== null) {
    const vid = m[1];
    if (seen.has(vid)) continue;
    seen.add(vid);
    const title = m[2].replace(/\\"/g, '"').replace(/\\u0026/g, "&");
    results.push({
      url: `https://www.youtube.com/watch?v=${vid}`,
      title,
      snippet: `YouTube · ${cleanQ}`,
      engine: "YouTube Search",
    });
    if (results.length >= limit) break;
  }
  return results;
}

async function searchGoogleNewsSocialRss(query, limit = 5, timeoutMs = 4500) {
  const cleanQ = String(query || "").trim();
  if (!cleanQ) return [];
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(cleanQ)}&hl=en-US&gl=US&ceid=US:en`;
  const xml = await fetchTextWithTimeout(url, timeoutMs);
  if (!xml || !xml.includes("<item>")) return [];
  const results = [];
  for (const block of xml.split(/<item>/i).slice(1)) {
    const title = decodeHtmlEntities((block.match(/<title>([\s\S]*?)<\/title>/i) || [])[1] || "");
    const link = decodeHtmlEntities((block.match(/<link>([\s\S]*?)<\/link>/i) || [])[1] || "").trim();
    const desc = decodeHtmlEntities((block.match(/<description>([\s\S]*?)<\/description>/i) || [])[1] || "");
    if (/^https?:\/\//i.test(link) && title && /youtube\.com|youtu\.be|tiktok\.com|instagram\.com|x\.com|twitter\.com/i.test(`${link} ${title} ${desc}`)) {
      results.push({ url: link, title, snippet: desc.slice(0, 180), engine: "Google News Social" });
      if (results.length >= limit) break;
    }
  }
  return results;
}

/**
 * Searches X, Instagram, TikTok, and YouTube for real social posts & video URLs related to a documentary/script topic.
 */
export async function searchSocialFindings(
  topic = "",
  { subjectName = "", verifiedSocials = [], extraQueries = [], maxPerPlatform = 4, timeoutMs = 5500 } = {}
) {
  const queryPlan = buildSocialSearchQueries(topic, { subjectName, verifiedSocials });
  const cleanExtras = (Array.isArray(extraQueries) ? extraQueries : [])
    .map((q) => String(q || "").trim())
    .filter((q) => q.length >= 4)
    .slice(0, 2);

  for (const eq of cleanExtras) {
    queryPlan.push({ platform: "tiktok", query: `site:tiktok.com ${eq}` });
    queryPlan.push({ platform: "instagram", query: `site:instagram.com/reel ${eq}` });
    queryPlan.push({ platform: "x", query: `site:x.com ${eq} status` });
  }

  const subjectBase = String(subjectName || topic || "").trim();
  const tasks = [
    searchYouTubeHtmlDirect(`${subjectBase} documentary interview clip`, maxPerPlatform + 1, timeoutMs),
    searchGoogleNewsSocialRss(`"${subjectBase}" tiktok OR instagram OR twitter OR youtube`, maxPerPlatform + 1, timeoutMs),
  ];
  for (const eq of cleanExtras) {
    tasks.push(searchYouTubeHtmlDirect(eq, 3, timeoutMs));
  }
  for (const item of queryPlan.slice(0, 10)) {
    tasks.push(searchDuckDuckGoHtml(item.query, timeoutMs));
    tasks.push(searchBingRss(item.query, timeoutMs));
  }

  const settled = await Promise.allSettled(tasks);
  const rawHits = [];
  for (const r of settled) {
    if (r.status === "fulfilled" && Array.isArray(r.value)) {
      rawHits.push(...r.value);
    }
  }

  const seenUrls = new Set();
  const byPlatform = { tiktok: [], instagram: [], x: [], youtube: [], web: [] };

  for (const hit of rawHits) {
    const cls = classifySocialUrl(hit.url);
    if (!["tiktok", "instagram", "x", "youtube"].includes(cls.platform)) continue;
    const key = cls.normalizedUrl.toLowerCase();
    if (seenUrls.has(key)) continue;
    seenUrls.add(key);

    if (byPlatform[cls.platform].length >= maxPerPlatform * 2) continue;
    byPlatform[cls.platform].push({
      platform: cls.platform,
      handle: cls.handle,
      creditLabel: cls.creditLabel,
      url: cls.normalizedUrl,
      isVideoCandidate: cls.isVideoCandidate,
      title: String(hit.title || "").slice(0, 150),
      snippet: String(hit.snippet || "").slice(0, 220),
      engine: hit.engine || "Web Social",
      directVideoUrl: "",
    });
  }

  // Enrich up to 3 discovered X status posts with real tweet text & direct MP4 via free fxtwitter/oEmbed
  const xStatusPosts = byPlatform.x.filter((p) => p.isVideoCandidate).slice(0, 3);
  if (xStatusPosts.length > 0) {
    await Promise.allSettled(
      xStatusPosts.map(async (post) => {
        try {
          const xData = await fetchFreeXPost(post.url, { timeoutMs: 4500 });
          if (xData) {
            if (xData.text) post.snippet = String(xData.text).slice(0, 240);
            if (xData.authorHandle) {
              post.handle = xData.authorHandle;
              post.creditLabel = `X · ${xData.authorHandle}`;
            }
            if (xData.videoUrl) {
              post.directVideoUrl = xData.videoUrl;
              post.isVideoCandidate = true;
            }
          }
        } catch {}
      })
    );
  }

  // Prioritize video candidates first within each platform and trim to maxPerPlatform
  const socialPosts = [];
  const socialVideoUrls = [];
  const seenVideo = new Set();
  const platformCounts = { x: 0, instagram: 0, tiktok: 0, youtube: 0 };

  for (const plat of ["tiktok", "instagram", "x", "youtube"]) {
    const sorted = byPlatform[plat]
      .sort((a, b) => Number(b.isVideoCandidate) - Number(a.isVideoCandidate))
      .slice(0, maxPerPlatform);
    platformCounts[plat] = sorted.length;
    for (const item of sorted) {
      socialPosts.push(item);
      const vidTarget = item.directVideoUrl || (item.isVideoCandidate ? item.url : "");
      if (vidTarget && !seenVideo.has(vidTarget.toLowerCase())) {
        seenVideo.add(vidTarget.toLowerCase());
        socialVideoUrls.push({
          url: vidTarget,
          sourceUrl: item.url,
          platform: item.platform,
          credit: item.creditLabel,
          title: item.title,
        });
      }
    }
  }

  return {
    socialPosts,
    socialVideoUrls,
    platformCounts,
    enginesQueried: ["X (Twitter)", "Instagram", "TikTok", "YouTube"],
  };
}
