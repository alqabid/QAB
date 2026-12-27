import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { GoogleGenAI } from "@google/genai";
import { WORKSPACE_ROOT, AUTOMATION_ROOT, PATHS } from "./lib/env.mjs";
import { getGeminiTextModels } from "./lib/gemini.mjs";
import { getGroqChatModels } from "./lib/free-llm.mjs";
import {
  readEngineStatus,
  writeEngineStatus,
  redactSecrets,
  stripGitConflictMarkers,
  summarizeError,
} from "./lib/engine-status.mjs";
import { attemptYouTubeTokenSelfHeal } from "./upload-youtube.mjs";

const ALLOWED_EDIT_PREFIXES = [
  "automation/scripts/",
  "automation/src/",
  ".github/workflows/",
];

const KNOWN_USER_ISSUES = [
  {
    id: "youtube_oauth",
    pattern: /invalid_grant|token has been expired or revoked|YouTube OAuth.*(?:missing|expired|revoked)|youtube-token\.json/i,
    category: "credentials",
    userActionRequired:
      "YouTube OAuth token is expired or revoked. 1) Run `npm run auth:youtube` locally inside `automation/` and update `YOUTUBE_TOKEN_JSON` in GitHub Secrets. 2) To prevent 7-day token expiry permanently, open Google Cloud Console -> APIs & Services -> OAuth consent screen -> set Publishing status to 'In production'.",
  },
  {
    pattern:
      /Sign in to confirm you.?re not a bot|cookies.*expired|Use --cookies-from-browser|requires YOUTUBE_COOKIES|Sign in to confirm your age|This content isn.?t available/i,
    category: "credentials",
    userActionRequired:
      "YouTube rejected the cloud runner session (expired YOUTUBE_COOKIES). Open a fresh Incognito/Private browser window, sign in to YouTube, export cookies.txt, close the Incognito window immediately so YouTube doesn't rotate the session, and update the YOUTUBE_COOKIES secret in GitHub.",
  },
  {
    pattern: /API_KEY_INVALID|GEMINI_API_KEY.*missing|PERMISSION_DENIED.*generativelanguage|Quota exceeded.*gemini/i,
    category: "credentials",
    userActionRequired:
      "Gemini API key is missing, invalid, or out of quota. Check `GEMINI_API_KEY` in GitHub Secrets.",
  },
  {
    pattern: /TWITCH_CLIENT|Invalid OAuth token.*twitch|401 Unauthorized.*twitch/i,
    category: "credentials",
    userActionRequired:
      "Twitch API credentials were rejected. Check `TWITCH_CLIENT_ID` and `TWITCH_CLIENT_SECRET` in GitHub Secrets.",
  },
];

const LOG_TAG_FILE_MAP = [
  { tag: /\[DOC\]|produceDocumentary|researchDocumentaryTopic/i, file: "automation/scripts/documentary.mjs" },
  { tag: /\[WISDOM(?::[A-Z]+)?\]|produceWisdomVideo|downloadWisdomClipAsset/i, file: "automation/scripts/wisdom.mjs" },
  { tag: /wisdom-scout|discoverWisdomVideos/i, file: "automation/scripts/lib/wisdom-scout.mjs" },
  { tag: /doc-researcher|searchDocumentaryCandidates|multiEngineWebSearch/i, file: "automation/scripts/lib/doc-researcher.mjs" },
  { tag: /\[WORLD-NEWS\]|publishWorldNews|scoutWorldwideNews|fetchBeatMatchedVideoClips/i, file: "automation/scripts/world-news.mjs" },
  { tag: /\[AUTH\]|Authenticity gate|assertJobAuthentic|normalizeStreamerKey|isSameStreamer/i, file: "automation/scripts/authenticity.mjs" },
  { tag: /\[CURATE\]|buildSeenTracker|isAlreadyProcessed|normalizeSourceUrl/i, file: "automation/scripts/lib/curation.mjs" },
  { tag: /\[LAYOUT\]|detectClipLayout/i, file: "automation/scripts/lib/layout.mjs" },
  { tag: /\[UPLOAD\]|videos\.insert|thumbnails\.set|uploadShortToYouTube/i, file: "automation/scripts/upload-youtube.mjs" },
  { tag: /\[CUTOUT\]|removeBackground/i, file: "automation/scripts/lib/cutout.mjs" },
  { tag: /\[TRANSCRIBE\]|\[VIDEO\]|whisper|ensureWhisperReady/i, file: "automation/scripts/transcribe.mjs" },
  { tag: /\[TTS\]|edge-tts|kokoro|synthesizeSpeechToMp3/i, file: "automation/scripts/lib/tts.mjs" },
  { tag: /free-llm|generateFreeLlmJson/i, file: "automation/scripts/lib/free-llm.mjs" },
  { tag: /viral-meta|buildViralHashtagsAndTags/i, file: "automation/scripts/lib/viral-meta.mjs" },
  { tag: /\[GEMINI\]|getGeminiTextModels|getGeminiImageModels/i, file: "automation/scripts/lib/gemini.mjs" },
  { tag: /\[SYNC\]|sync-state/i, file: "automation/scripts/sync-state.mjs" },
  { tag: /\[STORYBOARD\]/i, file: "automation/scripts/storyboard.mjs" },
  { tag: /\[CARTOON\]/i, file: "automation/scripts/cartoon.mjs" },
  { tag: /\[THUMB\]/i, file: "automation/scripts/thumbnail.mjs" },
  {
    tag: /\[RENDER\]|SymbolicateableError|localhost:3000|renderShortProject|selectComposition|renderMedia/i,
    file: "automation/scripts/render-short.mjs",
  },
  { tag: /\[SCOUT\]/i, file: "automation/scripts/scout.mjs" },
  { tag: /\[DIRECT\]/i, file: "automation/scripts/direct.mjs" },
  { tag: /\[NEWS\]/i, file: "automation/scripts/news.mjs" },
  { tag: /\[ANALYTICS\]/i, file: "automation/scripts/analytics-sync.mjs" },
  { tag: /\[AUTOPILOT\]/i, file: "automation/scripts/autopilot.mjs" },
  { tag: /\[PROPOSE\]/i, file: "automation/scripts/propose.mjs" },
  { tag: /QabDocumentaryThumb/i, file: "automation/src/QabDocumentaryThumb.tsx" },
  { tag: /QabDocumentary/i, file: "automation/src/QabDocumentary.tsx" },
  { tag: /QabNewsShort/i, file: "automation/src/QabNewsShort.tsx" },
  { tag: /QabCartoonShort/i, file: "automation/src/QabCartoonShort.tsx" },
  { tag: /QabShort/i, file: "automation/src/QabShort.tsx" },
  { tag: /QabThumb/i, file: "automation/src/QabThumb.tsx" },
];

const SAFE_SMOKE_IMPORT_FILES = new Set([
  "automation/scripts/lib/env.mjs",
  "automation/scripts/lib/gemini.mjs",
  "automation/scripts/lib/free-llm.mjs",
  "automation/scripts/lib/viral-meta.mjs",
  "automation/scripts/lib/curation.mjs",
  "automation/scripts/lib/layout.mjs",
  "automation/scripts/lib/cutout.mjs",
  "automation/scripts/lib/engine-status.mjs",
  "automation/scripts/lib/doc-researcher.mjs",
  "automation/scripts/lib/vision-verify.mjs",
  "automation/scripts/lib/x-media.mjs",
  "automation/scripts/lib/x-trends.mjs",
  "automation/scripts/authenticity.mjs",
  "automation/scripts/thumb-styles.mjs",
  "automation/scripts/sync-state.mjs",
]);

function parseArgs(argv) {
  const out = {};
  for (const arg of argv.slice(2)) {
    if (!arg.startsWith("--")) continue;
    const eq = arg.indexOf("=");
    if (eq === -1) {
      out[arg.slice(2)] = "true";
    } else {
      out[arg.slice(2, eq)] = arg.slice(eq + 1);
    }
  }
  return out;
}

function runGit(args, cwd = WORKSPACE_ROOT) {
  const res = spawnSync("git", args, {
    cwd,
    encoding: "utf8",
    windowsHide: true,
  });
  return {
    ok: res.status === 0,
    stdout: (res.stdout || "").trim(),
    stderr: (res.stderr || "").trim(),
    status: res.status,
  };
}

function cleanGitLocksAndRebase() {
  const lockAbs = path.join(WORKSPACE_ROOT, ".git", "index.lock");
  if (fs.existsSync(lockAbs)) {
    try {
      fs.unlinkSync(lockAbs);
    } catch {}
  }
  runGit(["rebase", "--abort"]);
  runGit(["merge", "--abort"]);
  runGit(["cherry-pick", "--abort"]);
}

