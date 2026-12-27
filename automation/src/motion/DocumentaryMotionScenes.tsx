import React from "react";
import {
  AbsoluteFill,
  Audio,
  Img,
  interpolate,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { evolvePath } from "@remotion/paths";
import {
  ImanStudioBackdrop3D,
  MagnatesParallaxBackdrop3D,
  ThreeDDataTowersBackdrop,
  ThreeDGlobeBackdrop,
} from "./ThreeDStage";
import {
  FLOW_EASE,
  FernBlueprintCanvas,
  ImanGlassCard3D,
  MixedWeightBloomText,
  RollingNumberCounter,
} from "./ShortMotionGraphics";
import { DossierMotionBeatView } from "./DossierDeskScenes";
import {
  BlurInKineticText,
  DimensionalRingCanvas,
  FlashCutBloom,
  OdometerDigitRoll,
  Vertical3DTickerWall,
} from "./ShotcraftPrimitives";
import type {
  DocumentaryBeat,
  DocumentaryBeatLayout,
  DocumentaryMotionData,
  DocumentaryVisualStyle,
} from "../types";

const INTER_FONT = "'Plus Jakarta Sans', Inter, -apple-system, BlinkMacSystemFont, sans-serif";
const SERIF_FONT = "'DM Serif Display', Georgia, serif";
const MONO_FONT = "'JetBrains Mono', monospace";

const MOTION_LAYOUT_SET = new Set<string>([
  "motion-chart",
  "motion-collage",
  "motion-map-network",
  "motion-split-compare",
  "motion-kinetic-headlines",
  "motion-process-flow",
]);

export function isMotionGraphicsLayout(layout?: DocumentaryBeatLayout | string): boolean {
  return Boolean(layout && MOTION_LAYOUT_SET.has(String(layout)));
}

function resolveAsset(src?: string): string {
  if (!src) return "";
  if (src.startsWith("data:") || src.startsWith("http")) return src;
  return staticFile(src);
}

/**
 * 1. Iman Gadzhi / Apple Keynote 3D Glass Data Towers + Rolling Number Counter (`motion-chart`)
 */
const MotionChartScene: React.FC<{
  beat: DocumentaryBeat;
  accentColor: string;
  beatIndex: number;
}> = ({ beat, accentColor }) => {
  const frame = useCurrentFrame();
  const data: DocumentaryMotionData = beat.motionData || {};
  const points =
    Array.isArray(data.chartPoints) && data.chartPoints.length >= 3
      ? data.chartPoints
      : [
          { label: "2022", value: 18, display: "$18B" },
          { label: "2024", value: 46, display: "$46B" },
          { label: "2025", value: 78, display: "$78B" },
          { label: "2026", value: 120, display: "$120B" },
        ];

  const enter = interpolate(frame, [0, 26], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: FLOW_EASE,
  });
  const countProg = interpolate(frame, [6, 56], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const highlightStat = beat.statValue || points[points.length - 1]?.display || "";
  const titleWords = String(beat.onScreenTitle || beat.chapterTitle || "Growth Surge").split(/\s+/);
  const split = Math.max(1, Math.ceil(titleWords.length / 2));

  return (
    <AbsoluteFill style={{ backgroundColor: "#040814", overflow: "hidden" }}>
      <ThreeDDataTowersBackdrop points={points} accentColor={accentColor || "#FFAA4C"} />

      {/* Subtle top & bottom gradient scrim for razor-sharp typography */}
      <AbsoluteFill
        style={{
          background:
            "linear-gradient(180deg, rgba(4,8,20,0.68) 0%, rgba(4,8,20,0.04) 36%, rgba(4,8,20,0.04) 70%, rgba(4,8,20,0.82) 100%)",
          pointerEvents: "none",
          zIndex: 12,
        }}
      />

      {/* Top Row: Clean Mixed-Weight Editorial Title + Iman Gadzhi 3D Tilted Glass Rolling Stat Card */}
      <div
        style={{
          position: "absolute",
          top: 66,
          left: 88,
          right: 88,
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          gap: 36,
          opacity: enter,
          zIndex: 20,
        }}
      >
        <div style={{ maxWidth: 920 }}>
          <div
            style={{
              fontFamily: SERIF_FONT,
              fontStyle: "italic",
              fontSize: 24,
              color: "#94A3CE",
              marginBottom: 8,
            }}
          >
            {beat.chapterEra ? `${beat.chapterEra} · ${beat.chapterTitle}` : beat.chapterTitle}
          </div>
          <MixedWeightBloomText
            topLine={titleWords.slice(0, split).join(" ")}
            bottomLine={titleWords.slice(split).join(" ") || titleWords[0]}
            size={62}
          />
        </div>

        {highlightStat && (
          <ImanGlassCard3D
            rotateY={-12}
            rotateX={4}
            translateY={interpolate(enter, [0, 1], [24, 0])}
            padding="22px 34px"
            accentGlow={`${accentColor}38`}
          >
            <div
              style={{
                fontFamily: SERIF_FONT,
                fontStyle: "italic",
                fontSize: 20,
                color: "#94A3CE",
                marginBottom: 4,
              }}
            >
              {data.chartUnit || "Peak Figure:"}
            </div>
            <OdometerDigitRoll
              value={String(highlightStat)}
              delay={4}
              fontSize={70}
              color="#FFFFFF"
              glowColor={`${accentColor || "#FFAA4C"}66`}
            />
          </ImanGlassCard3D>
        )}
      </div>
      <FlashCutBloom duration={9} peakOpacity={0.58} />

      {/* Bottom minimalist data pills */}
      <div
        style={{
          position: "absolute",
          bottom: 72,
          left: 0,
          right: 0,
          display: "flex",
          justifyContent: "center",
          gap: 16,
          zIndex: 20,
          opacity: enter,
        }}
      >
        {points.slice(0, 6).map((pt, idx) => {
          const isLast = idx === Math.min(points.length, 6) - 1;
          return (
            <div
              key={`${pt.label}-${idx}`}
              style={{
                padding: "10px 22px",
                borderRadius: 999,
                backgroundColor: isLast ? "rgba(19, 34, 99, 0.72)" : "rgba(6, 12, 28, 0.56)",
                backdropFilter: "blur(12px)",
                border: isLast ? `1px solid ${accentColor}99` : "1px solid rgba(148,163,206,0.22)",
                display: "flex",
                alignItems: "baseline",
                gap: 10,
              }}
            >
              <span style={{ fontFamily: MONO_FONT, fontSize: 13, color: "#94A3CE", letterSpacing: "0.1em" }}>
                {pt.label}
              </span>
              <span style={{ fontFamily: INTER_FONT, fontWeight: 800, fontSize: 18, color: "#FFFFFF" }}>
                {pt.display || pt.value}
              </span>
            </div>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};

/**
 * 2. MagnatesMedia 4-Layer Volumetric Amber Light-Pillar 3D Parallax (`motion-collage`)
 */
const MotionCollageScene: React.FC<{
  beat: DocumentaryBeat;
  accentColor: string;
  beatIndex: number;
}> = ({ beat }) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const data: DocumentaryMotionData = beat.motionData || {};
  const photos = (data.collagePhotos || []).filter(Boolean);
  const heroPhoto = photos[0] || beat.bgImageSrc || "";
  const secondaryPhoto = photos[1] || "";

  const pushScale = interpolate(frame, [0, Math.max(60, durationInFrames)], [1.0, 1.09], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const enter = interpolate(frame, [0, 26], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: FLOW_EASE,
  });

  return (
    <AbsoluteFill style={{ backgroundColor: "#081416", overflow: "hidden" }}>
      <MagnatesParallaxBackdrop3D />

      {/* Background blurred depth archival layer (layer 2 parallax) */}
      {secondaryPhoto && (
        <div
          style={{
            position: "absolute",
            right: -60,
            top: 80,
            width: 720,
            height: 520,
            opacity: 0.24,
            filter: "blur(10px) saturate(0.7)",
            transform: `scale(${(pushScale * 0.96).toFixed(4)}) rotate(2deg)`,
            zIndex: 8,
            overflow: "hidden",
            borderRadius: 12,
          }}
        >
          <Img src={resolveAsset(secondaryPhoto)} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
        </div>
      )}

      {/* Hero foreground archival subject pushed smoothly forward in Z-space (no cheesy white borders) */}
      {heroPhoto && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "flex",
            justifyContent: "flex-end",
            alignItems: "center",
            paddingRight: 110,
            zIndex: 16,
            transform: `scale(${pushScale.toFixed(4)})`,
          }}
        >
          <div
            style={{
              width: 760,
              height: 620,
              borderRadius: 18,
              overflow: "hidden",
              boxShadow: "0 48px 110px rgba(0,0,0,0.85), 0 0 80px rgba(255,170,76,0.22)",
              border: "1px solid rgba(255,216,138,0.34)",
              position: "relative",
            }}
          >
            <Img
              src={resolveAsset(heroPhoto)}
              style={{
                width: "100%",
                height: "100%",
                objectFit: "cover",
                filter: "contrast(1.1) saturate(0.92)",
              }}
            />
            <AbsoluteFill
              style={{
                background:
                  "linear-gradient(125deg, rgba(255,170,76,0.16) 0%, rgba(8,20,22,0) 45%, rgba(8,20,22,0.48) 100%)",
                pointerEvents: "none",
              }}
            />
          </div>
        </div>
      )}

      {/* Atmospheric teal-to-transparent left scrim for editorial title */}
      <AbsoluteFill
        style={{
          background:
            "linear-gradient(90deg, rgba(8,20,22,0.92) 0%, rgba(8,20,22,0.68) 42%, rgba(8,20,22,0.1) 100%)",
          pointerEvents: "none",
          zIndex: 18,
        }}
      />

      {/* Dramatic MagnatesMedia Editorial Title */}
      <div
        style={{
          position: "absolute",
          left: 96,
          top: "50%",
          transform: `translateY(calc(-50% + ${interpolate(enter, [0, 1], [28, 0]).toFixed(1)}px))`,
          maxWidth: 780,
          opacity: enter,
          zIndex: 24,
        }}
      >
        <div
          style={{
            display: "inline-block",
            padding: "6px 14px",
            borderRadius: 4,
            backgroundColor: "rgba(255,170,76,0.16)",
            border: "1px solid rgba(255,216,138,0.48)",
            fontFamily: MONO_FONT,
            fontWeight: 700,
            fontSize: 13,
            letterSpacing: "0.22em",
            color: "#FFD88A",
            textTransform: "uppercase",
            marginBottom: 18,
          }}
        >
          {beat.chapterEra || "ARCHIVE FILE"}
        </div>
        <div
          style={{
            fontFamily: SERIF_FONT,
            fontSize: 76,
            lineHeight: 1.0,
            letterSpacing: "-0.02em",
            color: "#FFFFFF",
            textShadow: "0 16px 48px rgba(0,0,0,0.85)",
          }}
        >
          {beat.onScreenTitle || beat.chapterTitle}
        </div>
        {beat.narration && (
          <div
            style={{
              marginTop: 22,
              fontFamily: INTER_FONT,
              fontWeight: 400,
              fontSize: 22,
              lineHeight: 1.48,
              color: "rgba(232,238,240,0.84)",
              maxWidth: 640,
            }}
          >
            {String(beat.narration).slice(0, 145)}
            {String(beat.narration).length > 145 ? "..." : ""}
          </div>
        )}
      </div>
    </AbsoluteFill>
  );
};

/**
 * 3. LEMMiNO / Fern 3D Spinning Geodesic Globe Network (`motion-map-network`)
 */
const MotionMapNetworkScene: React.FC<{
  beat: DocumentaryBeat;
  accentColor: string;
  beatIndex: number;
}> = ({ beat, accentColor }) => {
  const frame = useCurrentFrame();
  const data: DocumentaryMotionData = beat.motionData || {};
  const nodes =
    Array.isArray(data.mapNodes) && data.mapNodes.length >= 2
      ? data.mapNodes.slice(0, 5)
      : [
          { name: "NEW YORK", x: 510, y: 405, active: true },
          { name: "LONDON", x: 905, y: 325, active: false },
          { name: "TOKYO", x: 1555, y: 420, active: false },
        ];
  const enter = interpolate(frame, [0, 26], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: FLOW_EASE,
  });

  return (
    <AbsoluteFill style={{ backgroundColor: "#040814", overflow: "hidden" }}>
      <ThreeDGlobeBackdrop accentColor={accentColor || "#FFAA4C"} nodeCount={nodes.length} />

      <AbsoluteFill
        style={{
          background:
            "linear-gradient(90deg, rgba(4,8,20,0.82) 0%, rgba(4,8,20,0.22) 48%, rgba(4,8,20,0.06) 100%)",
          pointerEvents: "none",
          zIndex: 12,
        }}
      />

      <div
        style={{
          position: "absolute",
          left: 88,
          top: "50%",
          transform: `translateY(calc(-50% + ${interpolate(enter, [0, 1], [22, 0]).toFixed(1)}px))`,
          maxWidth: 620,
          opacity: enter,
          zIndex: 22,
        }}
      >
        {beat.chapterEra && (
          <div
            style={{
              display: "inline-block",
              padding: "4px 12px",
              backgroundColor: "rgba(255,255,255,0.92)",
              color: "#090D16",
              fontFamily: MONO_FONT,
              fontWeight: 800,
              fontSize: 13,
              letterSpacing: "0.18em",
              marginBottom: 18,
            }}
          >
            {beat.chapterEra}
          </div>
        )}
        <div
          style={{
            fontFamily: SERIF_FONT,
            fontSize: 64,
            lineHeight: 1.02,
            letterSpacing: "-0.02em",
            color: "#FFFFFF",
            marginBottom: 24,
            textShadow: "0 12px 36px rgba(0,0,0,0.8)",
          }}
        >
          {beat.onScreenTitle || beat.chapterTitle}
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {nodes.map((node, i) => (
            <div
              key={`${node.name}-${i}`}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 14,
                padding: "10px 18px",
                width: "fit-content",
                borderRadius: 10,
                backgroundColor: "rgba(6, 12, 28, 0.58)",
                backdropFilter: "blur(12px)",
                border: i === 0 ? `1px solid ${accentColor}88` : "1px solid rgba(148,163,206,0.2)",
              }}
            >
              <span
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: "50%",
                  backgroundColor: i === 0 ? accentColor : "#38BDF8",
                  boxShadow: `0 0 12px ${i === 0 ? accentColor : "#38BDF8"}`,
                }}
              />
              <span style={{ fontFamily: MONO_FONT, fontWeight: 700, fontSize: 14, letterSpacing: "0.16em", color: "#FFFFFF" }}>
                {node.name}
              </span>
            </div>
          ))}
        </div>
      </div>
    </AbsoluteFill>
  );
};

