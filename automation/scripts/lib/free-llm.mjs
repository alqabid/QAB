import fs from "node:fs";
import path from "node:path";
import { GoogleGenAI } from "@google/genai";
import { getGeminiTextModels } from "./gemini.mjs";

let hfCreditsExhausted = false;
let hfSkipLogged = false;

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

async function callOpenAiCompatible({ url, apiKey, model, systemPrompt, userPrompt, timeoutMs = 20_000, tag = "LLM" }) {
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
    const res = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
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

export async function generateFreeLlmJson({ systemPrompt, userPrompt }) {
  // 1. Groq Free Tier (fast Llama 3.3 70B)
  const groqKey = process.env.GROQ_API_KEY?.trim();
  if (groqKey) {
    const parsed = await callOpenAiCompatible({
      url: "https://api.groq.com/openai/v1/chat/completions",
      apiKey: groqKey,
      model: "llama-3.3-70b-versatile",
      systemPrompt,
      userPrompt,
      timeoutMs: 18_000,
      tag: "LLM:Groq",
    });
    if (parsed) return { data: parsed, provider: "groq:llama-3.3-70b" };
  }

  // 2. Google Gemini API Free Tier (GEMINI_API_KEY)
  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  if (geminiKey) {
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
          console.warn(`[LLM:Gemini] ${model} failed: ${err?.message || "error"}`);
        }
      }
    } catch (err) {
      console.warn(`[LLM:Gemini] init failed: ${err?.message || "error"}`);
    }
  }

  // 3. OpenRouter Free Models (:free suffix)
  const orKey = process.env.OPENROUTER_API_KEY?.trim();
  if (orKey) {
    for (const model of [
      "google/gemma-4-31b-it:free",
      "meta-llama/llama-3.3-70b-instruct:free",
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
      });
      if (parsed) return { data: parsed, provider: `openrouter:${model}` };
    }
  }

  // 4. Hugging Face Router Free Open-Source Models — Qwen 4 flagship + Qwen 3.8 (HF_TOKEN)
  const hfToken = process.env.HF_TOKEN?.trim();
  if (hfToken && !hfCreditsExhausted) {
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
      });
      if (parsed) return { data: parsed, provider: `huggingface:${model}` };
    }
  } else if (hfToken && hfCreditsExhausted && !hfSkipLogged) {
    hfSkipLogged = true;
    console.warn("[LLM:HF] Skipping Hugging Face Router for remainder of run (HTTP 402 credits exhausted).");
  }

  // 4b. Optional Alibaba DashScope Qwen 4 Free Promotional Quota (DASHSCOPE_API_KEY)
  const dashKey = process.env.DASHSCOPE_API_KEY?.trim();
  if (dashKey) {
    const parsed = await callOpenAiCompatible({
      url: "https://dashscope-intl.aliyuncs.com/compatible-mode/v1/chat/completions",
      apiKey: dashKey,
      model: "qwen4-35b-a3b",
      systemPrompt,
      userPrompt,
      timeoutMs: 18_000,
      tag: "LLM:DashScope",
    });
    if (parsed) return { data: parsed, provider: "dashscope:qwen4-35b-a3b" };
  }

  // 5. Optional Anthropic Claude API if user configures ANTHROPIC_API_KEY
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
