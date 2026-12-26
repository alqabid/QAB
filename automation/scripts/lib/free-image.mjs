import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { PATHS, commandExists } from "./env.mjs";
import { removeBackgroundToPng } from "./cutout.mjs";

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

  // 1. Hugging Face Inference Router (@hf/black-forest-labs/FLUX.1-schnell via HF_TOKEN)
  const hfToken = process.env.HF_TOKEN?.trim();
  if (hfToken) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 28_000);
      const res = await fetch(
        "https://router.huggingface.co/hf-inference/models/black-forest-labs/FLUX.1-schnell",
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${hfToken}`,
            "Content-Type": "application/json",
            Accept: "image/png",
          },
          body: JSON.stringify({
            inputs: cleanPrompt.slice(0, 1200),
            parameters: {
              width,
              height,
              num_inference_steps: 4,
              seed,
            },
          }),
          signal: controller.signal,
        }
      );
      clearTimeout(timer);
      const ctype = (res.headers.get("content-type") || "").toLowerCase();
      if (res.ok && ctype.includes("image")) {
        const buf = Buffer.from(await res.arrayBuffer());
        if (buf.length >= 4000) {
          fs.writeFileSync(outPath, buf);
          return { path: outPath, provider: "hf-router:flux-1-schnell" };
        }
      } else {
        console.warn(`[FREE-IMG] HF Router FLUX skipped (HTTP ${res.status}).`);
      }
    } catch (err) {
      console.warn("[FREE-IMG] HF Router FLUX skipped:", String(err?.message || err).slice(0, 100));
    }
  }

  // 2. Cloudflare Workers AI Free Tier (@cf/black-forest-labs/flux-1-schnell — 10k Neurons/day)
  const cfAccountId = process.env.CF_ACCOUNT_ID?.trim();
  const cfToken = process.env.CF_API_TOKEN?.trim();
  if (cfAccountId && cfToken) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 24_000);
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
          if (buf.length >= 4000) {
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

  // 3. Hugging Face Public ZeroGPU Space via Python gradio_client (hf_studio.py image)
  if (commandExists(PATHS.venvPython)) {
    const hfScript = path.join(PATHS.automation, "scripts", "py", "hf_studio.py");
    if (fs.existsSync(hfScript)) {
      try {
        const pyRes = spawnSync(
          PATHS.venvPython,
          [
            hfScript,
            "image",
            "--prompt",
            cleanPrompt.slice(0, 1000),
            "--out",
            outPath,
            "--width",
            String(width),
            "--height",
            String(height),
            "--seed",
            String(seed),
          ],
          { cwd: PATHS.automation, encoding: "utf8", timeout: 45_000, windowsHide: true }
        );
        if (pyRes.status === 0 && fs.existsSync(outPath) && fs.statSync(outPath).size >= 4000) {
          let provider = "hf-space:flux-1-schnell";
          try {
            const parsed = JSON.parse(String(pyRes.stdout || "").trim().split("\n").pop() || "{}");
            if (parsed.provider) provider = parsed.provider;
          } catch {}
          return { path: outPath, provider };
        }
      } catch {
        // Fall through cleanly to Pollinations
      }
    }
  }

  // 4. Pollinations.ai keyless fallback
  if (process.env.ENABLE_POLLINATIONS !== "false") {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 20_000);
      const encoded = encodeURIComponent(cleanPrompt.slice(0, 800));
      const url = `https://image.pollinations.ai/prompt/${encoded}?width=${width}&height=${height}&nologo=true&seed=${seed}`;
      const res = await fetch(url, { signal: controller.signal });
      clearTimeout(timer);
      const ctype = (res.headers.get("content-type") || "").toLowerCase();
      if (res.ok && ctype.includes("image")) {
        const buf = Buffer.from(await res.arrayBuffer());
        if (buf.length >= 4000) {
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

/**
 * Generates poster/thumbnail-grade imagery prioritizing native typography open-source models:
 * Qwen/Qwen-Image (Apache 2.0) -> HiDream-ai/HiDream-I1-Fast (MIT) -> ZeroGPU Spaces -> FLUX.1-schnell.
 */
export async function generateProDesignImage({
  prompt,
  outPath,
  width = 1280,
  height = 720,
  seed = 42,
} = {}) {
  const cleanPrompt = String(prompt || "").trim();
  if (!cleanPrompt || !outPath) return null;
  fs.mkdirSync(path.dirname(outPath), { recursive: true });

  const hfToken = process.env.HF_TOKEN?.trim();
  if (hfToken) {
    const designModels = [
      { id: "Qwen/Qwen-Image", tag: "hf-router:qwen-image" },
      { id: "HiDream-ai/HiDream-I1-Fast", tag: "hf-router:hidream-i1-fast" },
    ];
    for (const model of designModels) {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 32_000);
        const res = await fetch(
          `https://router.huggingface.co/hf-inference/models/${model.id}`,
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${hfToken}`,
              "Content-Type": "application/json",
              Accept: "image/png",
            },
            body: JSON.stringify({
              inputs: cleanPrompt.slice(0, 1200),
              parameters: {
                width,
                height,
                seed,
              },
            }),
            signal: controller.signal,
          }
        );
        clearTimeout(timer);
        const ctype = (res.headers.get("content-type") || "").toLowerCase();
        if (res.ok && ctype.includes("image")) {
          const buf = Buffer.from(await res.arrayBuffer());
          if (buf.length >= 6000) {
            fs.writeFileSync(outPath, buf);
            return { path: outPath, provider: model.tag };
          }
        } else {
          console.warn(`[FREE-IMG] ${model.id} skipped (HTTP ${res.status}).`);
        }
      } catch (err) {
        console.warn(`[FREE-IMG] ${model.id} skipped:`, String(err?.message || err).slice(0, 100));
      }
    }
  }

  // Tier 3: Python ZeroGPU Spaces (Qwen-Image / HiDream-I1-Dev / FLUX)
  if (commandExists(PATHS.venvPython)) {
    const hfScript = path.join(PATHS.automation, "scripts", "py", "hf_studio.py");
    if (fs.existsSync(hfScript)) {
      try {
        const pyRes = spawnSync(
          PATHS.venvPython,
          [
            hfScript,
            "image",
            "--mode",
            "design",
            "--prompt",
            cleanPrompt.slice(0, 1000),
            "--out",
            outPath,
            "--width",
            String(width),
            "--height",
            String(height),
            "--seed",
            String(seed),
          ],
          { cwd: PATHS.automation, encoding: "utf8", timeout: 55_000, windowsHide: true }
        );
        if (pyRes.status === 0 && fs.existsSync(outPath) && fs.statSync(outPath).size >= 6000) {
          let provider = "hf-space:qwen-image";
          try {
            const parsed = JSON.parse(String(pyRes.stdout || "").trim().split("\n").pop() || "{}");
            if (parsed.provider) provider = parsed.provider;
          } catch {}
          return { path: outPath, provider };
        }
      } catch {
        // Non-fatal fallback
      }
    }
  }

  // Tier 4: General FLUX / Cloudflare / Pollinations fallback
  return generateFreeAiImage({ prompt: cleanPrompt, outPath, width, height, seed });
}

/**
 * Relights a cutout subject photo to match cinematic poster lighting via IC-Light (Apache 2.0).
 * Non-fatal: returns null if Python venv or ZeroGPU Space is unavailable.
 */
export function relightSubjectWithIcLight({ imagePath, prompt, outPath } = {}) {
  if (!imagePath || !fs.existsSync(imagePath) || !outPath || !commandExists(PATHS.venvPython)) {
    return null;
  }
  const hfScript = path.join(PATHS.automation, "scripts", "py", "hf_studio.py");
  if (!fs.existsSync(hfScript)) return null;
  try {
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    const res = spawnSync(
      PATHS.venvPython,
      [
        hfScript,
        "relight",
        "--image",
        imagePath,
        "--prompt",
        String(prompt || "cinematic rim light, dramatic studio poster illumination").slice(0, 400),
        "--out",
        outPath,
      ],
      { cwd: PATHS.automation, encoding: "utf8", timeout: 45_000, windowsHide: true }
    );
    if (res.status === 0 && fs.existsSync(outPath) && fs.statSync(outPath).size >= 5000) {
      return { path: outPath, provider: "hf-space:ic-light" };
    }
  } catch {
    // Non-fatal
  }
  return null;
}

export async function generateCartoonCharacterSprite({
  prompt,
  outPath,
  seed = 42,
}) {
  const cleanPrompt = String(prompt || "").trim();
  if (!cleanPrompt || !outPath) return null;

  const rawPath = outPath.replace(/\.png$/i, "_raw.png");
  const fullPrompt = `${cleanPrompt}. 2D cartoon character upper-body portrait centered cleanly, crisp black cel-shaded ink lines, rich colors, isolated on pure flat solid #FFFFFF white background, ZERO scenery, ZERO text, ZERO shadows on background.`;
  const hit = await generateFreeAiImage({
    prompt: fullPrompt,
    outPath: rawPath,
    width: 768,
    height: 768,
    seed,
  });
  if (!hit?.path || !fs.existsSync(rawPath)) return null;

  const cut = await removeBackgroundToPng(rawPath, outPath);
  if (cut.ok && fs.existsSync(outPath)) {
    fs.rmSync(rawPath, { force: true });
    return { path: outPath, provider: `${hit.provider}+${cut.engine || "cutout"}` };
  }
  // If background removal fails, avoid polluting scene with opaque white box
  fs.rmSync(rawPath, { force: true });
  return null;
}

export function animatePortraitWithHfSpace({
  imagePath,
  audioPath,
  outPath,
}) {
  if (
    !imagePath ||
    !audioPath ||
    !fs.existsSync(imagePath) ||
    !fs.existsSync(audioPath) ||
    !commandExists(PATHS.venvPython)
  ) {
    return null;
  }
  const hfScript = path.join(PATHS.automation, "scripts", "py", "hf_studio.py");
  if (!fs.existsSync(hfScript)) return null;

  try {
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    const res = spawnSync(
      PATHS.venvPython,
      [hfScript, "animate", "--image", imagePath, "--audio", audioPath, "--out", outPath],
      { cwd: PATHS.automation, encoding: "utf8", timeout: 90_000, windowsHide: true }
    );
    if (res.status === 0 && fs.existsSync(outPath) && fs.statSync(outPath).size >= 5000) {
      let provider = "hf-space:echomimic";
      try {
        const parsed = JSON.parse(String(res.stdout || "").trim().split("\n").pop() || "{}");
        if (parsed.provider) provider = parsed.provider;
      } catch {}
      return { path: outPath, provider };
    }
  } catch {
    // Non-fatal fallback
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
