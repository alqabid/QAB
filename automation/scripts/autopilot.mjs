import fs from "node:fs";
import path from "node:path";
import {
  PATHS,
  appendCalendarRow,
  commandExists,
  edgeTtsCmd,
  ffmpegPath,
  loadCalendarRows,
  loadProcessedClips,
  loadProposals,
  probeMedia,
  recordProcessedClip,
  runCommand,
  saveProposals,
  toKebab,
} from "./lib/env.mjs";
import {
  analyzeClipWithAI,
  buildSeenTracker,
  detectMusicOrFiller,
  findBestThematicPair,
  findSameStreamCompanion,
  normalizeTitleKey,
  sanitizeHighlightWindows,
} from "./lib/curation.mjs";
import { detectStreamLayout } from "./lib/layout.mjs";
import { writeEngineStatus, summarizeError } from "./lib/engine-status.mjs";
import { detectComedySfxAndStickers } from "./lib/comedy-fx.mjs";
import {
  buildYouTubeUrlError,
  downloadClipToPath,
  findAuthenticBrollForStreamer,
  findClipCandidates,
  matchesTargetStreamer,
  parseTargetStreamers,
  resolveSliceTranscript,
} from "./scout.mjs";
import { findNewsCandidates } from "./news.mjs";
import {
  assertJobAuthentic,
  filterStrictlyMatchingBroll,
  isSameStreamer,
} from "./authenticity.mjs";
import {
  detectAudioZoomPulses,
  ensureH264Compatible,
  measureAudioVolume,
  transcribeClip,
} from "./transcribe.mjs";
import {
  buildCaptionPages,
  directComparisonShort,
  directNewsShort,
  directRankingShort,
  directShort,
} from "./direct.mjs";
import { renderShortProject } from "./render-short.mjs";
import { renderShortThumbnail } from "./thumbnail.mjs";
import { checkYouTubeAuthFiles, uploadShortToYouTube } from "./upload-youtube.mjs";
import { buildCartoonProduction, parseCartoonConfig } from "./cartoon.mjs";

const FPS = 30;
const MAX_SHORT_FRAMES = 58 * FPS;
const ROTATION_SEQUENCE = ["clip", "news", "ranking", "comparison"];

const argv = process.argv.slice(2);
const isDemo = argv.includes("--demo");
const isDryRun = argv.includes("--dry-run") || isDemo;
const formatFlag = argv.find((a) => a.startsWith("--format="));
const proposalFlag = argv.find((a) => a.startsWith("--proposal-id="));
const streamerFlag = argv.find((a) => a.startsWith("--streamer="));
const youtubeUrlFlag = argv.find((a) => a.startsWith("--youtube-url="));
const rankingTopicFlag = argv.find((a) => a.startsWith("--ranking-topic="));
const cartoonConfigFlag = argv.find((a) => a.startsWith("--cartoon-config="));
const targetStreamers = parseTargetStreamers(
  streamerFlag ? streamerFlag.slice("--streamer=".length) : process.env.TARGET_STREAMER || ""
);
const targetYoutubeUrl = (
  youtubeUrlFlag ? youtubeUrlFlag.slice("--youtube-url=".length) : process.env.TARGET_YOUTUBE_URL || ""
).trim();
const rankingTopic = (
  rankingTopicFlag ? rankingTopicFlag.slice("--ranking-topic=".length) : process.env.RANKING_TOPIC || ""
).trim();
const preferredTopic = rankingTopic || (targetYoutubeUrl ? "" : "No Gaming");
const incomingCartoonConfig = parseCartoonConfig(
  cartoonConfigFlag ? cartoonConfigFlag.slice("--cartoon-config=".length) : process.env.CARTOON_CONFIG || ""
);
const proposalIdArg = (
  proposalFlag ? proposalFlag.slice("--proposal-id=".length) : process.env.PROPOSAL_ID || ""
).trim();
const overrideTitle = (process.env.OVERRIDE_TITLE || "").trim();
const overrideThumbHeadline = (process.env.OVERRIDE_THUMB_HEADLINE || "").trim();
const overrideVo = (process.env.OVERRIDE_VO || "").trim();
const overrideDurationSec = Math.max(0, Math.min(58, Number(process.env.OVERRIDE_DURATION_SEC || 0) || 0));
const overrideThumbStyle = (process.env.OVERRIDE_THUMB_STYLE || "").trim();
const seamlessLoop = process.env.SEAMLESS_LOOP === "true";
const requestedEditStyle = (() => {
  const raw = String(
    process.env.EDIT_STYLE || incomingCartoonConfig?.editStyle || incomingCartoonConfig?.edit_style || "original"
  )
    .trim()
    .toLowerCase();
  return ["original", "motion-graphics", "animated-story", "kinetic-minimal"].includes(raw) ? raw : "original";
})();
const requestedFormatRaw = (
  formatFlag ? formatFlag.split("=")[1] : process.env.AUTOPILOT_FORMAT || "auto"
)
  .trim()
  .toLowerCase();
const requestedFormat = ["auto", "clip", "comparison", "news", "ranking", "cartoon"].includes(
  requestedFormatRaw
)
  ? requestedFormatRaw
  : "auto";

function normalizeFormatLabel(raw) {
  const s = String(raw || "").toLowerCase();
  if (s.includes("comparison")) return "comparison";
  if (s.includes("news")) return "news";
  return "clip";
}

function chooseNextFormat(requested, calendarRows, inRunFormats) {
  if (requested !== "auto") return requested;
  const history = [
    ...calendarRows.map((r) => normalizeFormatLabel(r.Format)),
    ...inRunFormats,
  ];
  if (history.length === 0) return ROTATION_SEQUENCE[0];
  return ROTATION_SEQUENCE[history.length % ROTATION_SEQUENCE.length];
}

function shiftAndTrimCaptions(captionPages, startMs, endMs) {
  const result = [];
  for (const page of captionPages || []) {
    const keptWords = (page.words || []).filter(
      (w) => w.endMs > startMs && w.startMs < endMs
    );
    if (keptWords.length === 0) continue;
    const shiftedWords = keptWords.map((w) => ({
      ...w,
      startMs: Math.max(0, w.startMs - startMs),
      endMs: Math.max(80, Math.min(endMs, w.endMs) - startMs),
    }));
    result.push({
      startMs: shiftedWords[0].startMs,
      endMs: shiftedWords[shiftedWords.length - 1].endMs,
      words: shiftedWords,
    });
  }
  return result;
}

function shiftAndTrimPulses(pulses, startFrame, durationFrames) {
  const endFrame = startFrame + durationFrames;
  return (pulses || [])
    .filter(
      (p) => p.startFrame + p.durationFrames > startFrame && p.startFrame < endFrame
    )
    .map((p) => ({
      ...p,
      startFrame: Math.max(0, p.startFrame - startFrame),
    }));
}

function pickBestExcerptWindow(durationSec, zoomPulses, maxWindowSec = 13) {
  const safeDur = Math.max(4, durationSec || 12);
  if (safeDur <= maxWindowSec) {
    return {
      startSec: 0,
      startFrame: 0,
      durationFrames: Math.round(safeDur * FPS),
    };
  }
  const firstPeakSec =
    zoomPulses?.length > 0 ? zoomPulses[0].startFrame / FPS : safeDur * 0.35;
  const startSec = Math.max(
    0,
    Math.min(firstPeakSec - 3.0, safeDur - maxWindowSec)
  );
  return {
    startSec,
    startFrame: Math.round(startSec * FPS),
    durationFrames: Math.round(maxWindowSec * FPS),
  };
}

async function synthesizeDemoVideo({
  outVideoPath,
  voTempPath,
  voice,
  line,
  pattern = "testsrc2",
  durationSec = 10,
}) {
  if (commandExists(edgeTtsCmd)) {
    await runCommand(edgeTtsCmd, [
      "--voice",
      voice,
      "--rate=+12%",
      "--text",
      line,
      "--write-media",
      voTempPath,
    ]);
  }

  if (fs.existsSync(voTempPath)) {
    await runCommand(ffmpegPath, [
      "-y",
      "-f",
      "lavfi",
      "-i",
      `${pattern}=size=1280x720:rate=30:duration=${durationSec}`,
      "-i",
      voTempPath,
      "-af",
      "apad",
      "-t",
      String(durationSec),
      "-c:v",
      "libx264",
      "-pix_fmt",
      "yuv420p",
      "-c:a",
      "aac",
      outVideoPath,
    ]);
  } else {
    await runCommand(ffmpegPath, [
      "-y",
      "-f",
      "lavfi",
      "-i",
      `${pattern}=size=1280x720:rate=30:duration=${durationSec}`,
      "-f",
      "lavfi",
      "-i",
      `sine=frequency=440:duration=${durationSec}`,
      "-c:v",
      "libx264",
      "-pix_fmt",
      "yuv420p",
      "-c:a",
      "aac",
      "-shortest",
      outVideoPath,
    ]);
  }
}

