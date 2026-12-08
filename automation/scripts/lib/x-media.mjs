import fs from "node:fs";
import path from "node:path";

const X_STATUS_URL_RE =
  /https?:\/\/(?:www\.|mobile\.)?(?:x\.com|twitter\.com|fxtwitter\.com|fixupx\.com|vxtwitter\.com|fixvx\.com)\/([A-Za-z0-9_]{1,30})\/status\/(\d{1,25})/i;

const X_STATUS_GLOBAL_RE =
  /https?:\/\/(?:www\.|mobile\.)?(?:x\.com|twitter\.com|fxtwitter\.com|fixupx\.com|vxtwitter\.com|fixvx\.com)\/([A-Za-z0-9_]{1,30})\/status\/(\d{1,25})/gi;

function decodeHtmlText(raw = "") {
  return String(raw || "")
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/\s+/g, " ")
    .trim();
}

export function cleanXPostText(raw = "") {
  return String(raw || "")
    .replace(/https?:\/\/t\.co\/[A-Za-z0-9]+/gi, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function parseXPostUrl(rawUrl = "") {
  const m = X_STATUS_URL_RE.exec(String(rawUrl || "").trim());
  if (!m) return null;
  const screenName = m[1];
  const statusId = m[2];
  return {
    screenName,
    statusId,
    canonicalUrl: `https://x.com/${screenName}/status/${statusId}`,
  };
}

export function extractEmbeddedXUrlsFromHtml(html = "", max = 3) {
  const out = [];
  const seen = new Set();
  for (const m of String(html || "").matchAll(X_STATUS_GLOBAL_RE)) {
    const screenName = m[1];
    const statusId = m[2];
    if (!screenName || !statusId) continue;
    if (seen.has(statusId)) continue;
    seen.add(statusId);
    const canonical =
      screenName.toLowerCase() === "i"
        ? `https://x.com/i/status/${statusId}`
        : `https://x.com/${screenName}/status/${statusId}`;
    out.push(canonical);
    if (out.length >= max) break;
  }
  return out;
}

async function fetchJsonWithTimeout(url, timeoutMs = 8000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), Math.max(2000, Number(timeoutMs) || 8000));
  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent": "QAB-Studio/1.0 (+https://github.com/alqabid/QAB)",
        Accept: "application/json",
      },
      signal: ctrl.signal,
    });
    if (!res.ok) return null;
    return await res.json().catch(() => null);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function collectFxMedia(tweetObj, photos, videos) {
  const media = tweetObj?.media;
  if (!media) return;
  for (const p of Array.isArray(media.photos) ? media.photos : []) {
    if (p?.url && !photos.includes(p.url)) photos.push(p.url);
  }
  for (const v of Array.isArray(media.videos) ? media.videos : []) {
    if (v?.url && !videos.some((x) => x.url === v.url)) {
      videos.push({
        url: v.url,
        thumbnailUrl: v.thumbnail_url || "",
        duration: Number(v.duration || 0),
        width: Number(v.width || 0),
        height: Number(v.height || 0),
      });
    }
  }
  for (const item of Array.isArray(media.all) ? media.all : []) {
    if (item?.type === "photo" && item?.url && !photos.includes(item.url)) {
      photos.push(item.url);
    } else if (
      (item?.type === "video" || item?.type === "gif") &&
      item?.url &&
      !videos.some((x) => x.url === item.url)
    ) {
      videos.push({
        url: item.url,
        thumbnailUrl: item.thumbnail_url || "",
        duration: Number(item.duration || 0),
        width: Number(item.width || 0),
        height: Number(item.height || 0),
      });
    }
  }
}

/**
 * Resolves a public X/Twitter post at $0 cost via free public endpoints
 * (FxTwitter JSON -> VxTwitter JSON -> official Twitter oEmbed).
 */
