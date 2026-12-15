import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { PATHS, commandExists, ffmpegPath, probeMedia, runCommand } from "./env.mjs";
import { generateFreeAiImage } from "./free-image.mjs";
import { isHfCreditsExhausted } from "./free-llm.mjs";

export const WAN22_ZEROGPU_SPACES = [
  "zerogpu-aoti/wan2-2-fp8da-aoti-faster",
  "linoyts/wan2-2-i2v-rCM",
  "Upsampler/wan-2-2-14b-image-to-video",
  "cbensimon/wan2-2-fp8da-aoti-preview2",
  "r3gm/wan2-2-fp8da-aoti-preview",
];

export const WAN22_PROVIDER_MODELS = [
  "Wan-AI/Wan2.2-I2V-A14B",
  "Wan-AI/Wan2.2-TI2V-5B",
  "Wan-AI/Wan2.2-T2V-A14B",
];

export const LTX_ZEROGPU_SPACES = [
  "Lightricks/ltx-video-distilled",
  "Lightricks/LTX-Video-0.9.7-distilled",
  "fffiloni/LTX-Video-ZeroGPU",
];

/**
 * Formats a prompt with realistic Wan2.2 cinema motion cues while preventing text/watermarks.
 */
export function buildWan22CinemaPrompt(prompt = "", { aspect = "16:9", style = "documentary" } = {}) {
  const clean = String(prompt || "").replace(/\s+/g, " ").trim();
  if (!clean) return "";
  const framing = aspect === "9:16" ? "vertical 9:16 editorial composition" : "wide 16:9 35mm film framing";
  const mood =
    style === "news"
      ? "photojournalistic realism, subtle handheld documentary camera motion"
      : "35mm documentary film cinematography, moody natural lighting, shallow depth of field";
  return `${clean}, ${framing}, ${mood}, smooth natural camera motion, realistic physics, zero text, no watermarks`.slice(
    0,
    900
  );
}

/**
 * Returns output video dimensions and keyframe dimensions for 16:9 (Documentary) or 9:16 (Shorts).
 */
export function resolveWan22TargetDims(aspect = "16:9") {
  if (String(aspect).trim() === "9:16") {
    return {
      width: 1080,
      height: 1920,
      keyframeWidth: 768,
      keyframeHeight: 1344,
    };
  }
  return {
    width: 1920,
    height: 1080,
    keyframeWidth: 1280,
    keyframeHeight: 720,
  };
}

function resolvePythonExecutable() {
  for (const cand of [PATHS.venvPython, "python3", "python"]) {
    if (cand && commandExists(cand)) return cand;
  }
  return null;
}

function runPythonBridge(pythonExe, args, timeoutMs = 150_000) {
  return new Promise((resolve) => {
    const child = spawn(pythonExe, args, {
      cwd: PATHS.automation,
      windowsHide: true,
      env: process.env,
    });
    let stdout = "";
    let stderr = "";
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        try {
          child.kill("SIGKILL");
        } catch {}
        resolve({ status: -1, stdout, stderr: `${stderr}\nTimeout after ${timeoutMs}ms` });
      }
    }, timeoutMs);

    child.stdout?.on("data", (d) => {
      stdout += d.toString();
    });
    child.stderr?.on("data", (d) => {
      stderr += d.toString();
    });
    child.on("error", (err) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve({ status: -1, stdout, stderr: String(err?.message || err) });
      }
    });
    child.on("close", (code) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve({ status: code ?? -1, stdout, stderr });
      }
    });
  });
}