async function createDemoPool(tempRoot) {
  console.log("[DEMO] Synthesizing realistic 16:9 demo streamer clips & breaking news...");
  const clipA = path.join(tempRoot, "demo-alpha.mp4");
  const clipB = path.join(tempRoot, "demo-beta.mp4");

  await synthesizeDemoVideo({
    outVideoPath: clipA,
    voTempPath: path.join(tempRoot, "demo-alpha-line.mp3"),
    voice: "en-US-AndrewNeural",
    line: "Wait hold on chat! No way he actually just jumped off the map right now, bro crashed out!",
    pattern: "testsrc2",
    durationSec: 12,
  });

  await synthesizeDemoVideo({
    outVideoPath: clipB,
    voTempPath: path.join(tempRoot, "demo-beta-line.mp3"),
    voice: "en-US-BrianNeural",
    line: "Nah chat look at my screen right now, I literally just pulled the craziest clutch ever!",
    pattern: "smptebars",
    durationSec: 12,
  });

  const clipCandidates = [
    {
      clipId: `demo:alpha:${Date.now()}`,
      sourceType: "file",
      filePath: clipA,
      sourceUrl: "",
      streamerName: "Demo Alpha",
      streamerHandle: "@DEMOALPHA",
      platform: "TWITCH",
      title: "BRO REALLY CRASHED OUT LIVE",
      policyStatus: "DEMO_TEST",
      permissionProofUrl: "Local smoke test",
      templateHint: "split",
    },
    {
      clipId: `demo:beta:${Date.now()}`,
      sourceType: "file",
      filePath: clipB,
      sourceUrl: "",
      streamerName: "Demo Beta",
      streamerHandle: "@DEMOBETA",
      platform: "TWITCH",
      title: "CRAZIEST CLUTCH EVER ON STREAM",
      policyStatus: "DEMO_TEST",
      permissionProofUrl: "Local smoke test",
      templateHint: "split",
    },
  ];

  const newsCandidates = [
    {
      clipId: `demo:news:${Date.now()}`,
      format: "news",
      streamerName: "Demo Alpha",
      streamerHandle: "@DEMOALPHA",
      matchedStreamers: ["Demo Alpha", "Demo Beta"],
      platform: "NEWS",
      headline: "Demo Alpha Announces Massive Live Event With Demo Beta This Weekend",
      title: "Demo Alpha Announces Massive Live Event With Demo Beta This Weekend",
      sourceName: "QAB Demo Desk",
      sourceUrl: "",
      pubDate: new Date().toUTCString(),
      summary:
        "Top creators announced a surprise collaboration stream this weekend, sending chat into chaos.",
      policyStatus: "DEMO_TEST",
      permissionProofUrl: "Local smoke test",
    },
  ];

  return { clipCandidates, newsCandidates };
}

async function prepareAudibleClip(candidate, workDir, tag = "clip", options = {}) {
  const { skipInterestFilter = false, onSkip = null } = options;
  const safeTag = toKebab(tag) || "clip";
  const clipWorkDir = path.join(workDir, `prep-${safeTag}`);
  fs.mkdirSync(clipWorkDir, { recursive: true });

  const recordSkip = (status, reason = "") => {
    if (reason && typeof onSkip === "function") onSkip(reason);
    if (isDemo) return;
    recordProcessedClip({
      clipId: candidate.clipId,
      projectId: `skipped-${safeTag}`,
      status,
      streamerName: candidate.streamerName,
      sourceUrl: candidate.sourceUrl || "",
      videoId: candidate.videoId || "",
      vodOffset: typeof candidate.vodOffset === "number" ? candidate.vodOffset : null,
      titleKey:
        candidate.titleKey || normalizeTitleKey(candidate.streamerName, candidate.title || ""),
      title: candidate.title || "",
    });
  };

  const rawClipPath = path.join(clipWorkDir, "raw-clip.mp4");
  console.log(
    `[AUTOPILOT] Inspecting clip "${candidate.title}" (${candidate.streamerName} · ${candidate.platform})...`
  );
  try {
    await downloadClipToPath(candidate, rawClipPath);
  } catch (err) {
    console.warn(`[AUTOPILOT] Skipping undownloadable clip "${candidate.title}": ${err.message}`);
    recordSkip("SKIPPED_DOWNLOAD_ERROR", err.message);
    return null;
  }

  try {
    const volume = await measureAudioVolume(rawClipPath);
    console.log(
      `[AUTOPILOT] Audio check: hasAudio=${volume.hasAudio}, mean=${volume.meanVolumeDb} dB, max=${volume.maxVolumeDb} dB`
    );
    if (!volume.hasAudio || volume.maxVolumeDb < -35 || volume.meanVolumeDb < -55) {
      console.warn(
        `[AUTOPILOT] Skipping muted/silent clip "${candidate.title}" (${volume.maxVolumeDb} dB).`
      );
      recordSkip("SKIPPED_MUTED", `Clip audio is muted (${volume.maxVolumeDb} dB)`);
      return null;
    }

    const compatPath = await ensureH264Compatible(
      rawClipPath,
      path.join(clipWorkDir, "compat-clip.mp4")
    );

    const mediaInfo = await probeMedia(compatPath);
    const durationSec = Math.max(4, mediaInfo.durationSec || 10);

    console.log("[AUTOPILOT] Preparing dialogue transcript + audio peak detection...");
    const transcript = await resolveSliceTranscript(candidate, durationSec, () =>
      transcribeClip(compatPath, clipWorkDir)
    );
    console.log(`[AUTOPILOT] Transcript ready: ${transcript.words.length} spoken words.`);

    if (!isDemo && !skipInterestFilter) {
      const fillerCheck = detectMusicOrFiller(candidate, transcript, durationSec);
      if (!fillerCheck.ok) {
        console.warn(
          `[AUTOPILOT] Skipping uninteresting/music clip "${candidate.title}": ${fillerCheck.reason}`
        );
        recordSkip("SKIPPED_LOW_INTEREST", fillerCheck.reason);
        return null;
      }
    } else if (transcript.words.length < 4) {
      console.warn(
        `[AUTOPILOT] Skipping clip with <4 spoken words for subtitles ("${candidate.title}").`
      );
      recordSkip("SKIPPED_NO_SPEECH", "Clip has fewer than 4 spoken words");
      return null;
    }

    const zoomPulses = await detectAudioZoomPulses(compatPath, FPS);
    const curation = await analyzeClipWithAI(
      candidate,
      transcript,
      durationSec,
      zoomPulses,
      preferredTopic
    );

    const minInterest = candidate?.isMovieOrLongForm || candidate?.isCustomYouTubeUrl ? 4 : 6;
    if (!isDemo && !skipInterestFilter && curation.interestScore < minInterest) {
      console.warn(
        `[AUTOPILOT] Skipping low-energy clip "${candidate.title}" (interest=${curation.interestScore}/10, vibe=${curation.vibeCategory}).`
      );
      recordSkip("SKIPPED_LOW_INTEREST", `Low interest score (${curation.interestScore}/10)`);
      return null;
    }

    const streamLayout = await detectStreamLayout(compatPath, candidate, clipWorkDir);
    const enrichedCandidate =
      streamLayout.gameName && !candidate.gameName
        ? { ...candidate, gameName: streamLayout.gameName }
        : candidate;
    console.log(
      `[LAYOUT] Detected streamType=${streamLayout.streamType} -> layout=${streamLayout.recommendedLayout}${streamLayout.facecamBox ? ` | facecam=${JSON.stringify(streamLayout.facecamBox)}` : ""}${enrichedCandidate.gameName ? ` | game="${enrichedCandidate.gameName}"` : ""}`
    );

    return {
      candidate: enrichedCandidate,
      compatPath,
      transcript,
      volume,
      durationSec,
      zoomPulses,
      curation,
      streamLayout,
    };
  } catch (err) {
    console.warn(`[AUTOPILOT] Skipping clip "${candidate.title}" due to processing error: ${err.message}`);
    recordSkip("SKIPPED_PROCESS_ERROR", err.message);
    return null;
  }
}

async function prepareBrollClip(candidate, workDir, tag = "broll") {
  const safeTag = toKebab(tag) || "broll";
  const brollDir = path.join(workDir, `broll-${safeTag}`);
  fs.mkdirSync(brollDir, { recursive: true });
  const rawClipPath = path.join(brollDir, "raw-clip.mp4");
  await downloadClipToPath(candidate, rawClipPath);
  const compatPath = await ensureH264Compatible(
    rawClipPath,
    path.join(brollDir, "compat-clip.mp4")
  );
  const mediaInfo = await probeMedia(compatPath);
  const zoomPulses = await detectAudioZoomPulses(compatPath, FPS);
  return {
    candidate,
    compatPath,
    durationSec: Math.max(4, mediaInfo.durationSec || 10),
    zoomPulses,
  };
}

function buildProjectPartSuffix(candidate) {
  const partNum = Number(candidate?.partNumber || 0);
  const totalParts = Number(candidate?.totalParts || 0);
  if (partNum > 0 && totalParts > 1) return `-p${partNum}`;
  if (typeof candidate?.sectionStartSec === "number" && Number.isFinite(candidate.sectionStartSec)) {
    return `-s${Math.floor(candidate.sectionStartSec)}`;
  }
  return "";
}

