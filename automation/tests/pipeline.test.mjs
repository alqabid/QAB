import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import {
  isValidNewsHeadline,
  inferAccurateCategory,
  matchesRegionTruth,
  pickCategoryMusicTrack,
  countTodayNewsPublishes,
  normalizeNewsStyle,
  parseFeedXml,
} from "../scripts/world-news.mjs";
import * as apiNews from "../../docs/api/news.js";
import { cleanXTrendTopic } from "../scripts/lib/x-trends.mjs";
import { cleanXTrendTopic as apiCleanXTrendTopic } from "../../docs/api/_x-trends.js";
import { mergeDocumentaries, mergeNewsDb, mergeTrendingLongFormDb, resetBranchToOriginMain } from "../scripts/sync-state.mjs";
import {
  buildEngagementComment,
  formatGoogleApiError,
  sanitizeYouTubeUploadMeta,
} from "../scripts/upload-youtube.mjs";
import { extractErrorContext, tryDeterministicHeal } from "../scripts/self-heal.mjs";
import { buildSeenTracker, detectMusicOrFiller } from "../scripts/lib/curation.mjs";
import {
  buildTranscriptFromTimedCues,
  buildYouTubeUrlError,
  computeMovieSliceCandidateCount,
  extractSliceSubtitleCues,
  getYtDlpClientProfiles,
  getYtDlpCommonArgs,
  hasUsableYtDlpMetadata,
  isNonRetryableProfileError,
  normalizeNetscapeCookies,
  orderYtProfilesForNewsClip,
  parseYouTubeWatchPageMeta,
  pickBestSubtitleLang,
} from "../scripts/scout.mjs";
import { withTimeout } from "../scripts/lib/free-llm.mjs";
import { runCommand } from "../scripts/lib/env.mjs";
import {
  DIRECTOR_STYLE_IDS,
  DIRECTOR_VISUAL_STYLES,
  assignShotcraftRecipesToBeats,
  extractBeatStatMetric,
  getDirectorStylePreset,
  pickBestDirectorStyle,
} from "../scripts/lib/director-styles.mjs";
import {
  TRENDING_VIDEO_CATEGORIES,
  normalizeTrendingTopicKey,
  scoreLongFormTrendWorthiness,
} from "../scripts/lib/trending-topics.mjs";
import {
  TRENDING_VIDEO_CATEGORIES as apiTrendingCategories,
  normalizeTrendingTopicKey as apiNormalizeTrendingTopicKey,
  scoreLongFormTrendWorthiness as apiScoreLongFormTrendWorthiness,
} from "../../docs/api/_trending-topics.js";
import { countTodayLongFormPublishes } from "../scripts/trending-longform.mjs";
import { buildFallbackThumbnailBrief, deriveTopicHeadlineLines } from "../scripts/lib/thumb-designer.mjs";
import {
  isBlockedStockImageUrl,
  parseBingImageHtml,
  stripWikiDisambiguation,
} from "../scripts/lib/visual-search.mjs";
import {
  isBlockedStockImageUrl as apiIsBlockedStockImageUrl,
  parseBingImageHtml as apiParseBingImageHtml,
  stripWikiDisambiguation as apiStripWikiDisambiguation,
} from "../../docs/api/_visual-search.js";
import {
  CINEMA_TRANSITIONS,
  MOTION_GRAPHICS_LAYOUTS,
  chooseBeatTransition,
  extractChartDataFromText,
  extractComparisonFromText,
  extractFlowStepsFromText,
  extractLocationsFromText,
  planMotionGraphicsForBeats,
} from "../scripts/lib/motion-planner.mjs";
import {
  applyWisdomEditorOverrides,
  buildWisdomFallbackQueries,
  extractTopicSearchQuery,
  hasTopicOverlap,
  loadWisdomDb,
  normalizeShortEditStyle,
} from "../scripts/wisdom.mjs";
import { applyDocumentaryEditorTimeline } from "../scripts/documentary.mjs";
import {
  buildEditorEdl,
  buildEditorGradeFilter,
  parseSceneCutTimestamps,
  parseSilenceDetectLog,
} from "../scripts/lib/editor-hub.mjs";
import { planWisdomVisualBeats } from "../scripts/lib/wisdom-director.mjs";
import {
  normalizeThumbnailMode,
  pickVideoThumbTimestamps,
  scoreVideoThumbFrame,
} from "../scripts/lib/video-frame-thumb.mjs";
import { isLikelyEnglishText, isSpeechWisdomCandidate } from "../scripts/lib/wisdom-scout.mjs";
import {
  isLikelyEnglishText as apiIsLikelyEnglishText,
  isSpeechWisdomCandidate as apiIsSpeechWisdomCandidate,
} from "../../docs/api/_wisdom-scout.js";
import { isEnglishTranscript } from "../scripts/transcribe.mjs";
import {
  PIPELINE_STAGES,
  completeJobCheckpoint,
  getJobCheckpoint,
  getNextResumeStage,
  markStageCompleted,
  mergeCheckpointsDb,
  pauseJobAtStage,
  restoreCheckpointArtifact,
  saveCheckpointArtifact,
} from "../scripts/lib/checkpoint.mjs";
import { redactSecrets, stripGitConflictMarkers } from "../scripts/lib/engine-status.mjs";
import { collectSecretValuesFromEnv } from "../scripts/mask-secrets.mjs";
import {
  classifySocialUrl,
  buildSocialSearchQueries,
} from "../scripts/lib/social-researcher.mjs";
import {
  classifySocialUrl as apiClassifySocialUrl,
  buildSocialSearchQueries as apiBuildSocialSearchQueries,
} from "../../docs/api/_social-researcher.js";
import {
  coalesceDocumentaryChapters,
  coalesceShortParagraphs,
  parseUserMediaUrls,
  estimateScriptRuntimeMinutes,
  splitScriptIntoChaptersAndBeats,
  extractScriptSearchQueries,
} from "../scripts/lib/script-planner.mjs";
import {
  coalesceShortParagraphs as apiCoalesceShortParagraphs,
  parseUserMediaUrls as apiParseUserMediaUrls,
  estimateScriptRuntimeMinutes as apiEstimateScriptRuntimeMinutes,
  splitScriptIntoChaptersAndBeats as apiSplitScriptIntoChaptersAndBeats,
  extractScriptSearchQueries as apiExtractScriptSearchQueries,
} from "../../docs/api/_script-planner.js";
import {
  resolveCandidateVideoUrl,
  buildAspectSafeNormalizeFilter,
} from "../scripts/documentary.mjs";
import {
  craftSmartDocumentaryPackaging,
  detectMusicianSubject,
  extractBeatVisualQueries,
  formatUserDocumentaryTitle,
  generateFreeAiVideo,
  isExplicitDocumentaryTitle,
  pickCleanEditorialHighlight,
  pickDocumentaryScore,
  readImageDimensions,
  resolveDocumentaryTitle,
  sanitizeDocumentaryTitle,
} from "../scripts/lib/doc-media.mjs";
import {
  LTX_ZEROGPU_SPACES,
  WAN22_PROVIDER_MODELS,
  WAN22_ZEROGPU_SPACES,
  buildWan22CinemaPrompt,
  generateWan22Video,
  resolveWan22TargetDims,
} from "../scripts/lib/wan-video.mjs";
import { DEFAULT_REMBG_MODELS } from "../scripts/lib/cutout.mjs";
import { detectSmartEditorialStartSec, trimAudioSilenceEdges } from "../scripts/lib/smart-editor.mjs";
import { ACE_STEP_SPACES, buildDocumentaryScorePrompt, generateAceStepScore } from "../scripts/lib/open-audio.mjs";
import { transcribeWithFasterWhisper } from "../scripts/transcribe.mjs";
import {
  deduplicateDocumentaryChapters,
  prepareNarrationForSpeech,
  sanitizeDocumentaryNarration,
  speakYearNaturally,
} from "../scripts/lib/speech-normalizer.mjs";
import {
  normalizeOAuthTokenData,
  hasSecretsWritePermission,
} from "../scripts/lib/github-secrets.mjs";
import {
  buildBibliography,
  decodeDuckDuckGoHref,
  evaluateDisambiguationNeed,
  extractEntityQueryFromTitle,
  extractVerifiedSocialsFromClaims,
  formatYouTubeDocumentaryDescription,
  isRelevantWikipediaMatch,
  scoreSourceLegitimacy,
  verifyWebConsensus,
} from "../scripts/lib/doc-researcher.mjs";
import {
  buildBibliography as apiBuildBibliography,
  decodeDuckDuckGoHref as apiDecodeDuckDuckGoHref,
  evaluateDisambiguationNeed as apiEvaluateDisambiguationNeed,
  extractEntityQueryFromTitle as apiExtractEntityQueryFromTitle,
  extractVerifiedSocialsFromClaims as apiExtractVerifiedSocialsFromClaims,
  formatYouTubeDocumentaryDescription as apiFormatYouTubeDocumentaryDescription,
  isRelevantWikipediaMatch as apiIsRelevantWikipediaMatch,
  scoreSourceLegitimacy as apiScoreSourceLegitimacy,
  verifyWebConsensus as apiVerifyWebConsensus,
} from "../../docs/api/_doc-researcher.js";
import {
  matchesEntityInFilename,
  extractArticleVideosFromHtml,
} from "../scripts/lib/media-researcher.mjs";
import {
  generateFreeVisionJson,
  getFreeLlmProviderChain,
  isProviderCoolingDown,
  markProviderCooldown,
  parseRobustLlmJson,
  resetProviderCooldowns,
} from "../scripts/lib/free-llm.mjs";
import {
  WISDOM_VIBES,
  adviseWisdomFormat,
  extractPinterestMediaFromHtml,
  normalizeWisdomUrlKey,
  scoreWisdomCandidateRelevance,
} from "../scripts/lib/wisdom-scout.mjs";
import {
  adviseWisdomFormat as apiAdviseWisdomFormat,
  extractPinterestMediaFromHtml as apiExtractPinterestMediaFromHtml,
  normalizeWisdomUrlKey as apiNormalizeWisdomUrlKey,
  scoreWisdomCandidateRelevance as apiScoreWisdomCandidateRelevance,
} from "../../docs/api/_wisdom-scout.js";
import {
  buildWisdomClarityFilterSpec,
  deriveTitleAndQuoteFromTranscript,
  evaluateWisdomMessageDepth,
  isJunkSourceTitle,
  pickBestFrameScore,
} from "../scripts/wisdom.mjs";
import { mergeWisdomDb } from "../scripts/sync-state.mjs";
import {
  parseXPostUrl,
  extractEmbeddedXUrlsFromHtml,
  cleanXPostText,
} from "../scripts/lib/x-media.mjs";
import {
  parseXPostUrl as apiParseXPostUrl,
  extractEmbeddedXUrlsFromHtml as apiExtractEmbeddedXUrlsFromHtml,
  cleanXPostText as apiCleanXPostText,
} from "../../docs/api/_x-media.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const AUTOMATION_ROOT = path.resolve(__dirname, "..");

test("Spam, MP3 download, and hyper-local noise filters match between engine and Vercel API", () => {
  const rejected = [
    "Travis Scott - Rhyno | MP3 Download",
    "Playboi Carti - Ahh Yea | Free Download MP3",
    "Roseburg High School Winter Choir Concert Thursday December 10",
    "Wordle today: The answer and hints for December 6, 2026",
    "Man City vs Arsenal prediction, betting tips and odds",
    "County Fair zoning board approves traffic alert road closure",
  ];
  for (const h of rejected) {
    assert.equal(isValidNewsHeadline(h, "Random Source"), false, `Expected engine reject: ${h}`);
    assert.equal(apiNews.isValidNewsHeadline(h, "Random Source"), false, `Expected API reject: ${h}`);
  }

  const accepted = [
    "Burna Boy announces massive stadium concert tour across Lagos and London",
    "Travis Scott earns first Golden Globe nomination for Christopher Nolan's The Odyssey",
  ];
  for (const h of accepted) {
    assert.equal(isValidNewsHeadline(h, "BBC News"), true, `Expected engine accept: ${h}`);
    assert.equal(apiNews.isValidNewsHeadline(h, "BBC News"), true, `Expected API accept: ${h}`);
  }
});

test("Category & region truth filters block off-region sports leakage cleanly", () => {
  const middleEastSports = {
    headline: "Al-Hilal defeat Al-Nassr in thrilling Saudi Pro League clash in Riyadh",
    summary: "Saudi Pro League football match highlights from Riyadh.",
    sourceName: "Gulf News",
  };
  assert.equal(inferAccurateCategory(middleEastSports, "entertainment"), "sports");
  assert.equal(apiNews.inferAccurateCategory(middleEastSports, "entertainment"), "sports");
  assert.equal(matchesRegionTruth(middleEastSports, "africa").ok, false);
  assert.equal(apiNews.matchesRegionTruth(middleEastSports, "africa").ok, false);
  assert.equal(matchesRegionTruth(middleEastSports, "middle-east").ok, true);
  assert.equal(apiNews.matchesRegionTruth(middleEastSports, "middle-east").ok, true);

  const africaEnt = {
    headline: "Burna Boy and Wizkid headline Lagos Afrobeats festival in Nigeria",
    summary: "Huge Afrobeats music concert in Lagos draws global stars.",
    sourceName: "Pulse Nigeria",
  };
  assert.equal(inferAccurateCategory(africaEnt, "world"), "entertainment");
  assert.equal(matchesRegionTruth(africaEnt, "africa").ok, true);
  assert.equal(apiNews.matchesRegionTruth(africaEnt, "africa").ok, true);
});

test("X (Twitter) trending topic cleaner matches between automation and Vercel API", () => {
  const spamCases = ["#HappyBirthday", "Monday", "#Giveaway", "   "];
  for (const raw of spamCases) {
    assert.equal(cleanXTrendTopic(raw), null);
    assert.equal(apiCleanXTrendTopic(raw), null);
  }
  const camel = cleanXTrendTopic("#BurnaBoy");
  const apiCamel = apiCleanXTrendTopic("#BurnaBoy");
  assert.deepEqual(camel, { rawTrend: "#BurnaBoy", searchQuery: "Burna Boy" });
  assert.deepEqual(apiCamel, camel);
});

test("sync-state mergeNewsDb archives both SKIPPED_NO_VIDEO and SKIPPED_NO_MEDIA", () => {
  const merged = mergeNewsDb(
    { stories: [], history: [] },
    {
      stories: [
        { id: "wn_1", headline: "Story missing video", category: "world", status: "SKIPPED_NO_VIDEO" },
        { id: "wn_2", headline: "Story missing media", category: "africa", status: "SKIPPED_NO_MEDIA" },
        { id: "wn_3", headline: "Fresh active story", category: "sports", status: "PENDING" },
      ],
      history: [],
    },
    { stories: [], history: [] },
    []
  );
  assert.equal(merged.stories.length, 1);
  assert.equal(merged.stories[0].id, "wn_3");
  const histById = Object.fromEntries(merged.history.map((h) => [h.id, h]));
  assert.equal(histById.wn_1.status, "SKIPPED_NO_VIDEO");
  assert.equal(histById.wn_2.status, "SKIPPED_NO_MEDIA");
});

test("Daily news upload counter & category music picker behave accurately", () => {
  const today = "2026-12-08";
  const count = countTodayNewsPublishes(
    [
      { Project_ID: "EXAMPLE_1", Format: "World News · Sports", Publish_Date: today, YouTube_URL: "https://youtube.com/shorts/000" },
      { Project_ID: "2026-12-08_a-news", Format: "World News · Entertainment", Publish_Date: today, YouTube_URL: "https://youtube.com/shorts/aaa" },
      { Project_ID: "2026-12-08_b-clip", Format: "Short · Clip", Publish_Date: today, YouTube_URL: "https://youtube.com/shorts/bbb" },
      { Project_ID: "2026-12-07_old-news", Format: "World News · Tech", Publish_Date: "2026-12-07", YouTube_URL: "https://youtube.com/shorts/ccc" },
    ],
    [
      { id: "wn_a", status: "PUBLISHED", youtubeUrl: "https://youtube.com/shorts/aaa", finishedAt: `${today}T10:00:00Z` },
      { id: "wn_d", status: "PUBLISHED", youtubeUrl: "https://youtube.com/shorts/ddd", finishedAt: `${today}T11:00:00Z` },
    ],
    today
  );
  assert.equal(count, 2);

  const tracks = [
    "news-pulse-bed.mp3",
    "genz-culture-bed.mp3",
    "sports-hype-bed.mp3",
    "tech-viral-bed.mp3",
    "cinema-drama-bed.mp3",
  ];
  assert.equal(pickCategoryMusicTrack("sports", "tabloid-brief", tracks), "audio/music/sports-hype-bed.mp3");
  assert.equal(pickCategoryMusicTrack("genz", "genz-culture", tracks), "audio/music/genz-culture-bed.mp3");
  assert.equal(pickCategoryMusicTrack("tech", "tabloid-brief", tracks), "audio/music/tech-viral-bed.mp3");
  assert.equal(pickCategoryMusicTrack("politics", "deep-brief", tracks), "audio/music/cinema-drama-bed.mp3");
  assert.equal(pickCategoryMusicTrack("world", "tabloid-brief", tracks), "audio/music/news-pulse-bed.mp3");

  const musicDir = path.join(AUTOMATION_ROOT, "public", "audio", "music");
  for (const file of tracks) {
    const abs = path.join(musicDir, file);
    assert.equal(fs.existsSync(abs), true, `Missing generated music bed: ${abs}`);
    assert.ok(fs.statSync(abs).size > 10_000, `Generated music bed too small: ${abs}`);
  }
});

test("YouTube engagement comment & metadata sanitizer preserve source links cleanly", () => {
  const movieComment = buildEngagementComment(
    {},
    {
      isCustomYouTubeUrl: true,
      isMovieOrLongForm: true,
      sourceChannelName: "A24",
      watchUrl: "https://www.youtube.com/watch?v=abc123xyz00",
    }
  );
  assert.match(movieComment, /Watch the full movie on A24: https:\/\/www\.youtube\.com\/watch\?v=abc123xyz00/);

  const newsComment = buildEngagementComment({}, { streamerName: "Travis Scott" });
  assert.match(newsComment, /Travis Scott/);

  const meta = sanitizeYouTubeUploadMeta(
    {
      youtubeTitle: "Clean Title <script> #shorts",
      youtubeDescription: "Summary text",
      tags: ["shorts", "SHORTS", "qab"],
    },
    { isCustomYouTubeUrl: true, sourceChannelName: "Netflix", watchUrl: "https://youtu.be/xyz12345678" }
  );
  assert.equal(meta.title, "Clean Title script #shorts");
  assert.deepEqual(meta.tags, ["shorts", "qab"]);
  assert.match(meta.description, /Watch the Full Video on Netflix: https:\/\/youtu\.be\/xyz12345678/);
});

test("Entity filename matcher prevents unrelated Wikimedia photo leakage", () => {
  assert.equal(matchesEntityInFilename("Burna_Boy_at_Coachella_2019.jpg", "Burna Boy"), true);
  assert.equal(matchesEntityInFilename("NVIDIA_Jensen_Huang_computex.jpg", "Nvidia"), true);
  assert.equal(matchesEntityInFilename("Random_Building_London.jpg", "Travis Scott"), false);
});

test("Free X post URL parser & embedded article X extractor match across engine and Vercel API", () => {
  const sample = "https://mobile.twitter.com/PopBase/status/1865432109876543210?s=20";
  const parsed = parseXPostUrl(sample);
  const apiParsed = apiParseXPostUrl(sample);
  assert.deepEqual(parsed, {
    screenName: "PopBase",
    statusId: "1865432109876543210",
    canonicalUrl: "https://x.com/PopBase/status/1865432109876543210",
  });
  assert.deepEqual(apiParsed, parsed);
  assert.equal(parseXPostUrl("https://youtube.com/watch?v=123"), null);

  const html = `
    <div>
      <blockquote class="twitter-tweet"><a href="https://twitter.com/RapTV/status/111222333444555"></a></blockquote>
      <a href="https://x.com/RapTV/status/111222333444555?ref=1">dup</a>
      <a href="https://x.com/BurnaBoy/status/999888777666555">second</a>
    </div>
  `;
  const extracted = extractEmbeddedXUrlsFromHtml(html, 3);
  const apiExtracted = apiExtractEmbeddedXUrlsFromHtml(html, 3);
  assert.deepEqual(extracted, [
    "https://x.com/RapTV/status/111222333444555",
    "https://x.com/BurnaBoy/status/999888777666555",
  ]);
  assert.deepEqual(apiExtracted, extracted);

  const cleaned = cleanXPostText("Burna Boy drops surprise single! https://t.co/abc123XYZ");
  const apiCleaned = apiCleanXPostText("Burna Boy drops surprise single! https://t.co/abc123XYZ");
  assert.equal(cleaned, "Burna Boy drops surprise single!");
  assert.equal(apiCleaned, cleaned);
});

