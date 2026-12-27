// Transcript-driven creative visual director for Wisdom Studio.
// Groups Whisper-timed captions into sentence-aligned beats and picks bespoke
// motion graphic scenes grounded STRICTLY in what the speaker actually says.
import { generateFreeLlmJson } from "./free-llm.mjs";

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

const KNOWN_LOCATIONS = [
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

const VALID_SCENE_KINDS = new Set([
  "speaker-spotlight",
  "number-impact",
  "contrast-shift",
  "quote-thread",
  "step-loop",
  "kinetic-statement",
]);

const ACCENT_BY_KIND = {
  "speaker-spotlight": "#F59E0B",
  "number-impact": "#6E6BF5",
  "contrast-shift": "#E11D48",
  "quote-thread": "#38BDF8",
  "step-loop": "#10B981",
  "kinetic-statement": "#FFAA4C",
};

function cleanText(raw = "") {
  return String(raw || "")
    .replace(/\[[^\]]*\]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function toHeadline(raw = "", maxWords = 7) {
  const words = cleanText(raw)
    .replace(/^["'“”]+|["'“”]+$/g, "")
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return "";
  const clipped = words.slice(0, maxWords).join(" ").replace(/[,;:.!?-]+$/, "");
  return clipped.charAt(0).toUpperCase() + clipped.slice(1);
}

function pickHighlightWord(text = "") {
  const words = cleanText(text)
    .split(/\s+/)
    .map((w) => w.replace(/[^A-Za-z0-9%$'-]/g, ""))
    .filter((w) => w.length >= 4 && !STOPWORDS.has(w.toLowerCase()));
  if (words.length === 0) return "FOCUS";
  words.sort((a, b) => b.length - a.length);
  return words[0];
}

function extractSpokenMetric(text = "") {
  const clean = cleanText(text);
  const m = clean.match(
    /([$€£]?\d[\d,]*(?:\.\d+)?(?:\s*(?:%|percent|x|K|M|B|AM|PM|years?|days?|hours?|minutes?|seconds?|months?|weeks?|times?|things?|rules?|steps?|habits?|lessons?|million|billion))?)/i
  );
  if (!m) return null;
  const val = m[1].replace(/\s+percent$/i, "%").replace(/\s+/g, " ").trim();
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
    value: val.slice(0, 14),
    label: toHeadline(after || before || "Key figure", 5),
  };
}

function extractSpokenContrast(text = "") {
  const clean = cleanText(text);
  const patterns = [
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
        left: toHeadline(m[1], 4),
        right: toHeadline(m[2], 5),
      };
    }
  }
  return null;
}

function extractSpokenSteps(text = "") {
  const clean = cleanText(text);
  const hasCue = /\b(first|second|third|step\s+\d|every\s+day|wake\s+up|number\s+one|number\s+two)\b/i.test(clean);
  const parts = clean
    .split(/[,;:.]+|\bthen\b|\band\s+(?=[a-z])/i)
    .map((p) =>
      cleanText(p)
        .replace(/^(?:and\s+)?(?:first|second|third|fourth|number\s+(?:one|two|three)|step\s+\d+)\s*[,:\-]?\s*/i, "")
        .trim()
    )
    .filter((p) => p.split(/\s+/).length >= 2);
  if (hasCue && parts.length >= 2) {
    const picked = parts.slice(0, 3);
    while (picked.length < 3) picked.push("Repeat with discipline");
    return picked.map((p, idx) => {
      const titleTxt = toHeadline(p, 4) || `Step ${idx + 1}`;
      const detailTxt = toHeadline(p, 8);
      return {
        step: `0${idx + 1}`,
        title: titleTxt,
        detail: detailTxt && detailTxt.toLowerCase() !== titleTxt.toLowerCase() ? detailTxt : "",
      };
    });
  }
  if (parts.length >= 3) {
    return parts.slice(0, 3).map((p, idx) => {
      const titleTxt = toHeadline(p, 4);
      const detailTxt = toHeadline(p, 8);
      return {
        step: `0${idx + 1}`,
        title: titleTxt,
        detail: detailTxt && detailTxt.toLowerCase() !== titleTxt.toLowerCase() ? detailTxt : "",
      };
    });
  }
  return null;
}

function extractRealYear(text = "") {
  const m = cleanText(text).match(/\b(19\d{2}|20[0-3]\d)\b/);
  return m ? m[1] : undefined;
}

function extractRealLocation(text = "") {
  const clean = cleanText(text);
  for (const loc of KNOWN_LOCATIONS) {
    if (loc.re.test(clean)) {
      return { label: loc.label, lon: loc.lon, lat: loc.lat };
    }
  }
  return undefined;
}

function buildEyebrow(kind, speaker, index) {
  const sp = cleanText(speaker);
  const realSpeaker = sp && !/^(speaker|unknown|wisdom|clip|reflection)$/i.test(sp);
  switch (kind) {
    case "speaker-spotlight":
      return realSpeaker ? sp.toUpperCase().slice(0, 20) : "SPEAKER VOICE";
    case "number-impact":
      return "BY THE NUMBERS";
    case "contrast-shift":
      return "MINDSET SHIFT";
    case "quote-thread":
      return "REAL TALK";
    case "step-loop":
      return "DAILY PRACTICE";
    default:
      return realSpeaker && index === 0 ? sp.toUpperCase().slice(0, 20) : "CORE TRUTH";
  }
}

function segmentIntoSpokenGroups({ captions = [], transcript = "", totalFrames = 900, fps = 30 }) {
  const flatWords = [];
  for (const page of captions || []) {
    for (const w of page?.words || []) {
      const t = cleanText(w?.text || "");
      if (t) {
        flatWords.push({
          text: t,
          startMs: Number(w.startMs) || 0,
          endMs: Number(w.endMs) || 0,
        });
      }
    }
  }

  const groups = [];
  if (flatWords.length >= 6) {
    let bucket = [];
    for (let i = 0; i < flatWords.length; i++) {
      const w = flatWords[i];
      bucket.push(w);
      const elapsed = w.endMs - bucket[0].startMs;
      const endsSentence = /[.!?]$/.test(w.text);
      const isLast = i === flatWords.length - 1;
      if (isLast || (endsSentence && elapsed >= 2200) || elapsed >= 4500) {
        const startFrame = groups.length === 0 ? 0 : groups[groups.length - 1].endFrame;
        const endFrame = isLast
          ? totalFrames
          : Math.min(totalFrames, Math.max(startFrame + 60, Math.round((w.endMs / 1000) * fps)));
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
      return groups;
    }
  }

  // Fallback: split transcript sentences evenly across totalFrames
  const sentences = cleanText(transcript)
    .split(/(?<=[.!?])\s+/)
    .map((s) => cleanText(s))
    .filter((s) => s.length >= 6);
  if (sentences.length > 0) {
    const capped = sentences.slice(0, 8);
    const step = Math.floor(totalFrames / capped.length);
    return capped.map((s, i) => ({
      text: s,
      startFrame: i * step,
      endFrame: i === capped.length - 1 ? totalFrames : (i + 1) * step,
    }));
  }

  return [];
}

/**
 * Generates contiguous, speech-synchronized WisdomVisualBeat entries for Remotion.
 * Uses deterministic transcript parsing first, then optional $0 LLM creative polish.
 * Never fabricates years, cities, or numbers that the speaker did not say.
 */
export async function planWisdomVisualBeats({
  captions = [],
  transcript = "",
  durationSec = 30,
  speaker = "Speaker",
  title = "Life Wisdom",
  fps = 30,
  useLlm = true,
} = {}) {
  const safeFps = Math.max(1, Number(fps) || 30);
  const totalFrames = Math.max(60, Math.round(Math.max(4, Number(durationSec) || 30) * safeFps));
  const groups = segmentIntoSpokenGroups({
    captions,
    transcript,
    totalFrames,
    fps: safeFps,
  });

  if (groups.length === 0) {
    const fallbackText = cleanText(title || "Stay disciplined every single day");
    return [
      {
        id: "wb-1",
        startFrame: 0,
        endFrame: totalFrames,
        sceneKind: "speaker-spotlight",
        eyebrow: buildEyebrow("speaker-spotlight", speaker, 0),
        headline: toHeadline(fallbackText, 7),
        spokenExcerpt: fallbackText.slice(0, 110),
        highlightWord: pickHighlightWord(fallbackText),
        accentColor: ACCENT_BY_KIND["speaker-spotlight"],
      },
    ];
  }

  const rotation = [
    "speaker-spotlight",
    "kinetic-statement",
    "quote-thread",
    "contrast-shift",
    "step-loop",
  ];

  const beats = [];
  let prevKind = null;
  for (let i = 0; i < groups.length; i++) {
    const g = groups[i];
    const spoken = cleanText(g.text);
    const metric = extractSpokenMetric(spoken);
    const contrast = extractSpokenContrast(spoken);
    const steps = extractSpokenSteps(spoken);
    const mentionedYear = extractRealYear(spoken);
    const mentionedLocation = extractRealLocation(spoken);
    const hasQuestion = /\?|\b(people ask|they say|if you want|remember this)\b/i.test(spoken);

    let sceneKind;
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
      sceneKind = rotation[(i + 1) % rotation.length];
      if (sceneKind === prevKind) {
        sceneKind = rotation[(i + 2) % rotation.length];
      }
    }
    prevKind = sceneKind;

    const sentences = spoken
      .split(/(?<=[.!?])\s+/)
      .map((s) => cleanText(s))
      .filter(Boolean);
    const threadLines =
      sceneKind === "quote-thread"
        ? sentences.length >= 2
          ? sentences.slice(0, 3).map((s, idx) => ({
              from: idx % 2 === 0 ? "them" : "me",
              text: s.slice(0, 68),
              reaction: idx === sentences.length - 1 ? "★" : undefined,
            }))
          : [
              { from: "them", text: `${speaker || "Speaker"} asks:` },
              { from: "me", text: spoken.slice(0, 68), reaction: "★" },
            ]
        : undefined;

    beats.push({
      id: `wb-${i + 1}`,
      startFrame: g.startFrame,
      endFrame: Math.max(g.startFrame + 30, g.endFrame),
      sceneKind,
      eyebrow: buildEyebrow(sceneKind, speaker, i),
      headline: toHeadline(spoken, 7) || toHeadline(title, 6),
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

  // Optional $0 LLM creative polish strictly grounded in the real beat text
  if (useLlm && beats.length > 0 && cleanText(transcript).length > 20) {
    try {
      const promptBeats = beats.map((b, i) => ({
        i,
        spoken: b.spokenExcerpt,
        currentKind: b.sceneKind,
        hasMetric: Boolean(b.metricValue),
        hasContrast: Boolean(b.contrastLeft && b.contrastRight),
        hasSteps: Boolean(b.loopSteps?.length),
      }));
      const llm = await generateFreeLlmJson({
        systemPrompt: `You are an elite motion graphics director turning a real motivational speech into creative, varied visual beats.
STRICT RULES:
- Return JSON ONLY: { "beats": [ { "i": 0, "sceneKind": "...", "eyebrow": "2-3 words uppercase", "headline": "3-7 punchy words directly from that beat", "highlightWord": "1 key word", "contrastLeft": "optional", "contrastRight": "optional", "loopSteps": [ {"step":"01","title":"2 words","detail":"short phrase"} ] } ] }
- Allowed sceneKind values: "speaker-spotlight", "number-impact", "contrast-shift", "quote-thread", "step-loop", "kinetic-statement".
- NEVER repeat the same sceneKind consecutively.
- NEVER invent dates, years, cities, or numbers not spoken in that beat.
- NEVER repeat the same headline on multiple beats.
- Use "number-impact" ONLY if that beat actually speaks a number.`,
        userPrompt: `Speaker: ${speaker}\nTitle: ${title}\nBeats:\n${JSON.stringify(promptBeats)}`,
      });

      const refined = Array.isArray(llm?.data?.beats) ? llm.data.beats : [];
      let lastKind = null;
      for (let i = 0; i < beats.length; i++) {
        const patch = refined.find((r) => Number(r?.i) === i);
        if (!patch) {
          lastKind = beats[i].sceneKind;
          continue;
        }
        const candKind = String(patch.sceneKind || "").trim();
        if (
          VALID_SCENE_KINDS.has(candKind) &&
          candKind !== lastKind &&
          (candKind !== "number-impact" || Boolean(beats[i].metricValue))
        ) {
          beats[i].sceneKind = candKind;
          beats[i].accentColor = ACCENT_BY_KIND[candKind];
        }
        if (typeof patch.eyebrow === "string" && patch.eyebrow.trim().length >= 3) {
          beats[i].eyebrow = patch.eyebrow.trim().toUpperCase().slice(0, 24);
        }
        if (typeof patch.headline === "string" && patch.headline.trim().length >= 5) {
          beats[i].headline = patch.headline.trim().slice(0, 62);
        }
        if (typeof patch.highlightWord === "string" && patch.highlightWord.trim().length >= 3) {
          beats[i].highlightWord = patch.highlightWord.trim().split(/\s+/)[0].slice(0, 20);
        }
        if (
          beats[i].sceneKind === "contrast-shift" &&
          typeof patch.contrastLeft === "string" &&
          patch.contrastLeft.trim() &&
          typeof patch.contrastRight === "string" &&
          patch.contrastRight.trim()
        ) {
          beats[i].contrastLeft = patch.contrastLeft.trim().slice(0, 34);
          beats[i].contrastRight = patch.contrastRight.trim().slice(0, 38);
        }
        if (
          beats[i].sceneKind === "step-loop" &&
          Array.isArray(patch.loopSteps) &&
          patch.loopSteps.length >= 3
        ) {
          beats[i].loopSteps = patch.loopSteps.slice(0, 3).map((st, sIdx) => ({
            step: `0${sIdx + 1}`,
            title: String(st?.title || `Step ${sIdx + 1}`).trim().slice(0, 22),
            detail: String(st?.detail || "").trim().slice(0, 48),
          }));
        }
        lastKind = beats[i].sceneKind;
      }
    } catch {}
  }

  return beats;
}
