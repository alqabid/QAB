import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  PATHS,
  commandExists,
  edgeTtsCmd,
  ffmpegPath,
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
} from "./lib/curation.mjs";
import { writeEngineStatus, summarizeError } from "./lib/engine-status.mjs";
import { syncChannelInsights } from "./analytics-sync.mjs";
import { parseCartoonConfig } from "./cartoon.mjs";

function buildDurationOptions(format, clipDurationsSec = []) {
  const validDurs = clipDurationsSec.filter((d) => Number.isFinite(d) && d > 0);
  const sumDur = validDurs.reduce((a, b) => a + b, 0);
  if (format === "ranking") {
    const count = Math.max(1, validDurs.length || 3);
    const maxTotal = Math.min(54, Math.max(22, Math.round(sumDur) + 3));
    const opts = [
      { id: "snappy", label: "22s · Snappy (~7s/clip)", totalSec: 22, recommended: false },
      { id: "balanced", label: "32s · Balanced (~10s/clip)", totalSec: Math.min(32, maxTotal), recommended: true },
      { id: "extended", label: `${Math.min(44, maxTotal)}s · Extended (~14s/clip)`, totalSec: Math.min(44, maxTotal), recommended: false },
    ];
    return opts.filter((o, i, arr) => arr.findIndex((x) => x.totalSec === o.totalSec) === i);
  }
  if (format === "comparison") {
    const maxTotal = Math.min(54, Math.max(22, Math.round(sumDur) + 4));
    const opts = [
      { id: "snappy", label: "22s · Quick 1v1", totalSec: 22, recommended: false },
      { id: "balanced", label: "32s · Balanced 1v1", totalSec: Math.min(32, maxTotal), recommended: true },
      { id: "extended", label: `${Math.min(44, maxTotal)}s · Full 1v1`, totalSec: Math.min(44, maxTotal), recommended: false },
    ];
    return opts.filter((o, i, arr) => arr.findIndex((x) => x.totalSec === o.totalSec) === i);
  }
  const maxClip = Math.min(54, Math.max(18, Math.round(sumDur || 30)));
  const opts = [
    { id: "snappy", label: "18s · Snappy", totalSec: Math.min(18, maxClip), recommended: false },
    { id: "balanced", label: `${Math.min(28, maxClip)}s · Balanced`, totalSec: Math.min(28, maxClip), recommended: true },
    { id: "extended", label: `${Math.min(45, maxClip)}s · Full Moment`, totalSec: Math.min(45, maxClip), recommended: false },
  ];
  return opts.filter((o, i, arr) => arr.findIndex((x) => x.totalSec === o.totalSec) === i);
}
import {
  downloadClipToPath,
  findAuthenticBrollForStreamer,
  findClipCandidates,
  matchesTargetStreamer,
  parseTargetStreamers,
} from "./scout.mjs";
import { findNewsCandidates } from "./news.mjs";
import { filterStrictlyMatchingBroll, isSameStreamer } from "./authenticity.mjs";
import {
  detectAudioZoomPulses,
  ensureH264Compatible,
  measureAudioVolume,
  transcribeClip,
} from "./transcribe.mjs";
import {
  directComparisonShort,
  directNewsShort,
  directRankingShort,
  directShort,
} from "./direct.mjs";

const argv = process.argv.slice(2);
const isDemo = argv.includes("--demo");
const shouldWriteDemo = argv.includes("--write");
const formatFlag = argv.find((a) => a.startsWith("--format="));
const countFlag = argv.find((a) => a.startsWith("--count="));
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

const requestedFormatRaw = (
  formatFlag ? formatFlag.slice("--format=".length) : process.env.AUTOPILOT_FORMAT || "auto"
)
  .trim()
  .toLowerCase();
const requestedFormat = ["auto", "clip", "comparison", "news", "ranking", "cartoon"].includes(
  requestedFormatRaw
)
  ? requestedFormatRaw
  : "auto";

const rawCountArg = (
  countFlag ? countFlag.split("=")[1] : process.env.PROPOSE_COUNT || process.env.MAX_POSTS_PER_RUN || ""
)
  .trim()
  .toLowerCase();
const explicitCount =
  rawCountArg === "auto"
    ? 0
    : Math.max(0, Math.min(6, Math.round(Number(rawCountArg) || 0)));