test("Video-First YouTube Atom feed parser, article video extractor, and Qwen 4 vision helper work cleanly", () => {
  const sampleAtom = `
    <feed xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns:media="http://search.yahoo.com/mrss/">
      <entry>
        <yt:videoId>dQw4w9WgXcQ</yt:videoId>
        <title>BBC News: Historic African tech summit opens in Lagos with global leaders</title>
        <published>2026-12-08T12:00:00+00:00</published>
        <author><name>BBC News</name></author>
        <media:group>
          <media:thumbnail url="https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg" />
          <media:description>Global leaders arrived in Lagos today to launch a major innovation fund.</media:description>
        </media:group>
      </entry>
    </feed>
  `;
  const engItems = parseFeedXml(sampleAtom, "BBC News Video", "world");
  const apiItems = apiNews.parseRssXml(sampleAtom, "BBC News Video", "world");
  assert.equal(engItems.length, 1);
  assert.equal(apiItems.length, 1);
  assert.equal(engItems[0].isVideoFirst, true);
  assert.equal(apiItems[0].isVideoFirst, true);
  assert.equal(engItems[0].videoRefUrl, "https://www.youtube.com/watch?v=dQw4w9WgXcQ");
  assert.equal(apiItems[0].videoRefUrl, engItems[0].videoRefUrl);

  const html = `
    <meta property="og:video:secure_url" content="https://cdn.example.com/news/clip.mp4" />
    <iframe src="https://www.youtube.com/embed/abc123XYZ99"></iframe>
    <iframe src="https://www.dailymotion.com/embed/video/x8zy123"></iframe>
  `;
  const vids = extractArticleVideosFromHtml(html, "https://example.com/article", 4);
  assert.deepEqual(vids, [
    { url: "https://cdn.example.com/news/clip.mp4", kind: "direct" },
    { url: "https://www.youtube.com/watch?v=abc123XYZ99", kind: "youtube" },
    { url: "https://www.dailymotion.com/video/x8zy123", kind: "dailymotion" },
  ]);

  assert.equal(typeof generateFreeVisionJson, "function");
  const freeLlmSrc = fs.readFileSync(path.join(AUTOMATION_ROOT, "scripts", "lib", "free-llm.mjs"), "utf8");
  assert.match(freeLlmSrc, /Qwen\/Qwen4-35B-A3B/);
});

test("Documentary researcher extracts legit Wikidata socials, formats bibliography & chapters, and preserves long-form meta", () => {
  const claims = {
    P2002: [
      { rank: "normal", mainsnak: { datavalue: { value: "burnaboy" } } },
      { rank: "deprecated", mainsnak: { datavalue: { value: "oldfakehandle" } } },
    ],
    P2003: [{ rank: "normal", mainsnak: { datavalue: { value: "burnaboygram" } } }],
    P2397: [{ rank: "normal", mainsnak: { datavalue: { value: "UCEzDdKv0V3F0S2J6W0z" } } }],
    P7085: [{ rank: "normal", mainsnak: { datavalue: { value: "burnaboy" } } }],
    P856: [{ rank: "normal", mainsnak: { datavalue: { value: "https://www.onaspaceship.com" } } }],
  };

  const engSocials = extractVerifiedSocialsFromClaims(claims, "Q16199441");
  const apiSocials = apiExtractVerifiedSocialsFromClaims(claims, "Q16199441");
  assert.deepEqual(engSocials, apiSocials);
  assert.equal(engSocials.length, 5);
  assert.equal(engSocials[0].handle, "@burnaboy");
  assert.equal(engSocials[0].url, "https://x.com/burnaboy");
  assert.ok(!engSocials.some((s) => s.handle.includes("oldfakehandle")));

  const mockResearch = {
    topic: "Burna Boy",
    canonicalTitle: "Burna Boy",
    qid: "Q16199441",
    wikipediaUrl: "https://en.wikipedia.org/wiki/Burna_Boy",
    wikidataUrl: "https://www.wikidata.org/wiki/Q16199441",
    verifiedSocials: engSocials,
    news: [{ title: "Burna Boy global tour", source: "Billboard", link: "https://example.com/news1", pubDate: "2026-01-01" }],
    images: [],
  };

  const bib = buildBibliography(mockResearch);
  const apiBib = apiBuildBibliography(mockResearch);
  assert.deepEqual(bib, apiBib);
  assert.ok(bib.length >= 3);

  const desc = formatYouTubeDocumentaryDescription({
    summary: "Deep dive documentary.",
    chapters: [
      { title: "Origins", startSec: 0 },
      { title: "Global Breakthrough", startSec: 64 },
    ],
    socials: engSocials,
    bibliography: bib,
    topic: "Burna Boy",
  });
  const apiDesc = apiFormatYouTubeDocumentaryDescription({
    summary: "Deep dive documentary.",
    chapters: [
      { title: "Origins", startSec: 0 },
      { title: "Global Breakthrough", startSec: 64 },
    ],
    socials: engSocials,
    bibliography: bib,
    topic: "Burna Boy",
  });
  assert.equal(desc, apiDesc);
  assert.match(desc, /00:00 — Origins/);
  assert.match(desc, /01:04 — Global Breakthrough/);
  assert.match(desc, /VERIFIED OFFICIAL SOCIALS & LINKS/);
  assert.match(desc, /SOURCES & BIBLIOGRAPHY:/);

  const longMeta = sanitizeYouTubeUploadMeta({}, {}, { isLongForm: true });
  assert.equal(longMeta.title, "QAB Documentary");
  const longComment = buildEngagementComment({}, {}, { isLongForm: true });
  assert.match(longComment, /documentary surprised you most/i);

  const mergedDocs = mergeDocumentaries(
    { items: [{ id: "doc_1", status: "DRAFT", topic: "FTX" }] },
    { items: [{ id: "doc_2", status: "DRAFT", topic: "NVIDIA" }] },
    { items: [{ id: "doc_1", status: "PUBLISHED", youtubeUrl: "https://www.youtube.com/watch?v=abc123" }] }
  );
  assert.equal(mergedDocs.items.length, 2);
  const doc1 = mergedDocs.items.find((d) => d.id === "doc_1");
  assert.equal(doc1.status, "PUBLISHED");

  const ghApiSrc = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "..", "docs", "api", "github.js"), "utf8");
  const matches = ghApiSrc.match(/\/contents\/_queue\/documentaries\.json/g) || [];
  assert.equal(matches.length, 2, "github.js allowlist must permit both GET and PUT on _queue/documentaries.json");

  const ddgHref = "//duckduckgo.com/l/?uddg=https%3A%2F%2Fwww.bbc.com%2Fnews%2Fworld-123&rut=xyz";
  assert.equal(decodeDuckDuckGoHref(ddgHref), "https://www.bbc.com/news/world-123");
  assert.equal(apiDecodeDuckDuckGoHref(ddgHref), "https://www.bbc.com/news/world-123");

  assert.equal(
    evaluateDisambiguationNeed("Jordan", [
      { title: "Jordan", isDisambiguation: false },
      { title: "Michael Jordan", isDisambiguation: false },
    ]),
    true
  );
  assert.equal(
    apiEvaluateDisambiguationNeed("Jordan", [
      { title: "Jordan", isDisambiguation: false },
      { title: "Michael Jordan", isDisambiguation: false },
    ]),
    true
  );
  assert.equal(
    evaluateDisambiguationNeed("Burna Boy", [
      { title: "Burna Boy", isDisambiguation: false },
      { title: "Twice as Tall", isDisambiguation: false },
    ]),
    false
  );
});

test("GitHub Actions workflow_dispatch stays <= 25 inputs and matches every Studio triggerWorkflow key", async () => {
  const wfPath = path.resolve(AUTOMATION_ROOT, "..", ".github", "workflows", "qab-autopilot.yml");
  const wfText = fs.readFileSync(wfPath, "utf8");
  const inputsSection = wfText.split("workflow_dispatch:")[1]?.split("\npermissions:")[0] || "";
  const definedInputs = new Set(
    [...inputsSection.matchAll(/^      ([a-z0-9_]+):\s*$/gm)].map((m) => m[1])
  );
  assert.ok(definedInputs.size > 0, "Expected workflow_dispatch inputs to be parsed");
  assert.ok(
    definedInputs.size <= 25,
    `GitHub Actions allows at most 25 workflow_dispatch inputs, found ${definedInputs.size}: ${[...definedInputs].join(", ")}`
  );
  assert.ok(definedInputs.has("doc_config"), "Expected consolidated doc_config input");

  const { parseCliArgs } = await import("../scripts/documentary.mjs");
  const parsedJson = parseCliArgs([], {
    DOC_CONFIG: JSON.stringify({
      doc_id: "doc_123",
      topic: "Burna Boy",
      duration: 8,
      tone: "prestige",
      thumb_mood: "spotlight-stage",
    }),
  });
  assert.equal(parsedJson.docId, "doc_123");
  assert.equal(parsedJson.topic, "Burna Boy");
  assert.equal(parsedJson.durationMinutes, 8);
  assert.equal(parsedJson.tone, "prestige");
  assert.equal(parsedJson.thumbMood, "spotlight-stage");

  const appJs = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "..", "docs", "app.js"), "utf8");
  const dispatchBlocks = [...appJs.matchAll(/triggerWorkflow\(\{([\s\S]*?)\n\s*\}\);/g)];
  assert.ok(dispatchBlocks.length >= 6, "Expected triggerWorkflow dispatch blocks in docs/app.js");
  for (const m of dispatchBlocks) {
    const topBody = m[1].replace(/JSON\.stringify\(\{[\s\S]*?\}\)/g, '""');
    for (const km of topBody.matchAll(/^\s*([a-z0-9_]+):/gm)) {
      const k = km[1];
      assert.ok(definedInputs.has(k), `Studio triggerWorkflow passes undeclared input "${k}"`);
    }
  }
});

test("Self-heal parses GaxiosError cleanly without 'error: undefined' and covers Remotion, Quota & Documentary playbooks", () => {
  const gaxiosLog = `
[UPLOAD] Uploading demo_FINAL.mp4 (requested: public)...
GaxiosError: invalid_grant
    at Gaxios._request (file:///app/node_modules/gaxios/build/src/gaxios.js:142:23) {
  response: {
    status: 400,
    data: {
      error: 'invalid_grant',
      error_description: 'Token has been expired or revoked.'
    }
  },
  error: undefined,
  status: 400
}
`;
  const ctx = extractErrorContext(gaxiosLog);
  assert.ok(!/error:\s*undefined/i.test(ctx.errorSummary), `Summary must not contain 'error: undefined', got: ${ctx.errorSummary}`);
  assert.match(ctx.errorSummary, /invalid_grant/i);
  assert.match(ctx.errorSummary, /Token has been expired or revoked/i);

  const gAuth = formatGoogleApiError({
    response: { status: 400, data: { error: "invalid_grant", error_description: "Token has been expired or revoked." } },
  });
  assert.equal(gAuth.isInvalidGrant, true);
  assert.equal(gAuth.isTransient, false);

  const gQuota = formatGoogleApiError({
    response: {
      status: 400,
      data: { error: { message: "The user has exceeded the number of videos they may upload.", errors: [{ reason: "uploadLimitExceeded" }] } },
    },
  });
  assert.equal(gQuota.isQuotaExceeded, true);
  assert.equal(gQuota.reason, "uploadLimitExceeded");

  const gTransient = formatGoogleApiError({ status: 503, message: "Service Unavailable" });
  assert.equal(gTransient.isTransient, true);

  const pb12 = tryDeterministicHeal({
    errorSummary: "Compositor error: No frame found at position 54272",
    dryRun: true,
  });
  assert.equal(pb12.healed, true);
  assert.equal(pb12.category, "remotion_repair");

  const pb13 = tryDeterministicHeal({
    errorSummary: "[UPLOAD] YouTube daily upload/quota limit reached (YOUTUBE_QUOTA_EXCEEDED: uploadLimitExceeded)",
    dryRun: true,
  });
  assert.equal(pb13.healed, true);
  assert.equal(pb13.category, "quota_paused");
  assert.equal(pb13.recoveryMode, "already_done");

  const pb15 = tryDeterministicHeal({
    errorSummary: 'Documentary "doc_123" not found in _queue/documentaries.json',
    dryRun: true,
  });
  assert.equal(pb15.healed, true);
  assert.equal(pb15.category, "queue_recovery");
});

test("OAuth token normalizer handles BOM/quotes/base64, Run #223 regression skips Remotion repair on invalid_grant, and workflow wires secrets permission", () => {
  const sampleObj = { refresh_token: "1//sample-refresh-only", token_type: "Bearer" };
  assert.equal(normalizeOAuthTokenData(sampleObj).ok, true);
  assert.equal(normalizeOAuthTokenData(`\uFEFF  ${JSON.stringify(sampleObj)}  `).cleanedFrom, "json");
  assert.equal(normalizeOAuthTokenData(`'${JSON.stringify(sampleObj)}'`).cleanedFrom, "quoted_json");
  const b64 = Buffer.from(JSON.stringify(sampleObj), "utf8").toString("base64");
  const b64Res = normalizeOAuthTokenData(b64);
  assert.equal(b64Res.ok, true);
  assert.equal(b64Res.cleanedFrom, "base64_json");
  assert.equal(normalizeOAuthTokenData("{}").ok, false);
  assert.equal(normalizeOAuthTokenData("not-valid-token").ok, false);

  const run223Heal = tryDeterministicHeal({
    errorSummary: "Error: [UPLOAD] YouTube OAuth invalid_grant (HTTP 400 (invalid_grant): Token has been expired or revoked.)",
    focal: "Remotion Timed out waiting for webpack bundle earlier in render",
    logText: "Remotion Target closed earlier during render\nError: [UPLOAD] YouTube OAuth invalid_grant (HTTP 400 (invalid_grant): Token has been expired or revoked.)",
    dryRun: true,
  });
  assert.equal(run223Heal.healed, false);

  const prevPat = process.env.QAB_SECRETS_PAT;
  delete process.env.QAB_SECRETS_PAT;
  assert.equal(hasSecretsWritePermission(), false);
  process.env.QAB_SECRETS_PAT = "ghp_test_placeholder_flag";
  assert.equal(hasSecretsWritePermission(), true);
  if (prevPat === undefined) delete process.env.QAB_SECRETS_PAT;
  else process.env.QAB_SECRETS_PAT = prevPat;

  const yml = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "..", ".github", "workflows", "qab-autopilot.yml"), "utf8");
  const patMatches = yml.match(/QAB_SECRETS_PAT:\s*\$\{\{\s*secrets\.QAB_SECRETS_PAT\s*\}\}/g) || [];
  const backupMatches = yml.match(/YOUTUBE_TOKEN_JSON_BACKUP:\s*\$\{\{\s*secrets\.YOUTUBE_TOKEN_JSON_BACKUP\s*\}\}/g) || [];
  assert.equal(patMatches.length, 6);
  assert.equal(backupMatches.length, 6);
});

test("Documentary candidate URL resolver preserves Dailymotion URLs and calls downloadNewsVideoClip positionally", () => {
  assert.equal(
    resolveCandidateVideoUrl({ id: "x8zy123", url: "https://www.dailymotion.com/video/x8zy123" }),
    "https://www.dailymotion.com/video/x8zy123"
  );
  assert.equal(
    resolveCandidateVideoUrl({
      id: "abc123",
      url: "https://old.example/video",
      webpage_url: "https://www.youtube.com/watch?v=abc123",
    }),
    "https://www.youtube.com/watch?v=abc123"
  );
  assert.equal(
    resolveCandidateVideoUrl({ id: "dQw4w9WgXcQ" }),
    "https://www.youtube.com/watch?v=dQw4w9WgXcQ"
  );
  assert.equal(resolveCandidateVideoUrl({}), "");

  const docSrc = fs.readFileSync(path.join(AUTOMATION_ROOT, "scripts", "documentary.mjs"), "utf8");
  assert.match(docSrc, /await downloadNewsVideoClip\(videoUrl,\s*rawOut,/);
});

test("Documentary musician detector, beat entity query extractor, smooth score picker, and custom thumb route work cleanly", () => {
  assert.equal(
    detectMusicianSubject({ bioFacts: { occupations: ["singer", "songwriter"] } }, "Burna Boy"),
    true
  );
  assert.equal(
    detectMusicianSubject({ bioFacts: { occupations: ["entrepreneur", "engineer"] } }, "Elon Musk"),
    false
  );

  const queries = extractBeatVisualQueries(
    { narration: "After studying in Pretoria and founding Zip2 and SpaceX, he launched Falcon rockets." },
    "Elon Musk",
    {}
  );
  assert.ok(queries.some((q) => /Pretoria|Zip2|SpaceX/i.test(q)));

  const clean = pickCleanEditorialHighlight(
    "Born in Pretoria, South Africa in 1971. He moved to Canada before launching multiple companies worldwide."
  );
  assert.ok(!clean.endsWith(" was"));
  assert.match(clean, /1971\./);

  const musicDir = path.join(AUTOMATION_ROOT, "public", "audio", "music");
  const musScore = pickDocumentaryScore({ tone: "prestige", isMusician: true, topic: "Burna Boy", musicDir });
  const techScore = pickDocumentaryScore({ tone: "tech-empire", isMusician: false, topic: "Elon Musk", musicDir });
  assert.match(musScore, /^audio\/music\/doc-/);
  assert.equal(techScore, "audio/music/doc-tech-ambient.mp3");

  const ghApiSrc = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "..", "docs", "api", "github.js"), "utf8");
  assert.match(ghApiSrc, /doc-thumbs/);
});

test("Documentary smart creative title engine avoids redundant Untold Story of History of clichés and Inter font is bundled", () => {
  const pkg = craftSmartDocumentaryPackaging({
    topic: "History of Bitcoin",
    canonicalTitle: "History of Bitcoin",
    subjectType: "topic",
    tone: "tech-empire",
  });
  assert.equal(pkg.coreSubject, "Bitcoin");
  assert.equal(pkg.displayWord, "bitcoin");
  assert.ok(!/untold story/i.test(pkg.youtubeTitle));
  assert.ok(!/history of.*history of/i.test(pkg.youtubeTitle));

  const fixedTitle = sanitizeDocumentaryTitle("The Untold Story of History of Bitcoin", {
    topic: "History of Bitcoin",
    canonicalTitle: "Bitcoin",
  });
  assert.ok(!/untold story/i.test(fixedTitle));
  assert.match(fixedTitle, /Bitcoin/);

  const fontsSrc = fs.readFileSync(path.join(AUTOMATION_ROOT, "src", "fonts.ts"), "utf8");
  assert.match(fontsSrc, /family:\s*"Inter"/);
  assert.equal(fs.existsSync(path.join(AUTOMATION_ROOT, "public", "fonts", "Inter-Bold.ttf")), true);
  assert.equal(typeof readImageDimensions, "function");
});

test("Conflict marker cleaner resolves Run #228 engine-status conflicts and Self-Heal recovers Run #228 cookie & sync-state failures", () => {
  const conflictedStatus = `{
<<<<<<< HEAD
  "state": "healthy",
  "action": "publish-news",
  "runNumber": 223,
=======
  "state": "needs_user_action",
  "action": "propose",
  "runNumber": 228,
>>>>>>> eb28c20 (chore(self-heal): report user action required [skip ci])
  "fixedFiles": []
}`;
  const cleaned = stripGitConflictMarkers(conflictedStatus, "theirs");
  const parsed = JSON.parse(cleaned);
  assert.equal(parsed.state, "needs_user_action");
  assert.equal(parsed.runNumber, 228);

  const ytErr = 'Error: Could not extract/download clips from "https://youtu.be/-5VYaTepAQA". Requires fresh YOUTUBE_COOKIES in GitHub Secrets.';
  const healAttempt1 = tryDeterministicHeal({ errorSummary: ytErr, attempt: 1, dryRun: true });
  assert.equal(healAttempt1.healed, true);
  assert.equal(healAttempt1.category, "ytdlp_cookie_recovery");
  assert.equal(healAttempt1.recoveryMode, "retry");

  const healAttempt2 = tryDeterministicHeal({ errorSummary: ytErr, attempt: 2, dryRun: true });
  assert.equal(healAttempt2.healed, false);

  const syncHeal = tryDeterministicHeal({
    errorSummary: "Fatal error: Failed to sync state after 5 attempts: non-fast-forward",
    attempt: 1,
    dryRun: true,
  });
  assert.equal(syncHeal.healed, true);
  assert.equal(syncHeal.category, "git_repair");
});

