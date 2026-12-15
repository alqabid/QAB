const liveModelsCache = new Map();

function parseGeminiVersionScore(modelName, { preferPro = false } = {}) {
  const name = String(modelName || "").toLowerCase();
  const verMatch = /gemini-(\d+)(?:\.(\d+))?/.exec(name);
  const major = verMatch ? Number(verMatch[1]) : 0;
  const minor = verMatch && verMatch[2] ? Number(verMatch[2]) : 0;
  const versionScore = major * 100 + minor;

  // Prefer flash-lite / flash for routine calls, or pro when deep reasoning is requested
  let tierScore = 0;
  if (preferPro) {
    if (name.includes("pro")) tierScore = 30;
    else if (name.includes("flash-lite")) tierScore = 15;
    else if (name.includes("flash")) tierScore = 24;
  } else {
    if (name.includes("flash-lite")) tierScore = 30;
    else if (name.includes("flash")) tierScore = 20;
    else if (name.includes("pro")) tierScore = 10;
  }
  if (name.includes("preview") || name.includes("exp")) tierScore -= 3;

  return versionScore * 100 + tierScore;
}

async function fetchLiveGeminiModels(apiKey) {
  const cleanKey = String(apiKey || "").trim();
  if (!cleanKey) return [];
  if (liveModelsCache.has(cleanKey)) {
    return liveModelsCache.get(cleanKey);
  }

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8_000);
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(cleanKey)}`,
      { signal: ctrl.signal }
    );
    if (!res.ok) {
      liveModelsCache.set(cleanKey, []);
      return [];
    }
    const data = await res.json();
    const list = (data?.models || [])
      .filter(
        (m) =>
          Array.isArray(m.supportedGenerationMethods) &&
          m.supportedGenerationMethods.includes("generateContent")
      )
      .map((m) => String(m.name || "").replace(/^models\//, ""))
      .filter(Boolean);
    liveModelsCache.set(cleanKey, list);
    return list;
  } catch {
    liveModelsCache.set(cleanKey, []);
    return [];
  } finally {
    clearTimeout(timer);
  }
}

export async function getGeminiTextModels(apiKey, { preferVision = false, preferPro = false } = {}) {
  const envOverride = preferVision
    ? process.env.GEMINI_VISION_MODEL?.trim()
    : process.env.GEMINI_TEXT_MODEL?.trim();

  const staticFallbacks = preferPro
    ? [
        "gemini-3.5-flash",
        "gemini-3.5-flash-lite",
        "gemini-3-flash-preview",
        "gemini-2.5-flash",
        "gemini-2.5-flash-lite",
      ]
    : [
        "gemini-3.5-flash-lite",
        "gemini-3.5-flash",
        "gemini-3-flash-preview",
        "gemini-2.5-flash-lite",
        "gemini-2.5-flash",
      ];

  const liveAll = await fetchLiveGeminiModels(apiKey);
  const liveText = liveAll
    .filter(
      (name) =>
        /gemini-[2-9](?:\.\d+)?-(?:flash|pro)/i.test(name) &&
        !/tts|image|audio|embedding|live|robotics|computer-use|thinking-exp/i.test(name)
    )
    .sort((a, b) => parseGeminiVersionScore(b, { preferPro }) - parseGeminiVersionScore(a, { preferPro }));

  return Array.from(new Set([envOverride, ...liveText, ...staticFallbacks].filter(Boolean)));
}

export async function getGeminiImageModels(apiKey) {
  const envOverride = process.env.GEMINI_IMAGE_MODEL?.trim();
  const staticFallbacks = [
    "gemini-3.1-flash-image-preview",
    "gemini-3-pro-image-preview",
    "gemini-2.5-flash-image",
  ];

  const liveAll = await fetchLiveGeminiModels(apiKey);
  const liveImage = liveAll
    .filter((name) => /gemini-.*image/i.test(name))
    .sort((a, b) => parseGeminiVersionScore(b) - parseGeminiVersionScore(a));

  return Array.from(new Set([envOverride, ...liveImage, ...staticFallbacks].filter(Boolean)));
}
