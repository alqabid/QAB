import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { renderMedia, selectComposition } from "@remotion/renderer";
import {
  PATHS,
  ffmpegPath,
  getRemotionChromiumOptions,
  loadCalendarRows,
  loadProcessedClips,
  probeMedia,
  runCommand,
  toKebab,
  tokens,
} from "./lib/env.mjs";
import { synthesizeSpeechToMp3 } from "./lib/tts.mjs";
import { writeEngineStatus } from "./lib/engine-status.mjs";
import { generateFreeLlmJson } from "./lib/free-llm.mjs";
import {
  buildAiResearchQueries,
  gatherEditorialVisuals,
  matchesEntityInFilename,
  scrapeArticleImages,
  searchDailymotionPersonAppearances,
  searchWikimediaCommonsImages,
  searchYouTubePersonAppearances,
} from "./lib/media-researcher.mjs";
import { buildXNewsFeedSpecs } from "./lib/x-trends.mjs";
import { downloadDirectXVideo, fetchFreeXPost, parseXPostUrl } from "./lib/x-media.mjs";
import { detectBestSceneStartSec, verifyClipWithQwenVision } from "./lib/vision-verify.mjs";
import { generateWan22Video } from "./lib/wan-video.mjs";
import { extractBestVideoFrameThumbnail } from "./lib/video-frame-thumb.mjs";
import {
  CATEGORY_META,
  buildViralHashtagsAndTags,
  enrichCaptionWordEmphasis,
  normalizeNewsCategory,
  normalizeNewsRegion,
} from "./lib/viral-meta.mjs";
import { measureAudioVolume, transcribeClip } from "./transcribe.mjs";
import { downloadClipToPath, downloadNewsVideoClip, queryYtDlpPlaylist } from "./scout.mjs";
import { buildCaptionPages } from "./direct.mjs";
import { getBundleUrl } from "./render-short.mjs";
import { checkYouTubeAuthFiles, formatGoogleApiError, uploadShortToYouTube } from "./upload-youtube.mjs";

const NEWS_QUEUE_PATH = path.join(PATHS.root || PATHS.workspace, "_queue", "news.json");
const FPS = 30;

const FEED_SOURCES = {
  world: [
    { name: "Sky News World", url: "https://feeds.skynews.com/feeds/rss/world.xml" },
    { name: "BBC World", url: "https://feeds.bbci.co.uk/news/world/rss.xml" },
    { name: "BBC News Video", url: "https://www.youtube.com/feeds/videos.xml?channel_id=UC16niRr50-MSBwiO3YDb3RA" },
    { name: "Sky News Video", url: "https://www.youtube.com/feeds/videos.xml?channel_id=UCoMdktPbSTixAyNGwb-UYkQ" },
    {
      name: "Google News World",
      url: "https://news.google.com/rss/headlines/section/topic/WORLD?hl=en-US&gl=US&ceid=US:en",
    },
  ],
  sports: [
    { name: "Sky News Sports", url: "https://feeds.skynews.com/feeds/rss/sports.xml" },
    { name: "BBC Sport", url: "https://feeds.bbci.co.uk/sport/rss.xml" },
    { name: "ESPN Top News", url: "https://www.espn.com/espn/rss/news" },
    { name: "ESPN Video", url: "https://www.youtube.com/feeds/videos.xml?channel_id=UCiWLfSweyRNmLpgEHekhoAg" },
    {
      name: "Google News Sports",
      url: "https://news.google.com/rss/headlines/section/topic/SPORTS?hl=en-US&gl=US&ceid=US:en",
    },
  ],
  entertainment: [
    { name: "Sky News Entertainment", url: "https://feeds.skynews.com/feeds/rss/entertainment.xml" },
    {
      name: "BBC Entertainment",
      url: "https://feeds.bbci.co.uk/news/entertainment_and_arts/rss.xml",
    },
    { name: "Entertainment Tonight Video", url: "https://www.youtube.com/feeds/videos.xml?channel_id=UCdtXPiqI2cLorKaPrfpKc4g" },
    {
      name: "Google News Entertainment",
      url: "https://news.google.com/rss/headlines/section/topic/ENTERTAINMENT?hl=en-US&gl=US&ceid=US:en",
    },
  ],
  politics: [
    { name: "Sky News Politics", url: "https://feeds.skynews.com/feeds/rss/politics.xml" },
    { name: "BBC Politics", url: "https://feeds.bbci.co.uk/news/politics/rss.xml" },
    {
      name: "Google News Politics",
      url: "https://news.google.com/rss/search?q=global+politics+OR+election+OR+summit+when:2d&hl=en-US&gl=US&ceid=US:en",
    },
  ],
  tech: [
    { name: "Sky News Tech", url: "https://feeds.skynews.com/feeds/rss/technology.xml" },
    { name: "BBC Technology", url: "https://feeds.bbci.co.uk/news/technology/rss.xml" },
    {
      name: "Google News Tech",
      url: "https://news.google.com/rss/headlines/section/topic/TECHNOLOGY?hl=en-US&gl=US&ceid=US:en",
    },
  ],
  genz: [
    {
      name: "Google News Rap & Culture",
      url: "https://news.google.com/rss/search?q=(rapper+OR+hip-hop+OR+Drake+OR+Kendrick+OR+Travis+Scott+OR+Playboi+Carti+OR+Billboard+OR+musician+OR+NBA+OR+NFL)+when:2d&hl=en-US&gl=US&ceid=US:en",
    },
    { name: "XXL Mag", url: "https://www.xxlmag.com/feed/" },
    { name: "Complex Video", url: "https://www.youtube.com/feeds/videos.xml?channel_id=UCE_--R1P5-kfBzHTca0dsnw" },
    { name: "Billboard Video", url: "https://www.youtube.com/feeds/videos.xml?channel_id=UCsVcseUYbYjldc-XgcsiEbg" },
    {
      name: "Google News Music & Athletes",
      url: "https://news.google.com/rss/search?q=(Afrobeats+OR+UK+rap+OR+Central+Cee+OR+Burna+Boy+OR+Tyla+OR+NBA+player+OR+athlete)+news+when:2d&hl=en-US&gl=US&ceid=US:en",
    },
  ],
  campus: [
    {
      name: "Google News Campus US",
      url: "https://news.google.com/rss/search?q=(university+OR+college+OR+high+school+OR+students+OR+campus+OR+NCAA)+news+when:2d&hl=en-US&gl=US&ceid=US:en",
    },
    {
      name: "Google News Campus UK & World",
      url: "https://news.google.com/rss/search?q=(students+OR+university+campus+OR+school)+UK+OR+Europe+OR+Africa+when:2d&hl=en-GB&gl=GB&ceid=GB:en",
    },
  ],
};

// Google Trends feeds are uncategorized; only used in "all" scans and strictly auto-classified by content.
const TRENDS_FEEDS = {
  global: [{ name: "Google Trends US", url: "https://trends.google.com/trending/rss?geo=US" }],
  us: [{ name: "Google Trends US", url: "https://trends.google.com/trending/rss?geo=US" }],
  uk: [{ name: "Google Trends UK", url: "https://trends.google.com/trending/rss?geo=GB" }],
  africa: [
    { name: "Google Trends Nigeria", url: "https://trends.google.com/trending/rss?geo=NG" },
    { name: "Google Trends South Africa", url: "https://trends.google.com/trending/rss?geo=ZA" },
  ],
  "middle-east": [{ name: "Google Trends UAE", url: "https://trends.google.com/trending/rss?geo=AE" }],
};

const REGION_CATEGORY_FEEDS = {
  us: {
    world: [
      {
        name: "Google News US",
        url: "https://news.google.com/rss/headlines/section/topic/NATION?hl=en-US&gl=US&ceid=US:en",
      },
      {
        name: "Google News US News",
        url: "https://news.google.com/rss/search?q=(United+States+OR+America+OR+Washington+OR+New+York+OR+California)+news+when:2d&hl=en-US&gl=US&ceid=US:en",
      },
    ],
    sports: [
      { name: "ESPN Top News", url: "https://www.espn.com/espn/rss/news" },
      {
        name: "Google News US Sports",
        url: "https://news.google.com/rss/headlines/section/topic/SPORTS?hl=en-US&gl=US&ceid=US:en",
      },
    ],
    entertainment: [
      {
        name: "Google News US Entertainment",
        url: "https://news.google.com/rss/headlines/section/topic/ENTERTAINMENT?hl=en-US&gl=US&ceid=US:en",
      },
      {
        name: "Google News US Celebrity",
        url: "https://news.google.com/rss/search?q=(Hollywood+OR+Billboard+OR+Grammy+OR+Netflix+OR+actor+OR+singer+OR+movie)+when:2d&hl=en-US&gl=US&ceid=US:en",
      },
    ],
    politics: [
      {
        name: "Google News US Politics",
        url: "https://news.google.com/rss/search?q=(White+House+OR+Congress+OR+Senate+OR+Supreme+Court+OR+Trump)+when:2d&hl=en-US&gl=US&ceid=US:en",
      },
    ],
    tech: [
      {
        name: "Google News US Tech",
        url: "https://news.google.com/rss/headlines/section/topic/TECHNOLOGY?hl=en-US&gl=US&ceid=US:en",
      },
    ],
    genz: [
      {
        name: "Google News US Rap & Culture",
        url: "https://news.google.com/rss/search?q=(US+rapper+OR+Drake+OR+Kendrick+OR+Travis+Scott+OR+NBA+OR+NFL+OR+musician)+when:2d&hl=en-US&gl=US&ceid=US:en",
      },
      { name: "XXL Mag", url: "https://www.xxlmag.com/feed/" },
    ],
    campus: [
      {
        name: "Google News Campus US",
        url: "https://news.google.com/rss/search?q=(university+OR+college+OR+high+school+OR+students+OR+campus+OR+NCAA)+when:2d&hl=en-US&gl=US&ceid=US:en",
      },
    ],
  },
  uk: {
    world: [
      { name: "BBC UK", url: "https://feeds.bbci.co.uk/news/uk/rss.xml" },
      { name: "Sky News UK", url: "https://feeds.skynews.com/feeds/rss/uk.xml" },
      {
        name: "Google News UK",
        url: "https://news.google.com/rss/search?q=(UK+OR+Britain+OR+London+OR+Manchester)+news+when:2d&hl=en-GB&gl=GB&ceid=GB:en",
      },
    ],
    sports: [
      { name: "BBC Sport", url: "https://feeds.bbci.co.uk/sport/rss.xml" },
      { name: "Sky News Sports", url: "https://feeds.skynews.com/feeds/rss/sports.xml" },
      {
        name: "Google News UK Sports",
        url: "https://news.google.com/rss/headlines/section/topic/SPORTS?hl=en-GB&gl=GB&ceid=GB:en",
      },
    ],
    entertainment: [
      {
        name: "BBC Entertainment",
        url: "https://feeds.bbci.co.uk/news/entertainment_and_arts/rss.xml",
      },
      { name: "Sky News Entertainment", url: "https://feeds.skynews.com/feeds/rss/entertainment.xml" },
      {
        name: "Google News UK Entertainment",
        url: "https://news.google.com/rss/headlines/section/topic/ENTERTAINMENT?hl=en-GB&gl=GB&ceid=GB:en",
      },
    ],
    politics: [
      { name: "BBC Politics", url: "https://feeds.bbci.co.uk/news/politics/rss.xml" },
      { name: "Sky News Politics", url: "https://feeds.skynews.com/feeds/rss/politics.xml" },
    ],
    tech: [
      {
        name: "Google News UK Tech",
        url: "https://news.google.com/rss/search?q=(UK+OR+Britain+OR+London)+(tech+OR+AI+OR+startup+OR+Ofcom+OR+cyber)+when:2d&hl=en-GB&gl=GB&ceid=GB:en",
      },
    ],
    genz: [
      {
        name: "Google News UK Culture",
        url: "https://news.google.com/rss/search?q=(Central+Cee+OR+Stormzy+OR+Skepta+OR+Dave+OR+Raye+OR+UK+rap+OR+grime+OR+Glastonbury)+when:2d&hl=en-GB&gl=GB&ceid=GB:en",
      },
    ],
    campus: [
      {
        name: "Google News UK Campus",
        url: "https://news.google.com/rss/search?q=(UK+university+OR+Oxford+OR+Cambridge+OR+GCSE+OR+A-level+OR+students)+when:2d&hl=en-GB&gl=GB&ceid=GB:en",
      },
    ],
  },
  europe: {
    world: [
      { name: "BBC Europe", url: "https://feeds.bbci.co.uk/news/world/europe/rss.xml" },
      {
        name: "Google News Europe",
        url: "https://news.google.com/rss/search?q=(Europe+OR+EU+OR+France+OR+Germany+OR+Spain+OR+Italy)+news+when:2d&hl=en-GB&gl=GB&ceid=GB:en",
      },
    ],
    sports: [
      {
        name: "Google News Europe Sports",
        url: "https://news.google.com/rss/search?q=(Champions+League+OR+La+Liga+OR+Bundesliga+OR+Serie+A+OR+Ligue+1+OR+Euro+football)+when:2d&hl=en-GB&gl=GB&ceid=GB:en",
      },
    ],
    entertainment: [
      {
        name: "Google News Europe Entertainment",
        url: "https://news.google.com/rss/headlines/section/topic/ENTERTAINMENT?hl=en-IE&gl=IE&ceid=IE:en",
      },
      {
        name: "Google News Europe Film & Music",
        url: "https://news.google.com/rss/search?q=(Cannes+OR+Eurovision+OR+Berlinale+OR+Venice+film+OR+Paris+concert+OR+European+singer)+when:2d&hl=en-GB&gl=GB&ceid=GB:en",
      },
    ],
    politics: [
      {
        name: "Google News Europe Politics",
        url: "https://news.google.com/rss/search?q=(European+Union+OR+Brussels+OR+Macron+OR+Germany+OR+Poland+OR+Ukraine+OR+NATO)+politics+when:2d&hl=en-GB&gl=GB&ceid=GB:en",
      },
    ],
    tech: [
      {
        name: "Google News Europe Tech",
        url: "https://news.google.com/rss/search?q=(EU+OR+Europe+OR+Germany+OR+France)+(AI+Act+OR+startup+OR+tech+OR+GDPR+OR+space)+when:2d&hl=en-GB&gl=GB&ceid=GB:en",
      },
    ],
    genz: [
      {
        name: "Google News Europe Culture",
        url: "https://news.google.com/rss/search?q=(European+rapper+OR+Eurovision+OR+Rosalia+OR+Aya+Nakamura+OR+football+star)+Europe+when:2d&hl=en-GB&gl=GB&ceid=GB:en",
      },
    ],
    campus: [
      {
        name: "Google News Europe Campus",
        url: "https://news.google.com/rss/search?q=(university+OR+students+OR+campus)+(France+OR+Germany+OR+Spain+OR+Italy+OR+Europe)+when:2d&hl=en-GB&gl=GB&ceid=GB:en",
      },
    ],
  },
  africa: {
    world: [
      { name: "BBC Africa", url: "https://feeds.bbci.co.uk/news/world/africa/rss.xml" },
      { name: "Channels TV Nigeria Video", url: "https://www.youtube.com/feeds/videos.xml?channel_id=UCEXGDNclvmg6RW0vipJYsTQ" },
      { name: "SABC News Video", url: "https://www.youtube.com/feeds/videos.xml?channel_id=UC8yH-uI81UUtEMDsowQyx1g" },
      {
        name: "Google News Africa",
        url: "https://news.google.com/rss/search?q=(Africa+OR+Nigeria+OR+Ghana+OR+%22South+Africa%22+OR+Kenya+OR+Ethiopia+OR+Morocco)+news+when:2d&hl=en-NG&gl=NG&ceid=NG:en",
      },
    ],
    sports: [
      {
        name: "Google News South Africa Sports",
        url: "https://news.google.com/rss/headlines/section/topic/SPORTS?hl=en-ZA&gl=ZA&ceid=ZA:en",
      },
      {
        name: "Google News Africa Sports",
        url: "https://news.google.com/rss/search?q=(Africa+OR+AFCON+OR+CAF+OR+%22Super+Eagles%22+OR+%22Bafana+Bafana%22+OR+%22Black+Stars%22+OR+Nigeria+OR+Ghana+OR+%22South+Africa%22+OR+Kenya+OR+Morocco)+(football+OR+soccer+OR+athletics+OR+basketball+OR+cricket+OR+rugby+OR+boxing)+when:2d&hl=en-NG&gl=NG&ceid=NG:en",
      },
    ],
    entertainment: [
      {
        name: "Google News Nigeria Entertainment",
        url: "https://news.google.com/rss/headlines/section/topic/ENTERTAINMENT?hl=en-NG&gl=NG&ceid=NG:en",
      },
      {
        name: "Google News Ghana Entertainment",
        url: "https://news.google.com/rss/headlines/section/topic/ENTERTAINMENT?hl=en-GH&gl=GH&ceid=GH:en",
      },
      {
        name: "Google News Kenya Entertainment",
        url: "https://news.google.com/rss/headlines/section/topic/ENTERTAINMENT?hl=en-KE&gl=KE&ceid=KE:en",
      },
      {
        name: "Google News South Africa Entertainment",
        url: "https://news.google.com/rss/headlines/section/topic/ENTERTAINMENT?hl=en-ZA&gl=ZA&ceid=ZA:en",
      },
      {
        name: "Google News Africa Entertainment",
        url: "https://news.google.com/rss/search?q=(Africa+OR+Nigeria+OR+Ghana+OR+%22South+Africa%22+OR+Kenya+OR+Afrobeats+OR+Nollywood+OR+Amapiano)+(music+OR+celebrity+OR+movie+OR+actor+OR+singer+OR+album+OR+concert)+when:2d&hl=en-US&gl=US&ceid=US:en",
      },
    ],
    politics: [
      { name: "BBC Africa", url: "https://feeds.bbci.co.uk/news/world/africa/rss.xml" },
      {
        name: "Google News Africa Politics",
        url: "https://news.google.com/rss/search?q=(Africa+OR+Nigeria+OR+Ghana+OR+%22South+Africa%22+OR+Kenya+OR+Ethiopia+OR+Sudan+OR+%22African+Union%22+OR+ECOWAS)+(president+OR+election+OR+parliament+OR+government+OR+minister+OR+court)+when:2d&hl=en-NG&gl=NG&ceid=NG:en",
      },
    ],
    tech: [
      {
        name: "Google News Africa Tech",
        url: "https://news.google.com/rss/search?q=(Africa+OR+Nigeria+OR+Lagos+OR+Kenya+OR+Nairobi+OR+%22South+Africa%22+OR+Ghana)+(tech+OR+startup+OR+fintech+OR+AI+OR+telecom+OR+cybersecurity)+when:2d&hl=en-NG&gl=NG&ceid=NG:en",
      },
    ],
    genz: [
      {
        name: "Google News Africa Gen Z & Afrobeats",
        url: "https://news.google.com/rss/search?q=(Afrobeats+OR+Amapiano+OR+%22Burna+Boy%22+OR+Wizkid+OR+Davido+OR+Rema+OR+Asake+OR+Tyla+OR+Tems+OR+%22Ayra+Starr%22+OR+Stonebwoy+OR+%22Shatta+Wale%22+OR+%22Black+Sherif%22)+when:2d&hl=en-NG&gl=NG&ceid=NG:en",
      },
      {
        name: "Google News Nigeria Entertainment",
        url: "https://news.google.com/rss/headlines/section/topic/ENTERTAINMENT?hl=en-NG&gl=NG&ceid=NG:en",
      },
    ],
    campus: [
      {
        name: "Google News Africa Campus",
        url: "https://news.google.com/rss/search?q=(university+OR+students+OR+campus+OR+school+OR+WAEC+OR+JAMB+OR+NSFAS+OR+UNILAG+OR+OAU+OR+KNUST)+(Nigeria+OR+Ghana+OR+%22South+Africa%22+OR+Kenya+OR+Africa)+when:2d&hl=en-NG&gl=NG&ceid=NG:en",
      },
    ],
  },
  "middle-east": {
    world: [
      { name: "BBC Middle East", url: "https://feeds.bbci.co.uk/news/world/middle_east/rss.xml" },
      { name: "Al Jazeera", url: "https://www.aljazeera.com/xml/rss/all.xml" },
      { name: "Al Jazeera Video", url: "https://www.youtube.com/feeds/videos.xml?channel_id=UCNye-wNBqNL5ZzHSJj3l8Bg" },
      {
        name: "Google News Middle East",
        url: "https://news.google.com/rss/search?q=(%22Middle+East%22+OR+Dubai+OR+Saudi+OR+Israel+OR+Qatar+OR+Egypt+OR+Lebanon)+news+when:2d&hl=en-US&gl=US&ceid=US:en",
      },
    ],
    sports: [
      {
        name: "Google News Middle East Sports",
        url: "https://news.google.com/rss/search?q=(%22Saudi+Pro+League%22+OR+%22Al-Hilal%22+OR+%22Al-Nassr%22+OR+%22Abu+Dhabi+GP%22+OR+Qatar+OR+Dubai+OR+UAE+OR+Saudi+OR+Egypt)+(football+OR+soccer+OR+F1+OR+boxing+OR+UFC+OR+tennis+OR+golf+OR+sport)+when:2d&hl=en-US&gl=US&ceid=US:en",
      },
    ],
    entertainment: [
      {
        name: "Google News Middle East Entertainment",
        url: "https://news.google.com/rss/search?q=(%22Middle+East%22+OR+Dubai+OR+%22Abu+Dhabi%22+OR+Saudi+OR+Riyadh+OR+Egypt+OR+Cairo+OR+Lebanon+OR+Beirut+OR+Arab)+(film+OR+cinema+OR+music+OR+singer+OR+concert+OR+festival+OR+actor+OR+celebrity)+when:2d&hl=en-US&gl=US&ceid=US:en",
      },
    ],
    politics: [
      { name: "BBC Middle East", url: "https://feeds.bbci.co.uk/news/world/middle_east/rss.xml" },
      { name: "Al Jazeera", url: "https://www.aljazeera.com/xml/rss/all.xml" },
    ],
    tech: [
      {
        name: "Google News Middle East Tech",
        url: "https://news.google.com/rss/search?q=(Dubai+OR+UAE+OR+Saudi+OR+Riyadh+OR+Qatar+OR+Israel)+(AI+OR+tech+OR+startup+OR+fintech+OR+cyber)+when:2d&hl=en-US&gl=US&ceid=US:en",
      },
    ],
    genz: [
      {
        name: "Google News Middle East Culture",
        url: "https://news.google.com/rss/search?q=(Dubai+OR+Saudi+OR+Egypt+OR+Lebanon+OR+%22Abu+Dhabi%22)+(music+OR+concert+OR+creator+OR+streamer+OR+gaming+OR+rapper)+when:2d&hl=en-US&gl=US&ceid=US:en",
      },
    ],
    campus: [
      {
        name: "Google News Middle East Campus",
        url: "https://news.google.com/rss/search?q=(university+OR+students+OR+campus)+(Dubai+OR+UAE+OR+Saudi+OR+Qatar+OR+Egypt)+when:2d&hl=en-US&gl=US&ceid=US:en",
      },
    ],
  },
};

