export const POSTER_THEMES = {
  "sunset-3d-gold": {
    key: "sunset-3d-gold",
    refFile: "sunset-3d-gold.jpg",
    defaultColors: {
      primaryColor: "#FFB347",
      secondaryColor: "#7C3AED",
      accentColor: "#FFE600",
    },
    worldHint:
      "golden-purple sunset sky above iconic architecture or luxury plaza silhouettes, cinematic warm rim glow on shoulders and hair",
  },
  "cyber-tall-blue": {
    key: "cyber-tall-blue",
    refFile: "cyber-tall-blue.jpg",
    defaultColors: {
      primaryColor: "#00E5FF",
      secondaryColor: "#1D4ED8",
      accentColor: "#F59E0B",
    },
    worldHint:
      "dramatic day-to-night city skyline split, cool sapphire moonlight on one side and warm amber city light on the other, detailed modern streetwear and dramatic props",
  },
  "chrome-gold-collab": {
    key: "chrome-gold-collab",
    refFile: "chrome-gold-collab.jpg",
    defaultColors: {
      primaryColor: "#FFFFFF",
      secondaryColor: "#0284C7",
      accentColor: "#F59E0B",
    },
    worldHint:
      "bright blue atmospheric sky with palm silhouettes, luxury yacht or upscale street backdrop, crisp flash highlights, layered chains and bold streetwear outfits",
  },
  "blockbuster-impact": {
    key: "blockbuster-impact",
    refFile: "blockbuster-action.jpg",
    altRefFile: "street-action.jpg",
    defaultColors: {
      primaryColor: "#FF5A1F",
      secondaryColor: "#B91C1C",
      accentColor: "#FFFFFF",
    },
    worldHint:
      "high-octane action movie poster composition with generated hero body/pose matching the exact topic (helicopters, sports cars, anime outfits, or street action in city landmarks) with dramatic smoky rim lighting",
  },
  "studio-magazine-hdr": {
    key: "studio-magazine-hdr",
    refFile: "travel-hdr.jpg",
    altRefFile: "studio-collage.jpg",
    defaultColors: {
      primaryColor: "#FF7597",
      secondaryColor: "#38BDF8",
      accentColor: "#FFFFFF",
    },
    worldHint:
      "ultra-crisp HDR full-body editorial lifestyle photography with themed outfits and real-world environment props (scooter, cityscape, iconic landmark, or crisp studio collage depth)",
  },
};

const THEME_KEYS = Object.keys(POSTER_THEMES);

export function resolvePosterTheme(themeKey, format = "clip", projectId = "") {
  if (themeKey && POSTER_THEMES[themeKey]) {
    return POSTER_THEMES[themeKey];
  }
  if (format === "news") {
    return POSTER_THEMES["blockbuster-impact"];
  }
  if (format === "comparison") {
    let h = 0;
    for (let i = 0; i < projectId.length; i++) h = (h * 31 + projectId.charCodeAt(i)) >>> 0;
    const compPool = ["sunset-3d-gold", "chrome-gold-collab", "cyber-tall-blue"];
    return POSTER_THEMES[compPool[h % compPool.length]];
  }
  let hash = 0;
  for (let i = 0; i < projectId.length; i++) {
    hash = (hash * 31 + projectId.charCodeAt(i)) >>> 0;
  }
  return POSTER_THEMES[THEME_KEYS[hash % THEME_KEYS.length]];
}

export function sanitizeHexColor(val, fallback) {
  const s = String(val || "").trim();
  return /^#[0-9a-fA-F]{6}$/.test(s) ? s.toUpperCase() : fallback;
}

export function normalizeThumbDesign(rawDesign = null, fallbackDesign = {}) {
  const themeKey =
    rawDesign?.posterTheme && POSTER_THEMES[rawDesign.posterTheme]
      ? rawDesign.posterTheme
      : fallbackDesign.posterTheme || "sunset-3d-gold";
  const themeSpec = POSTER_THEMES[themeKey] || POSTER_THEMES["sunset-3d-gold"];

  const primaryColor = sanitizeHexColor(
    rawDesign?.primaryColor,
    fallbackDesign.primaryColor || themeSpec.defaultColors.primaryColor
  );
  const secondaryColor = sanitizeHexColor(
    rawDesign?.secondaryColor,
    fallbackDesign.secondaryColor || themeSpec.defaultColors.secondaryColor
  );
  const accentColor = sanitizeHexColor(
    rawDesign?.accentColor,
    fallbackDesign.accentColor || themeSpec.defaultColors.accentColor
  );

  const cleanText = (v, fb, maxLen) =>
    String(v || fb || "")
      .replace(/[^\w\s'!?&+-]/g, "")
      .trim()
      .toUpperCase()
      .slice(0, maxLen);

  return {
    posterTheme: themeKey,
    primaryColor,
    secondaryColor,
    accentColor,
    topLine: cleanText(rawDesign?.topLine, fallbackDesign.topLine || "", 26),
    mainTitle: cleanText(rawDesign?.mainTitle, fallbackDesign.mainTitle || "VIRAL", 22),
    bottomLine: cleanText(rawDesign?.bottomLine, fallbackDesign.bottomLine || "", 30),
    sceneConcept: String(rawDesign?.sceneConcept || fallbackDesign.sceneConcept || "").trim(),
  };
}

export function buildMultiRefPosterPrompt({
  candidate,
  secondaryCandidate = null,
  design,
  themeSpec,
}) {
  const personA = candidate?.streamerName || "the streamer";
  const personB = secondaryCandidate?.streamerName || null;
  const peopleLine = personB
    ? `Two creators together: Reference Face Image 1 is ${personA}, and Reference Face Image 2 is ${personB}. Both people MUST appear prominently in the poster.`
    : `Main creator: Reference Face Image 1 is ${personA}. This exact person MUST be the star centered in the upper-middle two-thirds of the poster.`;

  const sceneConcept =
    design?.sceneConcept ||
    `${personA} in a high-budget thematic action/lifestyle pose matching the story`;

  return `Create a vertical 9:16 high-budget Hollywood/streamer entertainment poster photograph (NO text, NO letters, NO numbers, NO watermarks anywhere in the image).

SUBJECT LIKENESS & GENERATED BODY:
- ${peopleLine}
- STRICTLY PRESERVE the exact facial structure, eyes, hair, beard/hairline, skin tone, and expression of the person(s) in the attached Face Reference Image(s).
- DO NOT paste a rectangular screenshot, webcam box, desk monitor, or browser UI. Instead, GENERATE A BRAND-NEW FULL UPPER-BODY / 3/4 BODY POSE with bespoke clothing, accessories, and action props fitting this video concept:
  "${sceneConcept}"

STYLE, COMPOSITION & DYNAMIC COLOR MOOD:
- Follow the photoreal compositing quality, layered foreground/midground depth, rim lighting, and visual energy of the final attached Style Reference Poster Image (${themeSpec.worldHint}), WITHOUT copying the reference poster's people or any typography from it.
- Color grade & atmospheric lighting palette tailored to this video: primary highlight ${design.primaryColor}, backdrop mood ${design.secondaryColor}, subtle accent light ${design.accentColor}.
- Frame the face(s) in the top 15%–62% of the vertical canvas and leave cleaner, darker/moody depth across the lower-middle third (y = 58%–86%) so our 3D title graphics can be composited cleanly later.
- Strictly ZERO text, words, letters, signatures, or social icons inside the generated image.`;
}
