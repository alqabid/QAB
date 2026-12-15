import React from "react";
import { Composition, Still, type CalculateMetadataFunction } from "remotion";
import { QabShort } from "./QabShort";
import { QabThumb } from "./QabThumb";
import { QabCartoonThumb } from "./QabCartoonThumb";
import { QabStoryboardShort, computeStoryboardTotalFrames } from "./QabStoryboardShort";
import { QabNewsShort, computeNewsTotalFrames } from "./QabNewsShort";
import { QabDocumentary, computeDocumentaryTotalFrames } from "./QabDocumentary";
import { QabDocumentaryThumb } from "./QabDocumentaryThumb";
import { QabWisdom, computeWisdomTotalFrames } from "./QabWisdom";
import { QabWisdomThumb } from "./QabWisdomThumb";
import type {
  CartoonThumbProps,
  DocumentaryJobProps,
  DocumentaryThumbProps,
  ShortJobProps,
  StoryboardJobProps,
  ThumbJobProps,
  WisdomJobProps,
  WisdomThumbProps,
  WorldNewsJobProps,
} from "./types";

const defaultProps: ShortJobProps = {
  projectId: "preview-short",
  format: "clip",
  videoSrc: "",
  durationInFrames: 240,
  fps: 30,
  template: "split",
  brandName: "QAB",
  brandHandle: "@qabid1",
  streamerHandle: "@KAICENAT",
  platform: "TWITCH",
  hookSublabel: "QAB · VIRAL CLIP",
  hookHeadline: "HE INSTANTLY REGRETTED THIS",
  captions: [
    {
      startMs: 0,
      endMs: 1200,
      words: [
        { text: "BRO", startMs: 0, endMs: 350, emphasis: "normal" },
        { text: "REALLY", startMs: 350, endMs: 750, emphasis: "volt" },
        { text: "CRASHED", startMs: 750, endMs: 1200, emphasis: "crimson" },
      ],
    },
  ],
  zoomPulses: [{ startFrame: 22, durationFrames: 24, scale: 1.22, shakePx: 5 }],
};

const defaultThumbProps: ThumbJobProps = {
  bgImageSrc: "",
  brandName: "QAB",
  brandHandle: "@qabid1",
  avatarSrc: "logo.png",
  styleVariant: "editorial-gold",
  design: {
    posterTheme: "sunset-3d-gold",
    primaryColor: "#FFB347",
    secondaryColor: "#7C3AED",
    accentColor: "#FFE600",
    topLine: "KAI CENAT",
    mainTitle: "LOST IT",
    bottomLine: "LIVE ON STREAM",
  },
  kicker: "KAI CENAT LIVE",
  headlineWords: [
    { text: "BRO", style: "boldWhite" },
    { text: "REALLY", style: "lightYellow" },
    { text: "LOST", style: "boldWhite" },
    { text: "IT", style: "boldWhite" },
  ],
  pillText: "WATCH FULL CLIP",
};

const defaultCartoonThumbProps: CartoonThumbProps = {
  cartoonScene: {
    style: "saturday-2d",
    bgPreset: "living-room",
    castMode: "likeness",
    renderMode: "vector-rig",
    sceneRoom: "living-room",
    audioSrc: "",
    audioStartFromFrame: 0,
    characters: [
      {
        id: "A",
        name: "Creator",
        accentColor: "#FACC15",
      },
    ],
    beats: [],
    audioEnvelope: [],
  },
  headline: "WHAT JUST HAPPENED?!",
  kicker: "KAI CENAT",
  brandName: "QAB",
  brandHandle: "@qabid1",
};

const defaultStoryboardProps: StoryboardJobProps = {
  projectId: "preview-storyboard",
  title: "Storyboard Preview",
  style: "saturday-2d",
  brandName: "QAB",
  brandHandle: "@qabid1",
  fps: 30,
  durationInFrames: 180,
  characters: [
    {
      id: "char-1",
      name: "Alex",
      visualPrompt: "expressive young creator wearing black hoodie",
      voice: "am_michael",
      accentColor: "#FACC15",
    },
  ],
  scenes: [
    {
      id: "scene-1",
      speakerName: "Alex",
      dialogue: "Watch what happens next in this story.",
      visualPrompt: "bright animated loft studio background",
      emotion: "talking",
      gesture: "point",
      motion: "zoom-in",
      transition: "slide",
      durationInFrames: 96,
    },
    {
      id: "scene-2",
      speakerName: "Alex",
      dialogue: "Every scene gets custom art, voices, and transitions.",
      visualPrompt: "neon cyberpunk alley at sunset",
      emotion: "shocked",
      gesture: "hands-up",
      motion: "dramatic-push",
      transition: "none",
      durationInFrames: 96,
    },
  ],
};