function conflictFreeCommitAndPush(fileList, commitMsg, { throwOnFail = false } = {}) {
  const uniqueFiles = Array.from(new Set(fileList.filter(Boolean)));
  const snap = new Map();
  for (const rel of uniqueFiles) {
    const abs = path.join(WORKSPACE_ROOT, rel);
    if (fs.existsSync(abs)) {
      snap.set(rel, fs.readFileSync(abs, "utf8"));
    }
  }
  if (snap.size === 0) return { pushed: false, sha: "" };

  const otherDirtySnap = new Map();
  const dirtyList = runGit(["diff", "--name-only"]);
  if (dirtyList.ok && dirtyList.stdout) {
    for (const rel of dirtyList.stdout.split(/\r?\n/).map((s) => s.trim()).filter(Boolean)) {
      if (snap.has(rel)) continue;
      const abs = path.join(WORKSPACE_ROOT, rel);
      if (fs.existsSync(abs)) {
        otherDirtySnap.set(rel, fs.readFileSync(abs, "utf8"));
      }
    }
  }

  runGit(["config", "user.name", "qab-autopilot-bot"]);
  runGit(["config", "user.email", "qab-autopilot-bot@users.noreply.github.com"]);

  let lastErr = "";
  try {
    for (let attempt = 1; attempt <= 5; attempt++) {
      cleanGitLocksAndRebase();
      const fetched = runGit(["fetch", "origin", "main"]);
      if (!fetched.ok) {
        lastErr = fetched.stderr || "git fetch failed";
      } else {
        runGit(["reset", "--hard", "HEAD"]);
        const checkedOut = runGit(["checkout", "-f", "-B", "main", "origin/main"]);
        if (!checkedOut.ok) {
          lastErr = checkedOut.stderr || "git checkout -f -B main origin/main failed";
        } else {
          for (const [rel, content] of snap.entries()) {
            const abs = path.join(WORKSPACE_ROOT, rel);
            fs.mkdirSync(path.dirname(abs), { recursive: true });
            fs.writeFileSync(abs, content, "utf8");
          }
          const add = runGit(["add", ...snap.keys()]);
          if (!add.ok) {
            lastErr = add.stderr || "git add failed";
          } else {
            const diff = runGit(["diff", "--cached", "--quiet"]);
            if (diff.ok) {
              return { pushed: false, sha: "" };
            }
            const commit = runGit(["commit", "-m", `${commitMsg} [skip ci]`]);
            if (!commit.ok) {
              lastErr = commit.stderr || "git commit failed";
            } else {
              const push = runGit(["push", "origin", "main"]);
              if (push.ok) {
                const sha = runGit(["rev-parse", "--short", "HEAD"]).stdout;
                return { pushed: true, sha };
              }
              lastErr = push.stderr || "git push failed";
            }
          }
        }
      }
      if (attempt < 5) {
        sleepSyncMs(900 * attempt);
      }
    }
  } finally {
    for (const [rel, content] of otherDirtySnap.entries()) {
      const abs = path.join(WORKSPACE_ROOT, rel);
      try {
        fs.mkdirSync(path.dirname(abs), { recursive: true });
        fs.writeFileSync(abs, content, "utf8");
      } catch {}
    }
  }

  if (throwOnFail) {
    throw new Error(`git push failed after 5 attempts: ${lastErr}`);
  }
  console.warn("[SELF-HEAL] Conflict-free push skipped:", lastErr);
  return { pushed: false, sha: "" };
}

function pushEngineStatus(commitMsg) {
  if (process.env.GITHUB_ACTIONS !== "true" && process.env.SELF_HEAL_PUSH !== "true") {
    return { pushed: false, sha: "" };
  }
  return conflictFreeCommitAndPush(["_ops/engine-status.json"], commitMsg, { throwOnFail: false });
}

function pushCodeFix(files, commitMsg) {
  if (process.env.GITHUB_ACTIONS !== "true" && process.env.SELF_HEAL_PUSH !== "true") {
    return { pushed: false, sha: "" };
  }
  return conflictFreeCommitAndPush([...files, "_ops/engine-status.json"], commitMsg, { throwOnFail: true });
}

function writeGhOutput(key, value) {
  const outPath = process.env.GITHUB_OUTPUT;
  if (!outPath) return;
  fs.appendFileSync(outPath, `${key}=${value}\n`, "utf8");
}

function getPreviousSelfHealDiff(attempt) {
  if (Number(attempt) <= 1) return "";
  const msg = runGit(["log", "-1", "--pretty=%s"]).stdout;
  if (!/^fix\(self-heal\):/i.test(msg)) return "";
  const diff = runGit(["show", "--no-color", "--stat", "--patch", "HEAD", "--", "automation/", ".github/"]).stdout;
  if (!diff) return "";
  return redactSecrets(diff).slice(0, 5000);
}