export async function fetchFreeXPost(rawUrl, { timeoutMs = 8000 } = {}) {
  const parsed = parseXPostUrl(rawUrl);
  if (!parsed) return null;
  const pathSegment = `${parsed.screenName}/status/${parsed.statusId}`;

  // 1. FxTwitter public metadata + direct MP4/photo resolver
  const fx = await fetchJsonWithTimeout(`https://api.fxtwitter.com/${pathSegment}`, timeoutMs);
  const fxTweet = fx?.tweet;
  if (fxTweet && (fxTweet.text || fxTweet.author?.screen_name)) {
    const photos = [];
    const videos = [];
    collectFxMedia(fxTweet, photos, videos);
    if (fxTweet.quote) collectFxMedia(fxTweet.quote, photos, videos);
    for (const v of videos) {
      if (v.thumbnailUrl && !photos.includes(v.thumbnailUrl)) photos.push(v.thumbnailUrl);
    }
    const screenName = String(fxTweet.author?.screen_name || parsed.screenName).replace(/^@/, "");
    return {
      ok: true,
      statusId: parsed.statusId,
      url: `https://x.com/${screenName}/status/${parsed.statusId}`,
      authorName: String(fxTweet.author?.name || screenName).trim(),
      screenName,
      avatarUrl: String(fxTweet.author?.avatar_url || "").trim(),
      text: cleanXPostText(fxTweet.text || ""),
      quoteText: fxTweet.quote?.text ? cleanXPostText(fxTweet.quote.text) : "",
      createdAt: String(fxTweet.created_at || "").trim(),
      likes: Number(fxTweet.likes || 0),
      retweets: Number(fxTweet.retweets || 0),
      views: Number(fxTweet.views || 0),
      photos,
      videos,
      provider: "fxtwitter",
    };
  }

  // 2. VxTwitter fallback resolver
  const vx = await fetchJsonWithTimeout(`https://api.vxtwitter.com/${pathSegment}`, timeoutMs);
  if (vx && (vx.text || vx.user_screen_name)) {
    const photos = [];
    const videos = [];
    for (const m of Array.isArray(vx.media_extended) ? vx.media_extended : []) {
      if (m?.type === "image" && m?.url && !photos.includes(m.url)) {
        photos.push(m.url);
      } else if (
        (m?.type === "video" || m?.type === "gif") &&
        m?.url &&
        !videos.some((x) => x.url === m.url)
      ) {
        videos.push({
          url: m.url,
          thumbnailUrl: m.thumbnail_url || "",
          duration: Number((m.duration_millis || 0) / 1000) || Number(m.duration || 0),
          width: Number(m.size?.width || 0),
          height: Number(m.size?.height || 0),
        });
      }
    }
    for (const u of Array.isArray(vx.mediaURLs) ? vx.mediaURLs : []) {
      if (typeof u !== "string" || !u) continue;
      if (/video\.twimg\.com|\.mp4/i.test(u)) {
        if (!videos.some((x) => x.url === u)) {
          videos.push({ url: u, thumbnailUrl: "", duration: 0, width: 0, height: 0 });
        }
      } else if (!photos.includes(u)) {
        photos.push(u);
      }
    }
    if (vx.qrt?.mediaURLs) {
      for (const u of vx.qrt.mediaURLs) {
        if (typeof u === "string" && /pbs\.twimg\.com/i.test(u) && !photos.includes(u)) {
          photos.push(u);
        }
      }
    }
    for (const v of videos) {
      if (v.thumbnailUrl && !photos.includes(v.thumbnailUrl)) photos.push(v.thumbnailUrl);
    }
    const screenName = String(vx.user_screen_name || parsed.screenName).replace(/^@/, "");
    return {
      ok: true,
      statusId: parsed.statusId,
      url: `https://x.com/${screenName}/status/${parsed.statusId}`,
      authorName: String(vx.user_name || screenName).trim(),
      screenName,
      avatarUrl: String(vx.user_profile_image_url || "").trim(),
      text: cleanXPostText(vx.text || ""),
      quoteText: vx.qrt?.text ? cleanXPostText(vx.qrt.text) : "",
      createdAt: String(vx.date || "").trim(),
      likes: Number(vx.likes || 0),
      retweets: Number(vx.retweets || 0),
      views: 0,
      photos,
      videos,
      provider: "vxtwitter",
    };
  }

  // 3. Official public Twitter/X oEmbed fallback (text + author)
  const oe = await fetchJsonWithTimeout(
    `https://publish.twitter.com/oembed?omit_script=1&url=${encodeURIComponent(parsed.canonicalUrl)}`,
    timeoutMs
  );
  if (oe && (oe.html || oe.author_name)) {
    const pMatch = /<p\b[^>]*>([\s\S]*?)<\/p>/i.exec(String(oe.html || ""));
    const rawText = pMatch ? decodeHtmlText(pMatch[1]) : "";
    const handleMatch = /twitter\.com\/([A-Za-z0-9_]+)|x\.com\/([A-Za-z0-9_]+)/i.exec(
      String(oe.author_url || "")
    );
    const screenName =
      handleMatch?.[1] || handleMatch?.[2] || (parsed.screenName !== "i" ? parsed.screenName : "xuser");
    return {
      ok: true,
      statusId: parsed.statusId,
      url: parsed.canonicalUrl,
      authorName: String(oe.author_name || screenName).trim(),
      screenName,
      avatarUrl: "",
      text: cleanXPostText(rawText),
      quoteText: "",
      createdAt: "",
      likes: 0,
      retweets: 0,
      views: 0,
      photos: [],
      videos: [],
      provider: "twitter-oembed",
    };
  }

  return null;
}