test("Multi-part movie slicing avoids same-URL seen-tracker collision, allows dramatic low-speech scenes, and rejects incomplete yt-dlp stubs", () => {
  const slice1 = {
    clipId: "youtube:Qx2KForKF9k:slice0_100",
    sourceUrl: "https://www.youtube.com/watch?v=Qx2KForKF9k",
    videoId: "Qx2KForKF9k",
    vodOffset: 100,
    sectionStartSec: 100,
    sectionEndSec: 152,
    streamerName: "Zabardast Action",
    title: "Veer (4K) Full Movie",
  };
  const slice2 = {
    clipId: "youtube:Qx2KForKF9k:slice1_420",
    sourceUrl: "https://www.youtube.com/watch?v=Qx2KForKF9k",
    videoId: "Qx2KForKF9k",
    vodOffset: 420,
    sectionStartSec: 420,
    sectionEndSec: 472,
    streamerName: "Zabardast Action",
    title: "Veer (4K) Full Movie",
  };
  const tracker = buildSeenTracker([], []);
  tracker.add(slice1);
  assert.equal(tracker.has(slice1), true);
  assert.equal(tracker.has(slice2), false);

  const fullA = { clipId: "yt:abc", sourceUrl: "https://youtu.be/dQw4w9WgXcQ", videoId: "dQw4w9WgXcQ", streamerName: "Test", title: "Full Clip A" };
  const fullB = { clipId: "yt:abc2", sourceUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ&si=xyz", videoId: "dQw4w9WgXcQ", streamerName: "Test", title: "Full Clip B" };
  tracker.add(fullA);
  assert.equal(tracker.has(fullB), true);

  assert.equal(
    detectMusicOrFiller(
      { isMovieOrLongForm: true, title: "Veer (4K) Full Movie" },
      { words: [{ text: "wait" }], rawCaptionCount: 10, musicTagCount: 8 },
      45
    ).ok,
    true
  );
  assert.equal(
    detectMusicOrFiller(
      { isMovieOrLongForm: false, title: "Random Stream" },
      { words: [{ text: "wait" }], rawCaptionCount: 10, musicTagCount: 8 },
      45
    ).ok,
    false
  );

  assert.equal(hasUsableYtDlpMetadata({ id: "Qx2KForKF9k", duration: null, formats: [] }), false);
  assert.equal(hasUsableYtDlpMetadata({ id: "Qx2KForKF9k", duration: 10198, formats: [{ format_id: "18" }] }), true);

  assert.equal(computeMovieSliceCandidateCount(2, 1799), 4);
  assert.equal(computeMovieSliceCandidateCount(3, 10198), 5);
  assert.equal(computeMovieSliceCandidateCount(6, 10198), 8);

  const botErr = buildYouTubeUrlError(
    "https://youtu.be/Qx2KForKF9k",
    "Sign in to confirm you're not a bot"
  );
  assert.match(botErr.message, /YOUTUBE_COOKIES/);

  const apSrc = fs.readFileSync(path.join(AUTOMATION_ROOT, "scripts", "autopilot.mjs"), "utf8");
  assert.match(apSrc, /if\s*\(\s*targetYoutubeUrl\s*\)\s*\{\s*throw\s+buildYouTubeUrlError\(targetYoutubeUrl,\s*clipScout\.lastError/);
});

test("Multi-language watch-first subtitle selector & slice cue builder handle English and Hindi/foreign movies cleanly", () => {
  assert.deepEqual(
    pickBestSubtitleLang({
      subtitles: { live_chat: [], hi: [{ ext: "vtt" }], "en-US": [{ ext: "vtt" }] },
    }),
    { lang: "en-US", isEnglish: true }
  );
  assert.deepEqual(
    pickBestSubtitleLang({
      subtitles: { live_chat: [], hi: [{ ext: "vtt" }] },
      automatic_captions: { hi: [{ ext: "vtt" }] },
    }),
    { lang: "hi", isEnglish: false }
  );

  const sliced = extractSliceSubtitleCues(
    [
      { startSec: 95, endSec: 99, text: "[संगीत]" },
      { startSec: 102, endSec: 106, text: "[संगीत] Speak up!" },
      { startSec: 102, endSec: 106, text: "Speak up!" },
      { startSec: 160, endSec: 165, text: "Outside slice" },
    ],
    100,
    150
  );
  assert.equal(sliced.length, 1);
  assert.equal(sliced[0].text, "Speak up!");
  assert.equal(sliced[0].startSec, 2);
  assert.equal(sliced[0].endSec, 6);

  const transcript = buildTranscriptFromTimedCues(sliced, 48);
  assert.equal(transcript.fullTranscript, "Speak up!");
  assert.equal(transcript.words.length, 2);
  assert.equal(transcript.words[0].text, "Speak");
  assert.equal(transcript.words[1].text, "up!");
  assert.ok(transcript.words[0].startMs >= 2000 && transcript.words[1].endMs <= 6200);
});

test("Cookie normalizer converts JSON/base64/CRLF cookies to Netscape and profiles include authenticated clients", () => {
  const crlfRaw = "\uFEFF.youtube.com\tTRUE\t/\tTRUE\t1893456000\tSAPISID\tdummy\r\n";
  const norm1 = normalizeNetscapeCookies(crlfRaw);
  assert.match(norm1.text, /^# Netscape HTTP Cookie File\n\.youtube\.com\tTRUE\t\/\tTRUE\t1893456000\tSAPISID\tdummy\n$/);
  assert.equal(norm1.entryCount, 1);
  assert.equal(norm1.hasYouTubeAuth, true);

  const jsonCookies = JSON.stringify([
    { domain: ".youtube.com", path: "/", secure: true, expirationDate: 1893456000.5, name: "__Secure-3PSID", value: "tok123" },
    { domain: ".youtube.com", path: "/", secure: false, expirationDate: 1893456000, name: "PREF", value: "tz=UTC" },
  ]);
  const norm2 = normalizeNetscapeCookies(jsonCookies);
  assert.equal(norm2.entryCount, 2);
  assert.equal(norm2.hasYouTubeAuth, true);
  assert.match(norm2.text, /\.youtube\.com\tTRUE\t\/\tTRUE\t1893456000\t__Secure-3PSID\ttok123/);

  const b64 = Buffer.from(norm1.text, "utf8").toString("base64");
  const norm3 = normalizeNetscapeCookies(b64);
  assert.equal(norm3.entryCount, 1);
  assert.equal(norm3.hasYouTubeAuth, true);

  const prevCookies = process.env.YOUTUBE_COOKIES;
  const prevIgnore = process.env.QAB_IGNORE_YT_COOKIES;
  const cookiePath = path.join(AUTOMATION_ROOT, ".yt-cookies.txt");
  try {
    process.env.YOUTUBE_COOKIES = norm1.text;
    delete process.env.QAB_IGNORE_YT_COOKIES;
    const profiles = getYtDlpClientProfiles("https://www.youtube.com/watch?v=-5VYaTepAQA");
    const labels = profiles.map((p) => p.label);
    assert.deepEqual(
      labels.slice(0, 5),
      ["cookies+default", "cookies+web_creator", "cookies+web", "cookies+tv", "cookies+mweb"]
    );
    assert.ok(labels.includes("android_vr-cookieless"));
    assert.ok(labels.includes("tv_simply-cookieless"));
    assert.equal(labels.includes("tv_simply-fallback"), false);

    // Watch-page HTML fallback must parse non-embeddable public movies cleanly even if oEmbed returns 401
    const sampleWatchHtml = `<html><head><title>Veer 2010 Movie - YouTube</title></head><body><script>var ytInitialPlayerResponse = {"playabilityStatus":{"status":"OK","playableInEmbed":false},"videoDetails":{"videoId":"1a3gljLf43Q","title":"Veer 2010 Full Movie","lengthSeconds":"9778","channelId":"UCxyz123","author":"Goldmines"}};</script></body></html>`;
    const wm = parseYouTubeWatchPageMeta(sampleWatchHtml, "1a3gljLf43Q");
    assert.equal(wm.title, "Veer 2010 Full Movie");
    assert.equal(wm.author, "Goldmines");
    assert.equal(wm.durationSec, 9778);
    assert.equal(wm.playableInEmbed, false);
    assert.equal(wm.playabilityStatus, "OK");

    const softBlockErr = buildYouTubeUrlError(
      "https://youtu.be/1a3gljLf43Q",
      "ERROR: [youtube] 1a3gljLf43Q: Video unavailable. This content isn't available."
    );
    assert.match(softBlockErr.message, /GitHub Actions cloud runners/i);

    const autopilotYml = fs.readFileSync(
      path.resolve(AUTOMATION_ROOT, "..", ".github", "workflows", "qab-autopilot.yml"),
      "utf8"
    );
    assert.match(autopilotYml, /bgutil-ytdlp-pot-provider/);
    assert.match(autopilotYml, /brainicism\/bgutil-ytdlp-pot-provider/);
  } finally {
    if (prevCookies === undefined) delete process.env.YOUTUBE_COOKIES;
    else process.env.YOUTUBE_COOKIES = prevCookies;
    if (prevIgnore === undefined) delete process.env.QAB_IGNORE_YT_COOKIES;
    else process.env.QAB_IGNORE_YT_COOKIES = prevIgnore;
    if (fs.existsSync(cookiePath)) fs.unlinkSync(cookiePath);
  }
});

test("Documentary title locking preserves explicit user titles and researcher parity avoids irrelevant Wikipedia hijacks", () => {
  assert.equal(isExplicitDocumentaryTitle("How Bitcoin Rewrote Global Finance"), true);
  assert.equal(isExplicitDocumentaryTitle("FTX: The Fall"), true);
  assert.equal(isExplicitDocumentaryTitle("Burna Boy"), false);
  assert.equal(isExplicitDocumentaryTitle("Bitcoin"), false);

  assert.equal(
    formatUserDocumentaryTitle("why silicon valley banks fail"),
    "Why Silicon Valley Banks Fail"
  );
  assert.equal(
    resolveDocumentaryTitle({
      topic: "How Bitcoin Rewrote Global Finance",
      llmTitle: "The Untold Story of Bitcoin",
      canonicalTitle: "Bitcoin",
      subjectType: "topic",
    }),
    "How Bitcoin Rewrote Global Finance"
  );
  assert.equal(
    resolveDocumentaryTitle({
      topic: "why silicon valley banks fail",
      llmTitle: "Inside the Mind of Banks",
      canonicalTitle: "Silicon Valley Bank",
      subjectType: "topic",
    }),
    "Why Silicon Valley Banks Fail"
  );
  const bareResolved = resolveDocumentaryTitle({
    topic: "Bitcoin",
    llmTitle: "The Untold Story of Bitcoin",
    canonicalTitle: "Bitcoin",
    subjectType: "topic",
  });
  assert.ok(!/untold story/i.test(bareResolved));

  const entityA = extractEntityQueryFromTitle("How Bitcoin Rewrote Global Finance");
  const entityB = apiExtractEntityQueryFromTitle("How Bitcoin Rewrote Global Finance");
  assert.equal(entityA, entityB);
  assert.match(entityA, /Bitcoin/i);

  assert.equal(isRelevantWikipediaMatch("Why Silicon Valley Banks Fail", "Silicon Valley Bank"), true);
  assert.equal(apiIsRelevantWikipediaMatch("Why Silicon Valley Banks Fail", "Silicon Valley Bank"), true);
  assert.equal(isRelevantWikipediaMatch("Why Silicon Valley Banks Fail", "List of banks in Mongolia"), false);
  assert.equal(apiIsRelevantWikipediaMatch("Why Silicon Valley Banks Fail", "List of banks in Mongolia"), false);
  assert.equal(isRelevantWikipediaMatch("How Bitcoin Rewrote Money", "Quantum chromodynamics"), false);
  assert.equal(apiIsRelevantWikipediaMatch("How Bitcoin Rewrote Money", "Quantum chromodynamics"), false);

  const cands = [
    { title: "Bitcoin", isDisambiguation: false },
    { title: "Bitcoin Cash", isDisambiguation: false },
  ];
  assert.equal(evaluateDisambiguationNeed("How Bitcoin Rewrote Global Finance", cands), false);
  assert.equal(apiEvaluateDisambiguationNeed("How Bitcoin Rewrote Global Finance", cands), false);
  assert.equal(
    evaluateDisambiguationNeed("How Bitcoin Rewrote Global Finance", [{ title: "Bitcoin (disambiguation)", isDisambiguation: true }]),
    true
  );

  const indexHtml = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "..", "docs", "index.html"), "utf8");
  assert.match(indexHtml, /id="docAutoPickChk"\s+type="checkbox"\s+checked/i);
});

test("Wan2.2 open-source integration exposes ZeroGPU & HF provider targets, aspect dims, and clean disable toggle", async () => {
  assert.ok(WAN22_ZEROGPU_SPACES.includes("zerogpu-aoti/wan2-2-fp8da-aoti-faster"));
  assert.ok(WAN22_ZEROGPU_SPACES.length >= 4);
  assert.ok(WAN22_PROVIDER_MODELS.includes("Wan-AI/Wan2.2-TI2V-5B"));
  assert.ok(WAN22_PROVIDER_MODELS.includes("Wan-AI/Wan2.2-T2V-A14B"));

  const dims169 = resolveWan22TargetDims("16:9");
  assert.deepEqual(dims169, { width: 1920, height: 1080, keyframeWidth: 1280, keyframeHeight: 720 });
  const dims916 = resolveWan22TargetDims("9:16");
  assert.deepEqual(dims916, { width: 1080, height: 1920, keyframeWidth: 768, keyframeHeight: 1344 });

  const docPrompt = buildWan22CinemaPrompt("Wall Street trading floor at dusk", { aspect: "16:9", style: "documentary" });
  assert.match(docPrompt, /16:9 35mm film framing/i);
  assert.match(docPrompt, /zero text, no watermarks/i);
  const newsPrompt = buildWan22CinemaPrompt("Breaking press briefing", { aspect: "9:16", style: "news" });
  assert.match(newsPrompt, /vertical 9:16 editorial composition/i);

  const prevDisable = process.env.ENABLE_WAN22;
  try {
    process.env.ENABLE_WAN22 = "false";
    const res1 = await generateWan22Video({
      prompt: "test shot",
      outMp4Path: path.join(AUTOMATION_ROOT, ".tmp-wan-disabled.mp4"),
    });
    assert.equal(res1, null);
    const res2 = await generateFreeAiVideo({
      prompt: "test documentary shot",
      outMp4Path: path.join(AUTOMATION_ROOT, ".tmp-wan-disabled2.mp4"),
    });
    assert.equal(res2, null);
  } finally {
    if (prevDisable === undefined) delete process.env.ENABLE_WAN22;
    else process.env.ENABLE_WAN22 = prevDisable;
  }
});

test("Documentary title entity extraction, strict Wikipedia matching, and robust LLM JSON parser prevent Kobe Bryant hijack", () => {
  // Exact regression for user's bug: "WHAT HAPPENED TO KOBE BRYANT?" -> "KOBE BRYANT", never 21 Savage album
  assert.equal(extractEntityQueryFromTitle("WHAT HAPPENED TO KOBE BRYANT?"), "KOBE BRYANT");
  assert.equal(apiExtractEntityQueryFromTitle("WHAT HAPPENED TO KOBE BRYANT?"), "KOBE BRYANT");

  assert.equal(extractEntityQueryFromTitle("Why Did Silicon Valley Bank Collapse?"), "Silicon Valley Bank");
  assert.equal(apiExtractEntityQueryFromTitle("Why Did Silicon Valley Bank Collapse?"), "Silicon Valley Bank");

  assert.equal(extractEntityQueryFromTitle("Where is Chris Tucker Now?"), "Chris Tucker");
  assert.equal(apiExtractEntityQueryFromTitle("Where is Chris Tucker Now?"), "Chris Tucker");

  assert.equal(isRelevantWikipediaMatch("WHAT HAPPENED TO KOBE BRYANT?", "What Happened to the Streets?"), false);
  assert.equal(apiIsRelevantWikipediaMatch("WHAT HAPPENED TO KOBE BRYANT?", "What Happened to the Streets?"), false);
  assert.equal(isRelevantWikipediaMatch("WHAT HAPPENED TO KOBE BRYANT?", "Kobe"), false);
  assert.equal(apiIsRelevantWikipediaMatch("WHAT HAPPENED TO KOBE BRYANT?", "Kobe"), false);
  assert.equal(isRelevantWikipediaMatch("WHAT HAPPENED TO KOBE BRYANT?", "Kobe Bryant"), true);
  assert.equal(apiIsRelevantWikipediaMatch("WHAT HAPPENED TO KOBE BRYANT?", "Kobe Bryant"), true);

  assert.equal(isRelevantWikipediaMatch("How Drake Took Over Hip Hop", "Take Care (album)"), false);
  assert.equal(apiIsRelevantWikipediaMatch("How Drake Took Over Hip Hop", "Take Care (album)"), false);
  assert.equal(isRelevantWikipediaMatch("How Drake Took Over Hip Hop", "Drake (musician)"), true);
  assert.equal(apiIsRelevantWikipediaMatch("How Drake Took Over Hip Hop", "Drake (musician)"), true);

  const wrappedQwen = `<think>Let me analyze the documentary title Kobe Bryant carefully.</think>
Here is the JSON output:
\`\`\`json
{"coreSubject":"Kobe Bryant","subjectType":"person","centralQuestion":"Investigating the life, career, and 2020 tragedy of Kobe Bryant."}
\`\`\``;
  const parsed = parseRobustLlmJson(wrappedQwen);
  assert.equal(parsed.coreSubject, "Kobe Bryant");
  assert.equal(parsed.subjectType, "person");
});

test("Multi-engine source legitimacy & cross-engine consensus verification match between researcher and Vercel API", () => {
  const ntsbLegit = scoreSourceLegitimacy({ url: "https://www.ntsb.gov/investigations/calabasas-2020" });
  const apiNtsbLegit = apiScoreSourceLegitimacy({ url: "https://www.ntsb.gov/investigations/calabasas-2020" });
  assert.deepEqual(ntsbLegit, apiNtsbLegit);
  assert.equal(ntsbLegit.tier, "tier-1-verified");
  assert.ok(ntsbLegit.score >= 90);

  const reutersLegit = scoreSourceLegitimacy({ url: "https://www.reuters.com/article/kobe-bryant-crash" });
  assert.equal(reutersLegit.tier, "tier-1-verified");
  assert.ok(reutersLegit.score >= 90);

  const gnEspn = scoreSourceLegitimacy({
    url: "https://news.google.com/rss/articles/CBMiexample",
    source: "ESPN",
    engine: "Google News · ESPN",
  });
  assert.equal(gnEspn.tier, "tier-1-verified");

  const usaToday = scoreSourceLegitimacy({ url: "https://www.usatoday.com/story/sports/nba/kobe" });
  assert.equal(usaToday.tier, "tier-2-reputable");

  const quoraSpam = scoreSourceLegitimacy({ url: "https://www.quora.com/What-happened-to-Kobe" });
  const xyzSpam = scoreSourceLegitimacy({ url: "https://randomclickbait.xyz/kobe-mp3" });
  assert.equal(quoraSpam.tier, "low-trust");
  assert.ok(quoraSpam.score <= 20);
  assert.equal(xyzSpam.tier, "low-trust");

  const rawItems = [
    {
      title: "NTSB final report details 2020 Calabasas helicopter crash that killed Kobe Bryant",
      url: "https://news.google.com/rss/articles/CBMi1",
      source: "Reuters",
      engine: "Google News · Reuters",
      snippet: "Investigators found spatial disorientation in heavy fog near Calabasas in January 2020.",
    },
    {
      title: "NTSB final report details 2020 Calabasas helicopter crash that killed Kobe Bryant",
      url: "https://www.reuters.com/world/us/ntsb-calabasas-helicopter-crash-2020-kobe-bryant/",
      source: "Reuters",
      engine: "DuckDuckGo Web",
      snippet: "Official 2020 NTSB findings into the Calabasas helicopter crash of NBA legend Kobe Bryant and daughter Gianna.",
    },
    {
      title: "What to know about Kobe Bryant 2020 helicopter crash investigation",
      url: "https://www.espn.com/nba/story/_/id/kobe-bryant-2020-helicopter-crash",
      source: "ESPN",
      engine: "Bing News · ESPN",
      snippet: "Kobe Bryant helicopter crash in Calabasas in 2020 reviewed in detail.",
    },
    {
      title: "Clickbait Kobe Bryant gossip MP3",
      url: "https://www.quora.com/unverified-rumor",
      source: "Quora",
      engine: "DuckDuckGo Web",
      snippet: "Random unverified rumor.",
    },
    {
      title: "Unrelated gardening tips for spring tomatoes",
      url: "https://randomunknownblog.org/gardening-tomatoes",
      source: "Blog",
      engine: "DuckDuckGo Web",
      snippet: "How to plant tomatoes in spring soil.",
    },
  ];

  const c1 = verifyWebConsensus(rawItems, { topic: "WHAT HAPPENED TO KOBE BRYANT?", coreSubject: "Kobe Bryant" });
  const c2 = apiVerifyWebConsensus(rawItems, { topic: "WHAT HAPPENED TO KOBE BRYANT?", coreSubject: "Kobe Bryant" });
  assert.deepEqual(c1, c2);

  // Spam and completely off-topic single-source outliers filtered out; duplicate Reuters cluster merged
  assert.equal(c1.rankedSources.length, 2);
  const top = c1.rankedSources[0];
  assert.equal(top.corroborationCount >= 2, true);
  assert.ok(top.enginesMatched.includes("Google News"));
  assert.ok(top.enginesMatched.includes("DuckDuckGo Web"));
  // Direct Reuters URL preferred over Google News wrapper when clustered
  assert.match(top.url, /^https:\/\/www\.reuters\.com\//);
  assert.ok(c1.commonFacts.some((f) => f.term === "2020"));
  assert.ok(c1.commonFacts.some((f) => f.term === "helicopter"));
  assert.ok(c1.commonFacts.some((f) => f.term === "calabasas"));
});

test("Speech normalizer distinguishes dates from quantities, strips research noise, and deduplicates documentary chapters", () => {
  assert.equal(speakYearNaturally(2020), "twenty twenty");
  assert.equal(speakYearNaturally(2000), "two thousand");
  assert.equal(speakYearNaturally(2008), "two thousand eight");
  assert.equal(speakYearNaturally(1996), "nineteen ninety-six");
  assert.equal(speakYearNaturally(1905), "nineteen oh-five");

  const spokenDateVsNumber = prepareNarrationForSpeech(
    "On Jan. 26, 2020, an NTSB team investigated a $100M fleet while 2,020 people watched 2020 miles away for $2020."
  );
  assert.match(spokenDateVsNumber, /January twenty-sixth, twenty twenty/);
  assert.match(spokenDateVsNumber, /\bN T S B\b/);
  assert.match(spokenDateVsNumber, /100 million dollars/);
  assert.match(spokenDateVsNumber, /2,020 people/);
  assert.match(spokenDateVsNumber, /2020 miles/);
  assert.match(spokenDateVsNumber, /2020 dollars/);

  const spokenRanges = prepareNarrationForSpeech(
    "From 1996-2016 in the NBA, Kobe led the 1990s draft class to 1st place in 2010."
  );
  assert.match(spokenRanges, /nineteen ninety-six to twenty sixteen/);
  assert.match(spokenRanges, /\bN B A\b/);
  assert.match(spokenRanges, /nineteen nineties/);
  assert.match(spokenRanges, /\bfirst\b/);
  assert.match(spokenRanges, /in twenty ten/);

  const dirty =
    "=== VERIFIED OPEN-WEB CONSENSUS ===\n[tier-1-verified | 2x | DuckDuckGo Web] NTSB investigators reviewed the 2020 crash [1] https://example.com/report — Verified sources: 5 across 4 engines.";
  const cleaned = sanitizeDocumentaryNarration(dirty, { maxChars: 240 });
  assert.ok(!/tier-1|===|https?:|\[1\]|Verified sources/i.test(cleaned));
  assert.match(cleaned, /NTSB investigators reviewed the 2020 crash/);

  const deduped = deduplicateDocumentaryChapters([
    {
      id: "ch-1",
      title: "Part 1",
      beats: [
        { id: "b1", narration: "Kobe Bryant entered the league straight out of high school in 1996." },
        { id: "b2", narration: "Kobe Bryant entered the league straight out of high school in 1996." },
      ],
    },
    {
      id: "ch-2",
      title: "Part 2",
      beats: [
        {
          id: "b3",
          narration:
            "Kobe Bryant entered the league straight out of high school in 1996. Later he won five NBA championships with the Lakers.",
        },
      ],
    },
  ]);
  assert.equal(deduped.length, 2);
  assert.equal(deduped[0].beats.length, 1);
  assert.equal(
    deduped[1].beats[0].narration,
    "Later he won five NBA championships with the Lakers."
  );
});

test("sync-state resetBranchToOriginMain and self-heal overwrite dirty local ops files cleanly instead of aborting checkout", () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "qab-sync-test-"));
  const runIn = (cwd, args) => {
    const r = spawnSync("git", args, { cwd, encoding: "utf8", windowsHide: true });
    return { ok: r.status === 0, stdout: (r.stdout || "").trim(), stderr: (r.stderr || "").trim() };
  };
  try {
    const bareDir = path.join(tmpRoot, "remote.git");
    const seedDir = path.join(tmpRoot, "seed");
    const localDir = path.join(tmpRoot, "local");
    const otherDir = path.join(tmpRoot, "other");
    fs.mkdirSync(bareDir);

    assert.equal(runIn(bareDir, ["init", "--bare", "-b", "main"]).ok, true);
    assert.equal(runIn(tmpRoot, ["clone", bareDir, seedDir]).ok, true);
    runIn(seedDir, ["config", "user.name", "test-bot"]);
    runIn(seedDir, ["config", "user.email", "test@example.com"]);
    runIn(seedDir, ["checkout", "-b", "main"]);
    fs.mkdirSync(path.join(seedDir, "_ops"), { recursive: true });
    fs.mkdirSync(path.join(seedDir, "_queue"), { recursive: true });
    fs.writeFileSync(path.join(seedDir, "_ops", "engine-status.json"), '{"state":"healthy"}\n');
    fs.writeFileSync(path.join(seedDir, "_queue", "news.json"), '{"stories":[]}\n');
    assert.equal(runIn(seedDir, ["add", "."]).ok, true);
    assert.equal(runIn(seedDir, ["commit", "-m", "init"]).ok, true);
    assert.equal(runIn(seedDir, ["push", "-u", "origin", "main"]).ok, true);

    assert.equal(runIn(tmpRoot, ["clone", "-b", "main", bareDir, localDir]).ok, true);
    assert.equal(runIn(tmpRoot, ["clone", "-b", "main", bareDir, otherDir]).ok, true);
    runIn(otherDir, ["config", "user.name", "other-bot"]);
    runIn(otherDir, ["config", "user.email", "other@example.com"]);
    fs.writeFileSync(path.join(otherDir, "_ops", "engine-status.json"), '{"state":"remote_update"}\n');
    fs.writeFileSync(path.join(otherDir, "_queue", "news.json"), '{"stories":[{"id":"remote1"}]}\n');
    assert.equal(runIn(otherDir, ["add", "."]).ok, true);
    assert.equal(runIn(otherDir, ["commit", "-m", "remote advance"]).ok, true);
    assert.equal(runIn(otherDir, ["push", "origin", "main"]).ok, true);

    // Dirty local ops/queue files on outdated local HEAD (exact CI failure scenario)
    fs.writeFileSync(path.join(localDir, "_ops", "engine-status.json"), '{"state":"local_dirty"}\n');
    fs.writeFileSync(path.join(localDir, "_queue", "news.json"), '{"stories":[{"id":"local1"}]}\n');
    runIn(localDir, ["fetch", "origin", "main"]);
    const rawCheckout = runIn(localDir, ["checkout", "-B", "main", "origin/main"]);
    assert.equal(rawCheckout.ok, false, "Reproduce CI bug: bare checkout -B fails on dirty tracked files");
    assert.match(rawCheckout.stderr, /overwritten by checkout/i);

    const fixedCheckout = resetBranchToOriginMain((args) => runIn(localDir, args));
    assert.equal(fixedCheckout.ok, true, `resetBranchToOriginMain should succeed: ${fixedCheckout.stderr}`);
    assert.equal(
      fs.readFileSync(path.join(localDir, "_ops", "engine-status.json"), "utf8").replace(/\r\n/g, "\n"),
      '{"state":"remote_update"}\n'
    );
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }

  const selfHealSrc = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "scripts", "self-heal.mjs"), "utf8");
  assert.match(selfHealSrc, /runGit\(\["checkout", "-f", "-B", "main", "origin\/main"\]\)/);
  assert.match(selfHealSrc, /runGit\(\["reset", "--hard", "HEAD"\]\)/);
});

