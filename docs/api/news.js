import crypto from "node:crypto";
import { jsonResponse, verifySessionRequest } from "./_session.js";

const FEED_SOURCES = {
  world: [
    { name: "Sky News World", url: "https://feeds.skynews.com/feeds/rss/world.xml" },
    { name: "BBC World", url: "https://feeds.bbci.co.uk/news/world/rss.xml" },
    {
      name: "Google News World",
      url: "https://news.google.com/rss/headlines/section/topic/WORLD?hl=en-US&gl=US&ceid=US:en",
    },
  ],
  sports: [
    { name: "Sky News Sports", url: "https://feeds.skynews.com/feeds/rss/sports.xml" },
    { name: "BBC Sport", url: "https://feeds.bbci.co.uk/sport/rss.xml" },
    { name: "ESPN Top News", url: "https://www.espn.com/espn/rss/news" },
    {
      name: "Google News Sports",
      url: "https://news.google.com/rss/headlines/section/topic/SPORTS?hl=en-US&gl=US&ceid=US:en",
    },
  ],
  entertainment: [
    { name: "Sky News Entertainment", url: "https://feeds.skynews.com/feeds/rss/entertainment.xml" },
    {
      name: "BBC Entertainment",
      url: "https://feeds.bbci.co.uk/news/entertainment_and_arts/rss.xml",
    },
    {
      name: "Google News Entertainment",
      url: "https://news.google.com/rss/headlines/section/topic/ENTERTAINMENT?hl=en-US&gl=US&ceid=US:en",
    },
  ],
  politics: [
    { name: "Sky News Politics", url: "https://feeds.skynews.com/feeds/rss/politics.xml" },
    { name: "BBC Politics", url: "https://feeds.bbci.co.uk/news/politics/rss.xml" },
    {
      name: "Google News Politics",
      url: "https://news.google.com/rss/search?q=global+politics+OR+election+OR+summit+when:2d&hl=en-US&gl=US&ceid=US:en",
    },
  ],
  tech: [
    { name: "Sky News Tech", url: "https://feeds.skynews.com/feeds/rss/technology.xml" },
    { name: "BBC Technology", url: "https://feeds.bbci.co.uk/news/technology/rss.xml" },
    {
      name: "Google News Tech",
      url: "https://news.google.com/rss/headlines/section/topic/TECHNOLOGY?hl=en-US&gl=US&ceid=US:en",
    },
  ],
};

const CATEGORY_HASHTAGS = {
  world: ["#worldnews", "#breakingnews", "#globalnews", "#newsupdate", "#dailynews"],
  sports: ["#sportsnews", "#highlights", "#sportsshorts", "#athlete", "#breaking"],
  entertainment: ["#celebritynews", "#popculture", "#entertainment", "#musicnews", "#celeb"],
  politics: ["#politics", "#worldpolitics", "#breakingnews", "#government", "#headlines"],
  tech: ["#technews", "#ainews", "#innovation", "#future", "#trendingnow"],
};

const STOP_ENTITIES = new Set([
  "The", "This", "That", "After", "Before", "Amid", "Over", "Under", "Inside", "Breaking",
  "World", "Sports", "News", "Politics", "Entertainment", "Watch", "Live", "Why", "How",
  "What", "When", "Where", "Could", "Would", "Should", "First", "New", "Report", "Reports",
  "Reveals", "Says", "Said", "Gets", "Make", "Makes", "Monday", "Tuesday", "Wednesday",
  "Thursday", "Friday", "Saturday", "Sunday", "Google News", "BBC News", "BBC Sport",
  "Reuters", "Associated Press", "ESPN", "CNN", "Euro", "Dollar", "Pound", "Champions",
  "Premier", "League", "World Cup", "United States", "United Kingdom", "Breaking News",
  "Sky News", "Fox News", "The Guardian", "Daily Mail", "New York", "Behind", "Page Six",
  "Al Jazeera", "ANI News", "NBC News", "Ars Technica", "TrueAchievements", "TradingView",
  "Newsday", "Deccan Herald",
]);

const EDGE_ENTITY_STOPWORDS = new Set([
  "the", "see", "can", "for", "right", "you", "how", "why", "behind", "after", "before",
  "amid", "over", "under", "new", "news", "post", "herald", "times", "journal", "six",
  "sport", "sports", "ap", "bbc", "reuters", "al", "jazeera", "ani", "nbc", "cnn", "espn",
  "sky", "ars", "technica", "trueachievements", "tradingview", "newsday", "press", "play",
  "watch", "live", "read", "more", "here", "what", "who", "where", "when", "will", "says",
  "said", "tells", "with", "from", "into", "about", "tries", "save", "his", "her", "free",
  "mother", "woman", "london", "deccan", "global", "invest", "page",
]);

