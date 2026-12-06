import { jsonResponse, verifySessionRequest } from "./_session.js";

function stripJsonFences(text) {
  return String(text || "")
    .trim()
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
}

async function callOpenAiJson({ url, apiKey, model, systemPrompt, userPrompt }) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 22_000);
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
        max_tokens: 2000,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
      }),
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const data = await res.json();
    const content = data?.choices?.[0]?.message?.content;
    if (!content) return null;
    return JSON.parse(stripJsonFences(content));
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function callFreeLlmServerless({ systemPrompt, userPrompt }) {
  const hfToken = process.env.HF_TOKEN?.trim();
  if (hfToken) {
    for (const model of ["Qwen/Qwen2.5-72B-Instruct", "meta-llama/Llama-3.3-70B-Instruct"]) {
      const data = await callOpenAiJson({
        url: "https://router.huggingface.co/v1/chat/completions",
        apiKey: hfToken,
        model,
        systemPrompt,
        userPrompt,
      });
      if (data) return { data, provider: `huggingface:${model}` };
    }
  }

  const groqKey = process.env.GROQ_API_KEY?.trim();
  if (groqKey) {
    const data = await callOpenAiJson({
      url: "https://api.groq.com/openai/v1/chat/completions",
      apiKey: groqKey,
      model: "llama-3.3-70b-versatile",
      systemPrompt,
      userPrompt,
    });
    if (data) return { data, provider: "groq:llama-3.3-70b" };
  }

  const orKey = process.env.OPENROUTER_API_KEY?.trim();
  if (orKey) {
    const data = await callOpenAiJson({
      url: "https://openrouter.ai/api/v1/chat/completions",
      apiKey: orKey,
      model: "meta-llama/llama-3.3-70b-instruct:free",
      systemPrompt,
      userPrompt,
    });
    if (data) return { data, provider: "openrouter:llama-3.3-70b:free" };
  }

  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  if (geminiKey) {
    for (const model of ["gemini-2.5-flash-lite", "gemini-2.5-flash"]) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 20_000);
      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(
            geminiKey
          )}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              contents: [{ parts: [{ text: `${systemPrompt}\n\n${userPrompt}` }] }],
            }),
            signal: controller.signal,
          }
        );
        if (res.ok) {
          const payload = await res.json();
          const txt = payload?.candidates?.[0]?.content?.parts?.[0]?.text || "";
          const data = JSON.parse(stripJsonFences(txt));
          if (data) return { data, provider: `gemini:${model}` };
        }
      } catch {
        // try next
      } finally {
        clearTimeout(timer);
      }
    }
  }

  const anthropicKey = process.env.ANTHROPIC_API_KEY?.trim();
  if (anthropicKey) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 22_000);
    try {
      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "x-api-key": anthropicKey,
          "anthropic-version": "2023-06-01",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: "claude-3-5-sonnet-latest",
          max_tokens: 2000,
          system: systemPrompt,
          messages: [{ role: "user", content: userPrompt }],
        }),
        signal: controller.signal,
      });
      if (res.ok) {
        const payload = await res.json();
        const txt = payload?.content?.[0]?.text || "";
        const data = JSON.parse(stripJsonFences(txt));
        if (data) return { data, provider: "anthropic:claude-3.5-sonnet" };
      }
    } catch {
      // fall through
    } finally {
      clearTimeout(timer);
    }
  }

  return null;
}

function buildFallbackStoryboardFromPrompt(prompt, characters = [], style = "saturday-2d") {
  const clean = String(prompt || "").trim();
  const lines = clean
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean);

  const defaultNames = characters.length > 0 ? characters.map((c) => c.name) : ["Alex", "Sam"];
  const emotions = ["talking", "shocked", "smug", "laughing"];
  const motions = ["zoom-in", "pan-left", "dramatic-push", "zoom-out"];
  const transitions = ["slide", "wipe", "clock-wipe", "fade"];
  const sfxList = ["whoosh", "pop", "boom", "pop"];
  const bgPrompts = [
    "bright stylish animated studio loft with warm lighting and clean depth",
    "dramatic moody city rooftop at sunset with glowing neon signs",
    "futuristic creator desk room glowing cyan and purple in perspective",
    "colorful animated city street sidewalk in crisp cel-shaded perspective",
  ];

  // Parse explicit "NAME: dialogue" lines when pasted by user, else split sentences into 3-5 scenes
  const parsedScenes = [];
  const hasDialoguePrefix = lines.some((l) => /^[A-Za-z0-9 _-]{2,20}:\s+.+/.test(l));

  if (hasDialoguePrefix) {
    lines.slice(0, 7).forEach((line, idx) => {
      const m = line.match(/^([A-Za-z0-9 _-]{2,20}):\s+(.+)$/);
      const speakerName = m ? m[1].trim() : defaultNames[idx % defaultNames.length];
      const dialogue = m ? m[2].trim() : line;
      parsedScenes.push({
        id: `scene-${idx + 1}`,
        speakerName,
        dialogue,
        visualPrompt: `${bgPrompts[idx % bgPrompts.length]}, scene matching: ${dialogue.slice(0, 90)}`,
        emotion: /\?|what|wait|crazy/i.test(dialogue) ? "shocked" : emotions[idx % emotions.length],
        gesture: idx % 2 === 0 ? "point" : "hands-up",
        motion: motions[idx % motions.length],
        transition: idx === lines.length - 1 ? "none" : transitions[idx % transitions.length],
        sfx: sfxList[idx % sfxList.length],
      });
    });
  } else {
    const sentences = clean
      .split(/(?<=[.!?])\s+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const baseChunks =
      sentences.length >= 2
        ? sentences.slice(0, 6)
        : [
            clean || "Bro you are not going to believe what just happened today.",
            "Wait seriously? Tell me everything right now!",
            "I hit the button and the whole studio came alive on autopilot.",
          ];
    baseChunks.forEach((txt, idx) => {
      const speakerName = defaultNames[idx % defaultNames.length];
      parsedScenes.push({
        id: `scene-${idx + 1}`,
        speakerName,
        dialogue: txt,
        visualPrompt: `${bgPrompts[idx % bgPrompts.length]}, context: ${txt.slice(0, 80)}`,
        emotion: /\?|what|wait/i.test(txt) ? "shocked" : emotions[idx % emotions.length],
        gesture: idx % 2 === 0 ? "point" : "peace",
        motion: motions[idx % motions.length],
        transition: idx === baseChunks.length - 1 ? "none" : transitions[idx % transitions.length],
        sfx: sfxList[idx % sfxList.length],
      });
    });
  }

  return {
    assistantMessage: `Drafted ${parsedScenes.length} animated scenes ready to customize or render.`,
    storyboard: {
      title: (parsedScenes[0]?.dialogue || clean || "Animated Story").slice(0, 48).replace(/[.!?]+$/, ""),
      style,
      characters:
        characters.length > 0
          ? characters
          : [
              { id: "char-1", name: "Alex", visualPrompt: "expressive young hero in purple hoodie", voice: "am_michael", accentColor: "#FACC15" },
              { id: "char-2", name: "Sam", visualPrompt: "funny co-host in bomber jacket", voice: "am_adam", accentColor: "#38BDF8" },
            ],
      scenes: parsedScenes,
    },
  };
}

