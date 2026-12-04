import fs from "node:fs";
import path from "node:path";
import {
  PATHS,
  appendCalendarRow,
  commandExists,
  edgeTtsCmd,
  ffmpegPath,
  recordProcessedClip,
  runCommand,
  toKebab,
} from "./lib/env.mjs";
import { downloadClipToPath, findClipCandidates } from "./scout.mjs";
import {
  detectAudioZoomPulses,
  ensureH264Compatible,
  measureAudioVolume,
  transcribeClip,
} from "./transcribe.mjs";
import { directShort } from "./direct.mjs";
import { renderShortProject } from "./render-short.mjs";
import { renderShortThumbnail } from "./thumbnail.mjs";
import { checkYouTubeAuthFiles, uploadShortToYouTube } from "./upload-youtube.mjs";

const args = new Set(process.argv.slice(2));
const isDemo = args.has("--demo");
const isDryRun = args.has("--dry-run") || isDemo;

async function createDemoCandidate(workDir) {
  console.log("[DEMO] Synthesizing realistic 8-second 16:9 test stream clip...");
  const voWav = path.join(workDir, "demo-streamer-line.mp3");
  const demoVideo = path.join(workDir, "demo-source.mp4");

  const line =
    "Wait hold on chat! No way he actually just jumped off the map right now, bro crashed out!";

  if (commandExists(edgeTtsCmd)) {
    await runCommand(edgeTtsCmd, [
      "--voice",
      "en-US-AndrewNeural",
      "--rate=+12%",
      "--text",
      line,
      "--write-media",
      voWav,
    ]);
  }

  const hasSpokenDemo = fs.existsSync(voWav);

  if (hasSpokenDemo) {
    await runCommand(ffmpegPath, [
      "-y",
      "-f",
      "lavfi",
      "-i",
      "testsrc2=size=1280x720:rate=30:duration=8",
      "-i",
      voWav,
      "-c:v",
      "libx264",
      "-pix_fmt",
      "yuv420p",
      "-c:a",
      "aac",
      "-shortest",
      demoVideo,
    ]);
  } else {
    await runCommand(ffmpegPath, [
      "-y",
      "-f",
      "lavfi",
      "-i",
      "testsrc2=size=1280x720:rate=30:duration=8",
      "-f",
      "lavfi",
      "-i",
      "sine=frequency=440:duration=8",
      "-c:v",
      "libx264",
      "-pix_fmt",
      "yuv420p",
      "-c:a",
      "aac",
      "-shortest",
      demoVideo,
    ]);
  }

  return {
    clipId: `demo:${Date.now()}`,
    sourceType: "file",
    filePath: demoVideo,
    sourceUrl: "",
    streamerName: "Demo Streamer",
    streamerHandle: "@DEMOSTREAMER",
    platform: "TWITCH",
    title: "BRO REALLY CRASHED OUT LIVE",
    policyStatus: "DEMO_TEST",
    permissionProofUrl: "Local smoke test",
    templateHint: "split",
  };
}