export function extractErrorContext(logText) {
  const lines = String(logText || "").split(/\r?\n/);
  const tail = lines.slice(-200).join("\n");

  const isNoiseLine = (l) => /^\s*(?:error|cause|status|headers|config|data):\s*(?:undefined|null|false|true|\{\}|\[Object\]),?$/i.test(l);
  let fatalIdx = lines.findLastIndex(
    (l) => !isNoiseLine(l) && /\[(?:WORLD-NEWS|AUTOPILOT|PROPOSE|DOC|UPLOAD|STORYBOARD|RENDER|WISDOM)\]\s*(?:Fatal error|Google API Error|YouTube .*failed|Failed):/i.test(l)
  );
  if (fatalIdx < 0) {
    fatalIdx = lines.findLastIndex(
      (l) => !isNoiseLine(l) && /\b(?:GaxiosError|SymbolicateableError|ReferenceError|TypeError|SyntaxError|RangeError|URIError):/.test(l)
    );
  }
  if (fatalIdx < 0) {
    fatalIdx = lines.findLastIndex(
      (l) => !isNoiseLine(l) && /\bError:\s+\S/.test(l)
    );
  }

  const focalLines =
    fatalIdx >= 0
      ? lines.slice(Math.max(0, fatalIdx - 20), Math.min(lines.length, fatalIdx + 45)).join("\n")
      : lines.slice(-80).join("\n");

  const fallbackLine = [...lines].reverse().find((l) => l.trim() && !isNoiseLine(l)) || "Workflow step failed";
  let rawSummary = (fatalIdx >= 0 && !isNoiseLine(lines[fatalIdx]) ? lines[fatalIdx] : fallbackLine)
    .replace(/^\[(?:AUTOPILOT|PROPOSE|WORLD-NEWS|DOC|UPLOAD|STORYBOARD|WISDOM)\]\s*(?:Fatal error|Failed|Error):\s*/i, "")
    .trim();

  // Enrich terse Gaxios / OAuth errors with embedded error_description or Google API reason
  const errDescMatch = focalLines.match(/error_description:\s*['"]([^'"]+)['"]/i);
  const gErrorMatch = focalLines.match(/\berror:\s*['"]([a-z0-9_.-]+)['"]/i);
  const gReasonMatch = focalLines.match(/\breason:\s*['"]([a-zA-Z0-9_.-]+)['"]/i);
  const extraParts = [];
  if (gErrorMatch && !rawSummary.toLowerCase().includes(gErrorMatch[1].toLowerCase())) extraParts.push(gErrorMatch[1]);
  if (gReasonMatch && !rawSummary.toLowerCase().includes(gReasonMatch[1].toLowerCase())) extraParts.push(gReasonMatch[1]);
  if (errDescMatch && !rawSummary.toLowerCase().includes(errDescMatch[1].toLowerCase())) extraParts.push(errDescMatch[1]);
  if (extraParts.length > 0) {
    rawSummary = `${rawSummary} (${extraParts.join(" — ")})`;
  }
  const summaryLine = rawSummary;

  const fileRefs = new Map();
  const addRef = (rel, lineNum = null) => {
    const norm = String(rel || "").replace(/\\/g, "/");
    if (!fs.existsSync(path.join(WORKSPACE_ROOT, norm))) return;
    if (!fileRefs.has(norm)) fileRefs.set(norm, new Set());
    if (lineNum && Number.isFinite(lineNum)) fileRefs.get(norm).add(lineNum);
  };

  const scriptRe =
    /(?:file:\/\/\/[^\s:)]*?\/|)(automation\/(?:scripts|src)\/[A-Za-z0-9_./-]+\.(?:mjs|js|ts|tsx))(?::(\d+))?/g;
  let match;
  while ((match = scriptRe.exec(logText)) !== null) {
    addRef(match[1], match[2] ? Number(match[2]) : null);
  }

  const wfRe = /(\.github\/workflows\/[A-Za-z0-9_./-]+\.ya?ml)(?::(\d+))?/g;
  while ((match = wfRe.exec(logText)) !== null) {
    addRef(match[1], match[2] ? Number(match[2]) : null);
  }

  for (const rule of LOG_TAG_FILE_MAP) {
    if (rule.tag.test(focalLines) || rule.tag.test(tail.slice(-3000))) {
      addRef(rule.file, null);
    }
  }

  if (fileRefs.size === 0) {
    const action = (process.env.ACTION || "").trim();
    if (/^(publish-news|scout-news|autopilot-news)$/.test(action)) {
      addRef("automation/scripts/world-news.mjs");
    } else if (action === "render-storyboard") {
      addRef("automation/scripts/storyboard.mjs");
    } else if (action === "render-documentary") {
      addRef("automation/scripts/documentary.mjs");
    } else if (action === "publish-wisdom" || action === "scout-wisdom") {
      addRef("automation/scripts/wisdom.mjs");
    } else if (action === "propose") {
      addRef("automation/scripts/propose.mjs");
    } else {
      addRef("automation/scripts/autopilot.mjs");
    }
  }

  if (/ranking/i.test(logText) && fs.existsSync(path.join(WORKSPACE_ROOT, "automation/scripts/autopilot.mjs"))) {
    const apLines = fs.readFileSync(path.join(WORKSPACE_ROOT, "automation/scripts/autopilot.mjs"), "utf8").split(/\r?\n/);
    const idx = apLines.findIndex((l) => l.includes("async function buildRankingJob"));
    if (idx >= 0) addRef("automation/scripts/autopilot.mjs", idx + 50);
  }

  return {
    tail: redactSecrets(tail),
    focal: redactSecrets(focalLines),
    errorSummary: summarizeError(summaryLine),
    fileRefs,
  };
}

function expandLocalImportRefs(fileRefs, focalText = "") {
  const expanded = new Map();
  for (const [k, v] of fileRefs.entries()) {
    expanded.set(k, new Set(v));
  }

  const seeds = [...fileRefs.keys()].slice(0, 2);
  for (const relPath of seeds) {
    if (!relPath.endsWith(".mjs") && !relPath.endsWith(".js")) continue;
    const absPath = path.join(WORKSPACE_ROOT, relPath);
    if (!fs.existsSync(absPath)) continue;
    const content = fs.readFileSync(absPath, "utf8");
    const importRe = /import\s+(?:(?:\{([^};]+)\})|[^\r\n;]+?)\s+from\s+["'](\.[^"']+)["']/g;
    let m;
    while ((m = importRe.exec(content)) !== null) {
      if (expanded.size >= 7) break;
      const importedNames = m[1]
        ? m[1].split(",").map((s) => s.trim().split(/\s+as\s+/)[0].trim()).filter(Boolean)
        : [];
      const targetAbs = path.resolve(path.dirname(absPath), m[2]);
      if (!fs.existsSync(targetAbs)) continue;
      const targetRel = path.relative(WORKSPACE_ROOT, targetAbs).replace(/\\/g, "/");
      if (!isAllowedEditPath(targetRel) || expanded.has(targetRel)) continue;

      const lineCount = fs.readFileSync(targetAbs, "utf8").split(/\r?\n/).length;
      const symbolMentioned =
        focalText && importedNames.some((sym) => sym.length >= 3 && focalText.includes(sym));
      if (symbolMentioned || lineCount <= 320) {
        expanded.set(targetRel, new Set());
      }
    }
  }
  return expanded;
}

export function buildCodeSnippets(fileRefs, focalText = "") {
  const expandedRefs = expandLocalImportRefs(fileRefs, focalText);
  const blocks = [];
  for (const [relPath, lineSet] of [...expandedRefs.entries()].slice(0, 7)) {
    const absPath = path.join(WORKSPACE_ROOT, relPath);
    if (!fs.existsSync(absPath)) continue;
    const allLines = fs.readFileSync(absPath, "utf8").split(/\r?\n/);

    let merged;
    if (allLines.length <= 420) {
      merged = [[1, allLines.length]];
    } else {
      const ranges = [[1, Math.min(50, allLines.length)]];
      if (lineSet.size === 0) {
        ranges.push([Math.max(1, allLines.length - 180), allLines.length]);
      } else {
        for (const ln of [...lineSet].slice(0, 4)) {
          ranges.push([Math.max(1, ln - 130), Math.min(allLines.length, ln + 100)]);
        }
      }

      ranges.sort((a, b) => a[0] - b[0]);
      merged = [];
      for (const r of ranges) {
        if (merged.length === 0 || r[0] > merged[merged.length - 1][1] + 5) {
          merged.push([...r]);
        } else {
          merged[merged.length - 1][1] = Math.max(merged[merged.length - 1][1], r[1]);
        }
      }
    }

    const snippetText = merged
      .map(([start, end]) => {
        const chunk = [];
        for (let i = start; i <= end; i++) {
          chunk.push(`${i}: ${allLines[i - 1]}`);
        }
        return chunk.join("\n");
      })
      .join("\n...\n");

    blocks.push(`=== FILE: ${relPath} ===\n${snippetText}`);
  }
  return blocks.join("\n\n");
}

function isAllowedEditPath(relPath) {
  const norm = String(relPath || "").replace(/\\/g, "/").replace(/^\/+/, "");
  return ALLOWED_EDIT_PREFIXES.some((prefix) => norm.startsWith(prefix)) && !norm.includes("..");
}

function countOccurrences(haystack, needle) {
  if (!needle) return 0;
  let count = 0;
  let pos = 0;
  while (true) {
    const idx = haystack.indexOf(needle, pos);
    if (idx === -1) break;
    count++;
    pos = idx + needle.length;
  }
  return count;
}

export function applyEditToText(originalText, target, replacement, relPath = "file") {
  if (!target || typeof target !== "string") {
    throw new Error(`Empty target snippet for ${relPath}`);
  }
  const hasCrlf = /\r\n/.test(originalText);
  const normOrig = originalText.replace(/\r\n/g, "\n");
  const normTarget = target.replace(/\r\n/g, "\n");
  const normRepl = String(replacement ?? "").replace(/\r\n/g, "\n");

  const exactCount = countOccurrences(normOrig, normTarget);
  if (exactCount === 1) {
    const updatedNorm = normOrig.replace(normTarget, () => normRepl);
    return {
      updated: hasCrlf ? updatedNorm.replace(/\n/g, "\r\n") : updatedNorm,
      matchMode: "exact",
    };
  }
  if (exactCount > 1) {
    throw new Error(
      `Target snippet matched ${exactCount} places in ${relPath} — include more surrounding lines to make it unique.`
    );
  }

  // Fallback: match trimmed lines when indentation/trailing whitespace shifted slightly
  const origLines = normOrig.split("\n");
  let targetLines = normTarget.split("\n");
  while (targetLines.length > 0 && targetLines[0].trim() === "") targetLines.shift();
  while (targetLines.length > 0 && targetLines[targetLines.length - 1].trim() === "") targetLines.pop();

  const canFuzzy =
    targetLines.length >= 2 || (targetLines.length === 1 && targetLines[0].trim().length >= 24);
  if (canFuzzy) {
    const matches = [];
    for (let i = 0; i <= origLines.length - targetLines.length; i++) {
      let ok = true;
      for (let k = 0; k < targetLines.length; k++) {
        if (origLines[i + k].trim() !== targetLines[k].trim()) {
          ok = false;
          break;
        }
      }
      if (ok) matches.push(i);
    }

    if (matches.length === 1) {
      const idx = matches[0];
      const replLines = normRepl.split("\n");
      const spliced = [
        ...origLines.slice(0, idx),
        ...replLines,
        ...origLines.slice(idx + targetLines.length),
      ].join("\n");
      return {
        updated: hasCrlf ? spliced.replace(/\n/g, "\r\n") : spliced,
        matchMode: "trimmed-lines",
      };
    }
    if (matches.length > 1) {
      throw new Error(
        `Target snippet ambiguously matched ${matches.length} blocks in ${relPath} — include more surrounding lines.`
      );
    }
  }

  throw new Error(`Target snippet not found verbatim in ${relPath}`);
}

export function verifyModifiedFiles(relFiles = []) {
  let needsTsc = false;
  let needsYaml = false;
  const scriptsDir = path.join(AUTOMATION_ROOT, "scripts");
  const allScripts = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name.startsWith(".tmp")) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith(".mjs") || entry.name.endsWith(".js")) allScripts.push(full);
    }
  };
  if (fs.existsSync(scriptsDir)) walk(scriptsDir);

  for (const abs of allScripts) {
    const check = spawnSync(process.execPath, ["--check", abs], {
      cwd: WORKSPACE_ROOT,
      encoding: "utf8",
      windowsHide: true,
    });
    if (check.status !== 0) {
      return {
        ok: false,
        reason: `Syntax check failed for ${path.relative(WORKSPACE_ROOT, abs)}: ${(check.stderr || check.stdout).trim()}`,
      };
    }

    if (abs.endsWith(".mjs")) {
      const text = fs.readFileSync(abs, "utf8");
      const re = /import\s+(?:(?:\{([^};]+)\})|[^\r\n;]+?)\s+from\s+["'](\.[^"']+)["']/g;
      let m;
      while ((m = re.exec(text)) !== null) {
        const targetAbs = path.resolve(path.dirname(abs), m[2]);
        if (!fs.existsSync(targetAbs)) {
          return {
            ok: false,
            reason: `Missing relative import in ${path.relative(WORKSPACE_ROOT, abs)}: "${m[2]}" does not exist.`,
          };
        }
        const names = m[1]
          ? m[1].split(",").map((s) => s.trim().split(/\s+as\s+/)[0].trim()).filter(Boolean)
          : [];
        if (names.length > 0) {
          const targetText = fs.readFileSync(targetAbs, "utf8");
          for (const sym of names) {
            const expRe = new RegExp(
              `export\\s+(?:async\\s+)?(?:function|const|let|var|class)\\s+${sym}\\b|export\\s*\\{[\\s\\S]*?\\b${sym}\\b`
            );
            if (!expRe.test(targetText)) {
              return {
                ok: false,
                reason: `Broken named import in ${path.relative(WORKSPACE_ROOT, abs)}: "${sym}" is not exported by ${m[2]}.`,
              };
            }
          }
        }
      }
    }
  }

  for (const rel of relFiles) {
    const norm = String(rel || "").replace(/\\/g, "/");
    if (norm.endsWith(".ts") || norm.endsWith(".tsx")) needsTsc = true;
    if (/^\.github\/workflows\/.*\.ya?ml$/i.test(norm)) needsYaml = true;

    if (SAFE_SMOKE_IMPORT_FILES.has(norm)) {
      const abs = path.join(WORKSPACE_ROOT, norm);
      if (fs.existsSync(abs)) {
        const smoke = spawnSync(
          process.execPath,
          ["--input-type=module", "-e", `await import(${JSON.stringify(pathToFileURL(abs).href)})`],
          { cwd: AUTOMATION_ROOT, encoding: "utf8", windowsHide: true }
        );
        if (smoke.status !== 0) {
          return {
            ok: false,
            reason: `Module load check failed for ${norm}: ${(smoke.stderr || smoke.stdout).trim()}`,
          };
        }
      }
    }
  }

  if (needsTsc) {
    const tscBin = path.join(
      AUTOMATION_ROOT,
      "node_modules",
      ".bin",
      process.platform === "win32" ? "tsc.cmd" : "tsc"
    );
    const tsc = spawnSync(tscBin, ["--noEmit"], {
      cwd: AUTOMATION_ROOT,
      encoding: "utf8",
      windowsHide: true,
      shell: process.platform === "win32",
    });
    if (tsc.status !== 0) {
      return {
        ok: false,
        reason: `TypeScript check failed: ${(tsc.stderr || tsc.stdout).trim()}`,
      };
    }
  }

  if (needsYaml) {
    for (const rel of relFiles) {
      const norm = String(rel || "").replace(/\\/g, "/");
      if (!/^\.github\/workflows\/.*\.ya?ml$/i.test(norm)) continue;
      const abs = path.join(WORKSPACE_ROOT, norm);
      const raw = fs.readFileSync(abs, "utf8");
      if (/\t/.test(raw)) {
        return { ok: false, reason: `YAML syntax error in ${norm}: tabs are not allowed in YAML.` };
      }
      if (raw.includes("workflow_dispatch:")) {
        const inputsSec = raw.split("workflow_dispatch:")[1]?.split("\npermissions:")[0] || "";
        const cnt = [...inputsSec.matchAll(/^\s{6}([a-z0-9_]+):\s*$/gm)].length;
        if (cnt > 25) {
          return { ok: false, reason: `GitHub Actions workflow_dispatch allows at most 25 inputs, ${norm} has ${cnt}.` };
        }
      }
      const pyBin = fs.existsSync(PATHS.venvPython) ? PATHS.venvPython : "python3";
      const pyCheck = spawnSync(
        pyBin,
        ["-c", "import sys, yaml; yaml.safe_load(open(sys.argv[1], encoding='utf-8'))", abs],
        { cwd: WORKSPACE_ROOT, encoding: "utf8", windowsHide: true }
      );
      if (pyCheck.status !== 0 && !/No module named 'yaml'/i.test(pyCheck.stderr || "")) {
        return {
          ok: false,
          reason: `YAML parse failed for ${norm}: ${(pyCheck.stderr || pyCheck.stdout).trim()}`,
        };
      }
    }
  }

  // Run full unit test suite whenever automation/ files are patched (skip during unit tests to avoid recursion)
  const touchedAutomation = relFiles.some((r) => String(r || "").replace(/\\/g, "/").startsWith("automation/"));
  if (touchedAutomation && !process.env.NODE_TEST_CONTEXT) {
    const testRun = spawnSync(process.execPath, ["--test", "tests/*.test.mjs"], {
      cwd: AUTOMATION_ROOT,
      encoding: "utf8",
      timeout: 30_000,
      windowsHide: true,
    });
    if (testRun.status !== 0) {
      return {
        ok: false,
        reason: `Unit tests failed after patch: ${(testRun.stderr || testRun.stdout).trim().slice(-400)}`,
      };
    }
  }

  return { ok: true };
}

