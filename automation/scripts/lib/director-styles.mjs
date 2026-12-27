/**
 * Director Visual & Animation Style Library (zero-cost architectural patterns
 * inspired by HyperFrames, Lemo-Opuscar, OpenMotion, Video-Shotcraft, and Rea-Video).
 *
 * Each preset coordinates Remotion procedural stages, typography accents,
 * shot-mix cadence, and motion recipes so videos never look repetitive.
 */

export const DIRECTOR_VISUAL_STYLES = {
  "motion-graphics": {
    id: "motion-graphics",
    label: "Motion Graphics Pro (Vox / Johnny Harris)",
    shortLabel: "Motion Pro",
    description: "Animated SVG charts, 3D photo collages, vector maps, press highlights, and explainer flows.",
    animatedFocus: true,
    accentHex: "#FACC15",
    secondaryHex: "#38BDF8",
    surfaceHex: "#070D17",
    gridOpacity: 0.2,
    prefersAiVideo: true,
    stageVariant: "orbit-grid",
    recommendedCategories: ["explainer", "business", "finance", "tech", "world", "history", "science"],
    recipeCycle: ["kinetic-stat-burst", "timeline-chronicle", "split-evidence-desk", "spotlight-quote-card"],
  },
  "vintage-dossier": {
    id: "vintage-dossier",
    label: "Vintage Dossier PRO (Brass Globe + Split-Flap Desk)",
    shortLabel: "Dossier PRO",
    description: "Physical mahogany desk, brass d3-geo globe, split-flap calendar, red-string evidence cards, and engraved dioramas.",
    animatedFocus: true,
    accentHex: "#B8262B",
    secondaryHex: "#C9A35A",
    surfaceHex: "#15120F",
    gridOpacity: 0.08,
    prefersAiVideo: false,
    stageVariant: "vintage-dossier",
    recommendedCategories: ["history", "war", "mystery", "crime", "investigation", "biography", "empire"],
    recipeCycle: ["timeline-chronicle", "split-evidence-desk", "spotlight-quote-card", "kinetic-stat-burst"],
  },
  "cinematic-hybrid": {
    id: "cinematic-hybrid",
    label: "Cinematic Hybrid",
    shortLabel: "Hybrid",
    description: "Balances live footage, archival stills, and clean kinetic motion callouts.",
    animatedFocus: false,
    accentHex: "#EF4444",
    secondaryHex: "#F59E0B",
    surfaceHex: "#080B12",
    gridOpacity: 0.08,
    prefersAiVideo: true,
    stageVariant: "editorial",
    recommendedCategories: ["world", "entertainment", "sports", "culture"],
    recipeCycle: ["none", "kinetic-stat-burst", "split-evidence-desk", "timeline-chronicle", "spotlight-quote-card"],
  },
  "animated-explainer": {
    id: "animated-explainer",
    label: "Animated Explainer",
    shortLabel: "Animated",
    description: "Motion-graphics stage with procedural vectors, orbital rings, and kinetic data beats.",
    animatedFocus: true,
    accentHex: "#38BDF8",
    secondaryHex: "#818CF8",
    surfaceHex: "#07101F",
    gridOpacity: 0.22,
    prefersAiVideo: true,
    stageVariant: "orbit-grid",
    recommendedCategories: ["science", "finance", "economy", "explainer", "education"],
    recipeCycle: ["kinetic-stat-burst", "timeline-chronicle", "split-evidence-desk", "spotlight-quote-card"],
  },
  "kinetic-editorial": {
    id: "kinetic-editorial",
    label: "Kinetic Editorial",
    shortLabel: "Editorial",
    description: "High-pace Vox-style journalism with crisp rule lines, stat pops, and quote spotlights.",
    animatedFocus: true,
    accentHex: "#F97316",
    secondaryHex: "#FACC15",
    surfaceHex: "#0E0B0A",
    gridOpacity: 0.14,
    prefersAiVideo: false,
    stageVariant: "editorial-lines",
    recommendedCategories: ["politics", "business", "media", "trending"],
    recipeCycle: ["spotlight-quote-card", "kinetic-stat-burst", "split-evidence-desk", "timeline-chronicle"],
  },
  "tech-blueprint": {
    id: "tech-blueprint",
    label: "Tech Blueprint",
    shortLabel: "Blueprint",
    description: "Precision CAD grid, cyan telemetry rings, and schematic callouts for AI & hardware stories.",
    animatedFocus: true,
    accentHex: "#22D3EE",
    secondaryHex: "#10B981",
    surfaceHex: "#04111A",
    gridOpacity: 0.28,
    prefersAiVideo: true,
    stageVariant: "blueprint",
    recommendedCategories: ["tech", "ai", "crypto", "gaming", "space"],
    recipeCycle: ["kinetic-stat-burst", "split-evidence-desk", "timeline-chronicle", "kinetic-stat-burst"],
  },
  "noir-chronicle": {
    id: "noir-chronicle",
    label: "Noir Chronicle",
    shortLabel: "Noir",
    description: "Moody investigative cinema with stark amber/crimson highlights and slow dramatic pacing.",
    animatedFocus: false,
    accentHex: "#D97706",
    secondaryHex: "#DC2626",
    surfaceHex: "#060608",
    gridOpacity: 0.05,
    prefersAiVideo: true,
    stageVariant: "noir",
    recommendedCategories: ["crime", "mystery", "history", "investigation", "biography"],
    recipeCycle: ["split-evidence-desk", "spotlight-quote-card", "none", "timeline-chronicle"],
  },
  "stylized-cartoon": {
    id: "stylized-cartoon",
    label: "Stylized Pop Motion",
    shortLabel: "Pop Motion",
    description: "Bold comic-inspired color energy, halftone motion backdrops, and punchy stat bursts.",
    animatedFocus: true,
    accentHex: "#EC4899",
    secondaryHex: "#A855F7",
    surfaceHex: "#12081C",
    gridOpacity: 0.18,
    prefersAiVideo: false,
    stageVariant: "halftone-pop",
    recommendedCategories: ["entertainment", "music", "internet", "pop", "genz", "creators"],
    recipeCycle: ["kinetic-stat-burst", "spotlight-quote-card", "timeline-chronicle", "kinetic-stat-burst"],
  },
};