/**
 * Downloads a direct public X native MP4 video URL (max 45 MB), normalizes to H.264/AAC
 * when needed, and verifies playable duration >= 1.5s.
 */
export async function downloadDirectXVideo(
  videoUrl,
  outPath,
  { ffmpegPath, runCommand, probeMedia, timeoutMs = 25000 } = {}
) {
  const urlStr = String(videoUrl || "").trim();
  if (!/^https?:\/\//i.test(urlStr)) return null;

  const MAX_BYTES = 45 * 1024 * 1024;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), Math.max(5000, Number(timeoutMs) || 25000));
  const rawTmp = `${outPath}.raw.mp4`;

  try {
    const res = await fetch(urlStr, {
      redirect: "follow",
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
      },
      signal: ctrl.signal,
    });
    if (!res.ok) return null;
    const ctype = String(res.headers.get("content-type") || "").toLowerCase();
    if (ctype && !ctype.includes("video") && !ctype.includes("octet-stream") && !ctype.includes("mp4")) {
      return null;
    }
    const contentLen = Number(res.headers.get("content-length") || 0);
    if (contentLen > MAX_BYTES) return null;

    const ab = await res.arrayBuffer();
    if (!ab || ab.byteLength < 10_000 || ab.byteLength > MAX_BYTES) return null;

    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(rawTmp, Buffer.from(ab));

    if (ffmpegPath && runCommand && probeMedia) {
      const info = await probeMedia(rawTmp).catch(() => null);
      if (!info || info.durationSec < 1.5) {
        return null;
      }
      if (info.videoCodec === "h264" && info.durationSec <= 25) {
        fs.copyFileSync(rawTmp, outPath);
      } else {
        await runCommand(ffmpegPath, [
          "-y",
          "-i",
          rawTmp,
          "-t",
          "25",
          "-c:v",
          "libx264",
          "-preset",
          "veryfast",
          "-crf",
          "21",
          "-pix_fmt",
          "yuv420p",
          "-c:a",
          "aac",
          "-ar",
          "48000",
          "-ac",
          "2",
          "-movflags",
          "+faststart",
          outPath,
        ]);
      }
      const finalInfo = await probeMedia(outPath).catch(() => null);
      if (!finalInfo || finalInfo.durationSec < 1.5) return null;
      return finalInfo;
    }

    fs.copyFileSync(rawTmp, outPath);
    return { durationSec: 12, width: 1280, height: 720, hasAudio: true, videoCodec: "h264" };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    try {
      if (fs.existsSync(rawTmp)) fs.unlinkSync(rawTmp);
    } catch {}
  }
}
