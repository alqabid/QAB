import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawn, spawnSync } from "node:child_process";
import dotenv from "dotenv";
import { parse } from "csv-parse/sync";
import ffmpegStatic from "ffmpeg-static";
import ffprobeStatic from "ffprobe-static";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const AUTOMATION_ROOT = path.resolve(__dirname, "..", "..");
export const WORKSPACE_ROOT = path.resolve(AUTOMATION_ROOT, "..");

dotenv.config({ path: path.join(AUTOMATION_ROOT, ".env") });

function resolveBinary(name) {
  const isWin = process.platform === "win32";
  const venvCandidate = isWin
    ? path.join(AUTOMATION_ROOT, ".venv", "Scripts", `${name}.exe`)
    : path.join(AUTOMATION_ROOT, ".venv", "bin", name);
  if (fs.existsSync(venvCandidate)) {
    return venvCandidate;
  }
  return name;
}

export function commandExists(cmd) {
  if (!cmd) return false;
  if (path.isAbsolute(cmd) || cmd.includes(path.sep) || cmd.includes("/")) {
    return fs.existsSync(cmd);
  }
  const probe = process.platform === "win32" ? "where" : "which";
  const res = spawnSync(probe, [cmd], { stdio: "ignore", windowsHide: true });
  return res.status === 0;
}

export const PATHS = {
  workspace: WORKSPACE_ROOT,
  automation: AUTOMATION_ROOT,
  tokensJson: path.join(WORKSPACE_ROOT, "_brand", "tokens.json"),
  permissionsCsv: path.join(WORKSPACE_ROOT, "_ops", "streamer-permissions.csv"),
  calendarCsv: path.join(WORKSPACE_ROOT, "_ops", "content-calendar.csv"),
  processedClipsJson: path.join(WORKSPACE_ROOT, "_ops", "processed-clips.json"),
  engineStatusJson: path.join(WORKSPACE_ROOT, "_ops", "engine-status.json"),
  performanceInsightsJson: path.join(WORKSPACE_ROOT, "_ops", "performance-insights.json"),
  checkpointsJson: path.join(WORKSPACE_ROOT, "_ops", "checkpoints.json"),
  checkpointsDir: path.join(AUTOMATION_ROOT, ".checkpoints"),
  queueJobsJson: path.join(WORKSPACE_ROOT, "_queue", "jobs.json"),
  proposalsJson: path.join(WORKSPACE_ROOT, "_queue", "proposals.json"),
  wisdomJson: path.join(WORKSPACE_ROOT, "_queue", "wisdom.json"),
  queueInboxDir: path.join(WORKSPACE_ROOT, "_queue", "inbox"),
  shortsDir: path.join(WORKSPACE_ROOT, "shorts"),
  whisperDir: path.join(AUTOMATION_ROOT, ".whisper-cpp"),
  publicWorkDir: path.join(AUTOMATION_ROOT, "public", "work"),
  secretsDir: path.join(AUTOMATION_ROOT, "secrets"),
  clientSecretJson: path.join(AUTOMATION_ROOT, "secrets", "client_secret.json"),
  youtubeTokenJson: path.join(AUTOMATION_ROOT, "secrets", "youtube-token.json"),
  youtubeTokenHealedJson: path.join(AUTOMATION_ROOT, "secrets", "youtube-token.healed.json"),
  venvPython: resolveBinary("python"),
  ytDlpExe: resolveBinary("yt-dlp"),
  edgeTtsExe: resolveBinary("edge-tts"),
};

export const ytDlpCmd = PATHS.ytDlpExe;
export const edgeTtsCmd = PATHS.edgeTtsExe;
export const venvPython = PATHS.venvPython;
export const ffmpegPath = ffmpegStatic;
export const ffprobePath = ffprobeStatic.path;

export const tokens = JSON.parse(fs.readFileSync(PATHS.tokensJson, "utf8"));

function unwrapJsonString(raw) {
  let cleaned = String(raw || "").replace(/^\uFEFF/, "").trim();
  if (
    (cleaned.startsWith("'") && cleaned.endsWith("'")) ||
    (cleaned.startsWith('"') && cleaned.endsWith('"'))
  ) {
    const inner = cleaned.slice(1, -1).trim();
    if (inner.startsWith("{") || inner.startsWith("[")) {
      cleaned = inner;
    }
  }
  return cleaned;
}

