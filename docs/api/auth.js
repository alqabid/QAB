import {
  buildClearCookie,
  buildSessionCookie,
  createSessionToken,
  isServerConfigured,
  jsonResponse,
  verifyAccessKey,
  verifySessionRequest,
} from "./_session.js";

const AUTH_WINDOW_MS = 10 * 60 * 1000;
const AUTH_MAX_FAILURES = 8;
const failedAuthAttempts = new Map();

function getClientIp(request) {
  const fwd = request.headers.get("x-forwarded-for") || "";
  const first = fwd.split(",")[0]?.trim();
  return first || request.headers.get("x-real-ip")?.trim() || "unknown";
}

function getRateLimitStatus(ip) {
  const now = Date.now();
  const cutoff = now - AUTH_WINDOW_MS;
  const entry = failedAuthAttempts.get(ip) || [];
  const recent = entry.filter((ts) => ts > cutoff);
  if (recent.length !== entry.length) {
    if (recent.length === 0) failedAuthAttempts.delete(ip);
    else failedAuthAttempts.set(ip, recent);
  }
  if (recent.length >= AUTH_MAX_FAILURES) {
    const oldest = recent[0] || now;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + AUTH_WINDOW_MS - now) / 1000));
    return { blocked: true, retryAfterSec };
  }
  return { blocked: false, retryAfterSec: 0 };
}

function recordAuthFailure(ip) {
  const now = Date.now();
  const cutoff = now - AUTH_WINDOW_MS;
  const recent = (failedAuthAttempts.get(ip) || []).filter((ts) => ts > cutoff);
  recent.push(now);
  failedAuthAttempts.set(ip, recent);
  if (failedAuthAttempts.size > 500) {
    const oldestKey = failedAuthAttempts.keys().next().value;
    if (oldestKey) failedAuthAttempts.delete(oldestKey);
  }
}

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

    const clientIp = getClientIp(request);
    const limit = getRateLimitStatus(clientIp);
    if (limit.blocked) {
      return jsonResponse(
        { error: "Too many failed unlock attempts. Please wait a few minutes before retrying." },
        429,
        { "Retry-After": String(limit.retryAfterSec) }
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
      recordAuthFailure(clientIp);
      return jsonResponse({ error: "Invalid access key." }, 401);
    }

    failedAuthAttempts.delete(clientIp);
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