const TOPIC_STOPWORDS = new Set([
  "says", "said", "after", "over", "with", "from", "into", "that", "this", "will", "have",
  "been", "amid", "news", "report", "reports", "update", "live", "watch", "breaking",
  "could", "would", "should", "about", "their", "there", "they", "what", "when", "where",
  "which", "while", "more", "than", "then", "also", "just", "most", "some", "against",
  "during", "first", "latest", "story", "video",
]);

const BANNED_OPENING_RE =
  /^(?:here(?:'s| is)\s+what\s+(?:just\s+)?happened|everyone\s+is\s+talking\s+about|you\s+won(?:'|o)?t\s+believe|breaking\s+news(?:\s+today)?|today\s+we(?:'re|\s+are)\s+(?:talking|looking)\s+(?:about|at)|in\s+shocking\s+news|let(?:'s| us)\s+(?:take\s+a\s+look|dive\s+in)|in\s+a\s+(?:stunning|shocking)\s+turn)[,:.\s-]+/i;

const CLICHE_FILLER_RE =
  /\b(?:only\s+time\s+will\s+tell|everyone\s+is\s+(?:now\s+)?watching\s+(?:closely\s+)?(?:to\s+see\s+)?how\s+this|reminds\s+us\s+all\s+of|comment\s+below|what\s+do\s+you\s+think|stay\s+tuned\s+for\s+more)\b/i;

