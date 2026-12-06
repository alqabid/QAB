import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { GoogleGenAI } from "@google/genai";
import { WORKSPACE_ROOT, AUTOMATION_ROOT } from "./lib/env.mjs";
import { getGeminiTextModels } from "./lib/gemini.mjs";
import {
  readEngineStatus,
  writeEngineStatus,
  redactSecrets,
  summarizeError,
} from "./lib/engine-status.mjs";

const ALLOWED_EDIT_PREFIXES = [
  "automation/scripts/",
  "automation/src/",
  ".github/workflows/",
];

const KNOWN_USER_ISSUES = [
  {
    pattern: /invalid_grant|YouTube OAuth|youtube-token\.json|Refresh token.*revoked/i,
    category: "credentials",
    userActionRequired:
      "YouTube OAuth token is expired or revoked. Re-run `npm run auth:youtube` locally and update the `YOUTUBE_TOKEN_JSON` secret in GitHub.",
  },
  {
    pattern: /Sign in to confirm you.?re not a bot|cookies.*expired|Use --cookies-from-browser|requires YOUTUBE_COOKIES|Could not extract\/download clips from.*youtu/i,
    category: "credentials",
    userActionRequired:
      "YouTube rejected the session cookies. Export a fresh `cookies.txt` from Chrome and update the `YOUTUBE_COOKIES` secret in GitHub.",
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
  {
    pattern: /Proposal ".*" not found in _queue\/proposals\.json/i,
    category: "queue_state",
    userActionRequired:
      "The selected proposal ID was not found in `_queue/proposals.json`. Scout a fresh proposal from the Create tab.",
  },
];

const LOG_TAG_FILE_MAP = [
  { tag: /\[CARTOON\]/i, file: "automation/scripts/cartoon.mjs" },
  { tag: /\[THUMB\]/i, file: "automation/scripts/thumbnail.mjs" },
  { tag: /\[RENDER\]|SymbolicateableError|localhost:3000|renderShortProject|selectComposition|renderMedia/i, file: "automation/scripts/render-short.mjs" },
  { tag: /\[SCOUT\]/i, file: "automation/scripts/scout.mjs" },
  { tag: /\[DIRECT\]/i, file: "automation/scripts/direct.mjs" },
  { tag: /\[NEWS\]/i, file: "automation/scripts/news.mjs" },
  { tag: /\[ANALYTICS\]/i, file: "automation/scripts/analytics-sync.mjs" },
  { tag: /\[AUTOPILOT\]/i, file: "automation/scripts/autopilot.mjs" },
  { tag: /\[PROPOSE\]/i, file: "automation/scripts/propose.mjs" },
];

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

function pushEngineStatus(commitMsg) {
  if (process.env.GITHUB_ACTIONS !== "true" && process.env.SELF_HEAL_PUSH !== "true") {
    return { pushed: false, sha: "" };
  }
  runGit(["config", "user.name", "qab-autopilot-bot"]);
  runGit(["config", "user.email", "qab-autopilot-bot@users.noreply.github.com"]);
  runGit(["add", "_ops/engine-status.json"]);
  const diff = runGit(["diff", "--cached", "--quiet"]);
  if (diff.ok) {
    return { pushed: false, sha: "" };
  }
  const commit = runGit(["commit", "-m", `${commitMsg} [skip ci]`]);
  if (!commit.ok) {
    console.warn("[SELF-HEAL] Status commit skipped:", commit.stderr);
    return { pushed: false, sha: "" };
  }
  runGit(["pull", "--rebase", "--autostash", "origin", "main"]);
  const push = runGit(["push", "origin", "main"]);
  if (!push.ok) {
    console.warn("[SELF-HEAL] Status push failed:", push.stderr);
    return { pushed: false, sha: "" };
  }
  const sha = runGit(["rev-parse", "--short", "HEAD"]).stdout;
  return { pushed: true, sha };
}

function pushCodeFix(files, commitMsg) {
  if (process.env.GITHUB_ACTIONS !== "true" && process.env.SELF_HEAL_PUSH !== "true") {
    return { pushed: false, sha: "" };
  }
  runGit(["config", "user.name", "qab-autopilot-bot"]);
  runGit(["config", "user.email", "qab-autopilot-bot@users.noreply.github.com"]);
  runGit(["add", ...files, "_ops/engine-status.json"]);
  const diff = runGit(["diff", "--cached", "--quiet"]);
  if (diff.ok) {
    return { pushed: false, sha: "" };
  }
  const commit = runGit(["commit", "-m", `${commitMsg} [skip ci]`]);
  if (!commit.ok) {
    throw new Error(`git commit failed: ${commit.stderr}`);
  }
  runGit(["pull", "--rebase", "--autostash", "origin", "main"]);
  const push = runGit(["push", "origin", "main"]);
  if (!push.ok) {
    throw new Error(`git push failed: ${push.stderr}`);
  }
  const sha = runGit(["rev-parse", "--short", "HEAD"]).stdout;
  return { pushed: true, sha };
}

function writeGhOutput(key, value) {
  const outPath = process.env.GITHUB_OUTPUT;
  if (!outPath) return;
  fs.appendFileSync(outPath, `${key}=${value}\n`, "utf8");
}

function extractErrorContext(logText) {
  const lines = String(logText || "").split(/\r?\n/);
  const tail = lines.slice(-160).join("\n");

  const fatalIdx = lines.findLastIndex((l) =>
    /Fatal error:|ReferenceError:|TypeError:|SyntaxError:|Error:/i.test(l)
  );
  const focalLines =
    fatalIdx >= 0
      ? lines.slice(Math.max(0, fatalIdx - 15), Math.min(lines.length, fatalIdx + 35)).join("\n")
      : lines.slice(-60).join("\n");

  const summaryLine =
    (fatalIdx >= 0 ? lines[fatalIdx] : lines.slice(-5).find((l) => l.trim())) ||
    "Workflow step failed";

  const fileRefs = new Map();
  const addRef = (rel, lineNum = null) => {
    const norm = rel.replace(/\\/g, "/");
    if (!fs.existsSync(path.join(WORKSPACE_ROOT, norm))) return;
    if (!fileRefs.has(norm)) fileRefs.set(norm, new Set());
    if (lineNum && Number.isFinite(lineNum)) fileRefs.get(norm).add(lineNum);
  };

  const re = /(?:file:\/\/\/[^\s:)]*?\/|)(automation\/(?:scripts|src)\/[A-Za-z0-9_./-]+\.(?:mjs|js|ts|tsx))(?::(\d+))?/g;
  let match;
  while ((match = re.exec(logText)) !== null) {
    addRef(match[1], match[2] ? Number(match[2]) : null);
  }

  for (const rule of LOG_TAG_FILE_MAP) {
    if (rule.tag.test(focalLines) || rule.tag.test(tail.slice(-1800))) {
      addRef(rule.file, null);
    }
  }

  if (fileRefs.size === 0) {
    const action = (process.env.ACTION || "").trim();
    addRef(action === "propose" ? "automation/scripts/propose.mjs" : "automation/scripts/autopilot.mjs");
  }

  if (/ranking/i.test(logText) && fs.existsSync(path.join(WORKSPACE_ROOT, "automation/scripts/autopilot.mjs"))) {
    const apLines = fs.readFileSync(path.join(WORKSPACE_ROOT, "automation/scripts/autopilot.mjs"), "utf8").split(/\r?\n/);
    const idx = apLines.findIndex((l) => l.includes("async function buildRankingJob"));
    if (idx >= 0) addRef("automation/scripts/autopilot.mjs", idx + 50);
  }

  return {
    tail: redactSecrets(tail),
    focal: redactSecrets(focalLines),
    errorSummary: summarizeError(summaryLine.replace(/^\[(?:AUTOPILOT|PROPOSE)\]\s*Fatal error:\s*/i, "")),
    fileRefs,
  };
}