export function parseJsonSecret(envVarName, fallbackFilePath) {
  if (envVarName === "YOUTUBE_TOKEN_JSON" && fs.existsSync(PATHS.youtubeTokenHealedJson)) {
    const healedRaw = unwrapJsonString(fs.readFileSync(PATHS.youtubeTokenHealedJson, "utf8"));
    return { data: JSON.parse(healedRaw), source: "FILE:healed-token" };
  }
  const envVal = process.env[envVarName]?.trim();
  if (envVal) {
    const cleaned = unwrapJsonString(envVal);
    if (cleaned.startsWith("{") || cleaned.startsWith("[")) {
      return { data: JSON.parse(cleaned), source: `ENV:${envVarName}` };
    }
    const decoded = unwrapJsonString(Buffer.from(cleaned, "base64").toString("utf8"));
    return { data: JSON.parse(decoded), source: `ENV:${envVarName}(b64)` };
  }
  if (fallbackFilePath && fs.existsSync(fallbackFilePath)) {
    const raw = unwrapJsonString(fs.readFileSync(fallbackFilePath, "utf8"));
    return { data: JSON.parse(raw), source: `FILE:${fallbackFilePath}` };
  }
  return null;
}

const CLEARED_STATUSES = new Set([
  "OPEN_WITH_CREDIT",
  "WRITTEN_PERMISSION",
  "LICENSED_PROGRAM",
]);

export function isPermissionCleared(status) {
  return CLEARED_STATUSES.has(String(status || "").trim().toUpperCase());
}