export const DIRECTOR_STYLE_IDS = Object.keys(DIRECTOR_VISUAL_STYLES);

/**
 * Returns a normalized style preset; defaults to `cinematic-hybrid`.
 */
export function getDirectorStylePreset(styleId = "cinematic-hybrid") {
  const key = String(styleId || "").trim().toLowerCase();
  return DIRECTOR_VISUAL_STYLES[key] || DIRECTOR_VISUAL_STYLES["cinematic-hybrid"];
}

/**
 * Automatically selects the strongest visual/animation style for a topic & category
 * while avoiding repeating `lastUsedStyle` back-to-back.
 */
export function pickBestDirectorStyle({ topic = "", category = "", lastUsedStyle = "" } = {}) {
  const hay = `${topic} ${category}`.toLowerCase();
  const candidates = [];

  if (/\b(ai|artificial intelligence|chip|gpu|nvidia|apple|openai|google|robot|quantum|space|nasa|spacex|rocket|crypto|bitcoin|software|cyber|hack|tech)\b/.test(hay)) {
    candidates.push("tech-blueprint", "motion-graphics", "animated-explainer", "cinematic-hybrid");
  } else if (/\b(history|historical|war|falklands|battle|revolution|empire|cold war|assassination|soviet|spy|espionage|colonial|treaty|dynasty|archive|classified|expedition|18\d{2}|19\d{2})\b/.test(hay)) {
    candidates.push("vintage-dossier", "noir-chronicle", "motion-graphics", "kinetic-editorial", "cinematic-hybrid");
  } else if (/\b(economy|inflation|bank|market|stock|billion|tariff|crash|money|finance|how .+ works|explained|science|climate|energy|health)\b/.test(hay)) {
    candidates.push("motion-graphics", "animated-explainer", "kinetic-editorial", "tech-blueprint");
  } else if (/\b(murder|mystery|scandal|fraud|heist|arrest|lawsuit|trial|secret|downfall|collapse|investigation|missing|mafia|conspiracy|biography)\b/.test(hay)) {
    candidates.push("noir-chronicle", "vintage-dossier", "motion-graphics", "kinetic-editorial", "cinematic-hybrid");
  } else if (/\b(music|rapper|album|streamer|tiktok|youtube|viral|meme|movie|gaming|esports|anime|celebrity|drama|pop|tour)\b/.test(hay)) {
    candidates.push("stylized-cartoon", "motion-graphics", "cinematic-hybrid", "kinetic-editorial");
  } else if (/\b(election|senate|president|policy|media|news|sport|nba|nfl|fifa|ufc|olympic|world cup|championship)\b/.test(hay)) {
    candidates.push("motion-graphics", "kinetic-editorial", "cinematic-hybrid", "animated-explainer");
  } else {
    candidates.push("motion-graphics", "cinematic-hybrid", "animated-explainer", "kinetic-editorial");
  }

  const prev = String(lastUsedStyle || "").trim().toLowerCase();
  const chosen = candidates.find((id) => id !== prev) || DIRECTOR_STYLE_IDS.find((id) => id !== prev) || "cinematic-hybrid";
  return chosen;
}

/**
 * Extracts a crisp headline stat/number (e.g. "$4.2B", "340%", "2026", "12M")
 * and short contextual label from a narration sentence for kinetic overlays.
 */