export async function POST(request) {
  try {
    if (!verifySessionRequest(request)) {
      return jsonResponse({ error: "Session locked. Unlock with your access key." }, 401);
    }

    let body = {};
    try {
      body = await request.json();
    } catch {
      return jsonResponse({ error: "Invalid JSON body." }, 400);
    }

    const prompt = String(body?.prompt || "").trim();
    if (!prompt) {
      return jsonResponse({ error: "Enter a script, idea, or edit instruction." }, 400);
    }

    const customCharacters = Array.isArray(body?.characters) ? body.characters : [];
    const style = String(body?.style || "saturday-2d").trim();
    const existingStoryboard = body?.existingStoryboard || null;

    const charListDesc =
      customCharacters.length > 0
        ? customCharacters
            .map((c) => `- ${c.name}: ${c.visualPrompt || "animated character"} (voice=${c.voice || "am_michael"})`)
            .join("\n")
        : "- Default cast if none provided: create 2 contrasting cartoon characters";

    const systemPrompt = `You are an expert 9:16 animated Shorts scriptwriter and storyboard director.
Turn the user's idea, raw script, or revision instruction into an engaging 3 to 6 scene cartoon storyboard.
Return STRICT JSON ONLY (no markdown fences):
{
  "assistantMessage": "1 short friendly sentence explaining what you wrote or updated",
  "storyboard": {
    "title": "Catchy Short title under 50 chars",
    "style": "${style}",
    "characters": [
      { "id": "char-1", "name": "Name", "visualPrompt": "detailed character appearance for AI illustration", "voice": "am_michael | am_adam | af_heart | af_bella | bm_george", "accentColor": "#FACC15" }
    ],
    "scenes": [
      {
        "id": "scene-1",
        "speakerName": "Name",
        "dialogue": "Punchy spoken line (5-18 words)",
        "visualPrompt": "Detailed background scenery without people or text",
        "emotion": "talking | laughing | shocked | angry | smug | deadpan | screaming",
        "gesture": "idle | point | hands-up | peace | shrug | laugh-clutch | crossed-arms",
        "motion": "zoom-in | zoom-out | pan-left | pan-right | dramatic-push | bounce-talk",
        "transition": "slide | wipe | fade | flip | clock-wipe | none",
        "sfx": "whoosh | boom | pop | scratch | none"
      }
    ]
  }
}`;

    const userPrompt = `User request / script:\n${prompt}\n\nAvailable user characters:\n${charListDesc}\n${
      existingStoryboard?.scenes?.length
        ? `\nExisting storyboard to refine/edit:\n${JSON.stringify(existingStoryboard).slice(0, 3000)}`
        : ""
    }`;

    const llmResult = await callFreeLlmServerless({ systemPrompt, userPrompt });
    if (llmResult?.data?.storyboard?.scenes?.length) {
      return jsonResponse({
        ok: true,
        provider: llmResult.provider,
        assistantMessage:
          llmResult.data.assistantMessage ||
          `Generated ${llmResult.data.storyboard.scenes.length} scenes via ${llmResult.provider}.`,
        storyboard: llmResult.data.storyboard,
      });
    }

    const fallback = buildFallbackStoryboardFromPrompt(prompt, customCharacters, style);
    return jsonResponse({
      ok: true,
      provider: "built-in-script-parser",
      ...fallback,
    });
  } catch (err) {
    console.error("[api/storyboard POST] error:", err);
    return jsonResponse({ error: "Failed to generate storyboard." }, 500);
  }
}