async function buildClipJob(
  prepared,
  tempRoot,
  planOverrides = null,
  companionPrepared = null
) {
  const {
    candidate,
    compatPath,
    transcript,
    volume,
    durationSec,
    zoomPulses,
    curation,
    streamLayout,
  } = prepared;
  const dateStr = new Date().toISOString().slice(0, 10);
  const streamerSlug = toKebab(candidate.streamerName);
  const titleSlug = isDemo
    ? "demo-clip-test"
    : toKebab(candidate.title).split("-").slice(0, 4).join("-") || "viral-clip";
  const projectId = `${dateStr}_${streamerSlug}_${titleSlug}${buildProjectPartSuffix(candidate)}`;
  const workDir = path.join(tempRoot, projectId);
  fs.mkdirSync(workDir, { recursive: true });

  console.log("[AUTOPILOT] Directing CLIP Short (highlight-spliced + sequential VO transition)...");
  const direction = await directShort(candidate, transcript, workDir, volume, {
    planOverrides,
    gameName: streamLayout?.gameName || candidate.gameName || "",
  });

  const mediaFiles = {
    "source.mp4": compatPath,
  };
  if (companionPrepared?.compatPath) {
    mediaFiles["source-b.mp4"] = companionPrepared.compatPath;
  }

  const windowsA = sanitizeHighlightWindows(
    planOverrides?.highlightWindows || curation?.highlightWindows,
    durationSec,
    46
  );

  const mainLayout = candidate?.isMovieOrLongForm
    ? "cinema"
    : streamLayout?.recommendedLayout || (direction.template === "irl" ? "full" : "split");
  const segments = [];
  const whooshFrames = [];
  let cursorFrame = 0;

  if (direction.voResult?.filePath && fs.existsSync(direction.voResult.filePath)) {
    mediaFiles["intro-vo.mp3"] = direction.voResult.filePath;
    const introFrames = Math.max(
      45,
      Math.ceil((direction.voResult.durationSec + 0.22) * FPS)
    );
    const previewStartSec =
      windowsA[0]?.startSec ??
      (zoomPulses.length > 0
        ? Math.max(0, Math.min(durationSec - 3.5, zoomPulses[0].startFrame / FPS))
        : 0);
    segments.push({
      id: "vo-intro",
      kind: "vo-intro",
      startFrame: 0,
      durationFrames: introFrames,
      layout: "full",
      videoSrc: `work/${projectId}/source.mp4`,
      videoStartFromFrame: Math.round(previewStartSec * FPS),
      videoVolume: 0.06,
      voSrc: `work/${projectId}/intro-vo.mp3`,
      captions: direction.voResult.captions || [],
      zoomPulses: [],
      transitionIn: "none",
      faceFocus: streamLayout?.faceFocus || undefined,
    });
    cursorFrame = introFrames;
    whooshFrames.push(cursorFrame);
  }

  const effectiveTargetSec = Math.max(
    0,
    Math.min(58, Number(planOverrides?.targetDurationSec || overrideDurationSec || 0) || 0)
  );
  const jobMaxFrames =
    effectiveTargetSec >= 12 ? Math.min(MAX_SHORT_FRAMES, Math.round(effectiveTargetSec * FPS)) : MAX_SHORT_FRAMES;

  const appendHighlightSegments = (
    windows,
    videoRel,
    captionsSource,
    pulsesSource,
    prefix,
    layoutInfo
  ) => {
    const segLayout = candidate?.isMovieOrLongForm
      ? "cinema"
      : layoutInfo?.recommendedLayout || mainLayout;
    for (let idx = 0; idx < windows.length; idx++) {
      const remainingFrames = jobMaxFrames - cursorFrame;
      if (remainingFrames < 3 * FPS) break;
      const win = windows[idx];
      const startFrameOffset = Math.round(win.startSec * FPS);
      const desiredFrames = Math.max(3 * FPS, Math.round((win.endSec - win.startSec) * FPS));
      const segFrames = Math.min(desiredFrames, remainingFrames);
      const startMs = win.startSec * 1000;
      const endMs = startMs + (segFrames / FPS) * 1000;

      if (cursorFrame > 0 && segments.length > 0 && whooshFrames[whooshFrames.length - 1] !== cursorFrame) {
        whooshFrames.push(cursorFrame);
      }

      segments.push({
        id: `${prefix}-${idx + 1}`,
        kind: "clip",
        startFrame: cursorFrame,
        durationFrames: segFrames,
        layout: segLayout,
        videoSrc: videoRel,
        videoStartFromFrame: startFrameOffset,
        videoVolume: 1.0,
        captions: shiftAndTrimCaptions(captionsSource, startMs, endMs),
        zoomPulses: shiftAndTrimPulses(pulsesSource, startFrameOffset, segFrames),
        transitionIn: cursorFrame > 0 ? "whip" : "none",
        facecamBox: layoutInfo?.facecamBox || undefined,
        gameFocusBox: layoutInfo?.gameFocusBox || undefined,
        faceFocus: layoutInfo?.faceFocus || undefined,
        faceTrack: Array.isArray(layoutInfo?.faceTrack)
          ? layoutInfo.faceTrack
              .map((kf) => ({
                frame: Math.round((Number(kf.sec) || 0) * FPS) - startFrameOffset,
                xPct: Number(kf.xPct),
                yPct: Number(kf.yPct),
              }))
              .filter((kf) => kf.frame >= -FPS && kf.frame <= segFrames + FPS)
          : undefined,
        sourceWidth: layoutInfo?.sourceWidth,
        sourceHeight: layoutInfo?.sourceHeight,
      });
      cursorFrame += segFrames;
    }
  };

  appendHighlightSegments(
    windowsA,
    `work/${projectId}/source.mp4`,
    direction.captions,
    zoomPulses,
    "main-clip",
    streamLayout
  );

  const extraClips = [];
  if (companionPrepared?.compatPath && isSameStreamer(candidate.streamerName, companionPrepared.candidate?.streamerName)) {
    const windowsB = sanitizeHighlightWindows(
      planOverrides?.companionHighlightWindows || companionPrepared.curation?.highlightWindows,
      companionPrepared.durationSec,
      24
    );
    const compCaptions = buildCaptionPages(
      companionPrepared.transcript.words,
      direction.crimsonWords
    );
    appendHighlightSegments(
      windowsB,
      `work/${projectId}/source-b.mp4`,
      compCaptions,
      companionPrepared.zoomPulses,
      "companion-clip",
      companionPrepared.streamLayout || streamLayout
    );
    extraClips.push(companionPrepared.candidate);
  }

  const totalDurationFrames = cursorFrame;

  return {
    projectId,
    format: "clip",
    formatLabel: "Short · Clip",
    candidate,
    secondaryCandidate: null,
    secondaryVideoPath: null,
    secondaryZoomPulses: [],
    videoPathForThumb: compatPath,
    zoomPulsesForThumb: zoomPulses,
    extraClipIds: extraClips.map((c) => c.clipId).filter(Boolean),
    extraClips,
    direction,
    mediaFiles,
    segments,
    whooshFrames,
    musicSrc: direction.musicTrack,
    musicBaseVolume: 0.09,
    sourceTranscriptText: `${transcript.fullTranscript || ""} ${companionPrepared?.transcript?.fullTranscript || ""}`.trim(),
    totalDurationFrames,
  };
}

async function buildCartoonJob(
  prepared,
  tempRoot,
  planOverrides = null,
  cartoonConfig = null,
  secondaryPrepared = null
) {
  const {
    candidate,
    compatPath,
    transcript,
    volume,
    durationSec,
    zoomPulses,
    curation,
    streamLayout,
  } = prepared;
  const dateStr = new Date().toISOString().slice(0, 10);
  const streamerSlug = toKebab(candidate.streamerName);
  const titleSlug = isDemo
    ? "demo-cartoon-test"
    : toKebab(candidate.title).split("-").slice(0, 4).join("-") || "3d-cartoon";
  const projectId = `${dateStr}_${streamerSlug}_${titleSlug}${buildProjectPartSuffix(candidate)}-cartoon`;
  const workDir = path.join(tempRoot, projectId);
  fs.mkdirSync(workDir, { recursive: true });

  console.log("[AUTOPILOT] Directing 3D CARTOON Short...");
  const direction = await directShort(candidate, transcript, workDir, volume, {
    planOverrides,
    skipVoSynthesis: true,
    forCartoon: true,
    gameName: streamLayout?.gameName || candidate.gameName || "",
  });

  const effectiveTargetSec = Math.max(
    0,
    Math.min(45, Number(planOverrides?.targetDurationSec || overrideDurationSec || 0) || 0)
  );
  const maxWinSec = effectiveTargetSec >= 12 ? effectiveTargetSec : 34;
  const windowsA = sanitizeHighlightWindows(
    planOverrides?.highlightWindows || curation?.highlightWindows,
    durationSec,
    maxWinSec
  );
  const startSec = windowsA[0]?.startSec ?? 0;
  const rawDur = (windowsA[0]?.endSec ?? Math.min(durationSec, maxWinSec)) - startSec;
  const clipDurSec = Math.min(45, Math.max(isDemo ? 6 : 10, rawDur));
  const totalDurationFrames = Math.round(clipDurSec * FPS);

  const cartoonProd = await buildCartoonProduction({
    projectId,
    videoPath: compatPath,
    secondaryVideoPath: secondaryPrepared?.compatPath || null,
    startSec,
    durationSec: clipDurSec,
    transcript,
    zoomPulses,
    candidate,
    secondaryCandidate: secondaryPrepared?.candidate || null,
    cartoonConfig: cartoonConfig || incomingCartoonConfig,
    workDir,
    isDemo,
  });

  const startMs = startSec * 1000;
  const endMs = startMs + clipDurSec * 1000;
  const startFrameOffset = Math.round(startSec * FPS);
  const shiftedCaptions = shiftAndTrimCaptions(direction.captions, startMs, endMs);
  const shiftedPulses = shiftAndTrimPulses(zoomPulses, startFrameOffset, totalDurationFrames);
  const whooshFrames = (cartoonProd.cartoonScene?.beats || [])
    .slice(1)
    .map((b) => b.startFrame);

  return {
    projectId,
    format: "cartoon",
    formatLabel: "Short · Cartoon",
    candidate,
    secondaryCandidate: secondaryPrepared?.candidate || null,
    secondaryVideoPath: null,
    secondaryZoomPulses: [],
    videoPathForThumb: compatPath,
    zoomPulsesForThumb: shiftedPulses,
    extraClipIds: secondaryPrepared?.candidate?.clipId ? [secondaryPrepared.candidate.clipId] : [],
    extraClips: secondaryPrepared?.candidate ? [secondaryPrepared.candidate] : [],
    direction,
    mediaFiles: {
      "source.mp4": compatPath,
      ...cartoonProd.mediaFiles,
    },
    segments: [],
    captions: shiftedCaptions,
    whooshFrames,
    musicSrc: direction.musicTrack,
    musicBaseVolume: 0.05,
    sourceTranscriptText: `${transcript.fullTranscript || ""} ${secondaryPrepared?.transcript?.fullTranscript || ""}`.trim(),
    totalDurationFrames,
    cartoonScene: cartoonProd.cartoonScene,
    cartoonThumbAssets: cartoonProd.thumbAssets,
    cartoonConfig: cartoonProd.cartoonConfig,
  };
}

