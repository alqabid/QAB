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
import { deriveSpeechVisualBeats } from "./wisdomBeats";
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
import type { CaptionPage, WisdomVisualBeat } from "../types";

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
 * Speech-Driven Pro 3D Motion Graphics Director for Shorts, Wisdom & Story Videos.
 * Reads Whisper-timed `visualBeats` (or auto-derives them directly from `captions` via
 * `deriveSpeechVisualBeats`) so every single scene visually illustrates what the speaker
 * is ACTUALLY saying right now — never repeating static title cards or fake dates!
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
  visualBeats?: WisdomVisualBeat[];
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
  visualBeats,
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

  const beats =
    Array.isArray(visualBeats) && visualBeats.length > 0
      ? visualBeats
      : deriveSpeechVisualBeats(captions, durationInFrames, fps, speaker, title);
  let activeIdx = beats.findIndex((b) => frame >= b.startFrame && frame < b.endFrame);
  if (activeIdx < 0) {
    for (let i = beats.length - 1; i >= 0; i--) {
      if (frame >= beats[i].startFrame) {
        activeIdx = i;
        break;
      }
    }
    if (activeIdx < 0) activeIdx = 0;
  }
  const activeBeat = beats[activeIdx] || beats[beats.length - 1];
  const localFrame = Math.max(0, frame - (activeBeat?.startFrame || 0));
  const beatDur = Math.max(30, (activeBeat?.endFrame || durationInFrames) - (activeBeat?.startFrame || 0));
  const beatAccent = activeBeat?.accentColor || accentColor;

  const beatWords = String(activeBeat?.headline || title || "Stay Disciplined").trim().split(/\s+/);
  const splitIdx = Math.max(1, Math.min(beatWords.length - 1, Math.ceil(beatWords.length / 2)));
  const topLine = beatWords.slice(0, splitIdx).join(" ");
  const bottomLine = beatWords.slice(splitIdx).join(" ") || beatWords[0];
  const metric = activeBeat?.metricValue
    ? { prefix: "", num: activeBeat.metricValue, suffix: activeBeat.metricLabel || "" }
    : extractLeadingMetric(activeBeat?.spokenExcerpt || "");

  // VINTAGE DOSSIER PRO: Speech-driven archival walnut desk (ZERO fake dates or fake globes)
  if (mode === "vintage-dossier") {
    return (
      <DossierVerticalShortStage
        aspect={aspect}
        videoSrc={videoSrc}
        faceImageSrc={faceImageSrc}
        speakerCutoutSrc={speakerCutoutSrc}
        startFromFrame={safeStart}
        captions={captions}
        visualBeats={beats}
        title={title}
        speaker={speaker}
        brandHandle={brandHandle}
      />
    );
  }

  // EDITORIAL EXPLAINER: Speech-driven Vox/Shotcraft/Remocn explainer scenes
  if (mode === "editorial-explainer") {
    const expKind = activeBeat?.sceneKind || "kinetic-statement";
    const isLight = expKind === "contrast-shift" || expKind === "number-impact";
    const chatMessages =
      activeBeat?.threadLines && activeBeat.threadLines.length > 0
        ? activeBeat.threadLines
        : [
            { from: "them" as const, text: activeBeat?.eyebrow || `${speaker || "Speaker"}`, reaction: "★" },
            { from: "me" as const, text: (activeBeat?.spokenExcerpt || activeBeat?.headline || title).slice(0, 68), reaction: "✓" },
          ];
    const loopSteps =
      activeBeat?.loopSteps && activeBeat.loopSteps.length > 0
        ? activeBeat.loopSteps
        : [
            { step: "01", title: topLine.slice(0, 20) || "Listen", detail: (activeBeat?.spokenExcerpt || title).slice(0, 38) },
            { step: "02", title: activeBeat?.highlightWord || "Apply", detail: "Turn spoken wisdom into daily action." },
            { step: "03", title: "Grow", detail: "Repeat until discipline becomes habit." },
          ];

    return (
      <AbsoluteFill style={{ overflow: "hidden", backgroundColor: isLight ? "#F3F2EE" : "#040814" }}>
        {isLight && (
          <RadialSignalGrid
            title={
              activeBeat?.metricValue
                ? `${activeBeat.metricValue} ${activeBeat.metricLabel || ""}`.trim()
                : activeBeat?.contrastRight || activeBeat?.headline || topLine
            }
            subtitle={activeBeat?.contrastLeft ? `Not ${activeBeat.contrastLeft}` : activeBeat?.spokenExcerpt?.slice(0, 68) || bottomLine}
            flagRatio={0.34}
            dark={false}
            accentColor="#E11D48"
            localFrame={localFrame}
          />
        )}
        {!isLight && expKind === "quote-thread" && (
          <AbsoluteFill style={{ backgroundColor: "#040814", justifyContent: "center", alignItems: "center", padding: isVertical ? "0 44px" : "0 120px" }}>
            <ImanStudioBackdrop3D accentColor="#6E6BF5" secondaryColor="#38BDF8" />
            <div style={{ zIndex: 20, width: "100%", display: "flex", justifyContent: "center" }}>
              <ChatMessageThread
                messages={chatMessages}
                senderLabel={activeBeat?.eyebrow || speaker || "REAL TALK"}
                accentColor={beatAccent}
                localFrame={localFrame}
                width={isVertical ? 900 : 940}
              />
            </div>
          </AbsoluteFill>
        )}
        {!isLight && expKind === "step-loop" && (
          <AbsoluteFill style={{ backgroundColor: "#040814", justifyContent: "center", alignItems: "center", padding: isVertical ? "0 40px" : "0 80px" }}>
            <ImanStudioBackdrop3D accentColor="#6E6BF5" secondaryColor={beatAccent} />
            <div style={{ position: "absolute", top: isVertical ? 120 : 54, left: 60, right: 60, zIndex: 22, display: "flex", justifyContent: "center" }}>
              <BlurInKineticText
                text={activeBeat?.headline || title}
                startFrame={localFrame}
                fontSize={isVertical ? 52 : 54}
                align="center"
                accentColor={beatAccent}
                heroWord={activeBeat?.highlightWord}
              />
            </div>
            <div style={{ zIndex: 22, marginTop: isVertical ? 120 : 100 }}>
              <CycleProcessNodes steps={loopSteps} accentColor={beatAccent} localFrame={localFrame} compact={isVertical} />
            </div>
          </AbsoluteFill>
        )}
        {!isLight && expKind !== "quote-thread" && expKind !== "step-loop" && (
          <AbsoluteFill style={{ backgroundColor: "#040814", justifyContent: "center", alignItems: "center", padding: isVertical ? "0 54px" : "0 110px", gap: isVertical ? 36 : 56, flexDirection: isVertical ? "column" : "row" }}>
            <ImanStudioBackdrop3D accentColor="#6E6BF5" secondaryColor={beatAccent} />
            <div style={{ zIndex: 22 }}>
              <ClipHeroCard
                videoSrc={videoSrc || undefined}
                imageSrc={!videoSrc ? portraitSrc || undefined : undefined}
                startFromFrame={safeStart}
                width={isVertical ? 820 : 660}
                height={isVertical ? 520 : 410}
                caption={activeBeat?.eyebrow || speaker || "FEATURED"}
                accentColor={beatAccent}
                rotateY={isVertical ? -4 : 7}
                rotateX={3}
                localFrame={localFrame}
              />
            </div>
            <div style={{ zIndex: 22, maxWidth: isVertical ? 820 : 540 }}>
              <BlurInKineticText
                text={activeBeat?.headline || title}
                startFrame={localFrame}
                fontSize={isVertical ? 54 : 52}
                align={isVertical ? "center" : "left"}
                accentColor={beatAccent}
                heroWord={activeBeat?.highlightWord}
              />
            </div>
          </AbsoluteFill>
        )}
        {localFrame < 12 && <FlashCutBloom duration={10} localFrame={localFrame} peakOpacity={0.62} />}
        <ProKineticCaptions
          captions={captions}
          frame={frame}
          fps={fps}
          isVertical={isVertical}
          darkText={isLight}
          bottomPx={isVertical ? 185 : 68}
        />
      </AbsoluteFill>
    );
  }

  // KINETIC MINIMAL: Speech-synced Iman Gadzhi midnight-navy dot-matrix + active spoken headline
  if (mode === "kinetic-minimal") {
    const enter = interpolate(localFrame, [0, 26], [0, 1], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: FLOW_EASE,
    });
    const underlinePath = "M 0 8 L 280 8";
    const evolvedLine = evolvePath(enter, underlinePath);

    return (
      <AbsoluteFill style={{ backgroundColor: "#040814", overflow: "hidden" }}>
        <ImanStudioBackdrop3D accentColor="#6E6BF5" secondaryColor={beatAccent} />
        <DimensionalRingCanvas
          accentHex={beatAccent}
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
            {activeBeat?.eyebrow || speaker || "Reflection"}
          </span>
          <span style={{ fontFamily: MONO_FONT, fontSize: isVertical ? 18 : 14, color: "rgba(255,255,255,0.5)" }}>
            {brandHandle || "@qabid1"}
          </span>
        </div>

        <AbsoluteFill style={{ justifyContent: "center", alignItems: "center", padding: isVertical ? "0 76px" : "0 180px", zIndex: 22 }}>
          <ImanGlassCard3D
            rotateY={-8 + Math.sin(frame * 0.015) * 4}
            rotateX={3}
            translateY={interpolate(enter, [0, 1], [32, 0])}
            scale={interpolate(enter, [0, 1], [0.93, 1])}
            padding={isVertical ? "48px 46px" : "44px 62px"}
          >
            <div style={{ fontFamily: SERIF_FONT, fontStyle: "italic", fontSize: isVertical ? 30 : 26, color: "#94A3CE", marginBottom: 14, textAlign: "center" }}>
              {activeBeat?.eyebrow || "Spoken Wisdom"}
            </div>
            <BlurInKineticText
              text={activeBeat?.headline || title}
              startFrame={localFrame}
              fontSize={isVertical ? 62 : 68}
              fontWeight={800}
              align="center"
              heroWord={activeBeat?.highlightWord}
              accentColor={beatAccent}
            />
            <div style={{ display: "flex", justifyContent: "center", marginTop: 26 }}>
              <svg width="280" height="14" viewBox="0 0 280 14">
                <path
                  d={underlinePath}
                  stroke={beatAccent}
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

  // FULL PRO 3D SPEECH-DRIVEN MULTI-SCENE DIRECTOR (`animated-story`)
  const beatEnter = interpolate(localFrame, [0, 24], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: FLOW_EASE,
  });
  const beatFade = interpolate(
    localFrame,
    [0, 8, Math.max(12, beatDur - 8), beatDur],
    [0.2, 1, 1, 0.3],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
  );

  // Synced micro-SFX at REAL spoken beat boundaries (never a blind 105-frame timer!)
  const sfxAudio = beats.slice(0, 8).map((b, bi) => {
    const sfxFile =
      b.sceneKind === "number-impact"
        ? "audio/pop-ding.mp3"
        : b.sceneKind === "contrast-shift"
          ? "audio/camera-shutter.mp3"
          : bi % 2 === 1
            ? "audio/whoosh.mp3"
            : "audio/pop-ding.mp3";
    return (
      <Sequence key={`sfx-${b.id || bi}`} from={Math.max(0, b.startFrame)} durationInFrames={36}>
        <Audio src={staticFile(sfxFile)} volume={0.14} />
      </Sequence>
    );
  });

  const sceneKind = activeBeat?.sceneKind || "speaker-spotlight";
  const isLightBeat = sceneKind === "contrast-shift";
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
            backgroundColor: isLightBeat ? "#111111" : beatAccent,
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
          {activeBeat?.eyebrow || speaker || "WISDOM"}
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

  if (sceneKind === "number-impact" && metric) {
    const tiltY = interpolate(localFrame, [0, beatDur], [-12, -4], { extrapolateRight: "clamp" });
    const pushScale = interpolate(localFrame, [0, beatDur], [0.95, 1.03], { extrapolateRight: "clamp" });
    const numericDisplay = `${metric.prefix}${metric.num}`.trim();
    const hasNumericDigits = /\d/.test(numericDisplay);

    sceneBody = (
      <AbsoluteFill style={{ backgroundColor: "#040814", opacity: beatFade }}>
        <ImanStudioBackdrop3D accentColor="#6E6BF5" secondaryColor={beatAccent} />
        <AbsoluteFill style={{ justifyContent: "center", alignItems: "center", padding: isVertical ? "0 68px" : "0 140px", zIndex: 20 }}>
          <ImanGlassCard3D
            rotateY={tiltY}
            rotateX={4}
            translateY={interpolate(beatEnter, [0, 1], [40, -20])}
            scale={pushScale}
            padding={isVertical ? "56px 48px" : "48px 66px"}
            accentGlow={`${beatAccent}44`}
          >
            <div style={{ fontFamily: SERIF_FONT, fontStyle: "italic", fontSize: isVertical ? 32 : 28, color: "#94A3CE", marginBottom: 14 }}>
              {activeBeat.eyebrow}
            </div>
            <div style={{ position: "relative", display: "flex", flexDirection: isVertical ? "column" : "row", alignItems: isVertical ? "flex-start" : "baseline", gap: isVertical ? 10 : 22 }}>
              <div style={{ position: "relative", display: "inline-flex", alignItems: "center", justifyContent: "center" }}>
                {hasNumericDigits ? (
                  <OdometerDigitRoll
                    value={numericDisplay}
                    startFrame={localFrame}
                    delay={3}
                    fontSize={isVertical ? 128 : 124}
                    color="#FFFFFF"
                    glowColor={`${beatAccent}66`}
                  />
                ) : (
                  <span style={{ fontFamily: INTER_FONT, fontWeight: 900, fontSize: isVertical ? 96 : 98, color: "#FFFFFF" }}>
                    {numericDisplay}
                  </span>
                )}
                <CounterTickSparks burstFrame={24} localFrame={localFrame} color={beatAccent} radius={78} count={12} />
              </div>
              <span style={{ fontFamily: INTER_FONT, fontWeight: 800, fontSize: isVertical ? 48 : 50, color: beatAccent, lineHeight: 1.08 }}>
                {metric.suffix || activeBeat.highlightWord}
              </span>
            </div>
            <div style={{ marginTop: 28, paddingTop: 18, borderTop: "1px solid rgba(255,255,255,0.14)", fontFamily: INTER_FONT, fontWeight: 500, fontSize: isVertical ? 26 : 24, color: "rgba(255,255,255,0.82)", lineHeight: 1.35 }}>
              “{activeBeat.spokenExcerpt}”
            </div>
          </ImanGlassCard3D>
        </AbsoluteFill>
        <ProKineticCaptions captions={captions} frame={frame} fps={fps} isVertical={isVertical} bottomPx={isVertical ? 235 : 80} />
      </AbsoluteFill>
    );
  } else if (sceneKind === "contrast-shift") {
    const leftIdea = activeBeat?.contrastLeft || "Doubt & Excuses";
    const rightIdea = activeBeat?.contrastRight || activeBeat?.headline || bottomLine;
    const strikeProg = interpolate(localFrame, [12, 34], [0, 1], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: FLOW_EASE,
    });
    const strikePath = "M 2 34 L 268 10";
    const evolvedStrike = evolvePath(strikeProg, strikePath);

    sceneBody = (
      <AbsoluteFill style={{ opacity: beatFade }}>
        <FernBlueprintCanvas isVertical={isVertical}>
          <AbsoluteFill
            style={{
              justifyContent: "center",
              alignItems: "center",
              padding: isVertical ? "0 72px" : "0 130px",
              gap: 38,
              flexDirection: isVertical ? "column" : "row",
              zIndex: 20,
            }}
          >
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
                {String(speaker || "THE SHIFT").toUpperCase().slice(0, 18)}
              </div>
              <div style={{ border: "1.5px solid #111111", padding: 16, backgroundColor: "rgba(255,255,255,0.52)", boxShadow: "0 26px 52px rgba(0,0,0,0.18)" }}>
                {videoSrc ? (
                  <div style={{ width: isVertical ? 480 : 420, height: isVertical ? 320 : 300, overflow: "hidden", backgroundColor: "#111" }}>
                    <OffthreadVideo src={videoSrc} startFrom={safeStart} muted style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                  </div>
                ) : portraitSrc ? (
                  <Img src={portraitSrc} style={{ width: isVertical ? 440 : 380, height: isVertical ? 320 : 300, objectFit: "cover" }} />
                ) : (
                  <div style={{ width: isVertical ? 460 : 380, padding: "48px 30px", backgroundColor: "#111111", color: "#FFFFFF", fontFamily: INTER_FONT, fontWeight: 900, fontSize: 42, textAlign: "center" }}>
                    {activeBeat?.highlightWord?.toUpperCase() || "SHIFT"}
                  </div>
                )}
              </div>
            </div>

            <div style={{ textAlign: isVertical ? "center" : "left", maxWidth: isVertical ? 820 : 580 }}>
              <div style={{ display: "inline-block", position: "relative", marginBottom: 18 }}>
                <span style={{ fontFamily: INTER_FONT, fontWeight: 600, fontSize: isVertical ? 44 : 40, color: "#4A4D48", letterSpacing: "-0.02em" }}>
                  {leftIdea.toUpperCase()}
                </span>
                <svg width="272" height="44" viewBox="0 0 272 44" style={{ position: "absolute", inset: "0 -10px", width: "calc(100% + 20px)", height: "100%", pointerEvents: "none" }}>
                  <path
                    d={strikePath}
                    stroke="#E11D48"
                    strokeWidth={5}
                    fill="none"
                    strokeLinecap="round"
                    strokeDasharray={evolvedStrike.strokeDasharray}
                    strokeDashoffset={evolvedStrike.strokeDashoffset}
                  />
                </svg>
              </div>
              <div style={{ fontFamily: INTER_FONT, fontWeight: 900, fontSize: isVertical ? 70 : 66, lineHeight: 1.0, color: "#111111", letterSpacing: "-0.04em" }}>
                {rightIdea}
              </div>
              <div style={{ fontFamily: SERIF_FONT, fontStyle: "italic", fontSize: isVertical ? 32 : 28, color: "#343732", marginTop: 14, lineHeight: 1.25 }}>
                “{activeBeat?.spokenExcerpt.slice(0, 82)}”
              </div>
            </div>
          </AbsoluteFill>
          <ProKineticCaptions captions={captions} frame={frame} fps={fps} isVertical={isVertical} darkText bottomPx={isVertical ? 200 : 72} />
        </FernBlueprintCanvas>
      </AbsoluteFill>
    );
  } else if (sceneKind === "quote-thread") {
    const keywordLabels = beats
      .map((b) => String(b.highlightWord || "").toUpperCase())
      .filter((w) => w.length >= 3);
    const wallTerms = keywordLabels.length >= 3 ? keywordLabels : [speaker.toUpperCase(), "DISCIPLINE", "FOCUS", "TRUTH"];
    const tickerPill = (label: string, idx: number) => (
      <div
        key={`${label}-${idx}`}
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
        <span style={{ fontFamily: MONO_FONT, fontSize: 13, letterSpacing: "0.14em", color: beatAccent }}>
          {`BEAT 0${(idx % 6) + 1}`}
        </span>
        <span style={{ fontFamily: INTER_FONT, fontWeight: 700, fontSize: 24, color: "#E2E8F0" }}>
          {label}
        </span>
      </div>
    );
    const messages =
      activeBeat?.threadLines && activeBeat.threadLines.length > 0
        ? activeBeat.threadLines
        : [
            { from: "them" as const, text: activeBeat?.headline || title, reaction: "★" },
            { from: "me" as const, text: (activeBeat?.spokenExcerpt || "").slice(0, 68), reaction: "✓" },
          ];

    sceneBody = (
      <AbsoluteFill style={{ backgroundColor: "#040814", opacity: beatFade }}>
        <Vertical3DTickerWall
          opacity={0.28}
          columnWidth={isVertical ? 310 : 380}
          itemHeight={136}
          gap={22}
          columns={[
            { durationInSeconds: 18, direction: -1, items: wallTerms.map((l, i) => tickerPill(l, i)) },
            { durationInSeconds: 22, direction: 1, items: [...wallTerms].reverse().map((l, i) => tickerPill(l, i + 2)) },
            { durationInSeconds: 20, direction: -1, items: wallTerms.map((l, i) => tickerPill(l, i + 4)) },
          ]}
        />
        <AbsoluteFill style={{ justifyContent: "center", alignItems: "center", padding: isVertical ? "0 48px" : "0 120px", zIndex: 24 }}>
          <ChatMessageThread
            messages={messages}
            senderLabel={activeBeat?.eyebrow || speaker || "REAL TALK"}
            accentColor={beatAccent}
            localFrame={localFrame}
            width={isVertical ? 900 : 920}
          />
        </AbsoluteFill>
        <ProKineticCaptions captions={captions} frame={frame} fps={fps} isVertical={isVertical} bottomPx={isVertical ? 235 : 80} />
      </AbsoluteFill>
    );
  } else if (sceneKind === "step-loop") {
    const loopSteps =
      activeBeat?.loopSteps && activeBeat.loopSteps.length > 0
        ? activeBeat.loopSteps
        : [
            { step: "01", title: topLine.slice(0, 20) || "Notice", detail: (activeBeat?.spokenExcerpt || "").slice(0, 38) },
            { step: "02", title: activeBeat?.highlightWord || "Practice", detail: "Stay consistent under pressure." },
            { step: "03", title: "Compound", detail: "Small daily choices shape your life." },
          ];

    sceneBody = (
      <AbsoluteFill style={{ backgroundColor: "#040814", opacity: beatFade }}>
        <ImanStudioBackdrop3D accentColor="#10B981" secondaryColor="#6E6BF5" />
        <AbsoluteFill style={{ justifyContent: "center", alignItems: "center", padding: isVertical ? "0 46px" : "0 90px", gap: isVertical ? 48 : 44, flexDirection: "column", zIndex: 22 }}>
          <BlurInKineticText
            text={activeBeat?.headline || title}
            startFrame={localFrame}
            staggerFrames={2}
            fontSize={isVertical ? 56 : 56}
            align="center"
            accentColor={beatAccent}
            heroWord={activeBeat?.highlightWord}
          />
          <CycleProcessNodes steps={loopSteps} accentColor={beatAccent} localFrame={localFrame} compact={isVertical} />
        </AbsoluteFill>
        <ProKineticCaptions captions={captions} frame={frame} fps={fps} isVertical={isVertical} bottomPx={isVertical ? 235 : 80} />
      </AbsoluteFill>
    );
  } else if (sceneKind === "kinetic-statement") {
    sceneBody = (
      <AbsoluteFill style={{ backgroundColor: "#040814", opacity: beatFade }}>
        <ImanStudioBackdrop3D accentColor="#6E6BF5" secondaryColor={beatAccent} />
        <DimensionalRingCanvas
          accentHex={beatAccent}
          surfaceHex="#1A1E36"
          opacity={0.55}
          scale={isVertical ? 1.04 : 1.15}
          offsetY={isVertical ? -190 : 0}
        />
        <AbsoluteFill style={{ justifyContent: "center", alignItems: "center", padding: isVertical ? "0 68px" : "0 140px", zIndex: 24 }}>
          <ImanGlassCard3D
            rotateY={-7 + Math.sin(localFrame * 0.03) * 3}
            rotateX={3}
            translateY={interpolate(beatEnter, [0, 1], [32, 0])}
            padding={isVertical ? "50px 44px" : "48px 60px"}
            accentGlow={`${beatAccent}44`}
          >
            <div style={{ fontFamily: SERIF_FONT, fontStyle: "italic", fontSize: isVertical ? 30 : 26, color: "#94A3CE", marginBottom: 14, textAlign: "center" }}>
              {activeBeat?.eyebrow}
            </div>
            <BlurInKineticText
              text={activeBeat?.headline || title}
              startFrame={localFrame}
              staggerFrames={2}
              fontSize={isVertical ? 64 : 68}
              align="center"
              accentColor={beatAccent}
              heroWord={activeBeat?.highlightWord}
            />
            <div style={{ marginTop: 26, textAlign: "center", fontFamily: INTER_FONT, fontSize: isVertical ? 26 : 24, color: "rgba(255,255,255,0.78)", lineHeight: 1.38 }}>
              “{activeBeat?.spokenExcerpt.slice(0, 96)}”
            </div>
          </ImanGlassCard3D>
        </AbsoluteFill>
        <ProKineticCaptions captions={captions} frame={frame} fps={fps} isVertical={isVertical} bottomPx={isVertical ? 235 : 80} />
      </AbsoluteFill>
    );
  } else {
    // `speaker-spotlight`: Magnates volumetric amber 3D stage featuring the REAL speaker video/portrait + active spoken headline
    const zPush = interpolate(localFrame, [0, beatDur], [1.0, 1.05], { extrapolateRight: "clamp" });
    sceneBody = (
      <AbsoluteFill style={{ backgroundColor: "#081416", opacity: beatFade }}>
        <MagnatesParallaxBackdrop3D />
        <AbsoluteFill
          style={{
            justifyContent: "center",
            alignItems: "center",
            padding: isVertical ? "0 60px" : "0 110px",
            gap: isVertical ? 38 : 64,
            flexDirection: isVertical ? "column" : "row",
            zIndex: 22,
          }}
        >
          <div style={{ transform: `scale(${zPush.toFixed(4)})` }}>
            {videoSrc || portraitSrc ? (
              <ClipHeroCard
                videoSrc={videoSrc || undefined}
                imageSrc={!videoSrc ? portraitSrc || undefined : undefined}
                startFromFrame={safeStart}
                width={isVertical ? 820 : 660}
                height={isVertical ? 540 : 420}
                caption={speaker || activeBeat?.eyebrow || "SPEAKER"}
                accentColor={beatAccent}
                rotateY={isVertical ? -3 : 8}
                rotateX={2}
                localFrame={localFrame}
              />
            ) : (
              <div style={{ width: isVertical ? 800 : 540, textAlign: "center", fontFamily: SERIF_FONT, fontSize: 92, color: "#FFFFFF" }}>
                {activeBeat?.highlightWord}
              </div>
            )}
          </div>
          <div style={{ maxWidth: isVertical ? 840 : 560, textAlign: isVertical ? "center" : "left" }}>
            <div style={{ fontFamily: SERIF_FONT, fontStyle: "italic", fontSize: isVertical ? 30 : 26, color: "#FFD88A", marginBottom: 12 }}>
              {activeBeat?.eyebrow || speaker}
            </div>
            <BlurInKineticText
              text={activeBeat?.headline || title}
              startFrame={localFrame}
              staggerFrames={3}
              fontSize={isVertical ? 60 : 58}
              align={isVertical ? "center" : "left"}
              accentColor={beatAccent}
              heroWord={activeBeat?.highlightWord}
            />
          </div>
        </AbsoluteFill>
        <AbsoluteFill
          style={{
            background: "linear-gradient(180deg, rgba(8,20,22,0.5) 0%, rgba(8,20,22,0) 35%, rgba(8,20,22,0.82) 100%)",
            pointerEvents: "none",
            zIndex: 24,
          }}
        />
        <ProKineticCaptions captions={captions} frame={frame} fps={fps} isVertical={isVertical} bottomPx={isVertical ? 225 : 80} />
      </AbsoluteFill>
    );
  }

  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      {sfxAudio}
      {sceneBody}
      {localFrame < 12 && <FlashCutBloom duration={10} localFrame={localFrame} peakOpacity={0.62} />}
      {topHeader}
    </AbsoluteFill>
  );
};
