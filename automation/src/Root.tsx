import React from "react";
import { Composition, type CalculateMetadataFunction } from "remotion";
import { QabShort } from "./QabShort";
import type { ShortJobProps } from "./types";

const defaultProps: ShortJobProps = {
  projectId: "preview-short",
  videoSrc: "",
  durationInFrames: 240,
  fps: 30,
  template: "irl",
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
  );
};
