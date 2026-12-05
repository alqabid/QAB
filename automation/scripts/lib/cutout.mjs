import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { removeBackground } from "@imgly/background-removal-node";
import { PATHS, ffmpegPath } from "./env.mjs";

function measureOpaqueFraction(pngPath) {
  try {
    const res = spawnSync(
      ffmpegPath,
      [
        "-v",
        "error",
        "-i",
        pngPath,
        "-vf",
        "format=rgba,alphaextract,scale=32:32",
        "-f",
        "rawvideo",
        "-pix_fmt",
        "gray",
        "pipe:1",
      ],
      { windowsHide: true }
    );
    const buf = res.stdout;
    if (!buf || buf.length < 256) return 0;
    let solid = 0;
    for (let i = 0; i < buf.length; i++) {
      if (buf[i] > 128) solid++;
    }
    return solid / buf.length;
  } catch {
    return 0;
  }
}

/**
 * Segments the foreground person out of an image file into a transparent RGBA PNG.
 * Sets publicPath via file:// URL so it works from any working directory on Windows and Linux.
 */
export async function removeBackgroundToPng(inputImagePath, outputPngPath) {
  if (!inputImagePath || !fs.existsSync(inputImagePath)) {
    return { ok: false, pngPath: null };
  }

  try {
    const ext = path.extname(inputImagePath).toLowerCase();
    const mime =
      ext === ".png" ? "image/png" : ext === ".webp" ? "image/webp" : "image/jpeg";
    const blob = new Blob([fs.readFileSync(inputImagePath)], { type: mime });
    const distDir = path.join(
      PATHS.automation,
      "node_modules",
      "@imgly",
      "background-removal-node",
      "dist"
    );
    const publicPath = pathToFileURL(distDir).href.replace(/\/?$/, "/");
    const outBlob = await removeBackground(blob, {
      publicPath,
      model: "medium",
      output: {
        format: "image/png",
      },
    });
    const outBuffer = Buffer.from(await outBlob.arrayBuffer());
    if (outBuffer.length < 1500) {
      return { ok: false, pngPath: null };
    }
    fs.mkdirSync(path.dirname(outputPngPath), { recursive: true });
    fs.writeFileSync(outputPngPath, outBuffer);

    const opaque = measureOpaqueFraction(outputPngPath);
    if (opaque < 0.08) {
      console.warn(
        `[CUTOUT] Segmentation coverage too low (${Math.round(opaque * 100)}%); skipping cutout.`
      );
      if (fs.existsSync(outputPngPath)) fs.unlinkSync(outputPngPath);
      return { ok: false, pngPath: null };
    }
    return { ok: true, pngPath: outputPngPath };
  } catch (err) {
    console.warn(
      "[CUTOUT] Background removal skipped:",
      String(err?.message || err).slice(0, 140)
    );
    return { ok: false, pngPath: null };
  }
}
