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

export type StreamPlatform = "TWITCH" | "KICK" | "YOUTUBE";
export type ShortTemplate = "split" | "irl";

export type ShortJobProps = {
  projectId: string;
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
};

export type ThumbHeadlineWord = {
  text: string;
  style: "boldWhite" | "lightYellow";
};

export type ThumbJobProps = {
  bgImageSrc: string;
  brandName: string;
  kicker: string;
  headlineWords: ThumbHeadlineWord[];
  pillText: string;
};