function extractTopicTokens(headline = "") {
  return String(headline || "")
    .toLowerCase()
    .replace(/['’]s\b/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !TOPIC_STOPWORDS.has(w));
}

function isSimilarHeadline(a = "", b = "") {
  const normA = String(a || "").toLowerCase().trim();
  const normB = String(b || "").toLowerCase().trim();
  if (!normA || !normB) return false;
  if (normA === normB) return true;
  const setA = new Set(extractTopicTokens(normA));
  const setB = new Set(extractTopicTokens(normB));
  if (setA.size === 0 || setB.size === 0) return false;
  let shared = 0;
  for (const tok of setA) if (setB.has(tok)) shared++;
  const jaccard = shared / Math.max(1, setA.size + setB.size - shared);
  const minSize = Math.min(setA.size, setB.size);
  return jaccard >= 0.5 || (minSize <= 5 && shared >= 3);
}

function sanitizeNewsBeats(rawBeats = [], headline = "", sourceName = "") {
  const kept = [];
  const prevSets = [];
  const cleanSrc = String(sourceName || "").toLowerCase().trim();
  for (const raw of Array.isArray(rawBeats) ? rawBeats : []) {
    let txt = String(raw?.text || "").replace(/\s+/g, " ").trim();
    txt = txt.replace(BANNED_OPENING_RE, "").trim();
    if (!txt) continue;
    const normTxt = txt.toLowerCase().replace(/[.!?]+$/, "").trim();
    if (cleanSrc && normTxt === cleanSrc) continue;
    if (txt.split(/\s+/).filter(Boolean).length < 4) continue;
    txt = txt.charAt(0).toUpperCase() + txt.slice(1);
    const tokSet = new Set(extractTopicTokens(txt));
    const dup = prevSets.some((prev) => {
      if (tokSet.size === 0 || prev.size === 0) return false;
      let shared = 0;
      for (const tok of tokSet) if (prev.has(tok)) shared++;
      return shared / Math.max(1, tokSet.size + prev.size - shared) >= 0.52;
    });
    if (dup) continue;
    prevSets.push(tokSet);
    kept.push({ ...raw, text: txt });
  }
  const nonFiller = kept.filter((b) => !CLICHE_FILLER_RE.test(b.text));
  const finalBeats = nonFiller.length >= 2 ? nonFiller : kept;
  if (finalBeats.length === 0 && headline) {
    finalBeats.push({ id: "beat-1", text: String(headline).trim() });
  }
  return finalBeats.map((b, idx) => ({
    ...b,
    id: b.id || `beat-${idx + 1}`,
    layout: b.layout || (idx % 2 === 1 ? "split" : "full"),
    transition: "none",
    sfx: b.sfx || (idx === 0 ? "boom" : "none"),
  }));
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
    if (m?.[1] && /^https?:\/\//i.test(m[1])) return decodeHtml(m[1]);
  }
  const imgTag = block.match(/src=["'](https?:\/\/[^"']+\.(?:jpg|jpeg|png|webp)[^"']*)["']/i);
  return imgTag?.[1] || "";
}

function parseRssXml(xml, feedName, category) {
  const items = [];
  for (const m of String(xml || "").matchAll(/<item>([\s\S]*?)<\/item>/gi)) {
    const block = m[1];
    const rawTitle = decodeHtml(extractXmlTag(block, "title"));
    if (!rawTitle || rawTitle.length < 14) continue;
    const link = decodeHtml(extractXmlTag(block, "link"));
    const pubDate = decodeHtml(extractXmlTag(block, "pubDate"));
    const rawDesc = extractXmlTag(block, "description");
    const explicitSource = decodeHtml(extractXmlTag(block, "source"));
    const heroImageUrl = extractRssImage(block);

    let headline = rawTitle;
    let sourceName = explicitSource || feedName;
    const dashIdx = rawTitle.lastIndexOf(" - ");
    if (dashIdx > 18) {
      headline = rawTitle.slice(0, dashIdx).trim();
      if (!explicitSource) sourceName = rawTitle.slice(dashIdx + 3).trim();
    }

    const isGoogleLinkSoup =
      /<ol|<li|news\.google\.com\/rss\/articles|&nbsp;<font/i.test(rawDesc);
    const decodedDesc = isGoogleLinkSoup ? "" : decodeHtml(rawDesc).slice(0, 280);
    const cleanSummary =
      !decodedDesc ||
      decodedDesc.length < 28 ||
      decodedDesc.toLowerCase() === sourceName.toLowerCase() ||
      decodedDesc.toLowerCase() === `${sourceName.toLowerCase()} see`
        ? ""
        : decodedDesc;

    const ts = pubDate ? Date.parse(pubDate) : NaN;
    items.push({
      category,
      headline,
      sourceName,
      sourceUrl: link,
      pubDate,
      pubTimestamp: Number.isNaN(ts) ? Date.now() : ts,
      summary: cleanSummary,
      heroImageUrl,
    });
  }
  return items;
}

function extractEntities(text = "") {
  const clean = String(text || "").replace(/['’]s\b/g, "");
  const out = [];
  const seen = new Set();
  for (const m of clean.matchAll(/\b([A-Z][a-zA-Z0-9-]{1,16}(?:\s+(?:de|van|von|al-|El|Mc|O')?[A-Z][a-zA-Z0-9-]{1,16}){1,2})\b/g)) {
    const name = m[1].trim();
    if (STOP_ENTITIES.has(name) || seen.has(name.toLowerCase())) continue;
    const words = name.split(/\s+/);
    const first = words[0]?.toLowerCase() || "";
    const last = words[words.length - 1]?.toLowerCase() || "";
    if (EDGE_ENTITY_STOPWORDS.has(first) || EDGE_ENTITY_STOPWORDS.has(last)) continue;
    seen.add(name.toLowerCase());
    out.push(name);
  }
  return out.slice(0, 3);
}

async function resolveWikiPortrait(name) {
  const headers = {
    "User-Agent": "QAB-NewsStudio/1.0 (https://github.com/alqabid/QAB)",
    Accept: "application/json",
  };
  try {
    const c1 = new AbortController();
    const t1 = setTimeout(() => c1.abort(), 3500);
    const sRes = await fetch(
      `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(name)}&srlimit=1&format=json`,
      { headers, signal: c1.signal }
    );
    clearTimeout(t1);
    if (!sRes.ok) return null;
    const sData = await sRes.json();
    const title = sData?.query?.search?.[0]?.title;
    if (!title) return null;

    const c2 = new AbortController();
    const t2 = setTimeout(() => c2.abort(), 3500);
    const pRes = await fetch(
      `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title.replace(/ /g, "_"))}`,
      { headers, signal: c2.signal }
    );
    clearTimeout(t2);
    if (!pRes.ok) return null;
    const sum = await pRes.json();
    const desc = String(sum.description || "");
    if (
      /\b(newspaper|news agency|television network|website|magazine|publication|broadcasting|currency|banknote|calendar year|day of the week|disambiguation|month of the year|unit of)\b/i.test(
        desc
      )
    ) {
      return null;
    }
    const imageUrl = sum?.thumbnail?.source || sum?.originalimage?.source || "";
    if (!imageUrl) return null;
    return {
      name,
      role: desc.slice(0, 44),
      imageUrl,
    };
  } catch {
    return null;
  }
}

function buildViralHashtags(category, entities = [], headline = "") {
  const base = new Set(["#shorts", "#viral", "#trending", ...(CATEGORY_HASHTAGS[category] || CATEGORY_HASHTAGS.world)]);
  for (const e of entities) {
    const token = String(e || "").replace(/[^a-zA-Z0-9\s]/g, "").trim().split(/\s+/).slice(0, 2).join("");
    if (token.length >= 2) base.add(`#${token}`);
  }
  for (const kw of (String(headline).match(/\b[A-Z][a-z]{3,13}\b/g) || []).slice(0, 3)) {
    if (!STOP_ENTITIES.has(kw)) base.add(`#${kw}`);
  }
  base.add("#fyp");
  return Array.from(base).slice(0, 12);
}

function stripJsonFences(text) {
  return String(text || "")
    .trim()
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
}

async function callOpenAiJson({ url, apiKey, model, systemPrompt, userPrompt }) {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), 20_000);
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        temperature: 0.7,
        max_tokens: 1800,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
      }),
      signal: c.signal,
    });
    if (!res.ok) return null;
    const data = await res.json();
    const raw = data?.choices?.[0]?.message?.content;
    return raw ? JSON.parse(stripJsonFences(raw)) : null;
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

async function callFreeLlmServerless({ systemPrompt, userPrompt }) {
  const hfToken = process.env.HF_TOKEN?.trim();
  if (hfToken) {
    for (const model of ["Qwen/Qwen2.5-72B-Instruct", "meta-llama/Llama-3.3-70B-Instruct"]) {
      const data = await callOpenAiJson({
        url: "https://router.huggingface.co/v1/chat/completions",
        apiKey: hfToken,
        model,
        systemPrompt,
        userPrompt,
      });
      if (data) return { data, provider: `huggingface:${model}` };
    }
  }
  const groqKey = process.env.GROQ_API_KEY?.trim();
  if (groqKey) {
    const data = await callOpenAiJson({
      url: "https://api.groq.com/openai/v1/chat/completions",
      apiKey: groqKey,
      model: "llama-3.3-70b-versatile",
      systemPrompt,
      userPrompt,
    });
    if (data) return { data, provider: "groq:llama-3.3-70b" };
  }
  const orKey = process.env.OPENROUTER_API_KEY?.trim();
  if (orKey) {
    const data = await callOpenAiJson({
      url: "https://openrouter.ai/api/v1/chat/completions",
      apiKey: orKey,
      model: "meta-llama/llama-3.3-70b-instruct:free",
      systemPrompt,
      userPrompt,
    });
    if (data) return { data, provider: "openrouter:llama-3.3-70b:free" };
  }
  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  if (geminiKey) {
    try {
      const c = new AbortController();
      const t = setTimeout(() => c.abort(), 20_000);
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(geminiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ role: "user", parts: [{ text: `${systemPrompt}\n\n${userPrompt}` }] }],
            generationConfig: { temperature: 0.7 },
          }),
          signal: c.signal,
        }
      );
      clearTimeout(t);
      if (res.ok) {
        const g = await res.json();
        const txt = g?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (txt) return { data: JSON.parse(stripJsonFences(txt)), provider: "gemini:2.5-flash" };
      }
    } catch {}
  }
  return null;
}

