import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_WORKSPACE_ROOT = path.resolve(__dirname, "..", "..", "..");

/**
 * Normalizes a raw OAuth token JSON string, quoted JSON string, base64-encoded JSON string,
 * or pre-parsed token object into a validated Google OAuth token object.
 */
export function normalizeOAuthTokenData(rawInput) {
  if (rawInput && typeof rawInput === "object" && !Array.isArray(rawInput)) {
    const hasTok = Boolean(String(rawInput.refresh_token || rawInput.access_token || "").trim());
    if (!hasTok) {
      return { ok: false, reason: "OAuth token object is missing refresh_token and access_token." };
    }
    return { ok: true, data: rawInput, cleanedFrom: "object" };
  }

  let text = String(rawInput || "").replace(/^\uFEFF/, "").trim();
  if (!text) {
    return { ok: false, reason: "OAuth token payload is empty." };
  }

  let cleanedFrom = "json";
  if (
    (text.startsWith("'") && text.endsWith("'")) ||
    (text.startsWith('"') && text.endsWith('"'))
  ) {
    const unwrapped = text.slice(1, -1).trim();
    if (unwrapped.startsWith("{")) {
      text = unwrapped;
      cleanedFrom = "quoted_json";
    }
  }

  let parsed = null;
  if (text.startsWith("{")) {
    try {
      parsed = JSON.parse(text);
    } catch (err) {
      return { ok: false, reason: `Malformed OAuth token JSON: ${err.message}` };
    }
  } else {
    try {
      const decoded = Buffer.from(text, "base64").toString("utf8").replace(/^\uFEFF/, "").trim();
      if (!decoded.startsWith("{")) {
        return { ok: false, reason: "OAuth token payload is neither JSON nor base64 JSON." };
      }
      parsed = JSON.parse(decoded);
      cleanedFrom = "base64_json";
    } catch (err) {
      return { ok: false, reason: `Invalid base64/JSON OAuth token: ${err.message}` };
    }
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { ok: false, reason: "Parsed OAuth token is not a JSON object." };
  }

  const hasRefresh = typeof parsed.refresh_token === "string" && parsed.refresh_token.trim().length > 0;
  const hasAccess = typeof parsed.access_token === "string" && parsed.access_token.trim().length > 0;
  if (!hasRefresh && !hasAccess) {
    return { ok: false, reason: "OAuth token JSON is missing both refresh_token and access_token." };
  }

  return { ok: true, data: parsed, cleanedFrom };
}

/**
 * Resolves the GitHub `owner/repo` slug from `GITHUB_REPOSITORY` or git `origin`.
 */
export function resolveGithubRepo(cwd = DEFAULT_WORKSPACE_ROOT) {
  const envRepo = String(process.env.GITHUB_REPOSITORY || "").trim();
  if (/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(envRepo)) {
    return envRepo;
  }
  const res = spawnSync("git", ["remote", "get-url", "origin"], {
    cwd,
    encoding: "utf8",
    windowsHide: true,
  });
  const remote = String(res.stdout || "").trim();
  const match = remote.match(/github\.com[:/]([^/\s]+\/[^/\s]+?)(?:\.git)?$/i);
  return match ? match[1] : "";
}

/**
 * Returns true when a fine-grained/classic PAT capable of writing Actions Secrets is available.
 */
export function hasSecretsWritePermission() {
  return Boolean(String(process.env.QAB_SECRETS_PAT || process.env.GH_SECRETS_PAT || "").trim());
}

/**
 * Encrypts and writes a GitHub Actions repository secret via `gh secret set` (stdin-only).
 * Never logs or returns secret values or PAT strings.
 */
export function updateGithubActionsSecret(
  secretName,
  secretValue,
  { repo = "", token = "", allowLocalGhAuth = false } = {}
) {
  const name = String(secretName || "").trim();
  if (!/^[A-Z0-9_]+$/.test(name)) {
    return { ok: false, method: "none", reason: "Invalid secret name format." };
  }
  const payload = String(secretValue ?? "");
  if (!payload.trim()) {
    return { ok: false, method: "none", reason: `Cannot set empty secret value for ${name}.` };
  }

  const targetRepo = String(repo || resolveGithubRepo() || "").trim();
  if (!targetRepo) {
    return { ok: false, method: "none", reason: "Could not resolve GitHub repository owner/name." };
  }

  const pat = String(token || process.env.QAB_SECRETS_PAT || process.env.GH_SECRETS_PAT || "").trim();
  if (!pat && (!allowLocalGhAuth || process.env.GITHUB_ACTIONS === "true")) {
    return {
      ok: false,
      method: "none",
      reason: "Missing QAB_SECRETS_PAT secret (GitHub's default GITHUB_TOKEN cannot write Actions secrets).",
    };
  }

  const childEnv = pat ? { ...process.env, GH_TOKEN: pat } : process.env;
  const res = spawnSync("gh", ["secret", "set", name, "--repo", targetRepo], {
    input: payload,
    env: childEnv,
    encoding: "utf8",
    windowsHide: true,
  });

  const method = pat ? "gh_pat" : "gh_cli";
  if (res.status === 0) {
    return { ok: true, method, reason: "OK" };
  }
  const errDetail = String(res.stderr || res.error?.message || "gh secret set failed")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 220);
  return { ok: false, method, reason: errDetail || "gh secret set failed" };
}
