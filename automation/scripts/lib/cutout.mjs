import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { removeBackground } from "@imgly/background-removal-node";
import { PATHS, commandExists, ffmpegPath } from "./env.mjs";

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

export const DEFAULT_REMBG_MODELS = ["birefnet-general-lite", "u2net_human_seg"];

/**
 * Segments the foreground person out of an image file into a transparent RGBA PNG.
 * Tries BiRefNet (sharp hair/clothing matting) -> U2Net Human -> @imgly/background-removal-node.
 */
export async function removeBackgroundToPng(inputImagePath, outputPngPath, opts = {}) {
  if (!inputImagePath || !fs.existsSync(inputImagePath)) {
    return { ok: false, pngPath: null };
  }

  const preferred = String(opts?.model || process.env.CUTOUT_MODEL || "").trim();
  const modelChain = [preferred, ...DEFAULT_REMBG_MODELS].filter(
    (m, i, arr) => Boolean(m) && arr.indexOf(m) === i
  );

  // 1. Try rembg (BiRefNet-general-lite -> u2net_human_seg ONNX) when available in Python venv
  if (commandExists(PATHS.venvPython)) {
    const pyScript = path.join(PATHS.automation, "scripts", "py", "rembg_cutout.py");
    if (fs.existsSync(pyScript)) {
      fs.mkdirSync(path.dirname(outputPngPath), { recursive: true });
      for (const modelName of modelChain) {
        try {
          const pyRes = spawnSync(
            PATHS.venvPython,
            [pyScript, inputImagePath, outputPngPath, modelName],
            { cwd: PATHS.automation, encoding: "utf8", timeout: 40_000, windowsHide: true }
          );
          if (pyRes.status === 0 && fs.existsSync(outputPngPath) && fs.statSync(outputPngPath).size > 1500) {
            const opaque = measureOpaqueFraction(outputPngPath);
            if (opaque >= 0.08) {
              return { ok: true, pngPath: outputPngPath, engine: `rembg:${modelName}` };
            }
            fs.unlinkSync(outputPngPath);
          }
        } catch {
          // Try next rembg model or @imgly fallback
        }
      }
    }
  }

  // 2. Reliable @imgly/background-removal-node ONNX fallback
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