const defaultNewsProps: WorldNewsJobProps = {
  projectId: "preview-news",
  category: "world",
  headline: "Global Leaders & Fans React To Historic Breaking Moment",
  kicker: "BREAKING",
  sourceName: "QAB World Desk",
  brandName: "QAB",
  brandHandle: "@qabid1",
  fps: 30,
  durationInFrames: 180,
  beats: [
    {
      id: "beat-1",
      text: "Nobody saw this shocking announcement coming hours ago.",
      highlightStat: "BREAKING GLOBAL UPDATE",
      motion: "zoom-in",
      transition: "slide",
      durationInFrames: 96,
      subjects: [{ name: "World Leaders", role: "Global Summit" }],
    },
    {
      id: "beat-2",
      text: "Millions reacted online as official details broke worldwide.",
      highlightStat: "TRENDING WORLDWIDE",
      motion: "dramatic-push",
      transition: "none",
      durationInFrames: 96,
      subjects: [{ name: "Global Reaction", role: "Breaking Report" }],
    },
  ],
};

const defaultDocumentaryProps: DocumentaryJobProps = {
  projectId: "preview-documentary",
  topic: "Burna Boy",
  subjectType: "person",
  title: "The Rise of Burna Boy",
  subtitle: "From Port Harcourt to global stadium headliner.",
  tone: "investigative",
  accentColor: "#EF4444",
  brandName: "QAB",
  brandHandle: "@qabid1",
  fps: 30,
  durationInFrames: 300,
  showCaptions: true,
  verifiedSocials: [
    {
      platform: "x",
      label: "X (Twitter)",
      handle: "@burnaboy",
      url: "https://x.com/burnaboy",
      verifiedSource: "Verified via Wikidata (Q16199441)",
    },
  ],
  bibliography: [
    {
      id: 1,
      title: "Burna Boy — Wikipedia",
      publisher: "Wikipedia",
      url: "https://en.wikipedia.org/wiki/Burna_Boy",
      type: "encyclopedia",
    },
  ],
  beats: [
    {
      id: "doc-b1",
      chapterIndex: 1,
      chapterTitle: "Origins",
      chapterEra: "2012",
      isChapterOpener: true,
      layout: "cinematic-video",
      narration: "In 2012, few predicted a Lagos breakthrough would sell out stadiums worldwide.",
      onScreenTitle: "The Early Breakthrough",
      citationLabel: "[1] Wikipedia",
      durationInFrames: 180,
    },
  ],
};

const defaultDocumentaryThumbProps: DocumentaryThumbProps = {
  displayWord: "BURNA",
  topicLabel: "BURNA BOY // CASE FILE",
  documentaryTitle: "FROM LAGOS TO GLOBAL STADIUMS",
  plaqueTitle: "Burna Boy",
  plaqueSub: "1991 - 2026",
  mood: "mugshot-drama",
  accentColor: "#EF4444",
  showPlaque: true,
};

const calculateDocumentaryMetadata: CalculateMetadataFunction<DocumentaryJobProps> = ({
  props,
}) => {
  const computed = computeDocumentaryTotalFrames(props.beats || []);
  return {
    durationInFrames: Math.min(14400, Math.max(90, Number(props.durationInFrames) || computed)),
    fps: Number(props.fps) || 30,
    width: 1920,
    height: 1080,
  };
};

const calculateMetadata: CalculateMetadataFunction<ShortJobProps> = ({
  props,
}) => {
  return {
    durationInFrames: Math.max(30, Number(props.durationInFrames) || 240),
    fps: Number(props.fps) || 30,
    width: 1080,
    height: 1920,
  };
};

const calculateStoryboardMetadata: CalculateMetadataFunction<StoryboardJobProps> = ({
  props,
}) => {
  const computed = computeStoryboardTotalFrames(props.scenes || []);
  return {
    durationInFrames: Math.max(36, Number(props.durationInFrames) || computed),
    fps: Number(props.fps) || 30,
    width: 1080,
    height: 1920,
  };
};

const calculateNewsMetadata: CalculateMetadataFunction<WorldNewsJobProps> = ({
  props,
}) => {
  const computed = computeNewsTotalFrames(props.beats || []);
  return {
    durationInFrames: Math.max(42, Number(props.durationInFrames) || computed),
    fps: Number(props.fps) || 30,
    width: 1080,
    height: 1920,
  };
};

