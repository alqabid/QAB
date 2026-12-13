import fs from "node:fs";
import path from "node:path";
import { ffmpegPath, runCommand } from "./env.mjs";

const UA = "QABDocumentaryEngine/1.0 (https://qab-studio-sage.vercel.app)";

const MUSICIAN_RE =
  /\b(singer|rapper|musician|songwriter|record producer|music producer|disc jockey|dj|vocalist|composer|recording artist|afrobeats artist|pop star|hip hop artist)\b/i;

const QUERY_STOPWORDS = new Set([
  "The",
  "This",
  "That",
  "These",
  "Those",
  "When",
  "Where",
  "While",
  "After",
  "Before",
  "During",
  "Since",
  "Until",
  "However",
  "Although",
  "Because",
  "Through",
  "Inside",
  "Beyond",
  "Against",
  "Between",
  "Another",
  "Chapter",
  "Origins",
  "Early",
  "Full",
  "Story",
  "Inside",
  "Rise",
  "Fall",
  "Born",
  "Later",
  "First",
  "Second",
  "Third",
  "Many",
  "Most",
  "Some",
  "With",
  "From",
  "Into",
  "Over",
  "Under",
  "Their",
  "About",
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
]);

/**
 * Returns true if the documentary subject is primarily a musician, singer, rapper, or producer.
 */
export function detectMusicianSubject(research = {}, topic = "") {
  const occs = Array.isArray(research?.bioFacts?.occupations) ? research.bioFacts.occupations.join(" ") : "";
  const desc = String(research?.description || "");
  const extract = String(research?.extract || "").slice(0, 1200);
  const combined = `${topic} ${desc} ${occs} ${extract}`;
  if (MUSICIAN_RE.test(`${topic} ${desc} ${occs}`)) return true;
  if (Array.isArray(research?.verifiedSocials) && research.verifiedSocials.some((s) => s?.platform === "spotify")) {
    return /\b(album|song|singles|discography|tour|record|grammy|billboard|music)\b/i.test(combined);
  }
  return false;
}

/**
 * Extracts entity/location/event-specific visual search queries from a beat's spoken narration
 * so visuals match what is actually mentioned in that beat.
 */
export function extractBeatVisualQueries(beat = {}, canonicalTitle = "", research = {}) {
  const narration = String(beat?.narration || "").trim();
  const title = String(beat?.onScreenTitle || "").trim();
  const subject = String(canonicalTitle || research?.canonicalTitle || "").trim();
  const subjectWords = new Set(subject.toLowerCase().split(/\s+/).filter(Boolean));

  const entities = [];
  const seen = new Set();

  // Multi-word and single capitalized phrases (excluding sentence-initial stopwords)
  const capRe = /\b([A-Z][A-Za-z0-9'’.-]+(?:\s+(?:of|the|for|and|in|at|de|la)?\s*[A-Z][A-Za-z0-9'’.-]+){0,3})\b/g;
  const textPool = `${title}. ${narration}`;
  for (const m of textPool.matchAll(capRe)) {
    const raw = m[1].trim().replace(/[.,;:!?]+$/, "");
    if (!raw || raw.length < 3) continue;
    const firstWord = raw.split(/\s+/)[0];
    if (QUERY_STOPWORDS.has(raw) || (raw.split(/\s+/).length === 1 && QUERY_STOPWORDS.has(firstWord))) {
      continue;
    }
    const lower = raw.toLowerCase();
    if (subject && subject.toLowerCase().includes(lower) && raw.split(/\s+/).length === 1) continue;
    if (raw.split(/\s+/).every((w) => subjectWords.has(w.toLowerCase()))) continue;
    if (seen.has(lower)) continue;
    seen.add(lower);
    entities.push(raw);
  }

  const queries = [];
  const explicit = String(beat?.visualQuery || "").trim();
  for (const ent of entities.slice(0, 2)) {
    queries.push(subject ? `${ent} ${subject}` : ent);
  }
  if (explicit && !queries.some((q) => q.toLowerCase() === explicit.toLowerCase())) {
    queries.push(explicit);
  }
  if (queries.length === 0 && (title || subject)) {
    queries.push(`${subject} ${title}`.trim());
  }
  return queries.slice(0, 3);
}

/**
 * Downloads a verified editorial image for an entity or place mentioned in a narration beat
 * via Wikipedia REST Summary / OpenSearch (zero API keys).
 */
