import { jsonResponse, verifySessionRequest } from "./_session.js";
import { discoverWisdomVideos, inspectWisdomUrl } from "./_wisdom-scout.js";

export async function POST(request) {
  try {
    if (!verifySessionRequest(request)) {
      return jsonResponse({ error: "Session locked. Unlock with your access key." }, 401);
    }
    const body = await request.json().catch(() => ({}));
    const action = String(body?.action || "scan").trim().toLowerCase();

    if (action === "import") {
      const url = String(body?.url || "").trim();
      const vibe = String(body?.vibe || "real-talk").trim();
      if (!url) {
        return jsonResponse({ ok: false, error: "Provide a video URL to import." }, 400);
      }
      const item = await inspectWisdomUrl(url, vibe);
      return jsonResponse({ ok: true, item });
    }

    const vibe = String(body?.vibe || "all").trim();
    const query = String(body?.query || "").trim();
    const limit = Math.max(4, Math.min(16, Number(body?.limit) || 10));
    const res = await discoverWisdomVideos({ vibe, query, limit });
    return jsonResponse({ ok: true, ...res });
  } catch (err) {
    return jsonResponse({ ok: false, error: err?.message || "Wisdom discovery failed." }, 500);
  }
}