function buildCodeSnippets(fileRefs) {
  const blocks = [];
  for (const [relPath, lineSet] of [...fileRefs.entries()].slice(0, 5)) {
    const absPath = path.join(WORKSPACE_ROOT, relPath);
    if (!fs.existsSync(absPath)) continue;
    const allLines = fs.readFileSync(absPath, "utf8").split(/\r?\n/);

    const ranges = [[1, Math.min(40, allLines.length)]];
    if (lineSet.size === 0) {
      ranges.push([Math.max(1, allLines.length - 140), allLines.length]);
    } else {
      for (const ln of [...lineSet].slice(0, 3)) {
        ranges.push([Math.max(1, ln - 120), Math.min(allLines.length, ln + 90)]);
      }
    }

    ranges.sort((a, b) => a[0] - b[0]);
    const merged = [];
    for (const r of ranges) {
      if (merged.length === 0 || r[0] > merged[merged.length - 1][1] + 5) {
        merged.push([...r]);
      } else {
        merged[merged.length - 1][1] = Math.max(merged[merged.length - 1][1], r[1]);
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

function verifyModifiedFiles(relFiles) {
  let needsTsc = false;
  const scriptsDir = path.join(AUTOMATION_ROOT, "scripts");
  const allMjs = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith(".mjs") || entry.name.endsWith(".js")) allMjs.push(full);
    }
  };
  if (fs.existsSync(scriptsDir)) walk(scriptsDir);

  for (const abs of allMjs) {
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
  }

  for (const rel of relFiles) {
    if (rel.endsWith(".ts") || rel.endsWith(".tsx")) needsTsc = true;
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

  return { ok: true };
}

async function discoverGeminiModels(apiKey) {
  const defaults = [
    process.env.GEMINI_TEXT_MODEL?.trim(),
    "gemini-2.5-flash",
    "gemini-2.5-flash-lite",
    "gemini-2.0-flash",
  ].filter(Boolean);

  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`
    );
    if (!res.ok) return defaults;
    const data = await res.json();
    const live = (data?.models || [])
      .filter(
        (m) =>
          Array.isArray(m.supportedGenerationMethods) &&
          m.supportedGenerationMethods.includes("generateContent") &&
          /gemini-(2\.5|3\.|2\.0)-(flash|pro)/i.test(m.name || "") &&
          !/tts|image|vision|audio|embedding/i.test(m.name || "")
      )
      .map((m) => String(m.name).replace(/^models\//, ""));
    return Array.from(new Set([...defaults, ...live]));
  } catch {
    return defaults;
  }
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

async function callDoctorModel(prompt) {
  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  const errors = [];

  if (geminiKey) {
    const ai = new GoogleGenAI({ apiKey: geminiKey });
    const models = await getGeminiTextModels(geminiKey);
    for (const model of models) {
      try {
        const response = await ai.models.generateContent({ model, contents: prompt });
        const rawText = (response?.text || "").trim();
        if (!rawText) {
          errors.push(`${model}: empty response`);
          continue;
        }
        return parseAiJsonResponse(rawText);
      } catch (err) {
        const msg = summarizeError(err);
        console.warn(`[SELF-HEAL] Model ${model} failed:`, msg);
        errors.push(`${model}: ${msg}`);
      }
    }
  }

  const openaiKey = process.env.OPENAI_API_KEY?.trim();
  if (openaiKey) {
    for (const model of ["gpt-4o-mini", "gpt-4o"]) {
      try {
        const res = await fetch("https://api.openai.com/v1/chat/completions", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${openaiKey}`,
          },
          body: JSON.stringify({
            model,
            temperature: 0.1,
            messages: [{ role: "user", content: prompt }],
          }),
        });
        if (!res.ok) {
          errors.push(`${model}: HTTP ${res.status}`);
          continue;
        }
        const data = await res.json();
        const rawText = data?.choices?.[0]?.message?.content || "";
        return parseAiJsonResponse(rawText);
      } catch (err) {
        errors.push(`${model}: ${summarizeError(err)}`);
      }
    }
  }

  throw new Error(errors[errors.length - 1] || errors[0] || "No AI API key configured for self-heal.");
}