const ALL_CATEGORIES = ["world", "sports", "entertainment", "politics", "tech", "genz", "campus"];

const FLUFF_HEADLINE_RE =
  /\b(pied-à-terre|lacquered walls|home decor|interior design|recipe|horoscope|crossword|wordle|gift guide|buying guide|best deals|holiday deals|core rules|warhammer|legions imperialis|might have bluetooth|lost tapes|five decades|a year later|winter choir|choir concert|band concert|school board|pta meeting|traffic alert|road closure|weather forecast|pollen count|county fair|zoning board|division iii|subdivision|obituary)\b/i;

const BETTING_OR_SPAM_HEADLINE_RE =
  /(?:\s*\|\s*(?:mp3|download|audio|lyrics|free)\b)|\b(prediction|betting tips|bet builder|lineups?\s*&\s*odds|\bodds\b|head-to-head|how to watch|where to watch|live stream|what channel|tv channel|parlay|moneyline|point spread|best bets|fantasy football|start 'em|sit 'em|buy\s*&\s*win|shopping festival|news and statistics|market size|genre keyword|box office mojo|connections hint|mp3\s+download|free\s+download|download\s+mp3|zip\s+download|song\s+download|audio\s+download|wav\s+download|lyrics|instrumental|ringtone|fakaza|tooxclusive|naijaloaded|type\s+beat|net\s+worth|coupon|promo\s+code|discount\s+code|giveaway)\b/i;

const NON_ENGLISH_MARKER_RE =
  /\b(le partite|di oggi|il calendario|gli orari|giornata|en vivo|última hora|actualité|nachrichten|futebol|partido de hoy)\b/i;

