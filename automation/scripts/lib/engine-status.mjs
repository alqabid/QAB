import fs from "node:fs";
import path from "node:path";
import { PATHS } from "./env.mjs";

const DEFAULT_STATUS = {
  state: "healthy",
  action: "",
  proposalId: "",
  runNumber: null,
  runId: null,
  attempt: 0,
  maxAttempts: 2,
  category: "",
  errorSummary: "",
  diagnosis: "",
  fixSummary: "",
  userActionRequired: "",
  fixedFiles: [],
  commitSha: "",
  updatedAt: "",
};

export function redactSecrets(text) {
  return String(text || "")
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, "[REDACTED_GEMINI_KEY]")
    .replace(/gh[pousr]_[0-9A-Za-z_]{20,}|github_pat_[0-9A-Za-z_]{20,}/g, "[REDACTED_GH_TOKEN]")
    .replace(/hf_[0-9A-Za-z]{16,}/g, "[REDACTED_HF_TOKEN]")
    .replace(/gsk_[0-9A-Za-z]{16,}/g, "[REDACTED_GROQ_KEY]")
    .replace(/sk-ant-[0-9A-Za-z_-]{16,}/g, "[REDACTED_ANTHROPIC_KEY]")
    .replace(/sk-or-[0-9A-Za-z_-]{16,}/g, "[REDACTED_OPENROUTER_KEY]")
    .replace(/sk-[0-9A-Za-z_-]{20,}/g, "[REDACTED_OPENAI_KEY]")
    .replace(/GOCSPX-[0-9A-Za-z_-]{12,}/g, "[REDACTED_OAUTH_SECRET]")
    .replace(/ya29\.[0-9A-Za-z._-]{20,}/g, "[REDACTED_OAUTH_TOKEN]")
    .replace(/1\/\/[0-9A-Za-z_-]{20,}/g, "[REDACTED_REFRESH_TOKEN]")
    .replace(/("(?:client_secret|refresh_token|access_token|id_token)"\s*:\s*)"[^"]+"/gi, '$1"[REDACTED]"')
    .replace(/((?:SAPISID|HSID|SSID|APISID|LOGIN_INFO|__Secure-3PSID|__Secure-1PSID|SID)=)[^\s;,"']+/gi, "$1[REDACTED]")
    .replace(/Bearer\s+[0-9A-Za-z._-]+/gi, "Bearer [REDACTED]");
}

export function summarizeError(err) {
  const raw = err instanceof Error ? `${err.name}: ${err.message}` : String(err || "Unknown error");
  const firstLine = redactSecrets(raw).split(/\r?\n/).find((l) => l.trim()) || "Unknown error";
  return firstLine.trim().slice(0, 240);
}

/**
 * Strips git conflict markers (`<<<<<<< ... ======= ... >>>>>>>`) from text, keeping
 * either the incoming ("theirs") or current ("ours") side cleanly.
 */
export function stripGitConflictMarkers(rawText, prefer = "theirs") {
  const src = String(rawText || "");
  if (!src.includes("<<<<<<<")) return src;
  return src.replace(
    /<<<<<<<[^\r\n]*\r?\n([\s\S]*?)=======\r?\n([\s\S]*?)>>>>>>>[^\r\n]*(?:\r?\n)?/g,
    (_, ours, theirs) => (prefer === "ours" ? ours : theirs)
  );
}

export function readEngineStatus() {
  try {
    if (!fs.existsSync(PATHS.engineStatusJson)) {
      return { ...DEFAULT_STATUS };
    }
    const raw = fs.readFileSync(PATHS.engineStatusJson, "utf8");
    let parsed = null;
    if (raw.includes("<<<<<<<")) {
      try {
        parsed = JSON.parse(stripGitConflictMarkers(raw, "theirs"));
      } catch {
        parsed = JSON.parse(stripGitConflictMarkers(raw, "ours"));
      }
    } else {
      parsed = JSON.parse(raw);
    }
    return { ...DEFAULT_STATUS, ...(parsed && typeof parsed === "object" ? parsed : {}) };
  } catch {
    return { ...DEFAULT_STATUS };
  }
}

export function writeEngineStatus(patch = {}) {
  const prev = readEngineStatus();
  const next = {
    ...prev,
    ...patch,
    errorSummary: patch.errorSummary !== undefined ? redactSecrets(patch.errorSummary).slice(0, 260) : prev.errorSummary,
    diagnosis: patch.diagnosis !== undefined ? redactSecrets(patch.diagnosis).slice(0, 400) : prev.diagnosis,
    fixSummary: patch.fixSummary !== undefined ? redactSecrets(patch.fixSummary).slice(0, 300) : prev.fixSummary,
    userActionRequired:
      patch.userActionRequired !== undefined
        ? redactSecrets(patch.userActionRequired).slice(0, 400)
        : prev.userActionRequired,
    updatedAt: new Date().toISOString(),
  };
  fs.mkdirSync(path.dirname(PATHS.engineStatusJson), { recursive: true });
  fs.writeFileSync(PATHS.engineStatusJson, JSON.stringify(next, null, 2) + "\n", "utf8");
  return next;
}