function findItemInGitHistory(relFile, matcherFn, maxCommits = 20) {
  const logRes = runGit(["log", "-n", String(maxCommits), "--format=%H", "--", relFile]);
  if (!logRes.ok || !logRes.stdout) return null;
  for (const sha of logRes.stdout.split(/\r?\n/).map((s) => s.trim()).filter(Boolean)) {
    const showRes = runGit(["show", `${sha}:${relFile}`]);
    if (!showRes.ok || !showRes.stdout) continue;
    try {
      const parsed = JSON.parse(showRes.stdout);
      const found = matcherFn(parsed);
      if (found) return found;
    } catch {}
  }
  return null;
}

function purgeTempBuildDirs({ includeWork = false } = {}) {
  for (const entry of fs.readdirSync(AUTOMATION_ROOT, { withFileTypes: true })) {
    if (entry.isDirectory() && entry.name.startsWith(".tmp-autopilot")) {
      fs.rmSync(path.join(AUTOMATION_ROOT, entry.name), { recursive: true, force: true });
    }
  }
  try {
    const tmpDir = os.tmpdir();
    for (const entry of fs.readdirSync(tmpDir, { withFileTypes: true })) {
      if (entry.isDirectory() && /^(?:remotion-|chromium-)/.test(entry.name)) {
        fs.rmSync(path.join(tmpDir, entry.name), { recursive: true, force: true });
      }
    }
  } catch {}
  if (includeWork && PATHS.shortsDir && fs.existsSync(PATHS.shortsDir)) {
    try {
      for (const sDir of fs.readdirSync(PATHS.shortsDir, { withFileTypes: true })) {
        if (!sDir.isDirectory()) continue;
        const workSub = path.join(PATHS.shortsDir, sDir.name, "02_work");
        if (fs.existsSync(workSub)) fs.rmSync(workSub, { recursive: true, force: true });
      }
    } catch {}
  }
}