const SPORTS_TOPIC_RE =
  /(?:\b(?:fc|cf|sc|afc|united|city|rovers|athletic)\b[^\n]{0,30}\bvs\.?\b|\bvs\.?\b[^\n]{0,30}\b(?:fc|cf|sc|afc|united|city|rovers|athletic|clash|derby|highlights|recap|game\s+\d)\b)|\b(premier league|champions league|europa league|nations league|serie a|la liga|bundesliga|super lig|saudi pro league|al-hilal|al-nassr|al ain|kasimpasa|kasımpaşa|göztepe|goztepe|sassuolo|afcon|\bcaf\b|\bfifa\b|\buefa\b|\bnba\b|\bnfl\b|\bmlb\b|\bnhl\b|\bufc\b|\bf1\b|formula 1|grand prix|bafana bafana|super eagles|black stars|kaizer chiefs|orlando pirates|mamelodi sundowns|arsenal|chelsea|liverpool|man utd|manchester united|man city|barcelona|real madrid|quarterback|midfielder|striker|goalkeeper|playoffs|touchdown|wicket|cricket|tennis|boxing|relegation|hat-trick|penalty shootout|ballon d'or|globe soccer|footballer|soccer|goal\.com|espn|supersport|bbc sport|sky sports)\b/i;

const ENTERTAINMENT_TOPIC_RE =
  /\b(actor|actress|singer|rapper|hip-hop|musician|artiste|album|song|single|spotify|grammy|golden globe|golden globes|oscar|oscars|emmy|nollywood|hollywood|afrobeats|amapiano|concert|tour|premiere|box office|netflix|hbo|disney|movie|film|series|showrunner|celebrity|fashion icon|music video|streams|wizkid|burna boy|davido|rema|asake|tyla|tems|ayra starr|stonebwoy|shatta wale|black sherif|funke akindele|patience ozokwor|ini edo|sauti sol|bebe cool|jose chameleone|oprah|sean paul|drake|kendrick|usher|kanye|travis scott|playboi carti|sabrina carpenter|taylor swift|beyonce|rihanna|justin bieber|selena gomez|mindy kaling|harry potter|banksy)\b/i;

const CAMPUS_TOPIC_RE =
  /\b(university|college|campus|high school|students|student|undergraduate|professor|tuition|scholarship|waec|jamb|nsfas|unilag|\boau\b|knust|oxford|cambridge|harvard|\bncaa\b|school ranks|schools)\b/i;

const TECH_TOPIC_RE =
  /\b(ai|artificial intelligence|openai|anthropic|apple|google|microsoft|nvidia|tesla|spacex|android|iphone|cyberattack|ransomware|startup|fintech|crypto|bitcoin|chip|semiconductor|humanoid robot|robotics|software|smartphone|antitrust|earbuds)\b/i;

const POLITICS_TOPIC_RE =
  /\b(president|prime minister|parliament|senate|congress|election|minister|government|sanctions|ceasefire|treaty|diplomat|missile|military|troops|tariff|white house|kremlin|downing street|westminster|african union|ecowas|\bnato\b|supreme court|summit|bill|protest)\b/i;

const REGION_KEYWORDS = {
  africa:
    /\b(africa|african|nigeria|nigerian|lagos|abuja|ghana|ghanaian|accra|south africa|south african|johannesburg|cape town|pretoria|kenya|kenyan|nairobi|ethiopia|morocco|uganda|ugandan|kampala|tanzania|senegal|cameroon|ivory coast|zimbabwe|afrobeats|amapiano|nollywood|afcon|\becowas\b|african union|bafana|super eagles|black stars|kaizer chiefs|unilag|waec|jamb|nsfas|wizkid|burna boy|davido|rema|asake|tyla|tems|ayra starr|stonebwoy|shatta wale|black sherif|funke akindele|patience ozokwor|ini edo|sauti sol|bebe cool|jose chameleone)\b/i,
  "middle-east":
    /\b(middle east|middle-east|saudi|saudi arabia|riyadh|jeddah|uae|emirati|dubai|abu dhabi|qatar|doha|israel|israeli|gaza|palestin|iran|iranian|tehran|iraq|lebanon|beirut|egypt|egyptian|cairo|jordan|kuwait|oman|bahrain|syria|yemen|al-hilal|al-nassr|al ain|al-dawsari)\b/i,
  uk: /\b(uk|u\.k\.|britain|british|england|english|london|manchester|liverpool|birmingham|scotland|wales|welsh|westminster|downing street|nhs|wembley|bbc|prince william|king charles|stonehenge|glastonbury)\b/i,
  europe:
    /\b(europe|european|\beu\b|france|french|paris|germany|german|berlin|afd|spain|spanish|madrid|italy|italian|rome|serie a|sassuolo|turkey|turkish|kasimpasa|kasımpaşa|göztepe|goztepe|ireland|irish|dublin|ukraine|zelensky|lithuania|poland|brussels|eurovision|cannes)\b/i,
  us: /\b(u\.s\.|usa|united states|america|american|washington|white house|congress|senate|trump|biden|new york|los angeles|hollywood|california|texas|florida|miami|nba|nfl|mlb|nhl|ncaa|chargers|harbaugh|golden globe|golden globes|target|wahpeton)\b/i,
};

const SOURCE_REGION_HINTS = {
  africa:
    /\b(bbc africa|modern ghana|3news|pulse nigeria|guardian nigeria|punch|vanguard|the whistler|leadership|galaxy television|timeslive|iol|daily sun|mail & guardian|news24|supersport|citizen digital|techish kenya|uganda media|face2face africa|music in africa|business post nigeria|edugist|album talks|nigeria|ghana|kenya|south africa)\b/i,
  "middle-east": /\b(bbc middle east|al jazeera|gulf news|khaleej|arab news|egypt independent|tradearabia|uae)\b/i,
  uk: /\b(bbc uk|sky news uk|the guardian|the independent|the telegraph|bbc sport)\b/i,
  europe: /\b(bbc europe|irish independent|rte\.ie|france 24|euronews)\b/i,
  us: /\b(espn|today\.com|usa today|xxl mag|google news us|google trends us)\b/i,
};

export function isValidNewsHeadline(headline = "", sourceName = "") {
  const h = String(headline || "").trim();
  const s = String(sourceName || "").trim();
  if (!h || h.length < 24) return false;
  const words = h.replace(/[^\w\s'-]/g, " ").split(/\s+/).filter(Boolean);
  if (words.length < 4) return false;
  if (FLUFF_HEADLINE_RE.test(h)) return false;
  if (BETTING_OR_SPAM_HEADLINE_RE.test(`${h} ${s}`)) return false;
  if (NON_ENGLISH_MARKER_RE.test(h)) return false;
  const nonAsciiLetters = (h.match(/[\u0400-\u04FF\u0600-\u06FF\u4E00-\u9FFF]/g) || []).length;
  if (nonAsciiLetters > 3) return false;
  return true;
}

export function inferAccurateCategory(item = {}, feedCat = "world") {
  const txt = `${item?.headline || ""} ${item?.summary || ""} ${item?.sourceName || ""}`;
  const isSports = SPORTS_TOPIC_RE.test(txt);
  const isEnt = ENTERTAINMENT_TOPIC_RE.test(txt);
  const isCampus = CAMPUS_TOPIC_RE.test(txt);
  const isTech = TECH_TOPIC_RE.test(txt);
  const isPol = POLITICS_TOPIC_RE.test(txt);

  if (isSports) {
    if (feedCat === "campus" && isCampus) return "campus";
    if (feedCat === "genz" && isEnt) return "genz";
    if (feedCat === "world" && /\b(murdered|killed|arrested|convicted|dead)\b/i.test(item?.headline || "")) {
      return "world";
    }
    return "sports";
  }
  if (feedCat === "genz") {
    if (isPol && !isEnt) return "politics";
    if (isCampus && !isEnt) return "campus";
    return isEnt || /\b(rapper|artist|athlete|viral|tiktok|streamer|youtuber)\b/i.test(txt)
      ? "genz"
      : "entertainment";
  }
  if (feedCat === "campus") {
    return isCampus ? "campus" : isPol ? "politics" : isEnt ? "entertainment" : "world";
  }
  if (feedCat === "auto") {
    if (isEnt) return "entertainment";
    if (isCampus) return "campus";
    if (isTech) return "tech";
    if (isPol) return "politics";
    return "world";
  }
  if (isEnt && !isPol) return "entertainment";
  if (isCampus && feedCat !== "politics") return "campus";
  if (feedCat === "entertainment" && isPol && !isEnt) return "politics";
  if (feedCat === "tech" && !isTech && isPol) return "politics";
  return FEED_SOURCES[feedCat] ? feedCat : "world";
}

export function detectRegionsInText(headline = "", summary = "", sourceName = "") {
  const body = `${headline || ""} ${summary || ""}`;
  const textRegions = new Set();
  for (const [reg, re] of Object.entries(REGION_KEYWORDS)) {
    if (re.test(body)) textRegions.add(reg);
  }
  const sourceRegions = new Set();
  for (const [reg, re] of Object.entries(SOURCE_REGION_HINTS)) {
    if (re.test(String(sourceName || ""))) sourceRegions.add(reg);
  }
  return { textRegions, sourceRegions };
}

export function matchesRegionTruth(item = {}, reqRegion = "global") {
  const { textRegions, sourceRegions } = detectRegionsInText(
    item?.headline,
    item?.summary,
    item?.sourceName
  );
  if (reqRegion === "global") {
    return {
      ok: true,
      resolvedRegion:
        textRegions.size === 1 ? Array.from(textRegions)[0] : sourceRegions.size === 1 ? Array.from(sourceRegions)[0] : "global",
    };
  }
  if (textRegions.has(reqRegion)) {
    return { ok: true, resolvedRegion: reqRegion };
  }
  if (textRegions.size > 0) {
    return { ok: false, resolvedRegion: Array.from(textRegions)[0] };
  }
  if (sourceRegions.has(reqRegion)) {
    return { ok: true, resolvedRegion: reqRegion };
  }
  return { ok: false, resolvedRegion: "global" };
}

export function buildFeedSpecs(reqCat = "all", reqRegion = "global") {
  const specs = [];
  if (reqRegion !== "global" && REGION_CATEGORY_FEEDS[reqRegion]) {
    const table = REGION_CATEGORY_FEEDS[reqRegion];
    if (reqCat !== "all" && table[reqCat]) {
      for (const feed of table[reqCat]) {
        specs.push({ ...feed, feedCategory: reqCat, feedRegion: reqRegion });
      }
    } else {
      for (const cat of ALL_CATEGORIES) {
        const list = table[cat] || [];
        if (list[0]) specs.push({ ...list[0], feedCategory: cat, feedRegion: reqRegion });
      }
      for (const feed of TRENDS_FEEDS[reqRegion] || []) {
        specs.push({ ...feed, feedCategory: "auto", feedRegion: reqRegion });
      }
    }
    return specs;
  }
  const cats = reqCat !== "all" && FEED_SOURCES[reqCat] ? [reqCat] : ALL_CATEGORIES;
  for (const cat of cats) {
    for (const feed of FEED_SOURCES[cat] || []) {
      specs.push({ ...feed, feedCategory: cat, feedRegion: "global" });
    }
  }
  if (reqCat === "all") {
    for (const feed of TRENDS_FEEDS.global || []) {
      specs.push({ ...feed, feedCategory: "auto", feedRegion: "global" });
    }
  }
  return specs;
}

const NON_ENTITY_STOPWORDS = new Set([
  "The", "This", "That", "After", "Before", "Amid", "Over", "Under", "Inside", "Breaking",
  "World", "Sports", "News", "Politics", "Entertainment", "Watch", "Live", "Why", "How",
  "What", "When", "Where", "Could", "Would", "Should", "First", "New", "Report", "Reports",
  "Reveals", "Says", "Said", "Gets", "Make", "Makes", "Monday", "Tuesday", "Wednesday",
  "Thursday", "Friday", "Saturday", "Sunday", "January", "February", "March", "April",
  "May", "June", "July", "August", "September", "October", "November", "December",
  "Google News", "BBC News", "BBC Sport", "Associated Press", "Reuters", "ESPN", "CNN",
  "Euro", "Dollar", "Pound", "Champions", "Premier", "League", "World Cup",
  "United States", "United Kingdom", "Breaking News", "Sky News", "Fox News", "The Guardian",
  "Daily Mail", "New York", "Behind", "Page Six", "Al Jazeera", "ANI News", "NBC News",
  "Ars Technica", "TrueAchievements", "TradingView", "Newsday", "Deccan Herald",
]);

const EDGE_ENTITY_STOPWORDS = new Set([
  "the", "see", "can", "for", "right", "you", "how", "why", "behind", "after", "before",
  "amid", "over", "under", "new", "news", "post", "herald", "times", "journal", "six",
  "sport", "sports", "ap", "bbc", "reuters", "al", "jazeera", "ani", "nbc", "cnn", "espn",
  "sky", "ars", "technica", "trueachievements", "tradingview", "newsday", "press", "play",
  "watch", "live", "read", "more", "here", "what", "who", "where", "when", "will", "says",
  "said", "tells", "with", "from", "into", "about", "tries", "save", "his", "her", "free",
  "mother", "woman", "london", "deccan", "global", "invest", "page",
  "in", "on", "at", "to", "by", "of", "as", "is", "are", "was", "were",
  "former", "south", "north", "east", "west", "african", "american", "british",
  "nigerian", "ghanaian", "kenyan", "ugandan", "honoured", "honored", "meets",
  "tribute", "sets", "hits", "leads", "wins", "brings", "clears", "lauds", "urges",
  "laments", "admonishes", "announces", "reveals", "shares", "scores", "drops",
  "gifts", "fears", "calls", "warns", "slams", "takes", "makes", "becomes",
  "state", "city", "county", "province", "region", "tour", "concert", "festival",
  "premiere", "awards", "title", "fans", "star", "stars", "singer", "actor", "rapper",
  "africa", "nigeria", "ghana", "kenya", "uganda", "johannesburg", "lagos", "accra",
  "nairobi", "osun", "ablekuma", "mzansi",
  "first", "last", "next", "second", "third", "golden", "globe", "globes", "nomination",
  "nominations", "oscar", "oscars", "grammy", "grammys", "emmy", "emmys",
  "want", "without", "better", "way", "consider", "build", "around", "lays", "out",
  "media", "test", "zero", "drama", "blueprint", "guard", "roster", "strengthen",
  "commentator", "winter", "games", "olympic", "netflix", "nvidia", "broadcom",
]);

const TOPIC_STOPWORDS = new Set([
  "says", "said", "after", "over", "with", "from", "into", "that", "this", "will", "have",
  "been", "amid", "news", "report", "reports", "update", "live", "watch", "breaking",
  "could", "would", "should", "about", "their", "there", "they", "what", "when", "where",
  "which", "while", "more", "than", "then", "also", "just", "most", "some", "into", "onto",
  "against", "during", "first", "latest", "story", "Video", "video",
]);

const BANNED_OPENING_RE =
  /^(?:here(?:'s| is)\s+what\s+(?:just\s+)?happened|everyone\s+is\s+talking\s+about|you\s+won(?:'|o)?t\s+believe|breaking\s+news(?:\s+today)?|today\s+we(?:'re|\s+are)\s+(?:talking|looking)\s+(?:about|at)|in\s+shocking\s+news|let(?:'s| us)\s+(?:take\s+a\s+look|dive\s+in)|in\s+a\s+(?:stunning|shocking)\s+turn)[,:.\s-]+/i;

const CLICHE_FILLER_RE =
  /\b(?:only\s+time\s+will\s+tell|everyone\s+is\s+(?:now\s+)?watching\s+(?:closely\s+)?(?:to\s+see\s+)?how\s+this|reminds\s+us\s+all\s+of|comment\s+below|what\s+do\s+you\s+think|stay\s+tuned\s+for\s+more)\b/i;

export function extractTopicTokens(headline = "") {
  return String(headline || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/['’]s\b/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !TOPIC_STOPWORDS.has(w));
}

export function isSimilarHeadline(a = "", b = "") {
  const normA = String(a || "").toLowerCase().trim();
  const normB = String(b || "").toLowerCase().trim();
  if (!normA || !normB) return false;
  if (normA === normB) return true;
  const setA = new Set(extractTopicTokens(normA));
  const setB = new Set(extractTopicTokens(normB));
  if (setA.size === 0 || setB.size === 0) return false;
  let shared = 0;
  for (const tok of setA) {
    if (setB.has(tok)) shared++;
  }
  const union = setA.size + setB.size - shared;
  const jaccard = shared / Math.max(1, union);
  const minSize = Math.min(setA.size, setB.size);
  return jaccard >= 0.5 || shared >= 4 || (minSize <= 5 && shared >= 3);
}

export function sanitizeNewsBeats(rawBeats = [], headline = "", sourceName = "") {
  const kept = [];
  const prevSets = [];
  const cleanHead = String(headline || "").trim();
  const cleanSrc = String(sourceName || "").toLowerCase().trim();

  for (const raw of Array.isArray(rawBeats) ? rawBeats : []) {
    let txt = String(raw?.text || "").replace(/\s+/g, " ").trim();
    txt = txt.replace(BANNED_OPENING_RE, "").trim();
    if (!txt) continue;
    const normTxt = txt.toLowerCase().replace(/[.!?]+$/, "").trim();
    if (cleanSrc && normTxt === cleanSrc) continue;
    const wordCount = txt.split(/\s+/).filter(Boolean).length;
    if (wordCount < 4) continue;

    txt = txt.charAt(0).toUpperCase() + txt.slice(1);

    const tokensSet = new Set(extractTopicTokens(txt));
    const isDuplicate = prevSets.some((prev) => {
      if (tokensSet.size === 0 || prev.size === 0) return false;
      let shared = 0;
      for (const tok of tokensSet) if (prev.has(tok)) shared++;
      const jaccard = shared / Math.max(1, tokensSet.size + prev.size - shared);
      return jaccard >= 0.52;
    });
    if (isDuplicate) continue;

    prevSets.push(tokensSet);
    kept.push({ ...raw, text: txt });
  }

  // Drop empty cliché filler beats unless doing so leaves fewer than 2 beats
  const nonFiller = kept.filter((b) => !CLICHE_FILLER_RE.test(b.text));
  const finalBeats = nonFiller.length >= 2 ? nonFiller : kept;

  if (finalBeats.length === 0 && cleanHead) {
    finalBeats.push({ id: "beat-1", text: cleanHead });
  }

  return finalBeats.map((b, idx) => ({
    ...b,
    id: b.id || `beat-${idx + 1}`,
    layout: b.layout || (idx % 2 === 1 ? "split" : "full"),
    transition: "none",
    sfx: b.sfx || (idx === 0 ? "boom" : "none"),
  }));
}

function readJsonSafe(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch {
    return fallback;
  }
}

const ARCHIVED_NEWS_STATUSES = new Set([
  "PUBLISHED",
  "DISMISSED",
  "RENDERED",
  "SKIPPED_NO_VIDEO",
  "SKIPPED_NO_MEDIA",
  "FAILED",
  "CLEARED",
]);
const STALE_APPROVED_NEWS_MS = 2 * 60 * 60 * 1000;
const STALE_PENDING_NEWS_MS = 36 * 3600 * 1000;

function readNewsDb({ activePublishId = "" } = {}) {
  const raw = readJsonSafe(NEWS_QUEUE_PATH, { updatedAt: "", stories: [], history: [] });
  const historyMap = new Map();
  for (const h of Array.isArray(raw.history) ? raw.history : []) {
    if (h?.id && !historyMap.has(h.id)) historyMap.set(h.id, h);
  }
  const activeStories = [];
  const now = Date.now();
  for (const s of Array.isArray(raw.stories) ? raw.stories : []) {
    if (!s?.id) continue;
    const stUpper = String(s.status || "PENDING").toUpperCase();
    const approvedTs = Date.parse(s.updatedAt || s.createdAt || "");
    const isStaleApproved =
      stUpper === "APPROVED" &&
      s.id !== activePublishId &&
      !Number.isNaN(approvedTs) &&
      now - approvedTs > STALE_APPROVED_NEWS_MS;
    const pubTs = Date.parse(s.pubDate || s.createdAt || "");
    const isExpiredPending =
      stUpper === "PENDING" &&
      s.id !== activePublishId &&
      !Number.isNaN(pubTs) &&
      now - pubTs > STALE_PENDING_NEWS_MS;
    if (isExpiredPending) continue;
    if (ARCHIVED_NEWS_STATUSES.has(stUpper) || isStaleApproved) {
      if (!historyMap.has(s.id)) {
        historyMap.set(s.id, {
          id: s.id,
          headline: s.headline,
          category: s.category || "world",
          status: isStaleApproved ? "CLEARED" : stUpper,
          youtubeUrl: s.youtubeUrl || "",
          finishedAt: s.updatedAt || new Date().toISOString(),
        });
      }
    } else if (!historyMap.has(s.id)) {
      activeStories.push(s);
    }
  }
  return {
    updatedAt: raw.updatedAt || "",
    stories: activeStories,
    history: Array.from(historyMap.values()).slice(0, 500),
  };
}

function writeNewsDb(db) {
  fs.mkdirSync(path.dirname(NEWS_QUEUE_PATH), { recursive: true });
  const history = (db.history || []).slice(0, 500);
  fs.writeFileSync(
    NEWS_QUEUE_PATH,
    JSON.stringify(
      {
        updatedAt: new Date().toISOString(),
        stories: (db.stories || []).slice(0, 45),
        history,
      },
      null,
      2
    ),
    "utf8"
  );
}

function decodeHtml(str) {
  return String(str || "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractXmlTag(block, tag) {
  const m = block.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, "i"));
  return m ? m[1].trim() : "";
}

function extractRssImage(block) {
  const patterns = [
    /<media:thumbnail[^>]+url=["']([^"']+)["']/i,
    /<media:content[^>]+url=["']([^"']+)["']/i,
    /<enclosure[^>]+url=["']([^"']+\.(?:jpg|jpeg|png|webp)[^"']*)["']/i,
    /<ht:picture>([^<]+)<\/ht:picture>/i,
  ];
  for (const re of patterns) {
    const m = block.match(re);
    if (m?.[1] && /^https?:\/\//i.test(m[1])) {
      return decodeHtml(m[1]);
    }
  }
  const imgTag = block.match(/src=["'](https?:\/\/[^"']+\.(?:jpg|jpeg|png|webp)[^"']*)["']/i);
  return imgTag?.[1] || "";
}

export function cleanRssHeadline(raw = "") {
  return String(raw || "")
    .replace(/\s+/g, " ")
    .replace(/(?:\s+|(?<=[a-z0-9]))By\s+[A-Z][a-z]+(?:\s+[A-Z][a-z]+){0,2}(?:,\s*[A-Z]{2,8})?\s*$/, "")
    .replace(/\s+[-|]\s*(?:GNA|NAN|AFP|Reuters|AP|BBC|CNN)\s*$/i, "")
    .trim();
}

export function parseFeedXml(xml, feedName, category) {
  const items = [];
  const rawXml = String(xml || "");
  for (const m of rawXml.matchAll(/<entry>([\s\S]*?)<\/entry>/gi)) {
    const block = m[1];
    const ytVid = decodeHtml(extractXmlTag(block, "yt:videoId"));
    if (!ytVid) continue;
    const rawTitle = cleanRssHeadline(decodeHtml(extractXmlTag(block, "title")));
    if (!rawTitle || rawTitle.length < 14) continue;
    if (/\b#shorts\b/i.test(rawTitle)) continue;
    const pubDate = decodeHtml(extractXmlTag(block, "published") || extractXmlTag(block, "updated"));
    const parsedTs = pubDate ? Date.parse(pubDate) : NaN;
    const thumbMatch = /<media:thumbnail[^>]+url=["']([^"']+)["']/i.exec(block);
    const heroImageUrl =
      (thumbMatch?.[1] && /^https?:\/\//i.test(thumbMatch[1]) ? decodeHtml(thumbMatch[1]) : "") ||
      `https://i.ytimg.com/vi/${ytVid}/hqdefault.jpg`;
    const authorName = decodeHtml(extractXmlTag(block, "name")) || feedName;
    const rawDesc = decodeHtml(extractXmlTag(block, "media:description")).slice(0, 320);
    const videoUrl = `https://www.youtube.com/watch?v=${ytVid}`;
    items.push({
      category,
      headline: rawTitle,
      sourceName: authorName.replace(/\s+Video$/i, "") || feedName,
      sourceUrl: videoUrl,
      videoRefUrl: videoUrl,
      isVideoFirst: true,
      pubDate,
      pubTimestamp: Number.isNaN(parsedTs) ? Date.now() : parsedTs,
      summary: rawDesc.length >= 28 ? rawDesc : "",
      heroImageUrl,
      isTrending: false,
      approxTraffic: "",
    });
  }
  const matches = rawXml.matchAll(/<item>([\s\S]*?)<\/item>/gi);
  for (const m of matches) {
    const block = m[1];
    const pubDate = decodeHtml(extractXmlTag(block, "pubDate"));
    const parsedTs = pubDate ? Date.parse(pubDate) : NaN;
    const approxTraffic = decodeHtml(extractXmlTag(block, "ht:approx_traffic"));
    const newsBlock = extractXmlTag(block, "ht:news_item");

    if (newsBlock) {
      const nt = cleanRssHeadline(decodeHtml(extractXmlTag(newsBlock, "ht:news_item_title")));
      const nu = decodeHtml(extractXmlTag(newsBlock, "ht:news_item_url"));
      const ns = decodeHtml(extractXmlTag(newsBlock, "ht:news_item_source"));
      const np = decodeHtml(extractXmlTag(newsBlock, "ht:news_item_picture")) || extractRssImage(block);
      if (nt && nt.length >= 14) {
        items.push({
          category,
          headline: nt,
          sourceName: ns || feedName,
          sourceUrl: nu || decodeHtml(extractXmlTag(block, "link")),
          pubDate,
          pubTimestamp: Number.isNaN(parsedTs) ? Date.now() : parsedTs,
          summary: decodeHtml(extractXmlTag(newsBlock, "ht:news_item_snippet")).slice(0, 280),
          heroImageUrl: np,
          isTrending: true,
          approxTraffic,
        });
        continue;
      }
    }

    const rawTitle = decodeHtml(extractXmlTag(block, "title"));
    if (!rawTitle || rawTitle.length < 14) continue;
    const link = decodeHtml(extractXmlTag(block, "link"));
    const rawDesc = extractXmlTag(block, "description");
    const explicitSource = decodeHtml(extractXmlTag(block, "source"));
    const heroImageUrl = extractRssImage(block);

    let headline = rawTitle;
    let sourceName = explicitSource || feedName;
    const dashIdx = rawTitle.lastIndexOf(" - ");
    if (dashIdx > 18) {
      headline = rawTitle.slice(0, dashIdx).trim();
      if (!explicitSource) {
        sourceName = rawTitle.slice(dashIdx + 3).trim();
      }
    }
    headline = cleanRssHeadline(headline);
    if (!headline || headline.length < 14) continue;

    const isGoogleLinkSoup =
      /<ol|<li|news\.google\.com\/rss\/articles|&nbsp;<font/i.test(rawDesc);
    const decodedDesc = isGoogleLinkSoup ? "" : decodeHtml(rawDesc).slice(0, 320);
    const cleanSummary =
      !decodedDesc ||
      decodedDesc.length < 28 ||
      decodedDesc.toLowerCase() === sourceName.toLowerCase() ||
      decodedDesc.toLowerCase() === `${sourceName.toLowerCase()} see`
        ? ""
        : decodedDesc;

    items.push({
      category,
      headline,
      sourceName,
      sourceUrl: link,
      pubDate,
      pubTimestamp: Number.isNaN(parsedTs) ? Date.now() : parsedTs,
      summary: cleanSummary,
      heroImageUrl,
      isTrending: false,
      approxTraffic: "",
    });
  }
  return items;
}

export function extractNamedEntities(text = "") {
  const clean = String(cleanRssHeadline(text) || "").replace(/['’]s\b/g, " , ");
  const found = [];
  const seen = new Set();

  const badInnerWordRe =
    /^(?:she|he|they|we|you|over|under|with|from|into|about|for|and|the|this|that|record-setting|taking|fighting|reveals|performs|honoured|honored|according|campuses|murderer|chief|chieftaincy|breaking)$/i;

  // Multi-word Proper Nouns first (e.g. "Taylor Swift", "Kunle Afod", "Bebe Cool", "Mindy Kaling")
  const multiRe = /\b([A-Z][a-zA-Z0-9-]{1,16}(?:\s+(?:de|van|von|al-|El|Mc|O')?[A-Z][a-zA-Z0-9-]{1,16}){1,2})\b/g;
  for (const m of clean.matchAll(multiRe)) {
    let words = m[1].trim().split(/\s+/);
    while (words.length > 0 && EDGE_ENTITY_STOPWORDS.has(words[0].toLowerCase())) words.shift();
    while (words.length > 0 && EDGE_ENTITY_STOPWORDS.has(words[words.length - 1].toLowerCase())) words.pop();
    if (words.length < 2) continue;
    if (words.some((w) => badInnerWordRe.test(w))) continue;
    const candidate = words.join(" ");
    if (NON_ENTITY_STOPWORDS.has(candidate)) continue;
    const key = candidate.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    found.push(candidate);
  }

  // Known leagues/orgs or notable single-word artists ONLY (never arbitrary Title-Case nouns)
  const knownSingleRe =
    /\b(Wizkid|Davido|Rema|Asake|Tyla|Tems|Usher|Drake|Kendrick|Beyonce|Rihanna|Madonna|Shakira|Ronaldo|Messi|Mbappe|Zelensky|Putin|Trump|Biden|Stonebwoy|Sarkodie|Hunnyboy|Reinna|AratheJay|NBA|NFL|UFC|FIFA|UEFA|NASA|NATO)\b/g;
  for (const m of clean.matchAll(knownSingleRe)) {
    if (found.length >= 4) break;
    const candidate = m[1].trim();
    const key = candidate.toLowerCase();
    if (Array.from(seen).some((s) => s.includes(key))) continue;
    seen.add(key);
    found.push(candidate);
  }

  return found.slice(0, 4);
}

const wikiCache = new Map();

export async function resolveWikipediaPortrait(entityName) {
  const cleanName = sanitizePersonName(entityName);
  const key = cleanName.toLowerCase();
  if (!key || key.length < 3 || !isValidPersonCandidate(cleanName)) return null;
  if (wikiCache.has(key)) return wikiCache.get(key);

  const headers = {
    "User-Agent": "QAB-NewsStudio/1.0 (https://github.com/alqabid/QAB)",
    Accept: "application/json",
  };

  try {
    const searchCtrl = new AbortController();
    const searchTimer = setTimeout(() => searchCtrl.abort(), 5000);
    const searchUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
      cleanName
    )}&srlimit=1&format=json`;
    const sRes = await fetch(searchUrl, { headers, signal: searchCtrl.signal });
    clearTimeout(searchTimer);
    if (!sRes.ok) {
      wikiCache.set(key, null);
      return null;
    }
    const sJson = await sRes.json();
    const hitTitle = sJson?.query?.search?.[0]?.title;
    if (!hitTitle) {
      wikiCache.set(key, null);
      return null;
    }

    const sumCtrl = new AbortController();
    const sumTimer = setTimeout(() => sumCtrl.abort(), 5000);
    const sumUrl = `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(
      hitTitle.replace(/ /g, "_")
    )}`;
    const sumRes = await fetch(sumUrl, { headers, signal: sumCtrl.signal });
    clearTimeout(sumTimer);
    if (!sumRes.ok) {
      wikiCache.set(key, null);
      return null;
    }
    const summary = await sumRes.json();
    const summaryTitle = String(summary.title || hitTitle || "").trim();
    const titleMatched =
      matchesPersonInTitle(hitTitle, cleanName) ||
      matchesPersonInTitle(summaryTitle, cleanName) ||
      matchesEntityInFilename(hitTitle, cleanName) ||
      matchesEntityInFilename(summaryTitle, cleanName);
    if (!titleMatched) {
      wikiCache.set(key, null);
      return null;
    }

    const desc = String(summary.description || "");
    if (
      /\b(newspaper|news agency|television network|website|magazine|publication|broadcasting|currency|banknote|calendar year|day of the week|disambiguation|month of the year|unit of)\b/i.test(
        desc
      )
    ) {
      wikiCache.set(key, null);
      return null;
    }
    const imageUrl = summary?.originalimage?.source || summary?.thumbnail?.source || "";
    const result = imageUrl
      ? {
          name: cleanName,
          canonicalTitle: summaryTitle || hitTitle,
          role: desc.slice(0, 46),
          imageUrl,
        }
      : null;
    wikiCache.set(key, result);
    return result;
  } catch {
    wikiCache.set(key, null);
    return null;
  }
}

const GENERIC_NEWS_STOPWORDS = new Set([
  "news", "clip", "clips", "video", "footage", "interview", "press", "conference",
  "live", "watch", "report", "reports", "today", "breaking", "official", "speech",
  "remarks", "statement", "world", "politics", "sports", "entertainment", "tech",
  "calls", "says", "said", "tells", "over", "with", "from", "about", "that", "this",
  "will", "have", "been", "after", "before", "amid", "into", "more", "peer", "cover",
  "under", "their", "would", "could", "should", "update", "story", "latest",
]);

export function extractDistinctiveTopicWords(text = "") {
  const tokensList = String(text || "")
    .toLowerCase()
    .replace(/['’]s\b/g, "")
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 4 && !GENERIC_NEWS_STOPWORDS.has(w));
  return Array.from(new Set(tokensList));
}

const OLD_VIDEO_REFERENCE_RE =
  /\b(throwback|old video|old clip|resurfaced|from 19\d\d|from 20[01]\d|from 202[0-4]|years ago|decades ago|archive footage|classic clip|lost tapes)\b/i;

export function storyReferencesOldVideo(story = {}) {
  const txt = `${story?.headline || ""} ${story?.summary || ""}`;
  return OLD_VIDEO_REFERENCE_RE.test(txt);
}

const NON_PERSON_ROLE_RE =
  /\b(film|movie|award|accolade|ceremony|album|song|single|television|series|company|corporation|city|country|state|capital|municipality|province|region|island|river|mountain|town|village|suburb|club|team|league|stadium|building|university|organization|festival|event|tournament|software|game|video game|brand|product)\b/i;

const NON_PERSON_ENTITY_NAME_RE =
  /\b(golden globe|golden globes|oscar|oscars|grammy|grammys|emmy|emmys|the odyssey|odyssey|super bowl|world cup|premier league|champions league|europa league|nations league|white house|supreme court|billboard|afrobeats|amapiano|nollywood|hollywood|united states|united kingdom|south africa|middle east|new york|los angeles|abu dhabi|johannesburg|lagos|accra|nairobi|nigeria|ghana|kenya|uganda|africa|ablekuma|osun state)\b/i;

const TRAILING_VERB_OR_NOUN_STRIP_RE =
  /\s+(?:Honoured|Honored|Tribute|Meets|Sets|Hits|Clears|Lauds|Urges|Brings|Scores|Reveals|Announces|Shares|Drops|Laments|Admonishes)$/i;

const INVALID_PERSON_PREFIX_RE =
  /^(?:Former|In|On|At|To|By|Of|As|Is|Are|Was|Were|South|North|East|West|African|Nigerian|Ghanaian|Kenyan|Ugandan|American|British|State|City|County|Mzansi|Ablekuma|Johannesburg|Lagos|Accra|Nairobi)\b/i;

function sanitizePersonName(raw = "") {
  let clean = String(raw || "")
    .replace(/(?:\s+|(?<=[a-z]))By\s+[A-Z].*$/, "")
    .replace(/\s+/g, " ")
    .trim();
  for (let i = 0; i < 2; i++) {
    clean = clean.replace(TRAILING_VERB_OR_NOUN_STRIP_RE, "").trim();
  }
  return clean;
}

function normalizeMatchText(str = "") {
  return String(str || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/['’]s\b/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function escapeRegExp(str = "") {
  return String(str || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function isValidPersonCandidate(name = "", role = "") {
  const clean = sanitizePersonName(name);
  if (!clean || clean.length < 3) return false;
  if (/^(?:NBA|NFL|UFC|FIFA|UEFA|NASA|NATO|UN|AI|WRU|AFC|EU|UK|US|USA)$/i.test(clean)) return false;
  if (NON_ENTITY_STOPWORDS.has(clean)) return false;
  if (NON_PERSON_ENTITY_NAME_RE.test(clean)) return false;
  if (INVALID_PERSON_PREFIX_RE.test(clean)) return false;
  if (/(?:By\s+[A-Z]|[a-z]By[A-Z])/.test(String(name || ""))) return false;
  const words = clean.split(/\s+/);
  if (words.some((w) => /^(?:she|he|they|over|under|with|from|into|about|according|fighting|taking|record-setting|murderer|campuses|chieftaincy|tribute|naval|operations)$/i.test(w))) {
    return false;
  }
  if (words.some((w, idx) => EDGE_ENTITY_STOPWORDS.has(w.toLowerCase()) && (idx === 0 || idx === words.length - 1))) {
    return false;
  }
  if (role && NON_PERSON_ROLE_RE.test(String(role))) return false;
  return true;
}

export function extractPrimaryPersonNames(story = {}, beat = null) {
  const seen = new Set();
  const addName = (target, name, role = "") => {
    const clean = sanitizePersonName(name);
    if (!isValidPersonCandidate(clean, role)) return;
    const key = normalizeMatchText(clean);
    if (!key || seen.has(key)) return;
    seen.add(key);
    target.push(clean);
  };

  const storySubjects = Array.isArray(story?.subjects) ? story.subjects : [];
  const validStoryPersons = [];
  for (const s of storySubjects) {
    const cleaned = sanitizePersonName(s?.name || "");
    if (cleaned && isValidPersonCandidate(cleaned, s.role)) {
      validStoryPersons.push(cleaned);
    }
  }
  if (story?.headline) {
    for (const n of extractNamedEntities(story.headline)) {
      const cleaned = sanitizePersonName(n);
      if (cleaned && isValidPersonCandidate(cleaned, "") && !validStoryPersons.some((p) => normalizeMatchText(p) === normalizeMatchText(cleaned))) {
        validStoryPersons.push(cleaned);
      }
    }
  }

  if (!beat) {
    const out = [];
    for (const n of validStoryPersons) addName(out, n);
    return out;
  }

  const beatText = String(beat?.text || "");
  const beatSpecific = [];
  for (const n of validStoryPersons) {
    if (beatText && matchesPersonInTitle(beatText, n)) {
      addName(beatSpecific, n);
    }
  }
  if (beatText) {
    for (const n of extractNamedEntities(beatText)) {
      if (isValidPersonCandidate(n, "")) addName(beatSpecific, n);
    }
  }
  if (beatSpecific.length > 0) {
    for (const n of validStoryPersons) addName(beatSpecific, n);
    return beatSpecific;
  }

  const fallbackOut = [];
  for (const s of Array.isArray(beat?.subjects) ? beat.subjects : []) {
    if (s?.name) addName(fallbackOut, s.name, s.role);
  }
  if (beat?.speakerName) {
    addName(fallbackOut, beat.speakerName, beat.speakerRole || "");
  }
  for (const n of validStoryPersons) addName(fallbackOut, n);
  return fallbackOut;
}

export function matchesPersonInTitle(title = "", personName = "") {
  const normTitle = normalizeMatchText(title);
  const normName = normalizeMatchText(personName);
  if (!normTitle || !normName || normName.length < 3) return false;
  const fullRe = new RegExp(`(?:^|[^a-z0-9])${escapeRegExp(normName)}(?:$|[^a-z0-9])`);
  if (fullRe.test(normTitle)) return true;

  const parts = normName.split(/\s+/).filter((p) => p.length >= 2);
  if (parts.length < 2) return false;
  const first = parts[0];
  const last = parts[parts.length - 1];
  const hasWord = (tok) =>
    tok.length >= 3 && new RegExp(`(?:^|[^a-z0-9])${escapeRegExp(tok)}(?:$|[^a-z0-9])`).test(normTitle);
  if (parts.length === 2) {
    return hasWord(first) && hasWord(last);
  }
  const matchedCount = parts.filter(hasWord).length;
  return hasWord(last) && matchedCount >= 2;
}

const ARCHIVE_OR_FAKE_TITLE_RE =
  /\b(19\d\d|200\d|201\d|2020|2021|2022|2023|2024|history of|archive|archival|throwback|documentary|compilation|full movie|trailer|gameplay|podcast|top 10|explained in \d+)\b/i;

const NON_NEWS_VIDEO_TITLE_RE =
  /\b(official teaser|teaser trailer|teaser|movie clip|film clip|first look|sneak peek|behind the scenes|concept trailer|fan made|fan-made|ai concept|official music video|music video|official video|official audio|lyric video|visualizer|type beat|instrumental|fortnite|minecraft|roblox|gta|battle royale|item shop|pirate shop|skin|skins|reacts to|reaction|i tried|favorite meals|tier list|iceberg|rise and fall|what happened to|mukbang|asmr|unboxing|parody|spoof)\b/i;

const TRUSTED_NEWS_INTERVIEW_RE =
  /afp|reuters|associated press|france 24|euronews|sky news|bbc|60 minutes|cbs|nbc|abc|cnn|fox news|the sun|al jazeera|guardian|dw news|espn|itv|channel 4|global news|ctv|vanity fair|collider|entertainment tonight|e! news|variety|hollywood reporter|billboard|complex|rolling stone|gq|tmz|access hollywood|extra|people|genius|vladtv|breakfast club|channels television|arise news|enca|sabc|pulse nigeria|tvc news|hip tv|soundcity|legit tv|goldmyne|notjustok|joynews|tv3|utv ghana|adom tv|citinewsroom|ghpage|zionfelix|sammykay|gossips24|citizen tv|ntv kenya|ktn news|k24|newzroom afrika|timeslive|news24|supersport|s24 television|africanews|bbc news africa|bigapple|with chude|one king multimedia|theboyfromojo/i;

export function isModernIncidentTitle(title = "", headline = "", { allowOlderReference = false } = {}) {
  const t = String(title || "");
  if (!t.trim()) return false;
  const h = String(headline || "").toLowerCase();

  // Always block movie teasers, music videos, gaming/skin spam, and reactions unless explicitly in headline
  if (NON_NEWS_VIDEO_TITLE_RE.test(t)) {
    for (const m of t.matchAll(new RegExp(NON_NEWS_VIDEO_TITLE_RE.source, "gi"))) {
      const token = String(m[0] || "").toLowerCase();
      if (token && !h.includes(token)) return false;
    }
  }

  if (allowOlderReference) return true;
  if (/\b2025\b/.test(t) && !h.includes("2025")) return false;
  const match = t.match(ARCHIVE_OR_FAKE_TITLE_RE);
  if (!match) return true;
  // Allow the term only if the headline itself explicitly refers to that year/term
  for (const m of t.matchAll(new RegExp(ARCHIVE_OR_FAKE_TITLE_RE.source, "gi"))) {
    const token = String(m[0] || "").toLowerCase();
    if (token && !h.includes(token)) return false;
  }
  return true;
}

export function scoreCandidateForBeat(candidate = {}, story = {}, beat = null, beatQuery = "") {
  const candTitle = String(candidate?.title || "");
  if (!candTitle.trim()) {
    return {
      hits: 0,
      nonPersonHits: 0,
      beatHits: 0,
      score: 0,
      totalScore: 0,
      entityMatch: false,
      personMatch: false,
      personRequired: false,
      personOk: false,
      qualified: false,
    };
  }
  const channelStr = `${candidate?.uploader || ""} ${candidate?.channel || ""}`;
  const isTrusted = TRUSTED_NEWS_INTERVIEW_RE.test(channelStr);
  const hasInterviewHint = /\b(interview|news|speaks|talks|reveals|reacts|statement|press|nominated|nomination|wins|premiere|concert|live performance|honoured|honored|achieves|hits|breaks record|tribute)\b/i.test(candTitle);

  const storyPersons = extractPrimaryPersonNames(story, null);
  const beatPersons = extractPrimaryPersonNames(story, beat);
  const personTokenSet = new Set();
  for (const p of [...storyPersons, ...beatPersons]) {
    for (const part of normalizeMatchText(p).split(/\s+/)) {
      if (part.length >= 3) personTokenSet.add(part);
    }
  }

  const beatPersonMatch = beatPersons.some((p) => matchesPersonInTitle(candTitle, p));
  const storyPersonMatch = storyPersons.some((p) => matchesPersonInTitle(candTitle, p));
  const personMatch = beatPersonMatch || storyPersonMatch;
  const personRequired = storyPersons.length > 0;
  const personOk = !personRequired || personMatch;

  const normCand = normalizeMatchText(candTitle);
  const storyKeywordsAll = extractDistinctiveTopicWords(`${story?.headline || ""} ${story?.summary || ""}`);
  const nonPersonStoryKeywords = storyKeywordsAll.filter((w) => !personTokenSet.has(w));
  const beatKeywords = extractDistinctiveTopicWords(`${beat?.text || ""} ${beatQuery || ""}`).filter(
    (w) => !personTokenSet.has(w)
  );

  let nonPersonHits = 0;
  for (const kw of nonPersonStoryKeywords) {
    if (normCand.includes(kw)) nonPersonHits++;
  }
  let beatHits = 0;
  for (const kw of beatKeywords) {
    if (normCand.includes(kw)) beatHits++;
  }
  const totalKeywordHits =
    (personMatch ? 1 : 0) + nonPersonHits + (beatHits > nonPersonHits ? 1 : 0);

  const totalScore =
    (beatPersonMatch ? 14 : storyPersonMatch ? 10 : 0) +
    Math.min(20, nonPersonHits * 6) +
    Math.min(12, beatHits * 4) +
    (isTrusted ? 6 : 0) +
    (hasInterviewHint ? 3 : 0);

  const qualified =
    personOk &&
    (personRequired
      ? nonPersonHits >= 1 || isTrusted || hasInterviewHint
      : nonPersonHits >= 2 || (nonPersonHits >= 1 && isTrusted));

  return {
    hits: totalKeywordHits,
    nonPersonHits,
    beatHits,
    score: totalScore,
    totalScore,
    entityMatch: personMatch,
    personMatch,
    personRequired,
    personOk,
    isTrusted,
    qualified,
  };
}

export function scoreCandidateTitleRelevance(title = "", story = {}, beatQuery = "") {
  const res = scoreCandidateForBeat({ title }, story, null, beatQuery);
  return { hits: res.hits, score: res.totalScore, entityMatch: res.entityMatch };
}

async function searchYouTubeRecentNews(query, { limit = 8, allowOlderReference = false, filterFn = null } = {}) {
  const cleanQ = String(query || "").trim();
  if (!cleanQ) return [];
  const seen = new Set();
  const combined = [];

  const pushUnique = (rows, tier) => {
    for (const r of Array.isArray(rows) ? rows : []) {
      const id = String(r?.id || r?.webpage_url || r?.url || "");
      if (!id || seen.has(id)) continue;
      seen.add(id);
      combined.push({ ...r, recencyTier: tier });
    }
  };

  const countValid = () =>
    typeof filterFn === "function" ? combined.filter((r) => filterFn(r)).length : combined.length;

  // Tier A: TODAY (last 24 hours) native YouTube search filter
  const todayUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(cleanQ)}&sp=EgQIAhAB`;
  const todayRows = await queryYtDlpPlaylist(todayUrl, limit).catch(() => []);
  pushUnique(todayRows, "today");

  // Tier B: THIS WEEK (last 7 days) if fewer than 3 valid candidates on Today
  if (countValid() < 3) {
    const weekUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(cleanQ)}&sp=EgQIAxAB`;
    const weekRows = await queryYtDlpPlaylist(weekUrl, limit).catch(() => []);
    pushUnique(weekRows, "week");
  }

  // Tier C: THIS MONTH (last 30 days) if fewer than 2 valid candidates across Today + Week
  if (countValid() < 2) {
    const monthUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(cleanQ)}&sp=EgQIBBAB`;
    const monthRows = await queryYtDlpPlaylist(monthUrl, limit).catch(() => []);
    pushUnique(monthRows, "month");
  }

  // Undated fallback ONLY when the news story explicitly references an older/archival video
  if (allowOlderReference && countValid() < 2) {
    const yrRows = await queryYtDlpPlaylist(`ytsearch6:${cleanQ}`, 6).catch(() => []);
    pushUnique(yrRows, "archive");
  }

  return combined;
}

const VALID_NEWS_STYLES = new Set([
  "tabloid-brief",
  "genz-culture",
  "split-broadcast",
  "direct-clip",
  "deep-brief",
  "motion-graphics",
  "animated-story",
  "vintage-dossier",
  "editorial-explainer",
]);

export function normalizeNewsStyle(raw) {
  const s = String(raw || "").trim().toLowerCase();
  return VALID_NEWS_STYLES.has(s) ? s : "tabloid-brief";
}

export async function generateAddictiveNewsScript({
  headline,
  summary,
  sourceName,
  category,
  subjects = [],
  newsStyle = "tabloid-brief",
}) {
  const resolvedStyle = normalizeNewsStyle(newsStyle);
  const catMeta = CATEGORY_META[normalizeNewsCategory(category)] || CATEGORY_META.world;
  const subjectNames = subjects.map((s) => s.name).filter(Boolean);
  const viralMeta = buildViralHashtagsAndTags({
    category: catMeta.id,
    entities: subjectNames,
    headline,
  });

  const cleanHeadline = String(headline || "Breaking Global Story").trim();
  const cleanSummary = String(summary || "").trim();
  const headKeywords = cleanHeadline
    .replace(/[^\w\s-]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 3)
    .slice(0, 5)
    .join(" ");
  const distinctiveWords = extractDistinctiveTopicWords(`${cleanHeadline} ${subjectNames.join(" ")}`);
  const distinctivePhrase = distinctiveWords.slice(0, 4).join(" ") || headKeywords;
  const useSummary =
    cleanSummary.length > 24 && !isSimilarHeadline(cleanHeadline, cleanSummary);
  const rawFallbackBeats = [
    {
      id: "beat-1",
      text: `${cleanHeadline}.`,
      layout: "full",
      speakerName: subjects[0]?.name || "",
      speakerRole: subjects[0]?.role || sourceName || "",
      subjects: subjects.slice(0, 1).map((s) => ({ name: s.name, role: s.role, imageUrl: s.imageUrl })),
      videoQuery: `${subjectNames[0] || distinctivePhrase} news footage`,
      visualPrompt: `News broadcast footage for ${cleanHeadline}`,
      transition: "none",
      sfx: "boom",
    },
    ...(useSummary
      ? [
          {
            id: "beat-2",
            text: cleanSummary.slice(0, 185),
            layout: resolvedStyle === "tabloid-brief" ? "full" : "split",
            speakerName: subjects[1]?.name || subjects[0]?.name || "",
            speakerRole: subjects[1]?.role || subjects[0]?.role || sourceName || "",
            subjects: subjects.slice(0, 2).map((s) => ({ name: s.name, role: s.role, imageUrl: s.imageUrl })),
            videoQuery: `${subjectNames[1] || distinctivePhrase} news`,
            visualPrompt: `Direct news footage showing key figures in ${cleanHeadline}`,
            transition: "none",
            sfx: "none",
          },
        ]
      : []),
  ];
  const fallbackBeats = sanitizeNewsBeats(rawFallbackBeats, cleanHeadline, sourceName);

  const defaultVideoQueries = Array.from(
    new Set([
      ...(subjectNames[0] ? [`${subjectNames[0]} interview speech news`] : []),
      `${headKeywords} news clip`,
      ...(subjectNames[1] ? [`${subjectNames[1]} news interview`] : []),
    ])
  ).slice(0, 4);

  const fallback = {
    newsStyle: resolvedStyle,
    hookHeadline: cleanHeadline.toUpperCase().slice(0, 56),
    viralTitle: `${cleanHeadline.slice(0, 82)} #shorts`,
    summary: cleanSummary || cleanHeadline,
    hashtags: viralMeta.hashtagsArray,
    youtubeDescription: [
      cleanHeadline,
      "",
      `Reported via ${sourceName || "Global News Desk"}.`,
      "",
      `Follow ${tokens.channel.handle} for fast daily world news.`,
      viralMeta.hashtagsLine,
    ].join("\n"),
    youtubeTags: viralMeta.youtubeTags,
    videoQueries: defaultVideoQueries,
    beats: fallbackBeats,
    provider: "deterministic-fallback",
  };

  const subjectHint =
    subjects.length > 0
      ? subjects.map((s) => `${s.name}${s.role ? ` (${s.role})` : ""}`).join(", ")
      : "Key public figures mentioned in headline";
  const beatRangeHint = resolvedStyle === "deep-brief" ? "4 to 6" : "3 to 5";
  const maxBeats = resolvedStyle === "deep-brief" ? 6 : 5;
  const styleVoiceGuide =
    resolvedStyle === "genz-culture"
      ? "GEN Z CULTURE DESK (Complex / RapTV / Bleacher Report / Pubity pace): Fast, rhythmic, modern everyday speech covering music/rappers, athletes, students & viral culture — crisp, authentic, zero stiff news-anchor stiffness and zero forced cringe slang."
      : "High-impact broadcast news producer (The Sun / Sky News Shorts style) for QAB (@qabid1).";

  const systemPrompt = `You are a ${styleVoiceGuide}
Write a straightforward, punchy ${resolvedStyle === "deep-brief" ? "35-55" : "20-38"} second news Short based ONLY on verified facts provided.
STRICT RULES:
0. STRICT FACTUAL ACCURACY: Every person, country, score, quote, number, and claim MUST come strictly from the Headline, Details, and Source below — NEVER invent statistics, quotes, outcomes, or unverified background facts.
1. START DIRECTLY WITH THE NEWS FACT AT SECOND 0: Beat 1 must state WHO did WHAT right away. NEVER start with meta-intros ("Here is what happened", "You won't believe", "Everyone is talking about", "Breaking news today", "Today we look at").
2. ZERO REPETITION ACROSS BEATS: Every beat MUST deliver NEW information (Beat 1 = core lead fact; Beat 2 = exact quote, trigger, or key figure response; Beat 3+ = concrete impact, counter-reaction, or next step). NEVER rephrase Beat 1 in Beat 2. NEVER pad with empty clichés ("only time will tell", "everyone is watching", "reminds us all", "comment below").
3. Use ${beatRangeHint} tight spoken beats (10-17 words each). Map exact speakerName/speakerRole/subjectNames onto each beat.
4. For EVERY beat, include a specific 3-6 word "videoQuery" naming the EXACT PERSON mentioned in that beat's "text" plus the specific news event or interview (e.g., "Travis Scott Odyssey Golden Globe interview", "NBA player postgame interview", NEVER just a movie/award title alone without the person), plus 3-4 overall "videoQueries". Keep every beat focused strictly on what is happening to that person/topic.
5. Return strict JSON ONLY with keys: hookHeadline, viralTitle (<= 90 chars ending with #shorts), summary (1 crisp factual sentence), hashtags (8-12 viral hashtags array), videoQueries (string[]), beats (array of { id, text, layout: "full"|"split", videoQuery: string, speakerName: string, speakerRole: string, subjectNames: string[], visualPrompt }).`;

  const userPrompt = `Style: ${resolvedStyle}
Category: ${catMeta.displayName}
Source: ${sourceName}
Headline: ${cleanHeadline}
Details: ${cleanSummary || "(use headline facts accurately)"}
Named People In Story: ${subjectHint}`;

  const llm = await generateFreeLlmJson({ systemPrompt, userPrompt });
  if (!llm?.data || !Array.isArray(llm.data.beats) || llm.data.beats.length < 2) {
    return fallback;
  }

  const d = llm.data;
  const rawLlmBeats = d.beats.slice(0, maxBeats).map((b, idx) => {
    const wantedNames = Array.isArray(b.subjectNames) ? b.subjectNames : [];
    const matchedSubjects = [];
    for (const wn of wantedNames) {
      const hit = subjects.find((s) => s.name.toLowerCase() === String(wn).toLowerCase());
      if (hit) matchedSubjects.push({ name: hit.name, role: hit.role, imageUrl: hit.imageUrl });
    }
    if (matchedSubjects.length === 0 && subjects.length > 0) {
      const pick = subjects[idx % subjects.length];
      matchedSubjects.push({ name: pick.name, role: pick.role, imageUrl: pick.imageUrl });
    }
    const beatQuery = String(
      b.videoQuery || `${matchedSubjects[0]?.name || headKeywords} news clip`
    ).trim();
    return {
      id: b.id || `beat-${idx + 1}`,
      text: String(b.text || "").trim() || cleanHeadline,
      layout:
        resolvedStyle === "tabloid-brief" || resolvedStyle === "genz-culture"
          ? "full"
          : b.layout === "split" || idx % 2 === 1
            ? "split"
            : "full",
      videoQuery: beatQuery,
      speakerName: String(b.speakerName || matchedSubjects[0]?.name || "").trim(),
      speakerRole: String(b.speakerRole || matchedSubjects[0]?.role || "").trim(),
      subjects: matchedSubjects.slice(0, 2),
      visualPrompt: String(b.visualPrompt || `Editorial footage for ${cleanHeadline}`).trim(),
      transition: "none",
      sfx: idx === 0 ? "boom" : "none",
    };
  });
  const resolvedBeats = sanitizeNewsBeats(rawLlmBeats, cleanHeadline, sourceName);
  const videoQueries = Array.from(
    new Set([
      ...resolvedBeats.map((b) => String(b.videoQuery || "").trim()).filter(Boolean),
      ...(Array.isArray(d.videoQueries) ? d.videoQueries.map((q) => String(q || "").trim()).filter(Boolean) : []),
      ...defaultVideoQueries,
    ])
  ).slice(0, 6);

  const mergedTags = Array.from(
    new Set([
      ...(Array.isArray(d.hashtags) ? d.hashtags.map((h) => (String(h).startsWith("#") ? String(h) : `#${h}`)) : []),
      ...viralMeta.hashtagsArray,
    ])
  ).slice(0, 12);

  return {
    newsStyle: resolvedStyle,
    hookHeadline: String(d.hookHeadline || fallback.hookHeadline).toUpperCase().slice(0, 60),
    viralTitle: String(d.viralTitle || fallback.viralTitle).slice(0, 95),
    summary: String(d.summary || fallback.summary).slice(0, 240),
    hashtags: mergedTags,
    youtubeDescription: [
      cleanHeadline,
      "",
      String(d.summary || cleanSummary || "").trim(),
      `Reported via ${sourceName || "Global News Desk"}.`,
      "",
      `Follow ${tokens.channel.handle} for fast daily world news.`,
      mergedTags.join(" "),
    ]
      .filter(Boolean)
      .join("\n"),
    youtubeTags: Array.from(
      new Set([...viralMeta.youtubeTags, ...mergedTags.map((h) => h.replace(/^#/, ""))])
    ).slice(0, 20),
    videoQueries,
    beats: resolvedBeats,
    provider: llm.provider,
  };
}

export async function scoutWorldwideNews({
  category = "all",
  region = "global",
  newsStyle = "",
  limit = 8,
} = {}) {
  const catFilter = category && category !== "all" ? normalizeNewsCategory(category) : "all";
  const resolvedRegion = normalizeNewsRegion(region);
  const targetCategories =
    catFilter === "all" ? ALL_CATEGORIES : [catFilter];

  const baseSpecs = buildFeedSpecs(catFilter, resolvedRegion);
  const xFeedSpecs = await buildXNewsFeedSpecs(resolvedRegion, catFilter).catch(() => []);
  const feedSpecs = [...baseSpecs, ...xFeedSpecs];

  const feedJobs = feedSpecs.map((feed) =>
    (async () => {
      try {
        const ctrl = new AbortController();
        const t = setTimeout(() => ctrl.abort(), 8000);
        const res = await fetch(feed.url, {
          headers: { "User-Agent": "Mozilla/5.0 (compatible; QAB-NewsScout/1.0)" },
          signal: ctrl.signal,
        });
        clearTimeout(t);
        if (!res.ok) return [];
        const xml = await res.text();
        return parseFeedXml(xml, feed.name, feed.feedCategory).map((it) => ({
          ...it,
          feedCat: feed.feedCategory,
          region: feed.feedRegion || resolvedRegion,
          isTrending: Boolean(it.isTrending || feed.isXTrend),
          isXTrend: Boolean(feed.isXTrend),
          xTrendTopic: feed.xTrendTopic || "",
        }));
      } catch {
        return [];
      }
    })()
  );

  const rawLists = await Promise.all(feedJobs);
  const allItems = rawLists.flat();

  const db = readNewsDb();
  const existingMap = new Map((db.stories || []).map((s) => [s.id, s]));
  const historyIds = new Set((db.history || []).map((h) => h.id));
  const priorHeadlines = [
    ...(db.stories || []).map((s) => s.headline),
    ...(db.history || []).map((h) => h.headline),
  ].filter(Boolean);
  const processedList = loadProcessedClips();
  const processedSet = new Set(processedList.map((x) => x.clipId));

  const now = Date.now();
  const collectFreshDeduped = (maxAgeMs) => {
    const out = [];
    const batchSeen = new Set();
    for (const item of allItems) {
      if (item.pubTimestamp && now - item.pubTimestamp > maxAgeMs) continue;
      if (!isValidNewsHeadline(item.headline, item.sourceName)) continue;
      const inferredCat = inferAccurateCategory(item, item.feedCat || item.category);
      let finalCat = inferredCat;
      if (catFilter !== "all") {
        if (catFilter === "genz" && inferredCat === "entertainment" && item.feedCat === "genz") {
          finalCat = "genz";
        } else if (inferredCat !== catFilter) {
          continue;
        }
      }
      const regCheck = matchesRegionTruth(item, resolvedRegion);
      if (!regCheck.ok) continue;

      const hash = crypto
        .createHash("sha1")
        .update(item.headline.toLowerCase())
        .digest("hex")
        .slice(0, 10);
      const id = `wn_${hash}`;
      if (batchSeen.has(id) || existingMap.has(id) || historyIds.has(id)) continue;
      if (processedSet.has(`worldnews:${id}`)) continue;
      if (processedList.some((p) => p?.title && isSimilarHeadline(p.title, item.headline))) continue;
      if (priorHeadlines.some((prev) => isSimilarHeadline(prev, item.headline))) continue;
      if (out.some((prev) => isSimilarHeadline(prev.headline, item.headline))) continue;
      batchSeen.add(id);
      out.push({
        ...item,
        category: finalCat,
        region: regCheck.resolvedRegion || resolvedRegion,
        id,
      });
    }
    return out;
  };

  // Sort X trends, video-first agency feeds, trending & newest first across all feeds
  allItems.sort((a, b) => {
    const xDiff = (b.isXTrend ? 1 : 0) - (a.isXTrend ? 1 : 0);
    if (xDiff !== 0) return xDiff;
    const vfDiff = (b.isVideoFirst ? 1 : 0) - (a.isVideoFirst ? 1 : 0);
    if (vfDiff !== 0) return vfDiff;
    const tDiff = (b.isTrending ? 1 : 0) - (a.isTrending ? 1 : 0);
    if (tDiff !== 0) return tDiff;
    return (b.pubTimestamp || 0) - (a.pubTimestamp || 0);
  });

  let deduped = collectFreshDeduped(24 * 3600 * 1000);
  if (deduped.length < 3) {
    deduped = collectFreshDeduped(36 * 3600 * 1000);
  }

  // Interleave categories evenly whenever scouting "all" (global or regional)
  const picks = [];
  if (catFilter === "all") {
    const byCat = Object.fromEntries(targetCategories.map((c) => [c, deduped.filter((x) => x.category === c)]));
    let round = 0;
    while (picks.length < limit && round < 10) {
      let pushed = false;
      for (const c of targetCategories) {
        if (byCat[c][round] && picks.length < limit) {
          picks.push(byCat[c][round]);
          pushed = true;
        }
      }
      if (!pushed) break;
      round++;
    }
    if (picks.length < limit) {
      const pickedIds = new Set(picks.map((p) => p.id));
      for (const it of deduped) {
        if (!pickedIds.has(it.id) && picks.length < limit) picks.push(it);
      }
    }
  } else {
    picks.push(...deduped.slice(0, limit));
  }

  const enrichedStories = [];
  for (const cand of picks) {
    let entityNames = extractNamedEntities(cand.headline).filter((n) => isValidPersonCandidate(n));
    if (entityNames.length === 0 && cand.summary) {
      entityNames = extractNamedEntities(cand.summary).filter((n) => isValidPersonCandidate(n));
    }
    const portraits = (
      await Promise.all(
        entityNames.slice(0, 3).map(async (name) => {
          const wikiHit = await resolveWikipediaPortrait(name);
          if (wikiHit?.imageUrl) return wikiHit;
          const commonsHits = await searchWikimediaCommonsImages(name, { limit: 1 });
          if (commonsHits[0]?.imageUrl) {
            return {
              name,
              role: "Public Figure",
              imageUrl: commonsHits[0].imageUrl,
            };
          }
          return null;
        })
      )
    ).filter(Boolean);

    if (!cand.heroImageUrl && portraits.length === 0 && cand.sourceUrl) {
      const scraped = await scrapeArticleImages(cand.sourceUrl, { timeoutMs: 5000 }).catch(() => []);
      if (scraped[0]) cand.heroImageUrl = scraped[0];
    }

    const hasAnyVisualOrEntity =
      Boolean(cand.heroImageUrl) || portraits.length > 0 || entityNames.length > 0;
    if (!hasAnyVisualOrEntity && picks.length > 2) {
      console.log(`[WORLD-NEWS] Dropping pictureless & personless scout item: "${cand.headline}"`);
      continue;
    }

    const requestedCandStyle =
      newsStyle && VALID_NEWS_STYLES.has(String(newsStyle).toLowerCase())
        ? String(newsStyle).toLowerCase()
        : cand.category === "genz" || cand.category === "campus"
          ? "genz-culture"
          : "tabloid-brief";

    const scripted = await generateAddictiveNewsScript({
      headline: cand.headline,
      summary: cand.summary,
      sourceName: cand.sourceName,
      category: cand.category,
      subjects: portraits,
      newsStyle: requestedCandStyle,
    });

    enrichedStories.push({
      id: cand.id,
      category: cand.category,
      region: cand.region || resolvedRegion,
      newsStyle: scripted.newsStyle || requestedCandStyle,
      headline: cand.headline,
      hookHeadline: scripted.hookHeadline,
      viralTitle: scripted.viralTitle,
      summary: scripted.summary,
      sourceName: cand.sourceName,
      sourceUrl: cand.sourceUrl,
      videoRefUrl: cand.videoRefUrl || "",
      isVideoFirst: Boolean(cand.isVideoFirst),
      pubDate: cand.pubDate,
      isTrending: Boolean(cand.isTrending),
      isXTrend: Boolean(cand.isXTrend),
      xTrendTopic: cand.xTrendTopic || "",
      createdAt: new Date().toISOString(),
      heroImageUrl: cand.heroImageUrl || portraits[0]?.imageUrl || "",
      subjects: portraits,
      hashtags: scripted.hashtags,
      youtubeTags: scripted.youtubeTags,
      youtubeDescription: scripted.youtubeDescription,
      videoQueries: scripted.videoQueries || [],
      beats: scripted.beats,
      llmProvider: scripted.provider,
      status: "PENDING",
      youtubeUrl: "",
    });
  }

  if (enrichedStories.length > 0) {
    const merged = [...enrichedStories, ...(db.stories || [])];
    writeNewsDb({ ...db, stories: merged });
  }

  console.log(
    `[WORLD-NEWS] Scout complete (category=${catFilter}, region=${resolvedRegion}) | Fetched ${allItems.length} RSS items | Added ${enrichedStories.length} fresh stories.`
  );
  return { added: enrichedStories.length, stories: enrichedStories };
}

const BLOCKED_HERO_IMAGE_RE =
  /(?:J6_coFbogxhRI9iM864NL_liGXvsQp2AupsKei7z0cNNfDvGUmWUy20nuUhkREQyrpY4bEeIBuc|favicon|sprite|\.svg(?:\?|$)|brand[_-]?logo|site[_-]?logo|default[_-]?avatar|blank|spacer|1x1|pixel)/i;

async function downloadImageSafe(url, outAbs) {
  if (!url || !/^https?:\/\//i.test(url) || BLOCKED_HERO_IMAGE_RE.test(url)) return false;
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 12_000);
    const res = await fetch(url, {
      headers: {
        "User-Agent": "QAB-NewsStudio/1.0 (https://github.com/alqabid/QAB)",
        Accept: "image/*,*/*",
      },
      signal: ctrl.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return false;
    const ctype = (res.headers.get("content-type") || "").toLowerCase();
    if (!ctype.includes("image")) return false;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 2500) return false;
    fs.mkdirSync(path.dirname(outAbs), { recursive: true });
    fs.writeFileSync(outAbs, buf);
    try {
      const info = await probeMedia(outAbs);
      if (!(Number(info?.width || 0) >= 280 && Number(info?.height || 0) >= 200)) {
        fs.unlinkSync(outAbs);
        return false;
      }
    } catch {
      try {
        if (fs.existsSync(outAbs)) fs.unlinkSync(outAbs);
      } catch {}
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function buildDemoNewsStory() {
  return {
    id: "demo-world-news-1",
    category: "sports",
    headline: "Rookie Shocks Champions With Historic Overtime Game Winner",
    hookHeadline: "HE SILENCED THE ENTIRE ARENA",
    viralTitle: "Nobody Believed This Rookie Until The Final Second 🤯 #shorts",
    summary:
      "Fans went wild worldwide after a 19-year-old rookie stunned the reigning champions with an impossible buzzer shot.",
    sourceName: "Global Sports Desk",
    sourceUrl: "",
    subjects: [
      { name: "Marcus Vance", role: "19-Year-Old Rookie" },
      { name: "Victor Sterling", role: "Defending MVP" },
    ],
    hashtags: ["#shorts", "#sportsnews", "#viral", "#trending", "#buzzerbeater", "#fyp"],
    youtubeTags: ["shorts", "sports news", "buzzer beater", "viral", "qab"],
    youtubeDescription: "Historic overtime finish! #shorts #sportsnews #viral",
    beats: [
      {
        id: "beat-1",
        layout: "full",
        text: "Rookie guard Marcus Vance drained a deep overtime buzzer-beater to defeat the defending champions 120 to 119.",
        speakerName: "Marcus Vance",
        speakerRole: "19-Year-Old Rookie Guard",
        subjects: [{ name: "Marcus Vance", role: "19-Year-Old Rookie Guard" }],
        transition: "none",
        sfx: "boom",
      },
      {
        id: "beat-2",
        layout: "split",
        text: "Reigning MVP Victor Sterling scored 38 points before watching the final shot fall from 30 feet out.",
        speakerName: "Victor Sterling",
        speakerRole: "Defending League MVP",
        subjects: [
          { name: "Marcus Vance", role: "19-Year-Old Rookie Guard" },
          { name: "Victor Sterling", role: "Defending League MVP" },
        ],
        transition: "none",
        sfx: "none",
      },
      {
        id: "beat-3",
        layout: "full",
        text: "Team officials confirmed the win locks in the franchise's first playoff berth in nine seasons.",
        speakerName: "Marcus Vance",
        speakerRole: "Postgame Press Conference",
        subjects: [{ name: "Marcus Vance", role: "Postgame Press Conference" }],
        transition: "none",
        sfx: "none",
      },
    ],
  };
}

async function normalizeClipForRemotion(inputPath, outPath) {
  await runCommand(ffmpegPath, [
    "-y",
    "-i",
    inputPath,
    "-vf",
    "fps=30,scale='if(gt(iw,ih),min(1920,iw),min(1080,iw))':-2,eq=contrast=1.04:saturation=1.08:brightness=0.01,unsharp=5:5:0.4:3:3:0.0",
    "-c:v",
    "libx264",
    "-preset",
    "veryfast",
    "-crf",
    "19",
    "-g",
    "15",
    "-bf",
    "0",
    "-pix_fmt",
    "yuv420p",
    "-c:a",
    "aac",
    "-ar",
    "48000",
    "-ac",
    "2",
    "-b:a",
    "192k",
    "-movflags",
    "+faststart",
    outPath,
  ]);
}

export function loadPreviouslyUsedSourceVideoIds(db = {}) {
  const used = new Set();
  for (const h of (Array.isArray(db?.history) ? db.history : []).slice(0, 80)) {
    for (const vid of Array.isArray(h?.usedSourceVideoIds) ? h.usedSourceVideoIds : []) {
      const clean = String(vid || "").trim();
      if (clean) used.add(clean);
    }
  }
  return used;
}

export async function fetchBeatMatchedVideoClips({
  story,
  beats = [],
  workDir,
  projectId,
  isDemo,
  priorUsedVideoIds = new Set(),
  xVideos = [],
  articleVideos = [],
}) {
  const clips = [];
  const beatCount = Math.max(1, beats.length);
  const beatClipMap = new Array(beatCount).fill(null);

  if (isDemo) {
    // Synthesize two visually distinct 18s 30fps clips so demos verify both full-bleed cuts and 50/50 split-screen
    const specs = [
      {
        filename: "clip-1.mp4",
        lavfi: "testsrc2=size=1280x720:rate=30:duration=18",
        vf: "eq=brightness=-0.08:saturation=0.9,gblur=sigma=0.8",
        credit: "Global Sports Feed",
      },
      {
        filename: "clip-2.mp4",
        lavfi: "testsrc=size=1280x720:rate=30:duration=18",
        vf: "hue=h=160:s=0.85,eq=brightness=-0.12",
        credit: "Arena Courtside Cam",
      },
    ];
    for (const sp of specs) {
      const outAbs = path.join(workDir, sp.filename);
      await runCommand(ffmpegPath, [
        "-y",
        "-f",
        "lavfi",
        "-i",
        sp.lavfi,
        "-vf",
        sp.vf,
        "-an",
        "-r",
        "30",
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-crf",
        "22",
        "-g",
        "15",
        "-bf",
        "0",
        "-pix_fmt",
        "yuv420p",
        "-movflags",
        "+faststart",
        outAbs,
      ]);
      if (fs.existsSync(outAbs)) {
        const info = await probeMedia(outAbs);
        clips.push({
          filePath: outAbs,
          filename: sp.filename,
          relPath: `work/${projectId}/${sp.filename}`,
          durationSec: info.durationSec || 18,
          credit: sp.credit,
        });
      }
    }
    for (let i = 0; i < beatCount; i++) {
      beatClipMap[i] = clips.length ? clips[i % clips.length] : null;
    }
    return { clips, beatClipMap, sourceVideoIds: [] };
  }

  const usedVideoIds = new Set(priorUsedVideoIds);
  const pickedSourceIds = [];
  const downloadedUrls = new Set();
  let nextClipIdx = 1;

  const tryDownloadYtOrDm = async ({
    targetUrl,
    totalDur = 60,
    credit = story.sourceName || "News Footage",
    useImpersonate = false,
    maxAgeDays = 0,
    sourceVideoId = "",
  }) => {
    if (!targetUrl || downloadedUrls.has(targetUrl)) return null;
    downloadedUrls.add(targetUrl);
    const idx = nextClipIdx++;
    const rawAbs = path.join(workDir, `clip-${idx}-raw.mp4`);
    const finalAbs = path.join(workDir, `clip-${idx}.mp4`);
    const startSec = totalDur <= 45 ? 0 : totalDur <= 120 ? 3 : 12;
    const endSec =
      totalDur > 0 ? Math.min(totalDur, startSec + 45) : startSec + 45;
    try {
      await downloadNewsVideoClip(targetUrl, rawAbs, {
        startSec,
        endSec,
        totalDurationSec: totalDur || 60,
        useImpersonate,
        maxAgeDays,
      });
      if (!fs.existsSync(rawAbs)) return null;
      await normalizeClipForRemotion(rawAbs, finalAbs);
      try {
        if (fs.existsSync(rawAbs)) fs.unlinkSync(rawAbs);
      } catch {}
      if (!fs.existsSync(finalAbs)) return null;
      const info = await probeMedia(finalAbs);
      if (!info.videoCodec || (info.durationSec || 0) < 3 || Math.min(info.width || 0, info.height || 0) < 480) {
        console.warn(
          `[WORLD-NEWS] Rejecting low-res or invalid clip (${info.width || 0}x${info.height || 0}, dur=${info.durationSec || 0}s).`
        );
        try {
          fs.unlinkSync(finalAbs);
        } catch {}
        return null;
      }

      let suggestedStartSec = 0;
      if (!isDemo && process.env.ENABLE_QWEN_VISION !== "false") {
        const personHint = storyPersons[0] || "";
        const verdict = await verifyClipWithQwenVision({
          videoPath: finalAbs,
          durationSec: info.durationSec || 15,
          headline: story.headline,
          personName: personHint,
          workDir,
        }).catch(() => ({ relevant: true, isRealVideoFootage: true, bestStartSec: null }));
        if (verdict.verified && (!verdict.relevant || !verdict.isRealVideoFootage)) {
          console.warn(
            `[WORLD-NEWS] Qwen Vision rejected clip (${verdict.provider || "vision"}): ${verdict.reason || "unrelated or static footage"}`
          );
          try {
            fs.unlinkSync(finalAbs);
          } catch {}
          return null;
        }
        if (typeof verdict.bestStartSec === "number" && verdict.bestStartSec > 0) {
          suggestedStartSec = verdict.bestStartSec;
          console.log(
            `[WORLD-NEWS] Vision picked sharp start @ ${suggestedStartSec}s (${verdict.provider || "ffmpeg-scene"})`
          );
        } else {
          suggestedStartSec = detectBestSceneStartSec(finalAbs, info.durationSec || 15);
        }
      } else {
        suggestedStartSec = detectBestSceneStartSec(finalAbs, info.durationSec || 15);
      }

      if (sourceVideoId) pickedSourceIds.push(sourceVideoId);
      return {
        filePath: finalAbs,
        filename: `clip-${idx}.mp4`,
        relPath: `work/${projectId}/clip-${idx}.mp4`,
        durationSec: info.durationSec || 15,
        width: info.width || 1280,
        height: info.height || 720,
        isVertical: (info.height || 0) > (info.width || 0),
        credit: String(credit || story.sourceName || "News Footage").slice(0, 32),
        sourceVideoId,
        suggestedStartSec,
      };
    } catch (err) {
      console.warn(`[WORLD-NEWS] Clip fetch skipped (${targetUrl.slice(0, 55)}): ${err.message}`);
      return null;
    }
  };

  const headClean = String(story.headline || "")
    .replace(/[^\w\s-]/g, " ")
    .trim()
    .split(/\s+/)
    .slice(0, 5)
    .join(" ");
  const storyPersons = extractPrimaryPersonNames(story, null);
  const personTokenSet = new Set();
  for (const p of storyPersons) {
    for (const part of normalizeMatchText(p).split(/\s+/)) {
      if (part.length >= 3) personTokenSet.add(part);
    }
  }
  const nonPersonWords = extractDistinctiveTopicWords(`${story.headline || ""} ${story.summary || ""}`).filter(
    (w) => !personTokenSet.has(w)
  );
  const distinctivePhrase =
    extractDistinctiveTopicWords(
      `${story.headline || ""} ${storyPersons.join(" ")}`
    )
      .slice(0, 4)
      .join(" ") || headClean;
  const allowOlderReference = storyReferencesOldVideo(story);
  const topAgencyRe =
    /afp|reuters|associated press|france 24|euronews|sky news|bbc|60 minutes|cbs|nbc|abc|cnn|fox news|the sun|al jazeera|guardian|dw news|espn|itv|channel 4|global news|ctv|vanity fair|collider|entertainment tonight|e! news|variety|hollywood reporter|billboard|complex/i;

  try {
    // Priority #0: Direct native X (Twitter) videos harvested from story/articles or pasted X URL (0 cookie dependency)
    const manualUrl = String(story.videoRefUrl || "").trim();
    const candidateXVideos = [...(Array.isArray(xVideos) ? xVideos : [])];
    if (manualUrl && parseXPostUrl(manualUrl)) {
      const manualX = await fetchFreeXPost(manualUrl, { timeoutMs: 8000 }).catch(() => null);
      if (manualX?.videos?.length) {
        for (const v of manualX.videos) {
          if (v?.url && !candidateXVideos.some((x) => x.url === v.url)) {
            candidateXVideos.unshift({
              url: v.url,
              thumbnailUrl: v.thumbnailUrl || "",
              duration: Number(v.duration || 0),
              credit: `@${manualX.screenName} · X`,
              statusId: manualX.statusId,
            });
          }
        }
      }
    }

    for (const xv of candidateXVideos) {
      if (clips.length >= 2) break;
      if (!xv?.url || downloadedUrls.has(xv.url)) continue;
      downloadedUrls.add(xv.url);
      const idx = nextClipIdx++;
      const finalAbs = path.join(workDir, `clip-${idx}.mp4`);
      const xInfo = await downloadDirectXVideo(xv.url, finalAbs, {
        ffmpegPath,
        runCommand,
        probeMedia,
      });
      if (xInfo && fs.existsSync(finalAbs)) {
        const srcId = xv.statusId ? `x:${xv.statusId}` : "";
        if (srcId) pickedSourceIds.push(srcId);
        const clipObj = {
          filePath: finalAbs,
          filename: `clip-${idx}.mp4`,
          relPath: `work/${projectId}/clip-${idx}.mp4`,
          durationSec: xInfo.durationSec || xv.duration || 12,
          width: xInfo.width || 1280,
          height: xInfo.height || 720,
          isVertical: (xInfo.height || 0) > (xInfo.width || 0),
          credit: String(xv.credit || story.sourceName || "X Video").slice(0, 32),
          sourceVideoId: srcId,
        };
        const slot = clips.length;
        clips.push(clipObj);
        if (slot < beatCount && !beatClipMap[slot]) {
          beatClipMap[slot] = clipObj;
        }
      }
    }

    // Priority #0B: Manual Video Reference URL (YouTube / Dailymotion / fallback X via yt-dlp) anchors Beat 0
    if (manualUrl && !beatClipMap[0]) {
      const manualClip = await tryDownloadYtOrDm({
        targetUrl: manualUrl,
        totalDur: 60,
        credit: story.sourceName || "Submitted Clip",
      });
      if (manualClip) {
        clips.push(manualClip);
        beatClipMap[0] = manualClip;
      }
    }

    // Priority #0C: Embedded videos directly inside the news article (og:video / <video> MP4 / YouTube or Dailymotion iframe)
    for (const av of Array.isArray(articleVideos) ? articleVideos : []) {
      if (clips.length >= 2) break;
      if (!av?.url || downloadedUrls.has(av.url)) continue;
      let clipObj = null;
      if (av.kind === "direct") {
        downloadedUrls.add(av.url);
        const idx = nextClipIdx++;
        const finalAbs = path.join(workDir, `clip-${idx}.mp4`);
        const dInfo = await downloadDirectXVideo(av.url, finalAbs, {
          ffmpegPath,
          runCommand,
          probeMedia,
        });
        if (dInfo && fs.existsSync(finalAbs)) {
          clipObj = {
            filePath: finalAbs,
            filename: `clip-${idx}.mp4`,
            relPath: `work/${projectId}/clip-${idx}.mp4`,
            durationSec: dInfo.durationSec || 12,
            width: dInfo.width || 1280,
            height: dInfo.height || 720,
            isVertical: (dInfo.height || 0) > (dInfo.width || 0),
            credit: String(story.sourceName || "Article Video").slice(0, 32),
            sourceVideoId: `art:${av.url.slice(-24)}`,
            suggestedStartSec: detectBestSceneStartSec(finalAbs, dInfo.durationSec || 12),
          };
        }
      } else {
        clipObj = await tryDownloadYtOrDm({
          targetUrl: av.url,
          totalDur: 60,
          credit: String(story.sourceName || "Article Clip"),
          useImpersonate: av.kind === "dailymotion",
          sourceVideoId: `art:${av.url.slice(-24)}`,
        });
      }
      if (clipObj) {
        const slot = clips.length;
        clips.push(clipObj);
        if (slot < beatCount && !beatClipMap[slot]) {
          beatClipMap[slot] = clipObj;
        }
      }
    }

    // Per-beat dedicated shot matching: Tier 1 Today/Recent YouTube -> Tier 2 Dailymotion (only when clips.length === 0)
    for (let bi = 0; bi < beatCount; bi++) {
      if (beatClipMap[bi]) continue;
      if (clips.length >= 3) break;
      const b = beats[bi] || {};
      const beatPersons = extractPrimaryPersonNames(story, b);
      const beatPerson = beatPersons[0] || storyPersons[0] || "";
      const rawBeatQuery = String(b.videoQuery || story.videoQueries?.[bi] || "").trim();
      const beatQueryWithPerson =
        rawBeatQuery && beatPerson && !matchesPersonInTitle(rawBeatQuery, beatPerson)
          ? `${beatPerson} ${rawBeatQuery}`
          : rawBeatQuery;

      const beatQueries = Array.from(
        new Set(
          [
            beatQueryWithPerson,
            beatPerson && nonPersonWords.length > 0
              ? `${beatPerson} ${nonPersonWords.slice(0, 2).join(" ")} interview`
              : "",
            beatPerson ? `${beatPerson} news interview` : `${distinctivePhrase} news`,
            beatPerson ? `${beatPerson} interview` : "",
          ]
            .map((q) => String(q || "").trim())
            .filter(Boolean)
        )
      ).slice(0, bi === 0 ? 4 : 2);

      const isSecondary = bi > 0 && clips.length > 0 && (clips[0].durationSec || 0) >= 18;

      for (const q of beatQueries) {
        if (beatClipMap[bi]) break;
        const candidateFilter = (r) => {
          if (
            !(r?.webpage_url || r?.url || r?.id) ||
            r?.is_live ||
            usedVideoIds.has(String(r.id || r.webpage_url || "")) ||
            !isModernIncidentTitle(r.title, story.headline, { allowOlderReference }) ||
            (typeof r?.duration === "number" && (r.duration < 12 || r.duration > 1800))
          ) {
            return false;
          }
          const rel = scoreCandidateForBeat(r, story, b, q);
          return isSecondary
            ? rel.qualified && rel.personOk && rel.nonPersonHits >= 1 && rel.totalScore >= 20
            : rel.qualified;
        };
        const results = await searchYouTubeRecentNews(q, {
          limit: 8,
          allowOlderReference,
          filterFn: candidateFilter,
        });
        console.log(
          `[WORLD-NEWS] Beat ${bi + 1} Tier 1 YT (${allowOlderReference ? "ref" : "today-first"}) "${q}" -> ${results.length} candidate(s)`
        );
        const ranked = results
          .filter(candidateFilter)
          .map((r) => ({
            r,
            rel: scoreCandidateForBeat(r, story, b, q),
          }))
          .sort((a, bItem) => {
            const chA = `${a.r.uploader || ""} ${a.r.channel || ""}`;
            const chB = `${bItem.r.uploader || ""} ${bItem.r.channel || ""}`;
            const recWeight = { today: 10, week: 6, month: 2, archive: 0 };
            const recA = recWeight[a.r.recencyTier] ?? 0;
            const recB = recWeight[bItem.r.recencyTier] ?? 0;
            const agA = topAgencyRe.test(chA) ? 4 : a.rel.isTrusted ? 2 : 0;
            const agB = topAgencyRe.test(chB) ? 4 : bItem.rel.isTrusted ? 2 : 0;
            const durA =
              typeof a.r.duration === "number" && a.r.duration >= 20 && a.r.duration <= 420
                ? 3
                : typeof a.r.duration === "number" && a.r.duration <= 900
                  ? 1
                  : 0;
            const durB =
              typeof bItem.r.duration === "number" && bItem.r.duration >= 20 && bItem.r.duration <= 420
                ? 3
                : typeof bItem.r.duration === "number" && bItem.r.duration <= 900
                  ? 1
                  : 0;
            return bItem.rel.totalScore + recB + agB + durB - (a.rel.totalScore + recA + agA + durA);
          })
          .map(({ r }) => r);

        for (const pick of ranked.slice(0, 2)) {
          const vidKey = String(pick.id || pick.webpage_url || "");
          if (vidKey) usedVideoIds.add(vidKey);
          const targetUrl =
            pick.webpage_url || pick.url || (pick.id ? `https://www.youtube.com/watch?v=${pick.id}` : "");
          const clipMaxAgeDays = allowOlderReference ? 0 : pick.recencyTier === "month" ? 32 : 15;
          const clipObj = await tryDownloadYtOrDm({
            targetUrl,
            totalDur: Number(pick.duration || 60),
            credit: String(pick.uploader || pick.channel || story.sourceName || "News Footage"),
            maxAgeDays: clipMaxAgeDays,
            sourceVideoId: vidKey,
          });
          if (clipObj) {
            clips.push(clipObj);
            beatClipMap[bi] = clipObj;
            break;
          }
        }
      }

      // Tier 2: Dailymotion fallback for any beat still missing its own verified clip
      if (!beatClipMap[bi] && clips.length < 3) {
        const dmDays = allowOlderReference ? 365 : 7;
        const createdAfter = Math.floor(Date.now() / 1000) - dmDays * 86400;
        for (const q of beatQueries.slice(0, 2)) {
          if (beatClipMap[bi]) break;
          try {
            const dmUrl = `https://api.dailymotion.com/videos?search=${encodeURIComponent(
              q
            )}&languages=en&created_after=${createdAfter}&fields=id,title,language,duration,owner.screenname,url&limit=6&sort=relevance`;
            const dmRes = await fetch(dmUrl, { headers: { "User-Agent": "Mozilla/5.0" } });
            if (!dmRes.ok) continue;
            const dmJson = await dmRes.json();
            const candidates = (dmJson?.list || [])
              .filter(
                (v) =>
                  v?.id &&
                  (!v.language || /^en/i.test(String(v.language))) &&
                  !usedVideoIds.has(`dm:${v.id}`) &&
                  isModernIncidentTitle(v.title, story.headline, { allowOlderReference }) &&
                  Number(v.duration || 0) >= 12 &&
                  Number(v.duration || 0) <= 420
              )
              .map((v) => ({
                v,
                rel: scoreCandidateForBeat(
                  { title: v.title, uploader: v["owner.screenname"] || "" },
                  story,
                  b,
                  q
                ),
              }))
              .filter(({ rel }) => rel.qualified && rel.personOk)
              .sort((a, bItem) => bItem.rel.totalScore - a.rel.totalScore)
              .map(({ v }) => v);
            console.log(
              `[WORLD-NEWS] Beat ${bi + 1} Tier 2 Dailymotion (${dmDays}d) "${q}" -> ${candidates.length} relevant candidate(s)`
            );
            for (const v of candidates.slice(0, 2)) {
              const dmKey = `dm:${v.id}`;
              usedVideoIds.add(dmKey);
              const clipObj = await tryDownloadYtOrDm({
                targetUrl: v.url || `https://www.dailymotion.com/video/${v.id}`,
                totalDur: Number(v.duration || 60),
                credit: String(v["owner.screenname"] || "Dailymotion News"),
                useImpersonate: true,
                maxAgeDays: allowOlderReference ? 0 : dmDays + 1,
                sourceVideoId: dmKey,
              });
              if (clipObj) {
                clips.push(clipObj);
                beatClipMap[bi] = clipObj;
                break;
              }
            }
          } catch (err) {
            console.warn(`[WORLD-NEWS] Dailymotion query skipped: ${err.message}`);
          }
        }
      }
    }

    // Stage 2: AI Open-Web Person-Appearance Research (recent interviews, press, live stages up to ~12 months)
    if (clips.length < 2 && (storyPersons.length > 0 || clips.length === 0)) {
      const researchQueries = await buildAiResearchQueries({
        story,
        persons: storyPersons,
        beats,
      });
      console.log(
        `[WORLD-NEWS] Stage 2 AI Researcher trying ${researchQueries.length} appearance query(s) for [${storyPersons.join(", ") || headClean}]...`
      );

      for (const rq of researchQueries) {
        if (clips.length >= 2) break;
        const targetPerson =
          storyPersons.find((p) => matchesPersonInTitle(rq, p)) || storyPersons[0] || "";
        const appearanceFilter = (r) => {
          if (!(r?.webpage_url || r?.url || r?.id) || r?.is_live) return false;
          const vidKey = String(r.id || r.webpage_url || "");
          if (!vidKey || usedVideoIds.has(vidKey)) return false;
          if (!isModernIncidentTitle(r.title, story.headline, { allowOlderReference })) return false;
          if (typeof r?.duration === "number" && (r.duration < 12 || r.duration > 2400)) {
            return false;
          }
          const rel = scoreCandidateForBeat(r, story, beats[0] || null, rq);
          if (targetPerson) {
            return matchesPersonInTitle(r.title, targetPerson) && rel.qualified;
          }
          return rel.qualified;
        };

        const ytHits = await searchYouTubePersonAppearances(rq, {
          limit: 8,
          filterFn: appearanceFilter,
          queryPlaylist: queryYtDlpPlaylist,
        });
        const rankedHits = ytHits
          .filter(appearanceFilter)
          .map((r) => {
            const rel = scoreCandidateForBeat(r, story, beats[0] || null, rq);
            const ch = `${r.uploader || ""} ${r.channel || ""}`;
            const ag = topAgencyRe.test(ch) ? 6 : rel.isTrusted ? 4 : 0;
            const yearBoost = r.recencyTier === "year" ? 5 : 0;
            const durBoost =
              typeof r.duration === "number" && r.duration >= 20 && r.duration <= 600 ? 4 : 0;
            return { r, rankScore: rel.totalScore + ag + yearBoost + durBoost };
          })
          .sort((a, bItem) => bItem.rankScore - a.rankScore)
          .map(({ r }) => r);

        for (const pick of rankedHits.slice(0, 2)) {
          if (clips.length >= 2) break;
          const vidKey = String(pick.id || pick.webpage_url || "");
          if (vidKey) usedVideoIds.add(vidKey);
          const targetUrl =
            pick.webpage_url || pick.url || (pick.id ? `https://www.youtube.com/watch?v=${pick.id}` : "");
          const clipObj = await tryDownloadYtOrDm({
            targetUrl,
            totalDur: Number(pick.duration || 90),
            credit: String(pick.uploader || pick.channel || story.sourceName || "Appearance"),
            maxAgeDays: 0,
            sourceVideoId: vidKey,
          });
          if (clipObj) {
            clips.push(clipObj);
            const emptyBi = beatClipMap.findIndex((c) => !c);
            if (emptyBi >= 0) beatClipMap[emptyBi] = clipObj;
          }
        }
      }

      // Stage 2b: Dailymotion 365d person-appearance fallback if YouTube still yielded 0 clips
      if (clips.length === 0) {
        for (const rq of researchQueries.slice(0, 3)) {
          if (clips.length >= 1) break;
          const targetPerson =
            storyPersons.find((p) => matchesPersonInTitle(rq, p)) || storyPersons[0] || "";
          const dmRows = await searchDailymotionPersonAppearances(rq, { limit: 6, maxDays: 365 });
          const matchedDm = dmRows.filter((v) => {
            if (!v?.id || usedVideoIds.has(`dm:${v.id}`)) return false;
            if (!isModernIncidentTitle(v.title, story.headline, { allowOlderReference })) return false;
            const dur = Number(v.duration || 0);
            if (dur < 12 || dur > 2400) return false;
            if (targetPerson) return matchesPersonInTitle(v.title, targetPerson);
            return scoreCandidateForBeat(
              { title: v.title, uploader: v["owner.screenname"] || "" },
              story,
              beats[0] || null,
              rq
            ).qualified;
          });
          for (const v of matchedDm.slice(0, 2)) {
            const dmKey = `dm:${v.id}`;
            usedVideoIds.add(dmKey);
            const clipObj = await tryDownloadYtOrDm({
              targetUrl: v.url || `https://www.dailymotion.com/video/${v.id}`,
              totalDur: Number(v.duration || 90),
              credit: String(v["owner.screenname"] || "Dailymotion"),
              useImpersonate: true,
              maxAgeDays: 0,
              sourceVideoId: dmKey,
            });
            if (clipObj) {
              clips.push(clipObj);
              if (!beatClipMap[0]) beatClipMap[0] = clipObj;
              break;
            }
          }
        }
      }
    }
  } catch (err) {
    console.warn(`[WORLD-NEWS] Multi-clip video sourcing note: ${err.message}`);
  }

  // Forward reuse ONLY across beats from already-verified primary clips (never fallback to unverified footage)
  for (let i = 0; i < beatCount; i++) {
    if (!beatClipMap[i] && clips.length > 0) {
      beatClipMap[i] = clips[Math.min(clips.length - 1, Math.floor((i * clips.length) / beatCount))];
    }
  }

  return { clips, beatClipMap, sourceVideoIds: pickedSourceIds };
}

async function fetchDirectConversationClip({
  story,
  workDir,
  projectId,
  priorUsedVideoIds = new Set(),
}) {
  const headClean = String(story.headline || "")
    .replace(/[^\w\s-]/g, " ")
    .trim()
    .split(/\s+/)
    .slice(0, 5)
    .join(" ");
  const personA = extractPrimaryPersonNames(story, null)[0] || story.subjects?.[0]?.name || "";
  const queries = Array.from(
    new Set(
      [
        personA ? `${personA} interview remarks statement` : "",
        `${headClean} press conference interview`,
        ...(Array.isArray(story.videoQueries) ? story.videoQueries : []),
      ]
        .map((q) => String(q || "").trim())
        .filter(Boolean)
    )
  ).slice(0, 3);

  const candidates = [];
  if (story.videoRefUrl) {
    candidates.push({
      url: String(story.videoRefUrl).trim(),
      duration: 60,
      credit: story.sourceName || "Submitted Clip",
      sourceVideoId: "",
    });
  }

  const allowOlderReference = storyReferencesOldVideo(story);
  for (const q of queries) {
    if (candidates.length >= 4) break;
    const directFilter = (r) =>
      (r?.webpage_url || r?.url || r?.id) &&
      !r?.is_live &&
      !priorUsedVideoIds.has(String(r.id || r.webpage_url || "")) &&
      isModernIncidentTitle(r.title, story.headline, { allowOlderReference }) &&
      typeof r?.duration === "number" &&
      r.duration >= 20 &&
      r.duration <= 420 &&
      (() => {
        const rel = scoreCandidateForBeat(r, story, null, q);
        return rel.qualified && rel.personOk;
      })();
    const rows = await searchYouTubeRecentNews(q, {
      limit: 8,
      allowOlderReference,
      filterFn: directFilter,
    });
    const ranked = rows
      .filter(directFilter)
      .map((r) => ({
        r,
        rel: scoreCandidateForBeat(r, story, null, q),
      }))
      .sort((a, bItem) => {
        const bt = bItem.rel.isTrusted ? 4 : 0;
        const at = a.rel.isTrusted ? 4 : 0;
        const recWeight = { today: 10, week: 6, month: 2, archive: 0 };
        const recA = recWeight[a.r.recencyTier] ?? 0;
        const recB = recWeight[bItem.r.recencyTier] ?? 0;
        return bItem.rel.totalScore + recB + bt - (a.rel.totalScore + recA + at);
      })
      .map(({ r }) => r);
    for (const r of ranked.slice(0, 2)) {
      const targetUrl =
        r.webpage_url || r.url || (r.id ? `https://www.youtube.com/watch?v=${r.id}` : "");
      if (targetUrl && !candidates.some((c) => c.url === targetUrl)) {
        candidates.push({
          url: targetUrl,
          duration: Number(r.duration || 45),
          credit: String(r.uploader || r.channel || story.sourceName || "News Feed"),
          maxAgeDays: allowOlderReference ? 0 : r.recencyTier === "month" ? 32 : 15,
          sourceVideoId: String(r.id || targetUrl),
        });
      }
    }
  }

  for (let ci = 0; ci < Math.min(3, candidates.length); ci++) {
    const cand = candidates[ci];
    const rawAbs = path.join(workDir, `direct-${ci + 1}-raw.mp4`);
    const finalAbs = path.join(workDir, `direct-${ci + 1}.mp4`);
    const wavAbs = path.join(workDir, `direct-${ci + 1}.wav`);
    const startSec = cand.duration > 48 ? 6 : 0;
    const endSec = Math.min(cand.duration, startSec + 36);
    try {
      await downloadClipToPath(
        {
          sourceType: "url",
          sourceUrl: cand.url,
          sectionStartSec: startSec,
          sectionEndSec: endSec,
          totalDurationSec: cand.duration,
          maxAgeDays: cand.maxAgeDays || 0,
        },
        rawAbs
      );
      if (!fs.existsSync(rawAbs)) continue;

      await runCommand(ffmpegPath, [
        "-y",
        "-i",
        rawAbs,
        "-t",
        "36",
        "-vf",
        "fps=30,scale='if(gt(iw,ih),min(1920,iw),min(1080,iw))':-2",
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-crf",
        "19",
        "-g",
        "15",
        "-bf",
        "0",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        "-b:a",
        "192k",
        "-movflags",
        "+faststart",
        finalAbs,
      ]);
      try {
        if (fs.existsSync(rawAbs)) fs.unlinkSync(rawAbs);
      } catch {}
      if (!fs.existsSync(finalAbs)) continue;

      const info = await probeMedia(finalAbs);
      if (
        !info.videoCodec ||
        !info.hasAudio ||
        (info.durationSec || 0) < 8 ||
        Math.min(info.width || 0, info.height || 0) < 480
      ) {
        continue;
      }

      await runCommand(ffmpegPath, [
        "-y",
        "-i",
        finalAbs,
        "-vn",
        "-acodec",
        "pcm_s16le",
        "-ar",
        "16000",
        "-ac",
        "1",
        wavAbs,
      ]);
      const whDir = path.join(workDir, `wh-direct-${ci + 1}`);
      fs.mkdirSync(whDir, { recursive: true });
      const tr = await transcribeClip(wavAbs, whDir).catch(() => ({ words: [] }));
      try {
        if (fs.existsSync(wavAbs)) fs.unlinkSync(wavAbs);
      } catch {}

      const words = Array.isArray(tr?.words) ? tr.words : [];
      if (words.length < 16) {
        console.log(
          `[WORLD-NEWS] Direct clip candidate ${ci + 1} had only ${words.length} transcribed words (<16); trying next.`
        );
        continue;
      }

      return {
        filePath: finalAbs,
        filename: `direct-${ci + 1}.mp4`,
        relPath: `work/${projectId}/direct-${ci + 1}.mp4`,
        durationSec: info.durationSec,
        credit: String(cand.credit || story.sourceName || "News Feed").slice(0, 32),
        words,
        sourceVideoId: cand.sourceVideoId || "",
      };
    } catch (err) {
      console.warn(`[WORLD-NEWS] Direct conversation clip attempt failed: ${err.message}`);
    }
  }

  return null;
}

export function recoverNewsStoryFromGitHistory(newsId, maxCommits = 20) {
  const cleanId = String(newsId || "").trim();
  if (!cleanId) return null;
  const repoRoot = PATHS.root || PATHS.workspace;
  const logRes = spawnSync(
    "git",
    ["log", "-n", String(maxCommits), "--format=%H", "--", "_queue/news.json"],
    { cwd: repoRoot, encoding: "utf8", windowsHide: true }
  );
  if (logRes.status !== 0 || !logRes.stdout) return null;
  for (const sha of logRes.stdout.split(/\r?\n/).map((s) => s.trim()).filter(Boolean)) {
    const showRes = spawnSync("git", ["show", `${sha}:_queue/news.json`], {
      cwd: repoRoot,
      encoding: "utf8",
      windowsHide: true,
    });
    if (showRes.status !== 0 || !showRes.stdout) continue;
    try {
      const parsed = JSON.parse(showRes.stdout);
      const hit = (parsed?.stories || []).find((s) => s?.id === cleanId);
      if (hit) return { ...hit, status: "APPROVED" };
    } catch {}
  }
  return null;
}

/**
 * Picks a category- and style-matched background music bed from available tracks.
 */
export function pickCategoryMusicTrack(category = "world", newsStyle = "tabloid-brief", tracks = []) {
  const list = Array.isArray(tracks) ? tracks.filter(Boolean) : [];
  if (list.length === 0) return "";
  const cat = String(category || "").toLowerCase();
  const style = String(newsStyle || "").toLowerCase();

  let preferred = "news-pulse-bed.mp3";
  if (style === "genz-culture" || cat === "genz" || cat === "entertainment") {
    preferred = "genz-culture-bed.mp3";
  } else if (cat === "sports") {
    preferred = "sports-hype-bed.mp3";
  } else if (cat === "tech") {
    preferred = "tech-viral-bed.mp3";
  } else if (style === "deep-brief" || cat === "campus") {
    preferred = "cinema-drama-bed.mp3";
  }

  const exact = list.find((f) => f.toLowerCase() === preferred);
  if (exact) return `audio/music/${exact}`;
  const fallback = list.find((f) => f.toLowerCase() === "news-pulse-bed.mp3") || list[0];
  return `audio/music/${fallback}`;
}

export async function publishWorldNews({
  newsId = "",
  newsStyle = "",
  requireRealVideo = true,
  allowPhotoFallback = false,
  isDemo = false,
  isDry = false,
  archiveOnSkip = true,
} = {}) {
  const db = readNewsDb({ activePublishId: newsId });
  let story = null;
  if (isDemo) {
    story = buildDemoNewsStory();
  } else if (newsId) {
    story = (db.stories || []).find((s) => s.id === newsId) || null;
    if (!story) {
      const histHit = (db.history || []).find((h) => h?.id === newsId);
      if (histHit && (histHit.status === "PUBLISHED" || histHit.status === "RENDERED")) {
        console.log(
          `[WORLD-NEWS] Story "${newsId}" already archived (${histHit.status}) — skipping duplicate run.`
        );
        return {
          alreadyPublished: true,
          storyId: newsId,
          youtubeUrl: histHit.youtubeUrl || "",
          newsStyle: histHit.newsStyle || newsStyle || "tabloid-brief",
        };
      }
      const recovered = recoverNewsStoryFromGitHistory(newsId, 20);
      if (recovered) {
        story = recovered;
        console.log(`[WORLD-NEWS] Recovered "${newsId}" from git history.`);
      }
    }
  } else {
    story =
      (db.stories || []).find((s) => s.status === "APPROVED") ||
      (db.stories || []).find((s) => s.status === "PENDING") ||
      null;
  }

  if (!story) {
    throw new Error(`News story "${newsId || "APPROVED"}" not found in _queue/news.json.`);
  }

  try {

  const category = normalizeNewsCategory(story.category);
  const catMeta = CATEGORY_META[category] || CATEGORY_META.world;
  let resolvedStyle = normalizeNewsStyle(
    newsStyle && newsStyle !== "auto" ? newsStyle : story.newsStyle || "tabloid-brief"
  );

  const badDescRe =
    /\b(newspaper|news agency|television network|website|magazine|publication|broadcasting|currency|banknote|calendar year|day of the week|disambiguation|month of the year|unit of)\b/i;
  if (Array.isArray(story.subjects)) {
    story = {
      ...story,
      subjects: story.subjects.filter(
        (s) =>
          s?.name &&
          !NON_ENTITY_STOPWORDS.has(s.name) &&
          !badDescRe.test(String(s.role || "")) &&
          isValidPersonCandidate(s.name, s.role)
      ),
    };
  }

  const projectId = `${new Date().toISOString().slice(0, 10)}_${toKebab(story.headline || story.id).slice(0, 34)}-${isDemo ? "newsdemo" : "news"}`;
  const workDir = path.join(PATHS.automation, ".tmp-autopilot", projectId);
  fs.mkdirSync(workDir, { recursive: true });

  console.log(`[WORLD-NEWS] Producing "${story.headline}" (${catMeta.label}, style=${resolvedStyle}, demo=${isDemo})...`);

  const portraitCache = new Map();
  const mediaFiles = {};
  let imgCounter = 0;

  const extraEntityWords = [
    ...(story.subjects || []).map((s) => s.name),
    ...(story.headline || "").split(/\s+/).filter((w) => w.length >= 5),
  ];

  let renderedBeats = [];
  let effectiveMusicRel;
  let effectiveMusicVolume = 0.085;
  const priorUsedVideoIds = loadPreviouslyUsedSourceVideoIds(db);
  const usedSourceVideoIdsSet = new Set();

  // Attempt Direct Conversation / Interview Clip mode when requested
  let directClipUsed = false;
  if (resolvedStyle === "direct-clip" && !isDemo) {
    const directRes = await fetchDirectConversationClip({ story, workDir, projectId, priorUsedVideoIds });
    if (directRes) {
      directClipUsed = true;
      if (directRes.sourceVideoId) usedSourceVideoIdsSet.add(directRes.sourceVideoId);
      mediaFiles[directRes.filename] = directRes.filePath;
      effectiveMusicVolume = 0;

      const totalMs = Math.max(8000, Math.round(directRes.durationSec * 1000));
      const beatCount = directRes.durationSec >= 18 ? 3 : 2;
      const chunkMs = totalMs / beatCount;
      for (let i = 0; i < beatCount; i++) {
        const winStartMs = Math.round(i * chunkMs);
        const winEndMs = Math.round((i + 1) * chunkMs);
        const startFrame = Math.min(
          Math.max(0, Math.floor(directRes.durationSec * FPS) - 60),
          Math.round((winStartMs / 1000) * FPS)
        );
        const beatFrames = Math.max(
          48,
          Math.round(((winEndMs - winStartMs) / 1000) * FPS)
        );
        const sliceWords = directRes.words
          .filter((w) => w.startMs >= winStartMs && w.startMs < winEndMs)
          .map((w) => ({
            ...w,
            startMs: Math.max(0, w.startMs - winStartMs),
            endMs: Math.max(40, w.endMs - winStartMs),
          }));
        const enriched = enrichCaptionWordEmphasis(sliceWords, extraEntityWords);
        const captions = buildCaptionPages(enriched, extraEntityWords);
        renderedBeats.push({
          id: `beat-${i + 1}`,
          layout: "full",
          keepOriginalAudio: true,
          text: sliceWords.map((w) => w.text).join(" ") || story.headline,
          bgVideoSrc: directRes.relPath,
          bgVideoStartFrame: startFrame,
          videoCredit: directRes.credit,
          speakerName: story.subjects?.[0]?.name || "",
          speakerRole: story.subjects?.[0]?.role || "",
          subjects: story.subjects?.slice(0, 1) || [],
          highlightStat: "",
          lowerThird: "",
          motion: "none",
          transition: "none",
          transitionFrames: 0,
          sfx: "none",
          durationInFrames: beatFrames,
          audioSrc: undefined,
          captions,
        });
      }
      console.log(
        `[WORLD-NEWS] Direct conversation clip locked (${directRes.durationSec.toFixed(1)}s, ${directRes.words.length} transcribed words).`
      );
    } else {
      console.log(`[WORLD-NEWS] No clear direct conversation clip found; falling back to tabloid-brief.`);
      resolvedStyle = "tabloid-brief";
    }
  }

  if (!directClipUsed) {
    const needsExpand =
      !isDemo &&
      ((story.beats?.length || 0) < 3 ||
        (resolvedStyle === "deep-brief" && (story.beats?.length || 0) < 4) ||
        !(story.beats || []).some((b) => String(b?.videoQuery || "").trim()));
    if (needsExpand) {
      try {
        const expanded = await generateAddictiveNewsScript({
          headline: story.headline,
          summary: story.summary,
          sourceName: story.sourceName,
          category,
          subjects: story.subjects || [],
          newsStyle: resolvedStyle,
        });
        story = {
          ...story,
          hookHeadline: expanded.hookHeadline || story.hookHeadline,
          viralTitle: expanded.viralTitle || story.viralTitle,
          summary: expanded.summary || story.summary,
          hashtags: expanded.hashtags?.length ? expanded.hashtags : story.hashtags,
          youtubeTags: expanded.youtubeTags?.length ? expanded.youtubeTags : story.youtubeTags,
          youtubeDescription: expanded.youtubeDescription || story.youtubeDescription,
          videoQueries: expanded.videoQueries || story.videoQueries || [],
          beats: expanded.beats?.length ? expanded.beats : story.beats,
          llmProvider: expanded.provider,
        };
      } catch (err) {
        console.warn(`[WORLD-NEWS] Story auto-expansion skipped: ${err.message}`);
      }
    }

    // Resolve/download real photos & open-web editorial visuals for every named subject
    const editorialPhotos = [];
    let harvestedXVideos = Array.isArray(story.xMediaVideos) ? [...story.xMediaVideos] : [];
    let harvestedArticleVideos = [];
    if (isDemo) {
      for (const s of story.subjects || []) {
        const pName = `demo-portrait-${++imgCounter}.jpg`;
        const pAbs = path.join(workDir, pName);
        const col = imgCounter % 2 === 1 ? "#1e3a8a" : "#7c2d12";
        await runCommand(ffmpegPath, [
          "-y",
          "-f",
          "lavfi",
          "-i",
          `color=c=${col}:s=600x720:d=1`,
          "-frames:v",
          "1",
          pAbs,
        ]);
        if (fs.existsSync(pAbs)) {
          mediaFiles[pName] = pAbs;
          portraitCache.set(s.name.toLowerCase(), `work/${projectId}/${pName}`);
        }
      }
    } else {
      const researchPersons = extractPrimaryPersonNames(story, null);
      const editorialBundle = await gatherEditorialVisuals({
        story,
        persons: researchPersons,
        resolveWikipediaPortrait,
      }).catch(() => ({
        articleImages: [],
        personImages: new Map(),
        allEditorialImages: [],
        xVideos: [],
        articleVideos: [],
      }));
      if (Array.isArray(editorialBundle.xVideos) && editorialBundle.xVideos.length > 0) {
        harvestedXVideos = editorialBundle.xVideos;
      }
      if (Array.isArray(editorialBundle.articleVideos) && editorialBundle.articleVideos.length > 0) {
        harvestedArticleVideos = editorialBundle.articleVideos;
      }

      const allSubjects = [];
      for (const s of story.subjects || []) allSubjects.push(s);
      for (const b of story.beats || []) {
        for (const s of b.subjects || []) allSubjects.push(s);
      }
      for (const pName of researchPersons) {
        if (!allSubjects.some((s) => String(s?.name || "").toLowerCase() === pName.toLowerCase())) {
          allSubjects.push({ name: pName, role: "" });
        }
      }
      for (const subj of allSubjects) {
        const key = String(subj?.name || "").trim().toLowerCase();
        if (!key || portraitCache.has(key)) continue;
        let imgUrl = subj.imageUrl || editorialBundle.personImages.get(key)?.[0] || "";
        if (!imgUrl) {
          const wikiHit = await resolveWikipediaPortrait(subj.name);
          if (wikiHit?.imageUrl) imgUrl = wikiHit.imageUrl;
        }
        if (imgUrl) {
          const fname = `subj-${++imgCounter}.jpg`;
          const abs = path.join(workDir, fname);
          if (await downloadImageSafe(imgUrl, abs)) {
            mediaFiles[fname] = abs;
            const rel = `work/${projectId}/${fname}`;
            portraitCache.set(key, rel);
            editorialPhotos.push({ rel, credit: `${subj.name} · Photo` });
          }
        }
      }

      for (const item of editorialBundle.allEditorialImages || []) {
        if (editorialPhotos.length >= 4) break;
        if (!item?.url) continue;
        const fname = `editorial-${editorialPhotos.length + 1}.jpg`;
        const abs = path.join(workDir, fname);
        if (await downloadImageSafe(item.url, abs)) {
          mediaFiles[fname] = abs;
          editorialPhotos.push({
            rel: `work/${projectId}/${fname}`,
            filePath: abs,
            credit: item.credit || story.sourceName || "Editorial Photo",
          });
        }
      }
    }

    let sharedHeroBgRel = editorialPhotos[0]?.rel;
    if (!isDemo && story.heroImageUrl) {
      const heroAbs = path.join(workDir, "hero-bg.jpg");
      if (await downloadImageSafe(story.heroImageUrl, heroAbs)) {
        mediaFiles["hero-bg.jpg"] = heroAbs;
        sharedHeroBgRel = `work/${projectId}/hero-bg.jpg`;
        if (editorialPhotos.length === 0) {
          editorialPhotos.push({
            rel: sharedHeroBgRel,
            filePath: heroAbs,
            credit: story.sourceName || "Editorial Photo",
          });
        }
      }
    }

    const rawBeatsInput =
      Array.isArray(story.beats) && story.beats.length > 0 ? story.beats : buildDemoNewsStory().beats;
    const rawBeats = sanitizeNewsBeats(rawBeatsInput, story.headline, story.sourceName);

    const { clips: videoClips, beatClipMap, sourceVideoIds: beatSourceIds = [] } = await fetchBeatMatchedVideoClips({
      story,
      beats: rawBeats,
      workDir,
      projectId,
      isDemo,
      priorUsedVideoIds,
      xVideos: harvestedXVideos,
      articleVideos: harvestedArticleVideos,
    });
    for (const svid of beatSourceIds) {
      if (svid) usedSourceVideoIdsSet.add(svid);
    }
    for (const clip of videoClips) {
      mediaFiles[clip.filename] = clip.filePath;
    }
    console.log(
      `[WORLD-NEWS] Sourced ${videoClips.length} real moving video clip(s)${
        videoClips.length ? ` (${videoClips.map((c) => `${c.filename}:${c.durationSec.toFixed(1)}s`).join(", ")})` : ""
      }${editorialPhotos.length ? ` | ${editorialPhotos.length} editorial photo(s)` : ""}.`
    );

    const allowEditorialFallback =
      videoClips.length === 0 &&
      editorialPhotos.length > 0 &&
      (allowPhotoFallback || Boolean(story.xPostUrl) || !requireRealVideo);
    if (allowEditorialFallback) {
      if (!isDemo && process.env.ENABLE_WAN22_NEWS !== "false") {
        const photosToAnimate = editorialPhotos.filter((p) => p?.filePath && fs.existsSync(p.filePath)).slice(0, 2);
        for (let pi = 0; pi < photosToAnimate.length; pi++) {
          const photo = photosToAnimate[pi];
          const fname = `wan-news-${pi + 1}.mp4`;
          const absMp4 = path.join(workDir, fname);
          try {
            const wanRes = await generateWan22Video({
              prompt: rawBeats[pi]?.videoQuery || story.headline,
              inputImagePath: photo.filePath,
              outMp4Path: absMp4,
              aspect: "9:16",
              style: "news",
              durationSec: 3.5,
              seed: 100 + pi,
            });
            if (wanRes?.path && fs.existsSync(absMp4)) {
              mediaFiles[fname] = absMp4;
              const clipObj = {
                filename: fname,
                filePath: absMp4,
                relPath: `work/${projectId}/${fname}`,
                durationSec: wanRes.durationSec || 3.5,
                credit: `Wan2.2 AI Motion · ${photo.credit || story.sourceName || "News"}`,
                suggestedStartSec: 0,
              };
              videoClips.push(clipObj);
              console.log(`[WORLD-NEWS:WAN2.2] Animated editorial photo #${pi + 1} (${wanRes.provider || wanRes.model}) -> ${fname}`);
            }
          } catch {
            // Non-fatal: continue with static editorial photo fallback
          }
        }
        if (videoClips.length > 0) {
          for (let bi = 0; bi < rawBeats.length; bi++) {
            if (!beatClipMap[bi]) {
              beatClipMap[bi] = videoClips[bi % videoClips.length];
            }
          }
        }
      }
      if (videoClips.length === 0) {
        console.log(
          `[WORLD-NEWS] Compiling AI Editorial Research broadcast Short from ${editorialPhotos.length} verified open-web photo(s).`
        );
      }
    }

    if (requireRealVideo && !isDemo && videoClips.length === 0 && !allowEditorialFallback) {
      console.warn(`[WORLD-NEWS] Skipping "${story.headline}" — 0 verified real video clips available.`);
      try {
        fs.rmSync(workDir, { recursive: true, force: true });
      } catch {}
      if (archiveOnSkip && !isDry && Array.isArray(db.stories)) {
        const remaining = db.stories.filter((s) => s.id !== story.id);
        const nextHistory = [
          {
            id: story.id,
            headline: story.headline,
            category,
            newsStyle: resolvedStyle,
            status: "SKIPPED_NO_VIDEO",
            reason: "No verified current video footage found on YouTube/Dailymotion.",
            youtubeUrl: "",
            finishedAt: new Date().toISOString(),
          },
          ...(db.history || []).filter((h) => h?.id && h.id !== story.id),
        ];
        writeNewsDb({ ...db, stories: remaining, history: nextHistory });
        writeEngineStatus({
          state: "healthy",
          action: process.env.ACTION || "publish-news",
          category: "skipped_no_video",
          errorSummary: "",
          diagnosis: `No verified current video footage found for "${story.headline}". Paste a YouTube clip URL or pick another story with live video coverage.`,
          fixSummary: "",
          userActionRequired: "",
        });
      }
      return { skippedNoVideo: true, storyId: story.id, headline: story.headline };
    }

    const clipCursorFrames = new Map();
    for (let i = 0; i < rawBeats.length; i++) {
      const b = rawBeats[i];
      const beatKey = `beat-${i + 1}`;
      const text = String(b.text || "").trim() || story.headline;

      const voAbs = path.join(workDir, `${beatKey}.mp3`);
      const synth = await synthesizeSpeechToMp3({
        text,
        outMp3Path: voAbs,
        voice: resolvedStyle === "genz-culture" ? "en-US-AndrewNeural" : catMeta.edgeVoice,
        kokoroVoice: resolvedStyle === "genz-culture" ? "am_michael" : catMeta.defaultVoice,
        speed: resolvedStyle === "genz-culture" ? 1.12 : 1.07,
      });

      let durSec = Math.max(2.4, text.split(/\s+/).length / 2.65 + 0.55);
      let audioRel;
      let words = [];
      if (synth.ok && fs.existsSync(voAbs)) {
        const info = await probeMedia(voAbs);
        if (info.durationSec > 0.5) durSec = info.durationSec + 0.3;
        mediaFiles[`${beatKey}.mp3`] = voAbs;
        audioRel = `work/${projectId}/${beatKey}.mp3`;
        try {
          const whDir = path.join(workDir, `wh-${beatKey}`);
          fs.mkdirSync(whDir, { recursive: true });
          const tr = await transcribeClip(voAbs, whDir);
          words = tr.words || [];
        } catch {}
      }

      if (words.length < 2) {
        const tokensList = text.split(/\s+/).filter(Boolean);
        const totalMs = Math.round(durSec * 1000) - 80;
        const step = Math.max(120, Math.floor(totalMs / Math.max(1, tokensList.length)));
        words = tokensList.map((w, j) => ({
          text: w,
          startMs: j * step,
          endMs: j === tokensList.length - 1 ? totalMs : (j + 1) * step,
        }));
      }

      const enrichedWords = enrichCaptionWordEmphasis(words, extraEntityWords);
      const captions = buildCaptionPages(enrichedWords, extraEntityWords);

      const mappedSubjects = (b.subjects || []).map((s) => ({
        name: s.name,
        role: s.role,
        imageSrc: portraitCache.get(String(s.name || "").toLowerCase()) || undefined,
        accentColor: i % 2 === 0 ? catMeta.primary : catMeta.accent,
      }));

      const beatDurationFrames = Math.max(48, Math.round(durSec * FPS));
      let bgVideoSrc;
      let bgVideoStartFrame = 0;
      let secondaryVideoSrc;
      let secondaryVideoStartFrame = 0;
      let videoCredit = "";
      const desiredLayout = b.layout || (i % 2 === 1 ? "split" : "full");
      let beatLayout = "full";
      let keepOriginalAudio = false;
      let finalBeatDurationFrames = beatDurationFrames;
      let finalBeatCaptions = captions;

      const primaryClip = beatClipMap[i] || (videoClips.length ? videoClips[0] : null);
      if (primaryClip) {
        const pTotalFrames = Math.floor((primaryClip.durationSec || 15) * FPS);
        const pMaxStart = Math.max(0, pTotalFrames - beatDurationFrames - 6);
        const hasUsedClip = clipCursorFrames.has(primaryClip.filename);
        const cursor = clipCursorFrames.get(primaryClip.filename) || 0;
        let resolvedStart = 0;
        if (pMaxStart > 0) {
          if (!hasUsedClip && Number(primaryClip.suggestedStartSec || 0) > 0) {
            resolvedStart = Math.min(pMaxStart, Math.round(primaryClip.suggestedStartSec * FPS));
            clipCursorFrames.set(primaryClip.filename, resolvedStart + beatDurationFrames + 15);
          } else if (cursor <= pMaxStart) {
            resolvedStart = cursor;
            clipCursorFrames.set(primaryClip.filename, cursor + beatDurationFrames + 15);
          } else {
            resolvedStart = Math.min(pMaxStart, Math.round((i / Math.max(1, rawBeats.length - 1)) * pMaxStart));
          }
        }
        bgVideoSrc = primaryClip.relPath;
        bgVideoStartFrame = resolvedStart;
        videoCredit = primaryClip.credit || story.sourceName || "";

        // Soundbite Sandwich: on Beat 2 (index 1) of 3+ beat Brief/Culture Shorts, play authentic clip speech if clear
        if (
          !isDemo &&
          i === 1 &&
          rawBeats.length >= 3 &&
          (resolvedStyle === "tabloid-brief" || resolvedStyle === "genz-culture") &&
          process.env.ENABLE_SOUNDBITE_SANDWICH !== "false" &&
          fs.existsSync(primaryClip.filePath)
        ) {
          try {
            const startSec = resolvedStart / FPS;
            const winSec = Math.min(7.5, Math.max(0, (primaryClip.durationSec || 15) - startSec));
            if (winSec >= 4.2) {
              const sbAbs = path.join(workDir, "soundbite-2.wav");
              await runCommand(
                ffmpegPath,
                [
                  "-y",
                  "-ss",
                  startSec.toFixed(2),
                  "-t",
                  winSec.toFixed(2),
                  "-i",
                  primaryClip.filePath,
                  "-vn",
                  "-ac",
                  "1",
                  "-ar",
                  "16000",
                  "-c:a",
                  "pcm_s16le",
                  sbAbs,
                ],
                { capture: true }
              );
              const vol = await measureAudioVolume(sbAbs);
              if (vol.hasAudio && vol.meanVolumeDb > -32) {
                const sbWhDir = path.join(workDir, "wh-sb-2");
                fs.mkdirSync(sbWhDir, { recursive: true });
                const sbTr = await transcribeClip(sbAbs, sbWhDir).catch(() => ({
                  words: [],
                  musicTagCount: 0,
                }));
                const sbWords = Array.isArray(sbTr.words) ? sbTr.words : [];
                const spanSec =
                  sbWords.length > 0
                    ? (sbWords[sbWords.length - 1].endMs - sbWords[0].startMs) / 1000
                    : 0;
                if (sbWords.length >= 5 && spanSec >= 2.8 && (sbTr.musicTagCount || 0) <= 1) {
                  const enrichedSb = enrichCaptionWordEmphasis(sbWords, extraEntityWords);
                  finalBeatCaptions = buildCaptionPages(enrichedSb, extraEntityWords);
                  finalBeatDurationFrames = Math.max(
                    126,
                    Math.min(Math.round(winSec * FPS), Math.round(spanSec * FPS) + 18)
                  );
                  keepOriginalAudio = true;
                  console.log(
                    `[WORLD-NEWS] Soundbite Sandwich activated on Beat 2 (${sbWords.length} real words, ${(
                      finalBeatDurationFrames / FPS
                    ).toFixed(1)}s from "${videoCredit}").`
                  );
                }
              }
              if (fs.existsSync(sbAbs)) fs.unlinkSync(sbAbs);
            }
          } catch (err) {
            console.warn(`[WORLD-NEWS] Soundbite probe skipped cleanly: ${err.message}`);
          }
        }

        if (
          resolvedStyle !== "tabloid-brief" &&
          resolvedStyle !== "genz-culture" &&
          desiredLayout === "split" &&
          (videoClips.length >= 2 || primaryClip.durationSec >= 14)
        ) {
          const secondaryClip =
            videoClips.length >= 2 ? videoClips[(i + 1) % videoClips.length] : primaryClip;
          const sTotalFrames = Math.floor((secondaryClip.durationSec || 15) * FPS);
          const sMaxStart = Math.max(0, sTotalFrames - beatDurationFrames - 10);
          beatLayout = "split";
          secondaryVideoSrc = secondaryClip.relPath;
          secondaryVideoStartFrame =
            sMaxStart > 0
              ? Math.min(
                  sMaxStart,
                  videoClips.length >= 2
                    ? Math.round((i + 0.5) * 2.5 * FPS) % sMaxStart
                    : (bgVideoStartFrame + 6 * FPS) % sMaxStart
                )
              : 0;
        }
      }

      const kenBurnsMotions = ["zoom-in", "pan-right", "zoom-out", "pan-left"];
      const editorialPick = editorialPhotos.length
        ? editorialPhotos[i % editorialPhotos.length]
        : null;
      const bgRel =
        !beatClipMap[i] && editorialPick ? editorialPick.rel : sharedHeroBgRel;
      if (!videoCredit && editorialPick) {
        videoCredit = editorialPick.credit || story.sourceName || "Editorial Photo";
      }

      const speakerName = String(b.speakerName || "").trim() || mappedSubjects[0]?.name || "";
      const speakerRole = String(b.speakerRole || "").trim() || mappedSubjects[0]?.role || "";

      renderedBeats.push({
        id: b.id || beatKey,
        layout: beatLayout,
        text,
        videoQuery: b.videoQuery || "",
        visualPrompt: b.visualPrompt,
        bgImageSrc: bgRel,
        bgVideoSrc,
        bgVideoStartFrame,
        secondaryVideoSrc,
        secondaryVideoStartFrame,
        videoCredit,
        speakerName,
        speakerRole,
        subjects: mappedSubjects,
        highlightStat: b.highlightStat || "",
        lowerThird: b.lowerThird || "",
        motion:
          !bgVideoSrc && editorialPick
            ? kenBurnsMotions[i % kenBurnsMotions.length]
            : b.motion || "zoom-in",
        transition: i < rawBeats.length - 1 ? (i % 2 === 0 ? "fade" : "wipe") : "none",
        transitionFrames: i < rawBeats.length - 1 ? 7 : 0,
        sfx: b.sfx || (i === 0 ? "boom" : "whoosh"),
        durationInFrames: finalBeatDurationFrames,
        audioSrc: keepOriginalAudio ? undefined : audioRel,
        keepOriginalAudio,
        captions: finalBeatCaptions,
      });
    }

    const musicDir = path.join(PATHS.automation, "public", "audio", "music");
    if (fs.existsSync(musicDir)) {
      const tracks = fs.readdirSync(musicDir).filter((f) => /\.(mp3|wav|m4a)$/i.test(f));
      if (tracks.length > 0) {
        effectiveMusicRel = pickCategoryMusicTrack(category, resolvedStyle, tracks) || effectiveMusicRel;
      }
    }
  }

  // HARD PRE-RENDER VISUAL INTEGRITY GATE: Never render or publish a news Short with missing video or photo
  if (!isDemo) {
    const fileForRel = (relPath) => {
      if (!relPath) return null;
      const base = path.basename(relPath);
      const abs = mediaFiles[base];
      if (!abs || !fs.existsSync(abs)) return null;
      try {
        return fs.statSync(abs).size > 2000 ? abs : null;
      } catch {
        return null;
      }
    };
    const allBeatsHaveVisual =
      renderedBeats.length > 0 &&
      renderedBeats.every(
        (b) =>
          Boolean(fileForRel(b.bgVideoSrc)) ||
          Boolean(fileForRel(b.bgImageSrc)) ||
          Boolean(fileForRel(b.subjects?.[0]?.imageSrc))
      );
    if (!allBeatsHaveVisual) {
      console.warn(
        `[WORLD-NEWS] Visual integrity gate blocked "${story.headline}" — beat(s) missing verified video or photo.`
      );
      try {
        fs.rmSync(workDir, { recursive: true, force: true });
      } catch {}
      if (archiveOnSkip && !isDry && Array.isArray(db.stories)) {
        const remaining = db.stories.filter((s) => s.id !== story.id);
        const nextHistory = [
          {
            id: story.id,
            headline: story.headline,
            category,
            newsStyle: resolvedStyle,
            status: "SKIPPED_NO_MEDIA",
            reason: "Blocked before render: missing verified video or photo of the person/news.",
            youtubeUrl: "",
            finishedAt: new Date().toISOString(),
          },
          ...(db.history || []).filter((h) => h?.id && h.id !== story.id),
        ];
        writeNewsDb({ ...db, stories: remaining, history: nextHistory });
        writeEngineStatus({
          state: "healthy",
          action: process.env.ACTION || "publish-news",
          category: "skipped_no_media",
          errorSummary: "",
          diagnosis: `Blocked "${story.headline}" because no verified video or photo could be confirmed.`,
          fixSummary: "",
          userActionRequired: "",
        });
      }
      return {
        skippedNoVideo: true,
        skippedNoMedia: true,
        storyId: story.id,
        headline: story.headline,
      };
    }
  }

  const serveUrl = await getBundleUrl();
  const publicStageDir = path.join(serveUrl, "public", "work", projectId);
  fs.mkdirSync(publicStageDir, { recursive: true });
  for (const [fname, srcAbs] of Object.entries(mediaFiles)) {
    if (srcAbs && fs.existsSync(srcAbs)) {
      fs.copyFileSync(srcAbs, path.join(publicStageDir, fname));
    }
  }

  const inputProps = {
    projectId,
    category,
    region: normalizeNewsRegion(story.region),
    newsStyle: resolvedStyle,
    headline: story.headline,
    kicker: "BREAKING",
    sourceName: story.sourceName || "QAB News Desk",
    brandName: tokens.brand.displayName,
    brandHandle: tokens.channel.handle,
    fps: FPS,
    durationInFrames: 0,
    beats: renderedBeats,
    musicSrc: effectiveMusicRel,
    musicBaseVolume: effectiveMusicVolume,
  };

  const composition = await selectComposition({
    serveUrl,
    id: "QabNewsShort",
    inputProps,
  });

  const exportsDir = path.join(PATHS.shortsDir, projectId, "04_exports");
  fs.mkdirSync(exportsDir, { recursive: true });
  const rawMp4 = path.join(exportsDir, `${projectId}_PREMASTER.mp4`);
  const finalMp4 = path.join(exportsDir, `${projectId}_FINAL.mp4`);
  const thumbJpg = path.join(exportsDir, `${projectId}_THUMB.jpg`);

  console.log(`[WORLD-NEWS] Rendering ${composition.durationInFrames} frames (${(composition.durationInFrames / FPS).toFixed(1)}s) @ 1080x1920...`);
  let lastPct = -1;
  await renderMedia({
    composition,
    serveUrl,
    codec: "h264",
    crf: 18,
    pixelFormat: "yuv420p",
    chromiumOptions: getRemotionChromiumOptions(),
    outputLocation: rawMp4,
    inputProps,
    onProgress: ({ progress }) => {
      const pct = Math.floor(progress * 100);
      if (pct >= lastPct + 20 || pct === 100) {
        lastPct = pct;
        console.log(`[WORLD-NEWS] Render progress: ${pct}%`);
      }
    },
  });

  await runCommand(ffmpegPath, [
    "-y",
    "-i",
    rawMp4,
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
    finalMp4,
  ]);
  if (fs.existsSync(rawMp4)) fs.unlinkSync(rawMp4);

  try {
    const frameThumb = await extractBestVideoFrameThumbnail({
      videoPath: finalMp4,
      outPath: thumbJpg,
      aspect: "9:16",
      workDir: publicStageDir,
      skipStartSec: 0.6,
      skipEndSec: 0.6,
    });
    console.log(
      `[WORLD-NEWS] Auto-picked sharpest video frame thumbnail (t=${frameThumb.timestampSec}s, yAvg=${frameThumb.yAvg}, score=${frameThumb.score})`
    );
  } catch {
    await runCommand(ffmpegPath, [
      "-y",
      "-ss",
      "1.2",
      "-i",
      finalMp4,
      "-frames:v",
      "1",
      "-update",
      "1",
      "-q:v",
      "3",
      thumbJpg,
    ]);
  }

  fs.rmSync(publicStageDir, { recursive: true, force: true });
  console.log(`[WORLD-NEWS] Final MP4 ready: ${finalMp4}`);

  let youtubeUrl = "";
  if (!isDry && !isDemo && checkYouTubeAuthFiles().ready) {
    const viral = buildViralHashtagsAndTags({
      category,
      entities: (story.subjects || []).map((s) => s.name),
      headline: story.headline,
      baseTags: story.youtubeTags || [],
    });
    if (!process.env.YOUTUBE_CATEGORY_ID) {
      process.env.YOUTUBE_CATEGORY_ID = viral.youtubeCategoryId;
    }
    const up = await uploadShortToYouTube({
      projectId,
      videoPath: finalMp4,
      thumbnailPath: thumbJpg,
      formatLabel: `World News · ${catMeta.displayName}`,
      candidate: {
        clipId: `worldnews:${story.id}`,
        streamerName: story.subjects?.[0]?.name || catMeta.displayName,
        streamerHandle: story.sourceName || tokens.channel.handle,
        platform: "NEWS",
        sourceUrl: story.sourceUrl || "",
        title: story.headline,
      },
      direction: {
        hookHeadline: story.hookHeadline || story.headline.toUpperCase(),
        youtubeTitle: story.viralTitle || `${story.headline.slice(0, 82)} #shorts`,
        youtubeDescription: `${story.youtubeDescription || `${story.headline}\n\n${viral.hashtagsLine}`}${
          story.xPostUrl ? `\n\nSource on X: ${story.xPostUrl}` : ""
        }`.trim(),
        tags: viral.youtubeTags,
      },
    });
    youtubeUrl = up?.youtubeUrl || "";
  }

  if (!isDemo && !isDry && Array.isArray(db.stories)) {
    const finalStatus = youtubeUrl ? "PUBLISHED" : "RENDERED";
    const remaining = db.stories.filter((s) => s.id !== story.id);
    const nextHistory = [
      {
        id: story.id,
        headline: story.headline,
        category,
        newsStyle: resolvedStyle,
        status: finalStatus,
        youtubeUrl: youtubeUrl || "",
        usedSourceVideoIds: Array.from(usedSourceVideoIdsSet).slice(0, 8),
        finishedAt: new Date().toISOString(),
      },
      ...(db.history || []).filter((h) => h?.id && h.id !== story.id),
    ];
    writeNewsDb({ ...db, stories: remaining, history: nextHistory });
    if (youtubeUrl) {
      writeEngineStatus({
        state: "healthy",
        action: process.env.ACTION || "publish-news",
        category: "published",
        errorSummary: "",
        diagnosis: "",
        fixSummary: "",
        userActionRequired: "",
      });
    }
    console.log(`[WORLD-NEWS] Archived "${story.headline}" (${finalStatus}, ${resolvedStyle}) and cleared from active desk.`);

    try {
      await scoutWorldwideNews({ category: "all", limit: 6 });
    } catch (err) {
      console.warn(`[WORLD-NEWS] Post-publish replenishment warning: ${err.message}`);
    }
  }

  return { projectId, finalMp4, thumbJpg, youtubeUrl, newsStyle: resolvedStyle };
  } catch (err) {
    if (!isDemo && !isDry && story?.id) {
      try {
        const curDb = readNewsDb({ activePublishId: story.id });
        const remaining = (curDb.stories || []).filter((s) => s.id !== story.id);
        const nextHistory = [
          {
            id: story.id,
            headline: story.headline || "",
            category: normalizeNewsCategory(story.category),
            status: "FAILED",
            youtubeUrl: "",
            finishedAt: new Date().toISOString(),
          },
          ...(curDb.history || []).filter((h) => h?.id && h.id !== story.id),
        ];
        writeNewsDb({ ...curDb, stories: remaining, history: nextHistory });
        console.warn(`[WORLD-NEWS] Marked failed story "${story.headline}" as FAILED in history.`);
      } catch {}
    }
    throw err;
  }
}

export function scoreStoryForAutopilot(story) {
  if (!story) return 0;
  let score = 0;
  if (story.status === "APPROVED") score += 100;
  if (story.isVideoFirst) score += 6;
  if (story.isXTrend) score += 4;
  if (story.isTrending) score += 5;
  if (String(story.videoRefUrl || "").trim()) score += 3;
  if (Array.isArray(story.subjects) && story.subjects.length > 0) score += 2;
  if (!story.heroImageUrl && !(Array.isArray(story.subjects) && story.subjects.length > 0)) {
    score -= 5;
  }
  if (
    /\b(says|tells|warns|slams|speaks|interview|video|watch|captured|moment|summons|announces)\b/i.test(
      story.headline || ""
    )
  ) {
    score += 2;
  }
  const ageHrs = story.pubDate
    ? Math.max(0, (Date.now() - Date.parse(story.pubDate)) / 3_600_000)
    : 12;
  if (!Number.isNaN(ageHrs)) {
    if (ageHrs <= 6) score += 3;
    else if (ageHrs <= 12) score += 2;
    else if (ageHrs <= 24) score += 1;
  }
  if (String(story.summary || "").length > 40) score += 1;
  if (Array.isArray(story.beats) && story.beats.length >= 3) score += 1;
  return score;
}

export function selectAutopilotNewsStyle(story, requestedStyle = "auto") {
  const req = String(requestedStyle || "").trim().toLowerCase();
  if (req && req !== "auto" && VALID_NEWS_STYLES.has(req)) return req;
  if (story?.category === "genz" || story?.category === "campus") {
    return "genz-culture";
  }
  const h = String(story?.headline || "");
  if (
    /\b(interview|press conference|tells|speaks|remarks|quote)\b/i.test(h) &&
    (story?.videoRefUrl || (story?.subjects?.length || 0) > 0)
  ) {
    return "direct-clip";
  }
  if (String(story?.summary || "").length > 170 && (story?.subjects?.length || 0) >= 2) {
    return "deep-brief";
  }
  return "tabloid-brief";
}

/**
 * Counts how many World News Shorts have already been published today (UTC YYYY-MM-DD).
 */
export function countTodayNewsPublishes(
  calendarRows = [],
  historyEntries = [],
  datePrefix = new Date().toISOString().slice(0, 10)
) {
  const seenIds = new Set();
  for (const row of Array.isArray(calendarRows) ? calendarRows : []) {
    const pid = String(row?.Project_ID || "").trim();
    const fmt = String(row?.Format || "").toLowerCase();
    const pDate = String(row?.Publish_Date || "").trim();
    if (!pid || pid.startsWith("EXAMPLE_") || !fmt.includes("news")) continue;
    if (pDate === datePrefix) {
      seenIds.add(String(row?.YouTube_URL || pid));
    }
  }
  for (const h of Array.isArray(historyEntries) ? historyEntries : []) {
    if (String(h?.status || "").toUpperCase() !== "PUBLISHED") continue;
    const finished = String(h?.finishedAt || "").slice(0, 10);
    if (finished === datePrefix) {
      seenIds.add(String(h?.youtubeUrl || h?.id || ""));
    }
  }
  return seenIds.size;
}

export async function runWorldNewsAutopilot({
  category = "all",
  region = "global",
  maxPosts = 1,
  newsStyle = "auto",
  isDemo = false,
  isDry = false,
  force = false,
} = {}) {
  const catFilter = category && category !== "all" ? normalizeNewsCategory(category) : "all";
  const resolvedRegion = normalizeNewsRegion(region);
  let db = readNewsDb();

  const dailyCap = Math.max(1, Number(process.env.MAX_DAILY_NEWS_POSTS || 6) || 6);
  if (!isDemo && !isDry && !force) {
    const todayCount = countTodayNewsPublishes(loadCalendarRows(), db.history || []);
    if (todayCount >= dailyCap) {
      console.log(
        `[WORLD-NEWS] Daily news pacing cap reached (${todayCount}/${dailyCap} published today UTC). Skipping publish to protect channel health.`
      );
      writeEngineStatus({
        state: "healthy",
        action: process.env.ACTION || "autopilot-news",
        category: "pacing_cap",
        errorSummary: "",
        diagnosis: `Daily news cap reached (${todayCount}/${dailyCap} UTC).`,
        fixSummary: "",
        userActionRequired: "",
      });
      return { publishedCount: 0, results: [], paced: true };
    }
  }

  const allowedBroadCats =
    catFilter === "all"
      ? new Set(
          String(process.env.AUTOPILOT_NEWS_CATEGORIES || "entertainment,genz,sports,tech")
            .split(",")
            .map((c) => normalizeNewsCategory(c.trim()))
            .filter(Boolean)
        )
      : null;

  const matchesFilter = (s) => {
    if (s.status !== "APPROVED" && s.status !== "PENDING") return false;
    const stCat = normalizeNewsCategory(s.category);
    if (catFilter !== "all" && stCat !== catFilter) return false;
    if (catFilter === "all" && allowedBroadCats && allowedBroadCats.size > 0 && s.status !== "APPROVED") {
      if (!allowedBroadCats.has(stCat)) return false;
    }
    if (resolvedRegion !== "global" && normalizeNewsRegion(s.region) !== resolvedRegion) return false;
    return true;
  };
  let pool = (db.stories || []).filter(matchesFilter);

  if (pool.length < 3 && !isDemo) {
    console.log(
      `[WORLD-NEWS] Autopilot scouting fresh stories (category=${catFilter}, region=${resolvedRegion})...`
    );
    await scoutWorldwideNews({ category: catFilter, region: resolvedRegion, newsStyle, limit: 8 });
    db = readNewsDb();
    pool = (db.stories || []).filter(matchesFilter);
  }

  const ranked = [...pool].sort((a, b) => scoreStoryForAutopilot(b) - scoreStoryForAutopilot(a));
  const limitPosts = Math.max(1, Math.min(3, Number(maxPosts) || 1));
  const maxAttempts = Math.min(ranked.length, Math.max(4, limitPosts * 4));
  const results = [];
  let publishedCount = 0;

  for (let idx = 0; idx < maxAttempts && publishedCount < limitPosts; idx++) {
    const cand = ranked[idx];
    const pickedStyle = selectAutopilotNewsStyle(cand, newsStyle);
    console.log(
      `[WORLD-NEWS] Autopilot attempt ${idx + 1}/${maxAttempts}: "${cand.headline}" (score=${scoreStoryForAutopilot(
        cand
      )}, style=${pickedStyle})`
    );
    const res = await publishWorldNews({
      newsId: cand.id,
      newsStyle: pickedStyle,
      requireRealVideo: !isDemo,
      allowPhotoFallback: false,
      isDemo,
      isDry,
      archiveOnSkip: false,
    });
    if (res?.skippedNoVideo) {
      if (!isDemo && !isDry) {
        const curDb = readNewsDb();
        const remaining = (curDb.stories || []).filter((s) => s.id !== cand.id);
        const nextHistory = [
          {
            id: cand.id,
            headline: cand.headline,
            category: normalizeNewsCategory(cand.category),
            status: res?.skippedNoMedia ? "SKIPPED_NO_MEDIA" : "SKIPPED_NO_VIDEO",
            youtubeUrl: "",
            finishedAt: new Date().toISOString(),
          },
          ...(curDb.history || []).filter((h) => h?.id && h.id !== cand.id),
        ];
        writeNewsDb({ ...curDb, stories: remaining, history: nextHistory });
      }
      continue;
    }
    results.push(res);
    publishedCount++;
  }

  console.log(
    `[WORLD-NEWS] Autopilot finished: published=${publishedCount}/${limitPosts} story(ies).`
  );
  return { publishedCount, results };
}

const isMain =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

/**
 * Builds and saves/returns a verified Breaking News story directly from any public X post URL ($0 cost).
 */
export async function createStoryFromXUrl(
  xUrl,
  { category = "auto", region = "global", newsStyle = "auto" } = {}
) {
  const post = await fetchFreeXPost(xUrl, { timeoutMs: 9000 });
  if (!post || !post.text) {
    throw new Error(`Could not fetch public X post from "${xUrl}". Ensure the post is public.`);
  }

  const rawBody = post.text.slice(0, 220).trim();
  const headline = `${post.authorName}: ${rawBody.slice(0, 118)}${rawBody.length > 118 ? "…" : ""}`;
  const summary = post.quoteText ? `${post.text} — Quoting: ${post.quoteText}` : post.text;
  const pseudoItem = {
    headline: `${headline} ${summary}`,
    summary,
    sourceName: `@${post.screenName} · X`,
  };
  const resolvedCat =
    category && category !== "auto" && category !== "all"
      ? normalizeNewsCategory(category)
      : inferAccurateCategory(pseudoItem, "auto");
  const regDet = detectRegionsInText(headline, summary, pseudoItem.sourceName);
  const resolvedReg =
    region && region !== "global"
      ? normalizeNewsRegion(region)
      : Array.from(regDet.textRegions || [])[0] || "global";
  const resolvedStyle =
    newsStyle && newsStyle !== "auto"
      ? normalizeNewsStyle(newsStyle)
      : resolvedCat === "genz" || resolvedCat === "campus"
        ? "genz-culture"
        : "tabloid-brief";

  const entityNames = extractNamedEntities(`${post.authorName} ${post.text}`).slice(0, 2);
  const viral = buildViralHashtagsAndTags({
    category: resolvedCat,
    entities: [post.authorName, ...entityNames],
    headline,
  });

  const id = `wn_x_${post.statusId}`;
  const story = {
    id,
    category: resolvedCat,
    region: resolvedReg,
    newsStyle: resolvedStyle,
    headline,
    hookHeadline: `${post.authorName.toUpperCase()} ON X`.slice(0, 56),
    viralTitle: `${headline.slice(0, 82)} #shorts`,
    summary: summary.slice(0, 280),
    sourceName: `@${post.screenName} · X`,
    sourceUrl: post.url,
    xPostUrl: post.url,
    videoRefUrl: post.videos?.length ? post.url : "",
    xMediaVideos: post.videos || [],
    xMediaPhotos: post.photos || [],
    heroImageUrl: post.photos?.[0] || post.avatarUrl || "",
    pubDate: post.createdAt || new Date().toISOString(),
    isTrending: true,
    isXTrend: true,
    xTrendTopic: `@${post.screenName}`,
    createdAt: new Date().toISOString(),
    subjects: [
      {
        name: post.authorName,
        role: `@${post.screenName} on X`,
        imageUrl: post.avatarUrl || post.photos?.[0] || "",
      },
    ],
    hashtags: viral.hashtags,
    youtubeTags: viral.youtubeTags,
    youtubeDescription: `${post.text}\n\nSource: @${post.screenName} on X (${post.url})\n\n${viral.hashtagsLine}`,
    beats: [
      {
        id: "beat-1",
        layout: "full",
        text: `${post.authorName} sparked major buzz on X: ${rawBody.slice(0, 150)}`,
        speakerName: post.authorName,
        speakerRole: `@${post.screenName} · X`,
        transition: "none",
        sfx: "boom",
      },
    ],
    status: "APPROVED",
    updatedAt: new Date().toISOString(),
    youtubeUrl: "",
  };

  const db = readNewsDb();
  const nextStories = [story, ...(db.stories || []).filter((s) => s.id !== story.id)];
  writeNewsDb({ ...db, stories: nextStories });
  return story;
}

if (isMain) {
  const argv = process.argv.slice(2);
  const isScout = argv.includes("--scout");
  const isAutopilot = argv.includes("--autopilot");
  const isDemo = argv.includes("--demo");
  const isDry = argv.includes("--dry-run") || isDemo;
  const xUrlArg =
    argv.find((a) => a.startsWith("--x-url="))?.split("=").slice(1).join("=") ||
    process.env.NEWS_X_URL ||
    "";
  const catArg =
    argv.find((a) => a.startsWith("--category="))?.split("=")[1] ||
    process.env.NEWS_CATEGORY ||
    "all";
  const regionArg =
    argv.find((a) => a.startsWith("--region="))?.split("=")[1] ||
    process.env.NEWS_REGION ||
    "global";
  const idArg =
    argv.find((a) => a.startsWith("--publish-id="))?.split("=")[1] ||
    process.env.NEWS_ID ||
    "";
  const styleArg =
    argv.find((a) => a.startsWith("--style="))?.split("=")[1] ||
    process.env.NEWS_STYLE ||
    (isAutopilot ? "auto" : "tabloid-brief");
  const maxPostsArg = Number(
    argv.find((a) => a.startsWith("--max-posts="))?.split("=")[1] ||
      process.env.NEWS_MAX_POSTS ||
      "1"
  );

  try {
    if (xUrlArg && !isScout && !isAutopilot && !idArg) {
      const xStory = await createStoryFromXUrl(xUrlArg, {
        category: catArg,
        region: regionArg,
        newsStyle: styleArg,
      });
      await publishWorldNews({
        newsId: xStory.id,
        newsStyle: styleArg,
        allowPhotoFallback: true,
        isDemo,
        isDry,
      });
    } else if (isScout) {
      await scoutWorldwideNews({ category: catArg, region: regionArg, newsStyle: styleArg, limit: 8 });
    } else if (isAutopilot) {
      await runWorldNewsAutopilot({
        category: catArg,
        region: regionArg,
        maxPosts: maxPostsArg,
        newsStyle: styleArg,
        isDemo,
        isDry,
      });
    } else {
      await publishWorldNews({
        newsId: idArg,
        newsStyle: styleArg,
        allowPhotoFallback: Boolean(idArg),
        isDemo,
        isDry,
      });
    }
  } catch (err) {
    const gInfo = formatGoogleApiError(err);
    const cleanMsg = gInfo?.reason || gInfo?.status ? gInfo.message : String(err?.message || err || "Unknown error");
    console.error(`[WORLD-NEWS] Fatal error: ${cleanMsg}`);
    if (err?.stack) console.error(String(err.stack).split(/\r?\n/).slice(0, 6).join("\n"));
    process.exit(1);
  }
}
