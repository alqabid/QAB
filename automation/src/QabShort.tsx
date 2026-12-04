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
import type { ShortJobProps, StreamPlatform } from "./types";

const PLATFORM_COLORS: Record<StreamPlatform, string> = {
  TWITCH: tokens.colors.platformBadgesOnly.twitch,
  KICK: tokens.colors.platformBadgesOnly.kick,
  YOUTUBE: tokens.colors.platformBadgesOnly.youtube,
};

export const QabShort: React.FC<ShortJobProps> = ({
  videoSrc,
  template,
  brandName,
  streamerHandle,
  platform,
  hookSublabel,
  hookHeadline,
  captions,
  zoomPulses,
  introVoSrc,
  introVoDurationFrames = 0,
}) => {
  loadBrandFonts();
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const currentMs = (frame / fps) * 1000;

  // Dynamic zoom + subtle impact shake from audio peaks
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
      activeScale = Math.max(activeScale, 1 + (pulse.scale - 1) * punch);

      if (localFrame < 9 && pulse.shakePx > 0) {
        const decay = 1 - localFrame / 9;
        shakeX = Math.sin(localFrame * 2.7) * pulse.shakePx * decay;
        shakeY = Math.cos(localFrame * 3.4) * pulse.shakePx * decay;
      }
    }
  }

  // Duck clip audio smoothly during intro VO
  const clipVolume =
    introVoSrc && introVoDurationFrames > 0
      ? interpolate(
          frame,
          [0, introVoDurationFrames, introVoDurationFrames + 8],
          [0.32, 0.32, 1.0],
          { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
        )
      : 1.0;

  // Hook banner timing (first ~2.4s)
  const hookEndFrame = Math.round(fps * 2.4);
  const hookEnter = spring({
    frame,
    fps,
    config: { damping: 14, stiffness: 220 },
  });
  const hookExit = interpolate(frame, [hookEndFrame - 8, hookEndFrame], [1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const hookVisible = frame < hookEndFrame && hookHeadline.trim().length > 0;

  // Active 1-3 word caption page
  const activePage = captions.find((p) => currentMs >= p.startMs && currentMs <= p.endMs);
  const pageStartFrame = activePage ? Math.floor((activePage.startMs / 1000) * fps) : 0;
  const captionPop = activePage
    ? spring({
        frame: Math.max(0, frame - pageStartFrame),
        fps,
        config: { damping: 12, stiffness: 320, mass: 0.65 },
      })
    : 1;

  const splitTopHeight = tokens.layout.shorts9x16.templateA_GamingSplit.splitY;
  const dividerHeight = tokens.layout.shorts9x16.templateA_GamingSplit.dividerThicknessPx;
  const splitBottomHeight = tokens.layout.shorts9x16.height - splitTopHeight - dividerHeight;

  const resolvedVideoSrc = videoSrc.startsWith("http") ? videoSrc : staticFile(videoSrc);
  const resolvedVoSrc = introVoSrc
    ? introVoSrc.startsWith("http")
      ? introVoSrc
      : staticFile(introVoSrc)
    : undefined;

  const videoTransformStyle: React.CSSProperties = {
    width: "100%",
    height: "100%",
    objectFit: "cover",
    transform: `translate(${shakeX}px, ${shakeY}px) scale(${activeScale})`,
  };

  return (
    <AbsoluteFill style={{ backgroundColor: tokens.colors.base.obsidian, overflow: "hidden" }}>
      {/* Video Layer */}
      {template === "split" ? (
        <AbsoluteFill>
          {/* Top 42% Facecam Crop (muted so audio does not double) */}
          <div
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              width: "100%",
              height: splitTopHeight,
              overflow: "hidden",
            }}
          >
            <OffthreadVideo
              src={resolvedVideoSrc}
              muted
              style={{
                ...videoTransformStyle,
                objectPosition: "50% 25%",
              }}
            />
          </div>

          {/* 8px Hyper Volt Yellow Divider + Micro Notch */}
          <div
            style={{
              position: "absolute",
              top: splitTopHeight,
              left: 0,
              width: "100%",
              height: dividerHeight,
              backgroundColor: tokens.colors.brand.voltYellow,
              boxShadow: "0 0 24px rgba(255, 230, 0, 0.55)",
              zIndex: 5,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <div
              style={{
                backgroundColor: tokens.colors.base.obsidian,
                border: `2px solid ${tokens.colors.brand.voltYellow}`,
                borderRadius: 999,
                padding: "2px 18px",
                fontFamily: "'JetBrains Mono', monospace",
                fontWeight: 700,
                fontSize: 16,
                letterSpacing: "0.14em",
                color: tokens.colors.brand.voltYellow,
              }}
            >
              {brandName}
            </div>
          </div>

          {/* Bottom 58% Action / Gameplay Crop */}
          <div
            style={{
              position: "absolute",
              top: splitTopHeight + dividerHeight,
              left: 0,
              width: "100%",
              height: splitBottomHeight,
              overflow: "hidden",
            }}
          >
            <OffthreadVideo
              src={resolvedVideoSrc}
              volume={clipVolume}
              style={{
                ...videoTransformStyle,
                objectPosition: "50% 65%",
              }}
            />
          </div>
        </AbsoluteFill>
      ) : (
        <AbsoluteFill>
          <OffthreadVideo
            src={resolvedVideoSrc}
            volume={clipVolume}
            style={{
              ...videoTransformStyle,
              objectPosition: "50% 45%",
            }}
          />
          {/* Subtle top/bottom contrast vignette */}
          <div
            style={{
              position: "absolute",
              inset: 0,
              background:
                "linear-gradient(180deg, rgba(10,10,14,0.45) 0%, rgba(10,10,14,0) 24%, rgba(10,10,14,0) 62%, rgba(10,10,14,0.55) 100%)",
              pointerEvents: "none",
            }}
          />
        </AbsoluteFill>
      )}

      {/* Optional Auto Intro Hook Voiceover */}
      {resolvedVoSrc ? <Audio src={resolvedVoSrc} volume={1.0} /> : null}

      {/* Corner Watermark Bug (35% opacity, top-left safe pocket) */}
      <div
        style={{
          position: "absolute",
          top: 190,
          left: 60,
          opacity: tokens.brand.onVideoFootprint.cornerBugOpacity,
          backgroundColor: "rgba(10, 10, 14, 0.92)",
          border: "2px solid rgba(255, 255, 255, 0.24)",
          borderRadius: 12,
          padding: "10px 20px",
          display: "flex",
          alignItems: "center",
          gap: 12,
          zIndex: 20,
        }}
      >
        <div
          style={{
            width: 9,
            height: 28,
            backgroundColor: tokens.colors.brand.voltYellow,
            transform: "skewX(-16deg)",
            borderRadius: 2,
          }}
        />
        <span
          style={{
            fontFamily: "'Archivo Black', sans-serif",
            fontSize: 30,
            letterSpacing: "0.06em",
            color: tokens.colors.brand.pureWhite,
          }}
        >
          {brandName}
        </span>
      </div>

      {/* 1–2.4s Branded Hook Banner (Y: 220–380 safe pocket) */}
      {hookVisible ? (
        <div
          style={{
            position: "absolute",
            top: 265,
            left: 60,
            right: 180,
            zIndex: 30,
            opacity: hookExit,
            transform: `translateY(${interpolate(hookEnter, [0, 1], [-24, 0])}px) scale(${interpolate(
              hookEnter,
              [0, 1],
              [0.92, 1]
            )})`,
            backgroundColor: "rgba(20, 20, 28, 0.95)",
            borderLeft: `12px solid ${tokens.colors.brand.voltYellow}`,
            borderTop: `2px solid ${tokens.colors.base.subtleBorder}`,
            borderRight: `2px solid ${tokens.colors.base.subtleBorder}`,
            borderBottom: `2px solid ${tokens.colors.base.subtleBorder}`,
            borderRadius: 16,
            padding: "18px 26px",
            boxShadow: "0 18px 40px rgba(0, 0, 0, 0.72)",
          }}
        >
          <div
            style={{
              fontFamily: "'JetBrains Mono', monospace",
              fontWeight: 700,
              fontSize: 22,
              letterSpacing: "0.08em",
              color: tokens.colors.brand.voltYellow,
              marginBottom: 6,
              textTransform: "uppercase",
            }}
          >
            {hookSublabel}
          </div>
          <div
            style={{
              fontFamily: "'Archivo Black', sans-serif",
              fontSize: 44,
              lineHeight: 1.08,
              color: tokens.colors.brand.pureWhite,
              textTransform: "uppercase",
              letterSpacing: "0.02em",
            }}
          >
            {hookHeadline}
          </div>
        </div>
      ) : null}

      {/* Streamer Credit Badge (@streamer · PLATFORM) */}
      <div
        style={{
          position: "absolute",
          top: 1130,
          left: 60,
          zIndex: 25,
          backgroundColor: "rgba(10, 10, 14, 0.86)",
          border: "2px solid rgba(255, 255, 255, 0.18)",
          borderRadius: 999,
          padding: "10px 22px",
          display: "inline-flex",
          alignItems: "center",
          gap: 12,
        }}
      >
        <div
          style={{
            width: 14,
            height: 14,
            borderRadius: "50%",
            backgroundColor: PLATFORM_COLORS[platform],
          }}
        />
        <span
          style={{
            fontFamily: "'JetBrains Mono', monospace",
            fontWeight: 700,
            fontSize: 24,
            letterSpacing: "0.06em",
            color: tokens.colors.brand.pureWhite,
            textTransform: "uppercase",
          }}
        >
          {streamerHandle} · {platform}
        </span>
      </div>

      {/* Dynamic 1–3 Word Kinetic Captions (Y: 1220–1380 safe band) */}
      {activePage ? (
        <div
          style={{
            position: "absolute",
            top: 1225,
            left: 60,
            right: 170,
            height: 165,
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "center",
            gap: "12px 18px",
            zIndex: 35,
            transform: `scale(${interpolate(captionPop, [0, 1], [0.84, 1])})`,
          }}
        >
          {activePage.words.map((w, idx) => {
            const isSpeaking = currentMs >= w.startMs && currentMs <= w.endMs;
            let fillColor = tokens.colors.caption.baseText;
            if (w.emphasis === "crimson") {
              fillColor = tokens.colors.caption.punchlineWord;
            } else if (w.emphasis === "volt" || isSpeaking) {
              fillColor = tokens.colors.caption.activeWord;
            }

            return (
              <span
                key={`${w.startMs}-${idx}`}
                style={{
                  fontFamily: "'Montserrat', sans-serif",
                  fontWeight: 900,
                  fontSize: 64,
                  lineHeight: 1.04,
                  textTransform: "uppercase",
                  color: fillColor,
                  WebkitTextStroke: "4px #000000",
                  paintOrder: "stroke fill",
                  textShadow:
                    "-4px -4px 0 #000, 4px -4px 0 #000, -4px 4px 0 #000, 4px 4px 0 #000, 0 10px 0 rgba(0,0,0,0.95)",
                  transform: isSpeaking ? "scale(1.07)" : "scale(1)",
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
