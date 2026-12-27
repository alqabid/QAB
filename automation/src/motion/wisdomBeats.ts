// Speech-driven visual beat planner for Wisdom Studio (pure TypeScript, zero circular imports).
// Ensures ShortMotionGraphics.tsx and DossierDeskScenes.tsx NEVER show fake dates, fake globes,
// or repeating static titles: every visual beat mirrors what the speaker is ACTUALLY saying.
import type { CaptionPage, WisdomVisualBeat, WisdomVisualBeatKind } from "../types";

const STOPWORDS = new Set([
  "the", "and", "that", "this", "with", "from", "have", "your", "you", "they",
  "them", "their", "what", "when", "where", "which", "will", "would", "could",
  "should", "into", "about", "just", "like", "know", "make", "than", "then",
  "also", "been", "were", "because", "there", "here", "more", "some", "very",
  "really", "going", "gonna", "want", "dont", "cant", "wont", "its", "are",
  "for", "not", "but", "all", "can", "get", "one", "out", "who", "how", "why",
  "our", "his", "her", "him", "she", "had", "has", "did", "was", "too", "let",
  "say", "said", "does", "done", "own", "only", "still", "even", "much", "such",
]);

const KNOWN_LOCATIONS: Array<{ re: RegExp; label: string; lon: number; lat: number }> = [
  { re: /\bnew\s+york\b/i, label: "New York", lon: -74.006, lat: 40.7128 },
  { re: /\blos\s+angeles\b|\bL\.?A\.?\b/i, label: "Los Angeles", lon: -118.2437, lat: 34.0522 },
  { re: /\bchicago\b/i, label: "Chicago", lon: -87.6298, lat: 41.8781 },
  { re: /\batlanta\b/i, label: "Atlanta", lon: -84.388, lat: 33.749 },
  { re: /\bdetroit\b/i, label: "Detroit", lon: -83.0458, lat: 42.3314 },
  { re: /\bphiladelphia\b|\bphilly\b/i, label: "Philadelphia", lon: -75.1652, lat: 39.9526 },
  { re: /\bhouston\b/i, label: "Houston", lon: -95.3698, lat: 29.7604 },
  { re: /\bflorida\b|\bmiami\b/i, label: "Miami", lon: -80.1918, lat: 25.7617 },
  { re: /\blondon\b/i, label: "London", lon: -0.1276, lat: 51.5072 },
  { re: /\bparis\b/i, label: "Paris", lon: 2.3522, lat: 48.8566 },
  { re: /\brome\b/i, label: "Rome", lon: 12.4964, lat: 41.9028 },
  { re: /\bgreece\b|\bathens\b/i, label: "Athens", lon: 23.7275, lat: 37.9838 },
  { re: /\btokyo\b|\bjapan\b/i, label: "Tokyo", lon: 139.6917, lat: 35.6895 },
  { re: /\bafrica\b/i, label: "Africa", lon: 21.0936, lat: 2.0 },
  { re: /\bamerica\b|\bunited\s+states\b/i, label: "United States", lon: -95.7129, lat: 37.0902 },
];

const ACCENT_BY_KIND: Record<WisdomVisualBeatKind, string> = {
  "speaker-spotlight": "#F59E0B",
  "number-impact": "#6E6BF5",
  "contrast-shift": "#E11D48",
  "quote-thread": "#38BDF8",
  "step-loop": "#10B981",
  "kinetic-statement": "#FFAA4C",
};

