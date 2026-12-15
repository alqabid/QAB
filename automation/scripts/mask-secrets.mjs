import path from "node:path";
import { fileURLToPath } from "node:url";

const DIRECT_SECRET_ENV_VARS = [
  "QAB_SECRETS_PAT",
  "GEMINI_API_KEY",
  "OPENAI_API_KEY",
  "FAL_KEY",
  "CF_ACCOUNT_ID",
  "CF_API_TOKEN",
  "HF_TOKEN",
  "GROQ_API_KEY",
  "OPENROUTER_API_KEY",
  "ANTHROPIC_API_KEY",
  "TWITCH_CLIENT_ID",
  "TWITCH_CLIENT_SECRET",
  "GITHUB_TOKEN",
  "QAB_ACCESS_KEY",
  "QAB_SESSION_SECRET",
];

const JSON_SECRET_ENV_VARS = [
  "YOUTUBE_CLIENT_SECRET_JSON",
  "YOUTUBE_TOKEN_JSON",
  "YOUTUBE_TOKEN_JSON_BACKUP",
];

const SENSITIVE_KEY_RX = /(secret|token|key|password|client_id|private|auth|cookie)/i;

function addValue(set, raw, minLen = 6) {
  if (typeof raw !== "string") return;
  const clean = raw.replace(/[\r\n]+/g, "").trim();
  if (clean.length >= minLen) {
    set.add(clean);
  }
}

function tryParseJsonWithBase64Fallback(rawText) {
  const trimmed = String(rawText || "").trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    try {
      return JSON.parse(trimmed);
    } catch {
      return null;
    }
  }
  // Try base64 decode if it isn't plain JSON
  try {
    const decoded = Buffer.from(trimmed, "base64").toString("utf8").trim();
    if (decoded.startsWith("{") || decoded.startsWith("[")) {
      return JSON.parse(decoded);
    }
  } catch {
    // Ignore decode failures
  }
  return null;
}

function collectJsonSensitiveStrings(node, set) {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) {
    for (const item of node) {
      collectJsonSensitiveStrings(item, set);
    }
    return;
  }
  for (const [key, val] of Object.entries(node)) {
    if (typeof val === "string") {
      if (SENSITIVE_KEY_RX.test(key)) {
        addValue(set, val, 6);
      }
    } else if (val && typeof val === "object") {
      collectJsonSensitiveStrings(val, set);
    }
  }
}

function collectCookiesFromText(rawCookies, set) {
  const trimmed = String(rawCookies || "").trim();
  if (!trimmed) return;

  const candidates = [trimmed];
  if (!trimmed.includes("\t") && !trimmed.startsWith("[") && !trimmed.startsWith("{")) {
    try {
      const decoded = Buffer.from(trimmed, "base64").toString("utf8").trim();
      if (decoded) candidates.push(decoded);
    } catch {
      // Ignore base64 errors
    }
  }

  for (const text of candidates) {
    if (text.startsWith("[") || text.startsWith("{")) {
      try {
        const parsed = JSON.parse(text);
        const list = Array.isArray(parsed)
          ? parsed
          : Array.isArray(parsed?.cookies)
            ? parsed.cookies
            : [];
        for (const item of list) {
          if (item && typeof item.value === "string") {
            addValue(set, item.value, 8);
          }
        }
      } catch {
        // Ignore JSON parse error
      }
    }

    const lines = text.split(/\r?\n/);
    for (const line of lines) {
      const trimmedLine = line.trim();
      if (!trimmedLine || trimmedLine.startsWith("#")) continue;
      if (trimmedLine.startsWith("[") || trimmedLine.startsWith("{")) {
        try {
          const parsedLine = JSON.parse(trimmedLine);
          const list = Array.isArray(parsedLine)
            ? parsedLine
            : Array.isArray(parsedLine?.cookies)
              ? parsedLine.cookies
              : [parsedLine];
          for (const item of list) {
            if (item && typeof item.value === "string") {
              addValue(set, item.value, 8);
            }
          }
        } catch {
          // Ignore invalid line JSON
        }
      }
      if (trimmedLine.includes("\t")) {
        addValue(set, trimmedLine, 16);
        const parts = trimmedLine.split("\t");
        if (parts.length >= 7) {
          addValue(set, parts[6], 8);
        }
      }
    }
  }
}

/**
 * Extracts derived single-line secrets (OAuth JSON fields, cookie values, and lines)
 * so GitHub Actions `::add-mask::` hides them even when stored inside multi-line secrets.
 * @param {NodeJS.ProcessEnv | Record<string, string | undefined>} env
 * @returns {string[]}
 */
export function collectSecretValuesFromEnv(env = process.env) {
  const set = new Set();

  for (const name of DIRECT_SECRET_ENV_VARS) {
    const raw = env?.[name];
    if (typeof raw === "string") {
      addValue(set, raw, 6);
    }
  }

  for (const name of JSON_SECRET_ENV_VARS) {
    const raw = env?.[name];
    if (typeof raw !== "string" || !raw.trim()) continue;

    for (const line of raw.split(/\r?\n/)) {
      const trimmedLine = line.trim();
      if (trimmedLine.length >= 12) {
        addValue(set, trimmedLine, 12);
      }
    }

    const parsed = tryParseJsonWithBase64Fallback(raw);
    if (parsed) {
      collectJsonSensitiveStrings(parsed, set);
    }
  }

  if (typeof env?.YOUTUBE_COOKIES === "string" && env.YOUTUBE_COOKIES.trim()) {
    collectCookiesFromText(env.YOUTUBE_COOKIES, set);
  }

  return Array.from(set);
}

const isMain =
  Boolean(process.argv[1]) &&
  fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);

if (isMain) {
  const values = collectSecretValuesFromEnv(process.env);
  if (process.env.GITHUB_ACTIONS === "true") {
    for (const val of values) {
      const safe = val.replace(/[\r\n]+/g, "");
      if (safe) {
        process.stdout.write(`::add-mask::${safe}\n`);
      }
    }
  }
  console.log(`[SECURITY] Masked ${values.length} derived secret values for GitHub Actions logs.`);
}