test("Documentary cinema editing upgrade includes Cold Open, color LUTs, 6 camera moves, dual-layer cross-dissolves, and pure fades", () => {
  const qabDocSrc = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "src", "QabDocumentary.tsx"), "utf8");
  assert.match(qabDocSrc, /const COLD_OPEN_FRAMES = 105/);
  assert.match(qabDocSrc, /const TRANSITION_FRAMES = 12/);
  assert.match(qabDocSrc, /CinematicColdOpen/);
  assert.match(qabDocSrc, /quote-spotlight/);
  assert.match(qabDocSrc, /DM Serif Display/);
  assert.match(qabDocSrc, /JetBrains Mono/);
  assert.match(qabDocSrc, /getToneColorGrade/);
  assert.match(qabDocSrc, /getCameraTransform/);
  assert.match(qabDocSrc, /cues\[activeIdx - 1\]/);
  assert.match(qabDocSrc, /if \(active\.hasMusicSnippet\) return 0/);
  assert.match(qabDocSrc, /fade\(\)/, "Cinema cuts should preserve fade dissolves");
  assert.match(qabDocSrc, /pickCinemaTransitionPresentation/, "Cinema transitions should route through narrative-intent CinemaTransitions");

  const docScriptSrc = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "scripts", "documentary.mjs"), "utf8");
  assert.match(docScriptSrc, /const COLD_OPEN_FRAMES = 105/);
  assert.match(docScriptSrc, /const TRANSITION_FRAMES = 12/);
  assert.match(docScriptSrc, /heroImageSrc/);
});

test("Public-repo secret masking extracts derived multi-line/JSON/cookie secrets and redactSecrets scrubs OAuth & cookie patterns", () => {
  const sampleEnv = {
    GEMINI_API_KEY: "test_gemini_key_value_123",
    YOUTUBE_CLIENT_SECRET_JSON: JSON.stringify({
      installed: {
        client_id: "123456-fakeclient.apps.googleusercontent.com",
        client_secret: "GOCSPX-fakeOAuthClientSecret99",
      },
    }),
    YOUTUBE_TOKEN_JSON: JSON.stringify({
      access_token: "ya29.fakeAccessTokenValue987654321",
      refresh_token: "1//0dfakeRefreshTokenValue987654321",
    }),
    YOUTUBE_TOKEN_JSON_BACKUP: "not-valid-json{{{",
    YOUTUBE_COOKIES: [
      "# Netscape HTTP Cookie File",
      ".youtube.com\tTRUE\t/\tTRUE\t1893456000\tSAPISID\tsapisidSecretCookieVal123",
      JSON.stringify([{ name: "__Secure-3PSID", value: "jsonCookieSecretVal456" }]),
    ].join("\n"),
  };

  const collected = collectSecretValuesFromEnv(sampleEnv);
  const jsonCookieOnly = collectSecretValuesFromEnv({
    YOUTUBE_COOKIES: JSON.stringify([{ name: "__Secure-3PSID", value: "jsonCookieSecretVal456" }]),
  });
  assert.ok(collected.includes("test_gemini_key_value_123"));
  assert.ok(collected.includes("123456-fakeclient.apps.googleusercontent.com"));
  assert.ok(collected.includes("GOCSPX-fakeOAuthClientSecret99"));
  assert.ok(collected.includes("ya29.fakeAccessTokenValue987654321"));
  assert.ok(collected.includes("1//0dfakeRefreshTokenValue987654321"));
  assert.ok(collected.includes("sapisidSecretCookieVal123"));
  assert.ok(collected.includes("jsonCookieSecretVal456"));
  assert.ok(jsonCookieOnly.includes("jsonCookieSecretVal456"));

  const rawLog = [
    "pat=github_pat_fakeTokenValue1234567890",
    "secret=GOCSPX-fakeOAuthClientSecret99",
    "access=ya29.fakeAccessTokenValue987654321",
    "refresh=1//0dfakeRefreshTokenValue987654321",
    '{"refresh_token":"superSecretRefreshTokenVal"}',
    "Cookie: SAPISID=sapisidSecretCookieVal123; HSID=hsidSecretVal456",
  ].join("\n");

  const scrubbed = redactSecrets(rawLog);
  assert.equal(/fakeTokenValue|fakeOAuthClientSecret|fakeAccessToken|fakeRefreshToken|superSecretRefreshTokenVal|sapisidSecretCookieVal|hsidSecretVal/.test(scrubbed), false);
  assert.match(scrubbed, /\[REDACTED_GH_TOKEN\]/);
  assert.match(scrubbed, /\[REDACTED_OAUTH_SECRET\]/);
  assert.match(scrubbed, /\[REDACTED_OAUTH_TOKEN\]/);
  assert.match(scrubbed, /\[REDACTED_REFRESH_TOKEN\]/);
  assert.match(scrubbed, /SAPISID=\[REDACTED\]/);
});

test("Autopilot workflow scopes concurrency per video so parallel publishes never cancel each other and Studio matches news/pending tracks", () => {
  const yml = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "..", ".github", "workflows", "qab-autopilot.yml"), "utf8");
  assert.equal(/group:\s*qab-autopilot-state\b/.test(yml), false);
  assert.match(yml, /run-name:[\s\S]*inputs\.news_id/);
  assert.match(yml, /concurrency:[\s\S]*inputs\.news_id[\s\S]*inputs\.proposal_id[\s\S]*github\.run_id/);

  const appSrc = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "..", "docs", "app.js"), "utf8");
  assert.match(appSrc, /const matchKey = track\.proposalId \|\| track\.newsId \|\| track\.storyboardId/);
  assert.match(appSrc, /run\?\.status === "pending" \|\| run\?\.status === "waiting"/);
});

test("Deep social researcher classifies X/IG/TikTok/YouTube URLs identically across engine and Vercel API", () => {
  const cases = [
    ["https://www.tiktok.com/@creator/video/7401234567890", "tiktok", "@creator", true],
    ["https://www.instagram.com/reel/CxYZ12345/", "instagram", "", true],
    ["https://x.com/elonmusk/status/1899999999999999999", "x", "@elonmusk", true],
    ["https://youtu.be/dQw4w9WgXcQ", "youtube", "", true],
  ];
  for (const [url, plat, handle, isVid] of cases) {
    const a = classifySocialUrl(url);
    const b = apiClassifySocialUrl(url);
    assert.deepEqual(a, b);
    assert.equal(a.platform, plat);
    assert.equal(a.handle, handle);
    assert.equal(a.isVideoCandidate, isVid);
  }

  const queriesA = buildSocialSearchQueries("Nvidia Rise", {
    subjectName: "Jensen Huang",
    verifiedSocials: [{ platform: "x", handle: "@nvidia" }],
  });
  const queriesB = apiBuildSocialSearchQueries("Nvidia Rise", {
    subjectName: "Jensen Huang",
    verifiedSocials: [{ platform: "x", handle: "@nvidia" }],
  });
  assert.deepEqual(queriesA, queriesB);
  assert.ok(queriesA.some((q) => q.platform === "tiktok" && q.query.includes("site:tiktok.com")));
  assert.ok(queriesA.some((q) => q.platform === "instagram" && q.query.includes("site:instagram.com")));
  assert.ok(queriesA.some((q) => q.platform === "x" && q.query.includes("site:x.com/nvidia/status")));
  assert.ok(queriesA.some((q) => q.platform === "youtube" && q.query.includes("site:youtube.com/watch")));
});

test("Script-to-Video planner preserves user narration verbatim, parses social links, and UI/API wire new sections", () => {
  const sampleScript = [
    "# The Spark",
    "Back in 2012, three engineers inside a tiny garage built a prototype that handled $400 million in trades overnight.",
    "",
    "# The Breakout",
    "By 2021, Elon Musk and institutional desks were watching Nvidia chips overtake traditional data centers.",
  ].join("\n");

  const chA = splitScriptIntoChaptersAndBeats(sampleScript, "How One Prototype Changed Trading", {
    videoFormat: "video-essay",
  });
  const chB = apiSplitScriptIntoChaptersAndBeats(sampleScript, "How One Prototype Changed Trading", {
    videoFormat: "video-essay",
  });
  assert.deepEqual(chA, chB);
  assert.equal(chA.length, 2);
  assert.equal(chA[0].title, "The Spark");
  assert.match(chA[0].beats[0].narration, /\$400 million in trades overnight/);
  assert.match(chA[1].beats[0].narration, /Elon Musk and institutional desks/);

  const flatBeats = chA.flatMap((c) => c.beats);
  const queriesA = extractScriptSearchQueries("How One Prototype Changed Trading", flatBeats);
  const queriesB = apiExtractScriptSearchQueries("How One Prototype Changed Trading", flatBeats);
  assert.deepEqual(queriesA, queriesB);
  assert.ok(queriesA.length >= 2);

  const urlList = "https://x.com/nvidia/status/1234567890\nhttps://www.tiktok.com/@tech/video/9876543210";
  assert.deepEqual(parseUserMediaUrls(urlList), apiParseUserMediaUrls(urlList));
  assert.equal(parseUserMediaUrls(urlList).length, 2);

  assert.deepEqual(estimateScriptRuntimeMinutes(sampleScript), apiEstimateScriptRuntimeMinutes(sampleScript));

  const portraitFilter = buildAspectSafeNormalizeFilter(1080, 1920);
  assert.equal(portraitFilter.isComplex, true);
  assert.match(portraitFilter.filter, /scale=320:180/);
  assert.match(portraitFilter.filter, /boxblur=6:2/);
  assert.match(portraitFilter.filter, /overlay=\(W-w\)\/2:\(H-h\)\/2/);

  const landscapeFilter = buildAspectSafeNormalizeFilter(1920, 1080);
  assert.equal(landscapeFilter.isComplex, false);
  assert.match(landscapeFilter.filter, /crop=1920:1080/);

  const docApiSrc = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "..", "docs", "api", "documentary.js"), "utf8");
  assert.match(docApiSrc, /actionMode === "script-to-video"/);

  const indexHtml = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "..", "docs", "index.html"), "utf8");
  assert.match(indexHtml, /id="ytModeScriptBtn"/);
  assert.match(indexHtml, /id="scriptBodyInput"/);
  assert.match(indexHtml, /id="docSocialFindingsList"/);
  assert.match(indexHtml, /YouTube Videos Studio/);
});