export async function GET(request) {
  if (!verifySessionRequest(request)) {
    return jsonResponse({ error: "Session locked. Unlock with your access key." }, 401);
  }
  try {
    const url = new URL(request.url);
    const reqCat = (url.searchParams.get("category") || "all").trim().toLowerCase();
    const cats =
      reqCat !== "all" && FEED_SOURCES[reqCat]
        ? [reqCat]
        : ["world", "sports", "entertainment", "politics", "tech"];

    const jobs = [];
    for (const cat of cats) {
      for (const feed of FEED_SOURCES[cat] || []) {
        jobs.push(
          (async () => {
            try {
              const c = new AbortController();
              const t = setTimeout(() => c.abort(), 5000);
              const res = await fetch(feed.url, {
                headers: { "User-Agent": "Mozilla/5.0 (compatible; QAB-NewsScout/1.0)" },
                signal: c.signal,
              });
              clearTimeout(t);
              if (!res.ok) return [];
              return parseRssXml(await res.text(), feed.name, cat);
            } catch {
              return [];
            }
          })()
        );
      }
    }

    const all = (await Promise.all(jobs)).flat();
    all.sort((a, b) => (b.pubTimestamp || 0) - (a.pubTimestamp || 0));

    const seen = new Set();
    const deduped = [];
    for (const item of all) {
      const k = item.headline.toLowerCase().trim();
      const id = `wn_${crypto.createHash("sha1").update(k).digest("hex").slice(0, 10)}`;
      if (seen.has(k) || deduped.some((prev) => isSimilarHeadline(prev.headline, item.headline))) continue;
      seen.add(k);
      deduped.push({ ...item, id });
    }

    // Interleave categories evenly
    const picks = [];
    if (reqCat === "all") {
      const byCat = Object.fromEntries(cats.map((c) => [c, deduped.filter((x) => x.category === c)]));
      let r = 0;
      while (picks.length < 10 && r < 6) {
        let any = false;
        for (const c of cats) {
          if (byCat[c][r] && picks.length < 10) {
            picks.push(byCat[c][r]);
            any = true;
          }
        }
        if (!any) break;
        r++;
      }
    } else {
      picks.push(...deduped.slice(0, 10));
    }

    // Resolve Wikipedia portraits cleanly in parallel for named entities across picks
    const stories = await Promise.all(
      picks.map(async (item) => {
        let entities = extractEntities(item.headline);
        if (entities.length === 0 && item.summary) {
          entities = extractEntities(item.summary);
        }
        const portraits = (await Promise.all(entities.slice(0, 2).map((n) => resolveWikiPortrait(n)))).filter(
          Boolean
        );
        const hashtags = buildViralHashtags(item.category, entities, item.headline);
        const cleanHead = item.headline;
        const cleanSum = String(item.summary || "").trim();
        const useSum = cleanSum.length > 24 && !isSimilarHeadline(cleanHead, cleanSum);
        const rawBeats = [
          {
            id: "beat-1",
            layout: "full",
            text: `${cleanHead}.`,
            speakerName: portraits[0]?.name || "",
            speakerRole: portraits[0]?.role || item.sourceName || "",
            subjects: portraits.slice(0, 1),
            transition: "none",
            sfx: "boom",
          },
          ...(useSum
            ? [
                {
                  id: "beat-2",
                  layout: "split",
                  text: cleanSum.slice(0, 185),
                  speakerName: portraits[1]?.name || portraits[0]?.name || "",
                  speakerRole: portraits[1]?.role || portraits[0]?.role || item.sourceName || "",
                  subjects: portraits.slice(0, 2),
                  transition: "none",
                  sfx: "none",
                },
              ]
            : []),
        ];
        return {
          id: item.id,
          category: item.category,
          headline: cleanHead,
          hookHeadline: cleanHead.toUpperCase().slice(0, 56),
          viralTitle: `${cleanHead.slice(0, 82)} #shorts`,
          summary: cleanSum || cleanHead,
          sourceName: item.sourceName,
          sourceUrl: item.sourceUrl,
          pubDate: item.pubDate,
          createdAt: new Date().toISOString(),
          heroImageUrl: item.heroImageUrl || portraits[0]?.imageUrl || "",
          subjects: portraits,
          hashtags,
          youtubeDescription: `${cleanHead}\n\nReported via ${item.sourceName}.\n\n${hashtags.join(" ")}`,
          beats: sanitizeNewsBeats(rawBeats, cleanHead, item.sourceName),
          status: "PENDING",
          youtubeUrl: "",
        };
      })
    );

    return jsonResponse({ stories, fetchedAt: new Date().toISOString() }, 200);
  } catch (err) {
    console.error("[api/news GET]", err);
    return jsonResponse({ error: err?.message || "Live news scan failed." }, 500);
  }
}