function buildDoctorPrompt({ errorSummary, focal, tail, codeSnippets, previousFeedback = "" }) {
  return `You are the QAB Backend Self-Healing Doctor.
A Node.js / Remotion / TypeScript backend automation job just failed on GitHub Actions.
Analyze the error, stack trace, and source code snippets, and return a JSON object with a surgical fix if it is a code bug.
${previousFeedback ? `\nPREVIOUS PATCH ATTEMPT FAILED VERIFICATION:\n${previousFeedback}\nFix your patch so every target matches verbatim and syntax/types pass.\n` : ""}
ERROR SUMMARY:
${errorSummary}

FOCAL LOG & STACK TRACE:
${focal}

RECENT LOG TAIL:
${tail.slice(-5000)}

RELEVANT SOURCE CODE (line numbers shown for reference ONLY — do NOT include line numbers in "target" or "replacement"):
${codeSnippets.slice(0, 32000)}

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
      "target": "exact multi-line substring from the file WITHOUT line numbers",
      "replacement": "exact drop-in replacement string WITHOUT line numbers"
    }
  ]
}
2. Only edit files under automation/scripts/, automation/src/, or .github/workflows/.
3. Keep edits minimal and surgical.
4. Every "target" MUST match the existing file text verbatim (without the "123: " line-number prefixes).
5. If the failure is due to expired cookies, revoked OAuth tokens, missing API keys, or external outages that a code change cannot fix, set "fixable": false.`;
}

