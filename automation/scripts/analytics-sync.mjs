import fs from "node:fs";
import path from "node:path";
import { google } from "googleapis";
import { PATHS, loadCalendarRows } from "./lib/env.mjs";
import { checkYouTubeAuthFiles, getAuthenticatedClient } from "./upload-youtube.mjs";

export function extractYouTubeVideoId(url) {
  const raw = String(url || "").trim();
  if (!raw) return "";
  const shortsMatch = raw.match(/youtube\.com\/shorts\/([A-Za-z0-9_-]{6,})/i);
  if (shortsMatch) return shortsMatch[1];
  const shortLinkMatch = raw.match(/youtu\.be\/([A-Za-z0-9_-]{6,})/i);
  if (shortLinkMatch) return shortLinkMatch[1];
  const watchMatch = raw.match(/[?&]v=([A-Za-z0-9_-]{6,})/i);
  if (watchMatch) return watchMatch[1];
  return "";
}

export function loadPerformanceInsights() {
  try {
    if (!fs.existsSync(PATHS.performanceInsightsJson)) return null;
    const parsed = JSON.parse(fs.readFileSync(PATHS.performanceInsightsJson, "utf8"));
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

function summarizeTopGroup(map) {
  return [...map.entries()]
    .map(([key, items]) => {
      const views = items.reduce((sum, x) => sum + x.views, 0);
      const likes = items.reduce((sum, x) => sum + x.likes, 0);
      const retItems = items.filter((x) => typeof x.avgViewPercentage === "number");
      const durItems = items.filter((x) => typeof x.avgViewDurationSec === "number");
      return {
        name: key,
        count: items.length,
        totalViews: views,
        avgViews: Math.round(views / items.length),
        avgLikes: Math.round(likes / items.length),
        likeRatePct: views > 0 ? Number(((likes / views) * 100).toFixed(2)) : 0,
        ...(retItems.length > 0
          ? {
              avgViewPercentage: Number(
                (retItems.reduce((s, x) => s + x.avgViewPercentage, 0) / retItems.length).toFixed(1)
              ),
            }
          : {}),
        ...(durItems.length > 0
          ? {
              avgViewDurationSec: Number(
                (durItems.reduce((s, x) => s + x.avgViewDurationSec, 0) / durItems.length).toFixed(1)
              ),
            }
          : {}),
      };
    })
    .sort((a, b) => b.avgViews - a.avgViews);
}

function escapeCsvCell(value) {
  const s = String(value ?? "");
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export async function fetchYouTubeRetentionMap(auth, videoIds = []) {
  const retentionMap = new Map();
  if (!auth || !Array.isArray(videoIds) || videoIds.length === 0) {
    return retentionMap;
  }
  try {
    const youtubeAnalytics = google.youtubeAnalytics({ version: "v2", auth });
    const endDate = new Date().toISOString().slice(0, 10);
    const startDate = new Date(Date.now() - 90 * 86400_000).toISOString().slice(0, 10);
    for (let i = 0; i < videoIds.length; i += 100) {
      const batch = videoIds.slice(i, i + 100);
      const res = await youtubeAnalytics.reports.query({
        ids: "channel==MINE",
        startDate,
        endDate,
        metrics: "views,averageViewDuration,averageViewPercentage",
        dimensions: "video",
        filters: `video==${batch.join(",")}`,
        maxResults: 200,
      });
      for (const row of res.data?.rows || []) {
        const vid = String(row?.[0] || "").trim();
        if (!vid) continue;
        retentionMap.set(vid, {
          analyticsViews: Number(row?.[1] || 0),
          avgViewDurationSec: Number(Number(row?.[2] || 0).toFixed(1)),
          avgViewPercentage: Number(Number(row?.[3] || 0).toFixed(1)),
        });
      }
    }
  } catch (err) {
    const msg = String(err?.message || err || "");
    if (/403|insufficient|scope|permission|not configured|has not been used/i.test(msg)) {
      console.log(
        "[ANALYTICS] Retention sync skipped (YouTube Analytics API scope not yet granted; run `npm run auth:youtube` when ready)."
      );
    } else {
      console.warn(`[ANALYTICS] Retention sync skipped: ${msg}`);
    }
  }
  return retentionMap;
}

function backfillCalendarRetention(retentionMap) {
  if (!retentionMap || retentionMap.size === 0 || !fs.existsSync(PATHS.calendarCsv)) {
    return 0;
  }
  const rows = loadCalendarRows();
  if (!Array.isArray(rows) || rows.length === 0) return 0;

  const columns = [
    "Project_ID",
    "Format",
    "Streamer",
    "Title_Hook",
    "Status",
    "Permission_Cleared",
    "Transformative_Check",
    "Publish_Date",
    "YouTube_URL",
    "Viewed_Pct",
    "Avg_View_Duration",
    "Notes",
  ];
  let updated = 0;
  for (const r of rows) {
    const vid = extractYouTubeVideoId(r.YouTube_URL);
    const m = vid ? retentionMap.get(vid) : null;
    if (!m) continue;
    const nextPct = `${m.avgViewPercentage}%`;
    const nextDur = `${m.avgViewDurationSec}s`;
    if (r.Viewed_Pct !== nextPct || r.Avg_View_Duration !== nextDur) {
      r.Viewed_Pct = nextPct;
      r.Avg_View_Duration = nextDur;
      updated++;
    }
  }
  if (updated > 0) {
    const lines = [
      columns.join(","),
      ...rows.map((r) => columns.map((c) => escapeCsvCell(r[c])).join(",")),
    ];
    fs.writeFileSync(PATHS.calendarCsv, `${lines.join("\n")}\n`, "utf8");
  }
  return updated;
}

export async function syncChannelInsights() {
  const authStatus = checkYouTubeAuthFiles();
  if (!authStatus.ready) {
    return loadPerformanceInsights();
  }

  const rows = loadCalendarRows().filter(
    (r) =>
      r.Project_ID &&
      !String(r.Project_ID).startsWith("EXAMPLE_") &&
      String(r.YouTube_URL || "").trim().length > 0
  );

  const rowByVideoId = new Map();
  for (const r of rows) {
    const vid = extractYouTubeVideoId(r.YouTube_URL);
    if (vid) rowByVideoId.set(vid, r);
  }

  const videoIds = [...rowByVideoId.keys()];
  if (videoIds.length === 0) {
    return loadPerformanceInsights();
  }

  const auth = getAuthenticatedClient();
  const youtube = google.youtube({ version: "v3", auth });
  const retentionMap = await fetchYouTubeRetentionMap(auth, videoIds);
  if (retentionMap.size > 0) {
    backfillCalendarRetention(retentionMap);
  }

  const enriched = [];
  for (let i = 0; i < videoIds.length; i += 50) {
    const batch = videoIds.slice(i, i + 50);
    const res = await youtube.videos.list({
      part: ["statistics", "snippet"],
      id: batch,
    });
    for (const item of res.data.items || []) {
      const row = rowByVideoId.get(item.id) || {};
      const views = Number(item.statistics?.viewCount || 0);
      const likes = Number(item.statistics?.likeCount || 0);
      const comments = Number(item.statistics?.commentCount || 0);
      const ret = retentionMap.get(item.id);
      const rawFormat = String(row.Format || "clip").toLowerCase();
      const format = rawFormat.includes("cartoon")
        ? "cartoon"
        : rawFormat.includes("ranking")
          ? "ranking"
          : rawFormat.includes("comparison")
            ? "comparison"
            : rawFormat.includes("news")
              ? "news"
              : "clip";
      enriched.push({
        videoId: item.id,
        title: item.snippet?.title || row.Title_Hook || row.Title || "QAB Short",
        url: row.YouTube_URL || `https://youtube.com/shorts/${item.id}`,
        format,
        streamer: String(row.Streamer || row.Streamer_or_Source || "").trim() || "@qabid1",
        views,
        likes,
        comments,
        likeRatePct: views > 0 ? Number(((likes / views) * 100).toFixed(2)) : 0,
        ...(ret
          ? {
              avgViewPercentage: ret.avgViewPercentage,
              avgViewDurationSec: ret.avgViewDurationSec,
            }
          : {}),
        publishedAt: item.snippet?.publishedAt || row.Publish_Date || "",
      });
    }
  }

  if (enriched.length === 0) {
    return loadPerformanceInsights();
  }

  const byFormat = new Map();
  const byStreamer = new Map();
  for (const v of enriched) {
    if (!byFormat.has(v.format)) byFormat.set(v.format, []);
    byFormat.get(v.format).push(v);
    if (!byStreamer.has(v.streamer)) byStreamer.set(v.streamer, []);
    byStreamer.get(v.streamer).push(v);
  }

  const topFormats = summarizeTopGroup(byFormat);
  const topStreamers = summarizeTopGroup(byStreamer).slice(0, 6);
  const topVideos = [...enriched]
    .sort((a, b) => b.views - a.views)
    .slice(0, 5);
  const totalViews = enriched.reduce((s, v) => s + v.views, 0);
  const avgViews = Math.round(totalViews / enriched.length);

  const bestFmt = topFormats[0];
  const bestStreamer = topStreamers[0];
  const guidanceParts = [];
  if (bestFmt) {
    guidanceParts.push(
      `Best-performing format on @qabid1 is ${bestFmt.name.toUpperCase()} (${bestFmt.avgViews} avg views across ${bestFmt.count} Short(s)).`
    );
  }
  if (bestStreamer && bestStreamer.name !== "@qabid1") {
    guidanceParts.push(
      `Top-performing creator is ${bestStreamer.name} (${bestStreamer.avgViews} avg views).`
    );
  }
  if (topVideos[0]) {
    guidanceParts.push(
      `Top Short: "${topVideos[0].title}" (${topVideos[0].views} views).`
    );
  }

  const payload = {
    updatedAt: new Date().toISOString(),
    totalVideos: enriched.length,
    totalViews,
    avgViews,
    topFormats,
    topStreamers,
    topVideos,
    guidanceSummary: guidanceParts.join(" "),
  };

  fs.mkdirSync(path.dirname(PATHS.performanceInsightsJson), { recursive: true });
  fs.writeFileSync(PATHS.performanceInsightsJson, JSON.stringify(payload, null, 2) + "\n", "utf8");
  return payload;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"))) {
  syncChannelInsights()
    .then((res) => {
      console.log("[ANALYTICS] Synced channel insights:", res?.guidanceSummary || "no data yet");
    })
    .catch((err) => {
      console.warn("[ANALYTICS] Sync skipped:", err.message);
    });
}
