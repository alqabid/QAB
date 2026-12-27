/**
 * Motion Graphics Scene Planner (Vox / Johnny Harris / MagnatesMedia style).
 * Automatically upgrades documentary beats into data-rich, content-aware
 * Remotion motion-graphics scenes powered by @remotion/paths, @remotion/shapes,
 * and @remotion/noise — with zero external costs and zero repeating layouts.
 */

export const MOTION_GRAPHICS_LAYOUTS = [
  "motion-chart",
  "motion-collage",
  "motion-map-network",
  "motion-split-compare",
  "motion-kinetic-headlines",
  "motion-process-flow",
];

// Normalized 1920x1080 coordinates + real [lon, lat] for d3-geo Vintage Dossier Brass Globe
const WORLD_LOCATION_COORDS = [
  { re: /\b(new york|nyc|manhattan|wall street|brooklyn)\b/i, name: "NEW YORK", x: 510, y: 405, lon: -74.0, lat: 40.7 },
  { re: /\b(washington|d\.c\.|white house|pentagon|capitol)\b/i, name: "WASHINGTON DC", x: 485, y: 425, lon: -77.0, lat: 38.9 },
  { re: /\b(los angeles|hollywood|california|san francisco|silicon valley|la)\b/i, name: "CALIFORNIA", x: 270, y: 420, lon: -119.4, lat: 36.7 },
  { re: /\b(miami|florida)\b/i, name: "MIAMI", x: 480, y: 490, lon: -80.2, lat: 25.8 },
  { re: /\b(texas|houston|dallas|austin)\b/i, name: "TEXAS", x: 375, y: 470, lon: -97.7, lat: 30.3 },
  { re: /\b(chicago|illinois)\b/i, name: "CHICAGO", x: 430, y: 395, lon: -87.6, lat: 41.9 },
  { re: /\b(canada|toronto|vancouver|montreal)\b/i, name: "CANADA", x: 420, y: 295, lon: -79.4, lat: 43.7 },
  { re: /\b(mexico|mexico city)\b/i, name: "MEXICO", x: 335, y: 505, lon: -99.1, lat: 19.4 },
  { re: /\b(brazil|rio|sao paulo)\b/i, name: "BRAZIL", x: 585, y: 695, lon: -46.6, lat: -23.5 },
  { re: /\b(argentina|buenos aires)\b/i, name: "ARGENTINA", x: 545, y: 815, lon: -58.4, lat: -34.6 },
  { re: /\b(falklands?|malvinas|stanley)\b/i, name: "FALKLANDS", x: 555, y: 870, lon: -59.3, lat: -51.7 },
  { re: /\b(united states|u\.s\.a\.?|usa|america|american)\b/i, name: "USA", x: 395, y: 415, lon: -98.5, lat: 39.8 },
  { re: /\b(london|britain|uk|united kingdom|england)\b/i, name: "LONDON", x: 905, y: 325, lon: -0.1, lat: 51.5 },
  { re: /\b(paris|france|french)\b/i, name: "PARIS", x: 930, y: 360, lon: 2.35, lat: 48.86 },
  { re: /\b(berlin|germany|german)\b/i, name: "GERMANY", x: 970, y: 330, lon: 13.4, lat: 52.5 },
  { re: /\b(rome|italy|italian)\b/i, name: "ITALY", x: 975, y: 395, lon: 12.5, lat: 41.9 },
  { re: /\b(spain|madrid|barcelona)\b/i, name: "SPAIN", x: 890, y: 395, lon: -3.7, lat: 40.4 },
  { re: /\b(russia|moscow|kremlin)\b/i, name: "MOSCOW", x: 1120, y: 280, lon: 37.6, lat: 55.8 },
  { re: /\b(ukraine|kyiv)\b/i, name: "UKRAINE", x: 1055, y: 330, lon: 30.5, lat: 50.4 },
  { re: /\b(nigeria|lagos|abuja|port harcourt)\b/i, name: "LAGOS", x: 945, y: 555, lon: 3.38, lat: 6.52 },
  { re: /\b(south africa|johannesburg|cape town|pretoria)\b/i, name: "SOUTH AFRICA", x: 1005, y: 765, lon: 28.0, lat: -26.2 },
  { re: /\b(egypt|cairo)\b/i, name: "CAIRO", x: 1055, y: 485, lon: 31.2, lat: 30.0 },
  { re: /\b(kenya|nairobi)\b/i, name: "NAIROBI", x: 1085, y: 605, lon: 36.8, lat: -1.3 },
  { re: /\b(ghana|accra)\b/i, name: "ACCRA", x: 910, y: 560, lon: -0.19, lat: 5.6 },
  { re: /\b(africa|african)\b/i, name: "AFRICA", x: 1000, y: 585, lon: 21.0, lat: 2.0 },
  { re: /\b(dubai|uae|abu dhabi)\b/i, name: "DUBAI", x: 1170, y: 475, lon: 55.3, lat: 25.2 },
  { re: /\b(saudi|riyadh)\b/i, name: "SAUDI ARABIA", x: 1130, y: 495, lon: 46.7, lat: 24.7 },
  { re: /\b(israel|tel aviv|jerusalem)\b/i, name: "ISRAEL", x: 1080, y: 455, lon: 35.2, lat: 31.8 },
  { re: /\b(india|mumbai|delhi|bollywood)\b/i, name: "INDIA", x: 1295, y: 495, lon: 77.2, lat: 28.6 },
  { re: /\b(china|beijing|shanghai|hong kong)\b/i, name: "CHINA", x: 1410, y: 420, lon: 116.4, lat: 39.9 },
  { re: /\b(japan|tokyo|osaka)\b/i, name: "TOKYO", x: 1555, y: 420, lon: 139.7, lat: 35.7 },
  { re: /\b(korea|seoul)\b/i, name: "SEOUL", x: 1495, y: 410, lon: 127.0, lat: 37.5 },
  { re: /\b(singapore)\b/i, name: "SINGAPORE", x: 1395, y: 575, lon: 103.8, lat: 1.35 },
  { re: /\b(taiwan|taipei)\b/i, name: "TAIWAN", x: 1470, y: 475, lon: 121.5, lat: 25.0 },
  { re: /\b(australia|sydney|melbourne)\b/i, name: "AUSTRALIA", x: 1585, y: 745, lon: 151.2, lat: -33.9 },
  { re: /\b(europe|european)\b/i, name: "EUROPE", x: 960, y: 345, lon: 10.0, lat: 50.0 },
];