function resolveComparisonWindow(durationSec, zoomPulses, highlightWindows, maxPerClipSec) {
  const firstWin = Array.isArray(highlightWindows) && highlightWindows[0];
  if (firstWin && Number.isFinite(firstWin.startSec) && Number.isFinite(firstWin.endSec)) {
    const dur = Math.max(4, Math.min(maxPerClipSec, firstWin.endSec - firstWin.startSec));
    const startSec = Math.max(0, Math.min(durationSec - dur, firstWin.startSec));
    return {
      startSec,
      startFrame: Math.round(startSec * FPS),
      durationFrames: Math.round(dur * FPS),
    };
  }
  return pickBestExcerptWindow(durationSec, zoomPulses, maxPerClipSec);
}

async function buildComparisonJob(
  preparedA,
  preparedB,
  tempRoot,
  planOverrides = null
) {
  const dateStr = new Date().toISOString().slice(0, 10);
  const slugA = toKebab(preparedA.candidate.streamerName);
  const slugB = toKebab(preparedB.candidate.streamerName);
  const projectId = `${dateStr}_${slugA}-vs-${slugB}_${isDemo ? "demo-comp-test" : Date.now().toString(36).slice(-4)}`;
  const workDir = path.join(tempRoot, projectId);
  fs.mkdirSync(workDir, { recursive: true });

  const sharedCategory =
    planOverrides?.sharedCategory ||
    (preparedA.curation?.vibeCategory &&
    preparedA.curation.vibeCategory === preparedB.curation?.vibeCategory
      ? preparedA.curation.vibeCategory
      : preparedA.curation?.vibeCategory || "comedy");

  console.log(
    `[AUTOPILOT] Directing 1v1 ${sharedCategory.toUpperCase()} COMPARISON (${preparedA.candidate.streamerName} vs ${preparedB.candidate.streamerName})...`
  );
  const direction = await directComparisonShort(
    preparedA.candidate,
    preparedA.transcript,
    preparedB.candidate,
    preparedB.transcript,
    workDir,
    {
      planOverrides,
      sharedCategory,
      activityA: preparedA.curation?.activitySummary || "",
      activityB: preparedB.curation?.activitySummary || "",
    }
  );

  const mediaFiles = {
    "source.mp4": preparedA.compatPath,
    "source-b.mp4": preparedB.compatPath,
  };

  const introFrames = direction.introVo
    ? Math.max(45, Math.ceil((direction.introVo.durationSec + 0.2) * FPS))
    : 60;
  const bridgeFrames = direction.bridgeVo
    ? Math.max(36, Math.ceil((direction.bridgeVo.durationSec + 0.18) * FPS))
    : 45;
  const outroFrames = direction.outroVo
    ? Math.max(42, Math.ceil((direction.outroVo.durationSec + 0.25) * FPS))
    : 54;

  const narrationBudget = introFrames + bridgeFrames + outroFrames;
  const maxPerClipSec = Math.max(
    6,
    Math.min(14, (MAX_SHORT_FRAMES - narrationBudget) / (2 * FPS))
  );

  const winA = resolveComparisonWindow(
    preparedA.durationSec,
    preparedA.zoomPulses,
    planOverrides?.highlightWindowsA || preparedA.curation?.highlightWindows,
    maxPerClipSec
  );
  const winB = resolveComparisonWindow(
    preparedB.durationSec,
    preparedB.zoomPulses,
    planOverrides?.highlightWindowsB || preparedB.curation?.highlightWindows,
    maxPerClipSec
  );

  if (direction.introVo?.filePath) mediaFiles["intro-vo.mp3"] = direction.introVo.filePath;
  if (direction.bridgeVo?.filePath) mediaFiles["bridge-vo.mp3"] = direction.bridgeVo.filePath;
  if (direction.outroVo?.filePath) mediaFiles["outro-vo.mp3"] = direction.outroVo.filePath;

  const segments = [];
  const whooshFrames = [];
  let cursor = 0;

  // 1. Intro VO over 50/50 split of both streamers
  segments.push({
    id: "comp-intro",
    kind: "vo-intro",
    startFrame: cursor,
    durationFrames: introFrames,
    layout: "dual-split",
    videoSrc: `work/${projectId}/source.mp4`,
    videoStartFromFrame: winA.startFrame,
    secondaryVideoSrc: `work/${projectId}/source-b.mp4`,
    secondaryStartFromFrame: winB.startFrame,
    videoVolume: 0,
    voSrc: direction.introVo ? `work/${projectId}/intro-vo.mp3` : undefined,
    captions: direction.introVo?.captions || [],
    zoomPulses: [],
    transitionIn: "none",
  });
  cursor += introFrames;
  whooshFrames.push(cursor);

  // 2. Clip A full audio + smart layout (facecam split if gaming, else full-cam)
  const startMsA = winA.startSec * 1000;
  const endMsA = startMsA + (winA.durationFrames / FPS) * 1000;
  segments.push({
    id: "comp-clip-a",
    kind: "clip",
    startFrame: cursor,
    durationFrames: winA.durationFrames,
    layout: preparedA.streamLayout?.recommendedLayout || "split",
    videoSrc: `work/${projectId}/source.mp4`,
    videoStartFromFrame: winA.startFrame,
    videoVolume: 1.0,
    captions: shiftAndTrimCaptions(direction.captionsA, startMsA, endMsA),
    zoomPulses: shiftAndTrimPulses(
      preparedA.zoomPulses,
      winA.startFrame,
      winA.durationFrames
    ),
    transitionIn: "whip",
    facecamBox: preparedA.streamLayout?.facecamBox || undefined,
    gameFocusBox: preparedA.streamLayout?.gameFocusBox || undefined,
    faceFocus: preparedA.streamLayout?.faceFocus || undefined,
    sourceWidth: preparedA.streamLayout?.sourceWidth,
    sourceHeight: preparedA.streamLayout?.sourceHeight,
  });
  cursor += winA.durationFrames;
  whooshFrames.push(cursor);

  // 3. Bridge VO over 50/50 split
  segments.push({
    id: "comp-bridge",
    kind: "vo-bridge",
    startFrame: cursor,
    durationFrames: bridgeFrames,
    layout: "dual-split",
    videoSrc: `work/${projectId}/source.mp4`,
    videoStartFromFrame: winA.startFrame,
    secondaryVideoSrc: `work/${projectId}/source-b.mp4`,
    secondaryStartFromFrame: winB.startFrame,
    videoVolume: 0,
    voSrc: direction.bridgeVo ? `work/${projectId}/bridge-vo.mp3` : undefined,
    captions: direction.bridgeVo?.captions || [],
    zoomPulses: [],
    transitionIn: "whip",
  });
  cursor += bridgeFrames;
  whooshFrames.push(cursor);

  // 4. Clip B full audio + smart layout (facecam split if gaming, else full-cam)
  const startMsB = winB.startSec * 1000;
  const endMsB = startMsB + (winB.durationFrames / FPS) * 1000;
  segments.push({
    id: "comp-clip-b",
    kind: "clip",
    startFrame: cursor,
    durationFrames: winB.durationFrames,
    layout: preparedB.streamLayout?.recommendedLayout || "split",
    videoSrc: `work/${projectId}/source-b.mp4`,
    videoStartFromFrame: winB.startFrame,
    videoVolume: 1.0,
    captions: shiftAndTrimCaptions(direction.captionsB, startMsB, endMsB),
    zoomPulses: shiftAndTrimPulses(
      preparedB.zoomPulses,
      winB.startFrame,
      winB.durationFrames
    ),
    transitionIn: "whip",
    facecamBox: preparedB.streamLayout?.facecamBox || undefined,
    gameFocusBox: preparedB.streamLayout?.gameFocusBox || undefined,
    faceFocus: preparedB.streamLayout?.faceFocus || undefined,
    sourceWidth: preparedB.streamLayout?.sourceWidth,
    sourceHeight: preparedB.streamLayout?.sourceHeight,
  });
  cursor += winB.durationFrames;
  whooshFrames.push(cursor);

  // 5. Outro VO asking viewers to vote
  segments.push({
    id: "comp-outro",
    kind: "vo-outro",
    startFrame: cursor,
    durationFrames: outroFrames,
    layout: "dual-split",
    videoSrc: `work/${projectId}/source.mp4`,
    videoStartFromFrame: winA.startFrame,
    secondaryVideoSrc: `work/${projectId}/source-b.mp4`,
    secondaryStartFromFrame: winB.startFrame,
    videoVolume: 0,
    voSrc: direction.outroVo ? `work/${projectId}/outro-vo.mp3` : undefined,
    captions: direction.outroVo?.captions || [],
    zoomPulses: [],
    transitionIn: "whip",
  });
  cursor += outroFrames;

  return {
    projectId,
    format: "comparison",
    formatLabel: "Short · Comparison",
    candidate: {
      ...preparedA.candidate,
      streamerName: `${preparedA.candidate.streamerName} vs ${preparedB.candidate.streamerName}`,
    },
    secondaryCandidate: preparedB.candidate,
    secondaryVideoPath: preparedB.compatPath,
    secondaryZoomPulses: preparedB.zoomPulses,
    videoPathForThumb: preparedA.compatPath,
    zoomPulsesForThumb: preparedA.zoomPulses,
    extraClipIds: [preparedB.candidate.clipId],
    extraClips: [preparedB.candidate],
    direction,
    mediaFiles,
    segments,
    whooshFrames,
    musicSrc: direction.musicTrack,
    musicBaseVolume: 0.08,
    totalDurationFrames: cursor,
  };
}

