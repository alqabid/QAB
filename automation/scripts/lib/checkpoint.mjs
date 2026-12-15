import fs from "node:fs";
import path from "node:path";
import { PATHS } from "./env.mjs";
import { redactSecrets, stripGitConflictMarkers } from "./engine-status.mjs";

export const PIPELINE_STAGES = [
  "research",
  "thumbnail",
  "media",
  "voiceover",
  "render",
  "upload",
];

function sanitizeJobId(jobId = "") {
  return String(jobId || "job")
    .trim()
    .replace(/[^A-Za-z0-9_.-]/g, "_")
    .slice(0, 80);
}

function emptyDb() {
  return {
    updatedAt: "",
    jobs: {},
  };
}

export function readCheckpointsDb(filePath = PATHS.checkpointsJson) {
  try {
    if (!fs.existsSync(filePath)) return emptyDb();
    const raw = fs.readFileSync(filePath, "utf8");
    if (!raw.trim()) return emptyDb();
    let parsed = null;
    if (raw.includes("<<<<<<<")) {
      for (const side of ["theirs", "ours"]) {
        try {
          parsed = JSON.parse(stripGitConflictMarkers(raw, side));
          if (parsed) break;
        } catch {}
      }
    } else {
      parsed = JSON.parse(raw);
    }
    return {
      updatedAt: String(parsed?.updatedAt || ""),
      jobs: parsed?.jobs && typeof parsed.jobs === "object" && !Array.isArray(parsed.jobs) ? parsed.jobs : {},
    };
  } catch {
    return emptyDb();
  }
}