export function extractLocationsFromText(text = "") {
  const src = String(text || "");
  if (!src) return [];
  const found = [];
  const seen = new Set();
  for (const loc of WORLD_LOCATION_COORDS) {
    if (loc.re.test(src) && !seen.has(loc.name)) {
      seen.add(loc.name);
      found.push({
        name: loc.name,
        x: loc.x,
        y: loc.y,
        lon: loc.lon,
        lat: loc.lat,
        active: found.length === 0,
      });
    }
    if (found.length >= 4) break;
  }
  return found;
}

export function extractChartDataFromText(narration = "", statValue = "", chapterEra = "") {
  const src = `${narration} ${statValue}`;
  const rawNums = [];
  const matches = src.matchAll(/(?:\$|€|£)?(\d[\d,]*(?:\.\d+)?)\s?(trillion|billion|million|thousand|%|percent|[TBMK])?/gi);
  for (const m of matches) {
    const val = Number(m[1].replace(/,/g, ""));
    if (!Number.isFinite(val) || val <= 0) continue;
    // Skip calendar years unless nothing else exists
    if (val >= 1900 && val <= 2099 && !m[2]) continue;
    const suffix = (m[2] || "").toLowerCase();
    let scaled = val;
    let disp = `${m[1]}${m[2] ? m[2].replace(/trillion/i, "T").replace(/billion/i, "B").replace(/million/i, "M").replace(/thousand/i, "K").replace(/percent/i, "%") : ""}`;
    if (suffix === "trillion" || suffix === "t") scaled = val * 1000;
    else if (suffix === "billion" || suffix === "b") scaled = val * 100;
    else if (suffix === "million" || suffix === "m") scaled = val * 10;
    rawNums.push({ value: Math.round(scaled * 10) / 10, display: disp.slice(0, 10) });
    if (rawNums.length >= 4) break;
  }

  if (rawNums.length >= 3) {
    return rawNums.map((n, i) => ({
      label: i === 0 ? chapterEra || "START" : i === rawNums.length - 1 ? "NOW" : `STEP ${i + 1}`,
      value: n.value,
      display: n.display,
    }));
  }

  const peak = rawNums[0]?.value || 100;
  const peakDisp = rawNums[0]?.display || statValue || "100";
  return [
    { label: chapterEra || "EARLY", value: Math.round(peak * 0.22), display: String(Math.round(peak * 0.22)) },
    { label: "RISE", value: Math.round(peak * 0.48), display: String(Math.round(peak * 0.48)) },
    { label: "SHIFT", value: Math.round(peak * 0.74), display: String(Math.round(peak * 0.74)) },
    { label: "PEAK", value: Math.round(peak), display: peakDisp },
  ];
}

