import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { GoogleGenAI } from "@google/genai";
import {
  PATHS,
  commandExists,
  ffmpegPath,
  isPermissionCleared,
  loadPermissions,
  loadProcessedClips,
  loadProposals,
  runCommand,
  toKebab,
  ytDlpCmd,
} from "./lib/env.mjs";
import { buildSeenTracker, normalizeTitleKey } from "./lib/curation.mjs";
import { getGeminiTextModels } from "./lib/gemini.mjs";
import { generateFreeLlmJson } from "./lib/free-llm.mjs";
import { isSameStreamer, normalizeStreamerKey } from "./authenticity.mjs";

const NON_GAMING_TWITCH_GAME_IDS = new Set([
  "509658", // Just Chatting
  "509672", // IRL
  "509663", // Special Events
  "417752", // Talk Shows & Podcasts
  "26936", // Music
  "518203", // Sports
  "509667", // Food & Drink
  "509670", // Science & Tech
  "509660", // Art
  "509673", // Fitness & Health
  "116747788", // Pools, Hot Tubs, and Beaches
  "509659", // ASMR
  "509664", // Travel & Outdoors
  "509671", // Beauty & Body Art
]);

const NON_GAMING_GAME_NAMES = new Set([
  "just chatting",
  "irl",
  "special events",
  "talk shows & podcasts",
  "music",
  "sports",
  "food & drink",
  "travel & outdoors",
  "fitness & health",
  "art",
  "asmr",
  "watch parties",
  "science & tech",
  "beauty & body art",
]);

const GAMING_TITLE_RE =
  /\b(fortnite|valorant|warzone|minecraft|gta\s*rp|gta\s*5|gta\s*v|nba\s*2k|2k2\d|fifa|ea\s*fc|roblox|elden\s*ring|apex\s*legends|call\s*of\s*duty|league\s*of\s*legends|counter[- ]strike|cs2|rocket\s*league|madden|ranked\s*match|aimbot|wager\s*match|boss\s*fight|killstreak|1v1\s*build|clutch\s*1v)\b/i;

const TOPIC_KEYWORDS = {
  funny: ["funny", "laugh", "crying", "lmao", "hilarious", "joke", "prank", "troll", "react", "wild", "fail", "freak"],
  irl: ["irl", "street", "public", "mall", "car", "fan", "meet", "collab", "party", "outside", "house", "tour", "date"],
  awkward: ["awkward", "cringe", "freeze", "silent", "weird", "caught", "embarrassing", "exposed", "uncomfortable", "pause"],
  roast: ["roast", "cooked", "ratio", "argument", "beef", "pressed", "mad", "flame", "violated", "clown", "liar", "drama"],
  rizz: ["rizz", "girl", "girls", "date", "dating", "crush", "flirt", "love", "phone", "number", "baddie"],
  fashion: ["fashion", "drip", "outfit", "fit", "shoes", "chain", "hair", "haircut", "jacket", "fitcheck", "style"],
  sports: ["basketball", "soccer", "football", "boxing", "fight", "sparring", "gym", "race", "sprint", "court", "dunk", "goal", "1v1", "backflip"],
  music: ["song", "sing", "singing", "rap", "freestyle", "beat", "studio", "dance", "concert", "mic"],
  gaming: ["game", "gaming", "fortnite", "gta", "valorant", "2k", "minecraft", "roblox", "cod", "warzone", "clutch", "rage", "ranked"],
};

export function isGamingClip(cand) {
  if (!cand) return false;
  const gName = String(cand.gameName || "").trim().toLowerCase();
  const gId = String(cand.gameId || "").trim();
  const title = String(cand.title || "");
  if (gName) {
    return !NON_GAMING_GAME_NAMES.has(gName);
  }
  if (gId && gId !== "0") {
    return !NON_GAMING_TWITCH_GAME_IDS.has(gId);
  }
  return GAMING_TITLE_RE.test(title);
}

export function scoreCandidateForTopic(cand, preferredTopic = "No Gaming") {
  const topic = String(preferredTopic || "No Gaming").trim().toLowerCase();
  const gaming = isGamingClip(cand);
  const text = `${cand?.title || ""} ${cand?.gameName || ""}`.toLowerCase();

  if (/\bgaming\b|\bgames\b/.test(topic) && !/no[\s-]?gaming/.test(topic)) {
    return gaming ? 100 : -40;
  }
  if (topic === "all" || topic === "all kinds" || topic === "mixed") {
    return gaming ? 0 : 15;
  }

  let score = gaming ? -250 : 50;
  for (const [key, kws] of Object.entries(TOPIC_KEYWORDS)) {
    if (key === "gaming") continue;
    if (topic.includes(key) || (key === "irl" && /no[\s-]?gaming/.test(topic))) {
      for (const kw of kws) {
        if (text.includes(kw)) score += 45;
      }
    }
  }
  if (/no[\s-]?gaming/.test(topic)) {
    for (const kw of TOPIC_KEYWORDS.funny) {
      if (text.includes(kw)) score += 25;
    }
  }
  const customWords = topic
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !["no", "gaming", "moments", "and", "the", "all"].includes(w));
  for (const w of customWords) {
    if (text.includes(w)) score += 45;
  }
  return score;
}

export async function getTwitchAppToken(clientId, clientSecret) {
  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    grant_type: "client_credentials",
  });
  const res = await fetch("https://id.twitch.tv/oauth2/token", {
    method: "POST",
    body,
  });
  if (!res.ok) {
    throw new Error(`Twitch OAuth token error (${res.status}): ${await res.text()}`);
  }
  const data = await res.json();
  return data.access_token;
}

async function fetchTwitchGamesMap(gameIds, headers) {
  const uniqueIds = Array.from(
    new Set(
      (gameIds || [])
        .map((id) => String(id || "").trim())
        .filter((id) => id && id !== "0")
    )
  );
  const gamesMap = new Map();
  for (let i = 0; i < uniqueIds.length; i += 100) {
    const chunk = uniqueIds.slice(i, i + 100);
    const qs = chunk.map((id) => `id=${encodeURIComponent(id)}`).join("&");
    try {
      const res = await fetch(`https://api.twitch.tv/helix/games?${qs}`, { headers });
      if (!res.ok) continue;
      const data = await res.json();
      for (const g of data.data || []) {
        gamesMap.set(String(g.id), {
          gameName: g.name || "",
          gameBoxArtUrl: String(g.box_art_url || "")
            .replace("{width}", "1080")
            .replace("{height}", "1440"),
        });
      }
    } catch {
      // Non-fatal if Twitch games lookup fails
    }
  }
  return gamesMap;
}

