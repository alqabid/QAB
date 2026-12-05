export type WordEmphasis = "normal" | "volt" | "crimson";

export interface WordToken {
  text: string;
  startMs: number;
  endMs: number;
  emphasis: WordEmphasis;
}

export interface CaptionPage {
  startMs: number;
  endMs: number;
  words: WordToken[];
}

export interface ZoomPulse {
  startFrame: number;
  durationFrames: number;
  scale: number;
  shakePx: number;
}

export type StreamPlatform = "TWITCH" | "KICK" | "YOUTUBE" | "NEWS";
export type ShortTemplate = "split" | "irl";
export type ShortFormat = "clip" | "comparison" | "news" | "ranking";
export type SegmentLayout = "full" | "split" | "dual-split";
export type SegmentKind = "vo-intro" | "clip" | "vo-bridge" | "vo-outro" | "news-broll";

export type TimelineSegment = {
  id: string;
  kind: SegmentKind;
  startFrame: number;
  durationFrames: number;
  layout: SegmentLayout;
  videoSrc: string;
  videoStartFromFrame?: number;
  videoVolume: number;
  secondaryVideoSrc?: string;
  secondaryStartFromFrame?: number;
  voSrc?: string;
  captions: CaptionPage[];
  zoomPulses: ZoomPulse[];
  transitionIn?: "none" | "whip";
  facecamBox?: [number, number, number, number];
  gameFocusBox?: [number, number, number, number];
  faceFocus?: [number, number];
  sourceWidth?: number;
  sourceHeight?: number;
  rankNumber?: number;
  rankLabel?: string;
};

export type ShortJobProps = {
  projectId: string;
  format?: ShortFormat;
  videoSrc: string;
  durationInFrames: number;
  fps: number;
  template: ShortTemplate;
  brandName: string;
  brandHandle: string;
  streamerHandle: string;
  platform: StreamPlatform;
  hookSublabel: string;
  hookHeadline: string;
  captions: CaptionPage[];
  zoomPulses: ZoomPulse[];
  introVoSrc?: string;
  introVoDurationFrames?: number;
  segments?: TimelineSegment[];
  whooshFrames?: number[];
  musicSrc?: string;
  musicBaseVolume?: number;
  continuousVoSrc?: string;
  globalCaptions?: CaptionPage[];
  rankingTitle?: string;
  rankingItems?: Array<{ rank: number; label: string }>;
};

export type ThumbHeadlineWord = {
  text: string;
  style: "boldWhite" | "lightYellow";
};

export type ThumbStyleVariant = "editorial-gold" | "editorial-stack" | "neon-cyber";

export type PosterTheme =
  | "dark-doc-top"
  | "dark-doc-bottom"
  | "video-frame-3d-blue"
  | "mafiathon-vintage"
  | "sunset-3d-gold"
  | "cyber-tall-blue"
  | "chrome-gold-collab"
  | "blockbuster-impact"
  | "studio-magazine-hdr"
  | "vs-1v1-boxing";

export type ThumbDesign = {
  posterTheme: PosterTheme;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  topLine: string;
  mainTitle: string;
  bottomLine: string;
  fighterA?: string;
  fighterB?: string;
  categoryBadge?: string;
  sceneConcept?: string;
};

export type ThumbJobProps = {
  bgImageSrc: string;
  subjectImageSrc?: string;
  secondarySubjectImageSrc?: string;
  brandName: string;
  brandHandle?: string;
  avatarSrc?: string;
  styleVariant?: ThumbStyleVariant;
  design?: ThumbDesign;
  kicker: string;
  headlineWords: ThumbHeadlineWord[];
  pillText: string;
};