async function fetchSelfHostedWan22({
  apiUrl,
  prompt,
  imagePath,
  rawOutPath,
  target,
  durationSec,
  steps,
  seed,
  timeoutMs,
}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), Math.min(timeoutMs, 120_000));
  try {
    const payload = {
      prompt,
      width: target.keyframeWidth,
      height: target.keyframeHeight,
      durationSec,
      steps,
      seed,
    };
    if (imagePath && fs.existsSync(imagePath)) {
      payload.imageBase64 = fs.readFileSync(imagePath).toString("base64");
    }
    const headers = { "Content-Type": "application/json" };
    if (process.env.WAN22_API_KEY?.trim()) {
      headers.Authorization = `Bearer ${process.env.WAN22_API_KEY.trim()}`;
    }
    const res = await fetch(apiUrl, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
      signal: ctrl.signal,
    });
    if (!res.ok) return null;
    const ctype = String(res.headers.get("content-type") || "").toLowerCase();
    if (ctype.includes("json")) {
      const data = await res.json();
      if (data?.videoBase64) {
        const buf = Buffer.from(data.videoBase64, "base64");
        if (buf.length > 20_000) {
          fs.writeFileSync(rawOutPath, buf);
          return { provider: "wan2.2-selfhosted", model: data.model || "Wan-AI/Wan2.2" };
        }
      }
      const remoteUrl = data?.videoUrl || data?.url || data?.video?.url;
      if (remoteUrl && /^https?:\/\//i.test(String(remoteUrl))) {
        const vidRes = await fetch(remoteUrl, { signal: ctrl.signal });
        if (vidRes.ok) {
          const buf = Buffer.from(await vidRes.arrayBuffer());
          if (buf.length > 20_000) {
            fs.writeFileSync(rawOutPath, buf);
            return { provider: "wan2.2-selfhosted", model: data.model || "Wan-AI/Wan2.2" };
          }
        }
      }
      return null;
    }
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > 20_000) {
      fs.writeFileSync(rawOutPath, buf);
      return { provider: "wan2.2-selfhosted", model: "Wan-AI/Wan2.2" };
    }
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchDirectHfRouterWan22({ prompt, hfToken, rawOutPath, timeoutMs }) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), Math.min(timeoutMs, 90_000));
  try {
    const res = await fetch("https://router.huggingface.co/fal-ai/fal-ai/wan/v2.2-5b/text-to-video", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${hfToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ prompt }),
      signal: ctrl.signal,
    });
    if (!res.ok) return null;
    const ctype = String(res.headers.get("content-type") || "").toLowerCase();
    if (ctype.includes("json")) {
      const data = await res.json();
      const videoUrl = data?.video?.url || data?.url;
      if (videoUrl && /^https?:\/\//i.test(String(videoUrl))) {
        const dlRes = await fetch(videoUrl, { signal: ctrl.signal });
        if (dlRes.ok) {
          const buf = Buffer.from(await dlRes.arrayBuffer());
          if (buf.length > 20_000) {
            fs.writeFileSync(rawOutPath, buf);
            return {
              provider: "wan2.2-hf-router:fal-ai",
              model: "Wan-AI/Wan2.2-TI2V-5B",
            };
          }
        }
      }
      return null;
    }
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > 20_000) {
      fs.writeFileSync(rawOutPath, buf);
      return {
        provider: "wan2.2-hf-router:fal-ai",
        model: "Wan-AI/Wan2.2-TI2V-5B",
      };
    }
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Generates an animated MP4 video clip using Alibaba's open-source Wan2.2
 * via self-hosted API (optional), free ZeroGPU Wan2.2-14B I2V Spaces (with optional FLUX keyframe),
 * or Hugging Face Inference Providers (`Wan-AI/Wan2.2-TI2V-5B` / `T2V-A14B` / `I2V-A14B`),
 * then normalizes it to exact 16:9 (1920x1080) or 9:16 (1080x1920) H.264 MP4.
 */
