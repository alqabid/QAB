export const POSTER_THEMES = {
  "dark-doc-top": {
    key: "dark-doc-top",
    refFile: "dark-doc-top.jpg",
    worldFile: "dark-doc-top.jpg",
    defaultColors: {
      primaryColor: "#95F61A",
      secondaryColor: "#050608",
      accentColor: "#FACC15",
    },
    worldHint:
      "dark moody documentary studio with pitch-black vignette, soft central radial spotlight, drifting volumetric haze, subtle gold dust, and shadowed studio props",
  },
  "dark-doc-bottom": {
    key: "dark-doc-bottom",
    refFile: "dark-doc-bottom.jpg",
    worldFile: "dark-doc-bottom.jpg",
    defaultColors: {
      primaryColor: "#FACC15",
      secondaryColor: "#050507",
      accentColor: "#EF1A1A",
    },
    worldHint:
      "dark investigative documentary collage with cold teal shadow on the upper-left, dark charcoal/crimson halftone texture on the upper-right separated by a torn-paper edge, and pure pitch-black lower third",
  },
  "video-frame-3d-blue": {
    key: "video-frame-3d-blue",
    refFile: "cyber-tall-blue.jpg",
    worldFile: "cyber-tall-blue.jpg",
    defaultColors: {
      primaryColor: "#00E5FF",
      secondaryColor: "#1D4ED8",
      accentColor: "#38BDF8",
    },
    worldHint:
      "crisp full-frame video screenshot with subtle cool sapphire contrast and 3D extruded electric-blue metallic typography",
  },
  "mafiathon-vintage": {
    key: "mafiathon-vintage",
    refFile: "mafiathon-vintage.jpg",
    worldFile: "mafiathon-vintage.jpg",
    defaultColors: {
      primaryColor: "#FFD447",
      secondaryColor: "#2C241B",
      accentColor: "#F6EFE2",
    },
    worldHint:
      "vintage warm golden-hour Los Angeles editorial art-print poster with cream outer margin, palm silhouettes, downtown skyscrapers, retro beige CRT monitors in sunlit grass, and subtle analog film grain",
  },
  "sunset-3d-gold": {
    key: "sunset-3d-gold",
    refFile: "sunset-3d-gold.jpg",
    worldFile: "sunset-3d-gold.jpg",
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
    worldFile: "cyber-tall-blue.jpg",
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
    worldFile: "chrome-gold-collab.jpg",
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
    worldFile: "blockbuster-impact.jpg",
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
    worldFile: "studio-magazine-hdr.jpg",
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
    refFile: "mafiathon-vintage.jpg",
    worldFile: "cyber-tall-blue.jpg",
    defaultColors: {
      primaryColor: "#FFD447",
      secondaryColor: "#1E3A8A",
      accentColor: "#FFFFFF",
    },
    worldHint:
      "high-budget theatrical duo face-off in a dramatic sunlit/moonlit cityscape matching the editorial poster craft",
  },
};

const STANDARD_CLIP_THEMES = [
  "dark-doc-top",
  "dark-doc-bottom",
  "video-frame-3d-blue",
];

const COMPARISON_DUO_THEMES = [
  "dark-doc-bottom",
  "dark-doc-top",
];

