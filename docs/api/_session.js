import { createHash, createHmac, timingSafeEqual } from "node:crypto";

const COOKIE_NAME = "qab_session";
const SESSION_TTL_SEC = 60 * 60 * 24 * 30; // 30 days

function sha256(value) {
  return createHash("sha256").update(String(value || ""), "utf8").digest();
}

function safeEqualHex(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

export function isServerConfigured() {
  return Boolean(
    process.env.GITHUB_TOKEN?.trim() &&
      process.env.QAB_ACCESS_KEY?.trim() &&
      process.env.QAB_SESSION_SECRET?.trim()
  );
}

export function verifyAccessKey(candidate) {
  const expected = process.env.QAB_ACCESS_KEY?.trim();
  const actual = String(candidate || "").trim();
  if (!expected || !actual) return false;
  return timingSafeEqual(sha256(actual), sha256(expected));
}

function signPayload(payload, secret) {
  return createHmac("sha256", secret).update(payload, "utf8").digest("hex");
}

export function createSessionToken() {
  const secret = process.env.QAB_SESSION_SECRET?.trim();
  if (!secret) throw new Error("Missing QAB_SESSION_SECRET");
  const expiresAtSec = Math.floor(Date.now() / 1000) + SESSION_TTL_SEC;
  const payload = `v1.${expiresAtSec}`;
  const sig = signPayload(payload, secret);
  return `${payload}.${sig}`;
}

function parseCookie(cookieHeader, name) {
  if (!cookieHeader) return "";
  const pairs = cookieHeader.split(";");
  for (const part of pairs) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    if (k === name) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return "";
}

export function verifySessionRequest(request) {
  const secret = process.env.QAB_SESSION_SECRET?.trim();
  if (!secret) return false;

  const rawCookie = request.headers.get("cookie") || "";
  const token = parseCookie(rawCookie, COOKIE_NAME);
  if (!token) return false;

  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== "v1") return false;

  const expiresAtSec = Number(parts[1]);
  if (!Number.isFinite(expiresAtSec) || expiresAtSec <= Math.floor(Date.now() / 1000)) {
    return false;
  }

  const expectedSig = signPayload(`${parts[0]}.${parts[1]}`, secret);
  return safeEqualHex(parts[2], expectedSig);
}

export function buildSessionCookie(token) {
  return `${COOKIE_NAME}=${encodeURIComponent(
    token
  )}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${SESSION_TTL_SEC}`;
}

export function buildClearCookie() {
  return `${COOKIE_NAME}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
}

export function jsonResponse(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...extraHeaders,
    },
  });
}
