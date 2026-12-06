import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { PATHS, commandExists } from "./env.mjs";

export async function generateFreeAiImage({
  prompt,
  outPath,
  width = 768,
  height = 1344,
  seed = 42,
}) {
  const cleanPrompt = String(prompt || "").trim();
  if (!cleanPrompt || !outPath) return null;

  fs.mkdirSync(path.dirname(outPath), { recursive: true });

  // 1. Cloudflare Workers AI Free Tier (@cf/black-forest-labs/flux-1-schnell — 10k Neurons/day)
  const cfAccountId = process.env.CF_ACCOUNT_ID?.trim();
  const cfToken = process.env.CF_API_TOKEN?.trim();
  if (cfAccountId && cfToken) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 22_000);
      const res = await fetch(
        `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(cfAccountId)}/ai/run/@cf/black-forest-labs/flux-1-schnell`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${cfToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            prompt: cleanPrompt.slice(0, 1200),
            steps: 4,
          }),
          signal: controller.signal,
        }
      );
      clearTimeout(timer);
      if (res.ok) {
        const data = await res.json();
        const b64 = data?.result?.image;
        if (b64) {
          const buf = Buffer.from(b64, "base64");
          if (buf.length >= 8000) {
            fs.writeFileSync(outPath, buf);
            return { path: outPath, provider: "cloudflare:flux-1-schnell" };
          }
        }
      } else {
        console.warn(`[FREE-IMG] Cloudflare FLUX skipped (HTTP ${res.status}).`);
      }
    } catch (err) {
      console.warn("[FREE-IMG] Cloudflare FLUX skipped:", String(err?.message || err).slice(0, 100));
    }
  }

  // 2. Pollinations.ai keyless fallback (optional, enabled unless disabled)
  if (process.env.ENABLE_POLLINATIONS !== "false") {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 18_000);
      const encoded = encodeURIComponent(cleanPrompt.slice(0, 800));
      const url = `https://image.pollinations.ai/prompt/${encoded}?width=${width}&height=${height}&nologo=true&seed=${seed}`;
      const res = await fetch(url, { signal: controller.signal });
      clearTimeout(timer);
      const ctype = (res.headers.get("content-type") || "").toLowerCase();
      if (res.ok && ctype.includes("image")) {
        const buf = Buffer.from(await res.arrayBuffer());
        if (buf.length >= 8000) {
          fs.writeFileSync(outPath, buf);
          return { path: outPath, provider: "pollinations:flux" };
        }
      }
    } catch {
      // Non-fatal fallback
    }
  }

  return null;
}

export function stylizeImageWithAnimeGan({
  inputPath,
  outputPath,
  style = "hayao",
}) {
  if (!inputPath || !fs.existsSync(inputPath) || !commandExists(PATHS.venvPython)) {
    return null;
  }
  const pyScript = path.join(PATHS.automation, "scripts", "py", "animegan_stylize.py");
  if (!fs.existsSync(pyScript)) return null;

  try {
    const res = spawnSync(
      PATHS.venvPython,
      [pyScript, inputPath, outputPath, style],
      { cwd: PATHS.automation, encoding: "utf8", timeout: 40_000, windowsHide: true }
    );
    if (res.status === 0 && fs.existsSync(outputPath) && fs.statSync(outputPath).size > 2000) {
      return { path: outputPath, provider: `animeganv3:${style}` };
    }
  } catch {
    // Non-fatal fallback
  }
  return null;
}