export function toKebab(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function loadPermissions() {
  if (!fs.existsSync(PATHS.permissionsCsv)) {
    return [];
  }
  const raw = fs.readFileSync(PATHS.permissionsCsv, "utf8");
  return parse(raw, {
    columns: true,
    skip_empty_lines: true,
    trim: true,
  });
}

export function loadCalendarRows() {
  if (!fs.existsSync(PATHS.calendarCsv)) {
    return [];
  }
  try {
    const raw = fs.readFileSync(PATHS.calendarCsv, "utf8");
    return parse(raw, {
      columns: true,
      skip_empty_lines: true,
      trim: true,
      relax_column_count: true,
    });
  } catch (err) {
    console.warn("[ENV] Could not parse content-calendar.csv:", err.message);
    return [];
  }
}

export function loadProcessedClips() {
  if (!fs.existsSync(PATHS.processedClipsJson)) {
    return [];
  }
  try {
    return JSON.parse(fs.readFileSync(PATHS.processedClipsJson, "utf8"));
  } catch {
    return [];
  }
}

function normalizeRecordedUrl(url) {
  const raw = String(url || "").trim();
  if (!raw) return "";
  const ytMatch =
    raw.match(/youtube\.com\/shorts\/([A-Za-z0-9_-]{11})/i) ||
    raw.match(/youtu\.be\/([A-Za-z0-9_-]{11})/i) ||
    raw.match(/[?&]v=([A-Za-z0-9_-]{11})/i);
  if (ytMatch) {
    return `youtube:${ytMatch[1]}`;
  }
  return raw
    .split("?")[0]
    .replace(/\/+$/, "")
    .toLowerCase();
}

export function recordProcessedClip(entry) {
  const list = loadProcessedClips();
  const normUrl = normalizeRecordedUrl(entry?.sourceUrl);
  const exists = list.some(
    (x) =>
      (entry?.clipId && x.clipId === entry.clipId) ||
      (normUrl && normalizeRecordedUrl(x.sourceUrl) === normUrl)
  );
  if (!exists) {
    list.push({
      clipId: entry.clipId,
      projectId: entry.projectId || "",
      status: entry.status || "RECORDED",
      streamerName: entry.streamerName || "",
      sourceUrl: entry.sourceUrl || "",
      videoId: entry.videoId || "",
      vodOffset: typeof entry.vodOffset === "number" ? entry.vodOffset : null,
      titleKey: entry.titleKey || "",
      title: entry.title || "",
      youtubeUrl: entry.youtubeUrl || "",
      processedAt: new Date().toISOString(),
    });
    fs.writeFileSync(PATHS.processedClipsJson, JSON.stringify(list, null, 2), "utf8");
  }
}

export function loadProposals() {
  if (!fs.existsSync(PATHS.proposalsJson)) {
    return [];
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(PATHS.proposalsJson, "utf8"));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveProposals(list) {
  fs.mkdirSync(path.dirname(PATHS.proposalsJson), { recursive: true });
  fs.writeFileSync(PATHS.proposalsJson, JSON.stringify(list, null, 2), "utf8");
}

function csvCell(value) {
  const str = String(value ?? "");
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function appendCalendarRow(row) {
  const columns = [
    "Project_ID",
    "Format",
    "Streamer",
    "Title_Hook",
    "Status",
    "Permission_Cleared",
    "Transformative_Check",
    "Publish_Date",
    "YouTube_URL",
    "Viewed_Pct",
    "Avg_View_Duration",
    "Notes",
  ];
  const line = columns.map((col) => csvCell(row[col])).join(",") + "\n";
  fs.appendFileSync(PATHS.calendarCsv, line, "utf8");
}

export function runCommand(cmd, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, {
      stdio: ["ignore", "pipe", "pipe"],
      cwd: options.cwd || AUTOMATION_ROOT,
      windowsHide: true,
    });

    let stdout = "";
    let stderr = "";
    let stdoutTail = "";
    let stderrTail = "";
    let timedOut = false;
    const timeoutMs = Number(options.timeoutMs) > 0 ? Number(options.timeoutMs) : 0;
    const cmdLabel = path.basename(String(cmd || "cmd")).replace(/\.exe$/i, "");

    const timer = timeoutMs
      ? setTimeout(() => {
          timedOut = true;
          try {
            child.kill("SIGKILL");
          } catch {
            try {
              child.kill();
            } catch {}
          }
          reject(new Error(`${cmdLabel} timed out after ${Math.round(timeoutMs / 1000)}s`));
        }, timeoutMs)
      : null;

    child.stdout.on("data", (d) => {
      const str = d.toString();
      if (options.capture) {
        stdout += str;
      } else {
        process.stdout.write(str);
      }
      stdoutTail = (stdoutTail + str).slice(-4000);
    });

    child.stderr.on("data", (d) => {
      const str = d.toString();
      if (options.capture) {
        stderr += str;
      } else {
        process.stderr.write(str);
      }
      stderrTail = (stderrTail + str).slice(-4000);
    });

    child.on("error", (err) => {
      if (timer) clearTimeout(timer);
      if (!timedOut) reject(err);
    });
    child.on("close", (code) => {
      if (timer) clearTimeout(timer);
      if (timedOut) return;
      if (code !== 0) {
        const rawErrText = (stderr || stderrTail || stdout || stdoutTail).trim();
        const errLines = rawErrText
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean);
        const errorOnlyLines = errLines.filter((l) => /\bERROR:/i.test(l));
        const detail = (
          errorOnlyLines.length > 0
            ? errorOnlyLines.slice(-2).join(" | ")
            : errLines.slice(-4).join(" | ")
        ).slice(-600);
        reject(new Error(`${cmdLabel} exited with code ${code}${detail ? `: ${detail}` : ""}`));
      } else {
        resolve({ stdout, stderr, code });
      }
    });
  });
}

export async function probeMedia(filePath) {
  const { stdout } = await runCommand(
    ffprobePath,
    [
      "-v",
      "error",
      "-show_entries",
      "format=duration:stream=codec_type,codec_name,width,height,r_frame_rate",
      "-of",
      "json",
      filePath,
    ],
    { capture: true, timeoutMs: 15_000 }
  );
  const info = JSON.parse(stdout);
  const videoStream = (info.streams || []).find((s) => s.codec_type === "video");
  const audioStream = (info.streams || []).find((s) => s.codec_type === "audio");
  const durationSec = Number(info.format?.duration || 0);
  return {
    durationSec,
    width: videoStream?.width || 1920,
    height: videoStream?.height || 1080,
    hasAudio: Boolean(audioStream),
    videoCodec: videoStream?.codec_name || null,
  };
}

/**
 * Returns WebGL-safe Chromium options for Remotion renders:
 * - 'swangle' on Linux/CI (GitHub Actions lacks a physical GPU; SwiftShader via ANGLE renders Three.js cleanly)
 * - 'angle' locally on Windows/macOS
 */
export function getRemotionChromiumOptions() {
  return {
    gl: process.env.CI || process.platform === "linux" ? "swangle" : "angle",
  };
}