/**
 * 4. Fern Architectural Off-White Drafting Blueprint Comparison (`motion-split-compare`)
 * Crisp warm paper canvas, 1px hairline jet-black callout frames, top label tabs,
 * animated hand-drawn diagonal strikethrough -> clean swap arrow -> new figure!
 */
const MotionSplitCompareScene: React.FC<{
  beat: DocumentaryBeat;
  accentColor: string;
  beatIndex: number;
}> = ({ beat }) => {
  const frame = useCurrentFrame();
  const data: DocumentaryMotionData = beat.motionData || {};
  const left = data.compareLeft || { label: "BEFORE", value: "28%", percent: 0.28 };
  const right = data.compareRight || { label: "AFTER", value: "72%", percent: 0.72 };

  const enter = interpolate(frame, [0, 22], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: FLOW_EASE,
  });
  const strikeProg = interpolate(frame, [18, 48], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: FLOW_EASE,
  });
  const strikePath = "M 10 92 L 290 12";
  const evolvedStrike = evolvePath(strikeProg, strikePath);
  const heroPhoto = beat.bgImageSrc || "";

  return (
    <FernBlueprintCanvas isVertical={false}>
      {/* Top drafting header */}
      <div
        style={{
          position: "absolute",
          top: 84,
          left: 112,
          right: 112,
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-end",
          borderBottom: "1px solid rgba(17,17,17,0.18)",
          paddingBottom: 22,
          opacity: enter,
        }}
      >
        <div>
          <div style={{ fontFamily: MONO_FONT, fontWeight: 700, fontSize: 13, letterSpacing: "0.24em", color: "#575A54", marginBottom: 8 }}>
            {beat.chapterEra || "COMPARISON BLUEPRINT"} · {beat.chapterTitle.toUpperCase()}
          </div>
          <div style={{ fontFamily: INTER_FONT, fontWeight: 900, fontSize: 56, letterSpacing: "-0.04em", color: "#111111", lineHeight: 1 }}>
            {beat.onScreenTitle || beat.chapterTitle}
          </div>
        </div>
        <div style={{ fontFamily: MONO_FONT, fontSize: 13, color: "#686B65", letterSpacing: "0.14em" }}>
          FIG. 02
        </div>
      </div>

      {/* Center Fern drafting comparison frames */}
      <AbsoluteFill
        style={{
          justifyContent: "center",
          alignItems: "center",
          gap: 54,
          flexDirection: "row",
          paddingTop: 90,
          opacity: enter,
        }}
      >
        {/* Optional physical archival photo cutout framed like Fern's iPhone battery */}
        {heroPhoto && (
          <div style={{ position: "relative", paddingTop: 22 }}>
            <div
              style={{
                position: "absolute",
                top: 0,
                left: "50%",
                transform: "translateX(-50%)",
                padding: "5px 16px",
                border: "1.5px solid #111111",
                backgroundColor: "#EAEBE8",
                fontFamily: MONO_FONT,
                fontWeight: 700,
                fontSize: 13,
                letterSpacing: "0.16em",
                color: "#111111",
              }}
            >
              REFERENCE
            </div>
            <div style={{ border: "1.5px solid #111111", padding: 14, backgroundColor: "rgba(255,255,255,0.5)", boxShadow: "0 24px 48px rgba(0,0,0,0.16)" }}>
              <Img src={resolveAsset(heroPhoto)} style={{ width: 280, height: 340, objectFit: "cover" }} />
            </div>
          </div>
        )}

        {/* Old figure with animated hand-drawn strikethrough */}
        <div style={{ position: "relative", paddingTop: 24 }}>
          <div
            style={{
              position: "absolute",
              top: 0,
              left: "50%",
              transform: "translateX(-50%)",
              padding: "5px 18px",
              border: "1.5px solid #111111",
              backgroundColor: "#EAEBE8",
              fontFamily: MONO_FONT,
              fontWeight: 700,
              fontSize: 14,
              letterSpacing: "0.18em",
              color: "#111111",
              whiteSpace: "nowrap",
            }}
          >
            {left.label}
          </div>
          <div style={{ border: "1.5px solid #111111", padding: "54px 66px", backgroundColor: "rgba(255,255,255,0.4)", position: "relative" }}>
            <div style={{ fontFamily: INTER_FONT, fontWeight: 700, fontSize: 112, letterSpacing: "-0.05em", color: "#555852", lineHeight: 1 }}>
              {left.value}
            </div>
            <svg width="300" height="104" viewBox="0 0 300 104" style={{ position: "absolute", inset: "50% auto auto 50%", transform: "translate(-50%, -50%)", pointerEvents: "none" }}>
              <path
                d={strikePath}
                stroke="#111111"
                strokeWidth={7}
                fill="none"
                strokeLinecap="round"
                strokeDasharray={evolvedStrike.strokeDasharray}
                strokeDashoffset={evolvedStrike.strokeDashoffset}
              />
            </svg>
          </div>
        </div>

        {/* Crisp Swap Arrow */}
        <div style={{ fontFamily: INTER_FONT, fontWeight: 300, fontSize: 72, color: "#111111" }}>→</div>

        {/* New Figure in bold solid ink */}
        <div style={{ position: "relative", paddingTop: 24 }}>
          <div
            style={{
              position: "absolute",
              top: 0,
              left: "50%",
              transform: "translateX(-50%)",
              padding: "5px 18px",
              border: "1.5px solid #111111",
              backgroundColor: "#111111",
              fontFamily: MONO_FONT,
              fontWeight: 700,
              fontSize: 14,
              letterSpacing: "0.18em",
              color: "#FFFFFF",
              whiteSpace: "nowrap",
            }}
          >
            {right.label}
          </div>
          <div style={{ border: "2px solid #111111", padding: "54px 66px", backgroundColor: "#FFFFFF", boxShadow: "0 24px 48px rgba(0,0,0,0.14)" }}>
            <div style={{ fontFamily: INTER_FONT, fontWeight: 900, fontSize: 112, letterSpacing: "-0.05em", color: "#111111", lineHeight: 1 }}>
              {right.value}
            </div>
          </div>
        </div>
      </AbsoluteFill>
    </FernBlueprintCanvas>
  );
};

