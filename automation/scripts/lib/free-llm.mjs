import fs from "node:fs";
import path from "node:path";
import { GoogleGenAI } from "@google/genai";
import { getGeminiTextModels } from "./gemini.mjs";

let hfCreditsExhausted = false;
let hfSkipLogged = false;
const providerCooldowns = new Map();
const DEFAULT_COOLDOWN_MS = 10 * 60 * 1000;
const GROQ_FALLBACK_MODELS = [
  "llama-3.3-70b-versatile",
  "meta-llama/llama-4-scout-17b-16e-instruct",
  "openai/gpt-oss-120b",
  "qwen/qwen3-32b",
];
let cachedGroqModels = null;

export async function getGroqChatModels(groqKey = process.env.GROQ_API_KEY?.trim()) {
  if (Array.isArray(cachedGroqModels) && cachedGroqModels.length > 0) {
    return cachedGroqModels;
  }
  if (!groqKey) return GROQ_FALLBACK_MODELS;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 6000);
  try {
    const res = await fetch("https://api.groq.com/openai/v1/models", {
      headers: { Authorization: `Bearer ${groqKey}` },
      signal: ctrl.signal,
    });
    if (!res.ok) return GROQ_FALLBACK_MODELS;
    const data = await res.json();
    const ids = (Array.isArray(data?.data) ? data.data : [])
      .map((m) => String(m?.id || "").trim())
      .filter((id) => id && !/whisper|guard|tts|playai|orpheus|allam|safeguard|prompt-guard/i.test(id));
    if (ids.length === 0) return GROQ_FALLBACK_MODELS;
    const rankWeight = (id) => {
      const low = id.toLowerCase();
      if (low.includes("llama-4")) return 0;
      if (low.includes("qwen")) return 1;
      if (low.includes("llama-3.3")) return 2;
      if (low.includes("llama-3.1")) return 3;
      if (low.includes("gpt-oss")) return 4;
      if (low.includes("kimi")) return 5;
      if (low.includes("deepseek")) return 6;
      if (low.includes("mixtral")) return 7;
      return 10;
    };
    cachedGroqModels = [...ids].sort((a, b) => rankWeight(a) - rankWeight(b)).slice(0, 6);
    return cachedGroqModels;
  } catch {
    return GROQ_FALLBACK_MODELS;
  } finally {
    clearTimeout(timer);
  }
}

export const FREE_LLM_PROVIDER_CHAIN = [
  { id: "groq", name: "Groq Free Tier", models: GROQ_FALLBACK_MODELS, requiresEnv: ["GROQ_API_KEY"] },
  { id: "gemini", name: "Google Gemini Flash", models: ["gemini-2.5-flash-lite", "gemini-2.5-flash"], requiresEnv: ["GEMINI_API_KEY"] },
  { id: "openrouter", name: "OpenRouter :free Pool", models: ["google/gemma-4-31b-it:free", "meta-llama/llama-3.3-70b-instruct:free", "qwen/qwen3-235b-a22b:free"], requiresEnv: ["OPENROUTER_API_KEY"] },
  { id: "cloudflare", name: "Cloudflare Workers AI Free", models: ["@cf/meta/llama-3.3-70b-instruct-fp8-fast"], requiresEnv: ["CF_ACCOUNT_ID", "CF_API_TOKEN"] },
  { id: "cerebras", name: "Cerebras / DashScope Free", models: ["llama-3.3-70b", "qwen4-35b-a3b"], requiresEnv: ["CEREBRAS_API_KEY"] },
  { id: "huggingface", name: "Hugging Face Qwen Router", models: ["Qwen/Qwen4-35B-A3B", "Qwen/Qwen3.8-27B"], requiresEnv: ["HF_TOKEN"] },
  { id: "pollinations", name: "Pollinations Zero-Key AI", models: ["openai-fast", "mistral", "deepseek"], requiresEnv: [] },
];

