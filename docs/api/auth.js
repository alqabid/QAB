import {
  buildClearCookie,
  buildSessionCookie,
  createSessionToken,
  isServerConfigured,
  jsonResponse,
  verifyAccessKey,
  verifySessionRequest,
} from "./_session.js";

export async function GET(request) {
  try {
    return jsonResponse({
      authenticated: verifySessionRequest(request),
      configured: isServerConfigured(),
    });
  } catch (err) {
    console.error("[api/auth GET] failed:", err);
    return jsonResponse({ error: "Auth check failed." }, 500);
  }
}

export async function POST(request) {
  try {
    if (!isServerConfigured()) {
      return jsonResponse(
        { error: "Server keys not configured yet. Add GITHUB_TOKEN and QAB_ACCESS_KEY in Vercel." },
        503
      );
    }

    let body = {};
    try {
      body = await request.json();
    } catch {
      return jsonResponse({ error: "Invalid request body." }, 400);
    }

    const candidate = body?.key ?? body?.pin ?? "";
    if (!verifyAccessKey(candidate)) {
      return jsonResponse({ error: "Invalid access key." }, 401);
    }

    const token = createSessionToken();
    return jsonResponse(
      { authenticated: true, configured: true },
      200,
      { "Set-Cookie": buildSessionCookie(token) }
    );
  } catch (err) {
    console.error("[api/auth POST] failed:", err);
    return jsonResponse({ error: "Authentication error." }, 500);
  }
}

export async function DELETE() {
  try {
    return jsonResponse(
      { authenticated: false, configured: isServerConfigured() },
      200,
      { "Set-Cookie": buildClearCookie() }
    );
  } catch (err) {
    console.error("[api/auth DELETE] failed:", err);
    return jsonResponse({ error: "Sign out failed." }, 500);
  }
}
