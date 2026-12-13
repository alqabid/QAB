import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { ytDlpCmd } from "./lib/env.mjs";
import { normalizeNetscapeCookies } from "./scout.mjs";

const args = process.argv.slice(2);
const browserFlag = args.find((a) => a.startsWith("--browser="));
const fileFlag = args.find((a) => a.startsWith("--file="));
const noClip = args.includes("--no-clip");

const browser = browserFlag ? browserFlag.slice("--browser=".length).trim() : "firefox";
const sourceFile = fileFlag ? fileFlag.slice("--file=".length).trim() : "";

function copyToClipboard(text) {
  if (process.platform === "win32") {
    return spawnSync("clip", [], { input: text, encoding: "utf8", windowsHide: true });
  }
  if (process.platform === "darwin") {
    return spawnSync("pbcopy", [], { input: text, encoding: "utf8" });
  }
  return spawnSync("xclip", ["-selection", "clipboard"], { input: text, encoding: "utf8" });
}

function main() {
  let rawCookies = "";
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "qab-export-ck-"));
  try {
    if (sourceFile) {
      if (!fs.existsSync(sourceFile)) {
        console.error(`[COOKIES] File not found: ${sourceFile}`);
        process.exit(1);
      }
      rawCookies = fs.readFileSync(sourceFile, "utf8");
    } else {
      const outPath = path.join(tmpDir, "cookies.txt");
      const res = spawnSync(
        ytDlpCmd,
        [
          "--cookies-from-browser",
          browser,
          "--cookies",
          outPath,
          "--skip-download",
          "--no-playlist",
          "--no-warnings",
          "--print",
          "%(id)s",
          "https://www.youtube.com/watch?v=-5VYaTepAQA",
        ],
        { encoding: "utf8", windowsHide: true, timeout: 25_000 }
      );
      if (!fs.existsSync(outPath)) {
        const errLine =
          (res.stderr || "")
            .split(/\r?\n/)
            .find((l) => /ERROR/i.test(l)) || `yt-dlp exited with code ${res.status}`;
        console.error(`[COOKIES] Failed exporting from browser "${browser}": ${errLine}`);
        process.exit(1);
      }
      rawCookies = fs.readFileSync(outPath, "utf8");
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  const norm = normalizeNetscapeCookies(rawCookies);
  if (norm.entryCount === 0) {
    console.error("[COOKIES] Exported cookie file was empty.");
    process.exit(1);
  }
  if (!norm.hasYouTubeAuth) {
    console.error(
      `[COOKIES] Exported ${norm.entryCount} cookie(s) from ${sourceFile ? "file" : browser}, but none are signed-in YouTube session cookies (missing SAPISID/__Secure-3PSID). Open ${browser} -> youtube.com -> Sign in, close ${browser}, and re-run.`
    );
    process.exit(1);
  }

  if (!noClip) {
    const clipRes = copyToClipboard(norm.text);
    if (clipRes.status !== 0) {
      console.error("[COOKIES] Could not write to system clipboard.");
      process.exit(1);
    }
  }

  console.log(
    `[COOKIES] Verified YouTube cookies (${norm.entryCount} entries, authenticated=yes)${noClip ? "" : " copied to clipboard! Paste into GitHub Secret YOUTUBE_COOKIES."}`
  );
}

main();