export function getFreeLlmProviderChain() {
  return FREE_LLM_PROVIDER_CHAIN.map((p) => ({
    ...p,
    coolingDown: isProviderCoolingDown(p.id),
  }));
}

export function markProviderCooldown(providerId, status = 429, ttlMs = DEFAULT_COOLDOWN_MS) {
  if (!providerId) return;
  providerCooldowns.set(providerId, { until: Date.now() + ttlMs, status });
}

export function isProviderCoolingDown(providerId) {
  const entry = providerCooldowns.get(providerId);
  if (!entry) return false;
  if (Date.now() >= entry.until) {
    providerCooldowns.delete(providerId);
    return false;
  }
  return true;
}

export function resetProviderCooldowns() {
  providerCooldowns.clear();
  hfCreditsExhausted = false;
  hfSkipLogged = false;
}

export function isHfCreditsExhausted() {
  return hfCreditsExhausted;
}

export function resetHfCreditsFlag() {
  hfCreditsExhausted = false;
  hfSkipLogged = false;
}

/**
 * Races any promise against a strict wall-clock deadline and clears the timer on settle.
 */
export function withTimeout(promise, ms, label = "Operation") {
  const timeoutMs = Math.max(50, Number(ms) || 15_000);
  let timer = null;
  const timeoutPromise = new Promise((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`${label} timed out after ${Math.round(timeoutMs / 1000)}s`));
    }, timeoutMs);
  });
  return Promise.race([Promise.resolve(promise), timeoutPromise]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

export function parseRobustLlmJson(text) {
  let cleaned = String(text || "")
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .replace(/<think>[\s\S]*$/gi, "")
    .trim()
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  if (!cleaned) return null;
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start >= 0 && end > start) {
      return JSON.parse(cleaned.slice(start, end + 1));
    }
    throw new SyntaxError("Invalid JSON response from LLM");
  }
}