function sleepSyncMs(ms) {
  if (!ms || ms <= 0) return;
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

export function tryDeterministicHeal({
  logText = "",
  errorSummary = "",
  focal = "",
  attempt = 1,
  dryRun = false,
}) {
  const combined = `${errorSummary}\n${focal}\n${logText.slice(-4000)}`;
  const isJsRuntimeError =
    /\b(?:ReferenceError|TypeError|SyntaxError|RangeError|URIError|EvalError)\b/.test(combined) &&
    !/JSON/i.test(combined);
  const hasPermanentAuthErr =
    /API_KEY_INVALID|invalid_grant|401 Unauthorized|PERMISSION_DENIED|YouTube OAuth invalid_grant|Token has been expired or revoked/i.test(
      combined
    );

  // Playbook 1: Missing or concurrently-clobbered News Story in _queue/news.json
  const newsMissingMatch = combined.match(/News story "([^"]+)" not found in _queue\/news\.json/i);
  if (newsMissingMatch) {
    const targetId = newsMissingMatch[1] || process.env.NEWS_ID || "";
    if (dryRun) {
      return {
        healed: true,
        category: "queue_recovery",
        recoveryMode: "retry",
        diagnosis: `News story "${targetId}" was missing or overwritten in _queue/news.json during concurrent updates.`,
        fixSummary: `Recovering "${targetId}" via git pull, git history, or next approved news story.`,
        fixedFiles: ["_queue/news.json"],
      };
    }
    runGit(["pull", "--rebase", "--autostash", "origin", "main"]);
    const newsAbs = path.join(WORKSPACE_ROOT, "_queue/news.json");
    let db = { stories: [], history: [] };
    try {
      if (fs.existsSync(newsAbs)) db = JSON.parse(fs.readFileSync(newsAbs, "utf8")) || db;
    } catch {}
    const stories = Array.isArray(db.stories) ? db.stories : [];
    const history = Array.isArray(db.history) ? db.history : [];

    if (targetId && targetId !== "APPROVED" && stories.some((s) => s?.id === targetId)) {
      return {
        healed: true,
        category: "queue_recovery",
        recoveryMode: "retry",
        diagnosis: `News story "${targetId}" was already present on remote origin/main after git rebase.`,
        fixSummary: `Synced remote _queue/news.json containing "${targetId}" and retrying publish.`,
        fixedFiles: [],
      };
    }

    const histHit = targetId && history.find((h) => h?.id === targetId && (h.status === "PUBLISHED" || h.status === "RENDERED"));
    if (histHit) {
      return {
        healed: true,
        category: "queue_recovery",
        recoveryMode: "already_done",
        diagnosis: `News story "${targetId}" was already ${histHit.status} (${histHit.youtubeUrl || "completed"}).`,
        fixSummary: `Verified "${targetId}" already finished in queue history; no duplicate publish needed.`,
        fixedFiles: [],
      };
    }

    if (targetId && targetId !== "APPROVED") {
      const restored = findItemInGitHistory(
        "_queue/news.json",
        (parsed) => (parsed?.stories || []).find((s) => s?.id === targetId),
        20
      );
      if (restored) {
        const nextDb = {
          ...db,
          updatedAt: new Date().toISOString(),
          stories: [{ ...restored, status: "APPROVED" }, ...stories.filter((s) => s?.id !== targetId)],
          history,
        };
        fs.writeFileSync(newsAbs, JSON.stringify(nextDb, null, 2) + "\n", "utf8");
        return {
          healed: true,
          category: "queue_recovery",
          recoveryMode: "retry",
          diagnosis: `News story "${targetId}" was clobbered in _queue/news.json by a concurrent update.`,
          fixSummary: `Restored "${targetId}" from git commit history back into _queue/news.json as APPROVED.`,
          fixedFiles: ["_queue/news.json"],
        };
      }
    }

    const nextApproved = stories.find((s) => String(s?.status || "").toUpperCase() === "APPROVED");
    if (nextApproved?.id) {
      return {
        healed: true,
        category: "queue_recovery",
        recoveryMode: "retry",
        overrideNewsId: nextApproved.id,
        diagnosis: `Requested story "${targetId}" is gone; switching retry to queued APPROVED story "${nextApproved.id}".`,
        fixSummary: `Redirected retry to next approved story "${nextApproved.id}".`,
        fixedFiles: [],
      };
    }

    spawnSync(process.execPath, ["scripts/world-news.mjs", "--scout", "--category=all"], {
      cwd: AUTOMATION_ROOT,
      encoding: "utf8",
      windowsHide: true,
    });
    return {
      healed: true,
      category: "queue_recovery",
      recoveryMode: "already_done",
      diagnosis: `Requested story "${targetId}" no longer exists; replenished _queue/news.json with fresh stories.`,
      fixSummary: "Synced and replenished _queue/news.json with fresh breaking news stories.",
      fixedFiles: ["_queue/news.json"],
    };
  }

  // Playbook 2: Missing or concurrently-clobbered Proposal in _queue/proposals.json
  const propMissingMatch = combined.match(/Proposal "([^"]+)" not found in _queue\/proposals\.json/i);
  if (propMissingMatch) {
    const propId = propMissingMatch[1] || process.env.PROPOSAL_ID || "";
    if (dryRun) {
      return {
        healed: true,
        category: "queue_recovery",
        recoveryMode: "retry",
        diagnosis: `Proposal "${propId}" was missing in _queue/proposals.json.`,
        fixSummary: `Recovering proposal "${propId}" via git sync or history.`,
        fixedFiles: ["_queue/proposals.json"],
      };
    }
    runGit(["pull", "--rebase", "--autostash", "origin", "main"]);
    const propAbs = path.join(WORKSPACE_ROOT, "_queue/proposals.json");
    let props = [];
    try {
      if (fs.existsSync(propAbs)) props = JSON.parse(fs.readFileSync(propAbs, "utf8")) || [];
    } catch {}
    if (Array.isArray(props) && props.some((p) => p?.id === propId)) {
      return {
        healed: true,
        category: "queue_recovery",
        recoveryMode: "retry",
        diagnosis: `Proposal "${propId}" recovered from remote origin/main after git rebase.`,
        fixSummary: `Synced remote _queue/proposals.json containing "${propId}".`,
        fixedFiles: [],
      };
    }
    const restoredProp = findItemInGitHistory(
      "_queue/proposals.json",
      (arr) => (Array.isArray(arr) ? arr.find((p) => p?.id === propId) : null),
      20
    );
    if (restoredProp) {
      const nextProps = [{ ...restoredProp, status: "APPROVED" }, ...(Array.isArray(props) ? props : [])];
      fs.writeFileSync(propAbs, JSON.stringify(nextProps, null, 2) + "\n", "utf8");
      return {
        healed: true,
        category: "queue_recovery",
        recoveryMode: "retry",
        diagnosis: `Proposal "${propId}" was overwritten in _queue/proposals.json by a concurrent commit.`,
        fixSummary: `Restored "${propId}" from git history into _queue/proposals.json.`,
        fixedFiles: ["_queue/proposals.json"],
      };
    }
    return { healed: false };
  }

  // Playbook 3: Auto-repair corrupted JSON state files across all 7 queue/ops files
  if (/SyntaxError.*JSON|Unexpected end of JSON|Unexpected token.*JSON|JSON\.parse/i.test(combined)) {
    const stateSpecs = [
      { rel: "_queue/news.json", fallback: '{"stories":[],"history":[]}\n' },
      { rel: "_queue/proposals.json", fallback: "[]\n" },
      { rel: "_queue/storyboards.json", fallback: "[]\n" },
      { rel: "_queue/documentaries.json", fallback: '{"updatedAt":"","items":[]}\n' },
      { rel: "_queue/characters.json", fallback: '{"characters":[]}\n' },
      { rel: "_queue/jobs.json", fallback: "[]\n" },
      { rel: "_ops/processed-clips.json", fallback: "[]\n" },
      { rel: "_ops/engine-status.json", fallback: "{}\n" },
      { rel: "_ops/performance-insights.json", fallback: "{}\n" },
    ];
    const repaired = [];
    for (const spec of stateSpecs) {
      const abs = path.join(WORKSPACE_ROOT, spec.rel);
      if (!fs.existsSync(abs)) continue;
      try {
        JSON.parse(fs.readFileSync(abs, "utf8"));
      } catch {
        repaired.push(spec.rel);
        if (!dryRun) {
          fs.writeFileSync(abs, spec.fallback, "utf8");
        }
      }
    }
    if (repaired.length > 0) {
      return {
        healed: true,
        category: "state_repair",
        recoveryMode: "retry",
        diagnosis: `Corrupted JSON state file detected (${repaired.join(", ")}).`,
        fixSummary: `Reset malformed JSON state file(s) ${repaired.join(", ")} to valid baseline.`,
        fixedFiles: repaired,
      };
    }
  }

  // Playbook 4: Git lock, conflict markers, non-fast-forward push, or sync-state recovery
  if (
    !isJsRuntimeError &&
    /index\.lock|non-fast-forward|failed to push some refs|Failed to sync state|cannot lock ref|CONFLICT \(content\)|rebase in progress|<<<<<<<\s*HEAD/i.test(
      combined
    )
  ) {
    if (!dryRun) {
      cleanGitLocksAndRebase();
      const jsonStateFiles = [
        "_ops/engine-status.json",
        "_ops/processed-clips.json",
        "_queue/proposals.json",
        "_queue/news.json",
        "_queue/documentaries.json",
        "_ops/performance-insights.json",
      ];
      for (const rel of jsonStateFiles) {
        const abs = path.join(WORKSPACE_ROOT, rel);
        if (!fs.existsSync(abs)) continue;
        const raw = fs.readFileSync(abs, "utf8");
        if (raw.includes("<<<<<<<")) {
          fs.writeFileSync(abs, stripGitConflictMarkers(raw, "theirs"), "utf8");
        }
      }
      runGit(["fetch", "origin", "main"]);
      runGit(["checkout", "-B", "main", "origin/main"]);
    }
    return {
      healed: true,
      category: "git_repair",
      recoveryMode: "retry",
      diagnosis: "Git lock, rebase conflict markers, or non-fast-forward push interrupted repo sync.",
      fixSummary: "Aborted partial rebase, stripped conflict markers, synced main cleanly, and retrying.",
      fixedFiles: [],
    };
  }

  // Playbook 5: Remotion / Headless Chromium / Bundle Crash Recovery
  if (
    !isJsRuntimeError &&
    !hasPermanentAuthErr &&
    /Target closed|Protocol error|Navigation failed|Browser has been closed|Timeout.*remotion|Timed out.*waiting|ECONNREFUSED.*(?:127\.0\.0\.1|localhost)|Could not find Chrome|webpack.*bundle/i.test(
      combined
    )
  ) {
    if (!dryRun) {
      purgeTempBuildDirs({ includeWork: false });
      sleepSyncMs(3000);
    }
    return {
      healed: true,
      category: "remotion_repair",
      recoveryMode: "retry",
      diagnosis: "Remotion headless browser or bundle server crashed during render.",
      fixSummary: "Purged temporary Remotion/Chromium caches and prepared clean render retry.",
      fixedFiles: [],
    };
  }

  // Playbook 6: FFmpeg / Corrupt Temp Clip / Media Decode Recovery
  if (
    !isJsRuntimeError &&
    !hasPermanentAuthErr &&
    /Invalid data found when processing input|moov atom not found|Error while decoding stream|Output file does not contain any stream|ffmpeg.*exited with code/i.test(
      combined
    )
  ) {
    if (!dryRun) {
      purgeTempBuildDirs({ includeWork: false });
    }
    return {
      healed: true,
      category: "media_repair",
      recoveryMode: "retry",
      diagnosis: "Corrupted partial video download or invalid FFmpeg media stream halted processing.",
      fixSummary: "Cleared corrupted temporary media files so retry fetches fresh clean streams.",
      fixedFiles: [],
    };
  }

  // Playbook 7: Active YouTube yt-dlp upgrade + stale-cookie cookieless recovery (Attempt 1)
  const hasExplicitBotCookieWall =
    /Sign in to confirm you.?re not a bot|cookies.*expired|Use --cookies-from-browser|requires fresh YOUTUBE_COOKIES|requires YOUTUBE_COOKIES|This content isn.?t available|Could not extract\/download clips from|yt-dlp exited with code/i.test(
      combined
    );
  const hasExtractorErr =
    /nsig extraction failed|Signature extraction failed|Unable to extract|ExtractorError|Requested format is not available|HTTP Error 403: Forbidden|SABR|JS challenge|This content isn.?t available/i.test(
      combined
    );
  if (!isJsRuntimeError && ((Number(attempt) <= 1 && hasExplicitBotCookieWall) || hasExtractorErr)) {
    if (!dryRun) {
      spawnSync(PATHS.ytDlpExe, ["--rm-cache-dir"], { cwd: AUTOMATION_ROOT, encoding: "utf8", windowsHide: true });
      const cookieFile = path.join(AUTOMATION_ROOT, ".yt-cookies.txt");
      if (fs.existsSync(cookieFile)) {
        try {
          fs.unlinkSync(cookieFile);
        } catch {}
      }
      const skipMarker = path.join(AUTOMATION_ROOT, ".tmp-autopilot", ".skip-yt-cookies");
      fs.mkdirSync(path.dirname(skipMarker), { recursive: true });
      fs.writeFileSync(skipMarker, "1\n", "utf8");

      const pipBin =
        process.platform === "win32"
          ? path.join(AUTOMATION_ROOT, ".venv", "Scripts", "pip.exe")
          : path.join(AUTOMATION_ROOT, ".venv", "bin", "pip");
      if (fs.existsSync(pipBin)) {
        spawnSync(pipBin, ["install", "--upgrade", "--quiet", "yt-dlp", "curl_cffi", "bgutil-ytdlp-pot-provider"], {
          cwd: AUTOMATION_ROOT,
          encoding: "utf8",
          windowsHide: true,
        });
      } else {
        spawnSync(PATHS.ytDlpExe, ["-U"], {
          cwd: AUTOMATION_ROOT,
          encoding: "utf8",
          windowsHide: true,
        });
      }
    }
    return {
      healed: true,
      category: "ytdlp_cookie_recovery",
      recoveryMode: "retry",
      diagnosis: "YouTube download hit stale session cookies or an outdated yt-dlp extractor.",
      fixSummary: "Flushed yt-dlp cache, upgraded yt-dlp, and enabled cookieless multi-client retry.",
      fixedFiles: [],
    };
  }

  // Playbook 8: Missing third-party node_modules package recovery
  if (/Cannot find module '(?!\.\/|\.\.\/)[^']+'|ERR_MODULE_NOT_FOUND.*node_modules/i.test(combined)) {
    if (!dryRun) {
      const npmBin = process.platform === "win32" ? "npm.cmd" : "npm";
      const install = spawnSync(npmBin, ["ci"], {
        cwd: AUTOMATION_ROOT,
        env: { ...process.env, npm_config_onnxruntime_node_install_cuda: "skip" },
        encoding: "utf8",
        windowsHide: true,
        shell: process.platform === "win32",
      });
      if (install.status !== 0) return { healed: false };
    }
    return {
      healed: true,
      category: "deps_repair",
      recoveryMode: "retry",
      diagnosis: "Missing or incomplete npm dependency detected inside automation/node_modules.",
      fixSummary: "Restored npm dependencies with `npm ci` prior to retry.",
      fixedFiles: [],
    };
  }

  // Playbook 9: Whisper.cpp / Kokoro-TTS / Edge-TTS cache & transient voice synthesis recovery
  if (
    !isJsRuntimeError &&
    /whisper\.cpp|failed to initialize whisper|ggml-.*\.bin|ENOENT.*whisper|kokoro|NoAudioReceived|edge-tts/i.test(
      combined
    )
  ) {
    if (!dryRun) {
      if (/whisper/i.test(combined) && fs.existsSync(PATHS.whisperDir)) {
        fs.rmSync(PATHS.whisperDir, { recursive: true, force: true });
      }
      const kokoroDir = path.join(AUTOMATION_ROOT, ".kokoro-tts");
      if (/kokoro/i.test(combined) && fs.existsSync(kokoroDir)) {
        fs.rmSync(kokoroDir, { recursive: true, force: true });
      }
      if (/NoAudioReceived|edge-tts/i.test(combined)) {
        sleepSyncMs(4000);
      }
    }
    return {
      healed: true,
      category: "tts_whisper_repair",
      recoveryMode: "retry",
      diagnosis: "TTS or Whisper model cache/connection failed during voice or caption generation.",
      fixSummary: "Cleared corrupt TTS/Whisper caches and paused cleanly before retrying synthesis.",
      fixedFiles: [],
    };
  }

  // Playbook 10a: Clean stale scratch & work directories on disk/lock errors
  if (/\.tmp-autopilot.*(?:ENOENT|EBUSY|EPERM)|ENOSPC/i.test(combined)) {
    if (!dryRun) {
      purgeTempBuildDirs({ includeWork: true });
    }
    return {
      healed: true,
      category: "env_repair",
      recoveryMode: "retry",
      diagnosis: "Temporary autopilot workspace state was locked or exhausted disk space.",
      fixSummary: "Purged stale temporary and work directories prior to retry.",
      fixedFiles: [],
    };
  }

  // Playbook 10b: Transient network / API rate limit (429 / 5xx / ETIMEDOUT) backoff
  if (
    !isJsRuntimeError &&
    !hasPermanentAuthErr &&
    /HTTP (?:429|500|502|503|504)|ETIMEDOUT|ECONNRESET|EAI_AGAIN|ENOTFOUND|fetch failed|socket hang up|rateLimitExceeded|Too Many Requests/i.test(
      combined
    )
  ) {
    if (!dryRun) {
      sleepSyncMs(Number(attempt) <= 1 ? 12000 : 25000);
    }
    return {
      healed: true,
      category: "transient_retry",
      recoveryMode: "retry",
      diagnosis: "Transient upstream network timeout or API rate limit (429/5xx) interrupted the job.",
      fixSummary: "Backed off cleanly after transient API/network error before retrying.",
      fixedFiles: [],
    };
  }

  // Playbook 11: Empty or unclippable news queue replenishment
  if (!isJsRuntimeError && /0 verified real video clips|skippedNoVideo|No stories available/i.test(combined)) {
    if (!dryRun) {
      spawnSync(process.execPath, ["scripts/world-news.mjs", "--scout", "--category=all"], {
        cwd: AUTOMATION_ROOT,
        encoding: "utf8",
        windowsHide: true,
      });
    }
    return {
      healed: true,
      category: "queue_recovery",
      recoveryMode: "retry",
      diagnosis: "Active news queue had no verified matching video clips remaining.",
      fixSummary: "Scouted fresh trending breaking stories with current footage into _queue/news.json.",
      fixedFiles: ["_queue/news.json"],
    };
  }

  // Playbook 12: Remotion Compositor frame-seek / out-of-range asset recovery
  if (
    !isJsRuntimeError &&
    !hasPermanentAuthErr &&
    /No frame found at position|Compositor error|Could not extract frame from compositor/i.test(combined)
  ) {
    if (!dryRun) {
      purgeTempBuildDirs({ includeWork: false });
      sleepSyncMs(3000);
    }
    return {
      healed: true,
      category: "remotion_repair",
      recoveryMode: "retry",
      diagnosis: "Remotion compositor failed while decoding an asset frame position.",
      fixSummary: "Purged cached Remotion bundle & temporary media assets before retrying render.",
      fixedFiles: [],
    };
  }

  // Playbook 13: YouTube daily upload or API quota limit reached (graceful pause, preserve artifacts)
  if (!isJsRuntimeError && /YOUTUBE_QUOTA_EXCEEDED|uploadLimitExceeded|quotaExceeded|exceeded the number of videos they may upload/i.test(combined)) {
    return {
      healed: true,
      category: "quota_paused",
      recoveryMode: "already_done",
      diagnosis: "YouTube daily upload or API quota limit reached; rendered artifacts are preserved for upload after quota reset.",
      fixSummary: "Paused YouTube upload gracefully until daily quota resets at midnight PT.",
      fixedFiles: [],
    };
  }

  // Playbook 15: Missing Documentary or Storyboard queue item recovery
  const docOrSbMatch = combined.match(/(Documentary|Storyboard)\s+"([^"]+)"\s+not found/i);
  if (docOrSbMatch) {
    const kind = docOrSbMatch[1].toLowerCase();
    const targetId = docOrSbMatch[2];
    const relQueue = kind === "documentary" ? "_queue/documentaries.json" : "_queue/storyboards.json";
    if (dryRun) {
      return {
        healed: true,
        category: "queue_recovery",
        recoveryMode: "retry",
        diagnosis: `${docOrSbMatch[1]} "${targetId}" was missing from ${relQueue}.`,
        fixSummary: `Syncing or restoring "${targetId}" from git history into ${relQueue}.`,
        fixedFiles: [relQueue],
      };
    }
    runGit(["pull", "--rebase", "--autostash", "origin", "main"]);
    const restored = findItemInGitHistory(
      relQueue,
      (parsed) => {
        const list = Array.isArray(parsed?.items) ? parsed.items : Array.isArray(parsed?.storyboards) ? parsed.storyboards : Array.isArray(parsed) ? parsed : [];
        return list.find((x) => x?.id === targetId);
      },
      20
    );
    if (restored) {
      const absQueue = path.join(WORKSPACE_ROOT, relQueue);
      let cur = {};
      try { cur = JSON.parse(fs.readFileSync(absQueue, "utf8")); } catch {}
      const key = kind === "documentary" ? "items" : "storyboards";
      const existing = Array.isArray(cur?.[key]) ? cur[key].filter((x) => x?.id !== targetId) : [];
      fs.writeFileSync(absQueue, JSON.stringify({ ...cur, updatedAt: new Date().toISOString(), [key]: [restored, ...existing] }, null, 2) + "\n", "utf8");
      return {
        healed: true,
        category: "queue_recovery",
        recoveryMode: "retry",
        diagnosis: `Restored missing ${kind} "${targetId}" from git history.`,
        fixSummary: `Restored "${targetId}" into ${relQueue} prior to retry.`,
        fixedFiles: [relQueue],
      };
    }
  }

  return { healed: false };
}

