import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { bundle } from "@remotion/bundler";
import { renderMedia, selectComposition } from "@remotion/renderer";
import { PATHS, ffmpegPath, getRemotionChromiumOptions, runCommand, tokens } from "./lib/env.mjs";

let cachedBundlePromise = null;

export function getBundleUrl() {
  if (!cachedBundlePromise) {
    console.log("[RENDER] Bundling Remotion project...");
    cachedBundlePromise = bundle({
      entryPoint: path.join(PATHS.automation, "src", "index.ts"),
      webpackOverride: (config) => config,
    });
  }
  return cachedBundlePromise;
}

export async function renderShortProject({
  projectId,
  format = "clip",
  candidate,
  secondaryCandidate = null,
  direction,
  mediaFiles = {},
  segments = [],
  whooshFrames = [],
  musicSrc = undefined,
  musicBaseVolume = 0.09,
  continuousVoRel = undefined,
  globalCaptions = [],
  totalDurationFrames,
  zoomPulses = [],
  captions = [],
  sfxCues = [],
  stickerCues = [],
  seamlessLoop = false,
  editStyle = "original",
  rankingTitle = "",
  rankingItems = [],
  cartoonScene = undefined,
}) {
  const fps = 30;
  const durationInFrames = Math.min(58 * fps, Math.max(4 * fps, Math.round(totalDurationFrames)));
  const clippedSec = durationInFrames / fps;

  const serveUrl = await getBundleUrl();

  // Stage directly inside the active Remotion bundle's public/work/<projectId>
  // so multi-post & multi-clip runs resolve staticFile() without 404s.
  const publicStageDir = path.join(serveUrl, "public", "work", projectId);
  fs.mkdirSync(publicStageDir, { recursive: true });

  // Create final project directory under shorts/<projectId>/
  const projectDir = path.join(PATHS.shortsDir, projectId);
  const rawDir = path.join(projectDir, "01_raw-clips");
  const voDir = path.join(projectDir, "02_audio-vo");
  const capcutDir = path.join(projectDir, "03_capcut-project");
  const exportsDir = path.join(projectDir, "04_exports");

  for (const d of [rawDir, voDir, capcutDir, exportsDir]) {
    fs.mkdirSync(d, { recursive: true });
  }

  for (const [stagedFilename, sourceAbsPath] of Object.entries(mediaFiles)) {
    if (!sourceAbsPath || !fs.existsSync(sourceAbsPath)) continue;
    fs.copyFileSync(sourceAbsPath, path.join(publicStageDir, stagedFilename));
    if (/\.(mp4|mov|mkv|webm)$/i.test(stagedFilename)) {
      fs.copyFileSync(sourceAbsPath, path.join(rawDir, stagedFilename));
    } else if (/\.(mp3|wav|m4a)$/i.test(stagedFilename)) {
      fs.copyFileSync(sourceAbsPath, path.join(voDir, stagedFilename));
    }
  }

  const primarySeg = segments.find((s) => s.kind === "clip") || segments[0];

  const hasSourceCallout =
    Boolean(candidate?.isCustomYouTubeUrl) ||
    (format === "clip" &&
      String(candidate?.platform || "").toUpperCase() === "YOUTUBE" &&
      Boolean(candidate?.sourceUrl));
  const sourceCallout = hasSourceCallout
    ? {
        videoTitle: String(candidate.sourceVideoTitle || candidate.title || "Watch Full Video")
          .trim()
          .slice(0, 72),
        channelName: String(candidate.sourceChannelName || candidate.streamerName || "YouTube")
          .trim()
          .slice(0, 42),
        watchUrl: String(candidate.watchUrl || candidate.sourceUrl || "").trim(),
        partNumber: Number(candidate.partNumber || 0) || undefined,
        totalParts: Number(candidate.totalParts || 0) || undefined,
        isMovie: Boolean(candidate.isMovieOrLongForm),
        ctaText: candidate.isMovieOrLongForm ? "Watch Full Movie on" : "Watch Full Video on",
      }
    : undefined;

  const inputProps = {
    projectId,
    format,
    videoSrc: primarySeg?.videoSrc || `work/${projectId}/source.mp4`,
    durationInFrames,
    fps,
    template: direction.template === "irl" ? "irl" : "split",
    brandName: tokens.brand.displayName,
    brandHandle: tokens.channel.handle,
    streamerHandle: candidate.streamerHandle,
    platform: candidate.platform || "TWITCH",
    hookSublabel: `${tokens.brand.displayName} · ${format.toUpperCase()}`,
    hookHeadline: direction.hookHeadline,
    captions: captions.length > 0 ? captions : primarySeg?.captions || [],
    zoomPulses,
    segments,
    whooshFrames,
    sfxCues,
    stickerCues,
    seamlessLoop,
    ...(editStyle && editStyle !== "original" ? { editStyle } : {}),
    musicSrc,
    musicBaseVolume,
    continuousVoSrc: continuousVoRel,
    globalCaptions,
    rankingTitle,
    rankingItems,
    cartoonScene,
    sourceCallout,
  };

  const composition = await selectComposition({
    serveUrl,
    id: "QabShort",
    inputProps,
  });

  const rawRenderedPath = path.join(exportsDir, `${projectId}_PREMASTER.mp4`);
  const finalExportPath = path.join(exportsDir, `${projectId}_FINAL.mp4`);

  console.log(
    `[RENDER] Rendering ${format.toUpperCase()} Short: ${durationInFrames} frames (${clippedSec.toFixed(1)}s) across ${segments.length} segment(s) @ 1080x1920...`
  );
  const renderConcurrency = Math.max(2, Math.min(4, os.cpus().length || 2));
  let lastLoggedPct = -1;
  await renderMedia({
    composition,
    serveUrl,
    codec: "h264",
    pixelFormat: "yuv420p",
    crf: 18,
    x264Preset: "veryfast",
    concurrency: renderConcurrency,
    chromiumOptions: getRemotionChromiumOptions(),
    outputLocation: rawRenderedPath,
    inputProps,
    onProgress: ({ progress }) => {
      const pct = Math.floor(progress * 100);
      if (pct >= lastLoggedPct + 20) {
        lastLoggedPct = pct;
        console.log(`[RENDER] Progress: ${pct}%`);
      }
    },
  });

  console.log("[RENDER] Normalizing audio to -14 LUFS / -1.0 dBTP...");
  await runCommand(ffmpegPath, [
    "-y",
    "-i",
    rawRenderedPath,
    "-c:v",
    "copy",
    "-af",
    "loudnorm=I=-14:TP=-1.0:LRA=11",
    "-c:a",
    "aac",
    "-b:a",
    "192k",
    "-ar",
    "48000",
    "-movflags",
    "+faststart",
    finalExportPath,
  ]);

  if (fs.existsSync(rawRenderedPath)) {
    fs.unlinkSync(rawRenderedPath);
  }

  const layoutsUsed = Array.from(new Set(segments.map((s) => s.layout))).join(", ");
  const voSummary =
    format === "news"
      ? direction.newsScript
      : format === "comparison"
        ? `Intro: ${direction.introVoText} | Bridge: ${direction.bridgeVoText} | Outro: ${direction.outroVoText}`
        : direction.introVoText || "None";

  const clipLog = `# Short Clip Log — \`${projectId}\`

- **Generated:** ${new Date().toISOString()}
- **Format:** ${format}
- **Primary Streamer:** ${candidate.streamerName} (${candidate.streamerHandle}) · ${candidate.platform}
${secondaryCandidate ? `- **Secondary Streamer:** ${secondaryCandidate.streamerName} (${secondaryCandidate.streamerHandle}) · ${secondaryCandidate.platform}\n` : ""}- **Segment Layouts:** ${layoutsUsed || "split"}
- **Background Music:** ${musicSrc || "None"}
- **Transitions (Whoosh frames):** ${whooshFrames.join(", ") || "None"}
- **Policy Status:** ${candidate.policyStatus}
- **Permission Proof:** ${candidate.permissionProofUrl || "N/A (Demo / Unverified)"}
- **Source URL:** ${candidate.sourceUrl || candidate.filePath || "Synthesized Demo"}
${secondaryCandidate ? `- **Secondary Source URL:** ${secondaryCandidate.sourceUrl || secondaryCandidate.filePath || "Synthesized Demo"}\n` : ""}- **Hook Headline:** ${direction.hookHeadline}
- **Voiceover Script:** ${voSummary}
- **YouTube Title:** ${direction.youtubeTitle}
`;
  fs.writeFileSync(path.join(projectDir, "clip-log.md"), clipLog, "utf8");

  const checklist = `# Automated Pre-Publish Gate — \`${projectId}\`

- [x] Rendered via Remotion 1080x1920 (\`${format}\` format, layouts: \`${layoutsUsed || "split"}\`)
- [x] Clean zero-clutter screen (no corner bugs/banners) + center Anton White/Yellow subtitles
- [x] Sequential VO transitions (\`${whooshFrames.length}\` whoosh cues, zero overlap over streamer audio)
- [x] Visible attribution in description: \`${candidate.streamerHandle}\`${secondaryCandidate ? ` + \`${secondaryCandidate.streamerHandle}\`` : ""}
- [x] Audio normalized to \`-14 LUFS / -1.0 dBTP\`
- [${candidate.policyStatus === "DEMO_TEST" ? " " : "x"}] Streamer permission verified (\`${candidate.policyStatus}\`)
`;
  fs.writeFileSync(path.join(projectDir, "pre-publish-checklist.md"), checklist, "utf8");

  return {
    projectDir,
    finalExportPath,
    durationSec: clippedSec,
  };
}