test("Run #251 timeout regression: micro-beats coalesce verbatim, feTurbulence is removed, JPEG render preset enabled, and workflow timeout=90m", () => {
  // 10 consecutive short 1-sentence lines (exact pattern that exploded doc_mxopyif2_0a44 to 67 beats)
  const shortParas = Array.from(
    { length: 10 },
    (_, i) => `Sentence number ${i + 1} explains one quick milestone inside the Meta empire story.`
  );
  const mergedA = coalesceShortParagraphs(shortParas, { minWordsPerBeat: 34, maxWordsPerBeat: 65 });
  const mergedB = apiCoalesceShortParagraphs(shortParas, { minWordsPerBeat: 34, maxWordsPerBeat: 65 });
  assert.deepEqual(mergedA, mergedB);
  assert.ok(mergedA.length >= 2 && mergedA.length <= 4);
  assert.equal(mergedA.join(" "), shortParas.join(" "));

  const compactScript = ["# Part 1", ...shortParas].join("\n\n");
  const chs = splitScriptIntoChaptersAndBeats(compactScript, "Meta Test");
  const totalBeats = chs.reduce((acc, c) => acc + c.beats.length, 0);
  assert.ok(totalBeats >= 2 && totalBeats <= 4);
  assert.ok(chs.flatMap((c) => c.beats).map((b) => b.narration).join(" ").includes("Sentence number 10"));

  // Compacting an already-saved 67-micro-beat documentary preserves every beat's narration
  const tinyChapters = Array.from({ length: 6 }, (_, c) => ({
    id: `ch-${c + 1}`,
    title: `Chapter ${c + 1}`,
    beats: Array.from({ length: 11 }, (__, b) => ({
      id: `ch-${c + 1}-b${b + 1}`,
      layout: "cinema-broll",
      narration: `Quick line ${c + 1}-${b + 1} with about ten words in it right here.`,
      visualQuery: "Mark Zuckerberg Meta",
    })),
  }));
  const compacted = coalesceDocumentaryChapters(tinyChapters);
  const compactCount = compacted.reduce((acc, c) => acc + c.beats.length, 0);
  assert.ok(compactCount <= 24, `Expected <= 24 compacted beats (down from 66), got ${compactCount}`);
  assert.match(compacted[0].beats[0].narration, /Quick line 1-1.*Quick line 1-2/);

  const tsxSrc = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "src", "QabDocumentary.tsx"), "utf8");
  assert.equal(/feTurbulence/.test(tsxSrc), false, "CPU SVG feTurbulence filter should stay removed");
  assert.match(tsxSrc, /Math\.min\(21600,/);

  const docSrc = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "scripts", "documentary.mjs"), "utf8");
  assert.match(docSrc, /imageFormat:\s*"jpeg"/);
  assert.match(docSrc, /x264Preset:\s*"veryfast"/);
  assert.match(docSrc, /coalesceDocumentaryChapters/);
  assert.match(docSrc, /item\.isVideoCandidate === false/);

  const ymlSrc = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "..", ".github", "workflows", "qab-autopilot.yml"), "utf8");
  assert.match(ymlSrc, /timeout-minutes:\s*90/);
});

test("Checkpoint pause/resume lifecycle, yt-dlp separate --js-runtimes, runCommand timeoutMs, YouTube circuit breaker, and workflow caching work cleanly", async () => {
  const ytArgs = getYtDlpCommonArgs();
  assert.equal(ytArgs.includes("deno,node"), false, "Must pass separate --js-runtimes flags instead of 'deno,node'");
  assert.ok(ytArgs.includes("node"));
  assert.equal(isNonRetryableProfileError("ERROR: Video unavailable. This content isn't available."), true);
  assert.equal(isNonRetryableProfileError("HTTP Error 429: Too Many Requests"), true);
  assert.equal(isNonRetryableProfileError("The provided YouTube account cookies are no longer valid"), true);
  assert.equal(isNonRetryableProfileError("Generic temporary network reset"), false);

  await assert.rejects(
    () => runCommand(process.execPath, ["-e", "setTimeout(() => {}, 5000)"], { timeoutMs: 180, capture: true }),
    /timed out/i
  );

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "qab-ckpt-"));
  try {
    const ckptFile = path.join(tmpDir, "checkpoints.json");
    const assetBase = path.join(tmpDir, "assets");
    const sampleSrc = path.join(tmpDir, "sample-thumb.jpg");
    fs.writeFileSync(sampleSrc, Buffer.alloc(512, 7));

    markStageCompleted("doc_test_1", "research", { docMeta: { youtubeTitle: "Test" } }, ckptFile);
    saveCheckpointArtifact("doc_test_1", "thumbnail", sampleSrc, "thumb.jpg", assetBase);
    markStageCompleted("doc_test_1", "thumbnail", {}, ckptFile);
    pauseJobAtStage("doc_test_1", "media", "YouTube HTTP 429 on clip", { title: "Test" }, ckptFile);

    const paused = getJobCheckpoint("doc_test_1", ckptFile);
    assert.equal(paused.status, "PAUSED");
    assert.equal(paused.pausedStage, "media");
    assert.deepEqual(paused.completedStages, ["research", "thumbnail"]);
    assert.equal(getNextResumeStage(paused), "media");

    const restoredThumb = path.join(tmpDir, "out", "thumb.jpg");
    assert.equal(restoreCheckpointArtifact("doc_test_1", "thumbnail", "thumb.jpg", restoredThumb, assetBase), true);
    assert.equal(fs.existsSync(restoredThumb), true);

    completeJobCheckpoint("doc_test_1", { youtubeUrl: "https://youtu.be/abc" }, ckptFile);
    const completed = getJobCheckpoint("doc_test_1", ckptFile);
    assert.equal(completed.status, "COMPLETED");
    assert.deepEqual(completed.completedStages, PIPELINE_STAGES);

    const merged = mergeCheckpointsDb(
      {},
      { jobs: { a: { jobId: "a", status: "PAUSED", completedStages: ["research", "thumbnail"], updatedAt: "2026-12-15T10:00:00Z" } } },
      { jobs: { a: { jobId: "a", status: "IN_PROGRESS", completedStages: ["research"], updatedAt: "2026-12-15T09:00:00Z" } } }
    );
    assert.deepEqual(merged.jobs.a.completedStages, ["research", "thumbnail"]);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  const docSrc = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "scripts", "documentary.mjs"), "utf8");
  assert.match(docSrc, /ytCircuitOpen/);
  assert.match(docSrc, /harvestBudgetMs/);
  assert.match(docSrc, /pauseJobAtStage/);
  assert.match(docSrc, /restoreCheckpointArtifact/);

  const ymlSrc = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "..", ".github", "workflows", "qab-autopilot.yml"), "utf8");
  assert.match(ymlSrc, /actions\/cache\/restore@v4[\s\S]*automation\/\.checkpoints/);
  assert.match(ymlSrc, /actions\/cache\/save@v4[\s\S]*automation\/\.checkpoints/);

  const ghApiSrc = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "..", "docs", "api", "github.js"), "utf8");
  assert.match(ghApiSrc, /\/contents\/_ops\/checkpoints\.json/);

  const appSrc = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "..", "docs", "app.js"), "utf8");
  assert.match(appSrc, /handleResumeDocumentary/);
  assert.match(appSrc, /Refresh &amp; Resume/);
});

test("Gemini/Vision hang guards, HF 402 circuit breaker, cookie profile ordering, and FFmpeg/TTS timeouts are enforced", async () => {
  const fastVal = await withTimeout(Promise.resolve("ok"), 500, "FastOp");
  assert.equal(fastVal, "ok");
  await assert.rejects(
    () => withTimeout(new Promise(() => {}), 80, "HangingGemini"),
    /HangingGemini timed out/i
  );

  const mixedProfiles = [
    { label: "default-cookieless", args: [] },
    { label: "cookies+default", args: ["--cookies", "c.txt"] },
    { label: "cookies+android", args: ["--cookies", "c.txt"] },
  ];
  const orderedWithCookies = orderYtProfilesForNewsClip(mixedProfiles);
  assert.equal(orderedWithCookies[0].label, "cookies+default");
  assert.equal(orderedWithCookies[1].label, "cookies+android");
  assert.equal(orderedWithCookies[2].label, "default-cookieless");

  const cookielessOnly = orderYtProfilesForNewsClip([
    { label: "ios-cookieless", args: [] },
    { label: "default-cookieless", args: [] },
  ]);
  assert.equal(cookielessOnly[0].label, "default-cookieless");

  const scoutSrc = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "scripts", "scout.mjs"), "utf8");
  assert.match(scoutSrc, /profile\.label\.startsWith\("cookies\+"\)\s*&&\s*\/cookies are no longer valid/);

  const freeLlmSrc = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "scripts", "lib", "free-llm.mjs"), "utf8");
  assert.match(freeLlmSrc, /hfCreditsExhausted = true/);
  assert.match(freeLlmSrc, /res\.status === 402/);
  assert.match(freeLlmSrc, /withTimeout\(\s*ai\.models\.generateContent/);

  const geminiSrc = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "scripts", "lib", "gemini.mjs"), "utf8");
  assert.match(geminiSrc, /AbortController/);
  assert.match(geminiSrc, /ctrl\.signal/);

  const visSrc = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "scripts", "lib", "vision-verify.mjs"), "utf8");
  assert.match(visSrc, /timeoutMs:\s*12_000/);
  assert.match(visSrc, /withTimeout\(/);

  const envSrc = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "scripts", "lib", "env.mjs"), "utf8");
  assert.match(envSrc, /probeMedia[\s\S]*timeoutMs:\s*15_000/);

  const ttsSrc = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "scripts", "lib", "tts.mjs"), "utf8");
  assert.match(ttsSrc, /edgeTtsCmd,\s*args,\s*\{\s*timeoutMs:\s*35_000\s*\}/);

  const docSrc = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "scripts", "documentary.mjs"), "utf8");
  assert.match(docSrc, /normalizeClipTo1080p[\s\S]*timeoutMs:\s*45_000/);
  assert.match(docSrc, /tryWriteCustomThumbnail[\s\S]*timeoutMs:\s*20_000/);
});

test("Open-source video/editing/audio/cutout/STT stack (LTX-Video, PySceneDetect, Faster-Whisper, BiRefNet, ACE-Step) and Studio UI integrate cleanly", async () => {
  assert.ok(LTX_ZEROGPU_SPACES.includes("Lightricks/ltx-video-distilled"));
  const skipped = await generateWan22Video({
    prompt: "Cinematic establishing shot",
    outMp4Path: path.join(os.tmpdir(), "unused-off.mp4"),
    engine: "off",
  });
  assert.equal(skipped, null);

  assert.equal(DEFAULT_REMBG_MODELS[0], "birefnet-general-lite");
  assert.ok(DEFAULT_REMBG_MODELS.includes("u2net_human_seg"));

  assert.equal(await detectSmartEditorialStartSec("", 15), 0);
  assert.deepEqual(await trimAudioSilenceEdges("", ""), { ok: false, path: null });
  assert.equal(await transcribeWithFasterWhisper(""), null);

  assert.ok(ACE_STEP_SPACES.includes("ACE-Step/ACE-Step"));
  const techPrompt = buildDocumentaryScorePrompt({ topic: "Meta", tone: "tech-empire", isMusician: false });
  assert.match(techPrompt, /no vocals/i);
  assert.equal(await generateAceStepScore({ prompt: "", outMp3Path: "" }), null);

  const hfPy = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "scripts", "py", "hf_studio.py"), "utf8");
  assert.match(hfPy, /generate_ltx_video/);
  assert.match(hfPy, /generate_acestep_music/);
  assert.match(hfPy, /--engine/);

  const smartPy = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "scripts", "py", "smart_editor.py"), "utf8");
  assert.match(smartPy, /AdaptiveDetector/);

  const fwPy = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "scripts", "py", "faster_whisper_stt.py"), "utf8");
  assert.match(fwPy, /WhisperModel/);

  const docSrc = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "scripts", "documentary.mjs"), "utf8");
  assert.match(docSrc, /detectSmartEditorialStartSec/);
  assert.match(docSrc, /generateAceStepScore/);
  assert.match(docSrc, /queuedDoc\?\.engineConfig/);

  const indexHtml = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "..", "docs", "index.html"), "utf8");
  assert.match(indexHtml, /id="homeHeroWrap"/);
  assert.match(indexHtml, /id="homeOpenStackCard"/);
  assert.match(indexHtml, /id="docEngineConfigPanel"/);
  assert.match(indexHtml, /id="docAiVideoEngineSelect"/);

  const appJs = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "..", "docs", "app.js"), "utf8");
  assert.match(appJs, /d\.engineConfig\s*=/);
  assert.match(appJs, /docMusicEngineSelect/);

  const yml = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "..", ".github", "workflows", "qab-autopilot.yml"), "utf8");
  assert.match(yml, /scenedetect\[opencv\]/);
  assert.match(yml, /faster-whisper/);
});

test("Wisdom & Monochrome Studio, Pinterest extractor, countdown advice, and 7-tier Free AI failover chain work cleanly", () => {
  const chain = getFreeLlmProviderChain();
  assert.equal(chain.length, 7);
  assert.equal(chain[0].id, "groq");
  assert.equal(chain[6].id, "pollinations");

  resetProviderCooldowns();
  assert.equal(isProviderCoolingDown("groq"), false);
  markProviderCooldown("groq", 429, 5000);
  assert.equal(isProviderCoolingDown("groq"), true);
  resetProviderCooldowns();
  assert.equal(isProviderCoolingDown("groq"), false);

  const healSrc = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "scripts", "self-heal.mjs"), "utf8");
  assert.match(healSrc, /pollinations\.ai\/openai/);
  assert.match(healSrc, /cerebras\.ai/);

  assert.ok(WISDOM_VIBES.some((v) => v.id === "stoic"));
  assert.ok(WISDOM_VIBES.some((v) => v.id === "musicians"));

  assert.equal(adviseWisdomFormat(38).recommendedMode, "short");
  assert.equal(/black\s*&?\s*white|monochrome/i.test(adviseWisdomFormat(38).detail), false);
  assert.deepEqual(adviseWisdomFormat(38), apiAdviseWisdomFormat(38));
  assert.equal(adviseWisdomFormat(210).recommendedMode, "choice");
  assert.equal(adviseWisdomFormat(210).maxLongSec, 420);
  assert.equal(adviseWisdomFormat(600).recommendedMode, "long");
  assert.deepEqual(adviseWisdomFormat(210), apiAdviseWisdomFormat(210));

  const samplePinHtml = `
    <html><head>
      <meta property="og:title" content="Tyler the Creator life advice | Pinterest">
      <meta property="og:image" content="https://i.pinimg.com/736x/aa/bb/cc/sample.jpg">
    </head><body>
      {"url":"https:\\/\\/v1.pinimg.com\\/videos\\/iht\\/expMp4\\/63\\/17\\/c3\\/sample_720w.mp4"}
    </body></html>
  `;
  const pinA = extractPinterestMediaFromHtml(samplePinHtml, "https://www.pinterest.com/pin/485403666110786504/sent/");
  const pinB = apiExtractPinterestMediaFromHtml(samplePinHtml, "https://www.pinterest.com/pin/485403666110786504/sent/");
  assert.deepEqual(pinA, pinB);
  assert.equal(pinA.hasVideo, true);
  assert.equal(pinA.pinId, "485403666110786504");
  assert.equal(pinA.speaker, "Tyler the Creator");
  assert.match(pinA.directVideoUrl, /v1\.pinimg\.com\/videos\/.*sample_720w\.mp4/);
  assert.equal(pinA.hlsVideoUrl, "");

  const spec916 = buildWisdomClarityFilterSpec("9:16");
  const spec169 = buildWisdomClarityFilterSpec("16:9");
  assert.equal(/format=gray/i.test(spec916), false, "9:16 Wisdom filter must keep original color");
  assert.equal(/format=gray/i.test(spec169), false, "16:9 Wisdom filter must keep original color");
  assert.match(spec916, /1080:1920[\s\S]*lanczos[\s\S]*hqdn3d[\s\S]*unsharp[\s\S]*yuv420p[\s\S]*\[vout\]/);
  assert.match(spec169, /1920:1080[\s\S]*lanczos[\s\S]*hqdn3d[\s\S]*unsharp[\s\S]*yuv420p[\s\S]*\[vout\]/);

  const mergedWis = mergeWisdomDb(
    { items: [] },
    { items: [{ id: "w1", title: "Pin 1", updatedAt: "2026-12-15T12:00:00Z" }] },
    { items: [{ id: "w2", title: "Pin 2", updatedAt: "2026-12-15T11:00:00Z" }] }
  );
  assert.equal(mergedWis.items.length, 2);

  const ghApiSrc = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "..", "docs", "api", "github.js"), "utf8");
  assert.match(ghApiSrc, /\/contents\/_queue\/wisdom\.json/);

  const indexHtml = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "..", "docs", "index.html"), "utf8");
  assert.match(indexHtml, /id="page-wisdom"/);
  assert.match(indexHtml, /id="wisdomUrlInput"/);
  assert.match(indexHtml, /id="wisdomCompileBar"/);
  assert.match(indexHtml, /id="aiFailoverCard"/);

  const rootTsx = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "src", "Root.tsx"), "utf8");
  assert.match(rootTsx, /id="QabWisdomShort"/);
  assert.match(rootTsx, /id="QabWisdomLong"/);
  assert.match(rootTsx, /id="QabWisdomThumb"/);

  const yml = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "..", ".github", "workflows", "qab-autopilot.yml"), "utf8");
  assert.match(yml, /scout-wisdom/);
  assert.match(yml, /publish-wisdom/);
  assert.match(yml, /wisdom_config:/);

  const wisSrc = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "scripts", "wisdom.mjs"), "utf8");
  assert.match(wisSrc, /authStatus\.ready/);
  assert.equal(/auth\?\.ok/.test(wisSrc), false, "Must check authStatus.ready instead of auth?.ok");
  assert.match(wisSrc, /uploadShortToYouTube\(\{[\s\S]*candidate:/);
  assert.match(wisSrc, /WISDOM:FAILOVER/);
  assert.equal(/buildUniformTimedWords/.test(wisSrc), false, "Must never burn fake title captions using buildUniformTimedWords");
  assert.match(wisSrc, /measureAudioVolume\(videoPath\)/);
  assert.match(wisSrc, /WISDOM:VERIFY/);
  assert.match(wisSrc, /await fetch\(targetUrl/);

  const scoutSrc = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "scripts", "scout.mjs"), "utf8");
  assert.match(scoutSrc, /includeAudio\s*=\s*Boolean\(resolvedOpts\.includeAudio\)/);
  assert.match(scoutSrc, /\+bestaudio/);

  const wisdomTsx = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "src", "QabWisdom.tsx"), "utf8");
  assert.match(wisdomTsx, /<OffthreadVideo[\s\S]*?muted[\s\S]*?\/>[\s\S]*?<Audio\s+src=\{src\}\s+startFrom=\{startFrom\}\s+volume=\{1(?:\.0)?\}/);
  assert.equal(/grayscale\(100%\)/i.test(wisdomTsx), false, "QabWisdom must never force grayscale");

  const wisdomThumbTsx = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "src", "QabWisdomThumb.tsx"), "utf8");
  assert.equal(/grayscale\(100%\)/i.test(wisdomThumbTsx), false, "QabWisdomThumb must stay full color");
  assert.match(wisdomThumbTsx, /export function computeWisdomThumbTitleSize/);
  assert.match(wisdomThumbTsx, /export function splitWisdomThumbTitle/);
  assert.match(wisdomThumbTsx, /speakerCutoutSrc/);
  assert.match(wisdomThumbTsx, /fullTitle/);

  assert.match(wisSrc, /removeBackgroundToPng/);
  assert.match(wisSrc, /extractBestSpeakerPortrait/);
  assert.match(wisSrc, /fullTitle:\s*finalTitle/);
  assert.match(wisSrc, /speakerCutoutSrc:\s*leadCutoutRel/);
  assert.ok(
    pickBestFrameScore({ yAvg: 120, fileBytes: 95000 }) > pickBestFrameScore({ yAvg: 12, fileBytes: 18000 }) + 40
  );

  const stylesCss = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "..", "docs", "styles.css"), "utf8");
  const wisCssBlock = stylesCss.slice(stylesCss.indexOf(".wisdom-thumb-wrap"), stylesCss.indexOf(".wisdom-thumb-fallback"));
  assert.equal(/grayscale\(100%\)/i.test(wisCssBlock), false, "Studio preview thumbnails must stay full color");

  const deepSpeech = evaluateWisdomMessageDepth({
    transcript:
      "Every setback teaches patience and discipline when nobody watches. If you protect your focus, learn from failure, and stay consistent every day, your character builds a future you respect.",
    durationSec: 36,
  });
  assert.equal(deepSpeech.isSubstantive, true);
  assert.ok(deepSpeech.score >= 60);

  const shallowSaying = evaluateWisdomMessageDepth({
    transcript: "Yo what is up guys look",
    durationSec: 8,
  });
  assert.equal(shallowSaying.isSubstantive, false);

  const strongSpeechCand = { title: "Denzel Washington Powerful Life Lessons Speech", speaker: "Denzel Washington", durationSec: 52 };
  const shallowMemeCand = { title: "Funny rappers pictures meme", speaker: "Speaker", durationSec: 12 };
  assert.equal(scoreWisdomCandidateRelevance(strongSpeechCand), apiScoreWisdomCandidateRelevance(strongSpeechCand));
  assert.equal(scoreWisdomCandidateRelevance(shallowMemeCand), apiScoreWisdomCandidateRelevance(shallowMemeCand));
  assert.ok(scoreWisdomCandidateRelevance(strongSpeechCand) > scoreWisdomCandidateRelevance(shallowMemeCand) + 30);

  assert.equal(isJunkSourceTitle("Funny rappers pictures"), true);
  assert.equal(isJunkSourceTitle("The weekendnd videos aesthetic"), true);
  assert.equal(isJunkSourceTitle("Denzel Washington Graduation Speech"), false);

  const derived = deriveTitleAndQuoteFromTranscript({
    transcript: "When nobody claps for you keep building in silence until your work speaks for itself",
    speaker: "Speaker",
    sourceTitle: "Funny rappers pictures",
    isCountdown: false,
    itemCount: 1,
  });
  assert.equal(/funny rappers pictures/i.test(derived.youtubeTitle), false);
  assert.equal(/funny rappers pictures/i.test(derived.thumbQuote), false);
  assert.match(derived.youtubeTitle, /nobody claps|building in silence/i);
  assert.match(derived.thumbQuote, /nobody claps|building in silence/i);

  const wisScoutSrc = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "scripts", "lib", "wisdom-scout.mjs"), "utf8");
  assert.match(wisScoutSrc, /PINTEREST_WISDOM_SEEDS/);
  assert.match(wisScoutSrc, /hlsVideoUrl/);

  // Permanent posted-video deduplication + non-redirecting background publish UX
  assert.equal(normalizeWisdomUrlKey("https://youtu.be/AbC_123?si=xyz"), "https://www.youtube.com/watch?v=abc_123");
  assert.equal(
    normalizeWisdomUrlKey("https://youtube.com/shorts/AbC_123/"),
    "https://www.youtube.com/watch?v=abc_123"
  );
  assert.equal(
    normalizeWisdomUrlKey("https://www.pinterest.com/pin/485403666110786504/sent/?invite_code=abc"),
    "https://www.pinterest.com/pin/485403666110786504"
  );
  assert.equal(
    normalizeWisdomUrlKey("https://youtu.be/AbC_123"),
    apiNormalizeWisdomUrlKey("https://youtu.be/AbC_123")
  );

  const mergedWithPub = mergeWisdomDb(
    { items: [], publishedUrls: ["https://www.pinterest.com/pin/111/"] },
    { items: [{ id: "w_loc", status: "PUBLISHED", sourceUrl: "https://youtu.be/XYZ_987", updatedAt: "2026-12-15T12:00:00Z" }] },
    { items: [{ id: "w_rem", status: "READY", sourceUrl: "https://www.dailymotion.com/video/x90te7k", updatedAt: "2026-12-15T12:05:00Z" }] }
  );
  assert.ok(mergedWithPub.publishedUrls.includes("https://www.pinterest.com/pin/111"));
  assert.ok(mergedWithPub.publishedUrls.includes("https://www.youtube.com/watch?v=xyz_987"));

  assert.match(indexHtml, /id="wisdomQueueAlert"/);
  assert.match(indexHtml, /id="wisdomQueueAlertText"/);

  const appJsSrc = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "..", "docs", "app.js"), "utf8");
  const singlePubStart = appJsSrc.indexOf("async function handlePublishWisdomSingle");
  const compilePubStart = appJsSrc.indexOf("async function handleCompileWisdomCountdown");
  const singlePubBody = appJsSrc.slice(singlePubStart, compilePubStart);
  const compilePubBody = appJsSrc.slice(compilePubStart, appJsSrc.indexOf("async function handleCloudScoutWisdom"));
  assert.equal(/\bnavigateTo\("tracker"\)\s*;/.test(singlePubBody), false, "Single Wisdom publish must keep user in Wisdom");
  assert.equal(/\bnavigateTo\("tracker"\)\s*;/.test(compilePubBody), false, "Countdown publish must keep user in Wisdom");
  assert.match(appJsSrc, /renderWisdomQueueAlert/);
  assert.match(appJsSrc, /getWisdomPublishedUrlSet/);
});

