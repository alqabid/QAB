import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "..", "..");

const BINARY_EXT_RX = /\.(?:png|jpe?g|webp|gif|mp4|mov|mkv|avi|webm|mp3|wav|m4a|flac|aac|woff2?|ttf|otf|ico|pdf|zip|rar|7z|onnx|bin)$/i;

const SKIP_FILES = new Set([
  "automation/scripts/check-secret-leaks.mjs",
  "automation/scripts/lib/engine-status.mjs",
  "automation/scripts/mask-secrets.mjs",
  "automation/tests/pipeline.test.mjs",
]);

const SECRET_RULES = [
  {
    name: "GitHub PAT",
    rx: /\b(?:ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|gho_[A-Za-z0-9]{20,})\b/,
  },
  {
    name: "Hugging Face Token",
    rx: /\bhf_[A-Za-z0-9]{20,}\b/,
  },
  {
    name: "Groq API Key",
    rx: /\bgsk_[A-Za-z0-9]{20,}\b/,
  },
  {
    name: "Google API Key",
    rx: /\bAIza[0-9A-Za-z_-]{30,}\b/,
  },
  {
    name: "Google OAuth Client Secret",
    rx: /\bGOCSPX-[0-9A-Za-z_-]{15,}\b/,
  },
  {
    name: "Google OAuth Access/Refresh Token",
    rx: /\b(?:ya29\.[0-9A-Za-z._-]{25,}|1\/\/[0-9A-Za-z_-]{25,})\b/,
  },
  {
    name: "Private Key Block",
    rx: /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  },
  {
    name: "Netscape Auth Cookie",
    rx: /\t(?:TRUE|FALSE)\t\/\t(?:TRUE|FALSE)\t\d+\t(?:SAPISID|HSID|SSID|__Secure-3PSID|LOGIN_INFO)\t\S{8,}/,
  },
  {
    name: "Hardcoded JSON OAuth Secret/Token",
    rx: /"(?:client_secret|refresh_token|access_token)"\s*:\s*"(?![\[<]|your_|example|placeholder)[^"]{12,}"/i,
  },
];

export function scanTrackedFilesForLeaks(repoRoot = REPO_ROOT) {
  const rawList = execSync("git ls-files -z", {
    cwd: repoRoot,
    encoding: "utf8",
    maxBuffer: 20 * 1024 * 1024,
  });
  const files = rawList.split("\0").filter(Boolean);
  const findings = [];
  let filesScanned = 0;

  for (const relPath of files) {
    const normalized = relPath.replace(/\\/g, "/");
    if (BINARY_EXT_RX.test(normalized) || SKIP_FILES.has(normalized)) continue;

    const absPath = path.join(repoRoot, relPath);
    if (!fs.existsSync(absPath)) continue;

    let stat;
    try {
      stat = fs.statSync(absPath);
    } catch {
      continue;
    }
    if (!stat.isFile() || stat.size > 5 * 1024 * 1024) continue;

    filesScanned++;
    let content = "";
    try {
      content = fs.readFileSync(absPath, "utf8");
    } catch {
      continue;
    }

    for (const rule of SECRET_RULES) {
      if (rule.rx.test(content)) {
        findings.push({ file: normalized, rule: rule.name });
      }
    }
  }

  return { filesScanned, findings };
}

const isMain =
  Boolean(process.argv[1]) &&
  fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);

if (isMain) {
  const { filesScanned, findings } = scanTrackedFilesForLeaks(REPO_ROOT);
  if (findings.length > 0) {
    console.error(`[SECURITY] Secret leak guard detected ${findings.length} issue(s):`);
    for (const f of findings) {
      console.error(`  - ${f.file}: matched ${f.rule}`);
    }
    process.exit(1);
  }
  console.log(`[SECURITY] Secret leak check passed (${filesScanned} tracked files clean).`);
}
