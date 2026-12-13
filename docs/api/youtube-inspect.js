import { jsonResponse, verifySessionRequest } from "./_session.js";

const MOVIE_HINT_RE =
  /\b(full\s+movie|nollywood|african\s+movie|yoruba\s+movie|ghana(?:ian)?\s+movie|cinema|feature\s+film|documentary|full\s+film|episode\s+\d)\b/i;

export function extractYouTubeVideoId(rawUrl = "") {
  const clean = String(rawUrl || "").trim();
  const m = /(?:v=|youtu\.be\/|shorts\/|live\/|embed\/)([a-zA-Z0-9_-]{11})/.exec(clean);
  return m ? m[1] : "";
}

export function formatDurationLabel(durationSec = 0) {
  const total = Math.max(0, Math.round(Number(durationSec) || 0));
  if (!total) return "";
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hrs > 0) return `${hrs}h ${mins}m`;
  if (mins > 0) return `${mins}m ${secs}s`;
  return `${secs}s`;
}

export function recommendClipParts(durationSec = 0, title = "") {
  const dur = Math.max(0, Math.round(Number(durationSec) || 0));
  const isMovieHint = MOVIE_HINT_RE.test(String(title || ""));
  const isMovieOrLongForm = dur >= 1200 || isMovieHint;

  let recommendedParts = 3;
  let partOptions = [1, 2, 3, 4, 5];

  if (dur > 0 && dur < 180) {
    recommendedParts = 1;
    partOptions = [1, 2];
  } else if (dur >= 180 && dur < 600) {
    recommendedParts = 3;
    partOptions = [1, 2, 3, 4];
  } else if (dur >= 600 && dur < 1500) {
    recommendedParts = 4;
    partOptions = [1, 2, 3, 4, 5];
  } else if (dur >= 1500) {
    recommendedParts = 5;
    partOptions = [1, 2, 3, 4, 5, 6];
  }

  const durationLabel = formatDurationLabel(dur);
  const kindLabel = isMovieHint
    ? "Full Movie"
    : dur >= 3600
      ? "Full-Length Film / Stream"
      : dur >= 1200
        ? "Long Video / Movie"
        : dur > 0
          ? "YouTube Video"
          : "YouTube Link";

  const recommendationText = durationLabel
    ? `${isMovieOrLongForm ? "🎬 " : "✨ "}${kindLabel} (${durationLabel}) · Can clip into ${recommendedParts} interesting part${recommendedParts > 1 ? "s" : ""} · Includes Watch Full Video popup`
    : `✨ AI can scan and clip ${recommendedParts} interesting part${recommendedParts > 1 ? "s" : ""} with source credit popup`;

  return {
    recommendedParts,
    partOptions,
    isMovieOrLongForm,
    durationLabel,
    recommendationText,
  };
}

function unescapeJsonField(raw = "") {
  return String(raw || "")
    .replace(/\\"/g, '"')
    .replace(/\\n/g, " ")
    .replace(/\\u0026/g, "&")
    .replace(/\\\\/g, "\\")
    .trim();
}

export async function GET(request) {
  if (!verifySessionRequest(request)) {
    return jsonResponse({ error: "Session locked. Unlock with your access key." }, 401);
  }

  const reqUrl = new URL(request.url);
  const targetUrl = String(reqUrl.searchParams.get("url") || "").trim();
  const videoId = extractYouTubeVideoId(targetUrl);
  if (!videoId) {
    return jsonResponse({ error: "Invalid YouTube video URL." }, 400);
  }

  const watchUrl = `https://www.youtube.com/watch?v=${videoId}`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);

  try {
    const [oeRes, htmlRes] = await Promise.allSettled([
      fetch(
        `https://www.youtube.com/oembed?url=${encodeURIComponent(watchUrl)}&format=json`,
        { signal: ctrl.signal }
      ),
      fetch(watchUrl, {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
          "Accept-Language": "en-US,en;q=0.9",
        },
        signal: ctrl.signal,
      }),
    ]);

    let oe = null;
    if (oeRes.status === "fulfilled" && oeRes.value.ok) {
      oe = await oeRes.value.json().catch(() => null);
    }

    let durationSec = 0;
    let htmlTitle = "";
    let htmlChannel = "";
    let channelId = "";
    if (htmlRes.status === "fulfilled" && htmlRes.value.ok) {
      const html = await htmlRes.value.text();
      const lenMatch = /"lengthSeconds"\s*:\s*"(\d+)"/.exec(html);
      if (lenMatch) durationSec = Number(lenMatch[1]) || 0;
      const chMatch = /"ownerChannelName"\s*:\s*"([^"]+)"/.exec(html) || /"author"\s*:\s*"([^"]+)"/.exec(html);
      if (chMatch) htmlChannel = unescapeJsonField(chMatch[1]);
      const cidMatch = /"channelId"\s*:\s*"([^"]+)"/.exec(html);
      if (cidMatch) channelId = unescapeJsonField(cidMatch[1]);
      const titleMatch = /"videoDetails"\s*:\s*\{[^}]*"title"\s*:\s*"([^"]+)"/.exec(html);
      if (titleMatch) htmlTitle = unescapeJsonField(titleMatch[1]);
    }

    const title = String(oe?.title || htmlTitle || `YouTube Video (${videoId})`).trim();
    const channelName = String(oe?.author_name || htmlChannel || "YouTube Creator").trim();
    const channelUrl = oe?.author_url
      ? String(oe.author_url).trim()
      : channelId
        ? `https://www.youtube.com/channel/${channelId}`
        : "";
    const thumbnailUrl =
      String(oe?.thumbnail_url || "").trim() ||
      `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

    const rec = recommendClipParts(durationSec, title);

    return jsonResponse({
      ok: true,
      videoId,
      watchUrl,
      title,
      channelName,
      channelUrl,
      thumbnailUrl,
      durationSec,
      ...rec,
    });
  } catch (err) {
    return jsonResponse({ error: err?.message || "Failed to inspect YouTube link." }, 502);
  } finally {
    clearTimeout(timer);
  }
}