export async function generateWan22Video({
  prompt,
  outMp4Path,
  inputImagePath = "",
  aspect = "16:9",
  style = "documentary",
  durationSec = 3.5,
  steps = 6,
  seed = 42,
  timeoutMs = 150_000,
  mode = process.env.WAN22_MODE || "auto",
  engine = process.env.AI_VIDEO_ENGINE || "auto",
} = {}) {
  const resolvedEngine = String(engine || "auto").trim().toLowerCase();
  if (process.env.ENABLE_WAN22 === "false" || resolvedEngine === "off" || resolvedEngine === "none") return null;
  const cinemaPrompt = buildWan22CinemaPrompt(prompt, { aspect, style });
  if (!cinemaPrompt || !outMp4Path) return null;

  const target = resolveWan22TargetDims(aspect);
  const resolvedMode = String(mode || "auto").trim().toLowerCase();
  const rawOutPath = `${outMp4Path}.raw.mp4`;
  const tempKeyframePath = `${outMp4Path}.keyframe.png`;
  let effectiveImagePath = inputImagePath && fs.existsSync(inputImagePath) ? inputImagePath : "";
  let createdTempKeyframe = false;

  fs.mkdirSync(path.dirname(path.resolve(outMp4Path)), { recursive: true });

  try {
    let generated = null;

    // 0. Optional self-hosted Wan2.2 server (WAN22_API_URL)
    const selfHostedUrl = process.env.WAN22_API_URL?.trim();
    if (selfHostedUrl) {
      generated = await fetchSelfHostedWan22({
        apiUrl: selfHostedUrl,
        prompt: cinemaPrompt,
        imagePath: effectiveImagePath,
        rawOutPath,
        target,
        durationSec,
        steps,
        seed,
        timeoutMs,
      });
    }

    // Generate a free keyframe image when no input image exists so ZeroGPU Wan2.2-14B I2V Spaces work from text
    if (!generated && !effectiveImagePath && resolvedMode !== "provider") {
      try {
        const kf = await generateFreeAiImage({
          prompt: `${cinemaPrompt}, still frame, crisp photographic detail`,
          outPath: tempKeyframePath,
          width: target.keyframeWidth,
          height: target.keyframeHeight,
          seed,
        });
        if (kf?.path && fs.existsSync(tempKeyframePath)) {
          effectiveImagePath = tempKeyframePath;
          createdTempKeyframe = true;
        }
      } catch {
        // Non-fatal: Inference Providers T2V can still run without a keyframe
      }
    }

    // 1 & 2. Python hf_studio.py wan22 (ZeroGPU Wan2.2-14B Spaces -> HF Inference Providers)
    if (!generated) {
      const pythonExe = resolvePythonExecutable();
      const hfScript = path.join(PATHS.automation, "scripts", "py", "hf_studio.py");
      if (pythonExe && fs.existsSync(hfScript)) {
        const pyArgs = [
          hfScript,
          "wan22",
          "--prompt",
          cinemaPrompt,
          "--out",
          rawOutPath,
          "--duration",
          String(durationSec),
          "--steps",
          String(steps),
          "--seed",
          String(seed),
          "--mode",
          resolvedMode,
          "--engine",
          resolvedEngine,
        ];
        if (effectiveImagePath) {
          pyArgs.push("--image", effectiveImagePath);
        }
        const pyRes = await runPythonBridge(pythonExe, pyArgs, timeoutMs);
        if (pyRes.status === 0 && fs.existsSync(rawOutPath) && fs.statSync(rawOutPath).size > 20_000) {
          let parsed = {};
          try {
            const lastLine = String(pyRes.stdout || "").trim().split("\n").pop() || "{}";
            parsed = JSON.parse(lastLine);
          } catch {}
          generated = {
            provider: parsed.provider || "wan2.2-zerogpu",
            model: parsed.model || "Wan-AI/Wan2.2",
          };
        }
      }
    }

    // 3. Direct HTTP HF Router fallback when Python/gradio_client is unavailable
    const hfToken = process.env.HF_TOKEN?.trim();
    if (!generated && hfToken && !isHfCreditsExhausted() && resolvedMode !== "zerogpu") {
      generated = await fetchDirectHfRouterWan22({
        prompt: cinemaPrompt,
        hfToken,
        rawOutPath,
        timeoutMs,
      });
    }

    if (!generated || !fs.existsSync(rawOutPath) || fs.statSync(rawOutPath).size <= 20_000) {
      return null;
    }

    // Normalize output video cleanly to exact target dimensions, 30fps H.264 yuv420p
    await runCommand(
      ffmpegPath,
      [
        "-y",
        "-i",
        rawOutPath,
        "-vf",
        `scale=${target.width}:${target.height}:force_original_aspect_ratio=increase,crop=${target.width}:${target.height},fps=30`,
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-crf",
        "21",
        "-pix_fmt",
        "yuv420p",
        "-an",
        outMp4Path,
      ],
      { timeoutMs: 45_000 }
    );

    if (fs.existsSync(outMp4Path) && fs.statSync(outMp4Path).size > 25_000) {
      const probe = await probeMedia(outMp4Path).catch(() => null);
      return {
        path: outMp4Path,
        model: generated.model,
        provider: generated.provider,
        durationSec: probe?.durationSec || durationSec,
        credit: String(generated.provider || "").startsWith("ltx") ? "LTX-Video AI Cinema" : "Wan2.2 AI Cinema",
      };
    }
    return null;
  } catch {
    return null;
  } finally {
    try {
      if (fs.existsSync(rawOutPath)) fs.unlinkSync(rawOutPath);
    } catch {}
    if (createdTempKeyframe) {
      try {
        if (fs.existsSync(tempKeyframePath)) fs.unlinkSync(tempKeyframePath);
      } catch {}
    }
  }
}