export function extractComparisonFromText(text = "") {
  const src = String(text || "");
  const pctMatch = src.match(/(\d{1,3})\s*(?:%|percent)/i);
  if (pctMatch) {
    const a = Math.max(5, Math.min(95, Number(pctMatch[1]) || 65));
    const b = Math.max(5, 100 - a);
    return {
      compareLeft: { label: "SHARE", value: `${a}%`, percent: a / 100 },
      compareRight: { label: "REMAINING", value: `${b}%`, percent: b / 100 },
    };
  }
  const vsMatch = src.match(/\b([A-Za-z0-9 &]{2,18})\s+(?:vs\.?|versus|against|overtook)\s+([A-Za-z0-9 &]{2,18})/i);
  if (vsMatch) {
    return {
      compareLeft: { label: vsMatch[1].trim().toUpperCase().slice(0, 16), value: "42%", percent: 0.42 },
      compareRight: { label: vsMatch[2].trim().toUpperCase().slice(0, 16), value: "58%", percent: 0.58 },
    };
  }
  return {
    compareLeft: { label: "BEFORE", value: "28%", percent: 0.28 },
    compareRight: { label: "AFTER", value: "72%", percent: 0.72 },
  };
}

export function extractFlowStepsFromText(text = "", chapterTitle = "") {
  const sentences = String(text || "")
    .split(/[.!?]+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 16);

  if (sentences.length >= 3) {
    return sentences.slice(0, 3).map((s, idx) => {
      const words = s.split(/\s+/);
      return {
        step: String(idx + 1).padStart(2, "0"),
        title: words.slice(0, 4).join(" "),
        detail: words.slice(4, 14).join(" ") || s.slice(0, 62),
      };
    });
  }

  const words = String(text || chapterTitle || "The story unfolded fast").split(/\s+/).filter(Boolean);
  const third = Math.max(3, Math.ceil(words.length / 3));
  return [
    { step: "01", title: "Context", detail: words.slice(0, third).join(" ").slice(0, 64) },
    { step: "02", title: "Turning Point", detail: words.slice(third, third * 2).join(" ").slice(0, 64) || "Momentum shifts sharply." },
    { step: "03", title: "Outcome", detail: words.slice(third * 2).join(" ").slice(0, 64) || "Sets up the next chapter." },
  ];
}

function collectBeatPhotos(beat, localImages = []) {
  const photos = [];
  const seen = new Set();
  const push = (src) => {
    if (src && !seen.has(src)) {
      seen.add(src);
      photos.push(src);
    }
  };
  push(beat?.bgImageSrc);
  for (const cue of beat?.visualCues || []) {
    if (cue?.kind === "photo") push(cue.src);
  }
  for (const im of localImages || []) {
    push(im?.relPath);
    if (photos.length >= 3) break;
  }
  return photos.slice(0, 3);
}

