import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { WORKSPACE_ROOT } from "./lib/env.mjs";

const TRACKED_FILES = [
  "_queue/proposals.json",
  "_queue/news.json",
  "_ops/content-calendar.csv",
  "_ops/processed-clips.json",
  "_ops/engine-status.json",
  "_ops/performance-insights.json",
];

function safeJsonParse(text, fallback) {
  try {
    const parsed = JSON.parse(String(text || ""));
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

function normalizeCsvProjectId(line) {
  const trimmed = String(line || "").trim();
  if (!trimmed) return "";
  if (trimmed.startsWith('"')) {
    const m = trimmed.match(/^"((?:[^"]|"")*)"/);
    return m ? m[1].replace(/""/g, '"').trim() : "";
  }
  const idx = trimmed.indexOf(",");
  return (idx === -1 ? trimmed : trimmed.slice(0, idx)).trim();
}

export function mergeProposals(base = [], local = [], remote = []) {
  const baseArr = Array.isArray(base) ? base : [];
  const localArr = Array.isArray(local) ? local : [];
  const remoteArr = Array.isArray(remote) ? remote : [];

  const baseById = new Map(baseArr.filter((p) => p?.id).map((p) => [p.id, p]));
  const remoteMap = new Map(remoteArr.filter((p) => p?.id).map((p) => [p.id, { ...p }]));

  const addedLocally = [];
  for (const item of localArr) {
    if (!item?.id) continue;
    const baseItem = baseById.get(item.id);
    if (!baseItem) {
      if (!remoteMap.has(item.id)) {
        addedLocally.push(item);
      }
      continue;
    }

    if (JSON.stringify(baseItem) !== JSON.stringify(item)) {
      const target = remoteMap.get(item.id);
      if (target) {
        const wasPublishedRemote = String(target.status || "").toUpperCase() === "PUBLISHED";
        const isPendingLocal = String(item.status || "").toUpperCase() === "PENDING";
        const merged = { ...target, ...item };
        if (wasPublishedRemote && isPendingLocal) {
          merged.status = target.status;
          merged.youtubeUrl = target.youtubeUrl || merged.youtubeUrl;
          merged.publishedAt = target.publishedAt || merged.publishedAt;
        }
        remoteMap.set(item.id, merged);
      }
    }
  }

  const updatedRemote = remoteArr
    .filter((p) => p?.id)
    .map((p) => remoteMap.get(p.id) || p);

  const combined = [];
  const seen = new Set();
  for (const item of [...addedLocally, ...updatedRemote]) {
    if (!item?.id || seen.has(item.id)) continue;
    seen.add(item.id);
    combined.push(item);
    if (combined.length >= 30) break;
  }
  return combined;
}

export function mergeCalendarCsv(localText = "", remoteText = "") {
  const remoteLines = String(remoteText || "")
    .split(/\r?\n/)
    .map((l) => l.trimEnd())
    .filter((l) => l.trim().length > 0);
  const localLines = String(localText || "")
    .split(/\r?\n/)
    .map((l) => l.trimEnd())
    .filter((l) => l.trim().length > 0);

  if (remoteLines.length === 0) {
    return localLines.length > 0 ? `${localLines.join("\n")}\n` : "";
  }

  const header = remoteLines[0];
  const existingIds = new Set(
    remoteLines.slice(1).map(normalizeCsvProjectId).filter(Boolean)
  );
  const merged = [...remoteLines];

  for (const line of localLines.slice(1)) {
    const id = normalizeCsvProjectId(line);
    if (!id) continue;
    if (!existingIds.has(id)) {
      existingIds.add(id);
      merged.push(line);
    }
  }

  if (merged[0] !== header) merged[0] = header;
  return `${merged.join("\n")}\n`;
}

export function mergeProcessedClips(localArr = [], remoteArr = []) {
  const remoteList = Array.isArray(remoteArr) ? remoteArr : [];
  const localList = Array.isArray(localArr) ? localArr : [];
  const out = [];
  const seen = new Set();

  for (const entry of [...remoteList, ...localList]) {
    if (!entry || typeof entry !== "object") continue;
    const hasKeyFields = Boolean(entry.clipId || entry.projectId);
    const key = hasKeyFields
      ? `${entry.clipId || ""}|${entry.projectId || ""}`
      : JSON.stringify(entry);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(entry);
  }
  return out;
}

export function mergeEngineStatus(localObj = null, remoteObj = null) {
  if (!remoteObj || typeof remoteObj !== "object") return localObj || {};
  if (!localObj || typeof localObj !== "object") return remoteObj || {};
  const localTs = Date.parse(localObj.updatedAt || "");
  const remoteTs = Date.parse(remoteObj.updatedAt || "");
  if (Number.isNaN(remoteTs)) return localObj;
  if (Number.isNaN(localTs)) return remoteObj;
  return localTs >= remoteTs ? localObj : remoteObj;
}

export function mergePerformanceInsights(localObj = null, remoteObj = null) {
  if (!remoteObj || typeof remoteObj !== "object") return localObj || {};
  if (!localObj || typeof localObj !== "object") return remoteObj || {};
  const localTs = Date.parse(localObj.updatedAt || "");
  const remoteTs = Date.parse(remoteObj.updatedAt || "");
  if (!Number.isNaN(localTs) && !Number.isNaN(remoteTs) && localTs !== remoteTs) {
    return localTs > remoteTs ? localObj : remoteObj;
  }
  const localCount = Number(localObj.totalVideos || 0);
  const remoteCount = Number(remoteObj.totalVideos || 0);
  if (localCount !== remoteCount) {
    return localCount > remoteCount ? localObj : remoteObj;
  }
  return !Number.isNaN(localTs) ? localObj : remoteObj;
}

