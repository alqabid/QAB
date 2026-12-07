import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { renderMedia, selectComposition } from "@remotion/renderer";
import {
  PATHS,
  ffmpegPath,
  loadProcessedClips,
  probeMedia,
  runCommand,
  toKebab,
  tokens,
} from "./lib/env.mjs";
import { synthesizeSpeechToMp3 } from "./lib/tts.mjs";
import { generateFreeAiImage } from "./lib/free-image.mjs";
import { generateFreeLlmJson } from "./lib/free-llm.mjs";
import {
  CATEGORY_META,
  buildViralHashtagsAndTags,
  enrichCaptionWordEmphasis,
  normalizeNewsCategory,
} from "./lib/viral-meta.mjs";
import { transcribeClip } from "./transcribe.mjs";
import { downloadClipToPath, queryYtDlpPlaylist } from "./scout.mjs";
import { buildCaptionPages } from "./direct.mjs";
import { getBundleUrl } from "./render-short.mjs";
import { checkYouTubeAuthFiles, uploadShortToYouTube } from "./upload-youtube.mjs";

const NEWS_QUEUE_PATH = path.join(PATHS.root || PATHS.workspace, "_queue", "news.json");
const FPS = 30;

const FEED_SOURCES = {
  world: [
    {
      name: "Google News World",
      url: "https://news.google.com/rss/headlines/section/topic/WORLD?hl=en-US&gl=US&ceid=US:en",
    },
    { name: "BBC World", url: "https://feeds.bbci.co.uk/news/world/rss.xml" },
    { name: "Google Trends US", url: "https://trends.google.com/trending/rss?geo=US" },
  ],
  sports: [
    {
      name: "Google News Sports",
      url: "https://news.google.com/rss/headlines/section/topic/SPORTS?hl=en-US&gl=US&ceid=US:en",
    },
    { name: "BBC Sport", url: "https://feeds.bbci.co.uk/sport/rss.xml" },
    { name: "ESPN Top News", url: "https://www.espn.com/espn/rss/news" },
  ],
  entertainment: [
    {
      name: "Google News Entertainment",
      url: "https://news.google.com/rss/headlines/section/topic/ENTERTAINMENT?hl=en-US&gl=US&ceid=US:en",
    },
    {
      name: "BBC Entertainment",
      url: "https://feeds.bbci.co.uk/news/entertainment_and_arts/rss.xml",
    },
  ],
  politics: [
    {
      name: "Google News Politics",
      url: "https://news.google.com/rss/search?q=global+politics+OR+election+OR+summit+when:2d&hl=en-US&gl=US&ceid=US:en",
    },
    { name: "BBC Politics", url: "https://feeds.bbci.co.uk/news/politics/rss.xml" },
  ],
  tech: [
    {
      name: "Google News Tech",
      url: "https://news.google.com/rss/headlines/section/topic/TECHNOLOGY?hl=en-US&gl=US&ceid=US:en",
    },
    { name: "BBC Technology", url: "https://feeds.bbci.co.uk/news/technology/rss.xml" },
  ],
};

const NON_ENTITY_STOPWORDS = new Set([
  "The", "This", "That", "After", "Before", "Amid", "Over", "Under", "Inside", "Breaking",
  "World", "Sports", "News", "Politics", "Entertainment", "Watch", "Live", "Why", "How",
  "What", "When", "Where", "Could", "Would", "Should", "First", "New", "Report", "Reports",
  "Reveals", "Says", "Said", "Gets", "Make", "Makes", "Monday", "Tuesday", "Wednesday",
  "Thursday", "Friday", "Saturday", "Sunday", "January", "February", "March", "April",
  "May", "June", "July", "August", "September", "October", "November", "December",
  "Google News", "BBC News", "BBC Sport", "Associated Press", "Reuters", "ESPN", "CNN",
]);

function readJsonSafe(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch {
    return fallback;
  }
}

function writeNewsDb(db) {
  fs.mkdirSync(path.dirname(NEWS_QUEUE_PATH), { recursive: true });
  fs.writeFileSync(
    NEWS_QUEUE_PATH,
    JSON.stringify(
      {
        updatedAt: new Date().toISOString(),
        stories: (db.stories || []).slice(0, 45),
      },
      null,
      2
    ),
    "utf8"
  );
}

function decodeHtml(str) {
  return String(str || "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractXmlTag(block, tag) {
  const m = block.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, "i"));
  return m ? m[1].trim() : "";
}

