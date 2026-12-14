const MONTH_MAP = {
  jan: "January",
  january: "January",
  feb: "February",
  february: "February",
  mar: "March",
  march: "March",
  apr: "April",
  april: "April",
  may: "May",
  jun: "June",
  june: "June",
  jul: "July",
  july: "July",
  aug: "August",
  august: "August",
  sep: "September",
  sept: "September",
  september: "September",
  oct: "October",
  october: "October",
  nov: "November",
  november: "November",
  dec: "December",
  december: "December",
};

const ONES = [
  "zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine",
  "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen",
  "seventeen", "eighteen", "nineteen",
];

const TENS = [
  "", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety",
];

const ORDINALS_1_TO_31 = {
  1: "first", 2: "second", 3: "third", 4: "fourth", 5: "fifth",
  6: "sixth", 7: "seventh", 8: "eighth", 9: "ninth", 10: "tenth",
  11: "eleventh", 12: "twelfth", 13: "thirteenth", 14: "fourteenth", 15: "fifteenth",
  16: "sixteenth", 17: "seventeenth", 18: "eighteenth", 19: "nineteenth", 20: "twentieth",
  21: "twenty-first", 22: "twenty-second", 23: "twenty-third", 24: "twenty-fourth",
  25: "twenty-fifth", 26: "twenty-sixth", 27: "twenty-seventh", 28: "twenty-eighth",
  29: "twenty-ninth", 30: "thirtieth", 31: "thirty-first",
};

/**
 * Converts integer 0..99 into natural English words.
 */
export function speakNumberNaturally(n) {
  const num = Math.floor(Number(n));
  if (!Number.isFinite(num) || num < 0) return String(n ?? "");
  if (num < 20) return ONES[num];
  if (num < 100) {
    const t = Math.floor(num / 10);
    const o = num % 10;
    return o === 0 ? TENS[t] : `${TENS[t]}-${ONES[o]}`;
  }
  return String(num);
}

function speakOrdinalDay(day) {
  const d = Math.floor(Number(day));
  if (ORDINALS_1_TO_31[d]) return ORDINALS_1_TO_31[d];
  return String(day);
}

/**
 * Speaks a calendar year (1500..2099) in natural American English.
 * E.g. 2000 -> "two thousand", 2008 -> "two thousand eight",
 *      2020 -> "twenty twenty", 1996 -> "nineteen ninety-six".
 */
export function speakYearNaturally(yearInput) {
  const y = Math.floor(Number(yearInput));
  if (!Number.isFinite(y) || y < 1500 || y > 2099) return String(yearInput ?? "");
  if (y === 2000) return "two thousand";
  if (y >= 2001 && y <= 2009) return `two thousand ${ONES[y - 2000]}`;
  if (y >= 2010 && y <= 2099) return `twenty ${speakNumberNaturally(y - 2000)}`;

  const century = Math.floor(y / 100);
  const rem = y % 100;
  const cWord = speakNumberNaturally(century);
  if (rem === 0) return `${cWord} hundred`;
  if (rem < 10) return `${cWord} oh-${ONES[rem]}`;
  return `${cWord} ${speakNumberNaturally(rem)}`;
}

/**
 * Removes research tags, bracketed citations, metadata headers, URLs, and news-wire
 * suffixes from narration, then trims cleanly on a complete sentence boundary.
 */