/**
 * 5. Iman Gadzhi 3D Perspective-Tilted Press & Quote Stage (`motion-kinetic-headlines`)
 */
const MotionKineticHeadlinesScene: React.FC<{
  beat: DocumentaryBeat;
  accentColor: string;
  beatIndex: number;
}> = ({ beat, accentColor }) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const data: DocumentaryMotionData = beat.motionData || {};
  const headline = String(data.highlightPhrase || beat.onScreenTitle || beat.chapterTitle || "");
  const source = String(data.pressSource || beat.citationLabel || "Verified Record");

  const enter = interpolate(frame, [0, 26], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: FLOW_EASE,
  });
  const tiltY = interpolate(frame, [0, Math.max(60, durationInFrames)], [-11, -4], {
    extrapolateRight: "clamp",
  });

  const tickerCard = (text: string, idx: number) => (
    <div
      key={idx}
      style={{
        height: "100%",
        borderRadius: 16,
        padding: "20px 24px",
        background: "linear-gradient(145deg, rgba(16,28,62,0.78), rgba(6,10,24,0.84))",
        border: "1px solid rgba(148,163,206,0.2)",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
      }}
    >
      <span style={{ fontFamily: MONO_FONT, fontSize: 12, letterSpacing: "0.14em", color: accentColor || "#6E6BF5" }}>
        {`RECORD 0${(idx % 6) + 1}`}
      </span>
      <span style={{ fontFamily: INTER_FONT, fontWeight: 700, fontSize: 20, color: "#CBD5E1" }}>
        {text}
      </span>
    </div>
  );
  const tickerItems = [
    source.slice(0, 26),
    String(beat.chapterTitle || "ANALYSIS").slice(0, 26),
    String(beat.chapterEra || "ARCHIVE").slice(0, 26),
    headline.split(/\s+/).slice(0, 4).join(" "),
  ];

  return (
    <AbsoluteFill style={{ backgroundColor: "#040814", overflow: "hidden" }}>
      <ImanStudioBackdrop3D accentColor="#6E6BF5" secondaryColor={accentColor || "#38BDF8"} />
      <Vertical3DTickerWall
        opacity={0.22}
        columnWidth={360}
        itemHeight={132}
        gap={24}
        columns={[
          { durationInSeconds: 20, direction: -1, items: tickerItems.map((t, i) => tickerCard(t, i)) },
          { durationInSeconds: 24, direction: 1, items: [...tickerItems].reverse().map((t, i) => tickerCard(t, i + 2)) },
          { durationInSeconds: 22, direction: -1, items: tickerItems.map((t, i) => tickerCard(t, i + 4)) },
        ]}
      />
      <DimensionalRingCanvas
        accentHex={accentColor || "#6E6BF5"}
        surfaceHex="#141F3E"
        opacity={0.55}
        scale={1.08}
        offsetX={460}
        offsetY={-20}
      />

      <AbsoluteFill style={{ justifyContent: "center", alignItems: "center", padding: "0 160px", zIndex: 20, opacity: enter }}>
        <ImanGlassCard3D
          rotateY={tiltY}
          rotateX={4}
          translateY={interpolate(enter, [0, 1], [40, 0])}
          scale={interpolate(enter, [0, 1], [0.94, 1])}
          padding="58px 72px"
          style={{ maxWidth: 1320, width: "100%" }}
        >
          <div style={{ fontFamily: SERIF_FONT, fontStyle: "italic", fontSize: 30, color: "#94A3CE", marginBottom: 18 }}>
            {source}
          </div>
          <BlurInKineticText
            text={headline}
            delay={4}
            staggerFrames={3}
            fontSize={62}
            fontWeight={800}
            accentColor={accentColor || "#FFAA4C"}
            heroWord={headline.split(/\s+/).find((w) => w.length >= 6) || ""}
          />
          <div style={{ marginTop: 32, paddingTop: 20, borderTop: "1px solid rgba(148,163,206,0.18)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontFamily: MONO_FONT, fontSize: 13, letterSpacing: "0.2em", color: "#94A3CE", textTransform: "uppercase" }}>
              {beat.chapterTitle}
            </span>
            <span style={{ fontFamily: MONO_FONT, fontSize: 13, letterSpacing: "0.18em", color: "#6E6BF5", textTransform: "uppercase" }}>
              {beat.chapterEra || "KEY FINDING"}
            </span>
          </div>
        </ImanGlassCard3D>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

/**
 * 6. Iman Gadzhi 3D Z-Staggered Timeline Fly-Through (`motion-process-flow`)
 */
const MotionProcessFlowScene: React.FC<{
  beat: DocumentaryBeat;
  accentColor: string;
  beatIndex: number;
}> = ({ beat, accentColor }) => {
  const frame = useCurrentFrame();
  const data: DocumentaryMotionData = beat.motionData || {};
  const steps =
    Array.isArray(data.flowSteps) && data.flowSteps.length >= 2
      ? data.flowSteps.slice(0, 3)
      : [
          { step: "01", title: "Origin", detail: "The catalyst that shifted the industry." },
          { step: "02", title: "Momentum", detail: "Scale accelerated beyond expectations." },
          { step: "03", title: "Outcome", detail: "A permanent shift in how power operates." },
        ];

  const enter = interpolate(frame, [0, 26], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: FLOW_EASE,
  });

  return (
    <AbsoluteFill style={{ backgroundColor: "#040814", overflow: "hidden" }}>
      <ImanStudioBackdrop3D accentColor="#6E6BF5" secondaryColor="#38BDF8" />

      <div style={{ position: "absolute", top: 76, left: 96, right: 96, zIndex: 20, opacity: enter }}>
        <div style={{ fontFamily: SERIF_FONT, fontStyle: "italic", fontSize: 26, color: "#94A3CE", marginBottom: 6 }}>
          How It Unfolded
        </div>
        <MixedWeightBloomText topLine="" bottomLine={beat.onScreenTitle || beat.chapterTitle} size={58} />
      </div>

      <AbsoluteFill
        style={{
          justifyContent: "center",
          alignItems: "center",
          flexDirection: "row",
          gap: 38,
          padding: "110px 92px 0",
          zIndex: 22,
        }}
      >
        {steps.map((s, idx) => {
          const cardT = interpolate(frame - idx * 8, [0, 24], [0, 1], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
            easing: FLOW_EASE,
          });
          return (
            <div key={`${s.step}-${idx}`} style={{ flex: 1, opacity: cardT }}>
              <ImanGlassCard3D
                rotateY={idx === 0 ? 10 : idx === 2 ? -10 : 0}
                rotateX={4}
                translateY={interpolate(cardT, [0, 1], [38, idx === 1 ? -18 : 6])}
                padding="38px 34px"
                accentGlow={idx === 1 ? `${accentColor}44` : "rgba(110,107,245,0.24)"}
              >
                <div style={{ fontFamily: MONO_FONT, fontWeight: 700, fontSize: 15, letterSpacing: "0.24em", color: idx === 1 ? (accentColor || "#FFAA4C") : "#6E6BF5", marginBottom: 14 }}>
                  STEP {s.step}
                </div>
                <div style={{ fontFamily: INTER_FONT, fontWeight: 800, fontSize: 34, lineHeight: 1.1, letterSpacing: "-0.03em", color: "#FFFFFF", marginBottom: 14 }}>
                  {s.title}
                </div>
                <div style={{ fontFamily: INTER_FONT, fontWeight: 400, fontSize: 20, lineHeight: 1.48, color: "rgba(218,226,245,0.82)" }}>
                  {s.detail}
                </div>
              </ImanGlassCard3D>
            </div>
          );
        })}
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

export const MotionGraphicsBeatView: React.FC<{
  beat: DocumentaryBeat;
  accentColor: string;
  beatIndex: number;
  visualStyle?: DocumentaryVisualStyle;
  topic?: string;
}> = ({ beat, accentColor, beatIndex, visualStyle, topic = "" }) => {
  if (visualStyle === "vintage-dossier") {
    return <DossierMotionBeatView beat={beat} topic={topic} />;
  }
  const layout = String(beat.layout || "motion-chart");
  const sfxSrc =
    layout === "motion-split-compare"
      ? "audio/paper-flip.mp3"
      : layout === "motion-collage"
        ? "audio/camera-shutter.mp3"
        : "audio/whoosh.mp3";

  let scene: React.ReactNode;
  switch (layout) {
    case "motion-chart":
      scene = <MotionChartScene beat={beat} accentColor={accentColor} beatIndex={beatIndex} />;
      break;
    case "motion-collage":
      scene = <MotionCollageScene beat={beat} accentColor={accentColor} beatIndex={beatIndex} />;
      break;
    case "motion-map-network":
      scene = <MotionMapNetworkScene beat={beat} accentColor={accentColor} beatIndex={beatIndex} />;
      break;
    case "motion-split-compare":
      scene = <MotionSplitCompareScene beat={beat} accentColor={accentColor} beatIndex={beatIndex} />;
      break;
    case "motion-kinetic-headlines":
      scene = <MotionKineticHeadlinesScene beat={beat} accentColor={accentColor} beatIndex={beatIndex} />;
      break;
    case "motion-process-flow":
    default:
      scene = <MotionProcessFlowScene beat={beat} accentColor={accentColor} beatIndex={beatIndex} />;
      break;
  }

  return (
    <AbsoluteFill>
      <Audio src={staticFile(sfxSrc)} volume={0.14} />
      {scene}
    </AbsoluteFill>
  );
};