export function extractBeatStatMetric(text = "") {
  const clean = String(text || "").replace(/\s+/g, " ").trim();
  if (!clean) return null;

  const patterns = [
    // Currency / scale stats: $4.2 billion, €800M, £120 million
    /([$€£]\s?\d[\d,.]*\s?(?:trillion|billion|million|thousand|[TBMK]\+?))/i,
    // Percentages: 67%, 14.5 percent
    /(\d[\d,.]*\s?(?:%|percent))/i,
    // Magnitude counts: 40 million views, 12 billion users
    /(\b\d[\d,.]*\s?(?:trillion|billion|million|thousand)\s+[a-z]+)/i,
    // Compact multipliers: 10x, 3.5x
    /(\b\d+(?:\.\d+)?x\b)/i,
    // Standout year paired with action phrase
    /(\b(?:19|20)\d{2}\b)/,
  ];

  for (const re of patterns) {
    const m = clean.match(re);
    if (!m) continue;
    let statValue = m[1].trim();
    if (/\b(trillion|billion|million|thousand)\b/i.test(statValue)) {
      statValue = statValue
        .replace(/\s*trillion/i, "T")
        .replace(/\s*billion/i, "B")
        .replace(/\s*million/i, "M")
        .replace(/\s*thousand/i, "K");
      // Trim trailing noun when matched by magnitude pattern
      const parts = statValue.split(/\s+/);
      if (parts.length > 1 && /^[a-z]+$/i.test(parts[parts.length - 1])) {
        const unitLabel = parts.pop();
        statValue = parts.join(" ");
        return { statValue: statValue.slice(0, 14), statLabel: unitLabel.toUpperCase().slice(0, 32) };
      }
    }
    statValue = statValue.replace(/\s*percent/i, "%").replace(/\s+/g, " ").trim();
    const snippet = clean
      .replace(m[0], "")
      .replace(/^[,.:;\-\s]+|[,.:;\-\s]+$/g, "")
      .split(/\s+/)
      .slice(0, 6)
      .join(" ");
    return {
      statValue: statValue.slice(0, 14),
      statLabel: (snippet || "KEY DATA POINT").slice(0, 44),
    };
  }
  return null;
}

/**
 * Assigns non-repeating Video-Shotcraft motion recipes and extracted stats across beats,
 * balancing live footage vs animated graphic beats according to `visualStyle`.
 */
export function assignShotcraftRecipesToBeats(beats = [], { visualStyle = "cinematic-hybrid" } = {}) {
  if (!Array.isArray(beats) || beats.length === 0) return [];
  const preset = getDirectorStylePreset(visualStyle);
  const cycle = preset.recipeCycle?.length ? preset.recipeCycle : ["kinetic-stat-burst", "split-evidence-desk", "timeline-chronicle"];

  let lastRecipe = "";
  let cycleIdx = 0;

  return beats.map((beat, idx) => {
    const layout = String(beat?.layout || "narrative-flow");
    if (layout === "black-breath" || layout === "music-moment" || layout === "quote-spotlight") {
      return { ...beat, shotRecipe: beat.shotRecipe || "none" };
    }

    const extracted = !beat.statValue ? extractBeatStatMetric(beat.narration || beat.onScreenTitle || "") : null;
    const statValue = beat.statValue || extracted?.statValue || undefined;
    const statLabel = beat.statLabel || extracted?.statLabel || undefined;

    // On hybrid/noir styles, keep select opener/broll beats uncluttered to breathe like film
    const allowUnadorned = !preset.animatedFocus && idx % 3 === 1 && !beat.statValue;
    let shotRecipe = beat.shotRecipe || "";

    if (!shotRecipe) {
      if (allowUnadorned) {
        shotRecipe = "none";
      } else if (layout === "timeline-arc" || (Array.isArray(beat.timelineNodes) && beat.timelineNodes.length >= 2)) {
        shotRecipe = "timeline-chronicle";
      } else if (statValue && (layout === "impact-word" || idx % 2 === 0)) {
        shotRecipe = "kinetic-stat-burst";
      } else if (beat.quoteText || beat.highlightText?.length > 26) {
        shotRecipe = "spotlight-quote-card";
      } else {
        let pick = cycle[cycleIdx % cycle.length];
        cycleIdx++;
        if (pick === lastRecipe) {
          pick = cycle[cycleIdx % cycle.length];
          cycleIdx++;
        }
        shotRecipe = pick;
      }
    }

    if (shotRecipe !== "none") lastRecipe = shotRecipe;

    return {
      ...beat,
      shotRecipe,
      ...(statValue ? { statValue } : {}),
      ...(statLabel ? { statLabel } : {}),
    };
  });
}
