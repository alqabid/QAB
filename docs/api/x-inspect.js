import { jsonResponse, verifySessionRequest } from "./_session.js";
import { fetchFreeXPost, parseXPostUrl } from "./_x-media.js";
import {
  buildViralHashtags,
  detectRegionsInText,
  extractEntities,
  inferAccurateCategory,
} from "./news.js";

export async function GET(request) {
  if (!verifySessionRequest(request)) {
    return jsonResponse({ error: "Session locked. Unlock with your access key." }, 401);
  }

  try {
    const reqUrl = new URL(request.url);
    const targetUrl = String(reqUrl.searchParams.get("url") || "").trim();
    const reqRegion = String(reqUrl.searchParams.get("region") || "global").trim().toLowerCase();
    const reqStyle = String(reqUrl.searchParams.get("style") || "").trim().toLowerCase();

    const parsed = parseXPostUrl(targetUrl);
    if (!parsed) {
      return jsonResponse(
        { error: "Paste a valid public X / Twitter status URL (e.g. https://x.com/user/status/123456)." },
        400
      );
    }

    const post = await fetchFreeXPost(targetUrl, { timeoutMs: 8500 });
    if (!post || !post.text) {
      return jsonResponse(
        { error: "Could not read that X post. Make sure it is public and not deleted." },
        404
      );
    }

    const rawBody = post.text.slice(0, 220).trim();
    const headline = `${post.authorName}: ${rawBody.slice(0, 118)}${rawBody.length > 118 ? "…" : ""}`;
    const summary = post.quoteText ? `${post.text} — Quoting: ${post.quoteText}` : post.text;
    const pseudoItem = {
      headline: `${headline} ${summary}`,
      summary,
      sourceName: `@${post.screenName} · X`,
    };
    const category = inferAccurateCategory(pseudoItem, "auto");
    const regDet = detectRegionsInText(headline, summary, pseudoItem.sourceName);
    const resolvedRegion =
      reqRegion && reqRegion !== "global"
        ? reqRegion
        : Array.from(regDet.textRegions || [])[0] || "global";

    const newsStyle =
      reqStyle === "genz-culture" || category === "genz" || category === "campus"
        ? "genz-culture"
        : reqStyle || "tabloid-brief";

    const entities = extractEntities(`${post.authorName} ${post.text}`).slice(0, 2);
    const hashtags = buildViralHashtags(category, [post.authorName, ...entities], headline);
    const hasVideo = Array.isArray(post.videos) && post.videos.length > 0;
    const hasPhotos = Array.isArray(post.photos) && post.photos.length > 0;

    const story = {
      id: `wn_x_${post.statusId}`,
      category,
      region: resolvedRegion,
      newsStyle,
      headline,
      hookHeadline: `${post.authorName.toUpperCase()} ON X`.slice(0, 56),
      viralTitle: `${headline.slice(0, 82)} #shorts`,
      summary: summary.slice(0, 280),
      sourceName: `@${post.screenName} · X`,
      sourceUrl: post.url,
      xPostUrl: post.url,
      videoRefUrl: hasVideo ? post.url : "",
      xMediaVideos: post.videos || [],
      xMediaPhotos: post.photos || [],
      pubDate: post.createdAt || new Date().toISOString(),
      isTrending: true,
      isXTrend: true,
      xTrendTopic: `@${post.screenName}`,
      createdAt: new Date().toISOString(),
      heroImageUrl: post.photos?.[0] || post.avatarUrl || "",
      subjects: [
        {
          name: post.authorName,
          role: `@${post.screenName} on X`,
          imageUrl: post.avatarUrl || post.photos?.[0] || "",
        },
      ],
      hashtags,
      youtubeDescription: `${post.text}\n\nSource: @${post.screenName} on X (${post.url})\n\n${hashtags.join(" ")}`,
      beats: [
        {
          id: "beat-1",
          layout: "full",
          text: `${post.authorName} sparked huge attention on X: ${rawBody.slice(0, 150)}`,
          speakerName: post.authorName,
          speakerRole: `@${post.screenName} · X`,
          subjects: [
            {
              name: post.authorName,
              role: `@${post.screenName} on X`,
              imageUrl: post.avatarUrl || post.photos?.[0] || "",
            },
          ],
          transition: "none",
          sfx: "boom",
        },
      ],
      status: "PENDING",
      youtubeUrl: "",
    };

    return jsonResponse({
      ok: true,
      post: {
        statusId: post.statusId,
        authorName: post.authorName,
        screenName: post.screenName,
        videoCount: hasVideo ? post.videos.length : 0,
        photoCount: hasPhotos ? post.photos.length : 0,
        provider: post.provider,
      },
      story,
    });
  } catch (err) {
    console.error("[api/x-inspect GET]", err);
    return jsonResponse({ error: err?.message || "Failed to inspect X post." }, 500);
  }
}
