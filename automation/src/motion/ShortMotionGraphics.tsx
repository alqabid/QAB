import React from "react";
import {
  AbsoluteFill,
  Easing,
  OffthreadVideo,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { evolvePath } from "@remotion/paths";
import { Pie, Star } from "@remotion/shapes";
import { noise2D } from "@remotion/noise";
import { ThreeDShortStudioBackdrop } from "./ThreeDStage";
import type { CaptionPage } from "../types";

const INTER_FONT = "'Plus Jakarta Sans', Inter, -apple-system, sans-serif";
const SERIF_FONT = "'DM Serif Display', Georgia, serif";
const MONO_FONT = "'JetBrains Mono', monospace";

function getActiveCaptionContext(captions: CaptionPage[], frame: number, fps: number) {
  const ms = (frame / Math.max(1, fps)) * 1000;
  const page = (captions || []).find((p) => ms >= p.startMs && ms <= p.endMs + 160);
  if (!page || !Array.isArray(page.words) || page.words.length === 0) {
    return { page: null, activeWord: null, ms, keyword: "" };
  }
  const activeWord = page.words.find((w) => ms >= w.startMs && ms <= w.endMs + 100) || null;
  const longest = [...page.words]
    .map((w) => String(w.text || "").replace(/[^a-zA-Z0-9$%']/g, ""))
    .filter((w) => w.length >= 6)
    .sort((a, b) => b.length - a.length)[0];
  return { page, activeWord, ms, keyword: longest || "" };
}

/**
 * Sleek modern glassmorphic HUD overlay layered over original video (`editStyle === "motion-graphics"`).
 * Uses @remotion/paths, @remotion/shapes, and @remotion/noise with zero boxy retro corner lines.
 */
export const ShortMotionHudOverlay: React.FC<{
  aspect: "9:16" | "16:9";
  captions?: CaptionPage[];
  accentColor?: string;
  speakerLabel?: string;
  durationInFrames?: number;
}> = ({
  aspect = "9:16",
  captions = [],
  accentColor = "#FACC15",
  speakerLabel = "",
  durationInFrames,
}) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames: compDuration } = useVideoConfig();
  const totalDur = Math.max(30, Number(durationInFrames || compDuration) || 120);
  const progress = Math.min(1, Math.max(0, frame / totalDur));
  const isVertical = aspect === "9:16";

  const { activeWord, keyword } = getActiveCaptionContext(captions, frame, fps);
  const keywordPop = spring({
    frame: activeWord ? Math.max(0, frame % 28) : 0,
    fps,
    config: { damping: 16, stiffness: 160 },
  });
  const floatY = noise2D("hud-float", frame * 0.02, 0.3) * 4;

  const progressPath = isVertical ? "M 54 1858 L 1026 1858" : "M 64 1038 L 1856 1038";
  const evolvedProg = evolvePath(progress, progressPath);

  return (
    <AbsoluteFill style={{ pointerEvents: "none", zIndex: 24 }}>
      {/* Top-right Glassmorphic Circular Progress Ring */}
      <div
        style={{
          position: "absolute",
          top: isVertical ? 78 : 44,
          right: isVertical ? 52 : 56,
          width: 52,
          height: 52,
          borderRadius: "50%",
          backgroundColor: "rgba(6, 10, 20, 0.56)",
          backdropFilter: "blur(12px)",
          border: "1px solid rgba(255,255,255,0.16)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          boxShadow: "0 10px 26px rgba(0,0,0,0.45)",
        }}
      >
        <Pie radius={20} progress={1} fill="rgba(255,255,255,0.14)" />
        <div style={{ position: "absolute" }}>
          <Pie radius={20} progress={Math.max(0.03, progress)} fill={accentColor} />
        </div>
        <div
          style={{
            position: "absolute",
            width: 28,
            height: 28,
            borderRadius: "50%",
            backgroundColor: "rgba(6, 10, 20, 0.9)",
          }}
        />
      </div>

      {/* Sleek Glassmorphic 12-Bar Audio Spectrum */}
      <div
        style={{
          position: "absolute",
          top: isVertical ? 148 : 104,
          left: isVertical ? 48 : 54,
          display: "flex",
          alignItems: "flex-end",
          gap: 4,
          height: 24,
          padding: "6px 12px",
          borderRadius: 999,
          backgroundColor: "rgba(6, 10, 20, 0.56)",
          backdropFilter: "blur(12px)",
          border: `1px solid ${accentColor}55`,
          boxShadow: "0 10px 26px rgba(0,0,0,0.4)",
        }}
      >
        {Array.from({ length: 12 }).map((_, bi) => {
          const amp = activeWord
            ? 0.28 + 0.72 * Math.abs(Math.sin(frame * 0.34 + bi * 0.7) * Math.cos(frame * 0.17 + bi * 0.4))
            : 0.16 + 0.16 * Math.abs(Math.sin(frame * 0.12 + bi * 0.6));
          return (
            <div
              key={bi}
              style={{
                width: 3,
                height: Math.round(4 + amp * 16),
                borderRadius: 2,
                backgroundColor: accentColor,
              }}
            />
          );
        })}
      </div>

      {/* Floating Glassmorphic Keyword Callout Pill */}
      {keyword && (
        <div
          style={{
            position: "absolute",
            top: isVertical ? 204 : 112,
            right: isVertical ? 52 : 56,
            padding: "8px 18px",
            borderRadius: 999,
            backgroundColor: "rgba(6, 10, 20, 0.66)",
            backdropFilter: "blur(12px)",
            border: `1px solid ${accentColor}77`,
            fontFamily: MONO_FONT,
            fontWeight: 700,
            fontSize: isVertical ? 17 : 14,
            letterSpacing: "0.14em",
            color: "#FFFFFF",
            textTransform: "uppercase",
            opacity: interpolate(keywordPop, [0, 1], [0.5, 0.98]),
            transform: `translateY(${(interpolate(keywordPop, [0, 1], [10, 0]) + floatY).toFixed(1)}px)`,
            boxShadow: `0 12px 30px rgba(0,0,0,0.48), 0 0 20px ${accentColor}22`,
          }}
        >
          {keyword}
        </div>
      )}

      {/* Subtle Bottom Hairline Progress */}
      <svg
        width={isVertical ? 1080 : 1920}
        height={isVertical ? 1920 : 1080}
        viewBox={isVertical ? "0 0 1080 1920" : "0 0 1920 1080"}
        style={{ position: "absolute", inset: 0 }}
      >
        <path d={progressPath} stroke="rgba(255,255,255,0.14)" strokeWidth={3} fill="none" strokeLinecap="round" />
        <path
          d={progressPath}
          stroke={accentColor}
          strokeWidth={3}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={evolvedProg.strokeDasharray}
          strokeDashoffset={evolvedProg.strokeDashoffset}
        />
      </svg>

      {speakerLabel && (
        <div
          style={{
            position: "absolute",
            bottom: isVertical ? 84 : 44,
            left: isVertical ? 52 : 60,
            fontFamily: MONO_FONT,
            fontWeight: 600,
            fontSize: isVertical ? 16 : 14,
            letterSpacing: "0.16em",
            color: "rgba(255,255,255,0.68)",
            textTransform: "uppercase",
          }}
        >
          {speakerLabel}
        </div>
      )}
    </AbsoluteFill>
  );
};

/**
 * Real 3D WebGL Animated Graphics Stage for Motivation / Wisdom / Story Shorts.
 * Powered by `ThreeDShortStudioBackdrop` (Three.js PBR sculpture + reflective floor + lighting)
 * behind glowing glassmorphic typography & optional real speaker PiP portal.
 * Note: Parent owns the `<Audio>` element so audio is NEVER dropped or doubled!
 */
export const ShortAnimatedGraphicsStage: React.FC<{
  mode: "animated-story" | "kinetic-minimal";
  aspect: "9:16" | "16:9";
  videoSrc: string;
  startFromFrame?: number;
  captions: CaptionPage[];
  title: string;
  speaker: string;
  brandHandle: string;
  accentColor?: string;
}> = ({
  mode,
  aspect,
  videoSrc,
  startFromFrame = 0,
  captions,
  title,
  speaker,
  brandHandle,
  accentColor = "#FACC15",
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const isVertical = aspect === "9:16";
  const safeStart = Math.max(0, Number(startFromFrame) || 0);
  const { page, ms } = getActiveCaptionContext(captions, frame, fps);
  const portalEnter = spring({ frame, fps, config: { damping: 16, stiffness: 105 } });

  if (mode === "kinetic-minimal") {
    const underlinePath = "M 0 10 Q 170 2 340 10";
    const underlineProg = interpolate(frame % 75, [0, 36], [0, 1], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: Easing.out(Easing.cubic),
    });
    const evolvedUnderline = evolvePath(underlineProg, underlinePath);

    return (
      <AbsoluteFill style={{ backgroundColor: "#070609", overflow: "hidden" }}>
        {/* Real 3D Interlocking Gold & Chrome Rings + Faceted Crystal */}
        <ThreeDShortStudioBackdrop mode="kinetic-minimal" accentColor={accentColor} />

        {/* Subtle legibility veil */}
        <AbsoluteFill
          style={{
            background:
              "radial-gradient(ellipse at center, rgba(7,6,9,0.22) 0%, rgba(5,5,7,0.78) 82%)",
            pointerEvents: "none",
          }}
        />

        {/* Top editorial speaker monograph */}
        <div
          style={{
            position: "absolute",
            top: isVertical ? 112 : 58,
            left: isVertical ? 64 : 108,
            right: isVertical ? 64 : 108,
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            zIndex: 20,
          }}
        >
          <span
            style={{
              fontFamily: MONO_FONT,
              fontWeight: 700,
              fontSize: isVertical ? 20 : 16,
              letterSpacing: "0.24em",
              color: "#FBBF24",
              textTransform: "uppercase",
            }}
          >
            {speaker || "REFLECTION"}
          </span>
          <span
            style={{
              fontFamily: MONO_FONT,
              fontSize: isVertical ? 18 : 15,
              color: "rgba(255,255,255,0.55)",
            }}
          >
            {brandHandle || "@qabid1"}
          </span>
        </div>

        {/* Center massive Serif kinetic quote */}
        <AbsoluteFill
          style={{
            justifyContent: "center",
            alignItems: "center",
            padding: isVertical ? "0 76px" : "0 180px",
            textAlign: "center",
            zIndex: 22,
          }}
        >
          <div
            style={{
              padding: isVertical ? "36px 38px" : "34px 48px",
              borderRadius: 24,
              backgroundColor: "rgba(9, 8, 12, 0.42)",
              backdropFilter: "blur(10px)",
              border: "1px solid rgba(251, 191, 36, 0.24)",
            }}
          >
            {page ? (
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  justifyContent: "center",
                  gap: isVertical ? "12px 18px" : "10px 16px",
                }}
              >
                {page.words.map((w, idx) => {
                  const spoken = ms >= w.startMs;
                  const active = ms >= w.startMs && ms <= w.endMs + 90;
                  return (
                    <span
                      key={`${w.startMs}-${idx}`}
                      style={{
                        fontFamily: active ? SERIF_FONT : INTER_FONT,
                        fontWeight: active ? 400 : 600,
                        fontSize: isVertical ? (active ? 72 : 58) : active ? 76 : 60,
                        lineHeight: 1.15,
                        color: active ? "#FDE047" : spoken ? "#FFFFFF" : "rgba(255,255,255,0.34)",
                        textShadow: active ? "0 0 36px rgba(250,204,21,0.55)" : "0 6px 24px rgba(0,0,0,0.88)",
                        transform: active ? "scale(1.06)" : "scale(1)",
                        display: "inline-block",
                      }}
                    >
                      {w.text}
                    </span>
                  );
                })}
              </div>
            ) : (
              <div
                style={{
                  fontFamily: SERIF_FONT,
                  fontSize: isVertical ? 60 : 68,
                  lineHeight: 1.14,
                  color: "#FFFFFF",
                }}
              >
                {title}
              </div>
            )}

            <svg width="340" height="20" viewBox="0 0 340 20" style={{ marginTop: 28 }}>
              <path
                d={underlinePath}
                fill="none"
                stroke="#FBBF24"
                strokeWidth={3.5}
                strokeLinecap="round"
                strokeDasharray={evolvedUnderline.strokeDasharray}
                strokeDashoffset={evolvedUnderline.strokeDashoffset}
              />
            </svg>
          </div>
        </AbsoluteFill>
      </AbsoluteFill>
    );
  }

  // FULL 3D ANIMATED GRAPHICS SET (`animated-story`)
  const portalSize = isVertical ? 470 : 440;

  return (
    <AbsoluteFill style={{ backgroundColor: "#040814", overflow: "hidden" }}>
      {/* Genuine Three.js PBR-Lit 3D Sculpture, Reflective Obsidian Grid & Rim Lights */}
      <ThreeDShortStudioBackdrop mode="animated-story" accentColor={accentColor} />

      <AbsoluteFill
        style={{
          background: isVertical
            ? "linear-gradient(180deg, rgba(4,8,20,0.42) 0%, rgba(4,8,20,0.12) 44%, rgba(4,8,20,0.78) 100%)"
            : "linear-gradient(90deg, rgba(4,8,20,0.82) 0%, rgba(4,8,20,0.28) 54%, rgba(4,8,20,0.08) 100%)",
          pointerEvents: "none",
          zIndex: 10,
        }}
      />

      {/* Top Attribution */}
      <div
        style={{
          position: "absolute",
          top: isVertical ? 82 : 48,
          left: isVertical ? 56 : 86,
          right: isVertical ? 56 : 86,
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          zIndex: 25,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <Star points={4} innerRadius={4} outerRadius={11} fill={accentColor} />
          <span
            style={{
              fontFamily: MONO_FONT,
              fontWeight: 700,
              fontSize: isVertical ? 22 : 18,
              letterSpacing: "0.18em",
              color: "#FFFFFF",
              textTransform: "uppercase",
            }}
          >
            {speaker || "WISDOM"}
          </span>
        </div>
        <span
          style={{
            fontFamily: MONO_FONT,
            fontSize: isVertical ? 18 : 16,
            color: "rgba(255,255,255,0.62)",
          }}
        >
          {brandHandle || "@qabid1"}
        </span>
      </div>

      {/* Real Speaker Video Portal (shown ONLY when real videoSrc is present so empty/demo still showcases the 3D sculpture!) */}
      {videoSrc ? (
        <div
          style={{
            position: "absolute",
            top: isVertical ? 195 : "50%",
            left: isVertical ? "50%" : "auto",
            right: isVertical ? "auto" : 112,
            transform: isVertical
              ? `translateX(-50%) scale(${portalEnter.toFixed(3)})`
              : `translateY(-50%) scale(${portalEnter.toFixed(3)})`,
            width: portalSize,
            height: portalSize,
            borderRadius: "50%",
            overflow: "hidden",
            border: `4px solid ${accentColor}`,
            boxShadow: `0 28px 80px rgba(0,0,0,0.82), 0 0 42px ${accentColor}44`,
            backgroundColor: "#0D1322",
            zIndex: 22,
          }}
        >
          <OffthreadVideo
            src={videoSrc}
            startFrom={safeStart}
            muted
            style={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
              objectPosition: "center 25%",
              filter: "contrast(1.06) saturate(1.06)",
            }}
          />
        </div>
      ) : null}

      {/* Glassmorphic Kinetic Typography Stage */}
      <div
        style={{
          position: "absolute",
          left: isVertical ? 68 : 88,
          right: isVertical ? 68 : 720,
          bottom: isVertical ? 168 : "auto",
          top: isVertical ? "auto" : "50%",
          transform: isVertical ? "none" : "translateY(-50%)",
          padding: isVertical ? "32px 34px" : "36px 40px",
          borderRadius: 24,
          backgroundColor: "rgba(5, 10, 22, 0.54)",
          backdropFilter: "blur(14px)",
          border: "1px solid rgba(255,255,255,0.16)",
          boxShadow: "0 24px 64px rgba(0,0,0,0.6)",
          display: "flex",
          flexDirection: "column",
          alignItems: isVertical ? "center" : "flex-start",
          textAlign: isVertical ? "center" : "left",
          zIndex: 25,
        }}
      >
        <div
          style={{
            fontFamily: MONO_FONT,
            fontWeight: 700,
            fontSize: isVertical ? 17 : 15,
            letterSpacing: "0.22em",
            color: accentColor,
            marginBottom: 16,
            textTransform: "uppercase",
          }}
        >
          {title.slice(0, 42)}
        </div>

        {page ? (
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              justifyContent: isVertical ? "center" : "flex-start",
              gap: isVertical ? "10px 14px" : "10px 14px",
            }}
          >
            {page.words.map((w, idx) => {
              const spoken = ms >= w.startMs;
              const active = ms >= w.startMs && ms <= w.endMs + 90;
              return (
                <span
                  key={`${w.startMs}-${idx}`}
                  style={{
                    fontFamily: INTER_FONT,
                    fontWeight: active ? 900 : 700,
                    fontSize: isVertical ? (active ? 64 : 54) : active ? 66 : 54,
                    lineHeight: 1.12,
                    letterSpacing: "-0.03em",
                    color: active ? "#05070B" : spoken ? "#FFFFFF" : "rgba(255,255,255,0.34)",
                    backgroundColor: active ? accentColor : "transparent",
                    padding: active ? "2px 14px" : "2px 2px",
                    borderRadius: 10,
                    transform: active ? "scale(1.06)" : "scale(1)",
                    display: "inline-block",
                    boxShadow: active ? `0 8px 26px ${accentColor}55` : "none",
                  }}
                >
                  {w.text}
                </span>
              );
            })}
          </div>
        ) : (
          <div
            style={{
              fontFamily: SERIF_FONT,
              fontSize: isVertical ? 58 : 66,
              lineHeight: 1.1,
              color: "#FFFFFF",
            }}
          >
            {title}
          </div>
        )}
      </div>
    </AbsoluteFill>
  );
};
