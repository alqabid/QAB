import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { PATHS, ffmpegPath, runCommand } from "./env.mjs";

const RHUBARB_VERSION = "1.14.0";
const RHUBARB_DIR = path.join(PATHS.automation, ".rhubarb");
const VALID_MOUTHS = new Set(["A", "B", "C", "D", "E", "F", "G", "H", "X"]);

function getRhubarbExePath() {
  return path.join(RHUBARB_DIR, process.platform === "win32" ? "rhubarb.exe" : "rhubarb");
}

export async function ensureRhubarbBinary() {
  const exePath = getRhubarbExePath();
  if (fs.existsSync(exePath)) {
    return exePath;
  }

  const assetName =
    process.platform === "win32"
      ? `Rhubarb-Lip-Sync-${RHUBARB_VERSION}-Windows.zip`
      : `Rhubarb-Lip-Sync-${RHUBARB_VERSION}-Linux.zip`;
  const url = `https://github.com/DanielSWolf/rhubarb-lip-sync/releases/download/v${RHUBARB_VERSION}/${assetName}`;

  const tmpZip = path.join(PATHS.automation, `.rhubarb-${Date.now()}.zip`);
  const extractDir = path.join(PATHS.automation, `.rhubarb-extract-${Date.now()}`);

  try {
    console.log(`[LIPSYNC] Installing Rhubarb Lip Sync v${RHUBARB_VERSION}...`);
    const res = await fetch(url, { redirect: "follow" });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 1_000_000) {
      throw new Error("Downloaded Rhubarb archive too small");
    }
    fs.writeFileSync(tmpZip, buf);
    fs.mkdirSync(extractDir, { recursive: true });

    if (process.platform === "win32") {
      const ex = spawnSync(
        "powershell",
        [
          "-NoProfile",
          "-Command",
          `Expand-Archive -Force -Path '${tmpZip}' -DestinationPath '${extractDir}'`,
        ],
        { encoding: "utf8", windowsHide: true }
      );
      if (ex.status !== 0) throw new Error(ex.stderr || "Expand-Archive failed");
    } else {
      const ex = spawnSync("unzip", ["-q", "-o", tmpZip, "-d", extractDir], {
        encoding: "utf8",
      });
      if (ex.status !== 0) throw new Error(ex.stderr || "unzip failed");
    }

    const innerDirs = fs.readdirSync(extractDir, { withFileTypes: true }).filter((d) => d.isDirectory());
    const sourceRoot = innerDirs.length === 1 ? path.join(extractDir, innerDirs[0].name) : extractDir;
    fs.rmSync(RHUBARB_DIR, { recursive: true, force: true });
    fs.renameSync(sourceRoot, RHUBARB_DIR);

    if (process.platform !== "win32" && fs.existsSync(exePath)) {
      fs.chmodSync(exePath, 0o755);
    }
    return fs.existsSync(exePath) ? exePath : null;
  } catch (err) {
    console.warn(`[LIPSYNC] Rhubarb unavailable (${String(err?.message || err).slice(0, 100)}) — using envelope lip-sync.`);
    return null;
  } finally {
    fs.rmSync(tmpZip, { force: true });
    fs.rmSync(extractDir, { recursive: true, force: true });
  }
}

export function mapRhubarbCuesToFrames(rawCues = [], fps = 30) {
  if (!Array.isArray(rawCues)) return [];
  const out = [];
  for (const c of rawCues) {
    const startSec = Number(c?.start);
    const endSec = Number(c?.end);
    const mouth = String(c?.value || "X").toUpperCase();
    if (!Number.isFinite(startSec) || !Number.isFinite(endSec) || endSec <= startSec) continue;
    const startFrame = Math.max(0, Math.round(startSec * fps));
    const endFrame = Math.max(startFrame + 1, Math.round(endSec * fps));
    out.push({
      startFrame,
      endFrame,
      mouth: VALID_MOUTHS.has(mouth) ? mouth : "X",
    });
  }
  return out;
}

export async function generatePhonemeCues({
  videoPath,
  startSec = 0,
  durationSec = 25,
  transcriptText = "",
  workDir,
  fps = 30,
}) {
  if (!videoPath || !fs.existsSync(videoPath)) return [];
  const rhubarbBin = await ensureRhubarbBinary();
  if (!rhubarbBin) return [];

  fs.mkdirSync(workDir, { recursive: true });
  const wavPath = path.join(workDir, `rhubarb_${Date.now()}.wav`);
  const dialogPath = path.join(workDir, `rhubarb_${Date.now()}.txt`);
  const jsonPath = path.join(workDir, `rhubarb_${Date.now()}.json`);

  try {
    await runCommand(ffmpegPath, [
      "-y",
      "-ss",
      Math.max(0, Number(startSec) || 0).toFixed(2),
      "-t",
      Math.max(1, Number(durationSec) || 10).toFixed(2),
      "-i",
      videoPath,
      "-vn",
      "-ac",
      "1",
      "-ar",
      "16000",
      "-c:a",
      "pcm_s16le",
      wavPath,
    ]);

    const cleanDialog = String(transcriptText || "").trim();
    const args = ["-f", "json", "--machineReadable", "-q", "-o", jsonPath];
    if (cleanDialog.length >= 6) {
      fs.writeFileSync(dialogPath, cleanDialog, "utf8");
      args.push("-d", dialogPath);
    } else {
      args.push("-r", "phonetic");
    }
    args.push(wavPath);

    const res = spawnSync(rhubarbBin, args, {
      cwd: workDir,
      encoding: "utf8",
      timeout: 45_000,
      windowsHide: true,
    });
    if (res.status !== 0 || !fs.existsSync(jsonPath)) {
      console.warn("[LIPSYNC] Rhubarb run skipped:", String(res.stderr || "").slice(0, 120));
      return [];
    }

    const parsed = JSON.parse(fs.readFileSync(jsonPath, "utf8"));
    const mapped = mapRhubarbCuesToFrames(parsed?.mouthCues || [], fps);
    if (mapped.length > 0) {
      console.log(`[LIPSYNC] Generated ${mapped.length} frame-accurate Rhubarb phoneme mouth cues.`);
    }
    return mapped;
  } catch (err) {
    console.warn("[LIPSYNC] Phoneme generation skipped:", String(err?.message || err).slice(0, 120));
    return [];
  } finally {
    fs.rmSync(wavPath, { force: true });
    fs.rmSync(dialogPath, { force: true });
    fs.rmSync(jsonPath, { force: true });
  }
}