const defaultWisdomProps: WisdomJobProps = {
  projectId: "preview-wisdom",
  title: "Protect Your Peace",
  aspect: "9:16",
  isCountdown: false,
  brandName: "QAB",
  brandHandle: "@qabid1",
  fps: 30,
  durationInFrames: 180,
  segments: [
    {
      id: "seg-1",
      countdownNumber: 1,
      title: "Quiet Discipline",
      speaker: "Speaker",
      videoSrc: "",
      videoDurationFrames: 180,
      durationInFrames: 180,
      captions: [],
    },
  ],
};

const defaultWisdomThumbProps: WisdomThumbProps = {
  fullTitle: "Why Consistency Beats Talent: The Truth About Outworking Everyone",
  quoteText: "Consistency Beats Talent",
  speakerName: "Life Wisdom",
  topicTag: "LIFE WISDOM",
  brandHandle: "@qabid1",
};

const calculateWisdomShortMetadata: CalculateMetadataFunction<WisdomJobProps> = ({ props }) => {
  const computed = computeWisdomTotalFrames({ ...props, aspect: "9:16" });
  return {
    durationInFrames: Math.min(59 * 30, Math.max(60, Number(props.durationInFrames) || computed)),
    fps: Number(props.fps) || 30,
    width: 1080,
    height: 1920,
  };
};

const calculateWisdomLongMetadata: CalculateMetadataFunction<WisdomJobProps> = ({ props }) => {
  const computed = computeWisdomTotalFrames({ ...props, aspect: "16:9" });
  return {
    durationInFrames: Math.min(420 * 30, Math.max(90, Number(props.durationInFrames) || computed)),
    fps: Number(props.fps) || 30,
    width: 1920,
    height: 1080,
  };
};

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <Composition
        id="QabShort"
        component={QabShort}
        durationInFrames={defaultProps.durationInFrames}
        fps={defaultProps.fps}
        width={1080}
        height={1920}
        defaultProps={defaultProps}
        calculateMetadata={calculateMetadata}
      />
      <Composition
        id="QabStoryboardShort"
        component={QabStoryboardShort}
        durationInFrames={defaultStoryboardProps.durationInFrames}
        fps={defaultStoryboardProps.fps}
        width={1080}
        height={1920}
        defaultProps={defaultStoryboardProps}
        calculateMetadata={calculateStoryboardMetadata}
      />
      <Composition
        id="QabNewsShort"
        component={QabNewsShort}
        durationInFrames={defaultNewsProps.durationInFrames}
        fps={defaultNewsProps.fps}
        width={1080}
        height={1920}
        defaultProps={defaultNewsProps}
        calculateMetadata={calculateNewsMetadata}
      />
      <Composition
        id="QabDocumentary"
        component={QabDocumentary}
        durationInFrames={defaultDocumentaryProps.durationInFrames}
        fps={defaultDocumentaryProps.fps}
        width={1920}
        height={1080}
        defaultProps={defaultDocumentaryProps}
        calculateMetadata={calculateDocumentaryMetadata}
      />
      <Still
        id="QabDocumentaryThumb"
        component={QabDocumentaryThumb}
        width={1280}
        height={720}
        defaultProps={defaultDocumentaryThumbProps}
      />
      <Still
        id="QabThumb"
        component={QabThumb}
        width={1080}
        height={1920}
        defaultProps={defaultThumbProps}
      />
      <Still
        id="QabCartoonThumb"
        component={QabCartoonThumb}
        width={1080}
        height={1920}
        defaultProps={defaultCartoonThumbProps}
      />
      <Composition
        id="QabWisdomShort"
        component={QabWisdom}
        durationInFrames={defaultWisdomProps.durationInFrames}
        fps={30}
        width={1080}
        height={1920}
        defaultProps={{ ...defaultWisdomProps, aspect: "9:16" }}
        calculateMetadata={calculateWisdomShortMetadata}
      />
      <Composition
        id="QabWisdomLong"
        component={QabWisdom}
        durationInFrames={defaultWisdomProps.durationInFrames}
        fps={30}
        width={1920}
        height={1080}
        defaultProps={{ ...defaultWisdomProps, aspect: "16:9" }}
        calculateMetadata={calculateWisdomLongMetadata}
      />
      <Still
        id="QabWisdomThumb"
        component={QabWisdomThumb}
        width={1280}
        height={720}
        defaultProps={defaultWisdomThumbProps}
      />
    </>
  );
};
