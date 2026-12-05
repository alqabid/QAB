import fs from "node:fs";
import path from "node:path";
import {
  PATHS,
  appendCalendarRow,
  commandExists,
  edgeTtsCmd,
  ffmpegPath,
  loadCalendarRows,
  loadProposals,
  probeMedia,
  recordProcessedClip,
  runCommand,
  saveProposals,
  toKebab,
} from "./lib/env.mjs";
import {
  downloadClipToPath,
  findAuthenticBrollForStreamer,
  findClipCandidates,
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
  directComparisonShort,
  directNewsShort,
  directShort,
} from "./direct.mjs";
import { renderShortProject } from "./render-short.mjs";
import { renderShortThumbnail } from "./thumbnail.mjs";
import { checkYouTubeAuthFiles, uploadShortToYouTube } from "./upload-youtube.mjs";

const FPS = 30;
const MAX_SHORT_FRAMES = 58 * FPS;
const ROTATION_SEQUENCE = ["clip", "news", "clip", "comparison"];

const argv = process.argv.slice(2);
const isDemo = argv.includes("--demo");
const isDryRun = argv.includes("--dry-run") || isDemo;
const formatFlag = argv.find((a) => a.startsWith("--format="));
const proposalFlag = argv.find((a) => a.startsWith("--proposal-id="));
const proposalIdArg = (
  proposalFlag ? proposalFlag.split("=")[1] : process.env.PROPOSAL_ID || ""
).trim();
const overrideTitle = (process.env.OVERRIDE_TITLE || "").trim();
const overrideThumbHeadline = (process.env.OVERRIDE_THUMB_HEADLINE || "").trim();
const overrideVo = (process.env.OVERRIDE_VO || "").trim();
const requestedFormatRaw = (
  formatFlag ? formatFlag.split("=")[1] : process.env.AUTOPILOT_FORMAT || "auto"
)
  .trim()
  .toLowerCase();