async function buildNewsJob(newsItem, brollList, tempRoot, planOverrides = null) {
  const dateStr = new Date().toISOString().slice(0, 10);
  const slug = toKebab(newsItem.streamerName);
  const newsSlug = isDemo
    ? "demo-news-test"
    : toKebab(newsItem.headline).split("-").slice(0, 4).join("-") || "breaking";
  const projectId = `${dateStr}_${slug}_${newsSlug}`;
  const workDir = path.join(tempRoot, projectId);
  fs.mkdirSync(workDir, { recursive: true });

  console.log(`[AUTOPILOT] Directing NEWS Short ("${newsItem.headline}")...`);
  const direction = await directNewsShort(
    newsItem,
    workDir,
    brollList.map((b) => b.candidate),
    { planOverrides }
  );

  const primaryBg = brollList[0];
  const secondaryBg = brollList[1] || null;
  const mediaFiles = {
    "source.mp4": primaryBg.compatPath,
  };
  if (secondaryBg) {
    mediaFiles["source-b.mp4"] = secondaryBg.compatPath;
  }

  let continuousVoRel = undefined;
  if (direction.newsVo?.filePath && fs.existsSync(direction.newsVo.filePath)) {
    mediaFiles["news-vo.mp3"] = direction.newsVo.filePath;
    continuousVoRel = `work/${projectId}/news-vo.mp3`;
  }

  const voDurSec = direction.newsVo?.durationSec || 22;
  const totalDurationFrames = Math.min(
    MAX_SHORT_FRAMES,
    Math.max(8 * FPS, Math.ceil((voDurSec + 0.5) * FPS))
  );

  // Split news B-roll into 4 crisp dynamic visual cuts
  const numCuts = 4;
  const baseCutFrames = Math.floor(totalDurationFrames / numCuts);
  const segments = [];
  const whooshFrames = [];

  for (let i = 0; i < numCuts; i++) {
    const startFrame = i * baseCutFrames;
    const durationFrames =
      i === numCuts - 1 ? totalDurationFrames - startFrame : baseCutFrames;
    const useSecond = secondaryBg && i % 2 === 1;
    const bgObj = useSecond ? secondaryBg : primaryBg;
    const maxStartSec = Math.max(0, bgObj.durationSec - durationFrames / FPS - 0.3);
    const offsetSec = maxStartSec > 0.5 ? ((i * 2.7) % maxStartSec) : 0;

    if (i > 0) {
      whooshFrames.push(startFrame);
    }

    segments.push({
      id: `news-broll-${i + 1}`,
      kind: "news-broll",
      startFrame,
      durationFrames,
      layout: i % 2 === 0 ? "split" : "full",
      videoSrc: `work/${projectId}/${useSecond ? "source-b.mp4" : "source.mp4"}`,
      videoStartFromFrame: Math.round(offsetSec * FPS),
      videoVolume: 0,
      captions: [],
      zoomPulses: [],
      transitionIn: i > 0 ? "whip" : "none",
    });
  }

  return {
    projectId,
    format: "news",
    formatLabel: "Short · News",
    candidate: newsItem,
    secondaryCandidate: secondaryBg?.candidate || null,
    brollStreamers: brollList.map((b) => b.candidate.streamerName),
    secondaryVideoPath: null,
    secondaryZoomPulses: [],
    videoPathForThumb: primaryBg.compatPath,
    zoomPulsesForThumb: primaryBg.zoomPulses,
    extraClipIds: [],
    direction,
    mediaFiles,
    segments,
    whooshFrames,
    musicSrc: direction.musicTrack || undefined,
    musicBaseVolume: 0.11,
    continuousVoRel,
    globalCaptions: direction.newsVo?.captions || [],
    totalDurationFrames,
  };
}

async function buildRankingJob(rankedPrepared, tempRoot, planOverrides = null) {
  const count = rankedPrepared.length;
  const lead = rankedPrepared[count - 1];
  const dateStr = new Date().toISOString().slice(0, 10);
  const randSuffix = Math.random().toString(36).slice(2, 6);
  const projectId = `${dateStr}_ranking_${toKebab(lead.candidate.streamerName)}_${randSuffix}`;
  const jobWorkDir = path.join(tempRoot, projectId);
  fs.mkdirSync(jobWorkDir, { recursive: true });

  const rankedItems = rankedPrepared.map((p, idx) => ({
    candidate: p.candidate,
    transcript: p.transcript,
    activitySummary: p.curation?.activitySummary || "",
    rank: count - idx,
  }));

  const direction = await directRankingShort(rankedItems, jobWorkDir, {
    planOverrides,
    rankingTopic: planOverrides?.rankingTopic || rankingTopic,
  });

  const mediaFiles = {};
  const segments = [];
  const whooshFrames = [];
  let cursor = 0;

  if (direction.voResult?.filePath && fs.existsSync(direction.voResult.filePath)) {
    mediaFiles["intro-vo.mp3"] = direction.voResult.filePath;
    const introFrames = Math.max(45, Math.ceil((direction.voResult.durationSec + 0.22) * FPS));
    segments.push({
      id: "rank-intro",
      kind: "vo-intro",
      startFrame: 0,
      durationFrames: introFrames,
      layout: "full",
      videoSrc: "",
      videoStartFromFrame: 0,
      videoVolume: 0,
      voSrc: `work/${projectId}/intro-vo.mp3`,
      captions: direction.voResult.captions || [],
      zoomPulses: [],
      transitionIn: "none",
    });
    cursor = introFrames;
    whooshFrames.push(cursor);
  }

  const targetTotalSec = Math.max(
    18,
    Math.min(55, Number(planOverrides?.targetDurationSec || overrideDurationSec || 32) || 32)
  );
  const perClipMaxSec = Math.max(5, Math.min(18, Math.floor((targetTotalSec - cursor / FPS) / count)));
  const rankingItems =
    planOverrides?.rankingItems ||
    rankedPrepared
      .map((p, idx) => ({
        rank: count - idx,
        label: direction.rankLabels?.[idx] || p.candidate.streamerName.toUpperCase(),
      }))
      .sort((a, b) => a.rank - b.rank);

  for (let i = 0; i < count; i++) {
    const prep = rankedPrepared[i];
    const rankNum = count - i;
    const relName = `source-${i}.mp4`;
    mediaFiles[relName] = prep.compatPath;
    const rawWin =
      planOverrides?.rankHighlightWindows?.[i] || prep.curation?.highlightWindows;
    const wins = sanitizeHighlightWindows(rawWin, prep.durationSec, perClipMaxSec);
    const win = wins[0] || { startSec: 0, endSec: Math.min(prep.durationSec, perClipMaxSec) };
    const durFrames = Math.max(4 * FPS, Math.round((win.endSec - win.startSec) * FPS));
    const remaining = MAX_SHORT_FRAMES - cursor;
    if (remaining < 3 * FPS) break;
    const segFrames = Math.min(durFrames, remaining);
    const startMs = win.startSec * 1000;
    const endMs = startMs + (segFrames / FPS) * 1000;
    const rankLabel =
      rankingItems.find((r) => r.rank === rankNum)?.label ||
      prep.candidate.streamerName.toUpperCase();

    if (cursor > 0 && whooshFrames[whooshFrames.length - 1] !== cursor) {
      whooshFrames.push(cursor);
    }

    segments.push({
      id: `rank-${rankNum}`,
      kind: "clip",
      startFrame: cursor,
      durationFrames: segFrames,
      layout: prep.streamLayout?.recommendedLayout || "split",
      videoSrc: `work/${projectId}/${relName}`,
      videoStartFromFrame: Math.round(win.startSec * FPS),
      videoVolume: 1.0,
      captions: shiftAndTrimCaptions(
        buildCaptionPages(prep.transcript?.words || [], direction.crimsonWords || []),
        startMs,
        endMs
      ),
      zoomPulses: shiftAndTrimPulses(prep.zoomPulses, Math.round(win.startSec * FPS), segFrames),
      transitionIn: "whip",
      rankNumber: rankNum,
      rankLabel,
      facecamBox: prep.streamLayout?.facecamBox || undefined,
      gameFocusBox: prep.streamLayout?.gameFocusBox || undefined,
      faceFocus: prep.streamLayout?.faceFocus || undefined,
      sourceWidth: prep.streamLayout?.sourceWidth,
      sourceHeight: prep.streamLayout?.sourceHeight,
    });
    cursor += segFrames;
  }

  const clipSegmentsCount = segments.filter((s) => s.kind === "clip").length;
  if (clipSegmentsCount < Math.min(3, count)) {
    throw new Error(
      `Ranking Short failed completeness check: expected ${count} clips, built ${clipSegmentsCount}.`
    );
  }

  const musicFile = path.join(PATHS.automation, "public", "audio", "bg-beat.mp3");
  const hasMusic = fs.existsSync(musicFile);
  const totalFrames = Math.max(5 * FPS, Math.min(MAX_SHORT_FRAMES, cursor));
  const musicSrc = hasMusic ? "audio/bg-beat.mp3" : undefined;
  const rankingTitle = planOverrides?.rankingTitle || direction.rankingTitle || "TOP 3 RANKING";
  const extraClips = rankedPrepared.slice(0, -1).map((p) => p.candidate);

  return {
    projectId,
    format: "ranking",
    formatLabel: "Short · Ranking",
    candidate: lead.candidate,
    secondaryCandidate: null,
    secondaryVideoPath: null,
    secondaryZoomPulses: [],
    videoPathForThumb: lead.compatPath,
    zoomPulsesForThumb: lead.zoomPulses,
    extraClipIds: extraClips.map((c) => c.clipId).filter(Boolean),
    extraClips,
    rankingExtraCandidates: extraClips,
    sourceTranscriptText: rankedPrepared.map((p) => p.transcript?.fullTranscript || "").join(" "),
    direction,
    mediaFiles,
    segments,
    whooshFrames,
    musicSrc,
    musicBaseVolume: 0.08,
    totalDurationFrames: totalFrames,
    rankingTitle,
    rankingItems,
  };
}