function cleanSpokenText(raw = ""): string {
  return String(raw || "")
    .replace(/\[[^\]]*\]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function toTitleSnippet(raw = "", maxWords = 7): string {
  const words = cleanSpokenText(raw)
    .replace(/^["'“”]+|["'“”]+$/g, "")
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return "";
  const clipped = words.slice(0, maxWords).join(" ").replace(/[,;:.!?-]+$/, "");
  return clipped.charAt(0).toUpperCase() + clipped.slice(1);
}

function pickHighlightWord(text = ""): string {
  const words = cleanSpokenText(text)
    .split(/\s+/)
    .map((w) => w.replace(/[^A-Za-z0-9%$'-]/g, ""))
    .filter((w) => w.length >= 4 && !STOPWORDS.has(w.toLowerCase()));
  if (words.length === 0) return "FOCUS";
  const scored = words.sort((a, b) => b.length - a.length);
  return scored[0];
}

function extractSpokenMetric(text = ""): { value: string; label: string } | null {
  const clean = cleanSpokenText(text);
  const m = clean.match(
    /([$€£]?\d[\d,]*(?:\.\d+)?(?:\s*(?:%|percent|x|X|K|M|B|AM|PM|years?|days?|hours?|minutes?|seconds?|months?|weeks?|times?|things?|rules?|steps?|habits?|lessons?|percent|million|billion))?)/i
  );
  if (!m) return null;
  const rawVal = m[1].replace(/\s+percent$/i, "%").replace(/\s+/g, " ").trim();
  const after = clean
    .slice((m.index || 0) + m[0].length)
    .replace(/^[,.\-:\s]+/, "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 4)
    .join(" ");
  const before = clean
    .slice(0, m.index || 0)
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(-3)
    .join(" ");
  return {
    value: rawVal.slice(0, 14),
    label: toTitleSnippet(after || before || "Key figure", 5),
  };
}

function extractSpokenContrast(text = ""): { left: string; right: string } | null {
  const clean = cleanSpokenText(text);
  const patterns: RegExp[] = [
    /\bnot\s+([^,.;:!?]{3,34})[,;:]\s*(?:it(?:'s|\s+is)\s+|but\s+|just\s+)?([^,.;:!?]{3,40})/i,
    /\binstead\s+of\s+([^,.;:!?]{3,34})[,;:]\s*(?:you\s+)?([^,.;:!?]{3,40})/i,
    /\bbetween\s+([^,.;:!?]{3,28})\s+and\s+([^,.;:!?]{3,34})/i,
    /\bstop\s+([^,.;:!?]{3,30})[,;.\s]+(?:and\s+)?start\s+([^,.;:!?]{3,36})/i,
    /\b([^,.;:!?]{3,28})\s+vs\.?\s+([^,.;:!?]{3,32})/i,
  ];
  for (const re of patterns) {
    const m = clean.match(re);
    if (m && m[1] && m[2]) {
      return {
        left: toTitleSnippet(m[1], 4),
        right: toTitleSnippet(m[2], 5),
      };
    }
  }
  return null;
}

function extractSpokenSteps(text = ""): Array<{ step: string; title: string; detail: string }> | null {
  const clean = cleanSpokenText(text);
  const hasListCue =
    /\b(first|second|third|step\s+\d|every\s+day|wake\s+up|number\s+one|number\s+two)\b/i.test(clean);
  const parts = clean
    .split(/[,;:.]+|\bthen\b|\band\s+(?=[a-z])/i)
    .map((p) =>
      cleanSpokenText(p)
        .replace(/^(?:and\s+)?(?:first|second|third|fourth|number\s+(?:one|two|three)|step\s+\d+)\s*[,:\-]?\s*/i, "")
        .trim()
    )
    .filter((p) => p.split(/\s+/).length >= 2);
  if (hasListCue && parts.length >= 2) {
    const picked = parts.slice(0, 3);
    while (picked.length < 3) {
      picked.push("Repeat with discipline");
    }
    return picked.map((p, idx) => {
      const titleTxt = toTitleSnippet(p, 4) || `Step ${idx + 1}`;
      const detailTxt = toTitleSnippet(p, 8);
      return {
        step: `0${idx + 1}`,
        title: titleTxt,
        detail: detailTxt && detailTxt.toLowerCase() !== titleTxt.toLowerCase() ? detailTxt : "",
      };
    });
  }
  if (parts.length >= 3) {
    return parts.slice(0, 3).map((p, idx) => {
      const titleTxt = toTitleSnippet(p, 4);
      const detailTxt = toTitleSnippet(p, 8);
      return {
        step: `0${idx + 1}`,
        title: titleTxt,
        detail: detailTxt && detailTxt.toLowerCase() !== titleTxt.toLowerCase() ? detailTxt : "",
      };
    });
  }
  return null;
}

function extractRealYear(text = ""): string | undefined {
  const m = cleanSpokenText(text).match(/\b(19\d{2}|20[0-3]\d)\b/);
  return m ? m[1] : undefined;
}

function extractRealLocation(
  text = ""
): { label: string; lon: number; lat: number } | undefined {
  const clean = cleanSpokenText(text);
  for (const loc of KNOWN_LOCATIONS) {
    if (loc.re.test(clean)) {
      return { label: loc.label, lon: loc.lon, lat: loc.lat };
    }
  }
  return undefined;
}

function buildBeatEyebrow(kind: WisdomVisualBeatKind, speaker: string, index: number): string {
  const sp = cleanSpokenText(speaker);
  const hasRealSpeaker = sp && !/^(speaker|unknown|wisdom|clip|reflection)$/i.test(sp);
  switch (kind) {
    case "speaker-spotlight":
      return hasRealSpeaker ? sp.toUpperCase().slice(0, 20) : "SPEAKER VOICE";
    case "number-impact":
      return "BY THE NUMBERS";
    case "contrast-shift":
      return "MINDSET SHIFT";
    case "quote-thread":
      return "REAL TALK";
    case "step-loop":
      return "DAILY PRACTICE";
    default:
      return hasRealSpeaker && index === 0 ? sp.toUpperCase().slice(0, 20) : "CORE TRUTH";
  }
}

/**
 * Pure frontend fallback: derives creative speech-driven visual beats directly from Whisper-timed
 * `captions` so even renders without server-side `visualBeats` react to what the speaker says
 * and NEVER invent fake dates or locations.
 */
export function deriveSpeechVisualBeats(
  captions: CaptionPage[] = [],
  durationInFrames: number,
  fps: number = 30,
  speaker: string = "Speaker",
  title: string = "Life Wisdom"
): WisdomVisualBeat[] {
  const totalFrames = Math.max(60, Math.round(Number(durationInFrames) || 150));
  const safeFps = Math.max(1, Number(fps) || 30);

  const flatWords: Array<{ text: string; startMs: number; endMs: number }> = [];
  for (const page of captions || []) {
    for (const w of page?.words || []) {
      const t = cleanSpokenText(w?.text || "");
      if (t) flatWords.push({ text: t, startMs: Number(w.startMs) || 0, endMs: Number(w.endMs) || 0 });
    }
  }

  type RawGroup = { text: string; startFrame: number; endFrame: number };
  const groups: RawGroup[] = [];

  if (flatWords.length >= 6) {
    const targetBeatMs = 4200;
    let bucket: typeof flatWords = [];
    for (let i = 0; i < flatWords.length; i++) {
      const w = flatWords[i];
      bucket.push(w);
      const elapsed = w.endMs - bucket[0].startMs;
      const endsSentence = /[.!?]$/.test(w.text);
      const isLast = i === flatWords.length - 1;
      if (isLast || (endsSentence && elapsed >= 2200) || elapsed >= targetBeatMs) {
        const startFrame = groups.length === 0 ? 0 : groups[groups.length - 1].endFrame;
        const endFrame = isLast
          ? totalFrames
          : Math.min(totalFrames, Math.max(startFrame + 60, Math.round((w.endMs / 1000) * safeFps)));
        groups.push({
          text: bucket.map((x) => x.text).join(" "),
          startFrame,
          endFrame,
        });
        bucket = [];
      }
    }
    if (groups.length > 0) {
      groups[0].startFrame = 0;
      groups[groups.length - 1].endFrame = totalFrames;
    }
  }

  if (groups.length === 0) {
    const segCount = Math.max(2, Math.min(4, Math.round(totalFrames / (safeFps * 4.5))));
    const step = Math.floor(totalFrames / segCount);
    const words = cleanSpokenText(title || "Stay disciplined every single day").split(/\s+/);
    for (let i = 0; i < segCount; i++) {
      const startFrame = i * step;
      const endFrame = i === segCount - 1 ? totalFrames : (i + 1) * step;
      groups.push({
        text: words.join(" "),
        startFrame,
        endFrame,
      });
    }
  }

  const rotationPool: WisdomVisualBeatKind[] = [
    "speaker-spotlight",
    "kinetic-statement",
    "quote-thread",
    "contrast-shift",
    "step-loop",
  ];

  const beats: WisdomVisualBeat[] = [];
  let prevKind: WisdomVisualBeatKind | null = null;

  for (let i = 0; i < groups.length; i++) {
    const g = groups[i];
    const spoken = cleanSpokenText(g.text);
    const metric = extractSpokenMetric(spoken);
    const contrast = extractSpokenContrast(spoken);
    const steps = extractSpokenSteps(spoken);
    const mentionedYear = extractRealYear(spoken);
    const mentionedLocation = extractRealLocation(spoken);
    const hasQuestion = /\?|\b(people ask|they say|if you want|remember this)\b/i.test(spoken);

    let sceneKind: WisdomVisualBeatKind;
    if (i === 0) {
      sceneKind = "speaker-spotlight";
    } else if (metric && prevKind !== "number-impact") {
      sceneKind = "number-impact";
    } else if (contrast && prevKind !== "contrast-shift") {
      sceneKind = "contrast-shift";
    } else if (steps && prevKind !== "step-loop") {
      sceneKind = "step-loop";
    } else if (hasQuestion && prevKind !== "quote-thread") {
      sceneKind = "quote-thread";
    } else {
      sceneKind = rotationPool[(i + 1) % rotationPool.length];
      if (sceneKind === prevKind) {
        sceneKind = rotationPool[(i + 2) % rotationPool.length];
      }
    }
    prevKind = sceneKind;

    const sentenceParts = spoken
      .split(/(?<=[.!?])\s+/)
      .map((s) => cleanSpokenText(s))
      .filter(Boolean);

    const threadLines =
      sceneKind === "quote-thread"
        ? sentenceParts.length >= 2
          ? sentenceParts.slice(0, 3).map((s, idx) => ({
              from: (idx % 2 === 0 ? "them" : "me") as "them" | "me",
              text: s.slice(0, 68),
              reaction: idx === sentenceParts.length - 1 ? "★" : undefined,
            }))
          : [
              { from: "them" as const, text: `${speaker || "Speaker"} asks:` },
              { from: "me" as const, text: spoken.slice(0, 68), reaction: "★" },
            ]
        : undefined;

    beats.push({
      id: `wb-${i + 1}`,
      startFrame: g.startFrame,
      endFrame: Math.max(g.startFrame + 30, g.endFrame),
      sceneKind,
      eyebrow: buildBeatEyebrow(sceneKind, speaker, i),
      headline: toTitleSnippet(spoken, 7) || toTitleSnippet(title, 6),
      spokenExcerpt: spoken.slice(0, 110),
      highlightWord: pickHighlightWord(spoken),
      metricValue: metric?.value,
      metricLabel: metric?.label,
      contrastLeft: contrast?.left,
      contrastRight: contrast?.right,
      threadLines,
      loopSteps: steps || undefined,
      mentionedYear,
      mentionedLocation,
      accentColor: ACCENT_BY_KIND[sceneKind],
    });
  }

  return beats;
}