const requestedFormat = ["auto", "clip", "comparison", "news"].includes(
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

async function prepareAudibleClip(candidate, workDir, tag = "clip") {
  const safeTag = toKebab(tag) || "clip";
  const clipWorkDir = path.join(workDir, `prep-${safeTag}`);
  fs.mkdirSync(clipWorkDir, { recursive: true });

  const rawClipPath = path.join(clipWorkDir, "raw-clip.mp4");
  console.log(
    `[AUTOPILOT] Inspecting clip "${candidate.title}" (${candidate.streamerName} · ${candidate.platform})...`
  );
  await downloadClipToPath(candidate, rawClipPath);

  const volume = await measureAudioVolume(rawClipPath);
  console.log(
    `[AUTOPILOT] Audio check: hasAudio=${volume.hasAudio}, mean=${volume.meanVolumeDb} dB, max=${volume.maxVolumeDb} dB`
  );
  if (!volume.hasAudio || volume.maxVolumeDb < -35 || volume.meanVolumeDb < -55) {
    console.warn(
      `[AUTOPILOT] Skipping muted/silent clip "${candidate.title}" (${volume.maxVolumeDb} dB).`
    );
    if (!isDemo) {
      recordProcessedClip({
        clipId: candidate.clipId,
        projectId: `skipped-${safeTag}`,
        status: "SKIPPED_MUTED",
        streamerName: candidate.streamerName,
      });
    }
    return null;
  }

  const compatPath = await ensureH264Compatible(
    rawClipPath,
    path.join(clipWorkDir, "compat-clip.mp4")
  );

  console.log("[AUTOPILOT] Running local Whisper transcription + audio peak detection...");
  const transcript = await transcribeClip(compatPath, clipWorkDir);
  console.log(`[AUTOPILOT] Whisper detected ${transcript.words.length} spoken words.`);

  if (transcript.words.length < 4) {
    console.warn(
      `[AUTOPILOT] Skipping clip with <4 spoken words for subtitles ("${candidate.title}").`
    );
    if (!isDemo) {
      recordProcessedClip({
        clipId: candidate.clipId,
        projectId: `skipped-${safeTag}`,
        status: "SKIPPED_NO_SPEECH",
        streamerName: candidate.streamerName,
      });
    }
    return null;
  }

  const mediaInfo = await probeMedia(compatPath);
  const durationSec = Math.max(4, mediaInfo.durationSec || 10);
  const zoomPulses = await detectAudioZoomPulses(compatPath, FPS);

  return {
    candidate,
    compatPath,
    transcript,
    volume,
    durationSec,
    zoomPulses,
  };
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

async function buildClipJob(prepared, tempRoot, planOverrides = null) {
  const { candidate, compatPath, transcript, volume, durationSec, zoomPulses } =
    prepared;
  const dateStr = new Date().toISOString().slice(0, 10);
  const streamerSlug = toKebab(candidate.streamerName);
  const titleSlug = isDemo
    ? "demo-clip-test"
    : toKebab(candidate.title).split("-").slice(0, 4).join("-") || "viral-clip";
  const projectId = `${dateStr}_${streamerSlug}_${titleSlug}`;
  const workDir = path.join(tempRoot, projectId);
  fs.mkdirSync(workDir, { recursive: true });

  console.log("[AUTOPILOT] Directing CLIP Short (split-screen + sequential VO transition)...");
  const direction = await directShort(candidate, transcript, workDir, volume, {
    planOverrides,
  });

  const mediaFiles = {
    "source.mp4": compatPath,
  };
  const mainLayout = direction.template === "irl" ? "full" : "split";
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
      zoomPulses.length > 0
        ? Math.max(0, Math.min(durationSec - 3.5, zoomPulses[0].startFrame / FPS))
        : 0;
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
    });
    cursorFrame = introFrames;
    whooshFrames.push(cursorFrame);
  }

  const remainingFrames = Math.max(4 * FPS, MAX_SHORT_FRAMES - cursorFrame);
  const clipFrames = Math.min(Math.round(durationSec * FPS), remainingFrames);
  segments.push({
    id: "main-clip",
    kind: "clip",
    startFrame: cursorFrame,
    durationFrames: clipFrames,
    layout: mainLayout,
    videoSrc: `work/${projectId}/source.mp4`,
    videoStartFromFrame: 0,
    videoVolume: 1.0,
    captions: shiftAndTrimCaptions(
      direction.captions,
      0,
      (clipFrames / FPS) * 1000
    ),
    zoomPulses: shiftAndTrimPulses(zoomPulses, 0, clipFrames),
    transitionIn: cursorFrame > 0 ? "whip" : "none",
  });

  const totalDurationFrames = cursorFrame + clipFrames;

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
    extraClipIds: [],
    direction,
    mediaFiles,
    segments,
    whooshFrames,
    musicSrc: direction.musicTrack,
    musicBaseVolume: 0.09,
    sourceTranscriptText: transcript.fullTranscript,
    totalDurationFrames,
  };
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

  console.log(
    `[AUTOPILOT] Directing COMPARISON Short (${preparedA.candidate.streamerName} vs ${preparedB.candidate.streamerName})...`
  );
  const direction = await directComparisonShort(
    preparedA.candidate,
    preparedA.transcript,
    preparedB.candidate,
    preparedB.transcript,
    workDir,
    { planOverrides }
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
    Math.min(13, (MAX_SHORT_FRAMES - narrationBudget) / (2 * FPS))
  );

  const winA = pickBestExcerptWindow(
    preparedA.durationSec,
    preparedA.zoomPulses,
    maxPerClipSec
  );
  const winB = pickBestExcerptWindow(
    preparedB.durationSec,
    preparedB.zoomPulses,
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

  // 2. Clip A full audio + split layout
  const startMsA = winA.startSec * 1000;
  const endMsA = startMsA + (winA.durationFrames / FPS) * 1000;
  segments.push({
    id: "comp-clip-a",
    kind: "clip",
    startFrame: cursor,
    durationFrames: winA.durationFrames,
    layout: "split",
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

  // 4. Clip B full audio + split layout
  const startMsB = winB.startSec * 1000;
  const endMsB = startMsB + (winB.durationFrames / FPS) * 1000;
  segments.push({
    id: "comp-clip-b",
    kind: "clip",
    startFrame: cursor,
    durationFrames: winB.durationFrames,
    layout: "split",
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
    const preparedBroll = [];
    for (let i = 0; i < Math.min(2, brollSources.length); i++) {
      preparedBroll.push(await prepareBrollClip(brollSources[i], tempRoot, `prop-broll-${i}`));
    }
    return buildNewsJob(proposal.candidate, preparedBroll, tempRoot, mergedPlan);
  }

  if (proposal.format === "comparison") {
    const prepA = await prepareAudibleClip(proposal.candidate, tempRoot, "prop-a");
    const prepB = proposal.secondaryCandidate
      ? await prepareAudibleClip(proposal.secondaryCandidate, tempRoot, "prop-b")
      : null;
    if (!prepA || !prepB) {
      throw new Error(`Proposal ${proposal.id} clips no longer passed audio/speech check.`);
    }
    return buildComparisonJob(prepA, prepB, tempRoot, mergedPlan);
  }

  const prep = await prepareAudibleClip(proposal.candidate, tempRoot, "prop-clip");
  if (!prep) {
    throw new Error(`Proposal ${proposal.id} clip did not pass audio/speech check.`);
  }
  return buildClipJob(prep, tempRoot, mergedPlan);
}

async function main() {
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
      const [clipScout, newsScout] = await Promise.all([
        findClipCandidates(),
        findNewsCandidates(),
      ]);

      if (clipScout.clearedCount === 0 && clipScout.candidates.length === 0) {
        console.log("");
        console.log("[AUTOPILOT] Stopped safely: 0 streamers are cleared in _ops/streamer-permissions.csv.");
        console.log("            Change Policy_Status to OPEN_WITH_CREDIT and re-run, or test with 'npm run autopilot:demo'.");
        return;
      }

      maxPosts = Math.max(1, Number(process.env.MAX_POSTS_PER_RUN || 1));
      clipCandidates = clipScout.candidates;
      newsCandidates = newsScout.candidates;
      console.log(
        `[AUTOPILOT] Pool ready: ${clipCandidates.length} clips | ${newsCandidates.length} news stories | format=${requestedFormat}`
      );
    }

    const calendarRows = loadCalendarRows();
    const usedClipIds = new Set();
    const inRunFormats = [];
    let clipIndex = 0;
    let newsIndex = 0;
    let publishedCount = 0;

    const nextAudibleClip = async (filterFn = null, excludeStreamer = null) => {
      for (let i = 0; i < clipCandidates.length; i++) {
        const cand = clipCandidates[i];
        if (usedClipIds.has(cand.clipId)) continue;
        if (excludeStreamer && isSameStreamer(cand.streamerName, excludeStreamer)) continue;
        if (filterFn && !filterFn(cand)) continue;
        usedClipIds.add(cand.clipId);
        const prep = await prepareAudibleClip(cand, tempRoot, `cand-${clipIndex++}`);
        if (prep) return prep;
      }
      return null;
    };

    const nextBrollForNewsItem = async (newsItem) => {
      const strictPool = filterStrictlyMatchingBroll(newsItem, clipCandidates).filter(
        (cand) => !usedClipIds.has(cand.clipId)
      );
      const picks = [];
      for (const cand of strictPool.slice(0, 2)) {
        usedClipIds.add(cand.clipId);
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
        const targetFormat = chooseNextFormat(requestedFormat, calendarRows, inRunFormats);

        if (targetFormat === "news") {
          while (newsIndex < newsCandidates.length) {
            const item = newsCandidates[newsIndex++];
            const broll = await nextBrollForNewsItem(item);
            if (broll.length > 0) {
              job = await buildNewsJob(item, broll, tempRoot);
              break;
            }
          }
          if (!job) {
            console.log("[AUTOPILOT] No fresh news + authentic matching B-roll ready; falling back to CLIP format.");
          }
        }

        if (!job && targetFormat === "comparison") {
          const prepA = await nextAudibleClip();
          if (prepA) {
            const prepB = await nextAudibleClip(null, prepA.candidate.streamerName);
            if (prepB) {
              job = await buildComparisonJob(prepA, prepB, tempRoot);
            } else {
              console.log("[AUTOPILOT] Fewer than 2 distinct streamers available for comparison; using CLIP A solo.");
              job = await buildClipJob(prepA, tempRoot);
            }
          }
        }

        if (!job) {
          const prep = await nextAudibleClip();
          if (!prep) {
            console.log("[AUTOPILOT] No more passing candidates remain in pool.");
            break;
          }
          job = await buildClipJob(prep, tempRoot);
        }
      }

      assertJobAuthentic(job);
      inRunFormats.push(job.format);

      const rendered = await renderShortProject({
        projectId: job.projectId,
        format: job.format,
        candidate: job.candidate,
        secondaryCandidate: job.secondaryCandidate,
        direction: job.direction,
        mediaFiles: job.mediaFiles,
        segments: job.segments,
        whooshFrames: job.whooshFrames,
        musicSrc: job.musicSrc,
        musicBaseVolume: job.musicBaseVolume,
        continuousVoRel: job.continuousVoRel,
        globalCaptions: job.globalCaptions,
        totalDurationFrames: job.totalDurationFrames,
        zoomPulses: job.zoomPulsesForThumb,
      });

      const thumbnailPath = await renderShortThumbnail({
        projectId: job.projectId,
        projectDir: rendered.projectDir,
        format: job.format,
        videoPath: job.videoPathForThumb,
        zoomPulses: job.zoomPulsesForThumb,
        secondaryVideoPath: job.secondaryVideoPath,
        secondaryZoomPulses: job.secondaryZoomPulses,
        candidate: job.candidate,
        secondaryCandidate: job.secondaryCandidate,
        direction: job.direction,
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
      console.warn("[AUTOPILOT] Checked available candidates, but none produced a Short.");
    }
  } finally {
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error("[AUTOPILOT] Fatal error:", err);
  process.exit(1);
});