async function scoutTwitchForStreamer(
  streamerRow,
  token,
  clientId,
  seenTracker,
  options = {}
) {
  const {
    lookbacksHours = [48, 168, 720],
    allowProcessed = false,
    includeAllTime = false,
    preferredTopic = "No Gaming",
  } = options;
  const topicLower = String(preferredTopic || "No Gaming").trim().toLowerCase();
  const preferNonGaming =
    !(/\bgaming\b|\bgames\b/.test(topicLower) && !/no[\s-]?gaming/.test(topicLower)) &&
    !["all", "all kinds", "mixed"].includes(topicLower);

  const handle = streamerRow.Channel_Handle_Or_URL.replace(/^@/, "")
    .replace(/^https?:\/\/(www\.)?twitch\.tv\//i, "")
    .split("/")[0]
    .trim();

  if (!handle) return [];

  const headers = {
    "Client-Id": clientId,
    Authorization: `Bearer ${token}`,
  };

  let userObj = null;
  const userRes = await fetch(
    `https://api.twitch.tv/helix/users?login=${encodeURIComponent(handle)}`,
    { headers }
  );
  if (userRes.ok) {
    const userData = await userRes.json();
    userObj = userData.data?.[0] || null;
  }

  // Fallback: search Twitch channels by display name if exact login didn't resolve
  if (!userObj && streamerRow.Streamer_Name) {
    try {
      const searchRes = await fetch(
        `https://api.twitch.tv/helix/search/channels?query=${encodeURIComponent(
          streamerRow.Streamer_Name
        )}&first=5`,
        { headers }
      );
      if (searchRes.ok) {
        const searchData = await searchRes.json();
        const normTarget = streamerRow.Streamer_Name.toLowerCase().replace(/[^a-z0-9]/g, "");
        const match =
          (searchData.data || []).find(
            (ch) =>
              ch.display_name?.toLowerCase().replace(/[^a-z0-9]/g, "") === normTarget ||
              ch.broadcaster_login?.toLowerCase() === handle.toLowerCase()
          ) || searchData.data?.[0];
        if (match?.id) {
          userObj = {
            id: match.id,
            profile_image_url: match.thumbnail_url || "",
          };
        }
      }
    } catch {
      // Non-fatal
    }
  }

  const userId = userObj?.id;
  const streamerAvatarUrl = userObj?.profile_image_url || "";
  if (!userId) return [];

  const mapTwitchClip = (c) => ({
    clipId: `twitch:${c.id}`,
    sourceType: "url",
    sourceUrl: c.url,
    videoId: c.video_id || "",
    vodOffset: typeof c.vod_offset === "number" ? c.vod_offset : null,
    createdAt: c.created_at || "",
    gameId: c.game_id || "",
    titleKey: normalizeTitleKey(streamerRow.Streamer_Name, c.title),
    streamerName: streamerRow.Streamer_Name,
    streamerHandle: `@${handle.toUpperCase()}`,
    platform: "TWITCH",
    title: c.title,
    viewCount: c.view_count,
    durationSec: c.duration,
    thumbnailUrl: c.thumbnail_url || "",
    streamerAvatarUrl,
    policyStatus: streamerRow.Policy_Status,
    permissionProofUrl: streamerRow.Permission_Proof_URL,
    templateHint: "split",
  });

  const collectedById = new Map();
  for (const hoursBack of lookbacksHours) {
    const startedAt = new Date(Date.now() - hoursBack * 3600 * 1000).toISOString();
    const clipsRes = await fetch(
      `https://api.twitch.tv/helix/clips?broadcaster_id=${userId}&started_at=${encodeURIComponent(
        startedAt
      )}&first=20`,
      { headers }
    );
    if (!clipsRes.ok) continue;
    const clipsData = await clipsRes.json();
    const fresh = (clipsData.data || [])
      .filter((c) => c.duration >= 12 && c.duration <= 60)
      .map(mapTwitchClip)
      .filter((cand) => allowProcessed || !seenTracker.has(cand));

    for (const cand of fresh) {
      if (!collectedById.has(cand.clipId)) {
        collectedById.set(cand.clipId, cand);
      }
    }
    const nonGamingCount = Array.from(collectedById.values()).filter(
      (c) => (!c.gameId || NON_GAMING_TWITCH_GAME_IDS.has(String(c.gameId))) && !GAMING_TITLE_RE.test(c.title || "")
    ).length;
    if (preferNonGaming ? nonGamingCount >= 4 : collectedById.size >= 4) break;
  }

  if (collectedById.size === 0 && includeAllTime) {
    const clipsRes = await fetch(
      `https://api.twitch.tv/helix/clips?broadcaster_id=${userId}&first=20`,
      { headers }
    );
    if (clipsRes.ok) {
      const clipsData = await clipsRes.json();
      const freshAllTime = (clipsData.data || [])
        .filter((c) => c.duration >= 12 && c.duration <= 60)
        .map(mapTwitchClip)
        .filter((cand) => allowProcessed || !seenTracker.has(cand));
      for (const cand of freshAllTime) {
        if (!collectedById.has(cand.clipId)) {
          collectedById.set(cand.clipId, cand);
        }
      }
    }
  }

  const items = Array.from(collectedById.values());
  if (items.length === 0 && streamerRow.Streamer_Name && userObj?.id) {
    try {
      const searchRes = await fetch(
        `https://api.twitch.tv/helix/search/channels?query=${encodeURIComponent(
          streamerRow.Streamer_Name
        )}&first=5`,
        { headers }
      );
      if (searchRes.ok) {
        const searchData = await searchRes.json();
        const alt = (searchData.data || []).find((ch) => ch.id && ch.id !== userObj.id);
        if (alt?.id) {
          const altRes = await fetch(
            `https://api.twitch.tv/helix/clips?broadcaster_id=${alt.id}&first=20`,
            { headers }
          );
          if (altRes.ok) {
            const altData = await altRes.json();
            const altFresh = (altData.data || [])
              .filter((c) => c.duration >= 12 && c.duration <= 60)
              .map(mapTwitchClip)
              .filter((cand) => allowProcessed || !seenTracker.has(cand));
            items.push(...altFresh);
          }
        }
      }
    } catch {
      // Non-fatal
    }
  }
  if (items.length > 0) {
    const gamesMap = await fetchTwitchGamesMap(
      items.map((c) => c.gameId),
      headers
    );
    for (const c of items) {
      const g = c.gameId ? gamesMap.get(String(c.gameId)) : null;
      c.gameName = g?.gameName || "";
      c.gameBoxArtUrl = g?.gameBoxArtUrl || "";
    }
  }
  return items;
}

export function getYtDlpCommonArgs() {
  const args = [];
  if (commandExists("deno")) {
    args.push("--js-runtimes", "deno");
  }
  args.push("--js-runtimes", "node", "--remote-components", "ejs:github");
  if (!commandExists("ffmpeg") && ffmpegPath && ffmpegPath !== "ffmpeg") {
    args.push("--ffmpeg-location", ffmpegPath);
  }
  return args;
}

export function isNonRetryableProfileError(msg = "") {
  return /Video unavailable|Private video|This video is no longer available|HTTP Error 403|HTTP Error 429|Failed to extract any player response|cookies are no longer valid|Sign in to confirm|timed out/i.test(
    String(msg || "")
  );
}

function shouldSkipYouTubeCookies() {
  return (
    process.env.QAB_IGNORE_YT_COOKIES === "1" ||
    fs.existsSync(path.join(PATHS.automation, ".tmp-autopilot", ".skip-yt-cookies"))
  );
}

const YT_AUTH_COOKIE_RE = /\b(?:SAPISID|__Secure-3PSID|__Secure-1PSID|SID)\b/;

export function normalizeNetscapeCookies(rawInput = "") {
  let text = String(rawInput || "")
    .replace(/^\uFEFF/, "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .trim();

  if (!text) {
    return { text: "", entryCount: 0, hasYouTubeAuth: false };
  }

  // Decode base64-encoded Netscape or JSON cookie payloads cleanly
  const looksPlainNetscape = text.includes("# Netscape") || text.includes("\t");
  const looksJson = text.startsWith("[") || text.startsWith("{");
  if (!looksPlainNetscape && !looksJson) {
    try {
      const decoded = Buffer.from(text, "base64")
        .toString("utf8")
        .replace(/^\uFEFF/, "")
        .replace(/\r\n/g, "\n")
        .replace(/\r/g, "\n")
        .trim();
      if (decoded.includes("# Netscape") || decoded.includes("\t") || decoded.startsWith("[")) {
        text = decoded;
      }
    } catch {
      // keep raw text if not valid base64
    }
  }

  // Convert Cookie-Editor / EditThisCookie JSON array export -> Netscape 7-column format
  if (text.startsWith("[")) {
    try {
      const arr = JSON.parse(text);
      if (Array.isArray(arr)) {
        const netscapeRows = [];
        for (const c of arr) {
          if (!c || typeof c !== "object" || !c.domain || !c.name) continue;
          const domain = String(c.domain).trim();
          const includeSubdomains = domain.startsWith(".") ? "TRUE" : "FALSE";
          const cookiePath = String(c.path || "/").trim() || "/";
          const secure = c.secure ? "TRUE" : "FALSE";
          const rawExp = Number(c.expirationDate ?? c.expires ?? 0);
          const expiry = Number.isFinite(rawExp) && rawExp > 0 ? Math.floor(rawExp) : 0;
          const name = String(c.name).replace(/[\t\r\n]/g, "");
          const value = String(c.value ?? "").replace(/[\r\n]/g, "");
          netscapeRows.push(
            `${domain}\t${includeSubdomains}\t${cookiePath}\t${secure}\t${expiry}\t${name}\t${value}`
          );
        }
        const body = netscapeRows.join("\n");
        return {
          text: `# Netscape HTTP Cookie File\n${body}\n`,
          entryCount: netscapeRows.length,
          hasYouTubeAuth: YT_AUTH_COOKIE_RE.test(body),
        };
      }
    } catch {
      // fall through to Netscape line sanitizer
    }
  }

  const lines = text.split("\n").map((l) => l.trimEnd());
  const dataLines = lines.filter((l) => l.trim() && !l.trim().startsWith("#"));
  const hasHeader = /^#\s*(?:Netscape|HTTP)\s+Cookie\s+File/i.test(lines[0] || "");
  const outText = hasHeader
    ? `${lines.join("\n")}\n`
    : `# Netscape HTTP Cookie File\n${lines.join("\n")}\n`;

  return {
    text: outText,
    entryCount: dataLines.length,
    hasYouTubeAuth: YT_AUTH_COOKIE_RE.test(dataLines.join("\n")),
  };
}

let loggedCookieFileOnce = false;
function ensureNormalizedYouTubeCookieFile(cookiesContent) {
  const norm = normalizeNetscapeCookies(cookiesContent);
  if (!norm.text || norm.entryCount === 0) return "";
  const cookieFile = path.join(PATHS.automation, ".yt-cookies.txt");
  fs.writeFileSync(cookieFile, norm.text, "utf8");
  if (!loggedCookieFileOnce) {
    loggedCookieFileOnce = true;
    console.log(
      `[SCOUT] Loaded YOUTUBE_COOKIES (${norm.entryCount} entries, ytAuth=${norm.hasYouTubeAuth ? "yes" : "no"}).`
    );
  }
  return cookieFile;
}

function getYtDlpBaseArgs(targetUrl = "") {
  const args = getYtDlpCommonArgs();
  const cookiesContent = shouldSkipYouTubeCookies() ? "" : process.env.YOUTUBE_COOKIES?.trim();
  if (cookiesContent) {
    const cookieFile = ensureNormalizedYouTubeCookieFile(cookiesContent);
    if (cookieFile) {
      args.push("--cookies", cookieFile);
    }
  }
  return args;
}

export function getYtDlpClientProfiles(targetUrl = "") {
  const isYt = /youtube\.com|youtu\.be/i.test(String(targetUrl || ""));
  if (!isYt) {
    return [{ label: "default", args: getYtDlpBaseArgs(targetUrl) }];
  }

  const common = getYtDlpCommonArgs();
  const profiles = [];
  const cookiesContent = shouldSkipYouTubeCookies() ? "" : process.env.YOUTUBE_COOKIES?.trim();
  const cookieFile = cookiesContent ? ensureNormalizedYouTubeCookieFile(cookiesContent) : "";
  if (cookieFile) {
    profiles.push({
      label: "cookies+default",
      args: [...common, "--cookies", cookieFile],
    });
    profiles.push({
      label: "cookies+web_creator",
      args: [...common, "--cookies", cookieFile, "--extractor-args", "youtube:player_client=web_creator"],
    });
    profiles.push({
      label: "cookies+web",
      args: [...common, "--cookies", cookieFile, "--extractor-args", "youtube:player_client=web"],
    });
    profiles.push({
      label: "cookies+tv",
      args: [...common, "--cookies", cookieFile, "--extractor-args", "youtube:player_client=tv"],
    });
    profiles.push({
      label: "cookies+mweb",
      args: [...common, "--cookies", cookieFile, "--extractor-args", "youtube:player_client=mweb"],
    });
  }

  // Cookieless fallbacks when running on unflagged IPs or when cookies are rejected
  profiles.push({
    label: "default-cookieless",
    args: [...common],
  });
  profiles.push({
    label: "android_vr-cookieless",
    args: [...common, "--extractor-args", "youtube:player_client=android_vr"],
  });
  profiles.push({
    label: "tv_simply-cookieless",
    args: [...common, "--extractor-args", "youtube:player_client=tv_simply"],
  });
  profiles.push({
    label: "web_safari-cookieless",
    args: [...common, "--extractor-args", "youtube:player_client=web_safari"],
  });
  profiles.push({
    label: "web_embedded-hls",
    args: [...common, "--extractor-args", "youtube:player_client=web_embedded"],
  });
  return profiles;
}

function extractBalancedJsonObject(str, startIdx) {
  if (startIdx < 0 || str[startIdx] !== "{") return null;
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let i = startIdx; i < str.length; i++) {
    const ch = str[i];
    if (esc) {
      esc = false;
      continue;
    }
    if (ch === "\\" && inStr) {
      esc = true;
      continue;
    }
    if (ch === '"') {
      inStr = !inStr;
      continue;
    }
    if (inStr) continue;
    if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) return str.slice(startIdx, i + 1);
    }
  }
  return null;
}

/**
 * Parses YouTube watch-page HTML (`ytInitialPlayerResponse` + regex fallbacks) so public
 * `playableInEmbed: false` videos resolve cleanly even when `/oembed` returns HTTP 401.
 */