test("director visual styles, Shotcraft recipes, trending 3-5m factory, and 5-pillar UI", () => {
  // 1. Director style library & auto-rotation
  assert.ok(DIRECTOR_STYLE_IDS.length >= 6);
  for (const id of DIRECTOR_STYLE_IDS) {
    const p = DIRECTOR_VISUAL_STYLES[id];
    assert.equal(p.id, id);
    assert.ok(p.label && p.accentHex && Array.isArray(p.recipeCycle) && p.recipeCycle.length > 0);
  }
  assert.equal(getDirectorStylePreset("unknown-style").id, "cinematic-hybrid");
  assert.equal(pickBestDirectorStyle({ topic: "Nvidia AI Chip War", category: "tech" }), "tech-blueprint");
  assert.notEqual(
    pickBestDirectorStyle({ topic: "Nvidia AI Chip War", category: "tech", lastUsedStyle: "tech-blueprint" }),
    "tech-blueprint"
  );
  assert.equal(pickBestDirectorStyle({ topic: "Inside the FTX Fraud Collapse", category: "business" }), "noir-chronicle");

  // 2. Stat extraction & Shotcraft recipe assignment
  const stat1 = extractBeatStatMetric("The startup lost $4.2 billion in less than two weeks.");
  assert.equal(stat1?.statValue, "$4.2B");
  const stat2 = extractBeatStatMetric("Adoption surged 340% among creators worldwide.");
  assert.equal(stat2?.statValue, "340%");

  const styledBeats = assignShotcraftRecipesToBeats(
    [
      { id: "b1", layout: "narrative-flow", narration: "Revenue hit $8.5 billion in 2025.", chapterIndex: 1, chapterTitle: "Scale" },
      { id: "b2", layout: "black-breath", narration: "Pause here.", chapterIndex: 1, chapterTitle: "Pause" },
      { id: "b3", layout: "cinema-broll", narration: "Global supply chains shifted rapidly after the announcement.", chapterIndex: 2, chapterTitle: "Shift" },
      { id: "b4", layout: "timeline-arc", narration: "From launch to global scale.", chapterIndex: 2, chapterTitle: "Arc", timelineNodes: [{ year: "2020", label: "Start" }, { year: "2025", label: "Peak" }] },
    ],
    { visualStyle: "animated-explainer" }
  );
  assert.equal(styledBeats[0].shotRecipe, "kinetic-stat-burst");
  assert.equal(styledBeats[1].shotRecipe, "none");
  assert.notEqual(styledBeats[2].shotRecipe, "none");
  assert.equal(styledBeats[3].shotRecipe, "timeline-chronicle");

  // 3. Trending 3-5m parity between automation/ and docs/api/
  assert.deepEqual(TRENDING_VIDEO_CATEGORIES, apiTrendingCategories);
  const sampleTitle = "Why Nvidia's $3 Trillion AI Chip Lead Faces a Huge 2026 Shift - Reuters";
  assert.equal(normalizeTrendingTopicKey(sampleTitle), apiNormalizeTrendingTopicKey(sampleTitle));
  assert.equal(
    scoreLongFormTrendWorthiness({ title: sampleTitle, source: "Reuters" }),
    apiScoreLongFormTrendWorthiness({ title: sampleTitle, source: "Reuters" })
  );
  assert.ok(scoreLongFormTrendWorthiness({ title: sampleTitle, source: "Reuters" }) >= 75);
  assert.equal(scoreLongFormTrendWorthiness({ title: "Best coupon code promo code deal of the day", source: "Blog" }), 0);

  // 4. Daily long-form publish cap counting
  const todayPrefix = new Date().toISOString().slice(0, 10);
  assert.equal(
    countTodayLongFormPublishes({
      publishedLog: [
        { id: "t1", key: "k1", publishedAt: `${todayPrefix}T10:00:00Z` },
        { id: "t2", key: "k2", publishedAt: "2020-01-01T10:00:00Z" },
      ],
      items: [
        { id: "t1", key: "k1", status: "PUBLISHED", publishedAt: `${todayPrefix}T10:00:00Z` },
        { id: "t3", key: "k3", status: "PUBLISHED", publishedAt: `${todayPrefix}T14:00:00Z` },
      ],
    }),
    2
  );

  const mergedTrending = mergeTrendingLongFormDb(
    { items: [], publishedKeys: ["old topic"], publishedLog: [] },
    {
      lastStyle: "tech-blueprint",
      items: [{ id: "tr_loc", key: "nvidia chip war", title: "Nvidia Chip War", status: "PUBLISHED", youtubeUrl: "https://youtu.be/abc", updatedAt: `${todayPrefix}T11:00:00Z` }],
      publishedLog: [{ id: "tr_loc", key: "nvidia chip war", publishedAt: `${todayPrefix}T11:00:00Z`, visualStyle: "tech-blueprint" }],
    },
    {
      lastCategory: "tech",
      sourcesChecked: ["Google News RSS"],
      items: [
        { id: "tr_loc", key: "nvidia chip war", title: "Nvidia Chip War", status: "READY", updatedAt: `${todayPrefix}T10:00:00Z` },
        { id: "tr_rem", key: "space launch", title: "Space Launch", status: "READY", updatedAt: `${todayPrefix}T12:00:00Z` },
      ],
      publishedLog: [{ id: "tr_loc", key: "nvidia chip war", publishedAt: `${todayPrefix}T11:00:00Z`, visualStyle: "tech-blueprint" }],
    }
  );
  assert.equal(mergedTrending.lastStyle, "tech-blueprint");
  assert.equal(mergedTrending.lastCategory, "tech");
  assert.deepEqual(mergedTrending.sourcesChecked, ["Google News RSS"]);
  assert.ok(mergedTrending.publishedKeys.includes("old topic"));
  assert.ok(mergedTrending.publishedKeys.includes("nvidia chip war"));
  assert.equal(mergedTrending.publishedLog.length, 1);
  assert.equal(mergedTrending.items.find((x) => x.id === "tr_loc")?.status, "PUBLISHED");
  assert.equal(mergedTrending.items.find((x) => x.id === "tr_rem")?.status, "READY");

  // 5. Remotion compositions expose AnimatedExplainerStage, ShotcraftMotionOverlay & visualStyle
  const docCompSrc = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "src", "QabDocumentary.tsx"), "utf8");
  assert.match(docCompSrc, /const AnimatedExplainerStage/);
  assert.match(docCompSrc, /const ShotcraftMotionOverlay/);
  const docThumbSrc = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "src", "QabDocumentaryThumb.tsx"), "utf8");
  assert.match(docThumbSrc, /selfDesignedSrc/);
  assert.match(docThumbSrc, /designSpec/);
  assert.equal(/DEEP DIVE|MOTION STORY/.test(docThumbSrc), false, "Corner template badges must be removed");
  const smartEditorSrc = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "scripts", "lib", "smart-editor.mjs"), "utf8");
  assert.match(smartEditorSrc, /export async function polishNarrationAudio/);

  // 6. Workflow stays <= 25 inputs and wires new trending actions
  const wfSrc = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "..", ".github", "workflows", "qab-autopilot.yml"), "utf8");
  assert.match(wfSrc, /scout-trending-video/);
  assert.match(wfSrc, /autopilot-trending-video/);
  assert.match(wfSrc, /AUTO_LONGFORM_ENABLED/);
  const inputsSection = wfSrc.split("workflow_dispatch:")[1]?.split("\npermissions:")[0] || "";
  const inputKeys = inputsSection.match(/^\s{6}[a-z][a-z0-9_]*:/gm) || [];
  assert.ok(inputKeys.length <= 25, `Expected <= 25 workflow_dispatch inputs, got ${inputKeys.length}`);

  // 7. 5-pillar UI, Trending (3-5m) panel, style selector, and preserved DOM IDs
  const indexHtml = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "..", "docs", "index.html"), "utf8");
  const navBlock = indexHtml.match(/<nav class="nav-links"[\s\S]*?<\/nav>/)?.[0] || "";
  const topNavBtns = navBlock.match(/class="nav-btn/g) || [];
  assert.equal(topNavBtns.length, 5, "Top navbar should be streamlined to 5 pillars");
  for (const id of [
    "homeHeroWrap",
    "ytModeTrendingBtn",
    "ytTrendingPanel",
    "trendScanBtn",
    "trendCloudScoutBtn",
    "trendAutoPublishBtn",
    "trendingLongFormList",
    "docVisualStyleSelect",
    "docQueueAlert",
  ]) {
    assert.match(indexHtml, new RegExp(`id="${id}"`), `Missing #${id} in docs/index.html`);
  }

  const appJsSrc = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "..", "docs", "app.js"), "utf8");
  assert.match(appJsSrc, /pageName === "news"/);
  assert.match(appJsSrc, /pageName === "wisdom"/);
  assert.match(appJsSrc, /renderTrendingLongFormList/);
});

test("autonomous zero-template AI thumbnail designer communicates exact topic & removes template UI", () => {
  const kobeBrief = buildFallbackThumbnailBrief({
    title: "WHAT HAPPENED TO KOBE BRYANT?",
    topic: "Kobe Bryant",
    subjectType: "person",
  });
  const nvidiaBrief = buildFallbackThumbnailBrief({
    title: "Why Nvidia's $3T Chip Empire Faces a Shift",
    topic: "Nvidia",
    subjectType: "topic",
  });

  // Never generic filler like "STORY" or "UNTOLD"
  const kobeText = kobeBrief.headlineLines.map((l) => l.text).join(" ");
  const nvidiaText = nvidiaBrief.headlineLines.map((l) => l.text).join(" ");
  assert.equal(/\b(STORY|UNTOLD)\b/i.test(kobeText), false);
  assert.equal(/\b(STORY|UNTOLD)\b/i.test(nvidiaText), false);
  assert.match(kobeText, /KOBE/i);
  assert.match(nvidiaText, /NVIDIA|\$3T|CHIP/i);

  // Prompts communicate the exact topic & forbid templates/badges
  assert.match(kobeBrief.directDesignPrompt, /KOBE BRYANT/i);
  assert.match(kobeBrief.directDesignPrompt, /NO generic YouTube template/i);
  assert.match(nvidiaBrief.artworkPrompt, /Nvidia/i);
  assert.match(nvidiaBrief.artworkPrompt, /NO text/i);
  assert.equal(kobeBrief.designSpec.includeSubjectCutout, true);
  assert.equal(nvidiaBrief.designSpec.includeSubjectCutout, false);

  // Headline helper keeps question intent
  const qLines = deriveTopicHeadlineLines("Why Did FTX Collapse Overnight?", "FTX");
  assert.ok(qLines.length >= 2);
  assert.match(qLines.map((l) => l.text).join(" "), /FTX/i);
  assert.ok(qLines[qLines.length - 1].text.endsWith("?"));

  // Distinct topics get distinct bespoke concept summaries & palette/colors
  assert.notEqual(kobeBrief.conceptSummary, nvidiaBrief.conceptSummary);
  assert.notEqual(kobeBrief.designSpec.highlightTextColor, nvidiaBrief.designSpec.highlightTextColor);

  // UI removes rigid template pickers & exposes Auto Self-Designed + concept summary
  const indexHtml = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "..", "docs", "index.html"), "utf8");
  assert.equal(/id="docThumbMoodSelect"/.test(indexHtml), false, "Template dropdown must be removed");
  assert.equal(/id="scriptThumbMoodSelect"/.test(indexHtml), false, "Script template dropdown must be removed");
  assert.match(indexHtml, /id="docThumbConceptSummary"/);
  assert.match(indexHtml, /Auto Self-Designed/);

  const docScriptSrc = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "scripts", "documentary.mjs"), "utf8");
  assert.match(docScriptSrc, /designAutonomousThumbnailBrief/);
  assert.match(docScriptSrc, /renderSelfDesignedThumbnailWithGemini/);
  assert.match(docScriptSrc, /renderOpenSourceProThumbnail/);
  assert.match(docScriptSrc, /searchTopicVisualReferences/);
  assert.match(docScriptSrc, /relightSubjectWithIcLight/);

  // Parity checks between automation/scripts/lib/visual-search.mjs & docs/api/_visual-search.js
  assert.equal(stripWikiDisambiguation("King (2026 film)"), "King");
  assert.equal(stripWikiDisambiguation("King (2026 film)"), apiStripWikiDisambiguation("King (2026 film)"));
  assert.equal(stripWikiDisambiguation("Burna Boy (musician)"), "Burna Boy");
  assert.equal(isBlockedStockImageUrl("https://image.shutterstock.com/photo.jpg"), true);
  assert.equal(
    isBlockedStockImageUrl("https://m.media-amazon.com/images/poster.jpg"),
    apiIsBlockedStockImageUrl("https://m.media-amazon.com/images/poster.jpg")
  );
  const sampleBing = 'murl&quot;:&quot;https:\\/\\/m.media-amazon.com\\/poster.jpg&quot; murl&quot;:&quot;https://www.shutterstock.com/wm.jpg&quot;';
  assert.deepEqual(parseBingImageHtml(sampleBing), apiParseBingImageHtml(sampleBing));
  assert.equal(parseBingImageHtml(sampleBing).length, 1);

  // Brief cleans Wikipedia disambiguation syntax so thumbnails never say "(2026 film)"
  const kingBrief = buildFallbackThumbnailBrief({ title: "King (2026 film)", topic: "King (2026 film)" });
  assert.equal(/2026 film/i.test(kingBrief.headlineLines.map((l) => l.text).join(" ")), false);
  assert.match(kingBrief.headlineLines.map((l) => l.text).join(" "), /KING/i);

  // Python HF Studio integrates Qwen-Image, HiDream-I1, and IC-Light
  const hfPySrc = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "scripts", "py", "hf_studio.py"), "utf8");
  assert.match(hfPySrc, /Qwen\/Qwen-Image/);
  assert.match(hfPySrc, /HiDream-ai\/HiDream-I1/);
  assert.match(hfPySrc, /lllyasviel\/IC-Light/);

  // Fake CSS brown-oval silhouette mockup must be completely gone from Studio HTML/CSS
  assert.equal(/doc-thumb-silhouette/.test(indexHtml), false, "Fake brown oval silhouette must be deleted");
  assert.equal(/doc-thumb-overhead/.test(indexHtml), false, "Fake overhead light bar must be deleted");
  assert.match(indexHtml, /id="docThumbLiveImg"/);
  assert.match(indexHtml, /id="docRedesignThumbBtn"/);
  assert.match(indexHtml, /id="docThumbRefStrip"/);
});

test("Remotion 4.0.548 motion graphics suite, planner, transitions, and UI integration", () => {
  const pkg = JSON.parse(fs.readFileSync(path.resolve(AUTOMATION_ROOT, "package.json"), "utf8"));
  for (const dep of ["@remotion/paths", "@remotion/shapes", "@remotion/noise", "@remotion/motion-blur"]) {
    assert.equal(pkg.dependencies?.[dep], "4.0.548", `Expected ${dep}@4.0.548 in package.json`);
  }

  // Planner helpers
  const locs = extractLocationsFromText("The deal moved from New York to London and then Tokyo.");
  assert.ok(locs.length >= 3);
  assert.equal(locs[0].name, "NEW YORK");

  const pts = extractChartDataFromText("Revenue jumped from $1.2 billion to $4.8 billion and $9.5 billion.", "$9.5B", "2024");
  assert.ok(pts.length >= 3);

  const cmp = extractComparisonFromText("Nvidia vs AMD market dominance hits 78% share.");
  assert.equal(cmp.compareLeft.value, "78%");
  assert.equal(cmp.compareRight.value, "22%");

  const steps = extractFlowStepsFromText("First, chips were scarce. Second, demand exploded worldwide. Third, prices surged overnight.", "Supply Shock");
  assert.equal(steps.length, 3);

  // Planner upgrades beats cleanly, never repeats identical motion-* layout back-to-back, respects black-breath & music-moment
  const planned = planMotionGraphicsForBeats(
    [
      { id: "b1", layout: "narrative-flow", narration: "Revenue jumped from $2B to $14B worldwide.", chapterTitle: "Scale" },
      { id: "b2", layout: "black-breath", narration: "Silence.", chapterTitle: "Pause" },
      { id: "b3", layout: "cinema-broll", narration: "Supply chains connected New York, London, and Tokyo.", chapterTitle: "Routes" },
      { id: "b4", layout: "music-moment", narration: "Hit single dropped.", chapterTitle: "Music" },
      { id: "b5", layout: "narrative-flow", narration: "Nvidia vs AMD sparked a massive rivalry.", chapterTitle: "Rivalry" },
      { id: "b6", layout: "cinema-broll", narration: "A new court report revealed internal memos.", chapterTitle: "Memo" },
    ],
    { visualStyle: "motion-graphics", localImages: [{ relPath: "doc-assets/x/img-1.jpg" }] }
  );
  assert.equal(planned[1].layout, "black-breath");
  assert.equal(planned[3].layout, "music-moment");
  assert.ok(MOTION_GRAPHICS_LAYOUTS.includes(planned[0].layout));
  assert.ok(planned[0].motionData);
  assert.equal(planned[2].layout, "motion-map-network");
  assert.ok(planned[2].motionData.mapNodes.length >= 2);
  assert.notEqual(planned[4].layout, planned[5].layout);

  // Source assertions (upgraded Pro 3D: MagnatesMedia + Iman Gadzhi + Fern + LEMMiNO)
  const scenesSrc = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "src", "motion", "DocumentaryMotionScenes.tsx"), "utf8");
  assert.match(scenesSrc, /@remotion\/paths/);
  assert.match(scenesSrc, /ImanGlassCard3D/);
  assert.match(scenesSrc, /FernBlueprintCanvas/);
  assert.match(scenesSrc, /RollingNumberCounter/);
  assert.equal(/<feTurbulence/.test(scenesSrc), false, "Avoid slow CPU feTurbulence filters");

  const docCompSrc = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "src", "QabDocumentary.tsx"), "utf8");
  assert.match(docCompSrc, /@remotion\/transitions\/slide/);
  assert.match(docCompSrc, /@remotion\/transitions\/wipe/);
  assert.match(docCompSrc, /MotionGraphicsBeatView/);

  const indexHtml = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "..", "docs", "index.html"), "utf8");
  assert.match(indexHtml, /value="motion-graphics"/);
  assert.match(indexHtml, /Remotion Motion Suite/);

  const appJsSrc = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "..", "docs", "app.js"), "utf8");
  assert.match(appJsSrc, /"motion-graphics"/);
});

