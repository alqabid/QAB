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
  "vs-1v1-boxing": {
    key: "vs-1v1-boxing",
    refFile: "blockbuster-action.jpg",
    defaultColors: {
      primaryColor: "#FF2D2D",
      secondaryColor: "#00B4FF",
      accentColor: "#FFD60A",
    },
    worldHint:
      "championship 1v1 boxing ring and packed arena face-off with crimson red corner lighting on the left and electric blue corner lighting on the right",
  },
};

const STANDARD_CLIP_THEMES = [
  "sunset-3d-gold",
  "cyber-tall-blue",
  "chrome-gold-collab",
  "blockbuster-impact",
  "studio-magazine-hdr",
];

export function resolvePosterTheme(themeKey, format = "clip", projectId = "") {
  if (themeKey && POSTER_THEMES[themeKey]) {
    return POSTER_THEMES[themeKey];
  }
  if (format === "news") {
    return POSTER_THEMES["blockbuster-impact"];
  }
  if (format === "comparison") {
    return POSTER_THEMES["vs-1v1-boxing"];
  }
  let hash = 0;
  for (let i = 0; i < projectId.length; i++) {
    hash = (hash * 31 + projectId.charCodeAt(i)) >>> 0;
  }
  return POSTER_THEMES[STANDARD_CLIP_THEMES[hash % STANDARD_CLIP_THEMES.length]];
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
    fighterA: cleanText(rawDesign?.fighterA, fallbackDesign.fighterA || "", 20),
    fighterB: cleanText(rawDesign?.fighterB, fallbackDesign.fighterB || "", 20),
    categoryBadge: cleanText(rawDesign?.categoryBadge, fallbackDesign.categoryBadge || "", 28),
    sceneConcept: String(rawDesign?.sceneConcept || fallbackDesign.sceneConcept || "").trim(),
  };
}

export function buildMultiRefPosterPrompt({
  candidate,
  secondaryCandidate = null,
  design,
  themeSpec,
}) {
  const personA = String(candidate?.streamerName || "the streamer").split(/\s+vs\s+/i)[0].trim();
  const personB = secondaryCandidate?.streamerName || null;

  if (design?.posterTheme === "vs-1v1-boxing" && personB) {
    const sceneConcept =
      design?.sceneConcept ||
      `${personA} and ${personB} facing off inside a packed championship boxing arena`;
    return `Create a vertical 9:16 high-budget PPV boxing / 1v1 showdown poster photograph (ZERO text, ZERO letters, ZERO numbers, ZERO watermarks anywhere inside the image).

1V1 BOXING FACE-OFF & GENERATED FIGHTER BODIES:
- LEFT FIGHTER (Red Corner): Reference Face Image 1 is ${personA}. STRICTLY PRESERVE their exact face, eyes, hairline/hair, beard, skin tone, and expression. Generate a brand-new muscular boxer/athlete upper body standing on the left half facing slightly toward center, wearing glossy RED boxing gloves raised in a fight guard and a sleek red/gold fight robe or athletic gear matching: "${sceneConcept}". Lit by dramatic crimson RED rim light from the left.
- RIGHT FIGHTER (Blue Corner): Reference Face Image 2 is ${personB}. STRICTLY PRESERVE their exact face, eyes, hairline/hair, beard, skin tone, and expression. Generate a brand-new muscular boxer/athlete upper body standing on the right half facing slightly toward center, wearing glossy ELECTRIC BLUE boxing gloves raised in a fight guard and a sleek blue/silver fight robe or athletic gear. Lit by dramatic ELECTRIC BLUE rim light from the right.
- DO NOT paste rectangular webcam boxes, stream overlays, or desk monitors. Blend both full upper-body fighters seamlessly into the same dramatic arena.

ARENA ATMOSPHERE & FRAMING:
- Packed championship boxing ring with stadium spotlights, subtle flying arena sparks down the center clash seam, smoky dramatic contrast matching the craftsmanship of the style reference image (${themeSpec.worldHint}).
- Keep both fighters' heads cleanly framed between y = 16% and y = 60% of the canvas, and keep the lower third (y = 66%–92%) dark and dramatic for 3D VS poster typography.
- Strictly ZERO text, letters, VS logos, watermarks, or icons generated inside the image.`;
  }

  const peopleLine = personB
    ? `Two creators together: Reference Face Image 1 is ${personA}, and Reference Face Image 2 is ${personB}. Both people MUST appear prominently in the poster.`
    : `Main creator: Reference Face Image 1 is ${personA}. This exact person MUST be the star centered in the upper-middle two-thirds of the poster.`;

  const sceneConcept =
    design?.sceneConcept ||
    `${personA} in a high-budget thematic action/lifestyle pose matching the story`;
  const gameName = String(candidate?.gameName || "").trim();
  const gameInstruction = gameName
    ? `\n- GAMING SCENE REQUIREMENT: ${personA} is playing "${gameName}". Show ${personA}'s exact real face reacting intensely while his newly generated upper body holds a sleek gaming controller / gamepad, facing and immersed in the unmistakable world, characters, vehicles, and lighting of "${gameName}".`
    : "";

  return `Create a vertical 9:16 high-budget Hollywood/streamer entertainment poster photograph (NO text, NO letters, NO numbers, NO watermarks anywhere in the image).

SUBJECT LIKENESS & GENERATED BODY:
- ${peopleLine}
- STRICTLY PRESERVE the exact facial structure, eyes, hair, beard/hairline, skin tone, and expression of the person(s) in the attached Face Reference Image(s).
- DO NOT paste a rectangular screenshot, webcam box, desk monitor, or browser UI. Instead, GENERATE A BRAND-NEW FULL UPPER-BODY / 3/4 BODY POSE with bespoke clothing, accessories, and action props fitting this video concept:
  "${sceneConcept}"${gameInstruction}

STYLE, COMPOSITION & DYNAMIC COLOR MOOD:
- Follow the photoreal compositing quality, layered foreground/midground depth, rim lighting, and visual energy of the final attached Style Reference Poster Image (${themeSpec.worldHint}), WITHOUT copying the reference poster's people or any typography from it.
- Color grade & atmospheric lighting palette tailored to this video: primary highlight ${design.primaryColor}, backdrop mood ${design.secondaryColor}, subtle accent light ${design.accentColor}.
- Frame the face(s) in the top 15%–62% of the vertical canvas and leave cleaner, darker/moody depth across the lower-middle third (y = 58%–86%) so our 3D title graphics can be composited cleanly later.
- Strictly ZERO text, words, letters, signatures, or social icons inside the generated image.`;
}