let targetCount =
  explicitCount > 0 ? explicitCount : requestedFormat === "auto" ? 3 : 1;

async function synthesizeDemoClip(outPath, voTempPath, voice, line, pattern = "testsrc2") {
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
      `${pattern}=size=1280x720:rate=30:duration=8`,
      "-i",
      voTempPath,
      "-af",
      "apad",
      "-t",
      "8",
      "-c:v",
      "libx264",
      "-pix_fmt",
      "yuv420p",
      "-c:a",
      "aac",
      outPath,
    ]);
  } else {
    await runCommand(ffmpegPath, [
      "-y",
      "-f",
      "lavfi",
      "-i",
      `${pattern}=size=1280x720:rate=30:duration=8`,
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
      outPath,
    ]);
  }
}

async function verifyAudibleCandidate(candidate, tempRoot, tag, onSkip = null) {
  const workDir = path.join(tempRoot, `verify-${toKebab(tag)}`);
  fs.mkdirSync(workDir, { recursive: true });
  const rawPath = path.join(workDir, "raw-clip.mp4");

  const recordSkip = (status, reason = "") => {
    if (reason && typeof onSkip === "function") onSkip(reason);
    if (isDemo) return;
    recordProcessedClip({
      clipId: candidate.clipId,
      projectId: `propose-skip-${toKebab(tag)}`,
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

  console.log(`[PROPOSE] Verifying audio + speech for "${candidate.title}" (${candidate.streamerName})...`);
  try {
    await downloadClipToPath(candidate, rawPath);
  } catch (err) {
    console.warn(`[PROPOSE] Skipping undownloadable clip "${candidate.title}": ${err.message}`);
    recordSkip("SKIPPED_DOWNLOAD_ERROR", err.message);
    return null;
  }
  try {
    const volume = await measureAudioVolume(rawPath);

    if (!volume.hasAudio || volume.maxVolumeDb < -35 || volume.meanVolumeDb < -55) {
      console.warn(`[PROPOSE] Skipping muted clip "${candidate.title}" (${volume.maxVolumeDb} dB).`);
      recordSkip("SKIPPED_MUTED");
      return null;
    }

    const compatPath = await ensureH264Compatible(
      rawPath,
      path.join(workDir, "compat-clip.mp4")
    );
    const mediaInfo = await probeMedia(compatPath);
    const durationSec = Math.max(4, mediaInfo.durationSec || 12);
    const transcript = await transcribeClip(compatPath, workDir);

    if (!isDemo) {
      const fillerCheck = detectMusicOrFiller(candidate, transcript, durationSec);
      if (!fillerCheck.ok) {
        console.warn(`[PROPOSE] Skipping uninteresting/music clip "${candidate.title}": ${fillerCheck.reason}`);
        recordSkip("SKIPPED_LOW_INTEREST");
        return null;
      }
    } else if (transcript.words.length < 4) {
      console.warn(`[PROPOSE] Skipping demo clip with <4 words ("${candidate.title}").`);
      return null;
    }

    const zoomPulses = await detectAudioZoomPulses(compatPath, 30);
    const curation = await analyzeClipWithAI(
      candidate,
      transcript,
      durationSec,
      zoomPulses,
      preferredTopic
    );

    const minInterest = candidate?.isMovieOrLongForm || candidate?.isCustomYouTubeUrl ? 4 : 6;
    if (!isDemo && curation.interestScore < minInterest) {
      console.warn(
        `[PROPOSE] Skipping low-energy clip "${candidate.title}" (interest=${curation.interestScore}/10, vibe=${curation.vibeCategory}).`
      );
      recordSkip("SKIPPED_LOW_INTEREST", `Low interest score (${curation.interestScore}/10)`);
      return null;
    }

    console.log(
      `[CURATE] Accepted "${candidate.title}" (${candidate.streamerName}) | vibe=${curation.vibeCategory} | score=${curation.interestScore}/10 | cuts=${curation.highlightWindows.length}`
    );
    return { candidate, transcript, volume, workDir, durationSec, zoomPulses, curation };
  } catch (err) {
    console.warn(`[PROPOSE] Skipping clip "${candidate.title}" due to processing error: ${err.message}`);
    recordSkip("SKIPPED_PROCESS_ERROR");
    return null;
  }
}

function makeProposalId() {
  return `prop_${Date.now().toString(36)}_${crypto.randomBytes(2).toString("hex")}`;
}

function buildThumbVariants(dir, format = "clip") {
  const headline = String(dir?.thumbHeadlineText || dir?.hookHeadline || "WAIT FOR IT").trim().slice(0, 34);
  if (format === "cartoon") {
    return [
      { id: "saturday-2d", label: "TV Caricature Cover", posterTheme: "saturday-2d", headline },
      { id: "comic-book", label: "Comic Halftone Cover", posterTheme: "comic-book", headline },
    ];
  }
  const primaryTheme = dir?.thumbDesign?.posterTheme || "sunset-3d-gold";
  const altTheme =
    primaryTheme === "blockbuster-impact" ? "mafiathon-vintage" : "blockbuster-impact";
  return [
    { id: primaryTheme, label: "Cover A (Poster)", posterTheme: primaryTheme, headline },
    { id: altTheme, label: "Cover B (High Contrast)", posterTheme: altTheme, headline },
  ];
}

async function main() {
  const isHealRetry = process.env.SELF_HEAL_RETRY === "true";
  writeEngineStatus({
    state: isHealRetry ? "healed_retrying" : "running",
    action: isDemo ? "demo" : "propose",
    proposalId: "",
    runNumber: process.env.GITHUB_RUN_NUMBER ? Number(process.env.GITHUB_RUN_NUMBER) : null,
    runId: process.env.GITHUB_RUN_ID ? Number(process.env.GITHUB_RUN_ID) : null,
    attempt: isHealRetry ? 1 : 0,
    errorSummary: "",
    userActionRequired: "",
    ...(isHealRetry ? {} : { category: "", diagnosis: "", fixSummary: "", fixedFiles: [], commitSha: "" }),
  });

  const tempRoot = path.join(PATHS.automation, ".tmp-propose");
  fs.mkdirSync(tempRoot, { recursive: true });

  if (!isDemo) {
    try {
      const insights = await syncChannelInsights();
      if (insights?.guidanceSummary) {
        console.log(`[ANALYTICS] ${insights.guidanceSummary}`);
      }
    } catch (err) {
      console.warn("[ANALYTICS] Channel insights sync skipped:", err.message);
    }
  }

  try {
    let clipCandidates = [];
    let newsCandidates = [];

    if (isDemo) {
      const clipA = path.join(tempRoot, "demo-a.mp4");
      const clipB = path.join(tempRoot, "demo-b.mp4");
      const clipC = path.join(tempRoot, "demo-c.mp4");
      await synthesizeDemoClip(
        clipA,
        path.join(tempRoot, "demo-a.mp3"),
        "en-US-AndrewNeural",
        "Wait hold on chat! No way he actually just jumped off the map right now, bro crashed out!",
        "testsrc2"
      );
      await synthesizeDemoClip(
        clipB,
        path.join(tempRoot, "demo-b.mp3"),
        "en-US-BrianNeural",
        "Nah chat look at my screen right now, I literally just pulled the craziest clutch ever!",
        "smptebars"
      );
      await synthesizeDemoClip(
        clipC,
        path.join(tempRoot, "demo-c.mp3"),
        "en-GB-RyanNeural",
        "Hold up everybody stop watching and look at what just happened on screen right now!",
        "testsrc"
      );
      clipCandidates = [
        {
          clipId: `demo:clipA:${Date.now()}`,
          sourceType: "file",
          filePath: clipA,
          sourceUrl: "https://twitch.tv/kaicenat",
          streamerName: "Kai Cenat",
          streamerHandle: "@KAICENAT",
          platform: "TWITCH",
          title: "KAI GOES CRAZY OVER LIVE CLUTCH",
          thumbnailUrl: "",
          policyStatus: "DEMO_TEST",
          permissionProofUrl: "Demo",
          templateHint: "split",
        },
        {
          clipId: `demo:clipB:${Date.now()}`,
          sourceType: "file",
          filePath: clipB,
          sourceUrl: "https://twitch.tv/2xrakai",
          streamerName: "Rakai",
          streamerHandle: "@RAKAI",
          platform: "TWITCH",
          title: "RAKAI REACTS TO INSANE STREAM MOMENT",
          thumbnailUrl: "",
          policyStatus: "DEMO_TEST",
          permissionProofUrl: "Demo",
          templateHint: "split",
        },
        {
          clipId: `demo:clipC:${Date.now()}`,
          sourceType: "file",
          filePath: clipC,
          sourceUrl: "https://twitch.tv/dukedennis",
          streamerName: "Duke Dennis",
          streamerHandle: "@DUKEDENNIS",
          platform: "TWITCH",
          title: "DUKE COULD NOT BELIEVE THIS HAPPENED",
          thumbnailUrl: "",
          policyStatus: "DEMO_TEST",
          permissionProofUrl: "Demo",
          templateHint: "split",
        },
      ];
      newsCandidates = [
        {
          clipId: `demo:news:${Date.now()}`,
          format: "news",
          streamerName: "IShowSpeed",
          streamerHandle: "@ISHOWSPEED",
          matchedStreamers: ["IShowSpeed"],
          platform: "NEWS",
          headline: "IShowSpeed Announces 13-Country Tour And New Sneaker Brand Launch",
          title: "IShowSpeed Announces 13-Country Tour And New Sneaker Brand Launch",
          sourceName: "QAB Demo News",
          sourceUrl: "https://youtube.com/@ishowspeed",
          pubDate: new Date().toUTCString(),
          summary: "IShowSpeed unveiled a brand-new sneaker drop ahead of his international tour.",
          policyStatus: "DEMO_TEST",
          permissionProofUrl: "Demo",
        },
      ];
    } else {
      const scoutArgs =
        !targetYoutubeUrl && requestedFormat === "comparison" && targetStreamers.length === 1
          ? { preferredTopic }
          : { targetStreamers, targetYoutubeUrl, preferredTopic, maxPosts: explicitCount };
      const [clipScout, newsScout] = await Promise.all([
        findClipCandidates(scoutArgs),
        targetYoutubeUrl ? Promise.resolve({ candidates: [] }) : findNewsCandidates(),
      ]);
      clipCandidates = clipScout.candidates;
      if (targetYoutubeUrl && explicitCount === 0 && clipCandidates.length > 0) {
        targetCount = Math.max(
          1,
          Math.min(6, Number(clipCandidates[0]?.requestedParts || clipCandidates.length) || 1)
        );
      }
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
    }

    const existingProposals = loadProposals();
    const seenTracker = buildSeenTracker(
      isDemo || targetYoutubeUrl ? [] : loadProcessedClips(),
      isDemo || targetYoutubeUrl ? [] : existingProposals
    );

    const desiredFormats =
      requestedFormat === "cartoon" || incomingCartoonConfig.enabled
        ? Array(Math.max(1, targetCount)).fill("cartoon")
        : requestedFormat === "ranking"
          ? Array(Math.max(1, targetCount)).fill("ranking")
          : targetYoutubeUrl
            ? Array(Math.max(1, targetCount)).fill("clip")
            : requestedFormat === "auto"
              ? ["clip", "news", "comparison"]
              : Array(targetCount).fill(requestedFormat);

    const verifiedPool = [];
    const consumedClipIds = new Set();
    let candCursor = 0;
    let verifyCounter = 0;
    let lastVerifyFailureReason = "";
    const recordFailureReason = (reason) => {
      if (reason) lastVerifyFailureReason = reason;
    };

    const verifyNextFromCandidates = async () => {
      while (candCursor < clipCandidates.length) {
        const cand = clipCandidates[candCursor++];
        if (seenTracker.has(cand)) continue;
        seenTracker.add(cand);
        const verified = await verifyAudibleCandidate(
          cand,
          tempRoot,
          `c-${verifyCounter++}`,
          recordFailureReason
        );
        if (verified) {
          verifiedPool.push(verified);
          return verified;
        }
      }
      return null;
    };

    const verifyBatchFromCandidates = async (batchSize = 3) => {
      const batch = [];
      while (candCursor < clipCandidates.length && batch.length < batchSize) {
        const cand = clipCandidates[candCursor++];
        if (seenTracker.has(cand)) continue;
        seenTracker.add(cand);
        batch.push({ cand, tag: `c-${verifyCounter++}` });
      }
      if (batch.length === 0) return [];
      const results = await Promise.all(
        batch.map(({ cand, tag }) =>
          verifyAudibleCandidate(cand, tempRoot, tag, recordFailureReason).catch((err) => {
            console.warn(`[PROPOSE] Candidate verification skipped (${err.message})`);
            recordFailureReason(err.message);
            return null;
          })
        )
      );
      const passed = results.filter(Boolean);
      verifiedPool.push(...passed);
      return passed;
    };

    const getUnusedPool = () =>
      verifiedPool.filter((item) => !consumedClipIds.has(item.candidate.clipId));

    const findVerifiedNewsBroll = async (newsItem) => {
      const matched = filterStrictlyMatchingBroll(newsItem, clipCandidates);
      if (matched.length > 0) {
        return matched.slice(0, 2);
      }
      if (!isDemo) {
        const fallbackAuthentic = await findAuthenticBrollForStreamer(newsItem.streamerName);
        const strictlyVerified = filterStrictlyMatchingBroll(newsItem, fallbackAuthentic);
        if (strictlyVerified.length > 0) {
          return strictlyVerified.slice(0, 2);
        }
      }
      return [];
    };

    const newProposals = [];
    let newsIdx = 0;

    for (const fmt of desiredFormats) {
      if (newProposals.length >= targetCount) break;

      if (fmt === "news") {
        let pickedNews = null;
        let broll = [];
        while (newsIdx < newsCandidates.length) {
          const cand = newsCandidates[newsIdx++];
          if (seenTracker.has(cand)) continue;
          const matchedBroll = await findVerifiedNewsBroll(cand);
          if (matchedBroll.length > 0) {
            pickedNews = cand;
            broll = matchedBroll;
            seenTracker.add(cand);
            break;
          }
          console.log(
            `[PROPOSE] Skipped news for "${cand.streamerName}" — no authentic video footage of that exact person found.`
          );
        }
        if (pickedNews && broll.length > 0) {
          const dir = await directNewsShort(pickedNews, tempRoot, broll, {
            skipVoSynthesis: true,
          });
          newProposals.push({
            id: makeProposalId(),
            createdAt: new Date().toISOString(),
            status: "PENDING",
            format: "news",
            streamerName: pickedNews.streamerName,
            secondaryStreamerName: null,
            footageStreamers: broll.map((b) => b.streamerName),
            authenticityVerified: true,
            previewImageUrl: broll[0]?.thumbnailUrl || "",
            secondaryPreviewImageUrl: "",
            sourceUrl: pickedNews.sourceUrl || "",
            secondarySourceUrl: broll[0]?.sourceUrl || "",
            candidate: pickedNews,
            secondaryCandidate: null,
            brollCandidates: broll,
            plan: {
              youtubeTitle: dir.youtubeTitle,
              hookHeadline: dir.hookHeadline,
              thumbKicker: dir.thumbKicker,
              thumbHeadline: dir.thumbHeadlineText || dir.hookHeadline,
              thumbPill: dir.thumbPill,
              thumbScenePrompt: dir.thumbScenePrompt,
              thumbDesign: dir.thumbDesign,
              newsScript: dir.newsScript,
              introVoText: "",
              bridgeVoText: "",
              outroVoText: "",
              template: "split",
              needsMusic: false,
              youtubeDescription: dir.youtubeDescription,
            },
          });
          continue;
        }
        console.log("[PROPOSE] No news story with matching streamer footage ready; skipping news slot.");
      }

      if (fmt === "comparison") {
        const pairMatchesTargets = (p) =>
          p &&
          (targetStreamers.length === 0 ||
            matchesTargetStreamer(p.itemA.candidate, targetStreamers) ||
            matchesTargetStreamer(p.itemB.candidate, targetStreamers));
        let bestPair = findBestThematicPair(getUnusedPool());
        while (
          (!bestPair ||
            bestPair.matchQuality !== "exact" ||
            bestPair.combinedScore < 13 ||
            !pairMatchesTargets(bestPair)) &&
          getUnusedPool().length < 7
        ) {
          const next = await verifyNextFromCandidates();
          if (!next) break;
          bestPair = findBestThematicPair(getUnusedPool());
        }
        if (!pairMatchesTargets(bestPair)) {
          bestPair = null;
        }

        if (!bestPair && targetStreamers.length >= 2) {
          const unusedNow = getUnusedPool();
          const clipA = unusedNow.find((x) => matchesTargetStreamer(x.candidate.streamerName, [targetStreamers[0]]));
          const clipB = unusedNow.find(
            (x) =>
              matchesTargetStreamer(x.candidate.streamerName, [targetStreamers[1]]) &&
              x.candidate.streamerName.toLowerCase() !== clipA?.candidate?.streamerName?.toLowerCase()
          );
          if (clipA && clipB) {
            bestPair = {
              itemA: clipA,
              itemB: clipB,
              sharedCategory: clipA.curation?.vibeCategory || "comedy",
              matchQuality: "targeted",
            };
          }
        }

        if (bestPair) {
          const { itemA: vA, itemB: vB, sharedCategory } = bestPair;
          consumedClipIds.add(vA.candidate.clipId);
          consumedClipIds.add(vB.candidate.clipId);
          const dir = await directComparisonShort(
            vA.candidate,
            vA.transcript,
            vB.candidate,
            vB.transcript,
            tempRoot,
            {
              skipVoSynthesis: true,
              sharedCategory,
              activityA: vA.curation?.activitySummary,
              activityB: vB.curation?.activitySummary,
            }
          );
          newProposals.push({
            id: makeProposalId(),
            createdAt: new Date().toISOString(),
            status: "PENDING",
            format: "comparison",
            sharedCategory,
            streamerName: vA.candidate.streamerName,
            secondaryStreamerName: vB.candidate.streamerName,
            footageStreamers: [vA.candidate.streamerName, vB.candidate.streamerName],
            authenticityVerified: true,
            previewImageUrl: vA.candidate.thumbnailUrl || "",
            secondaryPreviewImageUrl: vB.candidate.thumbnailUrl || "",
            sourceUrl: vA.candidate.sourceUrl || "",
            secondarySourceUrl: vB.candidate.sourceUrl || "",
            candidate: vA.candidate,
            secondaryCandidate: vB.candidate,
            brollCandidates: [],
            plan: {
              youtubeTitle: dir.youtubeTitle,
              hookHeadline: dir.hookHeadline,
              thumbKicker: dir.thumbKicker,
              thumbHeadline: dir.thumbHeadlineText || dir.hookHeadline,
              thumbPill: dir.thumbPill,
              thumbScenePrompt: dir.thumbScenePrompt,
              thumbDesign: dir.thumbDesign,
              highlightWindowsA: vA.curation?.highlightWindows || [],
              highlightWindowsB: vB.curation?.highlightWindows || [],
              introVoText: dir.introVoText,
              bridgeVoText: dir.bridgeVoText,
              outroVoText: dir.outroVoText,
              newsScript: "",
              template: "split",
              needsMusic: false,
              durationOptions: buildDurationOptions("comparison", [vA.durationSec, vB.durationSec]),
              selectedDurationSec: 32,
              youtubeDescription: dir.youtubeDescription,
            },
          });
          continue;
        }
        console.log("[PROPOSE] Not enough thematically matching distinct streamers for comparison slot.");
      }

      if (fmt === "ranking") {
        let unused = getUnusedPool();
        while (unused.length < 6 && candCursor < clipCandidates.length) {
          const needed = Math.min(3, Math.max(1, 6 - unused.length));
          await verifyBatchFromCandidates(needed);
          unused = getUnusedPool();
          // Stop early once we have 3 distinct-streamer clips (or 3 clips if single-streamer)
          const distinctCount = new Set(unused.map((u) => u.candidate.streamerName.toLowerCase())).size;
          if (targetStreamers.length === 1 ? unused.length >= 3 : distinctCount >= 3) break;
        }
        if (unused.length >= 3) {
          let picked = [];
          if (targetStreamers.length !== 1) {
            const seenNames = new Set();
            for (const item of unused) {
              const nm = item.candidate.streamerName.toLowerCase();
              if (!seenNames.has(nm)) {
                seenNames.add(nm);
                picked.push(item);
                if (picked.length === 3) break;
              }
            }
          }
          for (const item of unused) {
            if (picked.length >= 3) break;
            if (!picked.includes(item)) picked.push(item);
          }
          picked = picked
            .slice(0, 3)
            .sort((a, b) => (a.curation?.interestScore || 6) - (b.curation?.interestScore || 6));
          for (const item of picked) consumedClipIds.add(item.candidate.clipId);
          const rankedItems = picked.map((item, idx) => ({
            candidate: item.candidate,
            transcript: item.transcript,
            activitySummary: item.curation?.activitySummary || "",
            rank: picked.length - idx,
          }));
          const dir = await directRankingShort(rankedItems, tempRoot, {
            skipVoSynthesis: true,
            rankingTopic,
          });
          const lead = picked[picked.length - 1];
          const extra = picked.slice(0, -1);
          const rankingItems = picked
            .map((p, idx) => ({
              rank: picked.length - idx,
              label: dir.rankLabels?.[idx] || p.candidate.streamerName.toUpperCase(),
            }))
            .sort((a, b) => a.rank - b.rank);
          newProposals.push({
            id: makeProposalId(),
            createdAt: new Date().toISOString(),
            status: "PENDING",
            format: "ranking",
            rankingTopic,
            streamerName: lead.candidate.streamerName,
            secondaryStreamerName: null,
            footageStreamers: Array.from(new Set(picked.map((p) => p.candidate.streamerName))),
            authenticityVerified: true,
            previewImageUrl: lead.candidate.thumbnailUrl || "",
            secondaryPreviewImageUrl: "",
            sourceUrl: lead.candidate.sourceUrl || "",
            secondarySourceUrl: "",
            candidate: lead.candidate,
            rankingExtraCandidates: extra.map((e) => e.candidate),
            secondaryCandidate: null,
            brollCandidates: [],
            plan: {
              youtubeTitle: dir.youtubeTitle,
              hookHeadline: dir.hookHeadline,
              rankingTitle: dir.rankingTitle,
              rankingItems,
              rankHighlightWindows: picked.map((p) => p.curation?.highlightWindows || []),
              thumbKicker: dir.thumbKicker,
              thumbHeadline: dir.thumbHeadlineText || dir.hookHeadline,
              thumbPill: dir.thumbPill,
              thumbScenePrompt: dir.thumbScenePrompt,
              thumbDesign: dir.thumbDesign,
              introVoText: dir.introVoText,
              bridgeVoText: "",
              outroVoText: "",
              newsScript: "",
              template: "split",
              needsMusic: true,
              durationOptions: buildDurationOptions("ranking", picked.map((p) => p.durationSec)),
              selectedDurationSec: 32,
              viralScore: dir.viralScore || 8.4,
              hookReason: dir.hookReason || "",
              youtubeDescription: dir.youtubeDescription,
            },
          });
          continue;
        }
        console.log("[PROPOSE] Fewer than 2 verified clips available for ranking slot.");
      }

      if (fmt === "clip" || fmt === "cartoon") {
        let unused = getUnusedPool();
        while (unused.length === 0) {
          const next = await verifyNextFromCandidates();
          if (!next) break;
          unused = getUnusedPool();
        }
        unused.sort(
          (a, b) => (b.curation?.interestScore || 6) - (a.curation?.interestScore || 6)
        );
        const v = unused[0] || null;
        if (v) {
          consumedClipIds.add(v.candidate.clipId);
          if (targetYoutubeUrl && targetCount > 1) {
            v.candidate = {
              ...v.candidate,
              partNumber: newProposals.length + 1,
              totalParts: targetCount,
            };
          }

          // Splice a second exciting moment from the same streamer/stream if current windows < 22s (skip for cartoon remake)
          const primarySec = (v.curation?.highlightWindows || []).reduce(
            (acc, w) => acc + Math.max(0, w.endSec - w.startSec),
            0
          );
          let companionCandidates = [];
          let companionHighlightWindows = [];
          if (fmt === "clip" && !isDemo && primarySec < 22 && !v.candidate?.isMovieOrLongForm && !(Number(v.candidate?.totalParts || 0) > 1)) {
            const compCand = findSameStreamCompanion(v.candidate, clipCandidates, seenTracker);
            if (compCand) {
              seenTracker.add(compCand);
              const compVer = await verifyAudibleCandidate(
                compCand,
                tempRoot,
                `comp-${verifyCounter++}`
              );
              if (compVer) {
                companionCandidates = [compVer.candidate];
                companionHighlightWindows = compVer.curation?.highlightWindows || [];
                consumedClipIds.add(compVer.candidate.clipId);
              }
            }
          }

          const dir = await directShort(
            v.candidate,
            v.transcript,
            v.workDir,
            v.volume,
            { skipVoSynthesis: true, forCartoon: fmt === "cartoon" }
          );
          const effectiveCartoonConfig =
            fmt === "cartoon"
              ? incomingCartoonConfig.enabled
                ? incomingCartoonConfig
                : parseCartoonConfig({ enabled: true })
              : null;
          newProposals.push({
            id: makeProposalId(),
            createdAt: new Date().toISOString(),
            status: "PENDING",
            format: fmt,
            ...(effectiveCartoonConfig ? { cartoonConfig: effectiveCartoonConfig } : {}),
            vibeCategory: v.curation?.vibeCategory || "comedy",
            streamerName: v.candidate.streamerName,
            secondaryStreamerName: null,
            footageStreamers: [v.candidate.streamerName],
            authenticityVerified: true,
            previewImageUrl: v.candidate.thumbnailUrl || "",
            secondaryPreviewImageUrl: "",
            sourceUrl: v.candidate.sourceUrl || "",
            secondarySourceUrl: "",
            candidate: v.candidate,
            secondaryCandidate: null,
            companionCandidates,
            brollCandidates: [],
            plan: {
              youtubeTitle: dir.youtubeTitle,
              hookHeadline: dir.hookHeadline,
              thumbKicker: dir.thumbKicker,
              thumbHeadline: dir.thumbHeadlineText || dir.hookHeadline,
              thumbPill: dir.thumbPill,
              thumbScenePrompt: dir.thumbScenePrompt,
              thumbDesign: dir.thumbDesign,
              highlightWindows: v.curation?.highlightWindows || [],
              companionHighlightWindows,
              introVoText: dir.introVoText,
              bridgeVoText: "",
              outroVoText: "",
              newsScript: "",
              template: dir.template || "split",
              needsMusic: false,
              durationOptions: buildDurationOptions("clip", [v.durationSec]),
              selectedDurationSec: Math.min(28, Math.max(18, Math.round(v.durationSec || 28))),
              viralScore: Math.round(
                Math.min(
                  99,
                  Math.max(
                    68,
                    (v.curation?.interestScore || 7.5) * 10 + (v.candidate.heatmapScore || 0) * 14
                  )
                )
              ),
              heatmapPeakSec: v.candidate.heatmapPeakSec ?? v.candidate.sectionStartSec ?? null,
              sliceReason: v.candidate.sliceReason || "",
              thumbVariants: buildThumbVariants(dir, fmt),
              hookReason: dir.hookReason || "",
              youtubeDescription: dir.youtubeDescription,
            },
          });
        }
      }
    }

    if (newProposals.length === 0) {
      if (targetYoutubeUrl) {
        const isCookieOrBotErr =
          Boolean(lastVerifyFailureReason) &&
          /bot|cookie|sign in|confirm your age|403|login/i.test(lastVerifyFailureReason);
        const detail = lastVerifyFailureReason ? ` Last error: ${lastVerifyFailureReason}` : "";
        throw new Error(
          isCookieOrBotErr
            ? `Could not extract/download clips from "${targetYoutubeUrl}". On GitHub Actions cloud runners, YouTube rejected the request or requires fresh YOUTUBE_COOKIES in GitHub Secrets.${detail}`
            : `Could not extract/download clips from "${targetYoutubeUrl}".${detail}`
        );
      }
      console.log("[PROPOSE] No new verified proposals could be created right now.");
      return;
    }

    console.log(`[PROPOSE] Prepared ${newProposals.length} AI proposal(s):`);
    for (const p of newProposals) {
      console.log(
        `  - [${p.format.toUpperCase()}] ${p.id} | ${p.streamerName}${
          p.secondaryStreamerName ? ` vs ${p.secondaryStreamerName}` : ""
        } | "${p.plan.youtubeTitle}"`
      );
    }

    if (isDemo && !shouldWriteDemo) {
      console.log("[PROPOSE] --demo active (no --write): skipped writing _queue/proposals.json.");
      return;
    }

    // Keep all pending proposals so multiple videos can queue concurrently; prune older completed history
    const cutoff = Date.now() - 14 * 24 * 3600 * 1000;
    const retained = existingProposals.filter((p) => {
      if (p.status === "PENDING") return true;
      const t = Date.parse(p.createdAt || "");
      return Number.isNaN(t) || t >= cutoff;
    });
    const combined = [...newProposals, ...retained].slice(0, 30);
    saveProposals(combined);
    console.log(`[PROPOSE] Saved ${newProposals.length} new proposal(s) to _queue/proposals.json.`);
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
  console.error("[PROPOSE] Fatal error:", err);
  writeEngineStatus({
    state: "healing",
    category: "fatal_error",
    errorSummary: summarizeError(err),
  });
  process.exit(1);
});