export function resolvePosterTheme(themeKey, format = "clip", projectId = "") {
  if (themeKey && POSTER_THEMES[themeKey]) {
    return POSTER_THEMES[themeKey];
  }
  let hash = 0;
  for (let i = 0; i < projectId.length; i++) {
    hash = (hash * 31 + projectId.charCodeAt(i)) >>> 0;
  }
  if (format === "news") {
    return POSTER_THEMES["dark-doc-bottom"];
  }
  if (format === "comparison") {
    return POSTER_THEMES[COMPARISON_DUO_THEMES[hash % COMPARISON_DUO_THEMES.length]];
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
      : fallbackDesign.posterTheme || "dark-doc-top";
  const themeSpec = POSTER_THEMES[themeKey] || POSTER_THEMES["dark-doc-top"];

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

  if (design?.posterTheme === "dark-doc-top" || design?.posterTheme === "dark-doc-bottom") {
    const isTop = design.posterTheme === "dark-doc-top";
    const peopleText = personB
      ? `Two creators posed cleanly shoulder-to-shoulder: Reference Face Image 1 is ${personA} (left) and Reference Face Image 2 is ${personB} (right).`
      : `Main creator: Reference Face Image 1 is ${personA}, posed heroically from the chest/waist up with high-contrast dramatic studio rim lighting.`;
    const sceneConcept =
      design?.sceneConcept ||
      `${personA}${personB ? ` and ${personB}` : ""} in a dark moody documentary studio`;
    return `Create a vertical 9:16 high-CTR dark documentary YouTube Shorts thumbnail photograph (ZERO text, ZERO letters, ZERO numbers, ZERO watermarks anywhere).

SUBJECT LIKENESS & STUDIO POSE:
- ${peopleText}
- STRICTLY PRESERVE exact facial features, eyes, hairline/hair, beard, skin tone, and expression of Reference Face Image(s).
- DO NOT paste a rectangular webcam screenshot. Generate a crisp dark-toned studio outfit and expressive pose matching: "${sceneConcept}".

DARK DOCUMENTARY WORLD & FRAMING:
- ${themeSpec.worldHint}.
- ${
      isTop
        ? "Frame the subject in the lower 62% of the canvas (head between y = 38% and y = 62%) and leave deep pitch-black space in the top 36% for bold headline + brush-stroke graphics."
        : "Frame the subject in the upper-middle 62% of the canvas (y = 10% to y = 68%) fading smoothly into pure pitch-black across y = 66%–100% for bottom red/yellow headline graphics."
    }
- Strictly ZERO text, words, letters, signatures, or logos inside the generated image.`;
  }

  if (design?.posterTheme === "mafiathon-vintage") {
    const peopleText = personB
      ? `Two creators posed shoulder-to-shoulder cleanly: Reference Face Image 1 is ${personA} (left) and Reference Face Image 2 is ${personB} (right), both cleanly blended without any dividing seam.`
      : `Main creator: Reference Face Image 1 is ${personA}, posed heroically from the chest/waist up in the center-upper two-thirds.`;
    const sceneConcept =
      design?.sceneConcept ||
      `${personA}${personB ? ` and ${personB}` : ""} in stylish vintage streetwear bathed in warm Los Angeles golden-hour sunlight`;
    return `Create a vertical 9:16 vintage 35mm editorial music/entertainment poster photograph (ZERO text, ZERO letters, ZERO numbers, ZERO watermarks anywhere).

SUBJECT LIKENESS & EDITORIAL POSE:
- ${peopleText}
- STRICTLY PRESERVE exact facial features, eyes, hairline/hair, beard, skin tone, and expression of Reference Face Image(s).
- DO NOT paste a rectangular webcam screenshot. Generate natural upper-body wardrobe and expressive poses matching: "${sceneConcept}".

WORLD & COLOR MOOD:
- Warm golden-hour Los Angeles sunset atmosphere (${themeSpec.worldHint}) with subtle 35mm analog film grain, warm golden rim highlights on hair and shoulders, and open lower-middle foreground so chunky yellow 3D lettering overlays cleanly.
- Strictly ZERO text, words, letters, signatures, or logos inside the generated image.`;
  }

  if (personB) {
    const sceneConcept =
      design?.sceneConcept ||
      `${personA} and ${personB} side-by-side shoulder-to-shoulder inside a dramatic cityscape`;
    return `Create a vertical 9:16 high-budget theatrical entertainment duo poster photograph (ZERO text, ZERO letters, ZERO numbers, ZERO watermarks anywhere).

DUO LIKENESS & SEAMLESS EDITORIAL POSES:
- Reference Face Image 1 is ${personA} (left) and Reference Face Image 2 is ${personB} (right). STRICTLY PRESERVE both exact faces, eyes, hair, beards, skin tones, and expressions.
- Pose BOTH creators seamlessly shoulder-to-shoulder in the SAME unified photographic world (NO harsh vertical split line, NO rectangular webcam boxes). Generate bespoke designer streetwear or themed outfits matching: "${sceneConcept}".

STYLE & FRAMING:
- Match the craft and atmospheric rim lighting of ${themeSpec.worldHint}.
- Keep both faces framed cleanly between y = 16% and y = 60% and leave darker/moody depth across y = 62%–86% for 3D title graphics.
- Strictly ZERO text, letters, watermarks, or icons generated inside the image.`;
  }

  const sceneConcept =
    design?.sceneConcept ||
    `${personA} in a high-budget thematic action/lifestyle pose matching the story`;
  const gameName = String(candidate?.gameName || "").trim();
  const gameInstruction = gameName
    ? `\n- GAMING SCENE REQUIREMENT: ${personA} is playing "${gameName}". Show ${personA}'s exact real face reacting intensely while his newly generated upper body holds a sleek gaming controller / gamepad, facing and immersed in the unmistakable world, characters, vehicles, and lighting of "${gameName}".`
    : "";

  return `Create a vertical 9:16 high-budget Hollywood/streamer entertainment poster photograph (NO text, NO letters, NO numbers, NO watermarks anywhere in the image).

SUBJECT LIKENESS & GENERATED BODY:
- Main creator: Reference Face Image 1 is ${personA}. This exact person MUST be the star centered in the upper-middle two-thirds of the poster.
- STRICTLY PRESERVE the exact facial structure, eyes, hair, beard/hairline, skin tone, and expression of the person(s) in the attached Face Reference Image(s).
- DO NOT paste a rectangular screenshot, webcam box, desk monitor, or browser UI. Instead, GENERATE A BRAND-NEW FULL UPPER-BODY / 3/4 BODY POSE with bespoke clothing, accessories, and action props fitting this video concept:
  "${sceneConcept}"${gameInstruction}

STYLE, COMPOSITION & DYNAMIC COLOR MOOD:
- Follow the photoreal compositing quality, layered foreground/midground depth, rim lighting, and visual energy of the final attached Style Reference Poster Image (${themeSpec.worldHint}), WITHOUT copying the reference poster's people or any typography from it.
- Color grade & atmospheric lighting palette tailored to this video: primary highlight ${design.primaryColor}, backdrop mood ${design.secondaryColor}, subtle accent light ${design.accentColor}.
- Frame the face(s) in the top 15%–62% of the vertical canvas and leave cleaner, darker/moody depth across the lower-middle third (y = 58%–86%) so our 3D title graphics can be composited cleanly later.
- Strictly ZERO text, words, letters, signatures, or social icons inside the generated image.`;
}