function parseAiJsonResponse(rawText) {
  const cleaned = String(rawText || "")
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  const jsonMatch = cleaned.match(/\{[\s\S]*\}/);
  if (!jsonMatch) {
    throw new Error("AI response did not contain a JSON object");
  }
  return JSON.parse(jsonMatch[0]);
}

async function callOpenAiCompatibleDoctor({ url, apiKey, model, prompt, providerLabel, errors }) {
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.1,
        max_tokens: 2800,
        messages: [{ role: "user", content: prompt }],
      }),
    });
    if (!res.ok) {
      errors.push(`${providerLabel}:${model}: HTTP ${res.status}`);
      return null;
    }
    const data = await res.json();
    const rawText = data?.choices?.[0]?.message?.content || "";
    if (!rawText) {
      errors.push(`${providerLabel}:${model}: empty response`);
      return null;
    }
    const parsed = parseAiJsonResponse(rawText);
    console.log(`[SELF-HEAL] Doctor model responded via ${providerLabel}:${model}.`);
    return parsed;
  } catch (err) {
    errors.push(`${providerLabel}:${model}: ${summarizeError(err)}`);
    return null;
  }
}

async function callDoctorModel(prompt) {
  const errors = [];

  // 1. Gemini
  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  if (geminiKey) {
    const ai = new GoogleGenAI({ apiKey: geminiKey });
    const models = await getGeminiTextModels(geminiKey, { preferPro: true });
    for (const model of models) {
      try {
        const response = await ai.models.generateContent({ model, contents: prompt });
        const rawText = (response?.text || "").trim();
        if (!rawText) {
          errors.push(`gemini:${model}: empty response`);
          continue;
        }
        const parsed = parseAiJsonResponse(rawText);
        console.log(`[SELF-HEAL] Doctor model responded via gemini:${model}.`);
        return parsed;
      } catch (err) {
        const msg = summarizeError(err);
        console.warn(`[SELF-HEAL] Model ${model} failed:`, msg);
        errors.push(`gemini:${model}: ${msg}`);
      }
    }
  }

  // 2. OpenAI
  const openaiKey = process.env.OPENAI_API_KEY?.trim();
  if (openaiKey) {
    for (const model of ["gpt-4o", "gpt-4o-mini"]) {
      const hit = await callOpenAiCompatibleDoctor({
        url: "https://api.openai.com/v1/chat/completions",
        apiKey: openaiKey,
        model,
        prompt,
        providerLabel: "openai",
        errors,
      });
      if (hit) return hit;
    }
  }

  // 3. Anthropic Claude
  const anthropicKey = process.env.ANTHROPIC_API_KEY?.trim();
  if (anthropicKey) {
    for (const model of ["claude-3-5-sonnet-latest", "claude-3-5-haiku-latest"]) {
      try {
        const res = await fetch("https://api.anthropic.com/v1/messages", {
          method: "POST",
          headers: {
            "x-api-key": anthropicKey,
            "anthropic-version": "2023-06-01",
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model,
            max_tokens: 2800,
            messages: [{ role: "user", content: prompt }],
          }),
        });
        if (!res.ok) {
          errors.push(`anthropic:${model}: HTTP ${res.status}`);
          continue;
        }
        const data = await res.json();
        const rawText = data?.content?.[0]?.text || "";
        const parsed = parseAiJsonResponse(rawText);
        console.log(`[SELF-HEAL] Doctor model responded via anthropic:${model}.`);
        return parsed;
      } catch (err) {
        errors.push(`anthropic:${model}: ${summarizeError(err)}`);
      }
    }
  }

  // 4. Groq (live model discovery avoids retired/404 model IDs)
  const groqKey = process.env.GROQ_API_KEY?.trim();
  if (groqKey) {
    const groqModels = await getGroqChatModels(groqKey);
    for (const model of groqModels.slice(0, 4)) {
      const hit = await callOpenAiCompatibleDoctor({
        url: "https://api.groq.com/openai/v1/chat/completions",
        apiKey: groqKey,
        model,
        prompt,
        providerLabel: "groq",
        errors,
      });
      if (hit) return hit;
    }
  }

  // 5. Hugging Face Router (Qwen 4 + Qwen 3.8 + Llama 3.3)
  const hfToken = process.env.HF_TOKEN?.trim();
  if (hfToken) {
    for (const model of ["Qwen/Qwen4-35B-A3B", "Qwen/Qwen3.8-27B", "meta-llama/Llama-3.3-70B-Instruct"]) {
      const hit = await callOpenAiCompatibleDoctor({
        url: "https://router.huggingface.co/v1/chat/completions",
        apiKey: hfToken,
        model,
        prompt,
        providerLabel: "huggingface",
        errors,
      });
      if (hit) return hit;
    }
  }

  // 6. OpenRouter Free Fallback (Gemma 4 + Llama 3.3)
  const orKey = process.env.OPENROUTER_API_KEY?.trim();
  if (orKey) {
    for (const model of ["google/gemma-4-31b-it:free", "meta-llama/llama-3.3-70b-instruct:free", "openrouter/free"]) {
      const hit = await callOpenAiCompatibleDoctor({
        url: "https://openrouter.ai/api/v1/chat/completions",
        apiKey: orKey,
        model,
        prompt,
        providerLabel: "openrouter",
        errors,
      });
      if (hit) return hit;
    }
  }

  // 7. Cloudflare Workers AI + Cerebras + Pollinations zero-key doctor failover
  const cfAcc = process.env.CF_ACCOUNT_ID?.trim();
  const cfTok = process.env.CF_API_TOKEN?.trim();
  if (cfAcc && cfTok) {
    const hit = await callOpenAiCompatibleDoctor({
      url: `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(cfAcc)}/ai/v1/chat/completions`,
      apiKey: cfTok,
      model: "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
      prompt,
      providerLabel: "cloudflare",
      errors,
    });
    if (hit) return hit;
  }

  const cerebrasKey = process.env.CEREBRAS_API_KEY?.trim();
  if (cerebrasKey) {
    const hit = await callOpenAiCompatibleDoctor({
      url: "https://api.cerebras.ai/v1/chat/completions",
      apiKey: cerebrasKey,
      model: "llama-3.3-70b",
      prompt,
      providerLabel: "cerebras",
      errors,
    });
    if (hit) return hit;
  }

  if (process.env.POLLINATIONS_LLM !== "false") {
    for (const model of ["openai-fast", "mistral", "deepseek"]) {
      try {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 22_000);
        const res = await fetch("https://text.pollinations.ai/openai", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ model, temperature: 0.2, messages: [{ role: "user", content: prompt }] }),
          signal: ctrl.signal,
        });
        clearTimeout(timer);
        if (!res.ok) {
          errors.push(`pollinations:${model}: HTTP ${res.status}`);
          continue;
        }
        const data = await res.json();
        const rawText = data?.choices?.[0]?.message?.content || "";
        if (!rawText) {
          errors.push(`pollinations:${model}: empty response`);
          continue;
        }
        console.log(`[SELF-HEAL] Doctor model responded via pollinations:${model}.`);
        return parseAiJsonResponse(rawText);
      } catch (err) {
        errors.push(`pollinations:${model}: ${summarizeError(err)}`);
      }
    }
  }

  const uniqueErrors = Array.from(new Set(errors.filter(Boolean)));
  throw new Error(uniqueErrors.slice(0, 4).join(" | ") || "No AI API key configured for self-heal.");
}