async function buildJobFromProposal(proposal, tempRoot) {
  const mergedPlan = { ...(proposal.plan || {}) };
  if (overrideTitle) mergedPlan.youtubeTitle = overrideTitle;
  if (overrideThumbHeadline) {
    mergedPlan.thumbHeadline = overrideThumbHeadline.toUpperCase();
    mergedPlan.hookHeadline = overrideThumbHeadline.toUpperCase();
  }
  if (overrideVo) {
    if (proposal.format === "news") {
      mergedPlan.newsScript = overrideVo;
    } else {
      mergedPlan.introVoText = overrideVo;
    }
  }
  if (overrideDurationSec > 0) {
    mergedPlan.targetDurationSec = overrideDurationSec;
  } else if (proposal.plan?.selectedDurationSec) {
    mergedPlan.targetDurationSec = Number(proposal.plan.selectedDurationSec);
  }

  const effectiveCartoon = incomingCartoonConfig.enabled
    ? incomingCartoonConfig
    : proposal.format === "cartoon"
      ? parseCartoonConfig({ enabled: true, ...(proposal.cartoonConfig || {}) })
      : null;

  if (effectiveCartoon?.enabled) {
    const primarySourceCand =
      proposal.format === "news" &&
      Array.isArray(proposal.brollCandidates) &&
      proposal.brollCandidates[0]
        ? proposal.brollCandidates[0]
        : proposal.candidate;
    const secondarySourceCand =
      proposal.secondaryCandidate || proposal.rankingExtraCandidates?.[0] || null;

    const [prep, secondaryPrep] = await Promise.all([
      prepareAudibleClip(primarySourceCand, tempRoot, "prop-cartoon", {
        skipInterestFilter: true,
      }),
      secondarySourceCand
        ? prepareAudibleClip(secondarySourceCand, tempRoot, "prop-cartoon-b", {
            skipInterestFilter: true,
          }).catch((err) => {
            console.warn(`[AUTOPILOT] Optional secondary cartoon character skipped (${err.message})`);
            return null;
          })
        : Promise.resolve(null),
    ]);
    if (!prep) {
      throw new Error(`Cartoon proposal ${proposal.id} clip did not pass audio/speech check.`);
    }
    return buildCartoonJob(prep, tempRoot, mergedPlan, effectiveCartoon, secondaryPrep);
  }

  if (proposal.format === "news") {
    let brollSources = filterStrictlyMatchingBroll(
      proposal.candidate,
      Array.isArray(proposal.brollCandidates) ? proposal.brollCandidates : []
    );
    if (brollSources.length === 0 && !isDemo) {
      brollSources = await findAuthenticBrollForStreamer(proposal.candidate.streamerName);
      brollSources = filterStrictlyMatchingBroll(proposal.candidate, brollSources);
    }
    if (brollSources.length === 0) {
      throw new Error(
        `No authentic footage found for ${proposal.candidate.streamerName} on news proposal ${proposal.id}`
      );
    }
    const preparedBroll = (
      await Promise.all(
        brollSources.slice(0, 2).map((src, i) =>
          prepareBrollClip(src, tempRoot, `prop-broll-${i}`).catch((err) => {
            console.warn(`[AUTOPILOT] B-roll clip skipped (${err.message})`);
            return null;
          })
        )
      )
    ).filter(Boolean);
    if (preparedBroll.length === 0) {
      throw new Error(
        `No authentic footage could be processed for ${proposal.candidate.streamerName} on news proposal ${proposal.id}`
      );
    }
    return buildNewsJob(proposal.candidate, preparedBroll, tempRoot, mergedPlan);
  }

  if (proposal.format === "ranking") {
    const sources = [
      ...(Array.isArray(proposal.rankingExtraCandidates) ? proposal.rankingExtraCandidates : []),
      proposal.candidate,
    ].filter(Boolean);
    const prepped = (
      await Promise.all(
        sources.map((src, i) =>
          prepareAudibleClip(src, tempRoot, `prop-rank-${i}`, {
            skipInterestFilter: true,
          }).catch((err) => {
            console.warn(`[AUTOPILOT] Ranking clip skipped (${err.message})`);
            return null;
          })
        )
      )
    ).filter(Boolean);
    if (prepped.length < 2) {
      throw new Error(`Ranking proposal ${proposal.id} clips did not pass audio/speech check.`);
    }
    return buildRankingJob(prepped, tempRoot, {
      ...mergedPlan,
      rankingTopic: proposal.rankingTopic || mergedPlan.rankingTopic,
    });
  }

  if (proposal.format === "comparison") {
    const [prepA, prepB] = await Promise.all([
      prepareAudibleClip(proposal.candidate, tempRoot, "prop-a", {
        skipInterestFilter: true,
      }).catch((err) => {
        console.warn(`[AUTOPILOT] Comparison clip A skipped (${err.message})`);
        return null;
      }),
      proposal.secondaryCandidate
        ? prepareAudibleClip(proposal.secondaryCandidate, tempRoot, "prop-b", {
            skipInterestFilter: true,
          }).catch((err) => {
            console.warn(`[AUTOPILOT] Comparison clip B skipped (${err.message})`);
            return null;
          })
        : Promise.resolve(null),
    ]);
    if (!prepA || !prepB) {
      throw new Error(`Proposal ${proposal.id} clips no longer passed audio/speech check.`);
    }
    if (proposal.sharedCategory && !mergedPlan.sharedCategory) {
      mergedPlan.sharedCategory = proposal.sharedCategory;
    }
    return buildComparisonJob(prepA, prepB, tempRoot, mergedPlan);
  }

  const [prep, companionPrep] = await Promise.all([
    prepareAudibleClip(proposal.candidate, tempRoot, "prop-clip", {
      skipInterestFilter: true,
    }),
    proposal.companionCandidates?.[0]
      ? prepareAudibleClip(
          proposal.companionCandidates[0],
          tempRoot,
          "prop-companion",
          { skipInterestFilter: true }
        ).catch((err) => {
          console.warn(`[AUTOPILOT] Optional companion clip skipped (${err.message}); rendering main clip.`);
          return null;
        })
      : Promise.resolve(null),
  ]);
  if (!prep) {
    throw new Error(`Proposal ${proposal.id} clip did not pass audio/speech check.`);
  }
  return buildClipJob(prep, tempRoot, mergedPlan, companionPrep);
}

