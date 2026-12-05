import React from "react";
import { Composition, Still, type CalculateMetadataFunction } from "remotion";
import { QabShort } from "./QabShort";
import { QabThumb } from "./QabThumb";
import type { ShortJobProps, ThumbJobProps } from "./types";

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
      <Still
        id="QabThumb"
        component={QabThumb}
        width={1080}
        height={1920}
        defaultProps={defaultThumbProps}
      />
    </>
  );
};