async function main() {
  const tempRoot = path.join(PATHS.automation, ".tmp-autopilot");
  fs.mkdirSync(tempRoot, { recursive: true });

  try {
    let maxPosts = 1;
    let candidatePool = [];

    if (isDemo) {
      const demoCand = await createDemoCandidate(tempRoot);
      candidatePool = [demoCand];
    } else {
      const scoutResult = await findClipCandidates();
      if (scoutResult.clearedCount === 0 && scoutResult.candidates.length === 0) {
        console.log("");
        console.log("[AUTOPILOT] Stopped safely: 0 streamers are cleared in _ops/streamer-permissions.csv.");
        console.log("            Verify a streamer's clip policy, update Policy_Status to OPEN_WITH_CREDIT,");
        console.log("            and re-run. Or run 'npm run autopilot:demo' to test rendering right now.");
        return;
      }

      if (scoutResult.candidates.length === 0) {
        console.log("[AUTOPILOT] No new unposted clips found right now. Nothing to render.");
        return;
      }

      maxPosts = Math.max(1, Number(process.env.MAX_POSTS_PER_RUN || 1));
      candidatePool = scoutResult.candidates;
    }

    let publishedCount = 0;

    for (const candidate of candidatePool) {
      if (publishedCount >= maxPosts) break;

      const dateStr = new Date().toISOString().slice(0, 10);
      const streamerSlug = toKebab(candidate.streamerName);
      const titleSlug = isDemo
        ? "autopilot-smoke-test"
        : toKebab(candidate.title).split("-").slice(0, 4).join("-") || "viral-clip";
      const projectId = `${dateStr}_${streamerSlug}_${titleSlug}`;

      const workDir = path.join(tempRoot, projectId);
      fs.mkdirSync(workDir, { recursive: true });

      const rawClipPath = path.join(workDir, "raw-clip.mp4");
      console.log("");
      console.log(`[AUTOPILOT] Checking ${projectId} (${candidate.streamerName} · ${candidate.platform})...`);
      await downloadClipToPath(candidate, rawClipPath);

      const volume = await measureAudioVolume(rawClipPath);
      console.log(
        `[AUTOPILOT] Audio check: hasAudio=${volume.hasAudio}, mean=${volume.meanVolumeDb} dB, max=${volume.maxVolumeDb} dB`
      );
      if (!volume.hasAudio || volume.maxVolumeDb < -35 || volume.meanVolumeDb < -55) {
        console.warn(
          `[AUTOPILOT] Skipping muted/silent clip "${candidate.title}" (${volume.maxVolumeDb} dB). Trying next candidate...`
        );
        if (!isDemo) {
          recordProcessedClip({
            clipId: candidate.clipId,
            projectId,
            status: "SKIPPED_MUTED",
            streamerName: candidate.streamerName,
          });
        }
        continue;
      }

      const compatClipPath = await ensureH264Compatible(
        rawClipPath,
        path.join(workDir, "compat-clip.mp4")
      );

      console.log("[AUTOPILOT] Running local Whisper transcription + audio peak detection...");
      const transcript = await transcribeClip(compatClipPath, workDir);
      console.log(`[AUTOPILOT] Whisper detected ${transcript.words.length} spoken words.`);

      if (transcript.words.length < 4) {
        console.warn(
          `[AUTOPILOT] Skipping clip with <4 spoken words for subtitles ("${candidate.title}"). Trying next candidate...`
        );
        if (!isDemo) {
          recordProcessedClip({
            clipId: candidate.clipId,
            projectId,
            status: "SKIPPED_NO_SPEECH",
            streamerName: candidate.streamerName,
          });
        }
        continue;
      }

      const zoomPulses = await detectAudioZoomPulses(compatClipPath, 30);

      console.log("[AUTOPILOT] Generating Hook Banner, kinetic captions & intro VO...");
      const direction = await directShort(candidate, transcript, workDir);

      const rendered = await renderShortProject({
        projectId,
        candidate,
        rawVideoPath: compatClipPath,
        direction,
        zoomPulses,
      });

      const thumbnailPath = await renderShortThumbnail({
        projectId,
        projectDir: rendered.projectDir,
        videoPath: compatClipPath,
        zoomPulses,
        candidate,
        direction,
      });

      console.log(`[AUTOPILOT] Final mastered Short ready: ${rendered.finalExportPath}`);
      console.log(`[AUTOPILOT] 1080x1920 Shorts thumbnail ready: ${thumbnailPath}`);

      if (isDryRun) {
        console.log("[AUTOPILOT] --dry-run / --demo active: skipping YouTube upload.");
        if (!isDemo) {
          appendCalendarRow({
            Project_ID: projectId,
            Format: "Short (9:16)",
            Streamer: candidate.streamerName,
            Title_Hook: direction.hookHeadline,
            Status: "RENDERED_DRY_RUN",
            Permission_Cleared: "YES",
            Transformative_Check: "YES",
            Publish_Date: "",
            YouTube_URL: "",
            Viewed_Pct: "",
            Avg_View_Duration: "",
            Notes: "Rendered locally with --dry-run",
          });
        }
        publishedCount++;
      } else {
        const authStatus = checkYouTubeAuthFiles();
        if (!authStatus.ready) {
          console.warn(
            "[AUTOPILOT] Rendered successfully, but YouTube OAuth is not set up yet. Run 'npm run auth:youtube' first."
          );
          publishedCount++;
        } else {
          await uploadShortToYouTube({
            projectId,
            videoPath: rendered.finalExportPath,
            thumbnailPath,
            candidate,
            direction,
          });
          publishedCount++;
        }
      }
    }

    if (!isDemo && publishedCount === 0) {
      console.warn("[AUTOPILOT] Checked available candidates, but none passed audio + subtitle checks.");
    }
  } finally {
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error("[AUTOPILOT] Fatal error:", err);
  process.exit(1);
});