async function main() {
  const isHealRetry = process.env.SELF_HEAL_RETRY === "true";
  writeEngineStatus({
    state: isHealRetry ? "healed_retrying" : "running",
    action: proposalIdArg ? "publish-proposal" : isDryRun ? "dry-run" : isDemo ? "demo" : "live",
    proposalId: proposalIdArg || "",
    runNumber: process.env.GITHUB_RUN_NUMBER ? Number(process.env.GITHUB_RUN_NUMBER) : null,
    runId: process.env.GITHUB_RUN_ID ? Number(process.env.GITHUB_RUN_ID) : null,
    attempt: isHealRetry ? 1 : 0,
    errorSummary: "",
    userActionRequired: "",
    ...(isHealRetry ? {} : { category: "", diagnosis: "", fixSummary: "", fixedFiles: [], commitSha: "" }),
  });

  const tempRoot = path.join(PATHS.automation, ".tmp-autopilot");
  fs.mkdirSync(tempRoot, { recursive: true });

  try {
    let approvedProposal = null;
    if (proposalIdArg) {
      const proposals = loadProposals();
      approvedProposal = proposals.find((p) => p.id === proposalIdArg);
      if (!approvedProposal) {
        throw new Error(`Proposal "${proposalIdArg}" not found in _queue/proposals.json.`);
      }
      if (approvedProposal.status === "PUBLISHED") {
        console.log(
          `[AUTOPILOT] Proposal ${proposalIdArg} is already PUBLISHED (${approvedProposal.youtubeUrl || "ok"}). Skipping.`
        );
        return;
      }
      console.log(
        `[AUTOPILOT] Publishing approved proposal ${approvedProposal.id} (${approvedProposal.format.toUpperCase()} · ${approvedProposal.streamerName})...`
      );
    }

    let maxPosts = approvedProposal ? 1 : 1;
    let clipCandidates = [];
    let newsCandidates = [];

    if (approvedProposal) {
      maxPosts = 1;
    } else if (isDemo) {
      const demo = await createDemoPool(tempRoot);
      clipCandidates = demo.clipCandidates;
      newsCandidates = demo.newsCandidates;
    } else {
      const rawMaxPostsEnv = String(process.env.MAX_POSTS_PER_RUN || "1").trim().toLowerCase();
      const requestedMaxNum =
        rawMaxPostsEnv === "auto"
          ? 0
          : Math.max(1, Math.min(6, Math.round(Number(rawMaxPostsEnv) || 1)));
      const scoutArgs =
        !targetYoutubeUrl && requestedFormat === "comparison" && targetStreamers.length === 1
          ? { preferredTopic }
          : { targetStreamers, targetYoutubeUrl, preferredTopic, maxPosts: requestedMaxNum };
      const [clipScout, newsScout] = await Promise.all([
        findClipCandidates(scoutArgs),
        targetYoutubeUrl ? Promise.resolve({ candidates: [] }) : findNewsCandidates(),
      ]);

      if (clipScout.clearedCount === 0 && clipScout.candidates.length === 0) {
        if (targetYoutubeUrl) {
          throw buildYouTubeUrlError(targetYoutubeUrl, clipScout.lastError || "");
        }
        console.log("");
        console.log("[AUTOPILOT] Stopped safely: 0 streamers are cleared in _ops/streamer-permissions.csv.");
        console.log("            Change Policy_Status to OPEN_WITH_CREDIT and re-run, or test with 'npm run autopilot:demo'.");
        return;
      }

      maxPosts =
        rawMaxPostsEnv === "auto" && targetYoutubeUrl && clipScout.candidates.length > 0
          ? Math.max(
              1,
              Math.min(
                6,
                Number(clipScout.candidates[0]?.requestedParts || clipScout.candidates.length) || 1
              )
            )
          : requestedMaxNum > 0
            ? requestedMaxNum
            : 1;
      clipCandidates = clipScout.candidates;
      if (targetStreamers.length > 0) {
        clipCandidates.sort((a, b) => {
          const aHit = matchesTargetStreamer(a, targetStreamers) ? 0 : 1;
          const bHit = matchesTargetStreamer(b, targetStreamers) ? 0 : 1;
          return aHit - bHit;
        });
        newsCandidates = newsScout.candidates.filter((n) =>
          matchesTargetStreamer(n, targetStreamers)
        );
      } else {
        newsCandidates = newsScout.candidates;
      }
      console.log(
        `[AUTOPILOT] Pool ready: ${clipCandidates.length} clips | ${newsCandidates.length} news stories | format=${requestedFormat}${targetStreamers.length > 0 ? ` | streamer=${targetStreamers.join(", ")}` : ""}`
      );
    }

    const calendarRows = loadCalendarRows();
    const seenTracker = buildSeenTracker(
      isDemo || targetYoutubeUrl ? [] : loadProcessedClips(),
      isDemo || targetYoutubeUrl ? [] : loadProposals()
    );
    const inRunFormats = [];
    const preparedPool = [];
    const consumedClipIds = new Set();
    let clipIndex = 0;
    let newsIndex = 0;
    let publishedCount = 0;
    let lastPrepareFailureReason = "";
    const recordFailureReason = (reason) => {
      if (reason) lastPrepareFailureReason = reason;
    };

    const nextAudibleClip = async (filterFn = null, excludeStreamer = null) => {
      for (let i = 0; i < clipCandidates.length; i++) {
        const cand = clipCandidates[i];
        if (seenTracker.has(cand) || consumedClipIds.has(cand.clipId)) continue;
        if (excludeStreamer && isSameStreamer(cand.streamerName, excludeStreamer)) continue;
        if (filterFn && !filterFn(cand)) continue;
        seenTracker.add(cand);
        const prep = await prepareAudibleClip(cand, tempRoot, `cand-${clipIndex++}`, {
          onSkip: recordFailureReason,
        });
        if (prep) {
          preparedPool.push(prep);
          return prep;
        }
      }
      return null;
    };

    const nextBrollForNewsItem = async (newsItem) => {
      const strictPool = filterStrictlyMatchingBroll(newsItem, clipCandidates).filter(
        (cand) => !seenTracker.has(cand) && !consumedClipIds.has(cand.clipId)
      );
      const picks = [];
      for (const cand of strictPool.slice(0, 2)) {
        seenTracker.add(cand);
        picks.push(await prepareBrollClip(cand, tempRoot, `broll-${picks.length}`));
      }
      if (picks.length === 0 && !isDemo) {
        const exactBroll = filterStrictlyMatchingBroll(
          newsItem,
          await findAuthenticBrollForStreamer(newsItem.streamerName)
        );
        for (const cand of exactBroll.slice(0, 2)) {
          picks.push(await prepareBrollClip(cand, tempRoot, `broll-${picks.length}`));
        }
      }
      if (picks.length === 0) {
        console.log(
          `[AUTOPILOT] Skipped news for "${newsItem.streamerName}" — 0 authentic video clips found for that person.`
        );
      }
      return picks;
    };

    while (publishedCount < maxPosts) {
      let job = null;
      if (approvedProposal) {
        job = await buildJobFromProposal(approvedProposal, tempRoot);
      } else {
        const targetFormat =
          requestedFormat === "cartoon" || incomingCartoonConfig.enabled
            ? "cartoon"
            : requestedFormat === "ranking"
              ? "ranking"
              : targetYoutubeUrl
                ? "clip"
                : chooseNextFormat(requestedFormat, calendarRows, inRunFormats);

        if (targetFormat === "news") {
          while (newsIndex < newsCandidates.length) {
            const item = newsCandidates[newsIndex++];
            const broll = await nextBrollForNewsItem(item);
            if (broll.length > 0) {
              job = await buildNewsJob(item, broll, tempRoot);
              break;
            }
          }
          if (!job && targetFormat === "cartoon") {
          const unused = preparedPool.filter(
            (p) => !consumedClipIds.has(p.candidate.clipId)
          );
          const prep = unused[0] || (await nextAudibleClip());
          if (!prep) {
            console.log("[AUTOPILOT] No passing clip ready for 3D CARTOON.");
            break;
          }
          consumedClipIds.add(prep.candidate.clipId);
          const effectiveCartoon = incomingCartoonConfig.enabled
            ? incomingCartoonConfig
            : parseCartoonConfig({ enabled: true });
          job = await buildCartoonJob(prep, tempRoot, null, effectiveCartoon);
        }

        if (!job) {
            console.log("[AUTOPILOT] No fresh news + authentic matching B-roll ready; falling back to CLIP format.");
          }
        }

        if (!job && targetFormat === "ranking") {
          const unusedPrepared = () =>
            preparedPool.filter((p) => !consumedClipIds.has(p.candidate.clipId));
          while (unusedPrepared().length < 5) {
            const batch = [];
            for (let i = 0; i < clipCandidates.length && batch.length < 3; i++) {
              const cand = clipCandidates[i];
              if (seenTracker.has(cand) || consumedClipIds.has(cand.clipId)) continue;
              seenTracker.add(cand);
              batch.push(cand);
            }
            if (batch.length === 0) break;
            const res = await Promise.all(
              batch.map((cand) =>
                prepareAudibleClip(cand, tempRoot, `cand-${clipIndex++}`).catch((err) => {
                  console.warn(`[AUTOPILOT] Ranking candidate skipped (${err.message})`);
                  return null;
                })
              )
            );
            for (const p of res) {
              if (p) preparedPool.push(p);
            }
            const poolNow = unusedPrepared();
            const distinctNow = new Set(poolNow.map((p) => p.candidate.streamerName.toLowerCase())).size;
            if (targetStreamers.length === 1 ? poolNow.length >= 3 : distinctNow >= 3) break;
          }
          const pool = unusedPrepared();
          if (pool.length >= 3) {
            let picked = [];
            if (targetStreamers.length !== 1) {
              const seenNames = new Set();
              for (const p of pool) {
                const nm = p.candidate.streamerName.toLowerCase();
                if (!seenNames.has(nm)) {
                  seenNames.add(nm);
                  picked.push(p);
                  if (picked.length === 3) break;
                }
              }
            }
            for (const p of pool) {
              if (picked.length >= 3) break;
              if (!picked.includes(p)) picked.push(p);
            }
            picked = picked
              .slice(0, 3)
              .sort((a, b) => (a.curation?.interestScore || 6) - (b.curation?.interestScore || 6));
            for (const p of picked) consumedClipIds.add(p.candidate.clipId);
            job = await buildRankingJob(picked, tempRoot);
          } else {
            console.log("[AUTOPILOT] Fewer than 3 clips ready for RANKING; falling back to CLIP.");
          }
        }

        if (!job && targetFormat === "comparison") {
          const unusedPrepared = () =>
            preparedPool.filter((p) => !consumedClipIds.has(p.candidate.clipId));
          const pairMatchesTargets = (p) =>
            p &&
            (targetStreamers.length === 0 ||
              matchesTargetStreamer(p.itemA.candidate, targetStreamers) ||
              matchesTargetStreamer(p.itemB.candidate, targetStreamers));
          let pair = findBestThematicPair(unusedPrepared());
          while (
            (!pair || pair.matchQuality !== "exact" || !pairMatchesTargets(pair)) &&
            unusedPrepared().length < 6
          ) {
            const next = await nextAudibleClip();
            if (!next) break;
            pair = findBestThematicPair(unusedPrepared());
          }
          if (!pairMatchesTargets(pair)) {
            pair = null;
          }
          if (pair) {
            consumedClipIds.add(pair.itemA.candidate.clipId);
            consumedClipIds.add(pair.itemB.candidate.clipId);
            job = await buildComparisonJob(pair.itemA, pair.itemB, tempRoot, {
              sharedCategory: pair.sharedCategory,
            });
          } else if (unusedPrepared().length > 0) {
            const fallbackSolo = unusedPrepared()[0];
            consumedClipIds.add(fallbackSolo.candidate.clipId);
            console.log("[AUTOPILOT] Fewer than 2 thematically matched streamers for comparison; using solo CLIP.");
            job = await buildClipJob(fallbackSolo, tempRoot);
          }
        }

        if (!job && targetFormat === "cartoon") {
          const unused = preparedPool.filter(
            (p) => !consumedClipIds.has(p.candidate.clipId)
          );
          const prep = unused[0] || (await nextAudibleClip());
          if (!prep) {
            console.log("[AUTOPILOT] No passing clip ready for 3D CARTOON.");
            break;
          }
          consumedClipIds.add(prep.candidate.clipId);
          if (targetYoutubeUrl && maxPosts > 1) {
            prep.candidate = { ...prep.candidate, partNumber: publishedCount + 1, totalParts: maxPosts };
          }
          const effectiveCartoon = incomingCartoonConfig.enabled
            ? incomingCartoonConfig
            : parseCartoonConfig({ enabled: true });
          job = await buildCartoonJob(prep, tempRoot, null, effectiveCartoon);
        }

        if (!job) {
          const unused = preparedPool.filter(
            (p) => !consumedClipIds.has(p.candidate.clipId)
          );
          const prep = unused[0] || (await nextAudibleClip());
          if (!prep) {
            console.log("[AUTOPILOT] No more passing candidates remain in pool.");
            break;
          }
          consumedClipIds.add(prep.candidate.clipId);
          if (targetYoutubeUrl && maxPosts > 1) {
            prep.candidate = { ...prep.candidate, partNumber: publishedCount + 1, totalParts: maxPosts };
          }
          let companionPrep = null;
          const primarySec = (prep.curation?.highlightWindows || []).reduce(
            (acc, w) => acc + Math.max(0, w.endSec - w.startSec),
            0
          );
          if (!isDemo && primarySec < 22 && !prep.candidate?.isMovieOrLongForm && !(Number(prep.candidate?.totalParts || 0) > 1)) {
            const compCand = findSameStreamCompanion(prep.candidate, clipCandidates, seenTracker);
            if (compCand) {
              seenTracker.add(compCand);
              companionPrep = await prepareAudibleClip(compCand, tempRoot, `comp-${clipIndex++}`);
              if (companionPrep) consumedClipIds.add(companionPrep.candidate.clipId);
            }
          }
          job = await buildClipJob(prep, tempRoot, null, companionPrep);
        }
      }

      assertJobAuthentic(job);
      inRunFormats.push(job.format);

      const allJobCaptions =
        job.captions?.length > 0
          ? job.captions
          : (job.segments || []).flatMap((seg) =>
              (seg.captions || []).map((pg) => ({
                ...pg,
                startMs: (pg.startMs || 0) + (seg.startFrame / FPS) * 1000,
                endMs: (pg.endMs || 0) + (seg.startFrame / FPS) * 1000,
                words: (pg.words || []).map((w) => ({
                  ...w,
                  startMs: (w.startMs || 0) + (seg.startFrame / FPS) * 1000,
                  endMs: (w.endMs || 0) + (seg.startFrame / FPS) * 1000,
                })),
              }))
            );
      const fx = detectComedySfxAndStickers({
        captions: allJobCaptions,
        zoomPulses: job.zoomPulsesForThumb || [],
        beats: job.cartoonScene?.beats || [],
        durationFrames: job.totalDurationFrames,
        fps: FPS,
      });

      const effectiveCartoonThumbScene =
        job.cartoonScene && overrideThumbStyle && ["saturday-2d", "south-park", "anime-2d", "neural-anime", "comic-book", "chibi-pop"].includes(overrideThumbStyle)
          ? { ...job.cartoonScene, style: overrideThumbStyle }
          : job.cartoonScene || null;

      const projectDir = path.join(PATHS.shortsDir, job.projectId);
      const rendered = await renderShortProject({
        projectId: job.projectId,
        format: job.format,
        candidate: job.candidate,
        secondaryCandidate: job.secondaryCandidate,
        direction: job.direction,
        mediaFiles: job.mediaFiles,
        segments: job.segments,
        whooshFrames: job.whooshFrames,
        sfxCues: fx.sfxCues,
        stickerCues: fx.stickerCues,
        seamlessLoop,
        editStyle: requestedEditStyle,
        musicSrc: job.musicSrc,
        musicBaseVolume: job.musicBaseVolume,
        continuousVoRel: job.continuousVoRel,
        globalCaptions: job.globalCaptions,
        totalDurationFrames: job.totalDurationFrames,
        zoomPulses: job.zoomPulsesForThumb,
        captions: job.captions || [],
        rankingTitle: job.rankingTitle,
        rankingItems: job.rankingItems,
        cartoonScene: job.cartoonScene
          ? {
              ...job.cartoonScene,
              sfxCues: fx.sfxCues,
              stickerCues: fx.stickerCues,
              seamlessLoop,
            }
          : undefined,
      });
      const useVideoFrameThumb = !overrideThumbStyle || overrideThumbStyle === "video-frame";
      const thumbnailPath = await renderShortThumbnail({
        projectId: job.projectId,
        projectDir,
        format: job.format,
        videoPath:
          useVideoFrameThumb ? rendered.finalExportPath : job.videoPathForThumb,
        zoomPulses: job.zoomPulsesForThumb,
        secondaryVideoPath: job.secondaryVideoPath,
        secondaryZoomPulses: job.secondaryZoomPulses,
        candidate: job.candidate,
        secondaryCandidate: job.secondaryCandidate,
        direction: job.direction,
        styleVariant: useVideoFrameThumb ? "video-frame" : overrideThumbStyle,
        cartoonThumbAssets: job.cartoonThumbAssets || null,
        cartoonScene: effectiveCartoonThumbScene,
      });

      console.log(`[AUTOPILOT] Final mastered Short ready: ${rendered.finalExportPath}`);
      console.log(`[AUTOPILOT] 1080x1920 Shorts thumbnail ready: ${thumbnailPath}`);

      if (isDryRun) {
        console.log("[AUTOPILOT] --dry-run / --demo active: skipping YouTube upload.");
        if (!isDemo) {
          appendCalendarRow({
            Project_ID: job.projectId,
            Format: job.formatLabel,
            Streamer: job.candidate.streamerName,
            Title_Hook: job.direction.hookHeadline,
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
          const uploadRes = await uploadShortToYouTube({
            projectId: job.projectId,
            videoPath: rendered.finalExportPath,
            thumbnailPath,
            candidate: job.candidate,
            direction: job.direction,
            formatLabel: job.formatLabel,
            extraClipIds: job.extraClipIds,
            extraClips: job.extraClips || [],
          });
          if (approvedProposal) {
            const list = loadProposals().map((p) =>
              p.id === approvedProposal.id
                ? {
                    ...p,
                    status: "PUBLISHED",
                    publishedAt: new Date().toISOString(),
                    youtubeUrl: uploadRes?.youtubeUrl || "",
                  }
                : p
            );
            saveProposals(list);
          }
          publishedCount++;
        }
      }
    }

    if (!isDemo && publishedCount === 0) {
      if (targetYoutubeUrl) {
        throw buildYouTubeUrlError(targetYoutubeUrl, lastPrepareFailureReason);
      }
      if (approvedProposal) {
        const detail = lastPrepareFailureReason ? ` Last error: ${lastPrepareFailureReason}` : "";
        throw new Error(`Failed to publish approved proposal "${approvedProposal.id}".${detail}`);
      }
      console.warn("[AUTOPILOT] Checked available candidates, but none produced a Short.");
    }
    writeEngineStatus({
      state: "healthy",
      errorSummary: "",
      userActionRequired: "",
    });
  } finally {
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error("[AUTOPILOT] Fatal error:", err);
  writeEngineStatus({
    state: "healing",
    category: "fatal_error",
    errorSummary: summarizeError(err),
  });
  process.exit(1);
});
