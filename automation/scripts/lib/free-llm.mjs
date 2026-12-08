import { GoogleGenAI } from "@google/genai";
import { getGeminiTextModels } from "./gemini.mjs";

function stripJsonFences(text) {
  return String(text || "")
    .trim()
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
}

async function callOpenAiCompatible({ url, apiKey, model, systemPrompt, userPrompt, timeoutMs = 20_000, tag = "LLM" }) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        temperature: 0.7,
        max_tokens: 2048,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
      }),
      signal: controller.signal,
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      console.warn(`[${tag}] ${model} HTTP ${res.status}: ${body.slice(0, 120)}`);
      return null;
    }
    const data = await res.json();
    const content = data?.choices?.[0]?.message?.content;
    if (!content) return null;
    return JSON.parse(stripJsonFences(content));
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
      const models = await getGeminiTextModels(geminiKey);
      for (const model of models) {
        try {
          const res = await ai.models.generateContent({
            model,
            contents: [{ text: `${systemPrompt}\n\n${userPrompt}` }],
          });
          const parsed = JSON.parse(stripJsonFences(res.text || ""));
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
      "meta-llama/llama-3.3-70b-instruct:free",
      "qwen/qwen-2.5-72b-instruct:free",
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

  // 4. Hugging Face Router Free Open-Source Models (HF_TOKEN)
  const hfToken = process.env.HF_TOKEN?.trim();
  if (hfToken) {
    for (const model of ["Qwen/Qwen2.5-72B-Instruct", "meta-llama/Llama-3.3-70B-Instruct"]) {
      const parsed = await callOpenAiCompatible({
        url: "https://router.huggingface.co/v1/chat/completions",
        apiKey: hfToken,
        model,
        systemPrompt,
        userPrompt,
        timeoutMs: 12_000,
        tag: "LLM:HF",
      });
      if (parsed) return { data: parsed, provider: `huggingface:${model}` };
    }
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
        const parsed = JSON.parse(stripJsonFences(text));
        if (parsed) return { data: parsed, provider: "anthropic:claude-3.5-sonnet" };
      }
    } catch {
      // Non-fatal fallback
    }
  }

  return null;
}