export function sanitizeDocumentaryNarration(raw = "", { maxChars = 420 } = {}) {
  let text = String(raw || "")
    .replace(/\r/g, " ")
    .replace(/^===.*===$/gm, " ")
    .replace(/\[(?:tier-\d[^\]]*|ARTICLE EXCERPT[^\]]*|citation needed|note \d+|\d+)\]/gi, " ")
    .replace(/\bVerified sources?:[^.\n]*\./gi, " ")
    .replace(/\b\d+\s+verified\s+sources\b[^.\n]*(?:\.|$)/gi, " ")
    .replace(/\bGoogle Search Summary:\s*/gi, " ")
    .replace(/\b\d+\s+pts\s*\/\s*\d+\s+comments\s+press\s+link\s+on\s+[^\s.]+/gi, " ")
    .replace(/\(\s*stylized in all caps\s*\)/gi, "")
    .replace(/https?:\/\/\S+/gi, " ")
    .replace(/[#*_`~|>•▪]+/g, " ")
    .replace(/\s+-\s+(?:Reuters|BBC|CNN|ESPN|Yahoo Sports|Associated Press|People\.com|PEOPLE|Forbes|Bloomberg)\b\.?$/i, "")
    .replace(/\s+([,.;:!?])/g, "$1")
    .replace(/([,;:])\s*\./g, ".")
    .replace(/\s+/g, " ")
    .trim();

  if (!text) return "";

  if (text.length > maxChars) {
    const windowStr = text.slice(0, maxChars);
    const lastEnd = Math.max(
      windowStr.lastIndexOf(". "),
      windowStr.lastIndexOf("! "),
      windowStr.lastIndexOf("? "),
      windowStr.endsWith(".") || windowStr.endsWith("!") || windowStr.endsWith("?") ? windowStr.length - 1 : -1
    );
    if (lastEnd >= Math.floor(maxChars * 0.4)) {
      text = windowStr.slice(0, lastEnd + 1).trim();
    } else {
      const cut = windowStr.replace(/\s+\S*$/, "").trim();
      text = cut ? (/[.!?]$/.test(cut) ? cut : `${cut}.`) : "";
    }
  } else if (!/[.!?]$/.test(text)) {
    text = `${text}.`;
  }

  return text;
}

function sentenceTokens(s = "") {
  return String(s || "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3);
}

function sentencesTooSimilar(a = "", b = "") {
  const na = String(a || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const nb = String(b || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  if (!na || !nb) return false;
  if (na === nb) return true;
  if (na.length >= 24 && nb.length >= 24 && (na.includes(nb) || nb.includes(na))) return true;
  const ta = sentenceTokens(na);
  const tb = sentenceTokens(nb);
  if (ta.length < 4 || tb.length < 4) return false;
  const setA = new Set(ta);
  const setB = new Set(tb);
  let inter = 0;
  for (const t of setA) {
    if (setB.has(t)) inter++;
  }
  const union = setA.size + setB.size - inter;
  return union > 0 && inter / union >= 0.72;
}

/**
 * Sanitizes and deduplicates narration sentences across all documentary chapters and beats
 * so no chapter or beat repeats earlier spoken sentences.
 */
export function deduplicateDocumentaryChapters(chapters = []) {
  if (!Array.isArray(chapters)) return [];
  const seenSentences = [];
  const outChapters = [];

  for (const ch of chapters) {
    const rawBeats = Array.isArray(ch?.beats) ? ch.beats : [];
    const cleanedBeats = [];

    for (const beat of rawBeats) {
      const cleanNar = sanitizeDocumentaryNarration(beat?.narration || "", { maxChars: 440 });
      if (!cleanNar) continue;

      const sentences = cleanNar.match(/[^.!?]+[.!?]+/g) || [cleanNar];
      const uniqueSentences = [];
      for (const rawSent of sentences) {
        const sent = rawSent.trim();
        if (!sent) continue;
        const normLen = sent.replace(/[^a-z0-9]+/gi, "").length;
        if (normLen >= 16 && seenSentences.some((prev) => sentencesTooSimilar(prev, sent))) {
          continue;
        }
        seenSentences.push(sent);
        uniqueSentences.push(sent);
      }

      if (uniqueSentences.length === 0) continue;
      cleanedBeats.push({
        ...beat,
        narration: uniqueSentences.join(" ").trim(),
      });
    }

    if (cleanedBeats.length > 0) {
      outChapters.push({
        ...ch,
        beats: cleanedBeats,
      });
    }
  }

  return outChapters;
}

const DECADE_NAMES = {
  "00": "two thousands",
  "10": "tens",
  "20": "twenties",
  "30": "thirties",
  "40": "forties",
  "50": "fifties",
  "60": "sixties",
  "70": "seventies",
  "80": "eighties",
  "90": "nineties",
};

const QUANTITY_FOLLOW_RE =
  /^\s*(?:people|persons|individuals|citizens|voters|residents|victims|casualties|passengers|dollars|euros|pounds|miles|kilometers|km|meters|feet|inches|points|pts|shares|employees|workers|users|fans|albums|songs|tracks|games|wins|losses|cars|homes|houses|tons|tonnes|percent|million|billion|thousand|trillion|views|subscribers|followers|minutes|hours|days|weeks|months|years|times|copies|stores|flights|patients|students|troops|soldiers|votes|acres|yards|watts|megawatts|gigawatts|units|items|cases|deaths|births)\b/i;

const YEAR_PRECEDE_RE =
  /(?:\b(?:in|by|since|from|until|through|to|before|after|during|around|circa|early|late|mid|of|born|died|founded|established|released|launched|created|started|ended|elected|won|signed|drafted|retired|married)|[,(])\s*$/i;

const YEAR_FOLLOW_EVENT_RE =
  /^\s*(?:crash|season|edition|election|tour|album|film|movie|finals|championship|series|olympics|pandemic|crisis|war|tragedy|disaster|report|investigation|hearing|trial|interview|documentary|version|model)\b/i;

/**
 * Context-aware text-to-speech normalizer distinguishing calendar dates from plain numbers,
 * currency scales, decades, ordinals, and spoken acronyms so narration sounds calm and human.
 */
export function prepareNarrationForSpeech(rawText = "") {
  let s = sanitizeDocumentaryNarration(rawText, { maxChars: 2400 });
  if (!s) return "";

  // 1. ISO dates (2020-01-26) and US numeric dates (01/26/2020 or 1/26/2020)
  const monthNames = [
    "", "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December",
  ];
  s = s.replace(/\b((?:1[5-9]|20)\d{2})-(0?[1-9]|1[0-2])-(0?[1-9]|[12]\d|3[01])\b/g, (_, y, m, d) => {
    return `${monthNames[Number(m)]} ${speakOrdinalDay(d)}, ${speakYearNaturally(y)}`;
  });
  s = s.replace(/\b(0?[1-9]|1[0-2])\/(0?[1-9]|[12]\d|3[01])\/((?:1[5-9]|20)\d{2})\b/g, (_, m, d, y) => {
    return `${monthNames[Number(m)]} ${speakOrdinalDay(d)}, ${speakYearNaturally(y)}`;
  });

  // 2. Named Month Day, Year ("Jan. 26, 2020") and Day Month Year ("26 January 2020")
  const monthKeyPat = Object.keys(MONTH_MAP).join("|");
  const mdyRe = new RegExp(
    `\\b(${monthKeyPat})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+((?:1[5-9]|20)\\d{2}))?\\b`,
    "gi"
  );
  s = s.replace(mdyRe, (_, mStr, dayStr, yStr) => {
    const fullM = MONTH_MAP[mStr.toLowerCase()] || mStr;
    const ord = speakOrdinalDay(dayStr);
    return yStr ? `${fullM} ${ord}, ${speakYearNaturally(yStr)}` : `${fullM} ${ord}`;
  });

  const dmyRe = new RegExp(
    `\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(${monthKeyPat})\\.?(?:,?\\s+((?:1[5-9]|20)\\d{2}))?\\b`,
    "gi"
  );
  s = s.replace(dmyRe, (_, dayStr, mStr, yStr) => {
    const fullM = MONTH_MAP[mStr.toLowerCase()] || mStr;
    const ord = speakOrdinalDay(dayStr);
    return yStr ? `${fullM} ${ord}, ${speakYearNaturally(yStr)}` : `${fullM} ${ord}`;
  });

  // 3. Month + Year ("January 2020" / "Jan. 2020")
  const myRe = new RegExp(`\\b(${monthKeyPat})\\.?\\s+((?:1[5-9]|20)\\d{2})\\b`, "gi");
  s = s.replace(myRe, (_, mStr, yStr) => {
    const fullM = MONTH_MAP[mStr.toLowerCase()] || mStr;
    return `${fullM} ${speakYearNaturally(yStr)}`;
  });

  // 4. Year ranges ("1996-2016", "1996–2016")
  s = s.replace(/\b((?:1[5-9]|20)\d{2})\s*[–—-]\s*((?:1[5-9]|20)\d{2})\b/g, (_, y1, y2) => {
    return `${speakYearNaturally(y1)} to ${speakYearNaturally(y2)}`;
  });

  // 5. Decades ("1990s", "2000s", "2020s", "'90s")
  s = s.replace(/\b((?:1[5-9]|20)\d)0s\b/g, (_, prefix) => {
    const y = Number(`${prefix}0`);
    if (y === 2000) return "two thousands";
    if (y >= 2010 && y <= 2090) return `twenty ${DECADE_NAMES[String(y % 100).padStart(2, "0")] || "tens"}`;
    const cent = Math.floor(y / 100);
    const dec = String(y % 100).padStart(2, "0");
    return `${speakNumberNaturally(cent)} ${DECADE_NAMES[dec] || `${dec}s`}`;
  });
  s = s.replace(/(?:^|\s)'([0-9]0)s\b/g, (full, dec) => {
    const lead = full.startsWith(" ") ? " " : "";
    return `${lead}${DECADE_NAMES[dec] || `${dec}s`}`;
  });

  // 6. Currency & metric scale shorthands (runs BEFORE standalone year detection)
  const scaleWords = { K: "thousand", M: "million", B: "billion", T: "trillion" };
  s = s.replace(/\$([0-9]+(?:\.[0-9]+)?)\s*([KMBT])\b/gi, (_, n, u) => {
    return `${n} ${scaleWords[u.toUpperCase()]} dollars`;
  });
  s = s.replace(/€([0-9]+(?:\.[0-9]+)?)\s*([KMBT])\b/gi, (_, n, u) => {
    return `${n} ${scaleWords[u.toUpperCase()]} euros`;
  });
  s = s.replace(/£([0-9]+(?:\.[0-9]+)?)\s*([KMBT])\b/gi, (_, n, u) => {
    return `${n} ${scaleWords[u.toUpperCase()]} pounds`;
  });
  s = s.replace(/\$([0-9][0-9,]*(?:\.[0-9]+)?)\b/g, "$1 dollars");
  s = s.replace(/€([0-9][0-9,]*(?:\.[0-9]+)?)\b/g, "$1 euros");
  s = s.replace(/£([0-9][0-9,]*(?:\.[0-9]+)?)\b/g, "$1 pounds");
  s = s.replace(/\b([0-9]+(?:\.[0-9]+)?)([MBT])\b(?![a-z])/g, (_, n, u) => {
    return `${n} ${scaleWords[u.toUpperCase()]}`;
  });
  s = s.replace(/(\d+(?:\.\d+)?)\s*%/g, "$1 percent");

  // 7. Contextual 4-digit Year vs Plain Quantity check
  s = s.replace(/\b(1[5-9]\d{2}|20\d{2})\b/g, (match, yStr, offset, fullStr) => {
    const before = fullStr.slice(Math.max(0, offset - 28), offset);
    const after = fullStr.slice(offset + yStr.length, offset + yStr.length + 32);
    const prevChar = before.slice(-1);
    if (/[$£€#.,\d]/.test(prevChar)) return match;
    if (QUANTITY_FOLLOW_RE.test(after)) return match;
    if (YEAR_PRECEDE_RE.test(before) || YEAR_FOLLOW_EVENT_RE.test(after)) {
      return speakYearNaturally(yStr);
    }
    return match;
  });

  // 8. Standalone ordinals (1st..31st)
  s = s.replace(/\b([1-9]|[12]\d|3[01])(?:st|nd|rd|th)\b/gi, (_, d) => speakOrdinalDay(d));

  // 9. Dotted country codes, documentary acronyms & abbreviations
  s = s
    .replace(/\bU\.S\.A\.?(?=\s|$|[,.;!?])/g, "U S A")
    .replace(/\bU\.S\.?(?=\s|$|[,.;!?])/g, "U S")
    .replace(/\bU\.K\.?(?=\s|$|[,.;!?])/g, "U K")
    .replace(/\b(NTSB|NBA|NFL|MLB|NHL|UFC|SEC|FBI|CIA|DOJ|CEO|CFO|CTO|IPO|GDP|ETF|BBC|CNN|NBC|CBS|ABC|NASA|FTX)\b/g, (ac) =>
      ac.split("").join(" ")
    )
    .replace(/\bAI\b/g, "A I")
    .replace(/\bDr\.\s+/g, "Doctor ")
    .replace(/\bvs\.\s+/gi, "versus ")
    .replace(/\bJr\./g, "Junior")
    .replace(/\bSr\./g, "Senior")
    .replace(/\betc\./gi, "and so on");

  // 10. Calm human breath pacing & punctuation cleanup
  s = s
    .replace(/\s*[;]\s*/g, ", ")
    .replace(/\s+[—–]\s+/g, ", ")
    .replace(/\s+/g, " ")
    .trim();

  return s;
}