test("universal Choose Editing Style system works across Wisdom, News, and Shorts", () => {
  assert.equal(normalizeShortEditStyle("original"), "original");
  assert.equal(normalizeShortEditStyle("motion-graphics"), "motion-graphics");
  assert.equal(normalizeShortEditStyle("animated-story"), "animated-story");
  assert.equal(normalizeShortEditStyle("kinetic-minimal"), "kinetic-minimal");
  assert.equal(normalizeShortEditStyle("unknown-xyz"), "original");

  assert.equal(normalizeNewsStyle("motion-graphics"), "motion-graphics");
  assert.equal(normalizeNewsStyle("animated-story"), "animated-story");

  const shortMotionSrc = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "src", "motion", "ShortMotionGraphics.tsx"), "utf8");
  assert.match(shortMotionSrc, /@remotion\/paths/);
  assert.match(shortMotionSrc, /ImanStudioBackdrop3D/);
  assert.match(shortMotionSrc, /MagnatesParallaxBackdrop3D/);
  assert.match(shortMotionSrc, /FernBlueprintCanvas/);
  assert.match(shortMotionSrc, /RollingNumberCounter/);
  assert.equal(/<feTurbulence/.test(shortMotionSrc), false);

  const wisdomCompSrc = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "src", "QabWisdom.tsx"), "utf8");
  assert.match(wisdomCompSrc, /ShortAnimatedGraphicsStage/);
  assert.match(wisdomCompSrc, /ShortMotionHudOverlay/);
  assert.match(wisdomCompSrc, /<Audio src=\{src\} startFrom=\{startFrom\} volume=\{1\.0\} \/>/);

  const newsCompSrc = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "src", "QabNewsShort.tsx"), "utf8");
  assert.match(newsCompSrc, /ShortMotionHudOverlay/);

  const shortCompSrc = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "src", "QabShort.tsx"), "utf8");
  assert.match(shortCompSrc, /ShortMotionHudOverlay/);

  const wfSrc = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "..", ".github", "workflows", "qab-autopilot.yml"), "utf8");
  assert.match(wfSrc, /motion-graphics/);
  assert.match(wfSrc, /animated-story/);
  const inputsSection = wfSrc.split("workflow_dispatch:")[1]?.split("\npermissions:")[0] || "";
  const inputKeys = inputsSection.match(/^\s{6}[a-z][a-z0-9_]*:/gm) || [];
  assert.ok(inputKeys.length <= 25, `Expected <= 25 workflow_dispatch inputs, got ${inputKeys.length}`);

  const indexHtml = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "..", "docs", "index.html"), "utf8");
  assert.match(indexHtml, /id="editStyleModal"/);
  assert.match(indexHtml, /id="wisdomEditStyleSelect"/);
  assert.match(indexHtml, /id="createEditStyleSelect"/);
  assert.match(indexHtml, /data-pick-edit-style="animated-story"/);
  assert.match(indexHtml, /data-pick-edit-style="kinetic-minimal"/);

  const appJsSrc = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "..", "docs", "app.js"), "utf8");
  assert.match(appJsSrc, /function promptEditStyleModal/);
});

test("Three.js + @remotion/three real 3D WebGL motion graphics stack and swangle CI config", () => {
  const pkg = JSON.parse(fs.readFileSync(path.resolve(AUTOMATION_ROOT, "package.json"), "utf8"));
  assert.equal(pkg.dependencies?.["@remotion/three"], "4.0.548");
  assert.ok(pkg.dependencies?.three, "Expected three in dependencies");
  assert.ok(pkg.dependencies?.["@react-three/fiber"], "Expected @react-three/fiber in dependencies");

  const stageSrc = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "src", "motion", "ThreeDStage.tsx"), "utf8");
  assert.match(stageSrc, /from "@remotion\/three"/);
  assert.match(stageSrc, /ThreeCanvas/);
  assert.match(stageSrc, /TubeGeometry/);
  assert.match(stageSrc, /CatmullRomCurve3/);
  assert.match(stageSrc, /export const ThreeDDataTowersBackdrop/);
  assert.match(stageSrc, /export const ThreeDGlobeBackdrop/);
  assert.match(stageSrc, /export const ThreeDStudioMonolithBackdrop/);
  assert.match(stageSrc, /export const ThreeDShortStudioBackdrop/);
  assert.equal(/\buseFrame\(/.test(stageSrc), false, "Must use deterministic useCurrentFrame(), never useFrame()");

  const docMotionSrc = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "src", "motion", "DocumentaryMotionScenes.tsx"), "utf8");
  assert.match(docMotionSrc, /ThreeDDataTowersBackdrop/);
  assert.match(docMotionSrc, /ThreeDGlobeBackdrop/);
  assert.match(docMotionSrc, /ImanStudioBackdrop3D/);
  assert.match(docMotionSrc, /MagnatesParallaxBackdrop3D/);

  const shortMotionSrc = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "src", "motion", "ShortMotionGraphics.tsx"), "utf8");
  assert.match(shortMotionSrc, /ImanStudioBackdrop3D/);
  assert.match(shortMotionSrc, /MagnatesParallaxBackdrop3D/);

  const remotionCfgSrc = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "remotion.config.ts"), "utf8");
  assert.match(remotionCfgSrc, /setChromiumOpenGlRenderer/);
  assert.match(remotionCfgSrc, /swangle/);

  const envSrc = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "scripts", "lib", "env.mjs"), "utf8");
  assert.match(envSrc, /export function getRemotionChromiumOptions/);
  assert.match(envSrc, /swangle/);

  const indexHtml = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "..", "docs", "index.html"), "utf8");
  assert.match(indexHtml, /Three\.js \+ @remotion\/three/);
  assert.match(indexHtml, /Full 3D Animated Set/);
});

test("English-only discovery, Dailymotion languages=en filter, transcript language gate, topic-matched failover, and valid music bed", () => {
  // Parity check for English title/text filter
  const cases = [
    ["Steve Harvey's Powerful Advice on Consistency", true],
    ["Denzel Washington Graduation Speech Life Lessons", true],
    ["Lebensberatung", false],
    ["Pourquoi J. Cole s'est excusé dans la chanson avec Kendrick", false],
    ["Allo Trends Xtra: les secrets de la motivation", false],
    ["Como hacer tu vida mejor para el exito", false],
  ];
  for (const [sample, expected] of cases) {
    assert.equal(isLikelyEnglishText(sample), expected, `engine mismatch for "${sample}"`);
    assert.equal(apiIsLikelyEnglishText(sample), expected, `api mismatch for "${sample}"`);
  }

  assert.equal(isEnglishTranscript({ transcript: "Today we are talking about staying focused every single day", detectedLanguage: "en" }), true);
  assert.equal(isEnglishTranscript({ transcript: "Today we are talking about staying focused", detectedLanguage: "french" }), false);
  assert.equal(isEnglishTranscript({ transcript: "Dans la vie il faut apprendre avec patience et courage pour nous tous", detectedLanguage: "" }), false);

  const q = extractTopicSearchQuery("Steve Harvey's POWERFUL Advice: Believe in Your Journey", "Speaker");
  assert.match(q, /Steve/i);
  assert.match(q, /Harvey/i);
  assert.equal(hasTopicOverlap("Steve Harvey Believe in Your Journey", "Steve Harvey Jump Speech"), true);
  assert.equal(hasTopicOverlap("Steve Harvey Believe in Your Journey", "J Cole Apology Kendrick Lamar"), false);

  // All 4 Dailymotion query sites enforce &languages=en
  for (const rel of [
    "scripts/lib/wisdom-scout.mjs",
    "../docs/api/_wisdom-scout.js",
    "scripts/world-news.mjs",
    "scripts/lib/media-researcher.mjs",
  ]) {
    const src = fs.readFileSync(path.resolve(AUTOMATION_ROOT, rel), "utf8");
    assert.match(src, /api\.dailymotion\.com\/videos\?[\s\S]{0,160}&languages=en/, `Missing &languages=en in ${rel}`);
  }

  // German seed pin removed
  const wsSrc = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "scripts", "lib", "wisdom-scout.mjs"), "utf8");
  assert.equal(wsSrc.includes("867435578262049734"), false);

  // Wisdom music bed points to an actual bundled mp3 file (not missing doc-dark-ambient.mp3)
  const wisdomSrc = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "scripts", "wisdom.mjs"), "utf8");
  assert.equal(wisdomSrc.includes("doc-dark-ambient.mp3"), false);
  assert.match(wisdomSrc, /doc-noir-piano\.mp3/);
  assert.match(wisdomSrc, /Refusing to substitute an unrelated video/);
  assert.match(wisdomSrc, /Non-English clip rejected/);
});

test("Vintage Dossier PRO integration: d3-geo globe, offline assets, zero feTurbulence, real lon/lat, and UI wiring", () => {
  const pkg = JSON.parse(fs.readFileSync(path.resolve(AUTOMATION_ROOT, "package.json"), "utf8"));
  assert.ok(pkg.dependencies?.["d3-geo"], "Expected d3-geo in dependencies");
  assert.ok(pkg.dependencies?.["@fontsource/courier-prime"], "Expected @fontsource/courier-prime");
  assert.ok(pkg.dependencies?.["@fontsource/libre-baskerville"], "Expected @fontsource/libre-baskerville");

  // Bundled offline textures, map geo, and warm studio foley SFX
  for (const rel of [
    "src/motion/dossier/world-land.json",
    "public/dossier/desk_big.jpg",
    "public/dossier/paper_fiber.jpg",
    "public/dossier/grain0.png",
    "public/dossier/grain1.png",
    "public/dossier/grain2.png",
    "public/dossier/grain3.png",
    "public/audio/dossier/flap.mp3",
    "public/audio/dossier/stamp.mp3",
    "public/audio/dossier/typewriter.mp3",
    "public/audio/dossier/sub-hit.mp3",
  ]) {
    const abs = path.resolve(AUTOMATION_ROOT, rel);
    assert.ok(fs.existsSync(abs) && fs.statSync(abs).size > 2000, `Missing or empty dossier asset: ${rel}`);
  }

  // Zero slow CPU <feTurbulence> filters across ported dossier modules
  for (const rel of [
    "src/motion/dossier/tokens.ts",
    "src/motion/dossier/primitives.tsx",
    "src/motion/DossierDeskScenes.tsx",
  ]) {
    const src = fs.readFileSync(path.resolve(AUTOMATION_ROOT, rel), "utf8");
    assert.equal(/<feTurbulence/.test(src), false, `Unexpected <feTurbulence> in ${rel}`);
  }

  // Director style, planner lon/lat coords, and Short/News validators
  assert.ok(DIRECTOR_VISUAL_STYLES["vintage-dossier"]);
  assert.equal(pickBestDirectorStyle({ topic: "The 1982 Falklands War Explained", category: "history" }), "vintage-dossier");
  assert.equal(normalizeShortEditStyle("vintage-dossier"), "vintage-dossier");
  assert.equal(normalizeNewsStyle("vintage-dossier"), "vintage-dossier");

  const locs = extractLocationsFromText("Between London and the Falklands across the Atlantic to New York");
  assert.ok(locs.length >= 2);
  for (const loc of locs) {
    assert.equal(typeof loc.lon, "number", `Missing lon on ${loc.name}`);
    assert.equal(typeof loc.lat, "number", `Missing lat on ${loc.name}`);
  }

  const indexHtml = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "..", "docs", "index.html"), "utf8");
  assert.match(indexHtml, /value="vintage-dossier"/);
  assert.match(indexHtml, /data-pick-edit-style="vintage-dossier"/);
  assert.match(indexHtml, /Vintage Dossier PRO \+ d3-geo/);
});

test("CinemaTransitions, ContinuousDossierWorld one-desk camera, and narrative-intent transition planner", () => {
  assert.equal(chooseBeatTransition(null, { layout: "black-breath", narration: "Silence." }, 0), "rack-focus");
  assert.equal(chooseBeatTransition(null, { narration: "But suddenly the entire market crashed overnight." }, 1), "crash-zoom-burn");
  assert.equal(chooseBeatTransition(null, { layout: "motion-map-network", narration: "The flight crossed the ocean." }, 2), "whip-pan");
  assert.equal(chooseBeatTransition(null, { layout: "paper-dossier", narration: "A secret court memo filed in London." }, 3, "crash-zoom-burn"), "shutter-snap");
  // Prevent consecutive duplicates
  assert.notEqual(
    chooseBeatTransition(null, { narration: "But suddenly everything collapsed." }, 1, "crash-zoom-burn"),
    "crash-zoom-burn"
  );

  // Planner populates transitionIn without repeating back-to-back
  const planned = planMotionGraphicsForBeats(
    [
      { id: "t1", layout: "motion-kinetic-headlines", narration: "Declassified memo released in Washington." },
      { id: "t2", layout: "motion-map-network", narration: "Across the ocean from London to the Falklands." },
      { id: "t3", layout: "narrative-flow", narration: "But suddenly the fleet turned back overnight." },
      { id: "t4", layout: "black-breath", narration: "Silence." },
      { id: "t5", layout: "motion-chart", narration: "Spending reached $4.2 billion in two months." },
    ],
    { visualStyle: "vintage-dossier" }
  );
  for (let i = 0; i < planned.length; i++) {
    assert.ok(CINEMA_TRANSITIONS.includes(planned[i].transitionIn), `Invalid transitionIn at index ${i}: ${planned[i].transitionIn}`);
    if (i > 0) {
      assert.notEqual(planned[i].transitionIn, planned[i - 1].transitionIn, `Duplicate consecutive transition at ${i}`);
    }
  }

  // CinemaTransitions exports & zero slow CPU <feTurbulence>
  const transSrc = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "src", "motion", "CinemaTransitions.tsx"), "utf8");
  assert.match(transSrc, /export function whipPanTransition/);
  assert.match(transSrc, /export function crashZoomBurnTransition/);
  assert.match(transSrc, /export function rackFocusTransition/);
  assert.match(transSrc, /export function shutterSnapTransition/);
  assert.match(transSrc, /export function pickCinemaTransitionPresentation/);
  assert.match(transSrc, /export const BurnFlashOverlay/);
  assert.match(transSrc, /export const KenBurnsSnapImage/);
  assert.equal(/<feTurbulence/.test(transSrc), false);

  // ContinuousDossierWorld one-desk world + z=0.34 whole-desk pull-back + BurnFlashOverlay
  const deskSrc = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "src", "motion", "DossierDeskScenes.tsx"), "utf8");
  assert.match(deskSrc, /export const ContinuousDossierWorld/);
  assert.match(deskSrc, /z:\s*0\.34/);
  assert.match(deskSrc, /<BurnFlashOverlay/);
  assert.match(deskSrc, /<Cam3D/);
  assert.equal(/<feTurbulence/.test(deskSrc), false);

  // QabDocumentary wires ContinuousDossierWorld + custom cinema transitions
  const docSrc = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "src", "QabDocumentary.tsx"), "utf8");
  assert.match(docSrc, /ContinuousDossierWorld/);
  assert.match(docSrc, /pickCinemaTransitionPresentation/);
  assert.match(docSrc, /rackFocusTransition/);
});

test("Run #372 regression: wisdom explicit query parity, multi-mirror failover, and self-heal Groq dynamic models", () => {
  // Fallback query builder keeps specific topic query + concise speaker-speech mirror query
  const queries = buildWisdomFallbackQueries(
    "Put God First - Denzel Washington Motivational & Inspiring Commencement Speech",
    "Denzel Washington"
  );
  assert.ok(queries.length >= 2, `Expected >= 2 fallback queries, got ${JSON.stringify(queries)}`);
  assert.match(queries[0], /Denzel Washington/i);
  assert.equal(
    queries.some((q) => /^Denzel Washington speech$/i.test(q)),
    true,
    `Expected concise "Denzel Washington speech" fallback in ${JSON.stringify(queries)}`
  );

  // Engine & Vercel API wisdom-scout parity: explicit query reaches Dailymotion + short-query fallback
  for (const rel of ["scripts/lib/wisdom-scout.mjs", "../docs/api/_wisdom-scout.js"]) {
    const wsSrc = fs.readFileSync(path.resolve(AUTOMATION_ROOT, rel), "utf8");
    assert.match(wsSrc, /const pickB = explicitQuery \|\|/, `Missing explicitQuery routing to Dailymotion in ${rel}`);
    assert.match(wsSrc, /queryAttempts\.push\(words\.slice\(0, 3\)\.join\(" "\)\)/, `Missing short-query fallback in ${rel}`);
    assert.match(wsSrc, /searchDailymotionWisdom\(pickB, explicitQuery \? 6 : 4\)/, `Missing explicit limit bump in ${rel}`);
  }

  // Wisdom downloader tries 5 profiles, loops across matching mirrors, and preserves >= 300 chars of dlErr
  const wisdomSrc = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "scripts", "wisdom.mjs"), "utf8");
  assert.match(wisdomSrc, /maxProfiles:\s*5/);
  assert.match(wisdomSrc, /buildWisdomFallbackQueries/);
  assert.match(wisdomSrc, /mirrorPool\.slice\(0, 3\)/);
  assert.match(wisdomSrc, /slice\(0, 360\)/);

  // Self-heal & free-llm eliminate retired llama-3.1-8b-instant and map [WISDOM] errors cleanly
  const selfHealSrc = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "scripts", "self-heal.mjs"), "utf8");
  assert.match(selfHealSrc, /getGroqChatModels/);
  assert.equal(selfHealSrc.includes("llama-3.1-8b-instant"), false, "Retired Groq model must be removed from self-heal.mjs");
  assert.match(selfHealSrc, /automation\/scripts\/wisdom\.mjs/);
  assert.match(selfHealSrc, /\[WISDOM/);
  assert.match(selfHealSrc, /action === "publish-wisdom"/);

  const freeLlmSrc = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "scripts", "lib", "free-llm.mjs"), "utf8");
  assert.equal(freeLlmSrc.includes("llama-3.1-8b-instant"), false, "Retired Groq model must be removed from free-llm.mjs");
});