export async function fetchBeatEntityImage(query, outPath) {
  const cleanQ = String(query || "").trim();
  if (!cleanQ) return null;

  const fetchJson = async (url, timeoutMs = 7000) => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        headers: { "User-Agent": UA, Accept: "application/json" },
        signal: ctrl.signal,
      });
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  };

  try {
    const searchUrl =
      `https://en.wikipedia.org/w/api.php?action=opensearch&search=${encodeURIComponent(cleanQ)}` +
      `&limit=3&namespace=0&format=json`;
    const osRes = await fetchJson(searchUrl);
    const titles = Array.isArray(osRes?.[1]) ? osRes[1] : [];

    for (const pageTitle of titles) {
      const summaryUrl = `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(
        String(pageTitle).replace(/\s+/g, "_")
      )}`;
      const summary = await fetchJson(summaryUrl);
      const imgUrl = summary?.originalimage?.source || summary?.thumbnail?.source || "";
      if (!imgUrl || !/^https?:\/\//i.test(imgUrl) || /\.svg(\?|$)/i.test(imgUrl)) continue;

      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 9000);
      try {
        const imgRes = await fetch(imgUrl, {
          headers: { "User-Agent": UA, Accept: "image/*" },
          signal: ctrl.signal,
        });
        if (!imgRes.ok) continue;
        const ctype = String(imgRes.headers.get("content-type") || "").toLowerCase();
        if (!ctype.startsWith("image/") || ctype.includes("svg")) continue;
        const buf = Buffer.from(await imgRes.arrayBuffer());
        if (buf.length < 14_000) continue;
        fs.mkdirSync(path.dirname(outPath), { recursive: true });
        fs.writeFileSync(outPath, buf);
        return { path: outPath, credit: `Archive · ${pageTitle}` };
      } catch {
        continue;
      } finally {
        clearTimeout(timer);
      }
    }
  } catch {}
  return null;
}

/**
 * Extracts a clean, complete sentence/clause from narration without mid-sentence truncation.
 */
export function pickCleanEditorialHighlight(narration = "", fallbackTitle = "") {
  const text = String(narration || "").replace(/\s+/g, " ").trim();
  if (!text) return String(fallbackTitle || "").trim();
  const sentences = text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 24);
  if (sentences.length > 0) {
    const ideal = sentences.find((s) => s.length >= 38 && s.length <= 135) || sentences[0];
    if (ideal.length <= 145) return ideal;
    const sliced = ideal.slice(0, 142).replace(/\s+\S*$/, "");
    return `${sliced}…`;
  }
  if (text.length <= 145) return text;
  return `${text.slice(0, 142).replace(/\s+\S*$/, "")}…`;
}

/**
 * Fetches up to `maxSnippets` official 30s iTunes track previews for musician subjects,
 * transcodes cleanly to faded 6-second MP3 snippets + downloads album cover art.
 */
