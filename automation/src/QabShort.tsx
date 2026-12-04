import React from "react";
import {
  AbsoluteFill,
  Audio,
  OffthreadVideo,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import tokens from "../../_brand/tokens.json";
import { loadBrandFonts } from "./fonts";
import type { ShortJobProps } from "./types";

export const QabShort: React.FC<ShortJobProps> = ({
  videoSrc,
  captions,
  zoomPulses,
  introVoSrc,
  introVoDurationFrames = 0,
}) => {
  loadBrandFonts();
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const currentMs = (frame / fps) * 1000;

  // Subtle dynamic punch-in zoom & light impact shake on audio peaks
  let activeScale = 1;
  let shakeX = 0;
  let shakeY = 0;

  for (const pulse of zoomPulses) {
    if (frame >= pulse.startFrame && frame <= pulse.startFrame + pulse.durationFrames) {
      const localFrame = frame - pulse.startFrame;
      const half = Math.max(4, Math.floor(pulse.durationFrames / 2));
      const punch =
        localFrame < half
          ? spring({ frame: localFrame, fps, config: { damping: 14, stiffness: 260 } })
          : interpolate(localFrame, [half, pulse.durationFrames], [1, 0], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            });
      const cappedScale = Math.min(1.12, pulse.scale);
      activeScale = Math.max(activeScale, 1 + (cappedScale - 1) * punch);

      if (localFrame < 8 && pulse.shakePx > 0) {
        const decay = 1 - localFrame / 8;
        const cappedShake = Math.min(4, pulse.shakePx);
        shakeX = Math.sin(localFrame * 2.7) * cappedShake * decay;
        shakeY = Math.cos(localFrame * 3.4) * cappedShake * decay;
      }
    }
  }

  // Keep pure streamer audio at 100% unless an intro VO was explicitly generated
  const clipVolume =
    introVoSrc && introVoDurationFrames > 0
      ? interpolate(
          frame,
          [0, introVoDurationFrames, introVoDurationFrames + 8],
          [0.35, 0.35, 1.0],
          { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
        )
      : 1.0;

  // Active 1-2 word subtitle beat
  const activePage = captions.find((p) => currentMs >= p.startMs && currentMs <= p.endMs);
  const pageStartFrame = activePage ? Math.floor((activePage.startMs / 1000) * fps) : 0;
  const captionPop = activePage
    ? spring({
        frame: Math.max(0, frame - pageStartFrame),
        fps,
        config: { damping: 13, stiffness: 340, mass: 0.6 },
      })
    : 1;

  const resolvedVideoSrc = videoSrc.startsWith("http") ? videoSrc : staticFile(videoSrc);
  const resolvedVoSrc = introVoSrc
    ? introVoSrc.startsWith("http")
      ? introVoSrc
      : staticFile(introVoSrc)
    : undefined;

  return (
    <AbsoluteFill style={{ backgroundColor: "#000000", overflow: "hidden" }}>
      {/* Full-bleed 9:16 stream video — zero overlays, zero corner bugs, zero banners */}
      <OffthreadVideo
        src={resolvedVideoSrc}
        volume={clipVolume}
        style={{
          width: "100%",
          height: "100%",
          objectFit: "cover",
          objectPosition: "50% 42%",
          transform: `translate(${shakeX}px, ${shakeY}px) scale(${activeScale})`,
        }}
      />

      {/* Optional intro voiceover only if explicitly enabled */}
      {resolvedVoSrc ? <Audio src={resolvedVoSrc} volume={1.0} /> : null}

      {/* Dead-center, ultra-bold condensed subtitles with thick black sticker outline */}
      {activePage ? (
        <div
          style={{
            position: "absolute",
            top: 940,
            left: 80,
            right: 80,
            height: 220,
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "center",
            gap: "10px 22px",
            zIndex: 10,
            transform: `scale(${interpolate(captionPop, [0, 1], [0.88, 1])})`,
          }}
        >
          {activePage.words.map((w, idx) => {
            const isSpeaking = currentMs >= w.startMs && currentMs <= w.endMs;
            const highlightYellow =
              w.emphasis === "volt" ||
              w.emphasis === "crimson" ||
              (activePage.words.length > 1 && isSpeaking);

            const fillColor = highlightYellow
              ? tokens.colors.brand.voltYellow
              : tokens.colors.brand.pureWhite;

            return (
              <span
                key={`${w.startMs}-${idx}`}
                style={{
                  fontFamily: "'Anton', 'Archivo Black', Impact, sans-serif",
                  fontWeight: 400,
                  fontSize: 108,
                  lineHeight: 1.0,
                  letterSpacing: "0.02em",
                  textTransform: "uppercase",
                  color: fillColor,
                  WebkitTextStroke: "24px #000000",
                  paintOrder: "stroke fill",
                  filter: "drop-shadow(0 8px 16px rgba(0, 0, 0, 0.85))",
                  transform: isSpeaking ? "scale(1.04)" : "scale(1)",
                }}
              >
                {w.text}
              </span>
            );
          })}
        </div>
      ) : null}
    </AbsoluteFill>
  );
};
