import crypto from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  isPermissionCleared,
  loadPermissions,
  loadProcessedClips,
  toKebab,
} from "./lib/env.mjs";

const STREAMER_ALIASES = {
  ishowspeed: ["ishowspeed", "speed"],
  "kai-cenat": ["kai cenat", "cenat"],
  "duke-dennis": ["duke dennis"],
  "adin-ross": ["adin ross"],
  ray: ["rayasianboy", "ray"],
  rakai: ["rakai", "2xrakai"],
  tota: ["tota", "totamc"],
  n3on: ["n3on", "neon"],
  tylil: ["tylil"],
  "shank-comics": ["shank comics", "shankcomics", "shank"],
};

function decodeHtmlEntities(str) {
  return String(str || "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_, num) => String.fromCharCode(Number(num)))
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractTag(block, tag) {
  const match = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i"));
  return match ? match[1].trim() : "";
}

function parseRssItems(xml) {
  const items = [];
  const matches = String(xml || "").matchAll(/<item>([\s\S]*?)<\/item>/gi);
  for (const m of matches) {
    const block = m[1];
    const rawTitle = decodeHtmlEntities(extractTag(block, "title"));
    const link = decodeHtmlEntities(extractTag(block, "link"));
    const pubDate = decodeHtmlEntities(extractTag(block, "pubDate"));
    const rawDesc = decodeHtmlEntities(extractTag(block, "description"));
    const explicitSource = decodeHtmlEntities(extractTag(block, "source"));

    if (!rawTitle) continue;

    // Google News appends " - Source Name" to <title>
    let headline = rawTitle;
    let sourceName = explicitSource || "Google News";
    const dashIdx = rawTitle.lastIndexOf(" - ");
    if (dashIdx > 18) {
      headline = rawTitle.slice(0, dashIdx).trim();
      if (!explicitSource) {
        sourceName = rawTitle.slice(dashIdx + 3).trim();
      }
    }

    items.push({
      headline,
      sourceName,
      sourceUrl: link,
      pubDate,
      summary: rawDesc.slice(0, 280),
    });
  }
  return items;
}

function matchClearedStreamers(text, clearedStreamers) {
  const lower = String(text || "").toLowerCase();
  const matched = [];
  for (const row of clearedStreamers) {
    const slug = toKebab(row.Streamer_Name);
    const aliases = STREAMER_ALIASES[slug] || [row.Streamer_Name.toLowerCase()];
    const hit = aliases.some((alias) => {
      const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      return new RegExp(`\\b${escaped}\\b`, "i").test(lower);
    });
    if (hit) {
      matched.push(row);
    }
  }
  return matched;
}

async function fetchGoogleNewsBatch(streamerNames) {
  const orClause = streamerNames.map((name) => `"${name}"`).join(" OR ");
  const query = `(${orClause}) streamer`;
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(
    query
  )}&hl=en-US&gl=US&ceid=US:en`;

  const res = await fetch(url, {
    headers: {
      "User-Agent": "Mozilla/5.0 (compatible; QAB-NewsScout/1.0)",
    },
  });
  if (!res.ok) {
    throw new Error(`Google News RSS HTTP ${res.status}`);
  }
  const xml = await res.text();
  return parseRssItems(xml);
}

export async function findNewsCandidates() {
  const permissions = loadPermissions();
  const clearedStreamers = permissions.filter((row) =>
    isPermissionCleared(row.Policy_Status)
  );

  if (clearedStreamers.length === 0) {
    return { candidates: [], clearedCount: 0 };
  }

  const processedSet = new Set(loadProcessedClips().map((x) => x.clipId));
  const names = clearedStreamers.map((r) => r.Streamer_Name);

  // Split into batches of 5 so Google News RSS queries stay clean and diverse
  const batches = [];
  for (let i = 0; i < names.length; i += 5) {
    batches.push(names.slice(i, i + 5));
  }

  const allRaw = [];
  for (const batch of batches) {
    try {
      const items = await fetchGoogleNewsBatch(batch);
      allRaw.push(...items);
    } catch (err) {
      console.warn(`[NEWS] RSS fetch failed for batch (${batch.join(", ")}): ${err.message}`);
    }
  }

  const maxAgeMs = 14 * 24 * 3600 * 1000;
  const now = Date.now();
  const seenIds = new Set();
  const candidates = [];

  for (const item of allRaw) {
    const hash = crypto
      .createHash("sha1")
      .update(item.headline.toLowerCase())
      .digest("hex")
      .slice(0, 12);
    const clipId = `news:${hash}`;
    if (seenIds.has(clipId) || processedSet.has(clipId)) continue;
    seenIds.add(clipId);

    const parsedDate = item.pubDate ? Date.parse(item.pubDate) : NaN;
    if (!Number.isNaN(parsedDate) && now - parsedDate > maxAgeMs) continue;

    const matchedRows = matchClearedStreamers(
      `${item.headline} ${item.summary}`,
      clearedStreamers
    );
    if (matchedRows.length === 0) continue;

    const primaryRow = matchedRows[0];
    const handle = primaryRow.Streamer_Name.replace(/[^a-zA-Z0-9]/g, "").toUpperCase();

    candidates.push({
      clipId,
      format: "news",
      streamerName: primaryRow.Streamer_Name,
      streamerHandle: `@${handle}`,
      matchedStreamers: matchedRows.map((r) => r.Streamer_Name),
      platform: "NEWS",
      headline: item.headline,
      title: item.headline,
      sourceName: item.sourceName,
      sourceUrl: item.sourceUrl,
      pubDate: item.pubDate,
      pubTimestamp: Number.isNaN(parsedDate) ? 0 : parsedDate,
      summary: item.summary,
      policyStatus: primaryRow.Policy_Status,
      permissionProofUrl: primaryRow.Permission_Proof_URL,
    });
  }

  candidates.sort((a, b) => b.pubTimestamp - a.pubTimestamp);
  const topCandidates = candidates.slice(0, 6);
  await Promise.all(
    topCandidates.map(async (cand) => {
      try {
        const q = `${cand.streamerName} ${cand.headline.split(/\s+/).slice(0, 6).join(" ")}`;
        const bingUrl = `https://www.bing.com/news/search?q=${encodeURIComponent(q)}&format=rss`;
        const res = await fetch(bingUrl, {
          headers: { "User-Agent": "Mozilla/5.0 (compatible; QAB-NewsScout/1.0)" },
        });
        if (!res.ok) return;
        const xml = await res.text();
        const related = parseRssItems(xml).slice(0, 4);
        if (related.length > 0) {
          cand.researchContext = related
            .map((r) => `- [${r.sourceName}] ${r.headline}: ${r.summary}`)
            .join("\n")
            .slice(0, 1200);
        }
      } catch {
        // Non-fatal research enrichment
      }
    })
  );

  return {
    candidates,
    clearedCount: clearedStreamers.length,
  };
}

const isMain =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const result = await findNewsCandidates();
  console.log("");
  console.log(
    `[NEWS] Cleared streamers: ${result.clearedCount} | Fresh news stories: ${result.candidates.length}`
  );
  for (const item of result.candidates.slice(0, 6)) {
    console.log(
      `  - [${item.matchedStreamers.join(", ")}] ${item.headline} (${item.sourceName} · ${item.pubDate})`
    );
  }
}