test("video-frame thumbnail mode extracts sharp interior frames across Documentary, Wisdom, Shorts, and News", () => {
  assert.equal(normalizeThumbnailMode(""), "video-frame");
  assert.equal(normalizeThumbnailMode("video-frame"), "video-frame");
  assert.equal(normalizeThumbnailMode("video_frame"), "video-frame");
  assert.equal(normalizeThumbnailMode("frame"), "video-frame");
  assert.equal(normalizeThumbnailMode("unknown"), "video-frame");
  assert.equal(normalizeThumbnailMode("generated"), "generated");
  assert.equal(normalizeThumbnailMode("generate"), "generated");
  assert.equal(normalizeThumbnailMode("custom"), "custom");

  // Exposure & sharpness scoring rejects dark/blank frames and rewards well-lit detailed frames
  assert.equal(scoreVideoThumbFrame({ yAvg: 120, fileBytes: 5_000 }), 0);
  assert.ok(scoreVideoThumbFrame({ yAvg: 14, fileBytes: 90_000 }) < 48);
  assert.ok(scoreVideoThumbFrame({ yAvg: 248, fileBytes: 90_000 }) < 48);
  assert.ok(scoreVideoThumbFrame({ yAvg: 128, fileBytes: 120_000 }) >= 95);

  // Timestamps skip cold opens and end credits on longer videos
  const ts = pickVideoThumbTimestamps(120, { skipStartSec: 4.2, skipEndSec: 11, count: 7 });
  assert.equal(ts.length, 7);
  assert.ok(ts[0] > 4.2, `Expected first timestamp after cold open, got ${ts[0]}`);
  assert.ok(ts[ts.length - 1] < 109, `Expected last timestamp before credits, got ${ts[ts.length - 1]}`);

  // All 4 backend pipelines integrate shared video-frame extractor and default to video-frame
  for (const rel of [
    "scripts/documentary.mjs",
    "scripts/wisdom.mjs",
    "scripts/thumbnail.mjs",
    "scripts/world-news.mjs",
  ]) {
    const src = fs.readFileSync(path.resolve(AUTOMATION_ROOT, rel), "utf8");
    assert.match(src, /extractBestVideoFrameThumbnail/, `Missing video-frame extractor in ${rel}`);
  }
  const docSrc = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "scripts", "documentary.mjs"), "utf8");
  assert.match(docSrc, /doc\?\.thumbMode \|\| "video-frame"/);
  const wisSrc = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "scripts", "wisdom.mjs"), "utf8");
  assert.match(wisSrc, /opts\.thumb_mode \|\| "video-frame"/);
  const thumbSrc = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "scripts", "thumbnail.mjs"), "utf8");
  assert.match(thumbSrc, /if \(!normVariant \|\| normVariant === "video-frame"\)/);
  const apSrc = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "scripts", "autopilot.mjs"), "utf8");
  assert.match(apSrc, /!overrideThumbStyle \|\| overrideThumbStyle === "video-frame"/);

  // Studio UI defaults to video-frame unless user selects Generate AI / Custom
  const html = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "..", "docs", "index.html"), "utf8");
  assert.match(html, /id="docThumbModeFrame" type="button" class="doc-thumb-mode-btn active"/);
  assert.match(html, /id="docThumbGenPanel" class="hidden"/);
  assert.match(html, /id="docThumbFramePanel">/);
  assert.match(html, /id="wisdomThumbModeSelect"[\s\S]{0,160}<option value="video-frame" selected>/);
  assert.match(html, /id="createThumbModeSelect"[\s\S]{0,160}<option value="video-frame" selected>/);

  const appJs = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "..", "docs", "app.js"), "utf8");
  assert.match(appJs, /thumb_mode:\s*saved\.thumbnail\?\.mode \|\| "video-frame"/);
  assert.match(appJs, /override_thumb_style:\s*thumbMode === "generated" \? "generated" : "video-frame"/);
  assert.match(appJs, /editStyle,\s*thumbMode/);

  const wfSrc = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "..", ".github", "workflows", "qab-autopilot.yml"), "utf8");
  const inputsSection = wfSrc.split("workflow_dispatch:")[1]?.split("\npermissions:")[0] || "";
  const inputKeys = inputsSection.match(/^\s{6}[a-z][a-z0-9_]*:/gm) || [];
  assert.ok(inputKeys.length <= 25, `Expected <= 25 workflow_dispatch inputs, got ${inputKeys.length}`);
});

test("Shotcraft + Remocn primitives integration and live 60fps Studio motion preview workbench", () => {
  const primSrc = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "src", "motion", "ShotcraftPrimitives.tsx"), "utf8");
  for (const sym of [
    "export const SHOTCRAFT_EASE",
    "export function velocityAt",
    "export function lagged",
    "export function dampedSettle",
    "export const OdometerDigitRoll",
    "export const Vertical3DTickerWall",
    "export const BlurInKineticText",
    "export const FlashCutBloom",
    "export const ClipHeroCard",
    "export const DimensionalRingCanvas",
  ]) {
    assert.ok(primSrc.includes(sym), `Missing export in ShotcraftPrimitives.tsx: ${sym}`);
  }
  assert.equal(/<feTurbulence/.test(primSrc), false);
  assert.equal(/\buseFrame\(/.test(primSrc), false);

  const shortSrc = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "src", "motion", "ShortMotionGraphics.tsx"), "utf8");
  assert.match(shortSrc, /OdometerDigitRoll/);
  assert.match(shortSrc, /Vertical3DTickerWall/);
  assert.match(shortSrc, /BlurInKineticText/);
  assert.match(shortSrc, /FlashCutBloom/);
  assert.match(shortSrc, /ClipHeroCard/);
  assert.match(shortSrc, /DimensionalRingCanvas/);

  const docMotionSrc = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "src", "motion", "DocumentaryMotionScenes.tsx"), "utf8");
  assert.match(docMotionSrc, /OdometerDigitRoll/);
  assert.match(docMotionSrc, /Vertical3DTickerWall/);
  assert.match(docMotionSrc, /BlurInKineticText/);
  assert.match(docMotionSrc, /FlashCutBloom/);
  assert.match(docMotionSrc, /DimensionalRingCanvas/);

  const html = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "..", "docs", "index.html"), "utf8");
  assert.match(html, /id="motionPreviewCanvas"/);
  assert.match(html, /id="confirmEditStyleBtn"/);
  assert.match(html, /id="createPreviewStylesBtn"/);
  assert.match(html, /id="wisdomPreviewStylesBtn"/);
  assert.match(html, /id="docPreviewStylesBtn"/);

  const appJs = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "..", "docs", "app.js"), "utf8");
  assert.match(appJs, /function startMotionStylePreview/);
  assert.match(appJs, /function stopMotionStylePreview/);
});

test("Batch 2 Shotcraft + Remocn + anything2explainer modules and editorial-explainer style", () => {
  const primSrc = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "src", "motion", "ShotcraftPrimitives.tsx"), "utf8");
  for (const sym of [
    "export const RadialSignalGrid",
    "export const CounterTickSparks",
    "export const ChatMessageThread",
    "export const CycleProcessNodes",
    "export const EditorialChapterBar",
  ]) {
    assert.ok(primSrc.includes(sym), `Missing Batch 2 export: ${sym}`);
  }
  assert.equal(/<feTurbulence/.test(primSrc), false);
  assert.equal(/\buseFrame\(/.test(primSrc), false);

  const docMotionSrc = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "src", "motion", "DocumentaryMotionScenes.tsx"), "utf8");
  assert.match(docMotionSrc, /CounterTickSparks/);
  assert.match(docMotionSrc, /RadialSignalGrid/);
  assert.match(docMotionSrc, /CycleProcessNodes/);

  const docSrc = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "src", "QabDocumentary.tsx"), "utf8");
  assert.match(docSrc, /EditorialChapterBar/);

  const shortSrc = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "src", "motion", "ShortMotionGraphics.tsx"), "utf8");
  assert.match(shortSrc, /ChatMessageThread/);
  assert.match(shortSrc, /CounterTickSparks/);
  assert.match(shortSrc, /CycleProcessNodes/);
  assert.match(shortSrc, /RadialSignalGrid/);
  assert.match(shortSrc, /mode === "editorial-explainer"/);

  const wisdomComp = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "src", "QabWisdom.tsx"), "utf8");
  assert.match(wisdomComp, /editorial-explainer/);

  assert.equal(normalizeShortEditStyle("editorial-explainer"), "editorial-explainer");
  assert.equal(normalizeNewsStyle("editorial-explainer"), "editorial-explainer");

  const html = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "..", "docs", "index.html"), "utf8");
  assert.match(html, /data-pick-edit-style="editorial-explainer"/);
  assert.match(html, /value="editorial-explainer"/);

  const appJs = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "..", "docs", "app.js"), "utf8");
  assert.match(appJs, /"editorial-explainer":/);
});

test("Wisdom speech-only gate purges songs/diss/gossip and visual director drives zero-fake-date beats", async () => {
  const rejectTitles = [
    "Nipsey Hussle",
    "J. Cole-7 Minute Drill (Kendrick Lamar Diss)",
    "Twitter Is Trying To Cancel Kendrick Lamar & J. Cole",
    "Drake - God's Plan (Official Music Video)",
    "21 Savage ft. Metro Boomin - Freestyle Type Beat",
  ];
  for (const t of rejectTitles) {
    assert.equal(isSpeechWisdomCandidate(t, 120), false, `Engine should reject "${t}"`);
    assert.equal(apiIsSpeechWisdomCandidate(t, 120), false, `API should reject "${t}"`);
  }

  const acceptTitles = [
    "Denzel Washington Powerful Graduation Speech Life Lessons",
    "Steve Harvey Motivational Advice on Faith and Overcoming Failure",
    "Marcus Aurelius Stoic Wisdom on Emotional Discipline",
  ];
  for (const t of acceptTitles) {
    assert.equal(isSpeechWisdomCandidate(t, 120), true, `Engine should accept "${t}"`);
    assert.equal(apiIsSpeechWisdomCandidate(t, 120), true, `API should accept "${t}"`);
  }

  // loadWisdomDb purges non-speech READY rows while preserving PUBLISHED history
  const tmpFile = path.join(os.tmpdir(), `wisdom-gate-${Date.now()}.json`);
  fs.writeFileSync(
    tmpFile,
    JSON.stringify({
      updatedAt: "",
      items: [
        { id: "bad-ready", status: "READY", title: "Nipsey Hussle", sourceUrl: "https://youtube.com/watch?v=abc" },
        { id: "bad-diss", status: "READY", title: "J. Cole-7 Minute Drill (Kendrick Lamar Diss)", sourceUrl: "https://dailymotion.com/video/x1" },
        { id: "good-ready", status: "READY", title: "Denzel Washington Life Lessons Graduation Speech", sourceUrl: "https://youtube.com/watch?v=def" },
        { id: "old-pub", status: "PUBLISHED", title: "Nipsey Hussle", sourceUrl: "https://youtube.com/watch?v=pub1" },
      ],
      publishedUrls: [],
    }),
    "utf8"
  );
  try {
    const cleaned = loadWisdomDb(tmpFile);
    assert.deepEqual(cleaned.items.map((x) => x.id), ["good-ready", "old-pub"]);
  } finally {
    fs.unlinkSync(tmpFile);
  }

  // planWisdomVisualBeats produces distinct, transcript-grounded beats with NO fake dates/locations
  const beats = await planWisdomVisualBeats({
    transcript:
      "Never confuse motion with progress. Give 100% effort every single morning. It is not talent, it is discipline that changes everything. First protect your peace, second stay patient, and third keep building.",
    durationSec: 18,
    speaker: "Denzel Washington",
    title: "Put Discipline First",
    fps: 30,
    useLlm: false,
  });
  assert.ok(beats.length >= 3, `Expected >= 3 speech beats, got ${beats.length}`);
  assert.equal(beats[0].startFrame, 0);
  assert.equal(beats[beats.length - 1].endFrame, 540);
  for (let i = 0; i < beats.length; i++) {
    assert.equal(beats[i].mentionedYear, undefined, `Beat ${i} invented a fake year: ${beats[i].mentionedYear}`);
    assert.equal(beats[i].mentionedLocation, undefined, `Beat ${i} invented a fake location`);
    if (i > 0) {
      assert.notEqual(beats[i].sceneKind, beats[i - 1].sceneKind, `Repeated sceneKind at beat ${i}`);
      assert.equal(beats[i].startFrame, beats[i - 1].endFrame, `Expected contiguous frames between beat ${i - 1} and ${i}`);
    }
  }
  assert.equal(beats.some((b) => b.sceneKind === "number-impact" && /100%/.test(b.metricValue || "")), true);
  assert.equal(beats.some((b) => b.sceneKind === "contrast-shift"), true);

  // DossierVerticalShortStage no longer renders unconditional fallback date/globe
  const deskSrc = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "src", "motion", "DossierDeskScenes.tsx"), "utf8");
  const verticalStage = deskSrc.split("export const DossierVerticalShortStage")[1]?.split("const WORLD_ZONES")[0] || "";
  assert.ok(verticalStage.length > 200);
  assert.equal(verticalStage.includes('parseDossierDate("", title)'), false);
  assert.equal(verticalStage.includes("[-74, 40.7]"), false);
  assert.match(verticalStage, /activeBeat\?\.mentionedYear/);
  assert.match(verticalStage, /activeBeat\?\.mentionedLocation/);

  // wisdom.mjs wires detectMusicOrFiller + planWisdomVisualBeats + quiet music bed
  const wisdomSrc = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "scripts", "wisdom.mjs"), "utf8");
  assert.match(wisdomSrc, /detectMusicOrFiller/);
  assert.match(wisdomSrc, /planWisdomVisualBeats/);
  assert.match(wisdomSrc, /musicBaseVolume\s*=\s*0\.018/);

  // Zero forbidden SVG turbulence or non-deterministic frame hook across src
  for (const rel of [
    "src/motion/wisdomBeats.ts",
    "src/motion/ShortMotionGraphics.tsx",
    "src/motion/DossierDeskScenes.tsx",
    "src/QabWisdom.tsx",
  ]) {
    const src = fs.readFileSync(path.resolve(AUTOMATION_ROOT, rel), "utf8");
    assert.equal(/<feTurbulence/.test(src), false, `Found feTurbulence in ${rel}`);
    assert.equal(/\buseFrame\(/.test(src), false, `Found forbidden frame hook in ${rel}`);
  }
});

test("CapCut-style interactive multi-track video editor binds all studios and backend timeline overrides", () => {
  const editorSrc = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "..", "docs", "editor.js"), "utf8");
  for (const sym of [
    "window.QabVideoEditor",
    "splitSelectedClipAtPlayhead",
    "trimClipDuration",
    "renderNleFrame",
    "openDocumentaryInEditor",
    "openWisdomInEditor",
    "openShortInEditor",
    "openNewsInEditor",
    "renderLiveRenderPanel",
  ]) {
    assert.ok(editorSrc.includes(sym), `Missing symbol in docs/editor.js: ${sym}`);
  }

  const html = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "..", "docs", "index.html"), "utf8");
  for (const marker of [
    'data-nav="editor"',
    'id="page-editor"',
    'id="nlePreviewCanvas"',
    'id="nleTrackVideo"',
    'id="nleTrackFx"',
    'id="nleTrackCaptions"',
    'id="nleTrackAudio"',
    'id="nlePlayhead"',
    'id="nleSplitBtn"',
    'id="nlePublishBtn"',
    'src="editor.js',
  ]) {
    assert.ok(html.includes(marker), `Missing editor markup in docs/index.html: ${marker}`);
  }

  const appJs = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "..", "docs", "app.js"), "utf8");
  assert.match(appJs, /"editor"/);
  assert.match(appJs, /window\.__qabStudioBridge/);
  assert.match(appJs, /d\.thumbnail\.mode === "custom"[\s\S]{0,120}"video-frame"/);

  // Documentary backend honors editorTimeline overrides & manual transitions
  const musicDir = path.resolve(AUTOMATION_ROOT, "public", "audio", "music");
  const applied = applyDocumentaryEditorTimeline({
    doc: { editorTimeline: { musicTrack: "none", showCaptions: false } },
    renderedBeats: [
      { id: "b1", transitionIn: "fade" },
      { id: "b2", transitionIn: "fade" },
    ],
    userTransitionsByIndex: new Map([[1, "whip-pan"]]),
    musicDir,
    defaultMusicSrc: "audio/music/doc-noir-piano.mp3",
    defaultMusicVolume: 0.085,
  });
  assert.equal(applied.beats[0].transitionIn, "fade");
  assert.equal(applied.beats[1].transitionIn, "whip-pan");
  assert.equal(applied.musicSrc, undefined);
  assert.equal(applied.musicBaseVolume, 0);
  assert.equal(applied.showCaptions, false);

  // Wisdom backend merges editor beat overrides without altering Whisper frame bounds
  const merged = applyWisdomEditorOverrides(
    [
      { id: "wb-1", startFrame: 0, endFrame: 120, sceneKind: "speaker-spotlight", headline: "Old", highlightWord: "OLD", accentColor: "#f59e0b" },
    ],
    [
      { sceneKind: "contrast-shift", headline: "Discipline Beats Talent", highlightWord: "DISCIPLINE", accentColor: "#e11d48" },
    ]
  );
  assert.equal(merged[0].startFrame, 0);
  assert.equal(merged[0].endFrame, 120);
  assert.equal(merged[0].sceneKind, "contrast-shift");
  assert.equal(merged[0].headline, "Discipline Beats Talent");
  assert.equal(merged[0].highlightWord, "DISCIPLINE");
  assert.equal(merged[0].accentColor, "#e11d48");

  const wfSrc = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "..", ".github", "workflows", "qab-autopilot.yml"), "utf8");
  const inputsSection = wfSrc.split("workflow_dispatch:")[1]?.split("\npermissions:")[0] || "";
  const inputKeys = inputsSection.match(/^\s{6}[a-z][a-z0-9_]*:/gm) || [];
  assert.ok(inputKeys.length <= 25, `Expected <= 25 workflow_dispatch inputs, got ${inputKeys.length}`);
});

test("Matte Studio Video Editor UI, Backend Editor Hub API, and open-source auto-editing engines", () => {
  const silenceLog = [
    "[silencedetect @ 0x1] silence_start: 2.50",
    "[silencedetect @ 0x1] silence_end: 4.10 | silence_duration: 1.60",
    "[silencedetect @ 0x1] silence_start: 8.00",
    "[silencedetect @ 0x1] silence_end: 9.20 | silence_duration: 1.20",
  ].join("\n");
  const keeps = parseSilenceDetectLog(silenceLog, 12.0, { minSilenceSec: 0.65, padSec: 0.12 });
  assert.equal(keeps.length, 3);
  assert.deepEqual(keeps[0], { startSec: 0, endSec: 2.62 });
  assert.deepEqual(keeps[1], { startSec: 3.98, endSec: 8.12 });
  assert.deepEqual(keeps[2], { startSec: 9.08, endSec: 12 });

  const sceneLog = [
    "[Parsed_showinfo_1] n:0 pts_time:0.20",
    "[Parsed_showinfo_1] n:1 pts_time:2.40",
    "[Parsed_showinfo_1] n:2 pts_time:3.10",
    "[Parsed_showinfo_1] n:3 pts_time:5.80",
  ].join("\n");
  const cuts = parseSceneCutTimestamps(sceneLog, { minGapSec: 1.5 });
  assert.deepEqual(cuts, [2.4, 5.8]);

  assert.equal(buildEditorGradeFilter("original"), "");
  assert.match(buildEditorGradeFilter("teal-amber"), /colorbalance/);
  assert.match(buildEditorGradeFilter("midnight"), /eq=contrast/);

  const edl = buildEditorEdl({
    title: "Discipline Cut",
    clips: [
      { headline: "Hook", durationSec: 4, narration: "Stay focused." },
      { headline: "Shift", durationSec: 5, narration: "Build daily." },
    ],
  });
  assert.match(edl, /TITLE: DISCIPLINE CUT/);
  assert.match(edl, /001\s+AX\s+V\s+C\s+00:00:00:00 00:00:04:00 00:00:00:00 00:00:04:00/);
  assert.match(edl, /002\s+AX\s+V\s+C\s+00:00:00:00 00:00:05:00 00:00:04:00 00:00:09:00/);

  const hubSrc = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "..", "docs", "api", "editor-hub.js"), "utf8");
  for (const act of ['"search-web"', '"import-url"', '"auto-edit"', '"status"']) {
    assert.ok(hubSrc.includes(act), `Missing action ${act} in docs/api/editor-hub.js`);
  }

  const cssSrc = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "..", "docs", "styles.css"), "utf8");
  assert.match(cssSrc, /#211f20/i);
  assert.match(cssSrc, /#f05454/i);
  assert.match(cssSrc, /#e3ec58/i);

  const html = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "..", "docs", "index.html"), "utf8");
  for (const id of [
    "nleGridToggleBtn",
    "nleAutoEditBtn",
    "nleAssetsDrawer",
    "nleInspectorDrawer",
    "nleZoomDial",
    "nlePlayheadPill",
  ]) {
    assert.ok(html.includes(`id="${id}"`), `Missing matte studio element id="${id}"`);
  }

  const editorSrc = fs.readFileSync(path.resolve(AUTOMATION_ROOT, "..", "docs", "editor.js"), "utf8");
  for (const fn of ["searchWebAssets", "importAnyWebUrl", "runAutoEditEngine", "exportLocalPreviewWebM"]) {
    assert.ok(editorSrc.includes(fn), `Missing editor function ${fn}`);
  }
});