export function parseYouTubeWatchPageMeta(html = "", videoId = "") {
  const src = String(html || "");
  let player = null;
  const marker = /var\s+ytInitialPlayerResponse\s*=\s*/.exec(src);
  if (marker) {
    const braceIdx = src.indexOf("{", marker.index + marker[0].length);
    const jsonStr = extractBalancedJsonObject(src, braceIdx);
    if (jsonStr) {
      try {
        player = JSON.parse(jsonStr);
      } catch {}
    }
  }

  const vd = player?.videoDetails || {};
  const ps = player?.playabilityStatus || {};
  const tracks = Array.isArray(player?.captions?.playerCaptionsTracklistRenderer?.captionTracks)
    ? player.captions.playerCaptionsTracklistRenderer.captionTracks
    : [];

  const titleFallback = ((src.match(/<title[^>]*>([^<]+)<\/title>/i) || [])[1] || "")
    .replace(/\s*-\s*YouTube\s*$/i, "")
    .trim();
  const lenFallback = Number((src.match(/"lengthSeconds"\s*:\s*"(\d+)"/) || [])[1] || 0);
  const embedFallback = /"playableInEmbed"\s*:\s*false/i.test(src)
    ? false
    : /"playableInEmbed"\s*:\s*true/i.test(src)
      ? true
      : ps.playableInEmbed !== false;
  const statusFallback = ps.status || ((src.match(/"playabilityStatus"\s*:\s*\{\s*"status"\s*:\s*"([^"]+)"/) || [])[1] || "");

  const resolvedId = String(vd.videoId || videoId || "").trim();
  const channelId = String(vd.channelId || "").trim();
  const thumbs = Array.isArray(vd.thumbnail?.thumbnails) ? vd.thumbnail.thumbnails : [];
  const bestThumb = thumbs[thumbs.length - 1]?.url || (resolvedId ? `https://i.ytimg.com/vi/${resolvedId}/hqdefault.jpg` : "");

  return {
    videoId: resolvedId,
    title: String(vd.title || titleFallback || "").trim(),
    author: String(vd.author || "").trim(),
    channelId,
    channelUrl: channelId ? `https://www.youtube.com/channel/${channelId}` : "",
    durationSec: Number(vd.lengthSeconds || lenFallback || 0),
    viewCount: Number(vd.viewCount || 0),
    shortDescription: String(vd.shortDescription || "").slice(0, 400),
    playabilityStatus: String(statusFallback || "").trim(),
    playableInEmbed: Boolean(embedFallback),
    reason: String(ps.reason || "").trim(),
    captionTracks: tracks.map((t) => ({
      baseUrl: String(t?.baseUrl || ""),
      languageCode: String(t?.languageCode || ""),
      name: String(t?.name?.simpleText || t?.name?.runs?.[0]?.text || ""),
    })).filter((t) => t.baseUrl),
    thumbnailUrl: String(bestThumb || ""),
  };
}

export async function queryYtDlpPlaylist(targetQueryOrUrl, limit = 6) {
  const target = String(targetQueryOrUrl || "").trim();
  if (!target || !commandExists(ytDlpCmd)) return [];

  const isYtSearchOrUrl = /^ytsearch\d*:/i.test(target) || /youtube\.com|youtu\.be/i.test(target);
  const profiles = [];
  if (isYtSearchOrUrl) {
    profiles.push({ label: "cookieless", args: getYtDlpCommonArgs() });
    for (const p of getYtDlpClientProfiles(target)) {
      if (p.label !== "default-cookieless") profiles.push(p);
    }
  } else {
    profiles.push({ label: "default", args: getYtDlpBaseArgs(target) });
  }

  let lastErr = null;
  for (const profile of profiles) {
    try {
      const { stdout } = await runCommand(
        ytDlpCmd,
        [
          ...profile.args,
          "--flat-playlist",
          "--dump-json",
          "--playlist-end",
          String(limit),
          target,
        ],
        { capture: true }
      );
      const parsed = stdout
        .split(/\r?\n/)
        .filter(Boolean)
        .map((line) => {
          try {
            return JSON.parse(line);
          } catch {
            return null;
          }
        })
        .filter(Boolean);
      if (parsed.length > 0) return parsed;
    } catch (err) {
      lastErr = err;
    }
  }
  if (lastErr) {
    console.warn(`[SCOUT] queryYtDlpPlaylist failed for "${target.slice(0, 60)}": ${lastErr.message}`);
  }
  return [];
}

async function scoutKickForStreamer(streamerRow, seenTracker) {
  const raw = String(streamerRow.Channel_Handle_Or_URL || "").trim();
  const slug = raw
    .replace(/^@/, "")
    .replace(/^https?:\/\/(www\.)?kick\.com\//i, "")
    .split("/")[0]
    .trim()
    .toLowerCase();
  if (!slug) return [];

  try {
    const res = await fetch(`https://kick.com/api/v2/channels/${encodeURIComponent(slug)}/clips`, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
        Accept: "application/json",
      },
    });
    if (!res.ok) return [];
    const data = await res.json();
    const clips = Array.isArray(data?.clips) ? data.clips : [];
    const out = [];
    for (const clip of clips) {
      const dur = Number(clip.duration || 0);
      if (dur > 0 && (dur < 5 || dur > 90)) continue;
      const sourceUrl =
        clip.clip_url ||
        clip.video_url ||
        (clip.id ? `https://kick.com/${slug}/clips/${clip.id}` : "");
      if (!sourceUrl) continue;
      const cand = {
        clipId: `kick:${clip.id || sourceUrl}`,
        sourceType: "url",
        sourceUrl,
        videoId: String(clip.id || ""),
        titleKey: normalizeTitleKey(streamerRow.Streamer_Name, clip.title || ""),
        streamerName: streamerRow.Streamer_Name,
        streamerHandle: `@${slug.toUpperCase()}`,
        platform: "KICK",
        title: clip.title || `${streamerRow.Streamer_Name} Kick moment`,
        viewCount: Number(clip.views || clip.view_count || 0),
        durationSec: dur || 30,
        thumbnailUrl: clip.thumbnail_url || "",
        policyStatus: streamerRow.Policy_Status,
        permissionProofUrl: streamerRow.Permission_Proof_URL,
        templateHint: "split",
      };
      if (!seenTracker.has(cand)) {
        out.push(cand);
      }
    }
    return out;
  } catch {
    return [];
  }
}

async function scoutYouTubeForStreamer(streamerRow, seenTracker, preferredTopic = "No Gaming") {
  if (!commandExists(ytDlpCmd)) {
    return [];
  }

  const scoutOverride = streamerRow.YouTube_Scout_URL?.trim();
  const raw = streamerRow.Channel_Handle_Or_URL.trim();
  const directUrl = scoutOverride
    ? scoutOverride
    : raw.startsWith("http")
      ? raw
      : `https://www.youtube.com/@${raw.replace(/^@/, "")}/shorts`;

  const mapYtItem = (item) => {
    const dur = typeof item.duration === "number" ? item.duration : 30;
    let sectionStartSec = null;
    let sectionEndSec = null;
    if (dur > 68) {
      sectionStartSec = Math.max(5, Math.min(dur - 52, Math.round(dur * 0.25)));
      sectionEndSec = Math.min(dur, sectionStartSec + 52);
    }
    return {
      clipId: `youtube:${item.id}${sectionStartSec != null ? `:s${sectionStartSec}` : ""}`,
      sourceType: "url",
      sourceUrl: item.url?.startsWith("http")
        ? item.url
        : `https://www.youtube.com/watch?v=${item.id}`,
      videoId: item.id || "",
      vodOffset: sectionStartSec,
      sectionStartSec,
      sectionEndSec,
      titleKey: normalizeTitleKey(streamerRow.Streamer_Name, item.title || ""),
      streamerName: streamerRow.Streamer_Name,
      streamerHandle: `@${streamerRow.Streamer_Name.replace(/[^a-zA-Z0-9]/g, "").toUpperCase()}`,
      platform: "YOUTUBE",
      title: item.title || `${streamerRow.Streamer_Name} viral moment`,
      viewCount: item.view_count || 0,
      durationSec: sectionStartSec != null ? sectionEndSec - sectionStartSec : dur,
      thumbnailUrl: item.thumbnail || (item.id ? `https://i.ytimg.com/vi/${item.id}/hqdefault.jpg` : ""),
      policyStatus: streamerRow.Policy_Status,
      permissionProofUrl: streamerRow.Permission_Proof_URL,
      templateHint: "split",
    };
  };

  try {
    let items = await queryYtDlpPlaylist(directUrl, 6);
    let usable = items
      .filter(
        (item) =>
          item.id &&
          (!item.duration || (item.duration >= 10 && item.duration <= 900))
      )
      .map(mapYtItem)
      .filter((cand) => !seenTracker.has(cand));

    if (usable.length === 0) {
      const cleanTopic = String(preferredTopic || "").replace(/no[\s-]?gaming|all kinds|mixed/gi, "").trim();
      const searchQuery = `ytsearch8:${streamerRow.Streamer_Name} ${cleanTopic || "funny irl moments"}`;
      const searchItems = await queryYtDlpPlaylist(searchQuery, 8);
      usable = searchItems
        .filter(
          (item) =>
            item.id &&
            typeof item.duration === "number" &&
            item.duration >= 12 &&
            item.duration <= 1800
        )
        .map(mapYtItem)
        .filter((cand) => !seenTracker.has(cand));
    }

    return usable;
  } catch (err) {
    console.warn(`YouTube scout failed for ${streamerRow.Streamer_Name}:`, err.message);
    return [];
  }
}

const MOVIE_HINT_RE =
  /\b(full\s+movie|nollywood|african\s+movie|yoruba\s+movie|ghana(?:ian)?\s+movie|cinema|feature\s+film|documentary|full\s+film|episode\s+\d)\b/i;

export function recommendClipParts(durationSec = 0, title = "") {
  const dur = Math.max(0, Math.round(Number(durationSec) || 0));
  const isMovieHint = MOVIE_HINT_RE.test(String(title || ""));
  const isMovieOrLongForm = dur >= 1200 || isMovieHint;

  let recommendedParts = 3;
  if (dur > 0 && dur < 180) {
    recommendedParts = 1;
  } else if (dur >= 180 && dur < 600) {
    recommendedParts = 3;
  } else if (dur >= 600 && dur < 1500) {
    recommendedParts = 4;
  } else if (dur >= 1500) {
    recommendedParts = 5;
  }

  return {
    recommendedParts,
    isMovieOrLongForm,
  };
}

export function hasUsableYtDlpMetadata(meta) {
  return Boolean(
    meta &&
      Number(meta.duration || 0) > 0 &&
      Array.isArray(meta.formats) &&
      meta.formats.length > 0
  );
}

export function computeMovieSliceCandidateCount(effectiveCount = 1, durationSec = 0) {
  const req = Math.max(1, Math.min(6, Math.round(Number(effectiveCount) || 1)));
  if (Number(durationSec || 0) >= 180) {
    return Math.min(8, req + 2);
  }
  return req;
}

function pickSmartYouTubeSlices(meta, desiredCount = 3) {
  const duration = Number(meta?.duration || 0);
  const count = Math.max(1, Math.min(8, Math.round(Number(desiredCount) || 3)));
  if (!duration || duration <= 72) {
    return [{ startSec: null, endSec: null, reason: "full video", heatmapScore: 0.78, peakSec: null }];
  }

  const slices = [];
  const minSep =
    duration >= 1200
      ? Math.max(55, Math.min(240, Math.floor(duration / Math.max(count + 2, 4))))
      : 55;
  const overlaps = (s) => slices.some((w) => Math.abs(w.startSec - s) < minSep);
  const { isMovieOrLongForm } = recommendClipParts(duration, meta?.title || "");

  if (Array.isArray(meta.heatmap) && meta.heatmap.length > 0) {
    const sortedPeaks = [...meta.heatmap]
      .filter((h) => typeof h?.start_time === "number" && typeof h?.value === "number")
      .sort((a, b) => b.value - a.value);
    for (const peak of sortedPeaks) {
      if (isMovieOrLongForm && peak.start_time > duration * 0.93) continue;
      const startSec = Math.max(0, Math.min(duration - 50, Math.round(peak.start_time - 8)));
      if (overlaps(startSec)) continue;
      slices.push({
        startSec,
        endSec: Math.min(duration, startSec + 52),
        reason: `most-replayed peak (${Math.round(peak.value * 100)}%)`,
        heatmapScore: Math.max(0, Math.min(1, Number(peak.value) || 0.7)),
        peakSec: Math.round(peak.start_time),
      });
      if (slices.length >= count) break;
    }
  }

  if (slices.length < count && Array.isArray(meta.chapters) && meta.chapters.length >= 2) {
    const goodChapters = meta.chapters.filter(
      (c) =>
        typeof c?.start_time === "number" &&
        (!isMovieOrLongForm || c.start_time <= duration * 0.92) &&
        !/^(intro|outro|sponsor|ad|credits|ending credits)/i.test(String(c.title || "").trim())
    );
    for (const ch of goodChapters) {
      const startSec = Math.max(0, Math.min(duration - 50, Math.round(ch.start_time + 4)));
      if (overlaps(startSec)) continue;
      slices.push({
        startSec,
        endSec: Math.min(duration, startSec + 52),
        reason: ch.title || "chapter highlight",
        heatmapScore: 0.65,
        peakSec: Math.round(ch.start_time),
      });
      if (slices.length >= count) break;
    }
  }

  if (slices.length < count) {
    const anchors = isMovieOrLongForm || count > 6
      ? [0.10, 0.21, 0.33, 0.45, 0.57, 0.69, 0.80, 0.89]
      : count <= 3
        ? [0.18, 0.48, 0.76]
        : [0.12, 0.28, 0.45, 0.62, 0.76, 0.88];
    for (const pct of anchors) {
      const startSec = Math.max(0, Math.min(duration - 50, Math.round(duration * pct)));
      if (overlaps(startSec)) continue;
      slices.push({
        startSec,
        endSec: Math.min(duration, startSec + 52),
        reason: isMovieOrLongForm
          ? `Gripping scene @ ${Math.round(pct * 100)}%`
          : `highlight @ ${Math.round(pct * 100)}%`,
        heatmapScore: 0.55,
        peakSec: startSec + 12,
      });
      if (slices.length >= count) break;
    }
  }

  return slices.slice(0, count);
}

function parseVttTimeToSec(ts) {
  const parts = String(ts || "").trim().split(":").map(Number);
  if (parts.some((n) => Number.isNaN(n))) return null;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return null;
}

function formatSecClock(sec) {
  const s = Math.max(0, Math.round(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
}

const LIVE_CHAT_RE = /^live_chat$/i;
const EN_SUB_RE = /^en(?:\b|-|_|$)/i;

export function pickBestSubtitleLang(meta = null) {
  const fromSubs = Object.keys(meta?.subtitles || {}).filter((k) => !LIVE_CHAT_RE.test(k));
  const fromAuto = Object.keys(meta?.automatic_captions || {}).filter((k) => !LIVE_CHAT_RE.test(k));
  const candidates = fromSubs.length > 0 ? fromSubs : fromAuto;
  if (candidates.length === 0) {
    const metaLang = String(meta?.language || "").trim();
    return { lang: metaLang, isEnglish: EN_SUB_RE.test(metaLang) };
  }
  const enExact = candidates.find((k) => /^en$/i.test(k));
  if (enExact) return { lang: enExact, isEnglish: true };
  const enAny = candidates.find((k) => EN_SUB_RE.test(k));
  if (enAny) return { lang: enAny, isEnglish: true };

  const metaLang = String(meta?.language || "").trim();
  if (metaLang) {
    const base = metaLang.split(/[-_]/)[0].toLowerCase();
    const metaMatch = candidates.find(
      (k) => k.toLowerCase() === metaLang.toLowerCase() || k.toLowerCase().startsWith(`${base}-`) || k.toLowerCase() === base
    );
    if (metaMatch) return { lang: metaMatch, isEnglish: false };
  }
  const origTrack = candidates.find((k) => /-orig$/i.test(k));
  if (origTrack) return { lang: origTrack, isEnglish: false };
  return { lang: candidates[0], isEnglish: false };
}

export function extractSliceSubtitleCues(cues = [], startSec = 0, endSec = 45) {
  const s = Number(startSec || 0);
  const e = Math.max(s + 1, Number(endSec || s + 45));
  const maxLocal = Math.max(1, e - s);
  const out = [];
  let prevText = "";

  for (const cue of cues || []) {
    const cStart = Number(cue?.startSec);
    const cEnd = Number(cue?.endSec);
    if (!Number.isFinite(cStart) || !Number.isFinite(cEnd)) continue;
    if (cEnd <= s || cStart >= e) continue;

    const cleanedText = String(cue?.text || "")
      .replace(/\[[^\]]{1,32}\]/g, " ")
      .replace(/\((?:music|संगीत|applause|laughter|singing)\)/gi, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (!cleanedText || cleanedText.length < 2) continue;
    if (cleanedText === prevText) continue;
    prevText = cleanedText;

    const localStart = Math.max(0, Math.min(maxLocal - 0.3, cStart - s));
    const localEnd = Math.max(localStart + 0.35, Math.min(maxLocal, cEnd - s));
    out.push({
      startSec: Number(localStart.toFixed(2)),
      endSec: Number(localEnd.toFixed(2)),
      text: cleanedText,
    });
  }
  return out;
}

export function buildTranscriptFromTimedCues(cues = [], durationSec = 45) {
  const maxMs = Math.max(4000, Math.round((Number(durationSec) || 45) * 1000));
  const words = [];

  for (const cue of cues || []) {
    const rawLine = String(cue?.text || "").trim();
    if (!rawLine) continue;
    const tokens = rawLine
      .split(/\s+/)
      .map((t) => t.replace(/[.,]+$/g, "").trim())
      .filter((t) => t && t !== "-");
    if (tokens.length === 0) continue;

    const startMs = Math.max(0, Math.min(maxMs - 160, Math.round((Number(cue.startSec) || 0) * 1000)));
    const endMs = Math.max(
      startMs + Math.max(240, tokens.length * 90),
      Math.min(maxMs, Math.round((Number(cue.endSec) || Number(cue.startSec || 0) + 2) * 1000))
    );
    const spanMs = Math.max(80 * tokens.length, endMs - startMs);
    const stepMs = spanMs / tokens.length;

    for (let i = 0; i < tokens.length; i++) {
      const wStart = Math.round(startMs + i * stepMs);
      const wEnd = Math.max(wStart + 80, Math.round(startMs + (i + 1) * stepMs));
      words.push({
        text: tokens[i],
        startMs: wStart,
        endMs: Math.min(maxMs + 200, wEnd),
      });
    }
  }

  return {
    fullTranscript: words.map((w) => w.text).join(" ").trim(),
    words,
    rawCaptionCount: (cues || []).length,
    musicTagCount: 0,
    engine: "youtube:subtitles-translated",
  };
}

export async function resolveSliceTranscript(candidate, durationSec, runWhisperFn) {
  const cues = Array.isArray(candidate?.sliceSubtitleCues) ? candidate.sliceSubtitleCues : [];
  const lang = String(candidate?.subtitleLang || "").trim();
  const isNonEnglishSub = Boolean(lang && !EN_SUB_RE.test(lang));

  if (isNonEnglishSub && cues.length >= 2) {
    const built = buildTranscriptFromTimedCues(cues, durationSec);
    if (built.words.length >= 2) {
      console.log(
        `[SCOUT] Using translated English movie subtitles (${built.words.length} words from ${lang} captions).`
      );
      return built;
    }
  }

  const whispered = await runWhisperFn();
  if ((whispered?.words?.length || 0) < 4 && cues.length >= 2) {
    const fallbackBuilt = buildTranscriptFromTimedCues(cues, durationSec);
    if (fallbackBuilt.words.length > (whispered?.words?.length || 0)) {
      console.log(
        `[SCOUT] Supplementing sparse speech with YouTube subtitles (${fallbackBuilt.words.length} words).`
      );
      return fallbackBuilt;
    }
  }
  return whispered;
}

async function fetchYouTubeTranscriptTimeline(cleanUrl, meta = null) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "qab-subs-"));
  const chosen = pickBestSubtitleLang(meta);
  const subLangsArg = chosen.lang ? chosen.lang : "en";

  try {
    let files = [];
    for (const profile of getYtDlpClientProfiles(cleanUrl)) {
      try {
        await runCommand(
          ytDlpCmd,
          [
            ...profile.args,
            "--skip-download",
            "--write-auto-subs",
            "--write-subs",
            "--sub-langs",
            subLangsArg,
            "--sub-format",
            "vtt",
            "--no-playlist",
            "--no-warnings",
            "-o",
            path.join(tmpDir, "sub"),
            cleanUrl,
          ],
          { capture: true }
        );
      } catch {
        // yt-dlp may exit non-zero on a secondary subtitle track even if primary .vtt saved
      }
      files = fs.readdirSync(tmpDir).filter((f) => f.endsWith(".vtt"));
      if (files.length > 0) break;
    }
    if (files.length === 0) {
      return { entries: [], cues: [], lang: chosen.lang || "", isEnglish: Boolean(chosen.isEnglish) };
    }

    const chosenFile =
      files.find((f) => /\.en(?:[.-]|$)/i.test(f)) ||
      (chosen.lang ? files.find((f) => f.includes(`.${chosen.lang}.`)) : null) ||
      files[0];
    const langMatch = /\.([^.]+)\.vtt$/i.exec(chosenFile);
    const detectedLang = langMatch ? langMatch[1] : chosen.lang || "";
    const raw = fs.readFileSync(path.join(tmpDir, chosenFile), "utf8");
    const lines = raw.split(/\r?\n/);

    const buckets = new Map();
    const cues = [];
    let curStart = null;
    let curEnd = null;
    let curLines = [];
    let lastBucketText = "";

    const flushCue = () => {
      if (curStart == null || curLines.length === 0) {
        curStart = null;
        curEnd = null;
        curLines = [];
        return;
      }
      const joined = curLines
        .join(" ")
        .replace(/<[^>]+>/g, " ")
        .replace(/&amp;/g, "&")
        .replace(/&gt;/g, ">")
        .replace(/&lt;/g, "<")
        .replace(/\s+/g, " ")
        .trim();
      if (joined) {
        const endVal = curEnd != null && curEnd > curStart ? curEnd : curStart + 2.5;
        cues.push({ startSec: curStart, endSec: endVal, text: joined });
        if (joined !== lastBucketText) {
          lastBucketText = joined;
          const bucketKey = Math.floor(curStart / 12) * 12;
          const prev = buckets.get(bucketKey) || "";
          if (!prev.includes(joined)) {
            buckets.set(bucketKey, prev ? `${prev} ${joined}` : joined);
          }
        }
      }
      curStart = null;
      curEnd = null;
      curLines = [];
    };

    for (const line of lines) {
      const trimmed = line.trim();
      const timeMatch = /^(\d{1,2}:\d{2}(?::\d{2})?\.\d{3})\s+-->\s+(\d{1,2}:\d{2}(?::\d{2})?\.\d{3})/.exec(
        trimmed
      );
      if (timeMatch) {
        flushCue();
        curStart = parseVttTimeToSec(timeMatch[1]);
        curEnd = parseVttTimeToSec(timeMatch[2]);
        continue;
      }
      if (curStart == null) continue;
      if (!trimmed) {
        flushCue();
        continue;
      }
      curLines.push(trimmed);
    }
    flushCue();

    const allEntries = Array.from(buckets.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([sec, text]) => ({ sec, text: text.slice(0, 220) }));

    let entries = allEntries;
    if (allEntries.length > 130) {
      const topPeaks = Array.isArray(meta?.heatmap)
        ? [...meta.heatmap]
            .filter((h) => typeof h?.start_time === "number" && typeof h?.value === "number")
            .sort((a, b) => b.value - a.value)
            .slice(0, 8)
            .map((h) => h.start_time)
        : [];
      const selected = new Map();
      for (const e of allEntries) {
        if (topPeaks.some((p) => Math.abs(e.sec - p) <= 60)) {
          selected.set(e.sec, e);
        }
      }
      const step = Math.max(1, Math.ceil(allEntries.length / 130));
      for (let i = 0; i < allEntries.length && selected.size < 130; i += step) {
        selected.set(allEntries[i].sec, allEntries[i]);
      }
      entries = Array.from(selected.values())
        .sort((a, b) => a.sec - b.sec)
        .slice(0, 130);
    }

    console.log(
      `[SCOUT] Loaded ${cues.length} subtitle cues (${entries.length} timeline buckets, lang=${detectedLang || "unknown"}) behind the scenes (0 MB video downloaded).`
    );

    return {
      entries,
      cues,
      lang: detectedLang,
      isEnglish: EN_SUB_RE.test(detectedLang),
    };
  } catch {
    return { entries: [], cues: [], lang: chosen.lang || "", isEnglish: Boolean(chosen.isEnglish) };
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

async function translateSliceCuesToEnglish(cues = [], sourceLang = "", movieTitle = "", sceneSummary = "") {
  if (!Array.isArray(cues) || cues.length === 0) return cues;
  if (EN_SUB_RE.test(String(sourceLang || ""))) return cues;

  const trimmedCues = cues.slice(0, 28);
  const numbered = trimmedCues.map((c, idx) => `${idx}: ${c.text}`).join("\n");
  const systemPrompt = `You are a cinematic movie subtitle translator.
Translate each numbered line from language "${sourceLang || "foreign"}" into natural, punchy, viewer-friendly English subtitles for a vertical movie Short.
Rules:
- Keep every single line concise, idiomatic, and emotional (matching the original speaker tone).
- Preserve the EXACT number of lines (${trimmedCues.length}) in the exact order.
- Return strict JSON ONLY (no markdown fences): { "lines": ["translated line 0", "translated line 1", ...] }`;
  const userPrompt = `Movie: ${movieTitle || "Film"}
${sceneSummary ? `Scene Context: ${sceneSummary}\n` : ""}Lines to translate:
${numbered}`;

  const mapTranslated = (arr) => {
    if (!Array.isArray(arr) || arr.length === 0) return null;
    return trimmedCues.map((c, idx) => ({
      ...c,
      text: String(arr[idx] || c.text).trim() || c.text,
    }));
  };

  try {
    const llm = await generateFreeLlmJson({ systemPrompt, userPrompt });
    const mapped = mapTranslated(llm?.data?.lines);
    if (mapped) return mapped;
  } catch {
    // fallback to direct Gemini below
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (apiKey) {
    try {
      const ai = new GoogleGenAI({ apiKey });
      const models = await getGeminiTextModels(apiKey);
      for (const model of models) {
        try {
          const res = await ai.models.generateContent({
            model,
            contents: `${systemPrompt}\n\n${userPrompt}`,
          });
          const raw = (res.text || "").trim().replace(/^```json\s*|\s*```$/g, "");
          const parsed = JSON.parse(raw);
          const mapped = mapTranslated(parsed?.lines);
          if (mapped) return mapped;
        } catch {
          // try next model
        }
      }
    } catch {
      // return original cues below
    }
  }
  return trimmedCues;
}

async function pickInnovativeYouTubeSlicesWithAI(
  meta,
  timelineInput,
  preferredTopic = "",
  desiredCount = 3
) {
  const timelineEntries = Array.isArray(timelineInput)
    ? timelineInput
    : Array.isArray(timelineInput?.entries)
      ? timelineInput.entries
      : [];
  const subtitleLang = Array.isArray(timelineInput) ? "en" : String(timelineInput?.lang || "unknown");
  const duration = Number(meta?.duration || 0);
  const count = Math.max(1, Math.min(8, Math.round(Number(desiredCount) || 3)));
  const heuristic = pickSmartYouTubeSlices(meta, count);
  if (!duration || duration <= 72) return heuristic;
  if (timelineEntries.length === 0) return heuristic;

  const { isMovieOrLongForm } = recommendClipParts(duration, meta?.title || "");
  const isMovieMode =
    isMovieOrLongForm ||
    /movie|film|cinema|nollywood|drama|scene|episode/i.test(
      `${preferredTopic} ${meta?.title || ""}`
    );

  const peaksText = Array.isArray(meta.heatmap)
    ? [...meta.heatmap]
        .filter((h) => typeof h?.start_time === "number" && typeof h?.value === "number")
        .sort((a, b) => b.value - a.value)
        .slice(0, 8)
        .map((h) => `[${formatSecClock(h.start_time)}] (${Math.round(h.start_time)}s, replay=${h.value.toFixed(2)})`)
        .join(", ")
    : "none";

  const chaptersText = Array.isArray(meta.chapters)
    ? meta.chapters
        .slice(0, 20)
        .map((c) => `[${formatSecClock(c.start_time)}] ${c.title}`)
        .join(" | ")
    : "none";

  const transcriptText = timelineEntries
    .map((e) => `[${formatSecClock(e.sec)} | ${e.sec}s] ${e.text}`)
    .join("\n");

  const topicHintLine = preferredTopic
    ? `\nRequested Clip Kind / Vibe: "${preferredTopic}". Favor moments matching this vibe (and skip dry gaming filler unless gaming was requested).`
    : "";

  const systemPrompt = isMovieMode
    ? `You are an expert Movie & Long-Form YouTube Shorts Director.
Watch this entire movie from behind the scenes via its timestamped subtitles (in ANY language — Hindi, English, Spanish, French, Arabic, Korean, etc.) and Viewer Most-Replayed Heatmap peaks.
Select ${count} gripping, high-retention 40-52 second scenes so viewers get hooked and tap to watch the full video on the original creator's channel.
Rules:
- Read and understand the subtitles even if they are not in English, and combine them with the Most-Replayed Heatmap peaks (where real audiences focus most).
- Pick ${count} distinct, non-overlapping scenes spanning dramatic confrontations, emotional twists, badass dialogues, or comedic clashes (skip channel subscribe promos, opening logos/credits, pure filler songs, and avoid spoiling the final 7% ending!).
- Each slice MUST have endSec - startSec between 38 and 52 seconds.
- Return strict JSON ONLY (no markdown fences): { "slices": [{"startSec": number, "endSec": number, "reason": "short punchy English hook reason", "sceneSummary": "1 concise English sentence describing what happens in this scene"}] }`
    : `You are an innovative viral YouTube Shorts producer.
Pick the ${count} FUNNIEST, WILDEST, OR MOST INTERESTING 40-52 second moments to clip into Shorts (read subtitles in any language + viewer heatmap).
Rules:
- Pick up to ${count} non-overlapping moments ranked best-first anywhere in the timeline.
- Each slice MUST have endSec - startSec between 38 and 52 seconds.
- Avoid boring intros, sponsor reads, or dead air. Prioritize comedy, chaos, wild reactions, punchlines, or gripping storytelling.
- Return strict JSON ONLY (no markdown fences): { "slices": [{"startSec": number, "endSec": number, "reason": "short punchy English reason", "sceneSummary": "1 concise English sentence describing the moment"}] }`;

  const userPrompt = `Video Title: ${meta.title || ""}
Creator / Channel: ${meta.channel || meta.uploader || ""}
Total Duration: ${Math.round(duration)}s (${formatSecClock(duration)})
Subtitle Language: ${subtitleLang}
Viewer Most-Replayed Peaks: ${peaksText}
Chapters: ${chaptersText}${topicHintLine}

Timestamped Transcript:
${transcriptText}`;

  const minSep =
    duration >= 1200
      ? Math.max(45, Math.min(240, Math.floor(duration / Math.max(count + 2, 4))))
      : 55;

  const parseSlices = (parsed) => {
    const picked = [];
    for (const item of parsed?.slices || []) {
      const rawStart = Number(item?.startSec);
      if (Number.isNaN(rawStart)) continue;
      const maxStart = isMovieMode ? Math.max(0, Math.floor(duration * 0.92) - 44) : duration - 38;
      const s = Math.max(0, Math.min(maxStart, Math.round(rawStart)));
      const e = Math.min(
        duration,
        Math.max(s + 38, Math.min(s + 52, Math.round(Number(item?.endSec) || s + 48)))
      );
      if (Number.isNaN(e) || e <= s + 15) continue;
      if (picked.some((p) => Math.abs(p.startSec - s) < minSep)) continue;
      const nearbyHeatmap = Array.isArray(meta.heatmap)
        ? meta.heatmap
            .filter((h) => h?.start_time >= s && h?.start_time <= e && typeof h?.value === "number")
            .reduce((max, h) => Math.max(max, h.value), 0)
        : 0;
      picked.push({
        startSec: s,
        endSec: e,
        reason: String(item.reason || (isMovieMode ? "Gripping movie scene" : "AI funny/interesting peak")).slice(0, 80),
        sceneSummary: String(item.sceneSummary || item.reason || "").trim().slice(0, 200),
        heatmapScore: nearbyHeatmap || 0.72,
        peakSec: Math.round((s + e) / 2),
      });
      if (picked.length >= count) break;
    }
    return picked;
  };

  try {
    const llm = await generateFreeLlmJson({ systemPrompt, userPrompt });
    if (llm?.data) {
      const picked = parseSlices(llm.data);
      if (picked.length > 0) {
        if (picked.length < count) {
          for (const fb of heuristic) {
            if (picked.length >= count) break;
            if (fb.startSec != null && !picked.some((p) => Math.abs(p.startSec - fb.startSec) < minSep)) {
              picked.push(fb);
            }
          }
        }
        console.log(
          `[SCOUT] AI (${llm.provider}) examined transcript (${timelineEntries.length} segments) & picked ${picked.length} ${isMovieMode ? "movie " : ""}slice(s): ${picked
            .map((p) => `${formatSecClock(p.startSec)}-${formatSecClock(p.endSec)} (${p.reason})`)
            .join(" | ")}`
        );
        return picked;
      }
    }
  } catch {
    // try direct Gemini SDK fallback below
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (apiKey) {
    try {
      const ai = new GoogleGenAI({ apiKey });
      const models = await getGeminiTextModels(apiKey);
      for (const model of models) {
        try {
          const res = await ai.models.generateContent({
            model,
            contents: `${systemPrompt}\n\n${userPrompt}`,
          });
          const raw = (res.text || "").trim().replace(/^```json\s*|\s*```$/g, "");
          const parsed = JSON.parse(raw);
          const picked = parseSlices(parsed);
          if (picked.length > 0) {
            return picked;
          }
        } catch {
          // try next model
        }
      }
    } catch {
      // fallback to heuristic
    }
  }
  return heuristic;
}

export async function inspectYouTubeUrlCandidates(rawUrl, preferredTopic = "", requestedCount = 0) {
  const cleanUrl = String(rawUrl || "").trim();
  if (!cleanUrl || !commandExists(ytDlpCmd)) return [];

  console.log(`[SCOUT] Inspecting custom YouTube link: ${cleanUrl}`);
  try {
    let meta = null;
    let partialMeta = null;
    let primaryInspectErr = null;
    let lastInspectErr = null;
    let cookiesInvalid = false;
    for (const profile of getYtDlpClientProfiles(cleanUrl)) {
      if (cookiesInvalid && profile.label.startsWith("cookies+")) {
        continue;
      }
      try {
        const { stdout } = await runCommand(
          ytDlpCmd,
          [
            ...profile.args,
            "--dump-single-json",
            "--no-playlist",
            "--no-warnings",
            cleanUrl,
          ],
          { capture: true }
        );
        const parsed = JSON.parse(String(stdout || "").replace(/^\uFEFF/, ""));
        if (hasUsableYtDlpMetadata(parsed)) {
          meta = parsed;
          console.log(`[SCOUT] Inspected YouTube link via yt-dlp profile "${profile.label}".`);
          break;
        }
        if (!partialMeta && parsed?.id) {
          partialMeta = parsed;
        }
        console.warn(
          `[SCOUT] yt-dlp metadata profile "${profile.label}" returned incomplete metadata (duration=${parsed?.duration || 0}, formats=${parsed?.formats?.length || 0}); trying next profile...`
        );
      } catch (err) {
        if (!primaryInspectErr) primaryInspectErr = err;
        lastInspectErr = err;
        const errMsg = String(err?.message || err);
        console.warn(
          `[SCOUT] yt-dlp metadata profile "${profile.label}" failed (${errMsg}); trying next profile...`
        );
        if (
          profile.label.startsWith("cookies+") &&
          /cookies are no longer valid|Sign in to confirm|This content isn.?t available/i.test(errMsg)
        ) {
          cookiesInvalid = true;
        }
      }
    }
    if (!meta && partialMeta) {
      meta = partialMeta;
      console.warn("[SCOUT] Falling back to partial yt-dlp metadata after all profiles failed full format probe.");
    }
    if (!meta) {
      throw primaryInspectErr || lastInspectErr || new Error("All yt-dlp profiles failed for YouTube URL.");
    }
    const videoId = meta.id || "";
    let duration = Number(meta.duration || 0);
    if (!(duration > 0) && videoId) {
      try {
        const ctrl = new AbortController();
        const t = setTimeout(() => ctrl.abort(), 6000);
        const htmlRes = await fetch(`https://www.youtube.com/watch?v=${videoId}`, {
          headers: {
            "User-Agent":
              "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
            "Accept-Language": "en-US,en;q=0.9",
          },
          signal: ctrl.signal,
        });
        clearTimeout(t);
        if (htmlRes.ok) {
          const html = await htmlRes.text();
          const lenMatch = /"lengthSeconds"\s*:\s*"(\d+)"/.exec(html);
          if (lenMatch) {
            duration = Number(lenMatch[1]) || 0;
            meta.duration = duration;
          }
        }
      } catch {
        // non-fatal duration probe failure
      }
    }
    const channelName = String(meta.channel || meta.uploader || "Creator").trim();
    const channelUrl = String(meta.channel_url || meta.uploader_url || "").trim();
    const cleanHandle = `@${channelName.replace(/[^a-zA-Z0-9]/g, "").toUpperCase() || "CREATOR"}`;
    const rec = recommendClipParts(duration, meta.title || "");
    const reqNum = Number(requestedCount || 0);
    const effectiveCount =
      reqNum >= 1 && reqNum <= 6 ? Math.round(reqNum) : rec.recommendedParts;
    const candidateSliceCount = computeMovieSliceCandidateCount(effectiveCount, duration);

    const timeline =
      duration > 72
        ? await fetchYouTubeTranscriptTimeline(cleanUrl, meta)
        : { entries: [], cues: [], lang: "", isEnglish: false };
    let slices = await pickInnovativeYouTubeSlicesWithAI(
      meta,
      timeline,
      preferredTopic,
      candidateSliceCount
    );
    if (slices.length > 1 && rec.isMovieOrLongForm) {
      slices = [...slices].sort((a, b) => (a.startSec ?? 0) - (b.startSec ?? 0));
    }
    const maxTranslated = Math.min(slices.length, effectiveCount + 1);
    const enrichedSlices = await Promise.all(
      slices.map(async (sl, idx) => {
        if (!timeline.cues?.length || sl.startSec == null || sl.endSec == null) {
          return { ...sl, cues: [] };
        }
        const rawCues = extractSliceSubtitleCues(timeline.cues, sl.startSec, sl.endSec);
        const finalCues =
          idx < maxTranslated && !timeline.isEnglish && rawCues.length > 0
            ? await translateSliceCuesToEnglish(
                rawCues,
                timeline.lang,
                meta.title || "",
                sl.sceneSummary || sl.reason || ""
              )
            : rawCues;
        return { ...sl, cues: finalCues };
      })
    );
    const canonicalUrl = videoId
      ? `https://www.youtube.com/watch?v=${videoId}`
      : cleanUrl;

    return enrichedSlices.map((sl, idx) => ({
      clipId: `youtube:${videoId || Date.now()}:slice${idx}_${sl.startSec ?? 0}`,
      sourceType: "url",
      sourceUrl: canonicalUrl,
      watchUrl: canonicalUrl,
      videoId,
      vodOffset: sl.startSec,
      sectionStartSec: sl.startSec,
      sectionEndSec: sl.endSec,
      totalDurationSec: duration,
      titleKey: normalizeTitleKey(channelName, `${meta.title || ""} ${idx}`),
      streamerName: channelName,
      streamerHandle: cleanHandle,
      platform: "YOUTUBE",
      title: meta.title || "YouTube Video Highlight",
      sourceVideoTitle: String(meta.title || "").trim(),
      sourceChannelName: channelName,
      sourceChannelUrl: channelUrl,
      partNumber: idx + 1,
      requestedParts: effectiveCount,
      totalParts: Math.min(effectiveCount, enrichedSlices.length),
      isMovieOrLongForm: rec.isMovieOrLongForm,
      viewCount: meta.view_count || 0,
      durationSec:
        sl.startSec != null && sl.endSec != null
          ? sl.endSec - sl.startSec
          : duration || 45,
      thumbnailUrl:
        meta.thumbnail || (videoId ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : ""),
      policyStatus: "OPEN_WITH_CREDIT",
      permissionProofUrl: "User-submitted YouTube URL",
      templateHint: "split",
      isCustomYouTubeUrl: true,
      sliceReason: sl.reason,
      sceneSummary: sl.sceneSummary || "",
      subtitleLang: timeline.lang || "",
      sliceSubtitleCues: Array.isArray(sl.cues) ? sl.cues : [],
      heatmapScore: sl.heatmapScore ?? 0.65,
      heatmapPeakSec: sl.peakSec ?? sl.startSec ?? null,
      videoDescription: String(meta.description || "").slice(0, 400),
    }));
  } catch (err) {
    console.warn(`[SCOUT] yt-dlp metadata inspection failed for "${cleanUrl}":`, err.message);
    try {
      const idMatch = /(?:v=|youtu\.be\/|shorts\/|live\/)([a-zA-Z0-9_-]{11})/.exec(cleanUrl);
      const videoId = idMatch ? idMatch[1] : "";
      const canonicalUrl = videoId ? `https://www.youtube.com/watch?v=${videoId}` : cleanUrl;

      let oe = null;
      const oeRes = await fetch(
        `https://www.youtube.com/oembed?url=${encodeURIComponent(cleanUrl)}&format=json`
      ).catch(() => null);
      if (oeRes?.ok) {
        oe = await oeRes.json().catch(() => null);
      }

      let watchMeta = {
        videoId,
        title: "",
        author: "",
        channelId: "",
        channelUrl: "",
        durationSec: 0,
        viewCount: 0,
        shortDescription: "",
        playabilityStatus: "",
        playableInEmbed: true,
        reason: "",
        captionTracks: [],
        thumbnailUrl: "",
      };
      try {
        const ctrl = new AbortController();
        const t = setTimeout(() => ctrl.abort(), 7000);
        const htmlRes = await fetch(canonicalUrl, {
          headers: {
            "User-Agent":
              "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
            "Accept-Language": "en-US,en;q=0.9",
          },
          signal: ctrl.signal,
        });
        clearTimeout(t);
        if (htmlRes.ok) {
          const html = await htmlRes.text();
          watchMeta = parseYouTubeWatchPageMeta(html, videoId);
        }
      } catch {
        // non-fatal watch page probe failure
      }

      const resolvedTitle = String(oe?.title || watchMeta.title || "").trim();
      const duration = Number(watchMeta.durationSec || 0);
      const isPublicWatchable = Boolean(
        oe?.title || (resolvedTitle && (watchMeta.playabilityStatus === "OK" || duration > 0))
      );

      if (isPublicWatchable) {
        const channelName = String(oe?.author_name || watchMeta.author || "Creator").trim();
        const channelUrl = String(oe?.author_url || watchMeta.channelUrl || "").trim();
        const cleanHandle = `@${channelName.replace(/[^a-zA-Z0-9]/g, "").toUpperCase() || "CREATOR"}`;
        const thumbUrl =
          oe?.thumbnail_url ||
          watchMeta.thumbnailUrl ||
          (videoId ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : "");

        const rec = recommendClipParts(duration, resolvedTitle);
        const reqNum = Number(requestedCount || 0);
        const effectiveCount =
          reqNum >= 1 && reqNum <= 6 ? Math.round(reqNum) : rec.recommendedParts;
        const candidateSliceCount = computeMovieSliceCandidateCount(effectiveCount, duration);

        if (duration > 72) {
          let slices = pickSmartYouTubeSlices({ duration, title: resolvedTitle }, candidateSliceCount);
          if (slices.length > 1 && rec.isMovieOrLongForm) {
            slices = [...slices].sort((a, b) => (a.startSec ?? 0) - (b.startSec ?? 0));
          }
          return slices.map((sl, idx) => ({
            clipId: `youtube:${videoId || Date.now()}:oembed_slice${idx}_${sl.startSec ?? 0}`,
            sourceType: "url",
            sourceUrl: canonicalUrl,
            watchUrl: canonicalUrl,
            videoId,
            vodOffset: sl.startSec,
            sectionStartSec: sl.startSec,
            sectionEndSec: sl.endSec,
            totalDurationSec: duration,
            titleKey: normalizeTitleKey(channelName, `${resolvedTitle} ${idx}`),
            streamerName: channelName,
            streamerHandle: cleanHandle,
            platform: "YOUTUBE",
            title: resolvedTitle || "YouTube Video Highlight",
            sourceVideoTitle: resolvedTitle,
            sourceChannelName: channelName,
            sourceChannelUrl: channelUrl,
            partNumber: idx + 1,
            requestedParts: effectiveCount,
            totalParts: Math.min(effectiveCount, slices.length),
            isMovieOrLongForm: rec.isMovieOrLongForm,
            viewCount: watchMeta.viewCount || 0,
            durationSec:
              sl.startSec != null && sl.endSec != null ? sl.endSec - sl.startSec : 45,
            thumbnailUrl: thumbUrl,
            policyStatus: "OPEN_WITH_CREDIT",
            permissionProofUrl: "User-submitted YouTube URL",
            templateHint: "split",
            isCustomYouTubeUrl: true,
            sliceReason: sl.reason || "watch-page duration slice",
          }));
        }

        return [
          {
            clipId: `youtube:${videoId || Date.now()}:oembed`,
            sourceType: "url",
            sourceUrl: canonicalUrl,
            watchUrl: canonicalUrl,
            videoId,
            vodOffset: null,
            sectionStartSec: null,
            sectionEndSec: null,
            totalDurationSec: duration,
            titleKey: normalizeTitleKey(channelName, resolvedTitle),
            streamerName: channelName,
            streamerHandle: cleanHandle,
            platform: "YOUTUBE",
            title: resolvedTitle || "YouTube Video Highlight",
            sourceVideoTitle: resolvedTitle,
            sourceChannelName: channelName,
            sourceChannelUrl: channelUrl,
            partNumber: 1,
            totalParts: 1,
            isMovieOrLongForm: rec.isMovieOrLongForm,
            viewCount: watchMeta.viewCount || 0,
            durationSec: duration || 45,
            thumbnailUrl: thumbUrl,
            policyStatus: "OPEN_WITH_CREDIT",
            permissionProofUrl: "User-submitted YouTube URL",
            templateHint: "split",
            isCustomYouTubeUrl: true,
            sliceReason: "watch-page fallback",
          },
        ];
      }
    } catch {
      // Non-fatal
    }
    const empty = [];
    empty.lastError = err?.message || "YouTube link inspection failed";
    return empty;
  }
}

export function buildYouTubeUrlError(targetYoutubeUrl, lastReason = "") {
  const isCookieOrBotErr =
    Boolean(lastReason) &&
    /bot|cookie|sign in|confirm your age|403|login|This content isn.?t available|Requested format is not available/i.test(
      lastReason
    );
  const detail = lastReason ? ` Last error: ${lastReason}` : "";
  return new Error(
    isCookieOrBotErr
      ? `Could not extract/download clips from "${targetYoutubeUrl}". On GitHub Actions cloud runners, YouTube rejected the request or requires fresh YOUTUBE_COOKIES in GitHub Secrets.${detail}`
      : `Could not extract/download clips from "${targetYoutubeUrl}".${detail}`
  );
}

export function deduplicateAndInterleave(rawCandidates, preferredTopic = "No Gaming") {
  const topic = String(preferredTopic || "No Gaming").trim().toLowerCase();
  const skipGaming =
    !(/\bgaming\b|\bgames\b/.test(topic) && !/no[\s-]?gaming/.test(topic)) &&
    !["all", "all kinds", "mixed"].includes(topic);

  const scored = [...rawCandidates]
    .map((c) => ({ cand: c, topicScore: scoreCandidateForTopic(c, preferredTopic) }))
    .sort((a, b) => {
      if (b.topicScore !== a.topicScore) return b.topicScore - a.topicScore;
      return (b.cand.viewCount || 0) - (a.cand.viewCount || 0);
    });

  const batchTracker = buildSeenTracker([], []);
  const dedupedAll = [];

  for (const { cand } of scored) {
    if (batchTracker.has(cand)) continue;
    batchTracker.add(cand);
    dedupedAll.push(cand);
  }

  const nonGamingOnly = dedupedAll.filter((c) => !isGamingClip(c));
  const deduped =
    skipGaming && nonGamingOnly.length >= 3 ? nonGamingOnly : dedupedAll;
  if (rawCandidates.length > 0) {
    console.log(
      `[SCOUT] Topic="${preferredTopic || "No Gaming"}" -> kept ${deduped.length} clips (${nonGamingOnly.length} non-gaming out of ${dedupedAll.length})`
    );
  }

  // Interleave round-robin by streamer so comparisons & clips see diverse streamers first
  const byStreamer = new Map();
  for (const cand of deduped) {
    const key = normalizeStreamerKey(cand.streamerName) || toKebab(cand.streamerName) || cand.clipId;
    if (!byStreamer.has(key)) byStreamer.set(key, []);
    byStreamer.get(key).push(cand);
  }

  const queues = Array.from(byStreamer.values());
  const interleaved = [];
  let round = 0;
  while (true) {
    let pushedInRound = false;
    for (const q of queues) {
      if (round < q.length) {
        interleaved.push(q[round]);
        pushedInRound = true;
      }
    }
    if (!pushedInRound) break;
    round++;
  }
  return interleaved;
}

export function parseTargetStreamers(raw) {
  if (Array.isArray(raw)) {
    return raw.map((s) => String(s || "").trim()).filter(Boolean);
  }
  return String(raw || "")
    .split(/[,|]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function normalizeHandleToken(v) {
  return String(v || "")
    .trim()
    .replace(/^@+/, "")
    .replace(/^https?:\/\/(?:www\.)?(?:twitch\.tv|youtube\.com|kick\.com)\/@?/i, "")
    .split(/[/?#]/)[0]
    .toLowerCase();
}

export function matchesTargetStreamer(rowOrName, targets = []) {
  if (!targets || targets.length === 0) return true;
  const name =
    typeof rowOrName === "string"
      ? rowOrName
      : rowOrName?.Streamer_Name || rowOrName?.streamerName || "";
  const handle =
    typeof rowOrName === "string"
      ? ""
      : rowOrName?.Channel_Handle_Or_URL || rowOrName?.streamerHandle || "";
  const handleNorm = normalizeHandleToken(handle);
  const nameSlug = toKebab(name);

  return targets.some((t) => {
    if (isSameStreamer(name, t)) return true;
    const tNorm = normalizeHandleToken(t);
    if (handleNorm && tNorm && handleNorm === tNorm) return true;
    const tSlug = toKebab(t.replace(/^@+/, ""));
    return Boolean(tSlug && nameSlug && nameSlug === tSlug);
  });
}

export async function findClipCandidates({
  targetStreamers = [],
  targetYoutubeUrl = "",
  preferredTopic = "No Gaming",
  maxPosts = 0,
} = {}) {
  const cleanYoutubeUrl = String(targetYoutubeUrl || "").trim();
  if (cleanYoutubeUrl) {
    const urlCandidates = await inspectYouTubeUrlCandidates(
      cleanYoutubeUrl,
      preferredTopic,
      Number(maxPosts || 0) || 0
    );
    return {
      candidates: urlCandidates,
      clearedCount: urlCandidates.length > 0 ? 1 : 0,
      totalStreamers: 1,
      lastError: urlCandidates?.lastError || "",
    };
  }
  const targets = parseTargetStreamers(targetStreamers);
  if (targets.length > 0) {
    console.log(`[SCOUT] Filtering clips for requested streamer(s): ${targets.join(", ")}`);
  }
  const permissions = loadPermissions();
  const permBySlug = new Map(
    permissions.map((row) => [toKebab(row.Streamer_Name), row])
  );
  const seenTracker = buildSeenTracker(loadProcessedClips(), loadProposals());
  const rawCandidates = [];

  // 1. Explicit queue in _queue/jobs.json
  if (fs.existsSync(PATHS.queueJobsJson)) {
    try {
      const jobs = JSON.parse(fs.readFileSync(PATHS.queueJobsJson, "utf8"));
      for (const job of jobs) {
        const permRow = permBySlug.get(toKebab(job.streamerName || ""));
        const policyStatus = permRow?.Policy_Status || "NEEDS_VERIFICATION";
        if (!isPermissionCleared(policyStatus)) {
          console.log(
            `[SCOUT] Skipping queued job for "${job.streamerName}": Policy_Status is "${policyStatus}".`
          );
          continue;
        }
        const cand = {
          clipId: job.clipId || `queue:${job.sourceUrl || job.filePath}`,
          sourceType: job.filePath ? "file" : "url",
          sourceUrl: job.sourceUrl || "",
          filePath: job.filePath ? path.resolve(PATHS.workspace, job.filePath) : "",
          videoId: job.videoId || "",
          vodOffset: typeof job.vodOffset === "number" ? job.vodOffset : null,
          titleKey: normalizeTitleKey(permRow.Streamer_Name, job.title || "VIRAL STREAM MOMENT"),
          streamerName: permRow.Streamer_Name,
          streamerHandle: `@${toKebab(permRow.Streamer_Name).replace(/-/g, "").toUpperCase()}`,
          platform: String(job.platform || permRow.Primary_Platform || "TWITCH").toUpperCase(),
          title: job.title || "VIRAL STREAM MOMENT",
          viewCount: 999999,
          policyStatus,
          permissionProofUrl: permRow.Permission_Proof_URL,
          templateHint: job.template || "split",
        };
        if (seenTracker.has(cand)) continue;
        rawCandidates.push(cand);
      }
    } catch (err) {
      console.warn("[SCOUT] Could not parse _queue/jobs.json:", err.message);
    }
  }

  // 2. Local video files dropped in _queue/inbox/<streamer>__<slug>.mp4
  if (fs.existsSync(PATHS.queueInboxDir)) {
    const files = fs
      .readdirSync(PATHS.queueInboxDir)
      .filter((f) => /\.(mp4|mov|mkv|webm)$/i.test(f));
    for (const file of files) {
      const base = file.replace(/\.[^.]+$/, "");
      const [rawStreamer, ...slugParts] = base.split("__");
      const permRow = permBySlug.get(toKebab(rawStreamer));
      if (!permRow || !isPermissionCleared(permRow.Policy_Status)) {
        console.log(
          `[SCOUT] Skipping inbox file "${file}": rename as <streamer>__<slug>.mp4 and clear streamer in _ops/streamer-permissions.csv.`
        );
        continue;
      }
      const title = slugParts.join(" ").replace(/-/g, " ") || `${permRow.Streamer_Name} clip`;
      const cand = {
        clipId: `inbox:${file}`,
        sourceType: "file",
        filePath: path.join(PATHS.queueInboxDir, file),
        sourceUrl: "",
        videoId: "",
        vodOffset: null,
        titleKey: normalizeTitleKey(permRow.Streamer_Name, title),
        streamerName: permRow.Streamer_Name,
        streamerHandle: `@${toKebab(permRow.Streamer_Name).replace(/-/g, "").toUpperCase()}`,
        platform: String(permRow.Primary_Platform || "TWITCH").toUpperCase(),
        title,
        viewCount: 500000,
        policyStatus: permRow.Policy_Status,
        permissionProofUrl: permRow.Permission_Proof_URL,
        templateHint: "split",
      };
      if (seenTracker.has(cand)) continue;
      rawCandidates.push(cand);
    }
  }

  // 3. Auto-scout cleared streamers across Twitch / YouTube
  let clearedStreamers = permissions.filter((row) =>
    isPermissionCleared(row.Policy_Status)
  );

  if (targets.length > 0) {
    const matchedRows = clearedStreamers.filter((row) =>
      matchesTargetStreamer(row, targets)
    );
    const customRows = [];
    for (const t of targets) {
      if (matchedRows.some((r) => matchesTargetStreamer(r, [t]))) continue;
      const cleanHandle = normalizeHandleToken(t);
      if (!cleanHandle) continue;
      const displayName = t.replace(/^@+/, "").trim();
      customRows.push({
        Streamer_Name: displayName,
        Primary_Platform: "TWITCH",
        Other_Platforms: "YOUTUBE",
        Channel_Handle_Or_URL: `@${cleanHandle}`,
        Policy_Status: "OPEN_WITH_CREDIT",
        Permission_Proof_URL: "User-selected streamer",
        YouTube_Scout_URL: `https://www.youtube.com/@${cleanHandle}/shorts`,
      });
    }
    clearedStreamers = [...matchedRows, ...customRows];
    for (let i = rawCandidates.length - 1; i >= 0; i--) {
      if (!matchesTargetStreamer(rawCandidates[i], targets)) {
        rawCandidates.splice(i, 1);
      }
    }
  }

  if (clearedStreamers.length === 0) {
    return {
      candidates: deduplicateAndInterleave(rawCandidates),
      clearedCount: 0,
      totalStreamers: permissions.length,
    };
  }

  const twitchClientId = process.env.TWITCH_CLIENT_ID?.trim();
  const twitchClientSecret = process.env.TWITCH_CLIENT_SECRET?.trim();
  let twitchToken = null;

  if (twitchClientId && twitchClientSecret) {
    try {
      twitchToken = await getTwitchAppToken(twitchClientId, twitchClientSecret);
    } catch (err) {
      console.warn("[SCOUT] Twitch auth skipped:", err.message);
    }
  }

  const skipYouTubeInCloud =
    Boolean(twitchToken) &&
    (process.env.GITHUB_ACTIONS === "true" ||
      String(process.env.SKIP_YOUTUBE_SCOUT || "").toLowerCase() === "true");

  if (skipYouTubeInCloud) {
    console.log(
      "[SCOUT] Cloud mode active with Twitch API credentials — prioritizing official Twitch Helix clips and skipping YouTube downloads."
    );
  }

  for (const row of clearedStreamers) {
    const primary = String(row.Primary_Platform || "").toUpperCase();
    const other = String(row.Other_Platforms || "").toUpperCase();
    const hasTwitch = primary === "TWITCH" || other.includes("TWITCH");
    const hasKick = primary === "KICK" || other.includes("KICK");
    let streamerHits = 0;
    if (hasTwitch && twitchToken) {
      const twitchClips = await scoutTwitchForStreamer(
        row,
        twitchToken,
        twitchClientId,
        seenTracker,
        targets.length > 0 ? { includeAllTime: true, preferredTopic } : { preferredTopic }
      );
      streamerHits += twitchClips.length;
      rawCandidates.push(...twitchClips);
    }
    if (hasKick) {
      const kickClips = await scoutKickForStreamer(row, seenTracker);
      streamerHits += kickClips.length;
      rawCandidates.push(...kickClips);
    }
    if (
      (!skipYouTubeInCloud || primary === "YOUTUBE" || (targets.length > 0 && streamerHits < 3)) &&
      (primary === "YOUTUBE" || other.includes("YOUTUBE"))
    ) {
      const ytClips = await scoutYouTubeForStreamer(row, seenTracker, preferredTopic);
      rawCandidates.push(...ytClips);
    }
  }

  const candidates = deduplicateAndInterleave(rawCandidates, preferredTopic);
  return {
    candidates,
    clearedCount: clearedStreamers.length,
    totalStreamers: permissions.length,
  };
}

export async function findAuthenticBrollForStreamer(streamerName) {
  const permissions = loadPermissions();
  const row = permissions.find((r) => isSameStreamer(r.Streamer_Name, streamerName));
  if (!row || !isPermissionCleared(row.Policy_Status)) {
    return [];
  }

  const twitchClientId = process.env.TWITCH_CLIENT_ID?.trim();
  const twitchClientSecret = process.env.TWITCH_CLIENT_SECRET?.trim();
  const other = String(row.Other_Platforms || "").toUpperCase();
  const primary = String(row.Primary_Platform || "").toUpperCase();

  if (twitchClientId && twitchClientSecret && (primary === "TWITCH" || other.includes("TWITCH"))) {
    try {
      const twitchToken = await getTwitchAppToken(twitchClientId, twitchClientSecret);
      const emptyTracker = buildSeenTracker([], []);
      const clips = await scoutTwitchForStreamer(row, twitchToken, twitchClientId, emptyTracker, {
        lookbacksHours: [168, 720],
        allowProcessed: true,
        includeAllTime: true,
      });
      if (clips.length > 0) {
        return clips.slice(0, 2);
      }
    } catch (err) {
      console.warn(`[SCOUT] Authentic B-roll Twitch lookup failed for ${streamerName}:`, err.message);
    }
  }

  if (process.env.GITHUB_ACTIONS !== "true" && (primary === "YOUTUBE" || other.includes("YOUTUBE"))) {
    const emptyTracker = buildSeenTracker([], []);
    const ytClips = await scoutYouTubeForStreamer(row, emptyTracker);
    if (ytClips.length > 0) {
      return ytClips.slice(0, 2);
    }
  }

  return [];
}

function formatDateAfterYmd(maxAgeDays) {
  const days = Number(maxAgeDays || 0);
  if (!(days > 0)) return "";
  const dt = new Date(Date.now() - days * 86_400_000);
  return `${dt.getUTCFullYear()}${String(dt.getUTCMonth() + 1).padStart(2, "0")}${String(
    dt.getUTCDate()
  ).padStart(2, "0")}`;
}

export async function downloadClipToPath(candidate, destMp4Path) {
  if (candidate.sourceType === "file" && candidate.filePath) {
    fs.copyFileSync(candidate.filePath, destMp4Path);
    return destMp4Path;
  }

  if (!commandExists(ytDlpCmd)) {
    throw new Error(`yt-dlp not found (${ytDlpCmd})`);
  }

  const hasSlice =
    typeof candidate.sectionStartSec === "number" &&
    typeof candidate.sectionEndSec === "number" &&
    candidate.sectionEndSec > candidate.sectionStartSec;
  const dateAfterYmd = formatDateAfterYmd(candidate.maxAgeDays);

  let lastErr = null;
  let cookiesInvalid = false;
  for (const profile of getYtDlpClientProfiles(candidate.sourceUrl)) {
    if (cookiesInvalid && profile.label.startsWith("cookies+")) {
      continue;
    }
    const baseArgs = [
      ...profile.args,
      "-f",
      "bestvideo[vcodec^=avc1][height<=1080]+bestaudio[ext=m4a]/best[ext=mp4][height<=1080]/bestvideo[height<=1080]+bestaudio/best[height<=1080]/best",
      "--merge-output-format",
      "mp4",
      "--no-playlist",
      ...(dateAfterYmd ? ["--dateafter", dateAfterYmd] : []),
    ];

    try {
      if (hasSlice) {
        const startSec = Math.max(0, Math.floor(candidate.sectionStartSec));
        const endSec = Math.ceil(candidate.sectionEndSec);
        try {
          await runCommand(ytDlpCmd, [
            ...baseArgs,
            "--download-sections",
            `*${startSec}-${endSec}`,
            "-o",
            destMp4Path,
            "--",
            candidate.sourceUrl,
          ]);
          if (fs.existsSync(destMp4Path) && fs.statSync(destMp4Path).size > 10_000) {
            return destMp4Path;
          }
        } catch (err) {
          // Retry once on same client with single-stream progressive/HLS format (avoids DASH merge failures on long movies)
          try {
            if (fs.existsSync(destMp4Path)) fs.unlinkSync(destMp4Path);
          } catch {}
          try {
            await runCommand(ytDlpCmd, [
              ...profile.args,
              "-f",
              "best[ext=mp4][height<=1080]/best[height<=1080]/best",
              "--merge-output-format",
              "mp4",
              "--no-playlist",
              ...(dateAfterYmd ? ["--dateafter", dateAfterYmd] : []),
              "--download-sections",
              `*${startSec}-${endSec}`,
              "-o",
              destMp4Path,
              "--",
              candidate.sourceUrl,
            ]);
            if (fs.existsSync(destMp4Path) && fs.statSync(destMp4Path).size > 10_000) {
              return destMp4Path;
            }
          } catch (singleErr) {
            if ((candidate.totalDurationSec || 0) > 240) {
              throw new Error(
                `Partial section download failed for long video (${candidate.totalDurationSec}s): ${singleErr.message || err.message}`
              );
            }
          }
          console.warn(
            `[SCOUT] --download-sections fallback (${err.message}); downloading & trimming locally.`
          );
        }

        if ((candidate.totalDurationSec || 0) <= 240) {
          const fullTemp = `${destMp4Path}.full.mp4`;
          await runCommand(ytDlpCmd, [...baseArgs, "-o", fullTemp, "--", candidate.sourceUrl]);
          await runCommand(ffmpegPath, [
            "-y",
            "-ss",
            String(startSec),
            "-t",
            String(Math.max(10, endSec - startSec)),
            "-i",
            fullTemp,
            "-c:v",
            "libx264",
            "-preset",
            "veryfast",
            "-crf",
            "20",
            "-c:a",
            "aac",
            destMp4Path,
          ]);
          if (fs.existsSync(fullTemp)) fs.unlinkSync(fullTemp);
          return destMp4Path;
        }
      } else {
        await runCommand(ytDlpCmd, [...baseArgs, "-o", destMp4Path, "--", candidate.sourceUrl]);
        return destMp4Path;
      }
    } catch (err) {
      lastErr = err;
      if (fs.existsSync(destMp4Path)) {
        try {
          fs.unlinkSync(destMp4Path);
        } catch {
          // ignore cleanup failure
        }
      }
      const errMsg = String(err?.message || err);
      console.warn(
        `[SCOUT] yt-dlp profile "${profile.label}" failed (${errMsg}) — trying next profile...`
      );
      if (
        profile.label.startsWith("cookies+") &&
        /cookies are no longer valid|Sign in to confirm|This content isn.?t available/i.test(errMsg)
      ) {
        cookiesInvalid = true;
      }
    }
  }

  throw lastErr || new Error(`yt-dlp download failed for ${candidate.sourceUrl}`);
}

let cachedImpersonateChromeSupport = null;
function hasCurlCffiChromeImpersonate() {
  if (cachedImpersonateChromeSupport !== null) return cachedImpersonateChromeSupport;
  try {
    const res = spawnSync(ytDlpCmd, ["--list-impersonate-targets"], {
      encoding: "utf8",
      timeout: 6000,
      windowsHide: true,
    });
    const out = `${res.stdout || ""}\n${res.stderr || ""}`.toLowerCase();
    cachedImpersonateChromeSupport = /(?:^|\n)\s*chrome\s+[a-z0-9]/i.test(out) && !/not available|missing dependencies/i.test(out);
  } catch {
    cachedImpersonateChromeSupport = false;
  }
  return cachedImpersonateChromeSupport;
}

/**
 * Orders YouTube yt-dlp client profiles so authenticated cookies+ profiles are
 * attempted before default-cookieless whenever YOUTUBE_COOKIES is loaded.
 */
export function orderYtProfilesForNewsClip(ytProfiles = []) {
  const list = Array.isArray(ytProfiles) ? ytProfiles : [];
  const cookieProfiles = list.filter((p) => String(p?.label || "").startsWith("cookies+"));
  if (cookieProfiles.length > 0) {
    const others = list.filter((p) => !String(p?.label || "").startsWith("cookies+"));
    return [...cookieProfiles, ...others];
  }
  const cookieless = list.filter((p) => p?.label === "default-cookieless");
  const rest = list.filter((p) => p?.label !== "default-cookieless");
  return [...cookieless, ...rest];
}

export async function downloadNewsVideoClip(sourceUrl, destMp4Path, opts = {}) {
  if (!commandExists(ytDlpCmd)) {
    throw new Error(`yt-dlp not found (${ytDlpCmd})`);
  }

  let resolvedUrl = "";
  let resolvedDest = destMp4Path;
  let resolvedOpts = opts && typeof opts === "object" ? { ...opts } : {};

  if (sourceUrl && typeof sourceUrl === "object") {
    const { url, sourceUrl: altUrl, destMp4Path: objDest, ...rest } = sourceUrl;
    resolvedUrl = String(url || altUrl || "").trim();
    if (!resolvedDest && objDest) resolvedDest = objDest;
    resolvedOpts = { ...rest, ...resolvedOpts };
  } else {
    resolvedUrl = String(sourceUrl || "").trim();
  }

  if (!/^https?:\/\//i.test(resolvedUrl)) {
    throw new Error(`Invalid sourceUrl: ${resolvedUrl || "(empty)"}`);
  }
  if (!resolvedDest || typeof resolvedDest !== "string") {
    throw new Error("Missing destMp4Path");
  }

  const startSec = Math.max(0, Math.floor(Number(resolvedOpts.startSec ?? 2)));
  const endSec = Math.max(startSec + 4, Math.ceil(Number(resolvedOpts.endSec ?? startSec + 20)));
  const totalDurationSec = Number(resolvedOpts.totalDurationSec ?? 60);
  const useImpersonate = Boolean(resolvedOpts.useImpersonate);
  const includeAudio = Boolean(resolvedOpts.includeAudio);
  const dateAfterYmd = formatDateAfterYmd(resolvedOpts.maxAgeDays);

  const isYt = /youtube\.com|youtu\.be/i.test(resolvedUrl);
  const profiles = [];
  if (isYt) {
    const ytProfiles = getYtDlpClientProfiles(resolvedUrl);
    profiles.push(...orderYtProfilesForNewsClip(ytProfiles));
  } else {
    if (useImpersonate && hasCurlCffiChromeImpersonate()) {
      profiles.push({
        label: "impersonate-chrome",
        args: [...getYtDlpCommonArgs(), "--impersonate", "chrome"],
      });
    }
    profiles.push({ label: "default", args: getYtDlpBaseArgs(resolvedUrl) });
  }

  const maxProfiles = Number(resolvedOpts.maxProfiles) > 0 ? Number(resolvedOpts.maxProfiles) : profiles.length;
  const cmdTimeoutMs = Number(resolvedOpts.timeoutMs) > 0 ? Number(resolvedOpts.timeoutMs) : 65_000;
  const fmtSelector = includeAudio
    ? "bestvideo[height<=1080][vcodec^=avc1]+bestaudio[ext=m4a]/bestvideo[height<=1080]+bestaudio/best[height<=1080][ext=mp4]/best[height<=1080]/best"
    : "bestvideo[height<=1920][width<=1920][vcodec^=avc1]/bestvideo[height<=1080][vcodec^=avc1]/bestvideo[height<=1920][ext=mp4]/best[height<=1080][ext=mp4]/bestvideo[height<=1920]/best[height<=1080]/best";

  let lastErr = null;
  let cookiesInvalid = false;
  const hasCookieProfiles = profiles.some((p) => p.label.startsWith("cookies+"));

  for (const profile of profiles.slice(0, maxProfiles)) {
    if (cookiesInvalid && profile.label.startsWith("cookies+")) {
      continue;
    }
    const baseArgs = [
      ...profile.args,
      "-f",
      fmtSelector,
      ...(includeAudio ? ["--merge-output-format", "mp4"] : []),
      "--no-playlist",
      ...(dateAfterYmd ? ["--dateafter", dateAfterYmd] : []),
    ];
    const fullTemp = `${resolvedDest}.full.mp4`;
    try {
      try {
        await runCommand(
          ytDlpCmd,
          [
            ...baseArgs,
            "--download-sections",
            `*${startSec}-${endSec}`,
            "-o",
            resolvedDest,
            resolvedUrl,
          ],
          { timeoutMs: cmdTimeoutMs }
        );
        if (fs.existsSync(resolvedDest) && fs.statSync(resolvedDest).size > 25_000) {
          return resolvedDest;
        }
      } catch (secErr) {
        if (isNonRetryableProfileError(secErr.message)) {
          throw secErr;
        }
        if (totalDurationSec > 360) {
          throw new Error(`section download failed (${totalDurationSec}s): ${secErr.message}`);
        }
        console.warn(`[NEWS-VID] Section fallback (${profile.label}): trimming locally...`);
      }

      if (totalDurationSec <= 360) {
        await runCommand(ytDlpCmd, [...baseArgs, "-o", fullTemp, resolvedUrl], { timeoutMs: cmdTimeoutMs });
        const trimArgs = includeAudio
          ? [
              "-y",
              "-ss",
              String(startSec),
              "-t",
              String(Math.max(8, endSec - startSec)),
              "-i",
              fullTemp,
              "-map",
              "0:v:0",
              "-map",
              "0:a:0?",
              "-c:v",
              "libx264",
              "-preset",
              "veryfast",
              "-crf",
              "19",
              "-c:a",
              "aac",
              "-b:a",
              "192k",
              "-ar",
              "48000",
              "-ac",
              "2",
              resolvedDest,
            ]
          : [
              "-y",
              "-ss",
              String(startSec),
              "-t",
              String(Math.max(8, endSec - startSec)),
              "-i",
              fullTemp,
              "-an",
              "-c:v",
              "libx264",
              "-preset",
              "veryfast",
              "-crf",
              "19",
              resolvedDest,
            ];
        await runCommand(ffmpegPath, trimArgs, { timeoutMs: 45_000 });
        if (fs.existsSync(fullTemp)) fs.unlinkSync(fullTemp);
        if (fs.existsSync(resolvedDest) && fs.statSync(resolvedDest).size > 25_000) {
          return resolvedDest;
        }
      }
      throw new Error("Downloaded clip missing or too small");
    } catch (err) {
      lastErr = err;
      for (const p of [resolvedDest, fullTemp]) {
        if (fs.existsSync(p)) {
          try {
            fs.unlinkSync(p);
          } catch {}
        }
      }
      const errMsg = String(err?.message || err);
      console.warn(`[NEWS-VID] Profile "${profile.label}" failed: ${errMsg}`);
      if (profile.label.startsWith("cookies+") && /cookies are no longer valid|Sign in to confirm/i.test(errMsg)) {
        cookiesInvalid = true;
      }
      if (
        profile.label === "default-cookieless" &&
        (!hasCookieProfiles || cookiesInvalid) &&
        /HTTP Error 429|Video unavailable|Private video/i.test(errMsg)
      ) {
        break;
      }
    }
  }

  throw lastErr || new Error(`yt-dlp news video download failed for ${resolvedUrl}`);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const result = await findClipCandidates();
  console.log("");
  console.log(
    `[SCOUT] Cleared streamers: ${result.clearedCount}/${result.totalStreamers} | Candidate clips ready: ${result.candidates.length}`
  );
  if (result.clearedCount === 0) {
    console.log(
      "[SCOUT] No streamers are marked as cleared yet in _ops/streamer-permissions.csv."
    );
    console.log(
      "        Change Policy_Status from NEEDS_VERIFICATION to OPEN_WITH_CREDIT / WRITTEN_PERMISSION / LICENSED_PROGRAM once verified."
    );
  } else {
    for (const c of result.candidates.slice(0, 5)) {
      console.log(`  - [${c.platform}] ${c.streamerName}: "${c.title}" (${c.sourceUrl || c.filePath})`);
    }
  }
}