function buildDoctorPrompt({
  errorSummary,
  focal,
  tail,
  codeSnippets,
  previousFeedback = "",
  previousAttemptDiff = "",
  recentCommits = "",
  attempt = 1,
}) {
  return `You are the QAB Backend Self-Healing Doctor (Attempt ${attempt}/2).
A Node.js / Remotion / TypeScript backend automation job just failed on GitHub Actions.
Analyze the error, stack trace, and source code snippets, and return a JSON object with a surgical fix if it is a code bug.
${
  recentCommits
    ? `\nRECENT COMMITS (check if a recent change introduced the bug):\n${recentCommits}\n`
    : ""
}${
  previousAttemptDiff
    ? `\nPREVIOUS SELF-HEAL ATTEMPT ALREADY APPLIED THIS PATCH (do NOT undo or repeat it — fix the remaining root cause):\n${previousAttemptDiff}\n`
    : ""
}${
  previousFeedback
    ? `\nPREVIOUS PATCH PASS FAILED VERIFICATION:\n${previousFeedback}\nFix your patch so every target matches uniquely and syntax/imports/types pass.\n`
    : ""
}ERROR SUMMARY:
${errorSummary}

FOCAL LOG & STACK TRACE:
${focal}

RECENT LOG TAIL:
${tail.slice(-6000)}

RELEVANT SOURCE CODE (line numbers shown for reference ONLY — do NOT include line numbers in "target" or "replacement"):
${codeSnippets.slice(0, 56000)}

RULES:
1. Return ONLY valid JSON matching this schema:
{
  "fixable": boolean,
  "category": "code_bug" | "config_bug" | "external_api" | "credentials",
  "diagnosis": "1-2 concise sentences explaining the root cause",
  "fixSummary": "1 concise sentence explaining what the patch changes",
  "userActionRequired": "If fixable is false, explain exactly what the user must fix; otherwise empty string",
  "edits": [
    {
      "file": "automation/scripts/...",
      "target": "exact unique multi-line substring from the file WITHOUT line numbers",
      "replacement": "exact drop-in replacement string WITHOUT line numbers"
    }
  ]
}
2. Only edit files under automation/scripts/, automation/src/, or .github/workflows/.
3. Keep edits minimal, surgical, and fix the true root cause (not just masking a symptom).
4. Every "target" MUST match ONE unique location in the existing file text (without the "123: " line-number prefixes). Include enough surrounding context lines so it is unique.
5. Do not invent non-existent imports, exports, or deprecated Gemini model names.
6. If the failure is due to expired cookies, revoked OAuth tokens, missing API keys, or external outages that a code change cannot fix, set "fixable": false.`;
}