async function callOpenAiCompatible({ url, apiKey = "", model, systemPrompt, userPrompt, timeoutMs = 20_000, tag = "LLM", providerId = "" }) {
  if (providerId && isProviderCoolingDown(providerId)) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const payload = {
      model,
      temperature: 0.7,
      max_tokens: 2048,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
    };
    if (/api\.groq\.com/i.test(url)) {
      payload.response_format = { type: "json_object" };
    }
    const headers = { "Content-Type": "application/json" };
    if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
    const res = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      console.warn(`[${tag}] ${model} HTTP ${res.status}: ${body.slice(0, 120)}`);
      if (res.status === 402 && /router\.huggingface\.co/i.test(url)) {
        hfCreditsExhausted = true;
      }
      if (providerId && (res.status === 401 || res.status === 402 || res.status === 403 || res.status === 429)) {
        markProviderCooldown(providerId, res.status);
      }
      return null;
    }
    const data = await res.json();
    const content = data?.choices?.[0]?.message?.content;
    if (!content) return null;
    return parseRobustLlmJson(content);
  } catch (err) {
    console.warn(`[${tag}] ${model} failed: ${err?.name === "AbortError" ? `timeout (${timeoutMs}ms)` : err?.message || "error"}`);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function generateFreeLlmJson({ systemPrompt, userPrompt }) {
  // 1. Groq Free Tier (live model discovery avoids stale/retired model 404s)
  const groqKey = process.env.GROQ_API_KEY?.trim();
  if (groqKey && !isProviderCoolingDown("groq")) {
    const groqModels = await getGroqChatModels(groqKey);
    for (const model of groqModels) {
      const parsed = await callOpenAiCompatible({
        url: "https://api.groq.com/openai/v1/chat/completions",
        apiKey: groqKey,
        model,
        systemPrompt,
        userPrompt,
        timeoutMs: 18_000,
        tag: "LLM:Groq",
        providerId: "groq",
      });
      if (parsed) return { data: parsed, provider: `groq:${model}` };
    }
  }

  // 2. Google Gemini API Free Tier (GEMINI_API_KEY)
  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  if (geminiKey && !isProviderCoolingDown("gemini")) {
    try {
      const ai = new GoogleGenAI({ apiKey: geminiKey });
      const models = await withTimeout(getGeminiTextModels(geminiKey), 8_000, "Gemini models list");
      for (const model of models) {
        try {
          const res = await withTimeout(
            ai.models.generateContent({
              model,
              contents: [{ text: `${systemPrompt}\n\n${userPrompt}` }],
            }),
            22_000,
            `Gemini ${model}`
          );
          const parsed = parseRobustLlmJson(res.text || "");
          if (parsed) return { data: parsed, provider: `gemini:${model}` };
        } catch (err) {
          const msg = String(err?.message || "error");
          console.warn(`[LLM:Gemini] ${model} failed: ${msg}`);
          if (/429|RESOURCE_EXHAUSTED|API_KEY_INVALID|403/i.test(msg)) {
            markProviderCooldown("gemini", 429);
            break;
          }
        }
      }
    } catch (err) {
      console.warn(`[LLM:Gemini] init failed: ${err?.message || "error"}`);
    }
  }

  // 3. OpenRouter Free Models (:free suffix)
  const orKey = process.env.OPENROUTER_API_KEY?.trim();
  if (orKey && !isProviderCoolingDown("openrouter")) {
    for (const model of [
      "google/gemma-4-31b-it:free",
      "meta-llama/llama-3.3-70b-instruct:free",
      "qwen/qwen3-235b-a22b:free",
      "openrouter/free",
    ]) {
      const parsed = await callOpenAiCompatible({
        url: "https://openrouter.ai/api/v1/chat/completions",
        apiKey: orKey,
        model,
        systemPrompt,
        userPrompt,
        timeoutMs: 18_000,
        tag: "LLM:OpenRouter",
        providerId: "openrouter",
      });
      if (parsed) return { data: parsed, provider: `openrouter:${model}` };
    }
  }

  // 4. Cloudflare Workers AI Free Tier (10,000 Neurons/day)
  const cfAcc = process.env.CF_ACCOUNT_ID?.trim();
  const cfTok = process.env.CF_API_TOKEN?.trim();
  if (cfAcc && cfTok && !isProviderCoolingDown("cloudflare")) {
    const parsed = await callOpenAiCompatible({
      url: `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(cfAcc)}/ai/v1/chat/completions`,
      apiKey: cfTok,
      model: "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
      systemPrompt,
      userPrompt,
      timeoutMs: 18_000,
      tag: "LLM:Cloudflare",
      providerId: "cloudflare",
    });
    if (parsed) return { data: parsed, provider: "cloudflare:llama-3.3-70b" };
  }

  // 5. Cerebras Free Tier & Alibaba DashScope Free Quota
  const cerebrasKey = process.env.CEREBRAS_API_KEY?.trim();
  if (cerebrasKey && !isProviderCoolingDown("cerebras")) {
    const parsed = await callOpenAiCompatible({
      url: "https://api.cerebras.ai/v1/chat/completions",
      apiKey: cerebrasKey,
      model: "llama-3.3-70b",
      systemPrompt,
      userPrompt,
      timeoutMs: 16_000,
      tag: "LLM:Cerebras",
      providerId: "cerebras",
    });
    if (parsed) return { data: parsed, provider: "cerebras:llama-3.3-70b" };
  }

  const dashKey = process.env.DASHSCOPE_API_KEY?.trim();
  if (dashKey && !isProviderCoolingDown("dashscope")) {
    const parsed = await callOpenAiCompatible({
      url: "https://dashscope-intl.aliyuncs.com/compatible-mode/v1/chat/completions",
      apiKey: dashKey,
      model: "qwen4-35b-a3b",
      systemPrompt,
      userPrompt,
      timeoutMs: 18_000,
      tag: "LLM:DashScope",
      providerId: "dashscope",
    });
    if (parsed) return { data: parsed, provider: "dashscope:qwen4-35b-a3b" };
  }

  // 6. Hugging Face Router Free Open-Source Models — Qwen 4 flagship + Qwen 3.8 (HF_TOKEN)
  const hfToken = process.env.HF_TOKEN?.trim();
  if (hfToken && !hfCreditsExhausted && !isProviderCoolingDown("huggingface")) {
    for (const model of [
      "Qwen/Qwen4-35B-A3B",
      "Qwen/Qwen3.8-27B",
      "meta-llama/Llama-3.3-70B-Instruct",
    ]) {
      if (hfCreditsExhausted) break;
      const parsed = await callOpenAiCompatible({
        url: "https://router.huggingface.co/v1/chat/completions",
        apiKey: hfToken,
        model,
        systemPrompt,
        userPrompt,
        timeoutMs: 15_000,
        tag: "LLM:HF",
        providerId: "huggingface",
      });
      if (parsed) return { data: parsed, provider: `huggingface:${model}` };
    }
  } else if (hfToken && hfCreditsExhausted && !hfSkipLogged) {
    hfSkipLogged = true;
    console.warn("[LLM:HF] Skipping Hugging Face Router for remainder of run (HTTP 402 credits exhausted).");
  }

  // 7. Pollinations OpenAI-compatible zero-key community endpoint (last free safeguard)
  if (process.env.POLLINATIONS_LLM !== "false" && !isProviderCoolingDown("pollinations")) {
    for (const model of ["openai-fast", "mistral", "deepseek"]) {
      if (isProviderCoolingDown("pollinations")) break;
      const parsed = await callOpenAiCompatible({
        url: "https://text.pollinations.ai/openai",
        apiKey: "",
        model,
        systemPrompt,
        userPrompt,
        timeoutMs: 18_000,
        tag: "LLM:Pollinations",
        providerId: "pollinations",
      });
      if (parsed) return { data: parsed, provider: `pollinations:${model}` };
    }
  }

  // Optional Anthropic Claude API if user explicitly configures ANTHROPIC_API_KEY
  const anthropicKey = process.env.ANTHROPIC_API_KEY?.trim();
  if (anthropicKey) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 24_000);
      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "x-api-key": anthropicKey,
          "anthropic-version": "2023-06-01",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: "claude-3-5-sonnet-latest",
          max_tokens: 2048,
          system: systemPrompt,
          messages: [{ role: "user", content: userPrompt }],
        }),
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (res.ok) {
        const data = await res.json();
        const text = data?.content?.[0]?.text || "";
        const parsed = parseRobustLlmJson(text);
        if (parsed) return { data: parsed, provider: "anthropic:claude-3.5-sonnet" };
      }
    } catch {
      // Non-fatal fallback
    }
  }

  return null;
}