function pickMotionLayoutForBeat(beat, idx, lastMotionLayout, photos) {
  const hay = `${beat?.narration || ""} ${beat?.onScreenTitle || ""}`;
  const locs = extractLocationsFromText(hay);

  let candidate = "";
  if (/\b(vs\.?|versus|compared|before and after|overtook|split|gap|minority|majority)\b/i.test(hay)) {
    candidate = "motion-split-compare";
  } else if (locs.length >= 2) {
    candidate = "motion-map-network";
  } else if (/(\$\d|\d+\s?(?:%|percent|million|billion|trillion))/i.test(hay) || beat?.statValue) {
    candidate = "motion-chart";
  } else if (photos.length >= 2 && idx % 2 === 1) {
    candidate = "motion-collage";
  } else if (/\b(report|headline|article|court|memo|said|announced|revealed|investigation|press)\b/i.test(hay)) {
    candidate = "motion-kinetic-headlines";
  } else {
    candidate = "motion-process-flow";
  }

  if (candidate === lastMotionLayout) {
    const fallbackOrder = [
      "motion-collage",
      "motion-kinetic-headlines",
      "motion-process-flow",
      "motion-chart",
      "motion-split-compare",
      "motion-map-network",
    ];
    candidate = fallbackOrder.find((id) => id !== lastMotionLayout) || "motion-process-flow";
  }
  return candidate;
}

function buildMotionDataForLayout(layout, beat, localImages = [], research = {}) {
  const narration = String(beat?.narration || "");
  const title = String(beat?.onScreenTitle || beat?.chapterTitle || "");
  const photos = collectBeatPhotos(beat, localImages);

  if (layout === "motion-chart") {
    return {
      chartPoints: extractChartDataFromText(narration, beat?.statValue || "", beat?.chapterEra || ""),
      chartUnit: beat?.statLabel || "TREND",
    };
  }
  if (layout === "motion-map-network") {
    const locs = extractLocationsFromText(`${narration} ${title} ${research?.summary || ""}`);
    const nodes =
      locs.length >= 2
        ? locs
        : [
            { name: locs[0]?.name || "ORIGIN", x: locs[0]?.x || 510, y: locs[0]?.y || 405, active: true },
            { name: "GLOBAL", x: 1180, y: 420, active: false },
          ];
    return { mapNodes: nodes };
  }
  if (layout === "motion-split-compare") {
    return extractComparisonFromText(`${title} ${narration}`);
  }
  if (layout === "motion-collage") {
    return { collagePhotos: photos };
  }
  if (layout === "motion-kinetic-headlines") {
    return {
      highlightPhrase: beat?.highlightText || title || narration.slice(0, 88),
      pressSource: beat?.citationLabel || "VERIFIED RECORD",
    };
  }
  return {
    flowSteps: extractFlowStepsFromText(narration, title),
  };
}

export const CINEMA_TRANSITIONS = [
  "whip-pan",
  "crash-zoom-burn",
  "rack-focus",
  "shutter-snap",
  "fade",
];

/**
 * Picks a cinema film transition based on narrative intent between two beats.
 * Avoids repetitive consecutive transitions so pacing feels intentionally directed.
 */