async function main() {
  const args = parseArgs(process.argv);
  const logPath = args.log || process.env.QAB_ENGINE_LOG || "/tmp/qab-engine.log";
  const attempt = Math.max(1, Number(args.attempt || process.env.SELF_HEAL_ATTEMPT || "1") || 1);
  const maxAttempts = 2;

  const logText = fs.existsSync(logPath) ? fs.readFileSync(logPath, "utf8") : "";
  const { tail, focal, errorSummary, fileRefs } = extractErrorContext(logText);
  const prevStatus = readEngineStatus();

  const baseMeta = {
    action: process.env.ACTION || prevStatus.action || "",
    proposalId: process.env.PROPOSAL_ID || prevStatus.proposalId || "",
    runNumber: process.env.GITHUB_RUN_NUMBER ? Number(process.env.GITHUB_RUN_NUMBER) : prevStatus.runNumber,
    runId: process.env.GITHUB_RUN_ID ? Number(process.env.GITHUB_RUN_ID) : prevStatus.runId,
    attempt,
    maxAttempts,
    errorSummary,
  };

  // Fast-path deterministic recovery before classifying credentials or spending AI quota
  const fastHeal = tryDeterministicHeal({ logText, errorSummary, focal, attempt, dryRun: false });
  if (fastHeal.healed) {
    if (fastHeal.recoveryMode === "already_done") {
      writeEngineStatus({
        ...baseMeta,
        state: "healthy",
        category: fastHeal.category,
        diagnosis: fastHeal.diagnosis,
        fixSummary: fastHeal.fixSummary,
        userActionRequired: "",
        fixedFiles: fastHeal.fixedFiles || [],
      });
      if (fastHeal.fixedFiles?.length > 0) {
        const pushed = pushCodeFix(
          fastHeal.fixedFiles,
          `chore(self-heal): ${fastHeal.fixSummary.slice(0, 72)}`
        );
        if (pushed.sha) writeEngineStatus({ commitSha: pushed.sha });
      } else {
        pushEngineStatus("chore(self-heal): duplicate or completed job resolved");
      }
      writeGhOutput("healed", "true");
      writeGhOutput("recovery_mode", "already_done");
      console.log(`[SELF-HEAL] Completed state verified (${fastHeal.category}): ${fastHeal.fixSummary}`);
      process.exit(0);
    }

    writeEngineStatus({
      ...baseMeta,
      state: "healed_retrying",
      category: fastHeal.category,
      diagnosis: fastHeal.diagnosis,
      fixSummary: fastHeal.fixSummary,
      userActionRequired: "",
      fixedFiles: fastHeal.fixedFiles || [],
    });
    if (fastHeal.fixedFiles?.length > 0) {
      const pushed = pushCodeFix(
        fastHeal.fixedFiles,
        `fix(self-heal): ${fastHeal.fixSummary.slice(0, 72)}`
      );
      if (pushed.sha) writeEngineStatus({ commitSha: pushed.sha });
    } else {
      pushEngineStatus("chore(self-heal): applied deterministic recovery");
    }
    writeGhOutput("healed", "true");
    writeGhOutput("recovery_mode", "retry");
    if (fastHeal.overrideNewsId) {
      writeGhOutput("override_news_id", fastHeal.overrideNewsId);
    }
    console.log(`[SELF-HEAL] Deterministic fix applied (${fastHeal.category}): ${fastHeal.fixSummary}`);
    process.exit(0);
  }

  // Never let an earlier non-fatal warning mask a genuine JS, Remotion, FFmpeg, or build crash.
  const fatalText = `${errorSummary}\n${focal}`;
  const isFatalCodeError =
    /\b(?:ReferenceError|TypeError|SyntaxError|RangeError|URIError|EvalError|Cannot find module|ERR_MODULE_NOT_FOUND)\b/.test(
      fatalText
    );
  const isBuildOrToolError =
    /\b(?:ffmpeg|remotion|Authenticity gate|invalidTags|ENOENT|404 Not Found.*models\/gemini)\b/i.test(
      fatalText
    );

  const youtubeOAuthRule = KNOWN_USER_ISSUES.find((r) => r.id === "youtube_oauth");
  if (!isFatalCodeError && youtubeOAuthRule && youtubeOAuthRule.pattern.test(fatalText)) {
    const tokenHeal = await attemptYouTubeTokenSelfHeal({ persistToGithub: true }).catch((err) => ({
      healed: false,
      hasBackup: Boolean(String(process.env.YOUTUBE_TOKEN_JSON_BACKUP || "").trim()),
      hasWritePat: false,
      message: err?.message || "OAuth self-heal errored",
    }));
    if (tokenHeal.healed) {
      const category =
        tokenHeal.mode === "backup_promoted" ? "oauth_backup_failover" : "oauth_token_refreshed";
      const fixSummary = tokenHeal.syncedToGithub
        ? `${tokenHeal.message} Auto-updated GitHub Secret YOUTUBE_TOKEN_JSON via QAB_SECRETS_PAT.`
        : `${tokenHeal.message} Applied repaired token locally for this run's retry${tokenHeal.hasWritePat ? " (GitHub Secret sync failed)" : " (add QAB_SECRETS_PAT secret to sync across runs)"}.`;
      writeEngineStatus({
        ...baseMeta,
        state: "healed_retrying",
        category,
        diagnosis: tokenHeal.message,
        fixSummary,
        userActionRequired: "",
        fixedFiles: [],
      });
      pushEngineStatus("chore(self-heal): auto-recovered YouTube OAuth token");
      writeGhOutput("healed", "true");
      writeGhOutput("recovery_mode", "retry");
      console.log(`[SELF-HEAL] ${category}: ${fixSummary}`);
      process.exit(0);
    }

    const userActionRequired =
      `YouTube OAuth recovery failed (${tokenHeal.hasBackup ? "primary & backup" : "primary"} refresh token expired/revoked). ` +
      "Run `npm run auth:youtube` locally inside `automation/` (auto-syncs `YOUTUBE_TOKEN_JSON` when `QAB_SECRETS_PAT` or `gh` auth is configured)." +
      (!tokenHeal.hasWritePat
        ? " Also add `QAB_SECRETS_PAT` (Secrets: Read & write) and optional `YOUTUBE_TOKEN_JSON_BACKUP` (`npm run auth:youtube -- --backup`) in GitHub Secrets."
        : "");
    writeEngineStatus({
      ...baseMeta,
      state: "needs_user_action",
      category: "credentials",
      diagnosis: `${errorSummary} (OAuth self-heal: ${tokenHeal.message})`,
      fixSummary: "",
      userActionRequired,
    });
    pushEngineStatus("chore(self-heal): report user action required");
    writeGhOutput("healed", "false");
    console.log(`[SELF-HEAL] User action required (credentials): ${userActionRequired}`);
    process.exit(2);
  }

  if (!isFatalCodeError && !isBuildOrToolError) {
    for (const rule of KNOWN_USER_ISSUES) {
      if (rule.id === "youtube_oauth") continue;
      if (rule.pattern.test(fatalText)) {
        writeEngineStatus({
          ...baseMeta,
          state: "needs_user_action",
          category: rule.category,
          diagnosis: errorSummary,
          fixSummary: "",
          userActionRequired: rule.userActionRequired,
        });
        pushEngineStatus("chore(self-heal): report user action required");
        writeGhOutput("healed", "false");
        console.log(`[SELF-HEAL] User action required (${rule.category}): ${rule.userActionRequired}`);
        process.exit(2);
      }
    }
  }

  writeEngineStatus({
    ...baseMeta,
    state: "healing",
    category: "diagnosing",
    diagnosis: `Attempt ${attempt}/${maxAttempts}: Inspecting stack trace and preparing an automatic fix…`,
    fixSummary: "",
    userActionRequired: "",
  });
  pushEngineStatus("chore(self-heal): broadcasting healing status");

  const codeSnippets = buildCodeSnippets(fileRefs, focal);
  const previousAttemptDiff = getPreviousSelfHealDiff(attempt);
  const recentCommits = redactSecrets(runGit(["log", "-5", "--oneline"]).stdout || "").slice(0, 600);
  let previousFeedback = "";

  for (let pass = 1; pass <= 3; pass++) {
    let plan;
    try {
      const prompt = buildDoctorPrompt({
        errorSummary,
        focal,
        tail,
        codeSnippets,
        previousFeedback,
        previousAttemptDiff,
        recentCommits,
        attempt,
      });
      plan = await callDoctorModel(prompt);
    } catch (err) {
      const errMsg = summarizeError(err);
      writeEngineStatus({
        ...baseMeta,
        state: "needs_user_action",
        category: "ai_error",
        diagnosis: errMsg,
        userActionRequired: `Auto-heal AI call failed (${errMsg}). Check GitHub Actions logs for details.`,
      });
      pushEngineStatus("chore(self-heal): AI diagnosis failed");
      writeGhOutput("healed", "false");
      console.error("[SELF-HEAL] AI diagnosis failed:", err);
      process.exit(1);
    }

    if (!plan?.fixable || !Array.isArray(plan.edits) || plan.edits.length === 0) {
      writeEngineStatus({
        ...baseMeta,
        state: "needs_user_action",
        category: plan?.category || "unfixable",
        diagnosis: plan?.diagnosis || errorSummary,
        fixSummary: "",
        userActionRequired:
          plan?.userActionRequired || "Could not auto-patch this error safely. Check GitHub Actions logs.",
      });
      pushEngineStatus("chore(self-heal): report non-auto-fixable issue");
      writeGhOutput("healed", "false");
      console.log("[SELF-HEAL] Not auto-fixable:", plan?.diagnosis);
      process.exit(2);
    }

    const modifiedFiles = [];
    try {
      for (const edit of plan.edits) {
        const rel = String(edit.file || "").replace(/\\/g, "/");
        if (!isAllowedEditPath(rel)) {
          throw new Error(`Blocked edit outside allowed directories: ${rel}`);
        }
        const abs = path.join(WORKSPACE_ROOT, rel);
        if (!fs.existsSync(abs)) {
          throw new Error(`Target file does not exist: ${rel}`);
        }
        const original = fs.readFileSync(abs, "utf8");
        const { updated, matchMode } = applyEditToText(
          original,
          edit.target,
          edit.replacement ?? "",
          rel
        );
        if (matchMode !== "exact") {
          console.log(`[SELF-HEAL] Matched edit in ${rel} via ${matchMode}.`);
        }
        fs.writeFileSync(abs, updated, "utf8");
        if (!modifiedFiles.includes(rel)) modifiedFiles.push(rel);
      }

      const check = verifyModifiedFiles(modifiedFiles);
      if (!check.ok) {
        throw new Error(check.reason);
      }

      writeEngineStatus({
        ...baseMeta,
        state: "healed_retrying",
        category: plan.category || "code_bug",
        diagnosis: plan.diagnosis || errorSummary,
        fixSummary: plan.fixSummary || `Patched ${modifiedFiles.join(", ")}`,
        userActionRequired: "",
        fixedFiles: modifiedFiles,
      });

      const pushed = pushCodeFix(
        modifiedFiles,
        `fix(self-heal): ${(plan.fixSummary || errorSummary).slice(0, 72)}`
      );
      if (pushed.sha) writeEngineStatus({ commitSha: pushed.sha });

      writeGhOutput("healed", "true");
      writeGhOutput("recovery_mode", "retry");
      console.log(
        `[SELF-HEAL] Applied & verified fix on attempt ${attempt} pass ${pass} (${modifiedFiles.join(", ")}). Resuming engine...`
      );
      process.exit(0);
    } catch (applyErr) {
      runGit(["checkout", "--", "automation/", ".github/"]);
      previousFeedback = summarizeError(applyErr);
      console.warn(`[SELF-HEAL] Pass ${pass} patch rejected (${previousFeedback}).`);
      if (pass === 3) {
        writeEngineStatus({
          ...baseMeta,
          state: "needs_user_action",
          category: "patch_failed",
          diagnosis: `${plan?.diagnosis || errorSummary} (Patch verification failed: ${previousFeedback})`,
          fixSummary: "",
          userActionRequired: "Auto-patch failed verification and was safely reverted. Check GitHub Actions logs.",
          fixedFiles: [],
        });
        pushEngineStatus("chore(self-heal): patch verification failed");
        writeGhOutput("healed", "false");
        writeGhOutput("recovery_mode", "failed");
        process.exit(1);
      }
    }
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  main();
}
