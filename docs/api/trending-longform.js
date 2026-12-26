import { jsonResponse, verifySessionRequest } from "./_session.js";
import { discoverTrendingLongFormTopics, TRENDING_VIDEO_CATEGORIES } from "./_trending-topics.js";

export async function POST(request) {
  try {
    if (!verifySessionRequest(request)) {
      return jsonResponse({ error: "Session locked. Unlock with your access key." }, 401);
    }
    const body = await request.json().catch(() => ({}));
    const action = String(body?.action || "scan").trim().toLowerCase();

    if (action === "categories") {
      return jsonResponse({ ok: true, categories: TRENDING_VIDEO_CATEGORIES });
    }

    const category = String(body?.category || "all").trim();
    const query = String(body?.query || "").trim();
    const limit = Math.max(4, Math.min(18, Number(body?.limit) || 10));
    const excludeKeys = Array.isArray(body?.excludeKeys) ? body.excludeKeys : [];
    const res = await discoverTrendingLongFormTopics({ category, query, limit, excludeKeys });
    return jsonResponse({ ok: true, ...res });
  } catch (err) {
    return jsonResponse({ ok: false, error: err?.message || "Trending topic scan failed." }, 500);
  }
}
