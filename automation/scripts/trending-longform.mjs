import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { WORKSPACE_ROOT } from "./lib/env.mjs";
import {
  discoverTrendingLongFormTopics,
  normalizeTrendingTopicKey,
} from "./lib/trending-topics.mjs";
import { pickBestDirectorStyle } from "./lib/director-styles.mjs";
import { produceDocumentary } from "./documentary.mjs";
import { writeEngineStatus, summarizeError } from "./lib/engine-status.mjs";

const TRENDING_QUEUE_PATH = path.join(WORKSPACE_ROOT, "_queue", "trending-longform.json");
const DOCS_QUEUE_PATH = path.join(WORKSPACE_ROOT, "_queue", "documentaries.json");

function loadJson(filePath, fallback) {
  if (!fs.existsSync(filePath)) return fallback;
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch {
    return fallback;
  }
}

function saveJson(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(data, null, 2)}\n`, "utf8");
}

function getTodayUtcPrefix() {
  return new Date().toISOString().slice(0, 10);
}

/**
 * Counts how many full trending long-form videos were already published today (UTC).
 */
export function countTodayLongFormPublishes(db = {}) {
  const today = getTodayUtcPrefix();
  const items = Array.isArray(db?.items) ? db.items : [];
  const publishedDates = Array.isArray(db?.publishedLog) ? db.publishedLog : [];

  let count = 0;
  const seen = new Set();
  for (const entry of publishedDates) {
    if (String(entry?.publishedAt || "").startsWith(today)) {
      const k = entry?.key || entry?.id || "";
      if (k && !seen.has(k)) {
        seen.add(k);
        count++;
      }
    }
  }
  for (const item of items) {
    if (item?.status === "PUBLISHED" && String(item?.publishedAt || "").startsWith(today)) {
      const k = item?.key || item?.id || "";
      if (k && !seen.has(k)) {
        seen.add(k);
        count++;
      }
    }
  }
  return count;
}

function loadPublishedTopicKeys(trendingDb, docsDb) {
  const keys = new Set();
  for (const k of trendingDb?.publishedKeys || []) {
    const norm = normalizeTrendingTopicKey(k);
    if (norm) keys.add(norm);
  }
  for (const item of trendingDb?.items || []) {
    if (item?.status === "PUBLISHED" || item?.status === "DISMISSED") {
      const norm = normalizeTrendingTopicKey(item.key || item.topic || item.title);
      if (norm) keys.add(norm);
    }
  }
  for (const d of docsDb?.items || []) {
    if (d?.status === "PUBLISHED") {
      const norm = normalizeTrendingTopicKey(d.topic || d.canonicalTitle || d.youtubeTitle);
      if (norm) keys.add(norm);
    }
  }
  return Array.from(keys);
}

/**
 * Scouts trending 3-5 minute video topics and writes `_queue/trending-longform.json`
 * for user approval in the Studio UI (or selection by autopilot).
 */
export async function scoutTrendingLongFormQueue({
  category = "all",
  query = "",
  limit = 12,
} = {}) {
  const existingDb = loadJson(TRENDING_QUEUE_PATH, {
    updatedAt: "",
    lastStyle: "",
    publishedKeys: [],
    publishedLog: [],
    items: [],
  });
  const docsDb = loadJson(DOCS_QUEUE_PATH, { items: [] });
  const excludeKeys = loadPublishedTopicKeys(existingDb, docsDb);

  const discovery = await discoverTrendingLongFormTopics({
    category,
    query,
    limit,
    excludeKeys,
  });

  const existingByKey = new Map(
    (existingDb.items || []).map((it) => [it.key || normalizeTrendingTopicKey(it.title), it])
  );
  let lastStyle = existingDb.lastStyle || "";
  const merged = [];

  for (const fresh of discovery.items) {
    const prev = existingByKey.get(fresh.key);
    if (prev && (prev.status === "PUBLISHED" || prev.status === "DISMISSED")) {
      continue;
    }
    const visualStyle = prev?.visualStyle || pickBestDirectorStyle({
      topic: fresh.title,
      category: fresh.category,
      lastUsedStyle: lastStyle,
    });
    lastStyle = visualStyle;
    merged.push({
      ...fresh,
      ...(prev ? { status: prev.status || "READY", youtubeUrl: prev.youtubeUrl || "" } : { status: "READY", youtubeUrl: "" }),
      visualStyle,
      modeBadge:
        visualStyle === "cinematic-hybrid" || visualStyle === "noir-chronicle"
          ? "Cinema Hybrid"
          : "Animated + Clips",
    });
  }

  // Keep recently published items visible for history/deduplication
  const recentPublished = (existingDb.items || [])
    .filter((it) => it.status === "PUBLISHED")
    .slice(0, 12);

  const nextDb = {
    updatedAt: new Date().toISOString(),
    lastCategory: discovery.category,
    sourcesChecked: discovery.sourcesChecked,
    lastStyle,
    publishedKeys: Array.from(new Set([...(existingDb.publishedKeys || []), ...excludeKeys])).slice(-120),
    publishedLog: Array.isArray(existingDb.publishedLog) ? existingDb.publishedLog.slice(-60) : [],
    items: [...merged, ...recentPublished].slice(0, 36),
  };

  saveJson(TRENDING_QUEUE_PATH, nextDb);
  console.log(
    `[TREND] Scouted ${merged.length} trending 3-5 min topics (sources: ${discovery.sourcesChecked.join(", ") || "none"}).`
  );
  return nextDb;
}

/**
 * Picks the highest-scoring ready trending topic (scouting first if needed),
 * enforces MAX_DAILY_LONGFORM_POSTS, rotates visual/animation styles,
 * produces the 16:9 3-5 min video via produceDocumentary(), and records dedup state.
 */
export async function runTrendingLongFormAutopilot({
  category = "all",
  topicId = "",
  visualStyleOverride = "",
  durationOverride = 0,
  dryRun = false,
  skipUpload = false,
  maxDaily = Number(process.env.MAX_DAILY_LONGFORM_POSTS || 2) || 2,
} = {}) {
  let db = loadJson(TRENDING_QUEUE_PATH, {
    updatedAt: "",
    lastStyle: "",
    publishedKeys: [],
    publishedLog: [],
    items: [],
  });

  if (!topicId && !dryRun && !skipUpload) {
    const todayCount = countTodayLongFormPublishes(db);
    if (todayCount >= maxDaily) {
      console.log(`[TREND] Daily long-form cap reached (${todayCount}/${maxDaily}). Skipping auto-publish.`);
      return { skipped: true, reason: `Daily cap reached (${todayCount}/${maxDaily})` };
    }
  }

  let candidate = topicId
    ? (db.items || []).find((it) => it.id === topicId)
    : (db.items || []).find((it) => it.status === "READY" && (!category || category === "all" || it.category === category));

  if (!candidate) {
    db = await scoutTrendingLongFormQueue({ category, limit: 12 });
    candidate = topicId
      ? (db.items || []).find((it) => it.id === topicId)
      : (db.items || []).find((it) => it.status === "READY");
  }

  if (!candidate) {
    console.warn("[TREND] No eligible trending long-form topic found.");
    return { skipped: true, reason: "No eligible trending topic found" };
  }

  const chosenStyle =
    visualStyleOverride && visualStyleOverride !== "auto"
      ? visualStyleOverride
      : candidate.visualStyle ||
        pickBestDirectorStyle({
          topic: candidate.title,
          category: candidate.category,
          lastUsedStyle: db.lastStyle || "",
        });

  const rawDur = Number(durationOverride) || Number(candidate.durationMinutes) || 4;
  const durationMinutes = rawDur <= 3 ? 3 : rawDur === 4 ? 4 : rawDur >= 8 ? 8 : 5;

  console.log(
    `[TREND] Producing ${durationMinutes}m 16:9 video | style=${chosenStyle} | tone=${candidate.tone || "prestige"} | topic="${candidate.topic || candidate.title}"`
  );

  const res = await produceDocumentary({
    topic: candidate.topic || candidate.title,
    durationMinutes,
    tone: candidate.tone || "prestige",
    visualStyle: chosenStyle,
    thumbMood: chosenStyle === "noir-chronicle" ? "scandal-files" : chosenStyle === "tech-blueprint" ? "spotlight-stage" : "empire-noir",
    subjectType: "auto",
    dryRun,
    skipUpload,
  });

  if (!dryRun) {
    const key = candidate.key || normalizeTrendingTopicKey(candidate.title);
    const nowIso = new Date().toISOString();
    const updatedItems = (db.items || []).map((it) =>
      it.id === candidate.id
        ? {
            ...it,
            status: res.status || "RENDERED",
            visualStyle: chosenStyle,
            durationMinutes,
            youtubeUrl: res.youtubeUrl || "",
            publishedAt: nowIso,
            docId: res.projectId,
          }
        : it
    );
    const nextDb = {
      ...db,
      updatedAt: nowIso,
      lastStyle: chosenStyle,
      publishedKeys: Array.from(new Set([...(db.publishedKeys || []), key])).slice(-120),
      publishedLog: [
        ...(Array.isArray(db.publishedLog) ? db.publishedLog : []),
        { id: candidate.id, key, publishedAt: nowIso, youtubeUrl: res.youtubeUrl || "", visualStyle: chosenStyle },
      ].slice(-60),
      items: updatedItems,
    };
    saveJson(TRENDING_QUEUE_PATH, nextDb);
  }

  writeEngineStatus({
    state: "healthy",
    action: "autopilot-trending-video",
    proposalId: res.projectId,
    category: res.status === "PUBLISHED" ? "published" : "rendered",
    errorSummary: "",
    diagnosis: "",
    fixSummary: "",
    userActionRequired: "",
  });

  return {
    ok: true,
    topic: candidate.topic || candidate.title,
    visualStyle: chosenStyle,
    durationMinutes,
    ...res,
  };
}

function parseTrendArgs(argv = process.argv.slice(2), env = process.env) {
  let cfg = {};
  const rawCfg = String(env.DOC_CONFIG || "").trim();
  if (rawCfg && rawCfg.startsWith("{")) {
    try {
      const p = JSON.parse(rawCfg);
      if (p && typeof p === "object") cfg = p;
    } catch {}
  }

  const out = {
    scout: argv.includes("--scout"),
    autopilot: argv.includes("--autopilot"),
    dryRun: argv.includes("--dry-run"),
    skipUpload: argv.includes("--skip-upload"),
    category: String(cfg.category || env.NEWS_CATEGORY || "all").trim().toLowerCase(),
    query: String(cfg.query || "").trim(),
    topicId: String(cfg.topic_id || cfg.topicId || "").trim(),
    visualStyle: String(cfg.visual_style || cfg.visualStyle || "auto").trim(),
    durationMinutes: Number(cfg.duration || cfg.durationMinutes || 0) || 0,
  };

  for (const arg of argv) {
    if (arg.startsWith("--category=")) out.category = arg.slice("--category=".length).trim().toLowerCase();
    else if (arg.startsWith("--query=")) out.query = arg.slice("--query=".length).trim();
    else if (arg.startsWith("--topic-id=")) out.topicId = arg.slice("--topic-id=".length).trim();
    else if (arg.startsWith("--style=")) out.visualStyle = arg.slice("--style=".length).trim();
    else if (arg.startsWith("--duration=")) out.durationMinutes = Number(arg.slice("--duration=".length)) || 0;
  }
  return out;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const args = parseTrendArgs();
  const task = args.scout
    ? scoutTrendingLongFormQueue({ category: args.category, query: args.query, limit: 12 })
    : runTrendingLongFormAutopilot({
        category: args.category,
        topicId: args.topicId,
        visualStyleOverride: args.visualStyle,
        durationOverride: args.durationMinutes,
        dryRun: args.dryRun,
        skipUpload: args.skipUpload,
      });

  task
    .then((res) => {
      console.log("[TREND] Done:", JSON.stringify({ ok: true, skipped: Boolean(res?.skipped), count: res?.items?.length, url: res?.youtubeUrl || "" }));
    })
    .catch((err) => {
      const msg = summarizeError(err);
      console.error("[TREND] Failed:", msg);
      try {
        writeEngineStatus({
          state: "paused",
          action: args.scout ? "scout-trending-video" : "autopilot-trending-video",
          category: "trending",
          errorSummary: msg,
        });
      } catch {}
      process.exit(1);
    });
}