export function writeCheckpointsDb(db = emptyDb(), filePath = PATHS.checkpointsJson) {
  const next = {
    updatedAt: new Date().toISOString(),
    jobs: db?.jobs && typeof db.jobs === "object" && !Array.isArray(db.jobs) ? db.jobs : {},
  };
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(next, null, 2)}\n`, "utf8");
  return next;
}

export function getJobCheckpoint(jobId, filePath = PATHS.checkpointsJson) {
  const id = String(jobId || "").trim();
  if (!id) return null;
  const db = readCheckpointsDb(filePath);
  return db.jobs[id] || null;
}

export function upsertJobCheckpoint(jobId, patch = {}, filePath = PATHS.checkpointsJson) {
  const id = String(jobId || "").trim();
  if (!id) return null;
  const db = readCheckpointsDb(filePath);
  const prev = db.jobs[id] || {
    jobId: id,
    action: patch.action || "render-documentary",
    title: patch.title || "",
    status: "IN_PROGRESS",
    completedStages: [],
    pausedStage: "",
    pauseReason: "",
    data: {},
    createdAt: new Date().toISOString(),
  };

  const completedSet = new Set([
    ...(Array.isArray(prev.completedStages) ? prev.completedStages : []),
    ...(Array.isArray(patch.completedStages) ? patch.completedStages : []),
  ]);

  const nextJob = {
    ...prev,
    ...patch,
    jobId: id,
    completedStages: PIPELINE_STAGES.filter((s) => completedSet.has(s)),
    data: {
      ...(prev.data || {}),
      ...(patch.data || {}),
    },
    pauseReason:
      patch.pauseReason !== undefined ? redactSecrets(String(patch.pauseReason)).slice(0, 320) : prev.pauseReason || "",
    updatedAt: new Date().toISOString(),
  };

  db.jobs[id] = nextJob;

  // Keep only the 30 most recent job entries so _ops/checkpoints.json stays lightweight
  const entries = Object.entries(db.jobs).sort(
    (a, b) => Date.parse(b[1]?.updatedAt || 0) - Date.parse(a[1]?.updatedAt || 0)
  );
  if (entries.length > 30) {
    db.jobs = Object.fromEntries(entries.slice(0, 30));
  }

  writeCheckpointsDb(db, filePath);
  return nextJob;
}

export function markStageCompleted(jobId, stage, stageData = {}, filePath = PATHS.checkpointsJson) {
  if (!PIPELINE_STAGES.includes(stage)) return null;
  const prev = getJobCheckpoint(jobId, filePath);
  const nextStages = [...new Set([...(prev?.completedStages || []), stage])];
  return upsertJobCheckpoint(
    jobId,
    {
      status: "IN_PROGRESS",
      completedStages: nextStages,
      pausedStage: "",
      pauseReason: "",
      data: stageData,
    },
    filePath
  );
}

export function pauseJobAtStage(jobId, stage, reason, meta = {}, filePath = PATHS.checkpointsJson) {
  const safeStage = PIPELINE_STAGES.includes(stage) ? stage : getNextResumeStage(getJobCheckpoint(jobId, filePath));
  return upsertJobCheckpoint(
    jobId,
    {
      ...meta,
      status: "PAUSED",
      pausedStage: safeStage,
      pauseReason: String(reason || "Paused after step failure"),
      pausedAt: new Date().toISOString(),
    },
    filePath
  );
}

export function completeJobCheckpoint(jobId, meta = {}, filePath = PATHS.checkpointsJson) {
  return upsertJobCheckpoint(
    jobId,
    {
      ...meta,
      status: "COMPLETED",
      completedStages: [...PIPELINE_STAGES],
      pausedStage: "",
      pauseReason: "",
      completedAt: new Date().toISOString(),
    },
    filePath
  );
}

export function getNextResumeStage(checkpoint) {
  const completed = new Set(Array.isArray(checkpoint?.completedStages) ? checkpoint.completedStages : []);
  for (const stage of PIPELINE_STAGES) {
    if (!completed.has(stage)) return stage;
  }
  return "done";
}

export function getCheckpointAssetDir(jobId, baseDir = PATHS.checkpointsDir) {
  return path.join(baseDir, sanitizeJobId(jobId));
}

export function saveCheckpointArtifact(jobId, stageKey, srcPath, filename, baseDir = PATHS.checkpointsDir) {
  if (!srcPath || !fs.existsSync(srcPath)) return "";
  const dir = path.join(getCheckpointAssetDir(jobId, baseDir), String(stageKey || "misc"));
  fs.mkdirSync(dir, { recursive: true });
  const dst = path.join(dir, path.basename(String(filename || path.basename(srcPath))));
  fs.copyFileSync(srcPath, dst);
  return dst;
}

export function restoreCheckpointArtifact(jobId, stageKey, filename, destPath, baseDir = PATHS.checkpointsDir) {
  const dir = path.join(getCheckpointAssetDir(jobId, baseDir), String(stageKey || "misc"));
  const src = path.join(dir, path.basename(String(filename || "")));
  if (!fs.existsSync(src)) return false;
  try {
    if (fs.statSync(src).size < 100) return false;
  } catch {
    return false;
  }
  fs.mkdirSync(path.dirname(destPath), { recursive: true });
  fs.copyFileSync(src, destPath);
  return true;
}

export function mergeCheckpointsDb(baseDb = {}, localDb = {}, remoteDb = {}) {
  const out = {};
  const remJobs = remoteDb?.jobs && typeof remoteDb.jobs === "object" ? remoteDb.jobs : {};
  const locJobs = localDb?.jobs && typeof localDb.jobs === "object" ? localDb.jobs : {};
  const allIds = new Set([...Object.keys(remJobs), ...Object.keys(locJobs)]);

  for (const id of allIds) {
    const r = remJobs[id];
    const l = locJobs[id];
    if (!r) {
      out[id] = l;
      continue;
    }
    if (!l) {
      out[id] = r;
      continue;
    }
    if (r.status === "COMPLETED" && l.status !== "COMPLETED") {
      out[id] = r;
      continue;
    }
    if (l.status === "COMPLETED" && r.status !== "COMPLETED") {
      out[id] = l;
      continue;
    }
    const rCount = Array.isArray(r.completedStages) ? r.completedStages.length : 0;
    const lCount = Array.isArray(l.completedStages) ? l.completedStages.length : 0;
    const rTs = Date.parse(r.updatedAt || 0);
    const lTs = Date.parse(l.updatedAt || 0);
    if (lTs >= rTs || lCount > rCount) {
      out[id] = {
        ...r,
        ...l,
        completedStages: PIPELINE_STAGES.filter((s) =>
          new Set([...(r.completedStages || []), ...(l.completedStages || [])]).has(s)
        ),
      };
    } else {
      out[id] = r;
    }
  }

  const trimmed = Object.fromEntries(
    Object.entries(out)
      .sort((a, b) => Date.parse(b[1]?.updatedAt || 0) - Date.parse(a[1]?.updatedAt || 0))
      .slice(0, 30)
  );

  return {
    updatedAt: new Date().toISOString(),
    jobs: trimmed,
  };
}