async function main() {
  const args = parseArgs(process.argv);
  const logPath = args.log || process.env.QAB_ENGINE_LOG || "/tmp/qab-engine.log";
  const attempt = Number(args.attempt || process.env.SELF_HEAL_ATTEMPT || "1");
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

  // Never let an earlier non-fatal log warning (e.g. a skipped clip's bot/cookie warning)
  // override a genuine JavaScript runtime/syntax crash. Only match KNOWN_USER_ISSUES against
  // the fatal error summary & focal crash window, and skip when the crash is clearly a JS error.
  const isFatalCodeError =
    /\b(?:ReferenceError|TypeError|SyntaxError|RangeError|URIError|EvalError)\b/.test(errorSummary) ||
    /\b(?:ReferenceError|TypeError|SyntaxError|RangeError|URIError|EvalError):/.test(focal);

  if (!isFatalCodeError) {
    const fatalText = `${errorSummary}\n${focal}`;
    for (const rule of KNOWN_USER_ISSUES) {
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
    diagnosis: "Issue detected. Inspecting stack trace and preparing an automatic fix…",
    fixSummary: "",
    userActionRequired: "",
  });
  pushEngineStatus("chore(self-heal): broadcasting healing status");

  const codeSnippets = buildCodeSnippets(fileRefs);
  let previousFeedback = "";

  for (let pass = 1; pass <= 2; pass++) {
    let plan;
    try {
      const prompt = buildDoctorPrompt({
        errorSummary,
        focal,
        tail,
        codeSnippets,
        previousFeedback,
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
        if (!edit.target || !original.includes(edit.target)) {
          throw new Error(`Target snippet not found verbatim in ${rel}`);
        }
        const updated = original.replace(edit.target, edit.replacement ?? "");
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
      console.log(`[SELF-HEAL] Applied & verified fix on pass ${pass} (${modifiedFiles.join(", ")}). Resuming engine...`);
      process.exit(0);
    } catch (applyErr) {
      runGit(["checkout", "--", "automation/", ".github/"]);
      previousFeedback = summarizeError(applyErr);
      console.warn(`[SELF-HEAL] Pass ${pass} patch rejected (${previousFeedback}).`);
      if (pass === 2) {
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
        process.exit(1);
      }
    }
  }
}

main();