function runGit(args) {
  const res = spawnSync("git", args, {
    cwd: WORKSPACE_ROOT,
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

function readWorkspaceFile(relPath) {
  const abs = path.join(WORKSPACE_ROOT, relPath);
  return fs.existsSync(abs) ? fs.readFileSync(abs, "utf8") : "";
}

function writeWorkspaceFile(relPath, content) {
  const abs = path.join(WORKSPACE_ROOT, relPath);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, content, "utf8");
}

function readHeadBaseline(relPath) {
  const res = runGit(["show", `HEAD:${relPath}`]);
  return res.ok ? res.stdout : "";
}

async function syncStateMain() {
  const localSnap = {};
  const baseSnap = {};
  let hasLocalChanges = false;

  for (const relPath of TRACKED_FILES) {
    const localText = readWorkspaceFile(relPath);
    const baseText = readHeadBaseline(relPath);
    localSnap[relPath] = localText;
    baseSnap[relPath] = baseText;
    if (localText.trim() !== baseText.trim()) {
      hasLocalChanges = true;
    }
  }

  if (!hasLocalChanges) {
    console.log("No ops or proposal state changes to commit.");
    return;
  }

  runGit(["config", "user.name", "qab-autopilot-bot"]);
  runGit(["config", "user.email", "qab-autopilot-bot@users.noreply.github.com"]);

  let lastErr = "";
  for (let attempt = 1; attempt <= 5; attempt++) {
    const fetched = runGit(["fetch", "origin", "main"]);
    if (!fetched.ok) {
      lastErr = fetched.stderr || "git fetch failed";
    } else {
      const reset = runGit(["reset", "--hard", "origin/main"]);
      if (!reset.ok) {
        lastErr = reset.stderr || "git reset failed";
      } else {
        const remoteProposals = safeJsonParse(readWorkspaceFile("_queue/proposals.json"), []);
        const baseProposals = safeJsonParse(baseSnap["_queue/proposals.json"], []);
        const localProposals = safeJsonParse(localSnap["_queue/proposals.json"], []);
        writeWorkspaceFile(
          "_queue/proposals.json",
          `${JSON.stringify(mergeProposals(baseProposals, localProposals, remoteProposals), null, 2)}\n`
        );

        const remoteNews = safeJsonParse(readWorkspaceFile("_queue/news.json"), { stories: [] });
        const baseNews = safeJsonParse(baseSnap["_queue/news.json"], { stories: [] });
        const localNews = safeJsonParse(localSnap["_queue/news.json"], { stories: [] });
        const mergedNewsStories = mergeProposals(
          baseNews?.stories || [],
          localNews?.stories || [],
          remoteNews?.stories || []
        );
        writeWorkspaceFile(
          "_queue/news.json",
          `${JSON.stringify({ updatedAt: new Date().toISOString(), stories: mergedNewsStories.slice(0, 45) }, null, 2)}\n`
        );

        const remoteCsv = readWorkspaceFile("_ops/content-calendar.csv");
        writeWorkspaceFile(
          "_ops/content-calendar.csv",
          mergeCalendarCsv(localSnap["_ops/content-calendar.csv"], remoteCsv)
        );

        const remoteClips = safeJsonParse(readWorkspaceFile("_ops/processed-clips.json"), []);
        const localClips = safeJsonParse(localSnap["_ops/processed-clips.json"], []);
        writeWorkspaceFile(
          "_ops/processed-clips.json",
          `${JSON.stringify(mergeProcessedClips(localClips, remoteClips), null, 2)}\n`
        );

        const remoteStatus = safeJsonParse(readWorkspaceFile("_ops/engine-status.json"), null);
        const localStatus = safeJsonParse(localSnap["_ops/engine-status.json"], null);
        writeWorkspaceFile(
          "_ops/engine-status.json",
          `${JSON.stringify(mergeEngineStatus(localStatus, remoteStatus), null, 2)}\n`
        );

        const remoteInsights = safeJsonParse(readWorkspaceFile("_ops/performance-insights.json"), null);
        const localInsights = safeJsonParse(localSnap["_ops/performance-insights.json"], null);
        writeWorkspaceFile(
          "_ops/performance-insights.json",
          `${JSON.stringify(mergePerformanceInsights(localInsights, remoteInsights), null, 2)}\n`
        );

        runGit(["add", ...TRACKED_FILES]);
        const diff = runGit(["diff", "--cached", "--quiet"]);
        if (diff.ok) {
          console.log("No ops or proposal state changes to commit after merge.");
          return;
        }

        const commit = runGit([
          "commit",
          "-m",
          "chore(autopilot): sync proposals, processed clips, and calendar [skip ci]",
        ]);
        if (!commit.ok) {
          lastErr = commit.stderr || "git commit failed";
        } else {
          const push = runGit(["push", "origin", "main"]);
          if (push.ok) {
            console.log(`[SYNC] Pushed merged state cleanly on attempt ${attempt}.`);
            return;
          }
          lastErr = push.stderr || "git push failed";
        }
      }
    }

    if (attempt < 5) {
      const waitMs = 1000 + Math.floor(Math.random() * 2000);
      await new Promise((r) => setTimeout(r, waitMs));
    }
  }

  throw new Error(`Failed to sync state after 5 attempts: ${lastErr}`);
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  syncStateMain().catch((err) => {
    console.error("[SYNC] Fatal error:", err);
    process.exit(1);
  });
}