function extractRssImage(block) {
  const patterns = [
    /<media:thumbnail[^>]+url=["']([^"']+)["']/i,
    /<media:content[^>]+url=["']([^"']+)["']/i,
    /<enclosure[^>]+url=["']([^"']+\.(?:jpg|jpeg|png|webp)[^"']*)["']/i,
    /<ht:picture>([^<]+)<\/ht:picture>/i,
  ];
  for (const re of patterns) {
    const m = block.match(re);
    if (m?.[1] && /^https?:\/\//i.test(m[1])) {
      return decodeHtml(m[1]);
    }
  }
  const imgTag = block.match(/src=["'](https?:\/\/[^"']+\.(?:jpg|jpeg|png|webp)[^"']*)["']/i);
  return imgTag?.[1] || "";
}

function parseFeedXml(xml, feedName, category) {
  const items = [];
  const matches = String(xml || "").matchAll(/<item>([\s\S]*?)<\/item>/gi);
  for (const m of matches) {
    const block = m[1];
    const rawTitle = decodeHtml(extractXmlTag(block, "title"));
    if (!rawTitle || rawTitle.length < 14) continue;
    const link = decodeHtml(extractXmlTag(block, "link"));
    const pubDate = decodeHtml(extractXmlTag(block, "pubDate"));
    const summary = decodeHtml(extractXmlTag(block, "description")).slice(0, 320);
    const explicitSource = decodeHtml(extractXmlTag(block, "source"));
    const heroImageUrl = extractRssImage(block);

    let headline = rawTitle;
    let sourceName = explicitSource || feedName;
    const dashIdx = rawTitle.lastIndexOf(" - ");
    if (dashIdx > 18) {
      headline = rawTitle.slice(0, dashIdx).trim();
      if (!explicitSource) {
        sourceName = rawTitle.slice(dashIdx + 3).trim();
      }
    }

    const parsedTs = pubDate ? Date.parse(pubDate) : NaN;
    items.push({
      category,
      headline,
      sourceName,
      sourceUrl: link,
      pubDate,
      pubTimestamp: Number.isNaN(parsedTs) ? Date.now() : parsedTs,
      summary: summary || headline,
      heroImageUrl,
    });
  }
  return items;
}

export function extractNamedEntities(text = "") {
  const clean = String(text || "").replace(/['’]s\b/g, "");
  const found = [];
  const seen = new Set();

  // Multi-word Proper Nouns first (e.g. "Taylor Swift", "Kylian Mbappe", "White House")
  const multiRe = /\b([A-Z][a-zA-Z0-9-]{1,16}(?:\s+(?:de|van|von|al-|El|Mc|O')?[A-Z][a-zA-Z0-9-]{1,16}){1,2})\b/g;
  for (const m of clean.matchAll(multiRe)) {
    const candidate = m[1].trim();
    if (NON_ENTITY_STOPWORDS.has(candidate)) continue;
    const key = candidate.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    found.push(candidate);
  }

  // Known acronyms / single capitalized power nouns if still fewer than 3
  const singleRe = /\b([A-Z][a-zA-Z]{2,15}|NBA|NFL|UFC|FIFA|UEFA|NASA|NATO|UN|AI)\b/g;
  for (const m of clean.matchAll(singleRe)) {
    if (found.length >= 4) break;
    const candidate = m[1].trim();
    if (NON_ENTITY_STOPWORDS.has(candidate)) continue;
    const key = candidate.toLowerCase();
    if (Array.from(seen).some((s) => s.includes(key))) continue;
    seen.add(key);
    found.push(candidate);
  }

  return found.slice(0, 4);
}

const wikiCache = new Map();

export async function resolveWikipediaPortrait(entityName) {
  const key = String(entityName || "").trim().toLowerCase();
  if (!key || key.length < 2) return null;
  if (wikiCache.has(key)) return wikiCache.get(key);

  const headers = {
    "User-Agent": "QAB-NewsStudio/1.0 (https://github.com/alqabid/QAB)",
    Accept: "application/json",
  };

  try {
    const searchCtrl = new AbortController();
    const searchTimer = setTimeout(() => searchCtrl.abort(), 5000);
    const searchUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
      entityName
    )}&srlimit=1&format=json`;
    const sRes = await fetch(searchUrl, { headers, signal: searchCtrl.signal });
    clearTimeout(searchTimer);
    if (!sRes.ok) {
      wikiCache.set(key, null);
      return null;
    }
    const sJson = await sRes.json();
    const hitTitle = sJson?.query?.search?.[0]?.title;
    if (!hitTitle) {
      wikiCache.set(key, null);
      return null;
    }

    const sumCtrl = new AbortController();
    const sumTimer = setTimeout(() => sumCtrl.abort(), 5000);
    const sumUrl = `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(
      hitTitle.replace(/ /g, "_")
    )}`;
    const sumRes = await fetch(sumUrl, { headers, signal: sumCtrl.signal });
    clearTimeout(sumTimer);
    if (!sumRes.ok) {
      wikiCache.set(key, null);
      return null;
    }
    const summary = await sumRes.json();
    const imageUrl = summary?.originalimage?.source || summary?.thumbnail?.source || "";
    const result = imageUrl
      ? {
          name: entityName,
          canonicalTitle: summary.title || hitTitle,
          role: String(summary.description || "").slice(0, 46),
          imageUrl,
        }
      : null;
    wikiCache.set(key, result);
    return result;
  } catch {
    wikiCache.set(key, null);
    return null;
  }
}

export async function generateAddictiveNewsScript({
  headline,
  summary,
  sourceName,
  category,
  subjects = [],
}) {
  const catMeta = CATEGORY_META[normalizeNewsCategory(category)] || CATEGORY_META.world;
  const subjectNames = subjects.map((s) => s.name).filter(Boolean);
  const viralMeta = buildViralHashtagsAndTags({
    category: catMeta.id,
    entities: subjectNames,
    headline,
  });

  const cleanHeadline = String(headline || "Breaking Global Story").trim();
  const fallbackBeats = [
    {
      id: "beat-1",
      text: `${cleanHeadline}.`,
      highlightStat: `${catMeta.label} • JUST BROKE`,
      subjects: subjects.slice(0, 1).map((s) => ({ name: s.name, role: s.role, imageUrl: s.imageUrl })),
      visualPrompt: `Editorial broadcast newsroom backdrop showing dramatic breaking graphics for ${catMeta.displayName}`,
      motion: "dramatic-push",
      transition: "slide",
      sfx: "boom",
    },
    {
      id: "beat-2",
      text:
        summary && summary.length > 24 && summary.toLowerCase() !== cleanHeadline.toLowerCase()
          ? summary.slice(0, 185)
          : `Reports from ${sourceName || "major outlets"} sparked massive reaction across the globe within minutes.`,
      highlightStat: subjectNames[0] ? `IN FOCUS: ${subjectNames[0].toUpperCase()}` : "GLOBAL REACTION",
      subjects: subjects.slice(0, 2).map((s) => ({ name: s.name, role: s.role, imageUrl: s.imageUrl })),
      visualPrompt: `Cinematic atmospheric editorial photography representing ${cleanHeadline}`,
      motion: "zoom-in",
      transition: "wipe",
      sfx: "whoosh",
    },
    {
      id: "beat-3",
      text: `Everyone is now watching closely to see how this plays out next.`,
      highlightStat: "FULL STORY DEVELOPING",
      subjects: (subjects[1] ? [subjects[1]] : subjects.slice(0, 1)).map((s) => ({
        name: s.name,
        role: s.role,
        imageUrl: s.imageUrl,
      })),
      visualPrompt: `High-contrast global press stage lighting for ${catMeta.displayName}`,
      motion: "pan-left",
      transition: "none",
      sfx: "pop",
    },
  ];

  const fallback = {
    hookHeadline: cleanHeadline.toUpperCase().slice(0, 56),
    viralTitle: `${cleanHeadline.slice(0, 82)} #shorts`,
    summary: summary || cleanHeadline,
    hashtags: viralMeta.hashtagsArray,
    youtubeDescription: [
      cleanHeadline,
      "",
      `Reported via ${sourceName || "Global News Desk"}.`,
      "",
      `Follow ${tokens.channel.handle} for fast, gripping daily stories from around the world.`,
      viralMeta.hashtagsLine,
    ].join("\n"),
    youtubeTags: viralMeta.youtubeTags,
    beats: fallbackBeats,
    provider: "deterministic-fallback",
  };

  const subjectHint =
    subjects.length > 0
      ? subjects.map((s) => `${s.name}${s.role ? ` (${s.role})` : ""}`).join(", ")
      : "Key public figures mentioned in headline";

  const systemPrompt = `You are a viral YouTube Shorts news storyteller & broadcast editor for QAB (@qabid1).
Turn breaking ${catMeta.displayName} news into an ADDICTIVE, empathetic, gripping 25-38 second Short that viewers watch all the way to the end.
Strict rules:
1. NEVER use boring filler like "Today we are talking about", "Let's dive in", or "Comment below / what do you think?".
2. Beat 1 MUST open with a curiosity-gap or high-stakes hook in conversational, human language.
3. Spread the story across 4 tight beats (each 10-18 words, emotionally engaging, warm and accurate to the provided facts only — never invent fake numbers or events).
4. Map exact named people/subjects onto beats where they appear so the video shows their real portraits on screen.
5. Return strict JSON ONLY with keys: hookHeadline, viralTitle (<= 90 chars ending with #shorts), summary (1 warm sentence), hashtags (8-12 viral hashtags array), beats (array of { id, text, highlightStat, subjectNames: string[], visualPrompt, motion: "zoom-in"|"zoom-out"|"pan-left"|"pan-right"|"dramatic-push", transition: "slide"|"wipe"|"fade"|"clock-wipe"|"none", sfx: "whoosh"|"boom"|"pop"|"none" }).`;

  const userPrompt = `Category: ${catMeta.displayName}
Source: ${sourceName}
Headline: ${cleanHeadline}
Details: ${summary || "(use headline facts accurately)"}
Named People/Subjects Available For Portraits: ${subjectHint}`;

  const llm = await generateFreeLlmJson({ systemPrompt, userPrompt });
  if (!llm?.data || !Array.isArray(llm.data.beats) || llm.data.beats.length < 2) {
    return fallback;
  }

  const d = llm.data;
  const resolvedBeats = d.beats.slice(0, 5).map((b, idx, arr) => {
    const wantedNames = Array.isArray(b.subjectNames) ? b.subjectNames : [];
    const matchedSubjects = [];
    for (const wn of wantedNames) {
      const hit = subjects.find((s) => s.name.toLowerCase() === String(wn).toLowerCase());
      if (hit) matchedSubjects.push({ name: hit.name, role: hit.role, imageUrl: hit.imageUrl });
    }
    if (matchedSubjects.length === 0 && subjects.length > 0) {
      const pick = subjects[idx % subjects.length];
      matchedSubjects.push({ name: pick.name, role: pick.role, imageUrl: pick.imageUrl });
    }
    return {
      id: b.id || `beat-${idx + 1}`,
      text: String(b.text || "").trim() || cleanHeadline,
      highlightStat: String(b.highlightStat || "").trim().slice(0, 44),
      subjects: matchedSubjects.slice(0, 2),
      visualPrompt: String(b.visualPrompt || `Editorial scene for ${cleanHeadline}`).trim(),
      motion: b.motion || "zoom-in",
      transition: idx === arr.length - 1 ? "none" : b.transition || "slide",
      sfx: b.sfx || (idx === 0 ? "boom" : "whoosh"),
    };
  });

  const mergedTags = Array.from(
    new Set([
      ...(Array.isArray(d.hashtags) ? d.hashtags.map((h) => (String(h).startsWith("#") ? String(h) : `#${h}`)) : []),
      ...viralMeta.hashtagsArray,
    ])
  ).slice(0, 12);

  return {
    hookHeadline: String(d.hookHeadline || fallback.hookHeadline).toUpperCase().slice(0, 60),
    viralTitle: String(d.viralTitle || fallback.viralTitle).slice(0, 95),
    summary: String(d.summary || fallback.summary).slice(0, 240),
    hashtags: mergedTags,
    youtubeDescription: [
      cleanHeadline,
      "",
      String(d.summary || summary || "").trim(),
      `Reported via ${sourceName || "Global News Desk"}.`,
      "",
      `Follow ${tokens.channel.handle} for fast, gripping daily stories from around the world.`,
      mergedTags.join(" "),
    ]
      .filter(Boolean)
      .join("\n"),
    youtubeTags: Array.from(
      new Set([...viralMeta.youtubeTags, ...mergedTags.map((h) => h.replace(/^#/, ""))])
    ).slice(0, 20),
    beats: resolvedBeats,
    provider: llm.provider,
  };
}

export async function scoutWorldwideNews({ category = "all", limit = 8 } = {}) {
  const catFilter = category && category !== "all" ? normalizeNewsCategory(category) : "all";
  const targetCategories =
    catFilter === "all"
      ? ["world", "sports", "entertainment", "politics", "tech"]
      : [catFilter];

  const feedJobs = [];
  for (const cat of targetCategories) {
    for (const feed of FEED_SOURCES[cat] || []) {
      feedJobs.push(
        (async () => {
          try {
            const ctrl = new AbortController();
            const t = setTimeout(() => ctrl.abort(), 8000);
            const res = await fetch(feed.url, {
              headers: { "User-Agent": "Mozilla/5.0 (compatible; QAB-NewsScout/1.0)" },
              signal: ctrl.signal,
            });
            clearTimeout(t);
            if (!res.ok) return [];
            const xml = await res.text();
            return parseFeedXml(xml, feed.name, cat);
          } catch {
            return [];
          }
        })()
      );
    }
  }

  const rawLists = await Promise.all(feedJobs);
  const allItems = rawLists.flat();

  const db = readJsonSafe(NEWS_QUEUE_PATH, { updatedAt: "", stories: [] });
  const existingMap = new Map((db.stories || []).map((s) => [s.id, s]));
  const existingTitles = new Set((db.stories || []).map((s) => s.headline?.toLowerCase().trim()));
  const processedSet = new Set(loadProcessedClips().map((x) => x.clipId));

  const maxAgeMs = 72 * 3600 * 1000;
  const now = Date.now();
  const deduped = [];
  const batchSeen = new Set();

  // Sort newest first across all feeds
  allItems.sort((a, b) => (b.pubTimestamp || 0) - (a.pubTimestamp || 0));

  for (const item of allItems) {
    if (item.pubTimestamp && now - item.pubTimestamp > maxAgeMs) continue;
    const hash = crypto
      .createHash("sha1")
      .update(item.headline.toLowerCase())
      .digest("hex")
      .slice(0, 10);
    const id = `wn_${hash}`;
    const normTitle = item.headline.toLowerCase().trim();
    if (batchSeen.has(id) || existingMap.has(id) || existingTitles.has(normTitle)) continue;
    if (processedSet.has(`worldnews:${id}`)) continue;
    batchSeen.add(id);
    deduped.push({ ...item, id });
  }

  // Interleave categories when scouting "all" so Sports, World, Entertainment, Politics all appear
  const picks = [];
  if (catFilter === "all") {
    const byCat = Object.fromEntries(targetCategories.map((c) => [c, deduped.filter((x) => x.category === c)]));
    let round = 0;
    while (picks.length < limit && round < 10) {
      let pushed = false;
      for (const c of targetCategories) {
        if (byCat[c][round] && picks.length < limit) {
          picks.push(byCat[c][round]);
          pushed = true;
        }
      }
      if (!pushed) break;
      round++;
    }
  } else {
    picks.push(...deduped.slice(0, limit));
  }

  const enrichedStories = [];
  for (const cand of picks) {
    const entityNames = extractNamedEntities(`${cand.headline} ${cand.summary}`);
    const portraits = (
      await Promise.all(entityNames.slice(0, 3).map((name) => resolveWikipediaPortrait(name)))
    ).filter(Boolean);

    const scripted = await generateAddictiveNewsScript({
      headline: cand.headline,
      summary: cand.summary,
      sourceName: cand.sourceName,
      category: cand.category,
      subjects: portraits,
    });

    enrichedStories.push({
      id: cand.id,
      category: cand.category,
      headline: cand.headline,
      hookHeadline: scripted.hookHeadline,
      viralTitle: scripted.viralTitle,
      summary: scripted.summary,
      sourceName: cand.sourceName,
      sourceUrl: cand.sourceUrl,
      pubDate: cand.pubDate,
      createdAt: new Date().toISOString(),
      heroImageUrl: cand.heroImageUrl || portraits[0]?.imageUrl || "",
      subjects: portraits,
      hashtags: scripted.hashtags,
      youtubeTags: scripted.youtubeTags,
      youtubeDescription: scripted.youtubeDescription,
      beats: scripted.beats,
      llmProvider: scripted.provider,
      status: "PENDING",
      youtubeUrl: "",
    });
  }

  if (enrichedStories.length > 0) {
    const merged = [...enrichedStories, ...(db.stories || [])];
    writeNewsDb({ stories: merged });
  }

  console.log(
    `[WORLD-NEWS] Scout complete (category=${catFilter}) | Fetched ${allItems.length} RSS items | Added ${enrichedStories.length} fresh stories.`
  );
  return { added: enrichedStories.length, stories: enrichedStories };
}

async function downloadImageSafe(url, outAbs) {
  if (!url || !/^https?:\/\//i.test(url)) return false;
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 12_000);
    const res = await fetch(url, {
      headers: {
        "User-Agent": "QAB-NewsStudio/1.0 (https://github.com/alqabid/QAB)",
        Accept: "image/*,*/*",
      },
      signal: ctrl.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return false;
    const ctype = (res.headers.get("content-type") || "").toLowerCase();
    if (!ctype.includes("image")) return false;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 1500) return false;
    fs.mkdirSync(path.dirname(outAbs), { recursive: true });
    fs.writeFileSync(outAbs, buf);
    return true;
  } catch {
    return false;
  }
}

function buildDemoNewsStory() {
  return {
    id: "demo-world-news-1",
    category: "sports",
    headline: "Rookie Shocks Champions With Historic Overtime Game Winner",
    hookHeadline: "HE SILENCED THE ENTIRE ARENA",
    viralTitle: "Nobody Believed This Rookie Until The Final Second 🤯 #shorts",
    summary:
      "Fans went wild worldwide after a 19-year-old rookie stunned the reigning champions with an impossible buzzer shot.",
    sourceName: "Global Sports Desk",
    sourceUrl: "",
    subjects: [
      { name: "Marcus Vance", role: "19-Year-Old Rookie" },
      { name: "Victor Sterling", role: "Defending MVP" },
    ],
    hashtags: ["#shorts", "#sportsnews", "#viral", "#trending", "#buzzerbeater", "#fyp"],
    youtubeTags: ["shorts", "sports news", "buzzer beater", "viral", "qab"],
    youtubeDescription: "Historic overtime finish! #shorts #sportsnews #viral",
    beats: [
      {
        id: "beat-1",
        text: "Seconds left on the clock and nobody thought the rookie stood a chance.",
        highlightStat: "0.8 SECONDS REMAINING",
        subjects: [{ name: "Marcus Vance", role: "19-Year-Old Rookie" }],
        motion: "dramatic-push",
        transition: "slide",
        sfx: "boom",
      },
      {
        id: "beat-2",
        text: "Even the defending MVP could only watch as the shot dropped cleanly.",
        highlightStat: "120 - 119 FINAL UPSET",
        subjects: [
          { name: "Marcus Vance", role: "19-Year-Old Rookie" },
          { name: "Victor Sterling", role: "Defending MVP" },
        ],
        motion: "zoom-in",
        transition: "wipe",
        sfx: "whoosh",
      },
      {
        id: "beat-3",
        text: "Now this single clip has shattered forty million views overnight.",
        highlightStat: "40M+ VIEWS OVERNIGHT",
        subjects: [{ name: "Marcus Vance", role: "Instant Global Star" }],
        motion: "zoom-out",
        transition: "none",
        sfx: "pop",
      },
    ],
  };
}

async function fetchNewsReferenceVideo({ story, workDir, projectId, isDemo }) {
  const refRaw = path.join(workDir, "ref-raw.mp4");
  const refFinal = path.join(workDir, "ref-footage.mp4");

  if (isDemo) {
    // Synthesize a genuine 18s 30fps moving testsrc2 graded reference video for local demo testing
    await runCommand(ffmpegPath, [
      "-y",
      "-f",
      "lavfi",
      "-i",
      "testsrc2=size=1280x720:rate=30:duration=18",
      "-vf",
      "eq=brightness=-0.10:saturation=0.85,gblur=sigma=1.2",
      "-an",
      "-r",
      "30",
      "-c:v",
      "libx264",
      "-preset",
      "veryfast",
      "-crf",
      "22",
      "-g",
      "15",
      "-bf",
      "0",
      "-pix_fmt",
      "yuv420p",
      "-movflags",
      "+faststart",
      refFinal,
    ]);
    if (fs.existsSync(refFinal)) {
      const info = await probeMedia(refFinal);
      return {
        filePath: refFinal,
        filename: "ref-footage.mp4",
        relPath: `work/${projectId}/ref-footage.mp4`,
        durationSec: info.durationSec || 18,
        credit: "Global Sports Feed",
      };
    }
    return null;
  }

  try {
    let targetUrl = String(story.videoRefUrl || "").trim();
    let totalDur = 0;
    let credit = story.sourceName || "News Footage";

    if (!targetUrl) {
      const primaryEnt = story.subjects?.[0]?.name || "";
      const headWords = String(story.headline || "")
        .replace(/[^\w\s-]/g, " ")
        .trim()
        .split(/\s+/)
        .slice(0, 6)
        .join(" ");
      const searchQ = `ytsearch5:${primaryEnt ? `${primaryEnt} ` : ""}${headWords} news clip`.trim();
      const results = await queryYtDlpPlaylist(searchQ, 5);
      const best = results.find(
        (r) =>
          (r?.webpage_url || r?.url || r?.id) &&
          !r?.is_live &&
          (typeof r?.duration !== "number" || (r.duration >= 14 && r.duration <= 900))
      );
      if (best) {
        targetUrl =
          best.webpage_url ||
          best.url ||
          (best.id ? `https://www.youtube.com/watch?v=${best.id}` : "");
        totalDur = Number(best.duration || 0);
        credit = String(best.uploader || best.channel || credit).slice(0, 34);
      }
    }

    if (!targetUrl) return null;

    const startSec = totalDur > 40 ? 6 : 2;
    const endSec = totalDur > 0 ? Math.min(totalDur, startSec + 26) : startSec + 26;
    await downloadClipToPath(
      {
        sourceType: "url",
        sourceUrl: targetUrl,
        sectionStartSec: startSec,
        sectionEndSec: endSec,
        totalDurationSec: totalDur || 60,
      },
      refRaw
    );
    if (!fs.existsSync(refRaw)) return null;
    await runCommand(ffmpegPath, [
      "-y",
      "-i",
      refRaw,
      "-an",
      "-vf",
      "fps=30,scale='min(1280,iw)':-2",
      "-c:v",
      "libx264",
      "-preset",
      "veryfast",
      "-crf",
      "22",
      "-g",
      "15",
      "-bf",
      "0",
      "-pix_fmt",
      "yuv420p",
      "-movflags",
      "+faststart",
      refFinal,
    ]);
    if (!fs.existsSync(refFinal)) return null;
    const info = await probeMedia(refFinal);
    if (!info.hasVideo || (info.durationSec || 0) < 3) return null;
    return {
      filePath: refFinal,
      filename: "ref-footage.mp4",
      relPath: `work/${projectId}/ref-footage.mp4`,
      durationSec: info.durationSec || 18,
      credit,
    };
  } catch (err) {
    console.warn(`[WORLD-NEWS] Optional reference video fetch skipped: ${err.message}`);
    return null;
  }
}

export async function publishWorldNews({ newsId = "", isDemo = false, isDry = false } = {}) {
  const db = readJsonSafe(NEWS_QUEUE_PATH, { updatedAt: "", stories: [] });
  let story = null;
  if (isDemo) {
    story = buildDemoNewsStory();
  } else if (newsId) {
    story = (db.stories || []).find((s) => s.id === newsId) || null;
  } else {
    story =
      (db.stories || []).find((s) => s.status === "APPROVED") ||
      (db.stories || []).find((s) => s.status === "PENDING") ||
      null;
  }

  if (!story) {
    throw new Error(`News story "${newsId || "APPROVED"}" not found in _queue/news.json.`);
  }

  const category = normalizeNewsCategory(story.category);
  const catMeta = CATEGORY_META[category] || CATEGORY_META.world;
  const projectId = `${new Date().toISOString().slice(0, 10)}_${toKebab(story.headline || story.id).slice(0, 34)}-${isDemo ? "newsdemo" : "news"}`;
  const workDir = path.join(PATHS.automation, ".tmp-autopilot", projectId);
  fs.mkdirSync(workDir, { recursive: true });

  console.log(`[WORLD-NEWS] Producing "${story.headline}" (${catMeta.label}, demo=${isDemo})...`);

  // Resolve/download real photos for every named subject
  const portraitCache = new Map();
  const mediaFiles = {};
  let imgCounter = 0;

  if (isDemo) {
    // Generate crisp colorful studio demo portraits via ffmpeg test patterns so offline demos render real visuals
    for (const s of story.subjects || []) {
      const pName = `demo-portrait-${++imgCounter}.jpg`;
      const pAbs = path.join(workDir, pName);
      const col = imgCounter % 2 === 1 ? "#1e3a8a" : "#7c2d12";
      await runCommand(ffmpegPath, [
        "-y",
        "-f",
        "lavfi",
        "-i",
        `color=c=${col}:s=600x720:d=1`,
        "-frames:v",
        "1",
        pAbs,
      ]);
      if (fs.existsSync(pAbs)) {
        mediaFiles[pName] = pAbs;
        portraitCache.set(s.name.toLowerCase(), `work/${projectId}/${pName}`);
      }
    }
  } else {
    const allSubjects = [];
    for (const s of story.subjects || []) allSubjects.push(s);
    for (const b of story.beats || []) {
      for (const s of b.subjects || []) allSubjects.push(s);
    }
    for (const subj of allSubjects) {
      const key = String(subj?.name || "").trim().toLowerCase();
      if (!key || portraitCache.has(key)) continue;
      let imgUrl = subj.imageUrl || "";
      if (!imgUrl) {
        const wikiHit = await resolveWikipediaPortrait(subj.name);
        if (wikiHit?.imageUrl) imgUrl = wikiHit.imageUrl;
      }
      if (imgUrl) {
        const fname = `subj-${++imgCounter}.jpg`;
        const abs = path.join(workDir, fname);
        if (await downloadImageSafe(imgUrl, abs)) {
          mediaFiles[fname] = abs;
          portraitCache.set(key, `work/${projectId}/${fname}`);
        }
      }
    }
  }

  let sharedHeroBgRel;
  if (!isDemo && story.heroImageUrl) {
    const heroAbs = path.join(workDir, "hero-bg.jpg");
    if (await downloadImageSafe(story.heroImageUrl, heroAbs)) {
      mediaFiles["hero-bg.jpg"] = heroAbs;
      sharedHeroBgRel = `work/${projectId}/hero-bg.jpg`;
    }
  }

  // Fetch or synthesize real moving news reference video footage so beats aren't static slides
  const refVideo = await fetchNewsReferenceVideo({ story, workDir, projectId, isDemo });
  if (refVideo?.filePath) {
    mediaFiles[refVideo.filename] = refVideo.filePath;
    console.log(
      `[WORLD-NEWS] Reference video ready (${refVideo.durationSec.toFixed(1)}s, credit="${refVideo.credit}").`
    );
  }

  const extraEntityWords = [
    ...(story.subjects || []).map((s) => s.name),
    ...(story.headline || "").split(/\s+/).filter((w) => w.length >= 5),
  ];

  const renderedBeats = [];
  const rawBeats = Array.isArray(story.beats) && story.beats.length > 0 ? story.beats : buildDemoNewsStory().beats;

  for (let i = 0; i < rawBeats.length; i++) {
    const b = rawBeats[i];
    const beatKey = `beat-${i + 1}`;
    const text = String(b.text || "").trim() || story.headline;

    const voAbs = path.join(workDir, `${beatKey}.mp3`);
    const synth = await synthesizeSpeechToMp3({
      text,
      outMp3Path: voAbs,
      voice: catMeta.edgeVoice,
      kokoroVoice: catMeta.defaultVoice,
      speed: 1.07,
    });

    let durSec = Math.max(2.4, text.split(/\s+/).length / 2.65 + 0.55);
    let audioRel;
    let words = [];
    if (synth.ok && fs.existsSync(voAbs)) {
      const info = await probeMedia(voAbs);
      if (info.durationSec > 0.5) durSec = info.durationSec + 0.3;
      mediaFiles[`${beatKey}.mp3`] = voAbs;
      audioRel = `work/${projectId}/${beatKey}.mp3`;
      try {
        const whDir = path.join(workDir, `wh-${beatKey}`);
        fs.mkdirSync(whDir, { recursive: true });
        const tr = await transcribeClip(voAbs, whDir);
        words = tr.words || [];
      } catch {}
    }

    if (words.length < 2) {
      const tokensList = text.split(/\s+/).filter(Boolean);
      const totalMs = Math.round(durSec * 1000) - 80;
      const step = Math.max(120, Math.floor(totalMs / Math.max(1, tokensList.length)));
      words = tokensList.map((w, j) => ({
        text: w,
        startMs: j * step,
        endMs: j === tokensList.length - 1 ? totalMs : (j + 1) * step,
      }));
    }

    const enrichedWords = enrichCaptionWordEmphasis(words, extraEntityWords);
    const captions = buildCaptionPages(enrichedWords, extraEntityWords);

    let bgRel = sharedHeroBgRel;
    if (!isDemo && b.visualPrompt) {
      const aiBgAbs = path.join(workDir, `${beatKey}-bg.png`);
      const aiHit = await generateFreeAiImage({
        prompt: `Vertical 9:16 sleek editorial broadcast photograph for ${catMeta.displayName}: ${b.visualPrompt}. Dramatic journalism lighting, clean framing, ZERO text overlays.`,
        outPath: aiBgAbs,
        width: 768,
        height: 1344,
        seed: 500 + i * 17,
      });
      if (aiHit?.path) {
        mediaFiles[`${beatKey}-bg.png`] = aiBgAbs;
        bgRel = `work/${projectId}/${beatKey}-bg.png`;
      }
    }

    const mappedSubjects = (b.subjects || []).map((s) => ({
      name: s.name,
      role: s.role,
      imageSrc: portraitCache.get(String(s.name || "").toLowerCase()) || undefined,
      accentColor: i % 2 === 0 ? catMeta.primary : catMeta.accent,
    }));

    const beatDurationFrames = Math.max(48, Math.round(durSec * FPS));
    let bgVideoSrc;
    let bgVideoStartFrame = 0;
    let videoCredit = "";
    if (refVideo?.relPath) {
      bgVideoSrc = refVideo.relPath;
      videoCredit = refVideo.credit || "";
      const refTotalFrames = Math.floor((refVideo.durationSec || 15) * FPS);
      const maxStart = Math.max(0, refTotalFrames - beatDurationFrames - 10);
      bgVideoStartFrame = maxStart > 0 ? Math.min(maxStart, Math.round(i * 4.2 * FPS) % maxStart) : 0;
    }

    renderedBeats.push({
      id: b.id || beatKey,
      text,
      visualPrompt: b.visualPrompt,
      bgImageSrc: bgRel,
      bgVideoSrc,
      bgVideoStartFrame,
      videoCredit,
      subjects: mappedSubjects,
      highlightStat: b.highlightStat || "",
      lowerThird: b.lowerThird || "",
      motion: b.motion || "zoom-in",
      transition: i === rawBeats.length - 1 ? "none" : b.transition || "slide",
      transitionFrames: 10,
      sfx: b.sfx || (i === 0 ? "boom" : "whoosh"),
      durationInFrames: beatDurationFrames,
      audioSrc: audioRel,
      captions,
    });
  }

  let musicRel;
  const musicDir = path.join(PATHS.automation, "public", "audio", "music");
  if (fs.existsSync(musicDir)) {
    const tracks = fs.readdirSync(musicDir).filter((f) => /\.(mp3|wav|m4a)$/i.test(f));
    if (tracks.length > 0) {
      musicRel = `audio/music/${tracks[Math.floor(Math.random() * tracks.length)]}`;
    }
  }

  const serveUrl = await getBundleUrl();
  const publicStageDir = path.join(serveUrl, "public", "work", projectId);
  fs.mkdirSync(publicStageDir, { recursive: true });
  for (const [fname, srcAbs] of Object.entries(mediaFiles)) {
    if (srcAbs && fs.existsSync(srcAbs)) {
      fs.copyFileSync(srcAbs, path.join(publicStageDir, fname));
    }
  }

  const inputProps = {
    projectId,
    category,
    headline: story.headline,
    kicker: "BREAKING",
    sourceName: story.sourceName || "QAB News Desk",
    brandName: tokens.brand.displayName,
    brandHandle: tokens.channel.handle,
    fps: FPS,
    durationInFrames: 0,
    beats: renderedBeats,
    musicSrc: musicRel,
    musicBaseVolume: 0.08,
  };

  const composition = await selectComposition({
    serveUrl,
    id: "QabNewsShort",
    inputProps,
  });

  const exportsDir = path.join(PATHS.shortsDir, projectId, "04_exports");
  fs.mkdirSync(exportsDir, { recursive: true });
  const rawMp4 = path.join(exportsDir, `${projectId}_PREMASTER.mp4`);
  const finalMp4 = path.join(exportsDir, `${projectId}_FINAL.mp4`);
  const thumbJpg = path.join(exportsDir, `${projectId}_THUMB.jpg`);

  console.log(`[WORLD-NEWS] Rendering ${composition.durationInFrames} frames (${(composition.durationInFrames / FPS).toFixed(1)}s) @ 1080x1920...`);
  let lastPct = -1;
  await renderMedia({
    composition,
    serveUrl,
    codec: "h264",
    crf: 18,
    pixelFormat: "yuv420p",
    outputLocation: rawMp4,
    inputProps,
    onProgress: ({ progress }) => {
      const pct = Math.floor(progress * 100);
      if (pct >= lastPct + 20 || pct === 100) {
        lastPct = pct;
        console.log(`[WORLD-NEWS] Render progress: ${pct}%`);
      }
    },
  });

  await runCommand(ffmpegPath, [
    "-y",
    "-i",
    rawMp4,
    "-c:v",
    "copy",
    "-af",
    "loudnorm=I=-14:TP=-1.0:LRA=11",
    "-c:a",
    "aac",
    "-b:a",
    "192k",
    finalMp4,
  ]);
  if (fs.existsSync(rawMp4)) fs.unlinkSync(rawMp4);

  await runCommand(ffmpegPath, [
    "-y",
    "-ss",
    "1.2",
    "-i",
    finalMp4,
    "-frames:v",
    "1",
    "-q:v",
    "3",
    thumbJpg,
  ]);

  fs.rmSync(publicStageDir, { recursive: true, force: true });
  console.log(`[WORLD-NEWS] Final MP4 ready: ${finalMp4}`);

  let youtubeUrl = "";
  if (!isDry && !isDemo && checkYouTubeAuthFiles().ready) {
    const viral = buildViralHashtagsAndTags({
      category,
      entities: (story.subjects || []).map((s) => s.name),
      headline: story.headline,
      baseTags: story.youtubeTags || [],
    });
    if (!process.env.YOUTUBE_CATEGORY_ID) {
      process.env.YOUTUBE_CATEGORY_ID = viral.youtubeCategoryId;
    }
    const up = await uploadShortToYouTube({
      projectId,
      videoPath: finalMp4,
      thumbnailPath: thumbJpg,
      formatLabel: `World News · ${catMeta.displayName}`,
      candidate: {
        clipId: `worldnews:${story.id}`,
        streamerName: (story.subjects?.[0]?.name || catMeta.displayName),
        streamerHandle: story.sourceName || tokens.channel.handle,
        platform: "NEWS",
        sourceUrl: story.sourceUrl || "",
        title: story.headline,
      },
      direction: {
        hookHeadline: story.hookHeadline || story.headline.toUpperCase(),
        youtubeTitle: story.viralTitle || `${story.headline.slice(0, 82)} #shorts`,
        youtubeDescription:
          story.youtubeDescription || `${story.headline}\n\n${viral.hashtagsLine}`,
        tags: viral.youtubeTags,
      },
    });
    youtubeUrl = up?.youtubeUrl || "";
  }

  if (!isDemo && Array.isArray(db.stories)) {
    const idx = db.stories.findIndex((s) => s.id === story.id);
    if (idx >= 0) {
      db.stories[idx].status = youtubeUrl ? "PUBLISHED" : isDry ? db.stories[idx].status : "RENDERED";
      if (youtubeUrl) db.stories[idx].youtubeUrl = youtubeUrl;
      db.stories[idx].updatedAt = new Date().toISOString();
      writeNewsDb(db);
    }
  }

  return { projectId, finalMp4, thumbJpg, youtubeUrl };
}

const isMain =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  const argv = process.argv.slice(2);
  const isScout = argv.includes("--scout");
  const isDemo = argv.includes("--demo");
  const isDry = argv.includes("--dry-run") || isDemo;
  const catArg =
    argv.find((a) => a.startsWith("--category="))?.split("=")[1] ||
    process.env.NEWS_CATEGORY ||
    "all";
  const idArg =
    argv.find((a) => a.startsWith("--publish-id="))?.split("=")[1] ||
    process.env.NEWS_ID ||
    "";

  if (isScout) {
    await scoutWorldwideNews({ category: catArg, limit: 8 });
  } else {
    await publishWorldNews({ newsId: idArg, isDemo, isDry });
  }
}