export async function fetchArtistMusicSnippets({
  artistName,
  beats = [],
  workDir,
  publicStageDir,
  projectId,
  maxSnippets = 2,
}) {
  const artist = String(artistName || "").trim();
  if (!artist || !Array.isArray(beats) || beats.length === 0) return [];

  const results = [];
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 9000);
  let tracks = [];
  try {
    const url = `https://itunes.apple.com/search?term=${encodeURIComponent(artist)}&media=music&entity=song&limit=12`;
    const res = await fetch(url, { headers: { "User-Agent": UA }, signal: ctrl.signal });
    if (res.ok) {
      const data = await res.json();
      const artistLower = artist.toLowerCase();
      const firstToken = artistLower.split(/\s+/)[0];
      tracks = (Array.isArray(data?.results) ? data.results : []).filter((t) => {
        const ta = String(t?.artistName || "").toLowerCase();
        return Boolean(t?.previewUrl && t?.trackName) && (ta.includes(artistLower) || (firstToken.length >= 3 && ta.includes(firstToken)));
      });
    }
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }

  if (tracks.length === 0) return [];

  const usedBeatIndices = new Set();
  const musicBeatOrder = beats
    .map((b, idx) => {
      const txt = `${b?.onScreenTitle || ""} ${b?.narration || ""}`.toLowerCase();
      const score =
        (/\b(song|single|album|track|hit|music|grammy|stadium|tour|concert|chart|spotify|stream|voice|sound)\b/.test(txt) ? 4 : 0) +
        (idx >= 1 && idx < beats.length - 1 ? 2 : 0);
      return { idx, score, txt };
    })
    .sort((a, b) => b.score - a.score);

  const usedTrackIds = new Set();

  // First pair tracks explicitly mentioned by name in beat narration, then fill top tracks
  const orderedTracks = [...tracks];
  for (let pass = 0; pass < 2 && results.length < maxSnippets; pass++) {
    for (const track of orderedTracks) {
      if (results.length >= maxSnippets) break;
      const trackId = String(track.trackId || track.trackName);
      if (usedTrackIds.has(trackId)) continue;

      const cleanTrack = String(track.trackName || "").replace(/\s*\([^)]*\)\s*/g, " ").trim().toLowerCase();
      let targetIdx = -1;

      if (pass === 0 && cleanTrack.length >= 4) {
        const hit = musicBeatOrder.find((m) => !usedBeatIndices.has(m.idx) && m.txt.includes(cleanTrack));
        if (hit) targetIdx = hit.idx;
        else continue;
      } else if (pass === 1) {
        const hit = musicBeatOrder.find((m) => !usedBeatIndices.has(m.idx));
        if (hit) targetIdx = hit.idx;
      }

      if (targetIdx < 0) continue;

      const idxLabel = results.length + 1;
      const rawM4a = path.join(workDir, `snippet-${idxLabel}.m4a`);
      const outMp3 = path.join(publicStageDir, `music-snippet-${idxLabel}.mp3`);
      const outCover = path.join(publicStageDir, `music-cover-${idxLabel}.jpg`);

      try {
        const ac = new AbortController();
        const at = setTimeout(() => ac.abort(), 10000);
        const audioRes = await fetch(track.previewUrl, { headers: { "User-Agent": UA }, signal: ac.signal });
        clearTimeout(at);
        if (!audioRes.ok) continue;
        const buf = Buffer.from(await audioRes.arrayBuffer());
        if (buf.length < 15_000) continue;
        fs.mkdirSync(workDir, { recursive: true });
        fs.writeFileSync(rawM4a, buf);

        await runCommand(ffmpegPath, [
          "-y",
          "-i",
          rawM4a,
          "-t",
          "6",
          "-af",
          "afade=t=in:st=0:d=0.6,afade=t=out:st=4.8:d=1.2,highpass=f=70,loudnorm=I=-16",
          "-c:a",
          "libmp3lame",
          "-b:a",
          "160k",
          outMp3,
        ]);
        if (!fs.existsSync(outMp3) || fs.statSync(outMp3).size < 10_000) continue;

        let coverRel = "";
        const artUrl = String(track.artworkUrl100 || track.artworkUrl60 || "").replace(/100x100bb/i, "600x600bb");
        if (artUrl) {
          try {
            const ic = new AbortController();
            const it = setTimeout(() => ic.abort(), 7000);
            const artRes = await fetch(artUrl, { headers: { "User-Agent": UA }, signal: ic.signal });
            clearTimeout(it);
            if (artRes.ok) {
              const ib = Buffer.from(await artRes.arrayBuffer());
              if (ib.length > 5_000) {
                fs.writeFileSync(outCover, ib);
                coverRel = `doc-assets/${projectId}/music-cover-${idxLabel}.jpg`;
              }
            }
          } catch {}
        }

        usedBeatIndices.add(targetIdx);
        usedTrackIds.add(trackId);
        const relYear = String(track.releaseDate || "").slice(0, 4);
        results.push({
          matchedBeatIndex: targetIdx,
          audioRel: `doc-assets/${projectId}/music-snippet-${idxLabel}.mp3`,
          coverRel: coverRel || undefined,
          trackName: String(track.trackName || "").trim(),
          artistName: String(track.artistName || artist).trim(),
          releaseYear: /^\d{4}$/.test(relYear) ? relYear : undefined,
        });
      } catch {}
    }
  }

  return results;
}

/**
 * Deterministically picks a smooth ambient soundtrack tailored to documentary tone & subject,
 * varying smoothly across different documentaries.
 */
export function pickDocumentaryScore({ tone = "investigative", isMusician = false, topic = "", musicDir = "" } = {}) {
  const tonePools = {
    investigative: ["doc-noir-piano.mp3", "doc-rise-tension.mp3"],
    prestige: ["doc-warm-biography.mp3", "doc-noir-piano.mp3"],
    "rise-and-fall": ["doc-rise-tension.mp3", "doc-noir-piano.mp3"],
    "tech-empire": ["doc-tech-ambient.mp3", "doc-noir-piano.mp3"],
  };
  const pool = isMusician
    ? ["doc-soul-lofi.mp3", "doc-warm-biography.mp3"]
    : tonePools[tone] || ["doc-noir-piano.mp3", "doc-warm-biography.mp3"];

  const topicStr = String(topic || "");
  let hash = 0;
  for (let i = 0; i < topicStr.length; i++) {
    hash = (hash * 31 + topicStr.charCodeAt(i)) >>> 0;
  }

  const ordered = [];
  for (let i = 0; i < pool.length; i++) {
    ordered.push(pool[(hash + i) % pool.length]);
  }
  ordered.push("doc-noir-piano.mp3", "cinema-drama-bed.mp3");

  for (const file of ordered) {
    if (!musicDir || fs.existsSync(path.join(musicDir, file))) {
      return `audio/music/${file}`;
    }
  }
  return undefined;
}
