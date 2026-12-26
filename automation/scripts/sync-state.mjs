import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { WORKSPACE_ROOT } from "./lib/env.mjs";
import { normalizeWisdomUrlKey } from "./lib/wisdom-scout.mjs";
import { normalizeTrendingTopicKey } from "./lib/trending-topics.mjs";
import { stripGitConflictMarkers } from "./lib/engine-status.mjs";
import { mergeCheckpointsDb } from "./lib/checkpoint.mjs";

const TRACKED_FILES = [
  "_queue/proposals.json",
  "_queue/news.json",
  "_queue/documentaries.json",
  "_queue/wisdom.json",
  "_queue/trending-longform.json",
  "_ops/content-calendar.csv",
  "_ops/processed-clips.json",
  "_ops/engine-status.json",
  "_ops/performance-insights.json",
  "_ops/checkpoints.json",
];

function safeJsonParse(text, fallback) {
  const src = String(text || "");
  if (!src.trim()) return fallback;
  if (src.includes("<<<<<<<")) {
    for (const side of ["theirs", "ours"]) {
      try {
        const parsed = JSON.parse(stripGitConflictMarkers(src, side));
        if (parsed !== null && parsed !== undefined) return parsed;
      } catch {}
    }
  }
  try {
    const parsed = JSON.parse(src);
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

function cleanGitWorkspaceState() {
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

export function resetBranchToOriginMain(gitRunner = runGit) {
  const fetched = gitRunner(["fetch", "origin", "main"]);
  if (!fetched.ok) {
    return { ok: false, stderr: fetched.stderr || "git fetch failed" };
  }
  gitRunner(["reset", "--hard", "HEAD"]);
  const checkout = gitRunner(["checkout", "-f", "-B", "main", "origin/main"]);
  if (!checkout.ok) {
    return {
      ok: false,
      stderr: checkout.stderr || "git checkout -f -B main origin/main failed",
    };
  }
  return { ok: true, stderr: "" };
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

const NEWS_STOPWORDS = new Set([
  "says", "said", "after", "over", "with", "from", "into", "that", "this", "will", "have",
  "been", "amid", "news", "report", "reports", "update", "live", "watch", "breaking",
  "could", "would", "should", "about", "their", "there", "they", "what", "when", "where",
  "which", "while", "more", "than", "then", "also", "just", "most", "some", "against",
  "during", "first", "latest", "story", "video",
]);

export function extractNewsTokens(headline = "") {
  return String(headline || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/['’]s\b/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !NEWS_STOPWORDS.has(w));
}

export function isSimilarNewsHeadline(a = "", b = "") {
  const normA = String(a || "").toLowerCase().trim();
  const normB = String(b || "").toLowerCase().trim();
  if (!normA || !normB) return false;
  if (normA === normB) return true;
  const setA = new Set(extractNewsTokens(normA));
  const setB = new Set(extractNewsTokens(normB));
  if (setA.size === 0 || setB.size === 0) return false;
  let shared = 0;
  for (const tok of setA) if (setB.has(tok)) shared++;
  const jaccard = shared / Math.max(1, setA.size + setB.size - shared);
  const minSize = Math.min(setA.size, setB.size);
  return jaccard >= 0.5 || shared >= 4 || (minSize <= 5 && shared >= 3);
}

export function mergeNewsDb(baseNews = {}, localNews = {}, remoteNews = {}, processedClips = []) {
  const historyMap = new Map();
  const archiveStatuses = new Set([
    "PUBLISHED",
    "RENDERED",
    "DISMISSED",
    "SKIPPED_NO_VIDEO",
    "SKIPPED_NO_MEDIA",
    "FAILED",
    "CLEARED",
  ]);
  const staleApprovedMs = 35 * 60 * 1000;
  const isStaleApproved = (s) => {
    if (String(s?.status || "").toUpperCase() !== "APPROVED") return false;
    const ts = Date.parse(s?.updatedAt || s?.createdAt || "");
    return !Number.isNaN(ts) && Date.now() - ts > staleApprovedMs;
  };

  for (const src of [localNews, remoteNews, baseNews]) {
    for (const h of Array.isArray(src?.history) ? src.history : []) {
      if (h?.id && !historyMap.has(h.id)) {
        historyMap.set(h.id, h);
      }
    }
    for (const s of Array.isArray(src?.stories) ? src.stories : []) {
      const stUpper = String(s?.status || "").toUpperCase();
      const stale = isStaleApproved(s);
      if (s?.id && (archiveStatuses.has(stUpper) || stale)) {
        if (!historyMap.has(s.id)) {
          historyMap.set(s.id, {
            id: s.id,
            headline: s.headline || "",
            category: s.category || "world",
            status: stale ? "CLEARED" : stUpper,
            youtubeUrl: s.youtubeUrl || "",
            finishedAt: s.updatedAt || new Date().toISOString(),
          });
        }
      }
    }
  }

  for (const pc of Array.isArray(processedClips) ? processedClips : []) {
    const cid = String(pc?.clipId || "");
    if (!cid.startsWith("worldnews:")) continue;
    const wnId = cid.slice("worldnews:".length);
    if (wnId && !historyMap.has(wnId)) {
      historyMap.set(wnId, {
        id: wnId,
        headline: pc.title || "",
        category: "world",
        status: "PUBLISHED",
        youtubeUrl: pc.youtubeUrl || "",
        finishedAt: pc.processedAt || new Date().toISOString(),
      });
    }
  }

  const baseStories = Array.isArray(baseNews?.stories) ? baseNews.stories : [];
  const localStories = Array.isArray(localNews?.stories) ? localNews.stories : [];
  const remoteStories = Array.isArray(remoteNews?.stories) ? remoteNews.stories : [];

  const baseMap = new Map(baseStories.filter((s) => s?.id).map((s) => [s.id, s]));
  const localMap = new Map(localStories.filter((s) => s?.id).map((s) => [s.id, s]));
  const remoteMap = new Map(remoteStories.filter((s) => s?.id).map((s) => [s.id, s]));

  // Detect stories intentionally removed locally during this run
  const removedLocallyIds = new Set();
  for (const [id, bItem] of baseMap.entries()) {
    if (!localMap.has(id) && String(bItem?.status || "PENDING").toUpperCase() === "PENDING") {
      removedLocallyIds.add(id);
    }
  }

  const historyHeadlines = Array.from(historyMap.values())
    .map((h) => h.headline)
    .filter(Boolean);

  const candidates = [];
  for (const s of localStories) {
    if (!s?.id || historyMap.has(s.id)) continue;
    const rem = remoteMap.get(s.id);
    if (rem && String(rem.status || "").toUpperCase() === "APPROVED" && String(s.status || "").toUpperCase() === "PENDING") {
      candidates.push(rem);
    } else {
      candidates.push(s);
    }
  }
  for (const r of remoteStories) {
    if (!r?.id || historyMap.has(r.id) || localMap.has(r.id)) continue;
    if (removedLocallyIds.has(r.id) && String(r.status || "PENDING").toUpperCase() === "PENDING") {
      continue;
    }
    candidates.push(r);
  }

  const stalePendingMs = 36 * 3600 * 1000;
  const now = Date.now();
  const isExpiredPending = (s) => {
    if (String(s?.status || "PENDING").toUpperCase() !== "PENDING") return false;
    const ts = Date.parse(s?.pubDate || s?.createdAt || "");
    return !Number.isNaN(ts) && now - ts > stalePendingMs;
  };
  const activeStories = [];
  const seenIds = new Set();
  for (const st of candidates) {
    if (!st?.id || seenIds.has(st.id) || historyMap.has(st.id)) continue;
    if (archiveStatuses.has(String(st.status || "").toUpperCase()) || isStaleApproved(st)) continue;
    if (isExpiredPending(st)) continue;
    if (historyHeadlines.some((hh) => isSimilarNewsHeadline(hh, st.headline))) continue;
    if (activeStories.some((kept) => isSimilarNewsHeadline(kept.headline, st.headline))) continue;
    seenIds.add(st.id);
    activeStories.push(st);
    if (activeStories.length >= 45) break;
  }

  return {
    updatedAt: new Date().toISOString(),
    stories: activeStories,
    history: Array.from(historyMap.values()).slice(0, 500),
  };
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

export function mergeDocumentaries(baseDb = {}, localDb = {}, remoteDb = {}) {
  const toList = (d) => (Array.isArray(d?.items) ? d.items : Array.isArray(d) ? d : []);
  const remoteMap = new Map(toList(remoteDb).filter((x) => x?.id).map((x) => [x.id, { ...x }]));
  const baseMap = new Map(toList(baseDb).filter((x) => x?.id).map((x) => [x.id, x]));
  const localList = toList(localDb);

  const outMap = new Map(remoteMap);
  for (const item of localList) {
    if (!item?.id) continue;
    const rem = remoteMap.get(item.id);
    const base = baseMap.get(item.id);
    if (!rem) {
      outMap.set(item.id, item);
      continue;
    }
    const localChanged = !base || JSON.stringify(base) !== JSON.stringify(item);
    const remPublished = String(rem.status || "").toUpperCase() === "PUBLISHED";
    const localPublished = String(item.status || "").toUpperCase() === "PUBLISHED";
    if (localPublished && !remPublished) {
      outMap.set(item.id, { ...rem, ...item });
    } else if (localChanged && !remPublished) {
      outMap.set(item.id, { ...rem, ...item });
    }
  }

  const items = Array.from(outMap.values())
    .sort((a, b) => Date.parse(b.updatedAt || b.renderedAt || b.createdAt || 0) - Date.parse(a.updatedAt || a.renderedAt || a.createdAt || 0))
    .slice(0, 40);

  return {
    updatedAt: new Date().toISOString(),
    items,
  };
}

export function mergeWisdomDb(baseObj = {}, localObj = {}, remoteObj = {}) {
  const merged = mergeDocumentaries(baseObj, localObj, remoteObj);
  const pubSet = new Set();
  for (const obj of [baseObj, localObj, remoteObj]) {
    for (const u of Array.isArray(obj?.publishedUrls) ? obj.publishedUrls : []) {
      const k = normalizeWisdomUrlKey(u);
      if (k) pubSet.add(k);
    }
    for (const item of Array.isArray(obj?.items) ? obj.items : []) {
      if (String(item?.status || "").toUpperCase() === "PUBLISHED" || Boolean(item?.youtubeUrl)) {
        const k = normalizeWisdomUrlKey(item?.sourceUrl || "");
        if (k) pubSet.add(k);
      }
    }
  }
  for (const item of merged.items || []) {
    const k = normalizeWisdomUrlKey(item?.sourceUrl || "");
    if (k && pubSet.has(k) && String(item?.status || "").toUpperCase() !== "PUBLISHED") {
      item.status = "PUBLISHED";
    }
  }
  return {
    ...merged,
    publishedUrls: Array.from(pubSet).slice(0, 500),
  };
}

export function mergeTrendingLongFormDb(baseObj = {}, localObj = {}, remoteObj = {}) {
  const merged = mergeDocumentaries(baseObj, localObj, remoteObj);
  const keySet = new Set();
  const logMap = new Map();

  for (const obj of [baseObj, remoteObj, localObj]) {
    for (const k of Array.isArray(obj?.publishedKeys) ? obj.publishedKeys : []) {
      const norm = normalizeTrendingTopicKey(k);
      if (norm) keySet.add(norm);
    }
    for (const item of Array.isArray(obj?.items) ? obj.items : []) {
      if (String(item?.status || "").toUpperCase() === "PUBLISHED" || Boolean(item?.youtubeUrl)) {
        const norm = normalizeTrendingTopicKey(item?.key || item?.topic || item?.title || "");
        if (norm) keySet.add(norm);
      }
    }
    for (const entry of Array.isArray(obj?.publishedLog) ? obj.publishedLog : []) {
      if (!entry || typeof entry !== "object") continue;
      const logKey = `${entry.id || entry.key || ""}|${entry.publishedAt || ""}`;
      if (logKey !== "|") logMap.set(logKey, entry);
    }
  }

  for (const item of merged.items || []) {
    const norm = normalizeTrendingTopicKey(item?.key || item?.topic || item?.title || "");
    if (norm && keySet.has(norm) && String(item?.status || "").toUpperCase() !== "PUBLISHED") {
      item.status = "PUBLISHED";
    }
  }

  const publishedLog = Array.from(logMap.values())
    .sort((a, b) => Date.parse(a?.publishedAt || 0) - Date.parse(b?.publishedAt || 0))
    .slice(-60);

  return {
    ...merged,
    lastStyle: localObj?.lastStyle || remoteObj?.lastStyle || baseObj?.lastStyle || "",
    lastCategory: localObj?.lastCategory || remoteObj?.lastCategory || baseObj?.lastCategory || "all",
    sourcesChecked:
      Array.isArray(localObj?.sourcesChecked) && localObj.sourcesChecked.length
        ? localObj.sourcesChecked
        : Array.isArray(remoteObj?.sourcesChecked)
          ? remoteObj.sourcesChecked
          : [],
    publishedKeys: Array.from(keySet).slice(-200),
    publishedLog,
  };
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
  cleanGitWorkspaceState();

  let lastErr = "";
  for (let attempt = 1; attempt <= 8; attempt++) {
    cleanGitWorkspaceState();
    const reset = resetBranchToOriginMain(runGit);
    if (!reset.ok) {
      lastErr = reset.stderr;
    } else {
        const remoteProposals = safeJsonParse(readWorkspaceFile("_queue/proposals.json"), []);
        const baseProposals = safeJsonParse(baseSnap["_queue/proposals.json"], []);
        const localProposals = safeJsonParse(localSnap["_queue/proposals.json"], []);
        writeWorkspaceFile(
          "_queue/proposals.json",
          `${JSON.stringify(mergeProposals(baseProposals, localProposals, remoteProposals), null, 2)}\n`
        );

        const remoteClips = safeJsonParse(readWorkspaceFile("_ops/processed-clips.json"), []);
        const localClips = safeJsonParse(localSnap["_ops/processed-clips.json"], []);
        const mergedProcessedClips = mergeProcessedClips(localClips, remoteClips);
        writeWorkspaceFile(
          "_ops/processed-clips.json",
          `${JSON.stringify(mergedProcessedClips, null, 2)}\n`
        );

        const remoteNews = safeJsonParse(readWorkspaceFile("_queue/news.json"), { stories: [], history: [] });
        const baseNews = safeJsonParse(baseSnap["_queue/news.json"], { stories: [], history: [] });
        const localNews = safeJsonParse(localSnap["_queue/news.json"], { stories: [], history: [] });
        const mergedNewsDb = mergeNewsDb(baseNews, localNews, remoteNews, mergedProcessedClips);
        writeWorkspaceFile(
          "_queue/news.json",
          `${JSON.stringify(mergedNewsDb, null, 2)}\n`
        );

        const remoteDocs = safeJsonParse(readWorkspaceFile("_queue/documentaries.json"), { items: [] });
        const baseDocs = safeJsonParse(baseSnap["_queue/documentaries.json"], { items: [] });
        const localDocs = safeJsonParse(localSnap["_queue/documentaries.json"], { items: [] });
        writeWorkspaceFile(
          "_queue/documentaries.json",
          `${JSON.stringify(mergeDocumentaries(baseDocs, localDocs, remoteDocs), null, 2)}\n`
        );

        const remoteWisdom = safeJsonParse(readWorkspaceFile("_queue/wisdom.json"), { items: [] });
        const baseWisdom = safeJsonParse(baseSnap["_queue/wisdom.json"], { items: [] });
        const localWisdom = safeJsonParse(localSnap["_queue/wisdom.json"], { items: [] });
        writeWorkspaceFile(
          "_queue/wisdom.json",
          `${JSON.stringify(mergeWisdomDb(baseWisdom, localWisdom, remoteWisdom), null, 2)}\n`
        );

        const remoteTrending = safeJsonParse(readWorkspaceFile("_queue/trending-longform.json"), { items: [] });
        const baseTrending = safeJsonParse(baseSnap["_queue/trending-longform.json"], { items: [] });
        const localTrending = safeJsonParse(localSnap["_queue/trending-longform.json"], { items: [] });
        writeWorkspaceFile(
          "_queue/trending-longform.json",
          `${JSON.stringify(mergeTrendingLongFormDb(baseTrending, localTrending, remoteTrending), null, 2)}\n`
        );

        const remoteCsv = readWorkspaceFile("_ops/content-calendar.csv");
        writeWorkspaceFile(
          "_ops/content-calendar.csv",
          mergeCalendarCsv(localSnap["_ops/content-calendar.csv"], remoteCsv)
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

        const remoteCkpts = safeJsonParse(readWorkspaceFile("_ops/checkpoints.json"), { jobs: {} });
        const baseCkpts = safeJsonParse(baseSnap["_ops/checkpoints.json"], { jobs: {} });
        const localCkpts = safeJsonParse(localSnap["_ops/checkpoints.json"], { jobs: {} });
        writeWorkspaceFile(
          "_ops/checkpoints.json",
          `${JSON.stringify(mergeCheckpointsDb(baseCkpts, localCkpts, remoteCkpts), null, 2)}\n`
        );

        const existingFiles = TRACKED_FILES.filter((relPath) =>
          fs.existsSync(path.join(WORKSPACE_ROOT, relPath))
        );
        const add = existingFiles.length > 0 ? runGit(["add", ...existingFiles]) : { ok: true };
        if (!add.ok) {
          lastErr = add.stderr || "git add failed";
        } else {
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

    if (attempt < 8) {
      const waitMs = Math.min(7000, 1200 * attempt + Math.floor(Math.random() * 1500));
      await new Promise((r) => setTimeout(r, waitMs));
    }
  }

  throw new Error(`Failed to sync state after 8 attempts: ${lastErr}`);
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  syncStateMain().catch((err) => {
    console.error("[SYNC] Fatal error:", err);
    process.exit(1);
  });
}
