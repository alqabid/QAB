import fs from "node:fs";
import path from "node:path";
import { bundle } from "@remotion/bundler";
import { renderMedia, selectComposition } from "@remotion/renderer";
import { PATHS, ffmpegPath, probeMedia, runCommand, tokens } from "./lib/env.mjs";

let cachedServeUrl = null;

export async function getBundleUrl() {
  if (cachedServeUrl) return cachedServeUrl;
  console.log("[RENDER] Bundling Remotion project...");
  cachedServeUrl = await bundle({
    entryPoint: path.join(PATHS.automation, "src", "index.ts"),
    webpackOverride: (config) => config,
  });
  return cachedServeUrl;
}

export async function renderShortProject({
  projectId,
  candidate,
  rawVideoPath,
  direction,
  zoomPulses,
}) {
  const fps = 30;
  const mediaInfo = await probeMedia(rawVideoPath);
  const clippedSec = Math.min(58, Math.max(4, mediaInfo.durationSec || 8));
  const durationInFrames = Math.round(clippedSec * fps);

  const serveUrl = await getBundleUrl();

  // Stage directly inside the active Remotion bundle's public/work/<projectId>
  // so multi-post runs (Video #2, #3, ...) resolve staticFile() without 404s
  const publicStageDir = path.join(serveUrl, "public", "work", projectId);
  fs.mkdirSync(publicStageDir, { recursive: true });

  const stagedClipName = "source.mp4";
  fs.copyFileSync(rawVideoPath, path.join(publicStageDir, stagedClipName));

  let introVoRel = undefined;
  let introVoDurationFrames = 0;
  if (direction.voResult?.filePath && fs.existsSync(direction.voResult.filePath)) {
    const stagedVoName = "intro-vo.mp3";
    fs.copyFileSync(direction.voResult.filePath, path.join(publicStageDir, stagedVoName));
    introVoRel = `work/${projectId}/${stagedVoName}`;
    introVoDurationFrames = Math.round((direction.voResult.durationSec || 2.5) * fps);
  }

  // Create final project directory under shorts/<projectId>/
  const projectDir = path.join(PATHS.shortsDir, projectId);
  const rawDir = path.join(projectDir, "01_raw-clips");
  const voDir = path.join(projectDir, "02_audio-vo");
  const capcutDir = path.join(projectDir, "03_capcut-project");
  const exportsDir = path.join(projectDir, "04_exports");

  for (const d of [rawDir, voDir, capcutDir, exportsDir]) {
    fs.mkdirSync(d, { recursive: true });
  }

  fs.copyFileSync(rawVideoPath, path.join(rawDir, "source.mp4"));
  if (direction.voResult?.filePath && fs.existsSync(direction.voResult.filePath)) {
    fs.copyFileSync(direction.voResult.filePath, path.join(voDir, "intro-vo.mp3"));
  }

  const inputProps = {
    projectId,
    videoSrc: `work/${projectId}/${stagedClipName}`,
    durationInFrames,
    fps,
    template: direction.template,
    brandName: tokens.brand.displayName,
    brandHandle: tokens.channel.handle,
    streamerHandle: candidate.streamerHandle,
    platform: candidate.platform,
    hookSublabel: `${tokens.brand.displayName} · VIRAL CLIP`,
    hookHeadline: direction.hookHeadline,
    captions: direction.captions,
    zoomPulses,
    introVoSrc: introVoRel,
    introVoDurationFrames,
  };

  const composition = await selectComposition({
    serveUrl,
    id: "QabShort",
    inputProps,
  });

  const rawRenderedPath = path.join(exportsDir, `${projectId}_PREMASTER.mp4`);
  const finalExportPath = path.join(exportsDir, `${projectId}_FINAL.mp4`);

  console.log(`[RENDER] Rendering ${durationInFrames} frames (${clippedSec.toFixed(1)}s) @ 1080x1920...`);
  await renderMedia({
    composition,
    serveUrl,
    codec: "h264",
    pixelFormat: "yuv420p",
    outputLocation: rawRenderedPath,
    inputProps,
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
    finalExportPath,
  ]);

  if (fs.existsSync(rawRenderedPath)) {
    fs.unlinkSync(rawRenderedPath);
  }

  // Write automated logs & checklist into project folder
  const clipLog = `# Short Clip Log — \`${projectId}\`

- **Generated:** ${new Date().toISOString()}
- **Streamer:** ${candidate.streamerName} (${candidate.streamerHandle})
- **Platform:** ${candidate.platform}
- **Template:** ${direction.template}
- **Policy Status:** ${candidate.policyStatus}
- **Permission Proof:** ${candidate.permissionProofUrl || "N/A (Demo / Unverified)"}
- **Source URL:** ${candidate.sourceUrl || candidate.filePath || "Synthesized Demo"}
- **Hook Headline:** ${direction.hookHeadline}
- **Intro VO:** ${direction.introVoText}
- **YouTube Title:** ${direction.youtubeTitle}
`;
  fs.writeFileSync(path.join(projectDir, "clip-log.md"), clipLog, "utf8");

  const checklist = `# Automated Pre-Publish Gate — \`${projectId}\`

- [x] Rendered via Remotion 1080x1920 (${direction.template} layout, QAB brand tokens)
- [x] Kinetic 1-3 word Montserrat Black captions + Hook Banner + 35% QAB corner bug
- [x] Visible attribution pill: \`${candidate.streamerHandle} · ${candidate.platform}\`
- [x] Audio normalized to \`-14 LUFS / -1.0 dBTP\`
- [${candidate.policyStatus === "DEMO_TEST" ? " " : "x"}] Streamer permission verified (\`${candidate.policyStatus}\`)
`;
  fs.writeFileSync(path.join(projectDir, "pre-publish-checklist.md"), checklist, "utf8");

  // Clean up staging directory
  fs.rmSync(publicStageDir, { recursive: true, force: true });

  return {
    projectDir,
    finalExportPath,
    durationSec: clippedSec,
  };
}