export function chooseBeatTransition(prevBeat = null, nextBeat = null, beatIndex = 0, lastTransition = "") {
  const nextText = `${nextBeat?.onScreenTitle || ""} ${nextBeat?.chapterTitle || ""} ${nextBeat?.narration || ""}`;
  const prevText = `${prevBeat?.narration || ""}`;
  const nextLayout = String(nextBeat?.layout || "");
  const prevLayout = String(prevBeat?.layout || "");

  let picked = "";
  if (nextLayout === "black-breath" || prevLayout === "black-breath" || /\b(silence|quiet|reflect|remember|legacy|passed away|peace|calm)\b/i.test(nextText)) {
    picked = "rack-focus";
  } else if (/\b(but|however|sudden(?:ly)?|crash(?:ed)?|explod(?:ed|es)|shock(?:ed|ing)|collapse(?:d)?|betray(?:ed|al)?|twist|overnight|turned out)\b/i.test(nextText)) {
    picked = "crash-zoom-burn";
  } else if (
    nextLayout === "motion-kinetic-headlines" ||
    nextLayout === "paper-dossier" ||
    nextLayout === "quote-spotlight" ||
    /\b(quote|headline|press|report|memo|court|document|letter|newspaper|filed|testified|archive)\b/i.test(nextText)
  ) {
    picked = "shutter-snap";
  } else if (
    nextLayout === "motion-map-network" ||
    nextLayout === "timeline-arc" ||
    prevLayout === "motion-map-network" ||
    /\b(journey|flight|route|across|border|ocean|globe|timeline|century|decade|miles|moved from)\b/i.test(`${prevText} ${nextText}`)
  ) {
    picked = "whip-pan";
  } else if (/\b(reveal(?:ed|s)?|secret)\b/i.test(nextText)) {
    picked = "crash-zoom-burn";
  } else {
    const cycle = ["whip-pan", "shutter-snap", "rack-focus", "crash-zoom-burn"];
    picked = cycle[Math.abs(Number(beatIndex) || 0) % cycle.length];
  }

  if (picked === lastTransition) {
    const fallbacks = ["whip-pan", "shutter-snap", "crash-zoom-burn", "rack-focus"];
    picked = fallbacks.find((t) => t !== lastTransition) || "whip-pan";
  }
  return picked;
}

/**
 * Enriches beats with motion-graphics scenes, data payloads, and narrative-intent film transitions.
 * - `motion-graphics` & animated styles upgrade ~60% of eligible beats.
 * - `cinematic-hybrid` upgrades ~30% of eligible beats.
 * - `noir-chronicle` stays selective (~18%).
 * Never overrides `music-moment` or `black-breath`, and never repeats identical `motion-*` layouts back-to-back.
 */
export function planMotionGraphicsForBeats(
  beats = [],
  { visualStyle = "cinematic-hybrid", localImages = [], research = {} } = {}
) {
  if (!Array.isArray(beats) || beats.length === 0) return [];
  const style = String(visualStyle || "cinematic-hybrid").toLowerCase();
  const isHeavyMotion =
    style === "motion-graphics" ||
    style === "vintage-dossier" ||
    style === "animated-explainer" ||
    style === "tech-blueprint" ||
    style === "kinetic-editorial" ||
    style === "stylized-cartoon";

  let lastMotionLayout = "";
  let lastTransition = "";

  const enriched = beats.map((beat, idx) => {
    const curLayout = String(beat?.layout || "narrative-flow");
    if (curLayout === "music-moment" || curLayout === "black-breath") {
      return beat;
    }

    // Already assigned a motion-* layout -> populate its motionData
    if (MOTION_GRAPHICS_LAYOUTS.includes(curLayout)) {
      lastMotionLayout = curLayout;
      return {
        ...beat,
        motionData: beat.motionData || buildMotionDataForLayout(curLayout, beat, localImages, research),
      };
    }

    const shouldUpgrade =
      style === "vintage-dossier"
        ? idx % 4 !== 3 // 75% Vintage Dossier desk scenes
        : isHeavyMotion
          ? idx % 5 !== 1 && idx % 5 !== 4 // 60% motion graphics scenes
          : style === "noir-chronicle"
            ? idx % 5 === 2
            : idx % 3 === 1; // ~33% on cinematic-hybrid

    if (!shouldUpgrade) return beat;

    const photos = collectBeatPhotos(beat, localImages);
    const chosen = pickMotionLayoutForBeat(beat, idx, lastMotionLayout, photos);
    lastMotionLayout = chosen;

    return {
      ...beat,
      layout: chosen,
      motionData: buildMotionDataForLayout(chosen, beat, localImages, research),
    };
  });

  return enriched.map((beat, idx) => {
    if (beat?.transitionIn && CINEMA_TRANSITIONS.includes(beat.transitionIn)) {
      lastTransition = beat.transitionIn;
      return beat;
    }
    const chosenTransition = chooseBeatTransition(idx > 0 ? enriched[idx - 1] : null, beat, idx, lastTransition);
    lastTransition = chosenTransition;
    return {
      ...beat,
      transitionIn: chosenTransition,
    };
  });
}