export async function POST(request) {
  if (!verifySessionRequest(request)) {
    return jsonResponse({ error: "Session locked. Unlock with your access key." }, 401);
  }
  try {
    const body = await request.json();
    const story = body?.story || {};
    const headline = String(story.headline || "").trim();
    if (!headline) {
      return jsonResponse({ error: "Missing news story headline." }, 400);
    }
    const category = FEED_SOURCES[story.category] ? story.category : "world";
    const subjects = Array.isArray(story.subjects) ? story.subjects : [];
    const hashtagsBase = buildViralHashtags(
      category,
      subjects.map((s) => s.name),
      headline
    );

    const systemPrompt = `You are a concise, high-impact broadcast news producer (Sky News / BBC Reels Shorts style) for QAB (@qabid1).
Write a straightforward, punchy 18-30 second news Short based ONLY on verified facts provided.
STRICT RULES:
1. START DIRECTLY WITH THE NEWS FACT AT SECOND 0: Beat 1 must state WHO did WHAT immediately. NEVER start with meta-intros ("Here is what happened", "You won't believe", "Everyone is talking about", "Breaking news today", "Today we look at").
2. ZERO REPETITION ACROSS BEATS: Every beat MUST deliver NEW information (Beat 1 = core lead fact; Beat 2 = exact quote, trigger, or key figure response; Beat 3 = concrete impact or next step). NEVER rephrase Beat 1 in Beat 2. NEVER pad with clichés ("only time will tell", "everyone is watching", "comment below").
3. Return strict JSON ONLY with: { "hookHeadline": string, "viralTitle": string (<= 90 chars ending with #shorts), "summary": string, "hashtags": string[], "videoQueries": string[], "beats": [{ "id": string, "text": string, "layout": "full"|"split", "speakerName": string, "speakerRole": string, "subjectNames": string[], "visualPrompt": string }] }`;

    const userPrompt = `Category: ${category}
Headline: ${headline}
Source: ${story.sourceName || "Global News"}
Details: ${story.summary || headline}
Named People In Story: ${subjects.map((s) => `${s.name}${s.role ? ` (${s.role})` : ""}`).join(", ") || "None"}`;

    const llm = await callFreeLlmServerless({ systemPrompt, userPrompt });
    if (!llm?.data || !Array.isArray(llm.data.beats)) {
      return jsonResponse(
        {
          story: {
            ...story,
            hashtags: hashtagsBase,
            provider: "deterministic-fallback",
          },
        },
        200
      );
    }

    const d = llm.data;
    const rawBeats = d.beats.slice(0, 4).map((b, i) => {
      const names = Array.isArray(b.subjectNames) ? b.subjectNames : [];
      const matched = [];
      for (const n of names) {
        const hit = subjects.find((s) => s.name.toLowerCase() === String(n).toLowerCase());
        if (hit) matched.push(hit);
      }
      if (matched.length === 0 && subjects.length > 0) {
        matched.push(subjects[i % subjects.length]);
      }
      return {
        id: b.id || `beat-${i + 1}`,
        layout: b.layout === "split" || i % 2 === 1 ? "split" : "full",
        text: String(b.text || "").trim() || headline,
        speakerName: String(b.speakerName || matched[0]?.name || "").trim(),
        speakerRole: String(b.speakerRole || matched[0]?.role || "").trim(),
        subjects: matched.slice(0, 2),
        visualPrompt: String(b.visualPrompt || headline).trim(),
        transition: "none",
        sfx: i === 0 ? "boom" : "none",
      };
    });
    const mappedBeats = sanitizeNewsBeats(rawBeats, headline, story.sourceName);
    const videoQueries = Array.isArray(d.videoQueries)
      ? d.videoQueries.map((q) => String(q || "").trim()).filter(Boolean).slice(0, 3)
      : [];

    const hashtags = Array.from(
      new Set([
        ...(Array.isArray(d.hashtags)
          ? d.hashtags.map((h) => (String(h).startsWith("#") ? String(h) : `#${h}`))
          : []),
        ...hashtagsBase,
      ])
    ).slice(0, 12);

    return jsonResponse(
      {
        story: {
          ...story,
          hookHeadline: String(d.hookHeadline || story.hookHeadline || headline).toUpperCase().slice(0, 60),
          viralTitle: String(d.viralTitle || story.viralTitle || `${headline.slice(0, 80)} #shorts`).slice(0, 95),
          summary: String(d.summary || story.summary || headline).slice(0, 240),
          hashtags,
          videoQueries,
          youtubeDescription: `${headline}\n\n${d.summary || story.summary || ""}\n\n${hashtags.join(" ")}`,
          beats: mappedBeats,
          provider: llm.provider,
        },
      },
      200
    );
  } catch (err) {
    console.error("[api/news POST]", err);
    return jsonResponse({ error: err?.message || "Failed to write viral news script." }, 500);
  }
}
