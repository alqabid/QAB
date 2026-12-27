import React from "react";
import {
  AbsoluteFill,
  Audio,
  Easing,
  Img,
  OffthreadVideo,
  Sequence,
  interpolate,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { evolvePath } from "@remotion/paths";
import { ImanStudioBackdrop3D, MagnatesParallaxBackdrop3D } from "./ThreeDStage";
import { DossierVerticalShortStage } from "./DossierDeskScenes";
import {
  BlurInKineticText,
  ChatMessageThread,
  ClipHeroCard,
  CounterTickSparks,
  CycleProcessNodes,
  DimensionalRingCanvas,
  FlashCutBloom,
  OdometerDigitRoll,
  RadialSignalGrid,
  Vertical3DTickerWall,
} from "./ShotcraftPrimitives";
import type { CaptionPage } from "../types";

const INTER_FONT = "'Plus Jakarta Sans', Inter, -apple-system, sans-serif";
const SERIF_FONT = "'DM Serif Display', Georgia, serif";
const MONO_FONT = "'JetBrains Mono', monospace";

/**
 * Signature Iman Gadzhi AE Flow curve (fast acceleration, silky long settle).
 */
export const FLOW_EASE = Easing.bezier(0.52, 0.0, 0.22, 0.96);

function getActiveCaptionContext(captions: CaptionPage[], frame: number, fps: number) {
  const ms = (frame / Math.max(1, fps)) * 1000;
  const page = (captions || []).find((p) => ms >= p.startMs && ms <= p.endMs + 180);
  if (!page || !Array.isArray(page.words) || page.words.length === 0) {
    return { page: null, activeWord: null, ms, keyword: "" };
  }
  const activeWord = page.words.find((w) => ms >= w.startMs && ms <= w.endMs + 120) || null;
  const longest = [...page.words]
    .map((w) => String(w.text || "").replace(/[^a-zA-Z0-9$%']/g, ""))
    .filter((w) => w.length >= 6)
    .sort((a, b) => b.length - a.length)[0];
  return { page, activeWord, ms, keyword: longest || "" };
}

function extractLeadingMetric(text = ""): { prefix: string; num: string; suffix: string } | null {
  const m = String(text || "").match(
    /([$€£]?)(\d[\d,]*(?:\.\d+)?)\s*([KMBT%]|\+|x|Million|Billion|Years?|Days?|Hours?|Habits?|Lessons?|Steps?)?(?:\s+([A-Za-z]+\s+[A-Za-z]+|[A-Za-z]+))?/i
  );
  if (!m) return null;
  const unit = (m[3] || "").trim();
  const tail = !unit && m[4] ? m[4].trim().split(/\s+/).slice(0, 2).join(" ") : "";
  return { prefix: m[1] || "", num: m[2], suffix: unit || tail };
}

/**
 * Reusable Iman Gadzhi 3D Perspective-Tilted Frosted Glass Card.
 * Features directional top-left specular rim highlight fading to dark bottom-right.
 */
export const ImanGlassCard3D: React.FC<{
  children: React.ReactNode;
  rotateY?: number;
  rotateX?: number;
  rotateZ?: number;
  scale?: number;
  translateY?: number;
  borderRadius?: number;
  padding?: string;
  accentGlow?: string;
  style?: React.CSSProperties;
}> = ({
  children,
  rotateY = -10,
  rotateX = 4,
  rotateZ = 0,
  scale = 1,
  translateY = 0,
  borderRadius = 22,
  padding = "34px 40px",
  accentGlow = "rgba(110, 107, 245, 0.28)",
  style,
}) => {
  return (
    <div
      style={{
        perspective: 1200,
        transformStyle: "preserve-3d",
        ...style,
      }}
    >
      <div
        style={{
          padding: 1.5,
          borderRadius,
          background:
            "linear-gradient(135deg, rgba(255,255,255,0.58) 0%, rgba(148,163,206,0.28) 32%, rgba(99,102,241,0.12) 64%, rgba(255,255,255,0.03) 100%)",
          boxShadow: `0 36px 90px rgba(0,0,0,0.68), 0 0 56px ${accentGlow}`,
          transform: `translateY(${translateY.toFixed(1)}px) rotateY(${rotateY.toFixed(2)}deg) rotateX(${rotateX.toFixed(2)}deg) rotateZ(${rotateZ.toFixed(2)}deg) scale(${scale.toFixed(4)})`,
        }}
      >
        <div
          style={{
            borderRadius: Math.max(4, borderRadius - 1.5),
            padding,
            background: "linear-gradient(148deg, rgba(13,22,58,0.92) 0%, rgba(6,10,24,0.94) 100%)",
            backdropFilter: "blur(18px)",
            position: "relative",
            overflow: "hidden",
          }}
        >
          {/* Subtle top-left specular sheen */}
          <div
            style={{
              position: "absolute",
              inset: 0,
              background:
                "radial-gradient(ellipse at 12% 8%, rgba(255,255,255,0.12) 0%, rgba(255,255,255,0) 48%)",
              pointerEvents: "none",
            }}
          />
          <div style={{ position: "relative", zIndex: 2 }}>{children}</div>
        </div>
      </div>
    </div>
  );
};

/**
 * Slot-Machine Vertical Rolling Digit Counter (Iman Gadzhi `$1 -> $5 Million` style)
 * masked with soft top/bottom linear gradient feather and snappy FLOW_EASE motion.
 */
export const RollingNumberCounter: React.FC<{
  valueText: string;
  progress: number;
  fontSize?: number;
  color?: string;
  accentColor?: string;
}> = ({ valueText, progress, fontSize = 84, color = "#FFFFFF", accentColor = "#94A3CE" }) => {
  const clamped = Math.max(0, Math.min(1, progress));
  const chars = String(valueText || "0").split("");
  const lineH = Math.round(fontSize * 1.12);

  return (
    <div
      style={{
        display: "inline-flex",
        alignItems: "center",
        fontFamily: INTER_FONT,
        fontWeight: 800,
        fontSize,
        lineHeight: `${lineH}px`,
        letterSpacing: "-0.04em",
        color,
        textShadow: "0 0 32px rgba(255,255,255,0.34)",
        WebkitMaskImage:
          "linear-gradient(180deg, transparent 0%, black 16%, black 84%, transparent 100%)",
        maskImage:
          "linear-gradient(180deg, transparent 0%, black 16%, black 84%, transparent 100%)",
        overflow: "hidden",
        height: lineH,
      }}
    >
      {chars.map((ch, idx) => {
        if (!/^\d$/.test(ch)) {
          return (
            <span
              key={idx}
              style={{
                color: /[$€£%]/.test(ch) ? accentColor : color,
                marginRight: ch === " " ? 10 : 0,
              }}
            >
              {ch}
            </span>
          );
        }
        const targetDigit = Number(ch);
        const totalSteps = 10 + targetDigit;
        const digitProg = Math.max(
          0,
          Math.min(1, (clamped - idx * 0.06) / Math.max(0.25, 1 - chars.length * 0.05))
        );
        const eased = FLOW_EASE(digitProg);
        const offsetPx = -(eased * totalSteps) * lineH;
        const digits = Array.from({ length: 20 }, (_, i) => i % 10);

        return (
          <div key={idx} style={{ width: "0.62em", height: lineH, overflow: "hidden", position: "relative" }}>
            <div style={{ transform: `translateY(${offsetPx.toFixed(1)}px)` }}>
              {digits.map((d, di) => (
                <div key={di} style={{ height: lineH, textAlign: "center" }}>
                  {d}
                </div>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
};

/**
 * Mixed-Weight Clean Editorial Typography with subtle white outer bloom
 * (`Light` top line directly over `ExtraBold` bottom line).
 */
export const MixedWeightBloomText: React.FC<{
  topLine: string;
  bottomLine: string;
  size?: number;
  align?: "left" | "center";
  accentColor?: string;
}> = ({ topLine, bottomLine, size = 68, align = "left", accentColor = "#FFFFFF" }) => {
  return (
    <div style={{ textAlign: align, lineHeight: 0.98 }}>
      {topLine ? (
        <div
          style={{
            fontFamily: INTER_FONT,
            fontWeight: 300,
            fontSize: Math.round(size * 0.88),
            letterSpacing: "-0.025em",
            color: "rgba(255,255,255,0.92)",
            textShadow: "0 0 24px rgba(255,255,255,0.28)",
          }}
        >
          {topLine}
        </div>
      ) : null}
      <div
        style={{
          fontFamily: INTER_FONT,
          fontWeight: 800,
          fontSize: size,
          letterSpacing: "-0.038em",
          color: accentColor,
          textShadow: "0 0 34px rgba(255,255,255,0.42)",
          marginTop: 2,
        }}
      >
        {bottomLine}
      </div>
    </div>
  );
};

/**
 * Warm Architectural Drafting Paper Canvas (Fern documentary 2.5D infographic style).
 */
export const FernBlueprintCanvas: React.FC<{
  isVertical?: boolean;
  children: React.ReactNode;
}> = ({ isVertical = false, children }) => {
  const w = isVertical ? 1080 : 1920;
  const h = isVertical ? 1920 : 1080;
  const crosshairs = isVertical
    ? [
        [220, 340],
        [860, 420],
        [180, 1080],
        [880, 1180],
        [260, 1580],
      ]
    : [
        [280, 220],
        [1640, 260],
        [960, 180],
        [320, 860],
        [1580, 820],
        [980, 900],
      ];

  return (
    <AbsoluteFill
      style={{
        background: "radial-gradient(ellipse at center, #F0F0EE 0%, #E2E3E0 72%, #D4D5D0 100%)",
        overflow: "hidden",
      }}
    >
      {/* Subtle architectural crosshairs & hairline grid */}
      <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
        {crosshairs.map(([cx, cy], idx) => (
          <g key={idx} opacity={0.42} stroke="#8D908B" strokeWidth={1.2}>
            <line x1={cx - 42} y1={cy} x2={cx + 42} y2={cy} />
            <line x1={cx} y1={cy - 42} x2={cx} y2={cy + 42} />
          </g>
        ))}
        <rect
          x={isVertical ? 42 : 56}
          y={isVertical ? 42 : 48}
          width={w - (isVertical ? 84 : 112)}
          height={h - (isVertical ? 84 : 96)}
          fill="none"
          stroke="rgba(17,17,17,0.12)"
          strokeWidth={1}
        />
      </svg>
      {children}
    </AbsoluteFill>
  );
};

/**
 * Clean Kinetic Subtitles (zero tacky yellow pill boxes; crisp white active glow).
 */
const ProKineticCaptions: React.FC<{
  captions: CaptionPage[];
  frame: number;
  fps: number;
  isVertical: boolean;
  darkText?: boolean;
  bottomPx?: number;
}> = ({ captions, frame, fps, isVertical, darkText = false, bottomPx }) => {
  const { page, ms } = getActiveCaptionContext(captions, frame, fps);
  if (!page) return null;

  return (
    <div
      style={{
        position: "absolute",
        left: isVertical ? 72 : 180,
        right: isVertical ? 72 : 180,
        bottom: bottomPx ?? (isVertical ? 190 : 76),
        display: "flex",
        flexWrap: "wrap",
        justifyContent: "center",
        alignItems: "baseline",
        gap: isVertical ? "8px 14px" : "6px 12px",
        textAlign: "center",
        pointerEvents: "none",
        zIndex: 35,
      }}
    >
      {page.words.map((w, idx) => {
        const spoken = ms >= w.startMs;
        const active = ms >= w.startMs && ms <= w.endMs + 110;
        const baseColor = darkText ? "#111111" : "#FFFFFF";
        const dimColor = darkText ? "rgba(17,17,17,0.28)" : "rgba(255,255,255,0.42)";
        return (
          <span
            key={`${w.startMs}-${idx}`}
            style={{
              fontFamily: active ? SERIF_FONT : INTER_FONT,
              fontStyle: active ? "italic" : "normal",
              fontWeight: active ? 400 : 700,
              fontSize: isVertical ? (active ? 60 : 48) : active ? 56 : 46,
              lineHeight: 1.15,
              letterSpacing: active ? "-0.01em" : "-0.025em",
              color: active ? (darkText ? "#000000" : "#FFFFFF") : spoken ? baseColor : dimColor,
              textShadow: darkText
                ? "none"
                : active
                  ? "0 0 28px rgba(255,255,255,0.72), 0 6px 24px rgba(0,0,0,0.9)"
                  : "0 4px 18px rgba(0,0,0,0.9)",
              transform: active ? "scale(1.06)" : "scale(1)",
              display: "inline-block",
              transition: "none",
            }}
          >
            {w.text}
          </span>
        );
      })}
    </div>
  );
};

/**
 * Sleek Iman Gadzhi 3D-Tilted Corner Callout Overlay (`editStyle === "motion-graphics"`).
 * Zero cheesy radar pie rings or neon equalizer bars!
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
  accentColor = "#6E6BF5",
  speakerLabel = "",
  durationInFrames,
}) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames: compDuration } = useVideoConfig();
  const totalDur = Math.max(30, Number(durationInFrames || compDuration) || 120);
  const progress = Math.min(1, Math.max(0, frame / totalDur));
  const isVertical = aspect === "9:16";

  const { keyword } = getActiveCaptionContext(captions, frame, fps);
  const localT = interpolate((frame % 90) / 28, [0, 1], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: FLOW_EASE,
  });

  const progressPath = isVertical ? "M 64 1852 L 1016 1852" : "M 72 1034 L 1848 1034";
  const evolvedProg = evolvePath(progress, progressPath);

  return (
    <AbsoluteFill style={{ pointerEvents: "none", zIndex: 24 }}>
      {keyword && (
        <div
          style={{
            position: "absolute",
            top: isVertical ? 148 : 56,
            right: isVertical ? 54 : 62,
            opacity: interpolate(localT, [0, 1], [0, 0.96]),
          }}
        >
          <ImanGlassCard3D
            rotateY={-12}
            rotateX={4}
            translateY={interpolate(localT, [0, 1], [16, 0])}
            scale={interpolate(localT, [0, 1], [0.92, 1])}
            borderRadius={16}
            padding={isVertical ? "14px 22px" : "12px 20px"}
            accentGlow={`${accentColor}44`}
          >
            <div
              style={{
                fontFamily: SERIF_FONT,
                fontStyle: "italic",
                fontSize: isVertical ? 16 : 14,
                color: "#94A3CE",
                marginBottom: 4,
              }}
            >
              {speakerLabel || "Key Insight"}
            </div>
            <BlurInKineticText
              text={keyword.toUpperCase()}
              startFrame={frame % 90}
              staggerFrames={2}
              fontSize={isVertical ? 26 : 22}
              accentColor={accentColor}
              heroWord={keyword}
            />
          </ImanGlassCard3D>
        </div>
      )}

      {/* Subtle Bottom Hairline Progress */}
      <svg
        width={isVertical ? 1080 : 1920}
        height={isVertical ? 1920 : 1080}
        viewBox={isVertical ? "0 0 1080 1920" : "0 0 1920 1080"}
        style={{ position: "absolute", inset: 0 }}
      >
        <path d={progressPath} stroke="rgba(255,255,255,0.16)" strokeWidth={2.5} fill="none" strokeLinecap="round" />
        <path
          d={progressPath}
          stroke="#FFFFFF"
          strokeWidth={2.5}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={evolvedProg.strokeDasharray}
          strokeDashoffset={evolvedProg.strokeDashoffset}
        />
      </svg>
    </AbsoluteFill>
  );
};

/**
 * Multi-Scene Pro 3D Motion Graphics Director for Shorts, Wisdom & Story Videos.
 * Cycles smoothly across 4 distinct elite YouTube aesthetics every ~3.5s (105 frames):
 *  - Beat 0: Iman Gadzhi 3D Perspective-Tilted Glass Card + Rolling Counter / Mixed-Weight Bloom
 *  - Beat 1: MagnatesMedia 4-Layer Volumetric Amber Light-Pillar 3D Parallax
 *  - Beat 2: Fern Architectural Off-White Drafting Blueprint Break w/ Hand-Drawn Callout Frame
 *  - Beat 3: Iman Gadzhi Cinema + Floating Tilted Takeaway Card
 * Note: Parent owns the main speech `<Audio>` element so narration is NEVER dropped or doubled!
 */
export const ShortAnimatedGraphicsStage: React.FC<{
  mode: "animated-story" | "kinetic-minimal" | "vintage-dossier" | "editorial-explainer";
  aspect: "9:16" | "16:9";
  videoSrc: string;
  faceImageSrc?: string;
  speakerCutoutSrc?: string;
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
  faceImageSrc,
  speakerCutoutSrc,
  startFromFrame = 0,
  captions,
  title,
  speaker,
  brandHandle,
  accentColor = "#FFAA4C",
}) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const isVertical = aspect === "9:16";
  const safeStart = Math.max(0, Number(startFromFrame) || 0);
  const portraitSrc = speakerCutoutSrc || faceImageSrc || "";

  const words = String(title || "Quiet Discipline Builds Empires").trim().split(/\s+/);
  const splitIdx = Math.max(1, Math.min(words.length - 1, Math.ceil(words.length / 2)));
  const topLine = words.slice(0, splitIdx).join(" ");
  const bottomLine = words.slice(splitIdx).join(" ") || words[0];
  const metric = extractLeadingMetric(title);

  // VINTAGE DOSSIER PRO: Physical mahogany desk, split-flap calendar, brass d3-geo globe & red-stamp quote cards
  if (mode === "vintage-dossier") {
    return (
      <DossierVerticalShortStage
        aspect={aspect}
        videoSrc={videoSrc}
        faceImageSrc={faceImageSrc}
        speakerCutoutSrc={speakerCutoutSrc}
        startFromFrame={safeStart}
        captions={captions}
        title={title}
        speaker={speaker}
        brandHandle={brandHandle}
      />
    );
  }

  // EDITORIAL EXPLAINER: 3-beat rotating Vox/Shotcraft/Remocn explainer stage (Grid -> Chat -> Causal Loop)
  if (mode === "editorial-explainer") {
    const EXP_BEAT = 105;
    const expIdx = Math.floor(frame / EXP_BEAT) % 3;
    const expLocal = frame % EXP_BEAT;
    const firstCaptionText =
      captions?.[0]?.words?.map((w) => w.text).join(" ") ||
      `${title}`;
    const chatMessages = [
      { from: "them" as const, text: `Why does ${speaker || "this"} stand out?`, reaction: "★" },
      { from: "me" as const, text: firstCaptionText.slice(0, 58), reaction: "✓" },
      { from: "them" as const, text: bottomLine.length > 6 ? bottomLine : "Consistency compounds every day.", reaction: "🔥" },
    ];
    const loopSteps = [
      { step: "01", title: topLine.slice(0, 20) || "Notice", detail: "Spot the quiet shift early." },
      { step: "02", title: bottomLine.slice(0, 20) || "Commit", detail: "Repeat the right habit daily." },
      { step: "03", title: "Compound", detail: "Small edges turn into outcomes." },
    ];

    return (
      <AbsoluteFill style={{ overflow: "hidden", backgroundColor: expIdx === 0 ? "#F3F2EE" : "#040814" }}>
        {expIdx === 0 && (
          <RadialSignalGrid
            title={metric ? `${metric.prefix}${metric.num}${metric.suffix ? " " + metric.suffix.trim() : ""}` : topLine}
            subtitle={bottomLine}
            flagRatio={0.32}
            dark={false}
            accentColor="#E11D48"
            localFrame={expLocal}
          />
        )}
        {expIdx === 1 && (
          <AbsoluteFill style={{ backgroundColor: "#040814", justifyContent: "center", alignItems: "center", padding: isVertical ? "0 44px" : "0 120px" }}>
            <ImanStudioBackdrop3D accentColor="#6E6BF5" secondaryColor="#38BDF8" />
            <div style={{ zIndex: 20, width: "100%", display: "flex", justifyContent: "center" }}>
              <ChatMessageThread
                messages={chatMessages}
                senderLabel={speaker || "FIELD NOTES"}
                accentColor="#6E6BF5"
                localFrame={expLocal}
                width={isVertical ? 900 : 940}
              />
            </div>
          </AbsoluteFill>
        )}
        {expIdx === 2 && (
          <AbsoluteFill style={{ backgroundColor: "#040814", justifyContent: "center", alignItems: "center", padding: isVertical ? "0 40px" : "0 80px" }}>
            <ImanStudioBackdrop3D accentColor="#6E6BF5" secondaryColor="#F59E0B" />
            <div style={{ position: "absolute", top: isVertical ? 120 : 54, left: 60, right: 60, zIndex: 22, display: "flex", justifyContent: "center" }}>
              <BlurInKineticText
                text={title}
                startFrame={expLocal}
                fontSize={isVertical ? 52 : 54}
                align="center"
                accentColor={accentColor}
                heroWord={bottomLine.split(/\s+/)[0]}
              />
            </div>
            <div style={{ zIndex: 22, marginTop: isVertical ? 120 : 100 }}>
              <CycleProcessNodes steps={loopSteps} accentColor={accentColor} localFrame={expLocal} compact={isVertical} />
            </div>
          </AbsoluteFill>
        )}
        {expLocal < 12 && <FlashCutBloom duration={10} localFrame={expLocal} peakOpacity={0.62} />}
        <ProKineticCaptions
          captions={captions}
          frame={frame}
          fps={fps}
          isVertical={isVertical}
          darkText={expIdx === 0}
          bottomPx={isVertical ? 185 : 68}
        />
      </AbsoluteFill>
    );
  }

  // KINETIC MINIMAL: Clean Iman Gadzhi midnight-navy dot-matrix + glowing editorial Serif/Sans
  if (mode === "kinetic-minimal") {
    const enter = interpolate(frame, [0, 32], [0, 1], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: FLOW_EASE,
    });
    const underlinePath = "M 0 8 L 280 8";
    const evolvedLine = evolvePath(enter, underlinePath);

    return (
      <AbsoluteFill style={{ backgroundColor: "#040814", overflow: "hidden" }}>
        <ImanStudioBackdrop3D accentColor="#6E6BF5" secondaryColor="#38BDF8" />
        <DimensionalRingCanvas
          accentHex="#F59E0B"
          surfaceHex="#1A1E36"
          opacity={0.58}
          scale={isVertical ? 1.05 : 1.15}
          offsetY={isVertical ? -190 : 0}
        />

        <div
          style={{
            position: "absolute",
            top: isVertical ? 104 : 54,
            left: isVertical ? 68 : 100,
            right: isVertical ? 68 : 100,
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            zIndex: 20,
          }}
        >
          <span style={{ fontFamily: SERIF_FONT, fontStyle: "italic", fontSize: isVertical ? 28 : 22, color: "#94A3CE" }}>
            {speaker || "Reflection"}
          </span>
          <span style={{ fontFamily: MONO_FONT, fontSize: isVertical ? 18 : 14, color: "rgba(255,255,255,0.5)" }}>
            {brandHandle || "@qabid1"}
          </span>
        </div>

        <AbsoluteFill style={{ justifyContent: "center", alignItems: "center", padding: isVertical ? "0 76px" : "0 180px", zIndex: 22 }}>
          <ImanGlassCard3D
            rotateY={-8 + Math.sin(frame * 0.015) * 4}
            rotateX={3}
            translateY={interpolate(enter, [0, 1], [36, 0])}
            scale={interpolate(enter, [0, 1], [0.92, 1])}
            padding={isVertical ? "48px 46px" : "44px 62px"}
          >
            <div style={{ fontFamily: SERIF_FONT, fontStyle: "italic", fontSize: isVertical ? 30 : 26, color: "#94A3CE", marginBottom: 14, textAlign: "center" }}>
              Core Perspective
            </div>
            <BlurInKineticText
              text={title || "Quiet Discipline Builds Empires"}
              fontSize={isVertical ? 64 : 70}
              fontWeight={800}
              align="center"
              heroWord={bottomLine.split(/\s+/)[0]}
              accentColor="#F59E0B"
            />
            <div style={{ display: "flex", justifyContent: "center", marginTop: 26 }}>
              <svg width="280" height="14" viewBox="0 0 280 14">
                <path
                  d={underlinePath}
                  stroke="#6E6BF5"
                  strokeWidth={3}
                  fill="none"
                  strokeLinecap="round"
                  strokeDasharray={evolvedLine.strokeDasharray}
                  strokeDashoffset={evolvedLine.strokeDashoffset}
                />
              </svg>
            </div>
          </ImanGlassCard3D>
        </AbsoluteFill>

        <ProKineticCaptions captions={captions} frame={frame} fps={fps} isVertical={isVertical} bottomPx={isVertical ? 220 : 82} />
      </AbsoluteFill>
    );
  }

  // FULL PRO 3D MULTI-SCENE DIRECTOR (`animated-story`)
  const BEAT_LEN = 105; // 3.5s per visual world switch
  const beatIndex = Math.floor(frame / BEAT_LEN) % 4;
  const localFrame = frame % BEAT_LEN;
  const beatEnter = interpolate(localFrame, [0, 26], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: FLOW_EASE,
  });
  const beatFade = interpolate(localFrame, [0, 8, BEAT_LEN - 8, BEAT_LEN], [0.15, 1, 1, 0.25], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  // Synced micro-SFX transitions across the clip duration
  const totalBeats = Math.max(1, Math.ceil(durationInFrames / BEAT_LEN));
  const sfxAudio = Array.from({ length: Math.min(8, totalBeats) }).map((_, bi) => {
    const atFrame = bi * BEAT_LEN;
    const sfxFile = bi % 3 === 1 ? "audio/whoosh.mp3" : bi % 3 === 2 ? "audio/camera-shutter.mp3" : "audio/pop-ding.mp3";
    return (
      <Sequence key={`sfx-${bi}`} from={atFrame} durationInFrames={36}>
        <Audio src={staticFile(sfxFile)} volume={0.14} />
      </Sequence>
    );
  });

  // Shared top header chrome (adapts dark/light for Fern blueprint beat)
  const isLightBeat = beatIndex === 2;
  const topHeader = (
    <div
      style={{
        position: "absolute",
        top: isVertical ? 76 : 42,
        left: isVertical ? 58 : 76,
        right: isVertical ? 58 : 76,
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        zIndex: 40,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <span
          style={{
            width: 8,
            height: 8,
            borderRadius: "50%",
            backgroundColor: isLightBeat ? "#111111" : "#6E6BF5",
          }}
        />
        <span
          style={{
            fontFamily: MONO_FONT,
            fontWeight: 700,
            fontSize: isVertical ? 18 : 14,
            letterSpacing: "0.2em",
            color: isLightBeat ? "#111111" : "rgba(255,255,255,0.88)",
            textTransform: "uppercase",
          }}
        >
          {speaker || "PERSPECTIVE"}
        </span>
      </div>
      <span
        style={{
          fontFamily: MONO_FONT,
          fontSize: isVertical ? 16 : 13,
          color: isLightBeat ? "rgba(17,17,17,0.55)" : "rgba(255,255,255,0.5)",
        }}
      >
        {brandHandle || "@qabid1"}
      </span>
    </div>
  );

  let sceneBody: React.ReactNode = null;

  if (beatIndex === 0) {
    // BEAT 0: Iman Gadzhi 3D Perspective-Tilted Frosted Glass Card + Rolling Counter / Mixed-Weight Bloom
    const tiltY = interpolate(localFrame, [0, BEAT_LEN], [-13, -5], { extrapolateRight: "clamp" });
    const pushScale = interpolate(localFrame, [0, BEAT_LEN], [0.95, 1.03], { extrapolateRight: "clamp" });

    sceneBody = (
      <AbsoluteFill style={{ backgroundColor: "#040814", opacity: beatFade }}>
        <ImanStudioBackdrop3D accentColor="#6E6BF5" secondaryColor="#38BDF8" />
        <AbsoluteFill style={{ justifyContent: "center", alignItems: "center", padding: isVertical ? "0 70px" : "0 140px", zIndex: 20 }}>
          <ImanGlassCard3D
            rotateY={tiltY}
            rotateX={4}
            translateY={interpolate(beatEnter, [0, 1], [42, -30])}
            scale={pushScale}
            padding={isVertical ? "52px 48px" : "48px 66px"}
          >
            <div
              style={{
                fontFamily: SERIF_FONT,
                fontStyle: "italic",
                fontSize: isVertical ? 34 : 30,
                color: "#94A3CE",
                marginBottom: 14,
              }}
            >
              {metric ? "The Shift That Matters:" : `${speaker || "Core"} Principle:`}
            </div>
            {metric ? (
              <div style={{ position: "relative", display: "flex", alignItems: "baseline", gap: 18, flexWrap: "nowrap" }}>
                <div style={{ position: "relative", display: "inline-flex", alignItems: "center", justifyContent: "center" }}>
                  <OdometerDigitRoll
                    value={`${metric.prefix}${metric.num}`}
                    startFrame={localFrame}
                    delay={4}
                    fontSize={isVertical ? 112 : 118}
                    color="#FFFFFF"
                    glowColor="rgba(110, 107, 245, 0.45)"
                  />
                  <CounterTickSparks
                    burstFrame={28}
                    localFrame={localFrame}
                    color={accentColor}
                    radius={74}
                    count={12}
                  />
                </div>
                <span style={{ fontFamily: INTER_FONT, fontWeight: 800, fontSize: isVertical ? 54 : 58, color: "#FFFFFF", textShadow: "0 0 26px rgba(255,255,255,0.35)", whiteSpace: "nowrap" }}>
                  {metric.suffix ? metric.suffix.trim() : bottomLine}
                </span>
              </div>
            ) : (
              <BlurInKineticText
                text={title}
                startFrame={localFrame}
                staggerFrames={3}
                fontSize={isVertical ? 66 : 74}
                heroWord={bottomLine.split(/\s+/)[0]}
                accentColor={accentColor}
              />
            )}
            <div
              style={{
                marginTop: 28,
                paddingTop: 18,
                borderTop: "1px solid rgba(255,255,255,0.12)",
                fontFamily: MONO_FONT,
                fontSize: isVertical ? 17 : 15,
                letterSpacing: "0.14em",
                color: "#94A3CE",
                textTransform: "uppercase",
              }}
            >
              {title.slice(0, 48)}
            </div>
          </ImanGlassCard3D>
        </AbsoluteFill>
        <ProKineticCaptions captions={captions} frame={frame} fps={fps} isVertical={isVertical} bottomPx={isVertical ? 235 : 80} />
      </AbsoluteFill>
    );
  } else if (beatIndex === 1) {
    // BEAT 1: MagnatesMedia 4-Layer Volumetric Amber Light-Pillar 3D Parallax
    const zPush = interpolate(localFrame, [0, BEAT_LEN], [1.0, 1.09], { extrapolateRight: "clamp" });

    sceneBody = (
      <AbsoluteFill style={{ backgroundColor: "#081416", opacity: beatFade }}>
        <MagnatesParallaxBackdrop3D />

        {/* Real Subject Cutout (feathered) or Framed Portrait / Video pushed forward in Z-space */}
        {speakerCutoutSrc ? (
          <div
            style={{
              position: "absolute",
              inset: 0,
              display: "flex",
              justifyContent: "center",
              alignItems: "flex-end",
              zIndex: 18,
              transform: `scale(${zPush.toFixed(4)})`,
            }}
          >
            <Img
              src={speakerCutoutSrc}
              style={{
                maxHeight: isVertical ? "74%" : "90%",
                maxWidth: isVertical ? "94%" : "60%",
                objectFit: "contain",
                filter: "contrast(1.12) saturate(0.92) drop-shadow(0 0 42px rgba(255,170,76,0.45))",
              }}
            />
          </div>
        ) : faceImageSrc ? (
          <div
            style={{
              position: "absolute",
              inset: 0,
              display: "flex",
              justifyContent: "center",
              alignItems: "center",
              zIndex: 16,
            }}
          >
            <div
              style={{
                width: isVertical ? "78%" : "52%",
                height: isVertical ? "52%" : "68%",
                borderRadius: 18,
                overflow: "hidden",
                boxShadow: "0 44px 100px rgba(0,0,0,0.86), 0 0 70px rgba(255,170,76,0.28)",
                transform: `perspective(1200px) rotateY(-5deg) scale(${zPush.toFixed(4)})`,
                border: "1.5px solid rgba(255,216,138,0.48)",
              }}
            >
              <Img
                src={faceImageSrc}
                style={{ width: "100%", height: "100%", objectFit: "cover", filter: "contrast(1.12) brightness(1.08) saturate(0.95)" }}
              />
            </div>
          </div>
        ) : videoSrc ? (
          <div
            style={{
              position: "absolute",
              inset: 0,
              display: "flex",
              justifyContent: "center",
              alignItems: "center",
              zIndex: 16,
            }}
          >
            <div
              style={{
                width: isVertical ? "82%" : "62%",
                height: isVertical ? "56%" : "70%",
                borderRadius: 18,
                overflow: "hidden",
                boxShadow: "0 40px 100px rgba(0,0,0,0.82), 0 0 60px rgba(255,170,76,0.22)",
                transform: `perspective(1200px) rotateY(4deg) scale(${zPush.toFixed(4)})`,
                border: "1px solid rgba(255,216,138,0.38)",
              }}
            >
              <OffthreadVideo
                src={videoSrc}
                startFrom={safeStart}
                muted
                style={{ width: "100%", height: "100%", objectFit: "cover", filter: "contrast(1.08) saturate(0.92)" }}
              />
            </div>
          </div>
        ) : (
          <AbsoluteFill style={{ justifyContent: "center", alignItems: "center", padding: isVertical ? "0 80px" : "0 180px", zIndex: 20, transform: `scale(${zPush.toFixed(4)})` }}>
            <div style={{ textAlign: "center" }}>
              <div style={{ fontFamily: SERIF_FONT, fontStyle: "italic", fontSize: isVertical ? 34 : 30, color: "#FFD88A", marginBottom: 14, textShadow: "0 4px 20px rgba(0,0,0,0.85)" }}>
                Chapter 01
              </div>
              <div style={{ fontFamily: SERIF_FONT, fontSize: isVertical ? 96 : 108, lineHeight: 0.96, color: "#FFFFFF", textShadow: "0 16px 48px rgba(0,0,0,0.9), 0 0 32px rgba(255,170,76,0.35)" }}>
                {bottomLine}
              </div>
            </div>
          </AbsoluteFill>
        )}

        {/* Cinematic amber-teal lower scrim for razor-sharp caption contrast */}
        <AbsoluteFill
          style={{
            background: "linear-gradient(180deg, rgba(8,20,22,0.52) 0%, rgba(8,20,22,0) 35%, rgba(8,20,22,0.82) 100%)",
            pointerEvents: "none",
            zIndex: 24,
          }}
        />
        <ProKineticCaptions captions={captions} frame={frame} fps={fps} isVertical={isVertical} bottomPx={isVertical ? 225 : 80} />
      </AbsoluteFill>
    );
  } else if (beatIndex === 2) {
    // BEAT 2: Fern Architectural Off-White Drafting Blueprint Break
    const strikeProg = interpolate(localFrame, [16, 42], [0, 1], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: FLOW_EASE,
    });
    const strikePath = "M 2 38 L 246 8";
    const evolvedStrike = evolvePath(strikeProg, strikePath);

    sceneBody = (
      <AbsoluteFill style={{ opacity: beatFade }}>
        <FernBlueprintCanvas isVertical={isVertical}>
          <AbsoluteFill
            style={{
              justifyContent: "center",
              alignItems: "center",
              padding: isVertical ? "0 76px" : "0 140px",
              gap: 38,
              flexDirection: isVertical ? "column" : "row",
              zIndex: 20,
            }}
          >
            {/* Hairline 1px black blueprint callout frame with top label tab */}
            <div style={{ position: "relative", paddingTop: 22 }}>
              <div
                style={{
                  position: "absolute",
                  top: 0,
                  left: "50%",
                  transform: "translateX(-50%)",
                  padding: "6px 18px",
                  border: "1.5px solid #111111",
                  backgroundColor: "#EAEBE8",
                  fontFamily: MONO_FONT,
                  fontWeight: 700,
                  fontSize: isVertical ? 16 : 14,
                  letterSpacing: "0.18em",
                  color: "#111111",
                  whiteSpace: "nowrap",
                  zIndex: 4,
                }}
              >
                {String(speaker || "CASE STUDY").toUpperCase().slice(0, 18)}
              </div>
              <div
                style={{
                  border: "1.5px solid #111111",
                  padding: 18,
                  backgroundColor: "rgba(255,255,255,0.45)",
                  boxShadow: "0 26px 52px rgba(0,0,0,0.18)",
                }}
              >
                {videoSrc ? (
                  <div style={{ width: isVertical ? 460 : 420, height: isVertical ? 320 : 300, overflow: "hidden", backgroundColor: "#111" }}>
                    <OffthreadVideo
                      src={videoSrc}
                      startFrom={safeStart}
                      muted
                      style={{ width: "100%", height: "100%", objectFit: "cover" }}
                    />
                  </div>
                ) : portraitSrc ? (
                  <Img src={portraitSrc} style={{ width: isVertical ? 420 : 360, height: isVertical ? 360 : 320, objectFit: "cover" }} />
                ) : (
                  <div
                    style={{
                      width: isVertical ? 460 : 380,
                      padding: "46px 32px",
                      backgroundColor: "#111111",
                      color: "#FFFFFF",
                      fontFamily: INTER_FONT,
                      fontWeight: 800,
                      fontSize: isVertical ? 44 : 42,
                      textAlign: "center",
                      letterSpacing: "-0.03em",
                    }}
                  >
                    {bottomLine.toUpperCase()}
                  </div>
                )}
              </div>
            </div>

            {/* Right / Lower Fern strikethrough comparison readout */}
            <div style={{ textAlign: isVertical ? "center" : "left", maxWidth: isVertical ? 760 : 540 }}>
              <div style={{ display: "inline-block", position: "relative", marginBottom: 14 }}>
                <span style={{ fontFamily: INTER_FONT, fontWeight: 500, fontSize: isVertical ? 40 : 38, color: "#4A4D48", letterSpacing: "-0.02em" }}>
                  OLD HABITS
                </span>
                <svg width="252" height="44" viewBox="0 0 252 44" style={{ position: "absolute", inset: "0 -10px", width: "calc(100% + 20px)", height: "100%", pointerEvents: "none" }}>
                  <path
                    d={strikePath}
                    stroke="#111111"
                    strokeWidth={4.5}
                    fill="none"
                    strokeLinecap="round"
                    strokeDasharray={evolvedStrike.strokeDasharray}
                    strokeDashoffset={evolvedStrike.strokeDashoffset}
                  />
                </svg>
              </div>
              <div style={{ fontFamily: INTER_FONT, fontWeight: 900, fontSize: isVertical ? 68 : 66, lineHeight: 0.98, color: "#111111", letterSpacing: "-0.04em" }}>
                {topLine}
              </div>
              <div style={{ fontFamily: SERIF_FONT, fontStyle: "italic", fontSize: isVertical ? 38 : 34, color: "#2D302C", marginTop: 10 }}>
                {bottomLine}
              </div>
            </div>
          </AbsoluteFill>

          <ProKineticCaptions
            captions={captions}
            frame={frame}
            fps={fps}
            isVertical={isVertical}
            darkText
            bottomPx={isVertical ? 200 : 72}
          />
        </FernBlueprintCanvas>
      </AbsoluteFill>
    );
  } else {
    // BEAT 3: Tilted 3D Ticker Background + Lagged ClipHeroCard + Floating Takeaway
    const tickerPill = (label: string, idx: number) => (
      <div
        key={idx}
        style={{
          height: "100%",
          borderRadius: 16,
          padding: "20px 24px",
          background: "linear-gradient(145deg, rgba(22,34,74,0.85), rgba(8,14,32,0.88))",
          border: "1px solid rgba(148,163,206,0.22)",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
        }}
      >
        <span style={{ fontFamily: MONO_FONT, fontSize: 13, letterSpacing: "0.14em", color: accentColor }}>
          {`NOTE 0${(idx % 6) + 1}`}
        </span>
        <span style={{ fontFamily: INTER_FONT, fontWeight: 700, fontSize: 24, color: "#E2E8F0" }}>
          {label}
        </span>
      </div>
    );
    const noteLabels = [
      speaker || "PERSPECTIVE",
      topLine.toUpperCase(),
      bottomLine.toUpperCase(),
      "REAL INSIGHT",
    ];

    sceneBody = (
      <AbsoluteFill style={{ backgroundColor: "#040814", opacity: beatFade }}>
        <Vertical3DTickerWall
          opacity={0.3}
          columnWidth={isVertical ? 310 : 380}
          itemHeight={136}
          gap={22}
          columns={[
            { durationInSeconds: 18, direction: -1, items: noteLabels.map((l, i) => tickerPill(l, i)) },
            { durationInSeconds: 22, direction: 1, items: [...noteLabels].reverse().map((l, i) => tickerPill(l, i + 2)) },
            { durationInSeconds: 20, direction: -1, items: noteLabels.map((l, i) => tickerPill(l, i + 4)) },
          ]}
        />

        <AbsoluteFill
          style={{
            justifyContent: "center",
            alignItems: "center",
            padding: isVertical ? "0 64px" : "0 120px",
            gap: isVertical ? 40 : 62,
            flexDirection: isVertical ? "column" : "row",
            zIndex: 24,
          }}
        >
          <ClipHeroCard
            videoSrc={videoSrc || undefined}
            imageSrc={!videoSrc ? portraitSrc || undefined : undefined}
            startFromFrame={safeStart}
            width={isVertical ? 820 : 680}
            height={isVertical ? 540 : 420}
            caption={speaker || "FEATURED"}
            accentColor={accentColor}
            rotateY={isVertical ? -4 : 8}
            rotateX={3}
            localFrame={localFrame}
          />

          <ImanGlassCard3D
            rotateY={isVertical ? -5 : -9}
            rotateX={3}
            translateY={interpolate(beatEnter, [0, 1], [32, 0])}
            padding={isVertical ? "32px 34px" : "34px 42px"}
            style={{ width: isVertical ? 820 : 560 }}
          >
            <div style={{ fontFamily: SERIF_FONT, fontStyle: "italic", fontSize: isVertical ? 26 : 24, color: "#94A3CE", marginBottom: 10 }}>
              Remember This:
            </div>
            <BlurInKineticText
              text={title}
              startFrame={localFrame}
              staggerFrames={2}
              fontSize={isVertical ? 44 : 46}
              accentColor={accentColor}
            />
          </ImanGlassCard3D>
        </AbsoluteFill>

        <ProKineticCaptions captions={captions} frame={frame} fps={fps} isVertical={isVertical} bottomPx={isVertical ? 235 : 80} />
      </AbsoluteFill>
    );
  }

  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      {sfxAudio}
      {sceneBody}
      {localFrame < 12 && <FlashCutBloom duration={10} localFrame={localFrame} peakOpacity={0.68} />}
      {topHeader}
    </AbsoluteFill>
  );
};