async function callOpenAiVision({
  url,
  apiKey,
  model,
  systemPrompt,
  userPrompt,
  imageEntries = [],
  timeoutMs = 18_000,
  tag = "VISION",
}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const contentBlocks = [{ type: "text", text: userPrompt }];
    for (const img of imageEntries) {
      contentBlocks.push({
        type: "image_url",
        image_url: { url: `data:${img.mime};base64,${img.b64}` },
      });
    }
    const res = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        max_tokens: 800,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: contentBlocks },
        ],
      }),
      signal: controller.signal,
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      console.warn(`[${tag}] ${model} HTTP ${res.status}: ${body.slice(0, 120)}`);
      if (res.status === 402 && /router\.huggingface\.co/i.test(url)) {
        hfCreditsExhausted = true;
      }
      return null;
    }
    const data = await res.json();
    const content = data?.choices?.[0]?.message?.content;
    if (!content) return null;
    return parseRobustLlmJson(content);
  } catch (err) {
    console.warn(`[${tag}] ${model} failed: ${err?.name === "AbortError" ? `timeout (${timeoutMs}ms)` : err?.message || "error"}`);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Multimodal JSON analysis across local images (Qwen4-35B-A3B -> Gemma 4 / Nemotron -> Gemini Flash).
 * Zero cost, returns null on failure so callers fail open gracefully.
 */
export async function generateFreeVisionJson({
  systemPrompt,
  userPrompt,
  imagePaths = [],
} = {}) {
  const imageEntries = [];
  for (const p of (Array.isArray(imagePaths) ? imagePaths : []).slice(0, 3)) {
    try {
      if (!p || !fs.existsSync(p)) continue;
      const ext = path.extname(p).toLowerCase();
      const mime = ext === ".png" ? "image/png" : ext === ".webp" ? "image/webp" : "image/jpeg";
      const b64 = fs.readFileSync(p).toString("base64");
      if (b64) imageEntries.push({ mime, b64 });
    } catch {}
  }
  if (imageEntries.length === 0) return null;

  // 1. Hugging Face Router: Qwen4-35B-A3B native multimodal
  const hfToken = process.env.HF_TOKEN?.trim();
  if (hfToken && !hfCreditsExhausted) {
    for (const model of ["Qwen/Qwen4-35B-A3B", "Qwen/Qwen3-VL-30B-A3B-Instruct"]) {
      if (hfCreditsExhausted) break;
      const parsed = await callOpenAiVision({
        url: "https://router.huggingface.co/v1/chat/completions",
        apiKey: hfToken,
        model,
        systemPrompt,
        userPrompt,
        imageEntries,
        timeoutMs: 18_000,
        tag: "VISION:HF",
      });
      if (parsed) return { data: parsed, provider: `huggingface:${model}` };
    }
  } else if (hfToken && hfCreditsExhausted && !hfSkipLogged) {
    hfSkipLogged = true;
    console.warn("[VISION:HF] Skipping Hugging Face Router for remainder of run (HTTP 402 credits exhausted).");
  }

  // 2. OpenRouter Free Multimodal Models (google/gemma-4-31b-it:free -> nvidia/nemotron-3.5-super-vl:free)
  const orKey = process.env.OPENROUTER_API_KEY?.trim();
  if (orKey) {
    for (const model of ["google/gemma-4-31b-it:free", "nvidia/nemotron-3.5-super-vl:free"]) {
      const parsed = await callOpenAiVision({
        url: "https://openrouter.ai/api/v1/chat/completions",
        apiKey: orKey,
        model,
        systemPrompt,
        userPrompt,
        imageEntries,
        timeoutMs: 18_000,
        tag: "VISION:OpenRouter",
      });
      if (parsed) return { data: parsed, provider: `openrouter:${model}` };
    }
  }

  // 3. Google Gemini Flash Vision fallback
  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  if (geminiKey) {
    try {
      const ai = new GoogleGenAI({ apiKey: geminiKey });
      const models = await withTimeout(
        getGeminiTextModels(geminiKey, { preferVision: true }),
        8_000,
        "Gemini vision models list"
      );
      const parts = [
        { text: `${systemPrompt}\n\n${userPrompt}` },
        ...imageEntries.map((img) => ({ inlineData: { mimeType: img.mime, data: img.b64 } })),
      ];
      for (const model of models.slice(0, 2)) {
        try {
          const res = await withTimeout(
            ai.models.generateContent({ model, contents: [{ parts }] }),
            16_000,
            `Gemini Vision ${model}`
          );
          const parsed = parseRobustLlmJson(res.text || "");
          if (parsed) return { data: parsed, provider: `gemini:${model}` };
        } catch (err) {
          console.warn(`[VISION:Gemini] ${model} failed: ${err?.message || "error"}`);
        }
      }
    } catch (err) {
      console.warn(`[VISION:Gemini] init failed: ${err?.message || "error"}`);
    }
  }

  return null;
}
