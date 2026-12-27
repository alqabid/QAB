import React from "react";
import {
  AbsoluteFill,
  Easing,
  Img,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { evolvePath } from "@remotion/paths";
import { Pie } from "@remotion/shapes";
import { noise2D } from "@remotion/noise";
import {
  ThreeDDataTowersBackdrop,
  ThreeDGlobeBackdrop,
  ThreeDStudioMonolithBackdrop,
} from "./ThreeDStage";
import type {
  DocumentaryBeat,
  DocumentaryBeatLayout,
  DocumentaryMotionData,
  DocumentaryVisualStyle,
} from "../types";

const INTER_FONT = "Inter, -apple-system, BlinkMacSystemFont, sans-serif";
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
 * 1. Real 3D Data Towers + Glowing 3D Spline Tube Scene (Three.js PBR + glassmorphic HUD)
 */
const MotionChartScene: React.FC<{
  beat: DocumentaryBeat;
  accentColor: string;
  beatIndex: number;
}> = ({ beat, accentColor }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const data: DocumentaryMotionData = beat.motionData || {};
  const points =
    Array.isArray(data.chartPoints) && data.chartPoints.length >= 3
      ? data.chartPoints
      : [
          { label: "2020", value: 18, display: "18" },
          { label: "2022", value: 42, display: "42" },
          { label: "2024", value: 68, display: "68" },
          { label: "2026", value: 96, display: "96" },
        ];

  const titleEnter = spring({ frame, fps, config: { damping: 20, stiffness: 110 } });
  const highlightStat = beat.statValue || points[points.length - 1]?.display || "";

  return (
    <AbsoluteFill style={{ backgroundColor: "#040812", overflow: "hidden" }}>
      {/* Real PBR-Lit Three.js 3D Skyscraper Data Towers & Glowing Spline Tube */}
      <ThreeDDataTowersBackdrop points={points} accentColor={accentColor} />

      {/* Subtle directional vignette for crystal-clear typography */}
      <AbsoluteFill
        style={{
          background:
            "linear-gradient(180deg, rgba(4,8,18,0.74) 0%, rgba(4,8,18,0.06) 36%, rgba(4,8,18,0.06) 66%, rgba(4,8,18,0.82) 100%)",
          pointerEvents: "none",
          zIndex: 12,
        }}
      />

      {/* Top Glassmorphic Header & Live Hero Stat */}
      <div
        style={{
          position: "absolute",
          top: 66,
          left: 88,
          right: 88,
          display: "flex",
          alignItems: "flex-start",
          justifyContent: "space-between",
          gap: 36,
          opacity: titleEnter,
          transform: `translateY(${interpolate(titleEnter, [0, 1], [16, 0])}px)`,
          zIndex: 20,
        }}
      >
        <div
          style={{
            padding: "20px 28px",
            borderRadius: 16,
            backgroundColor: "rgba(6, 12, 24, 0.52)",
            backdropFilter: "blur(14px)",
            border: "1px solid rgba(255,255,255,0.14)",
            boxShadow: "0 20px 50px rgba(0,0,0,0.45)",
            maxWidth: 980,
          }}
        >
          <div
            style={{
              fontFamily: MONO_FONT,
              fontWeight: 700,
              fontSize: 13,
              letterSpacing: "0.24em",
              color: accentColor,
              marginBottom: 8,
              textTransform: "uppercase",
            }}
          >
            {beat.chapterEra || "3D DATA VIEW"} · {beat.chapterTitle}
          </div>
          <div
            style={{
              fontFamily: SERIF_FONT,
              fontSize: 56,
              lineHeight: 1.04,
              letterSpacing: "-0.02em",
              color: "#FFFFFF",
              textShadow: "0 6px 24px rgba(0,0,0,0.65)",
            }}
          >
            {beat.onScreenTitle || beat.chapterTitle}
          </div>
        </div>

        {highlightStat && (
          <div
            style={{
              padding: "20px 30px",
              borderRadius: 16,
              backgroundColor: "rgba(6, 12, 24, 0.58)",
              backdropFilter: "blur(14px)",
              border: `1px solid ${accentColor}66`,
              boxShadow: `0 20px 54px rgba(0,0,0,0.5), 0 0 36px ${accentColor}22`,
              textAlign: "right",
            }}
          >
            <div
              style={{
                fontFamily: INTER_FONT,
                fontWeight: 900,
                fontSize: 78,
                lineHeight: 0.92,
                letterSpacing: "-0.05em",
                color: accentColor,
                textShadow: `0 0 34px ${accentColor}66`,
              }}
            >
              {highlightStat}
            </div>
            <div
              style={{
                marginTop: 8,
                fontFamily: MONO_FONT,
                fontSize: 13,
                fontWeight: 700,
                letterSpacing: "0.18em",
                color: "rgba(255,255,255,0.78)",
                textTransform: "uppercase",
              }}
            >
              {beat.statLabel || data.chartUnit || "KEY METRIC"}
            </div>
          </div>
        )}
      </div>

      {/* Bottom Data Legend Pills */}
      <div
        style={{
          position: "absolute",
          bottom: 122,
          left: 88,
          right: 88,
          display: "flex",
          justifyContent: "center",
          gap: 18,
          zIndex: 20,
        }}
      >
        {points.slice(0, 5).map((pt, i) => {
          const pop = spring({
            frame: Math.max(0, frame - (10 + i * 7)),
            fps,
            config: { damping: 16, stiffness: 130 },
          });
          const isLast = i === points.slice(0, 5).length - 1;
          return (
            <div
              key={i}
              style={{
                padding: "10px 22px",
                borderRadius: 999,
                backgroundColor: isLast ? `${accentColor}24` : "rgba(6, 12, 24, 0.62)",
                backdropFilter: "blur(10px)",
                border: `1px solid ${isLast ? accentColor : "rgba(255,255,255,0.16)"}`,
                display: "flex",
                alignItems: "center",
                gap: 12,
                opacity: pop,
                transform: `translateY(${interpolate(pop, [0, 1], [14, 0])}px)`,
              }}
            >
              <span
                style={{
                  fontFamily: MONO_FONT,
                  fontWeight: 700,
                  fontSize: 13,
                  letterSpacing: "0.12em",
                  color: isLast ? accentColor : "rgba(255,255,255,0.68)",
                }}
              >
                {String(pt.label || "").toUpperCase()}
              </span>
              <span
                style={{
                  fontFamily: INTER_FONT,
                  fontWeight: 800,
                  fontSize: 20,
                  color: "#FFFFFF",
                }}
              >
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
 * 2. Real 3D Spinning Holographic Globe + Curved 3D Network Arcs (`motion-map-network`)
 */
const MotionMapNetworkScene: React.FC<{
  beat: DocumentaryBeat;
  accentColor: string;
}> = ({ beat, accentColor }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const rawNodes = beat.motionData?.mapNodes;
  const nodes =
    Array.isArray(rawNodes) && rawNodes.length >= 2
      ? rawNodes.slice(0, 5)
      : [
          { name: "NEW YORK", x: 0, y: 0, active: true },
          { name: "LONDON", x: 0, y: 0, active: true },
          { name: "TOKYO", x: 0, y: 0, active: false },
        ];
  const enter = spring({ frame, fps, config: { damping: 18, stiffness: 105 } });

  return (
    <AbsoluteFill style={{ backgroundColor: "#03060E", overflow: "hidden" }}>
      {/* Genuine Three.js 3D Holographic Earth with 3D Tubes & Orbiting Telemetry Rings */}
      <ThreeDGlobeBackdrop accentColor={accentColor} nodeCount={nodes.length} />

      <AbsoluteFill
        style={{
          background:
            "linear-gradient(90deg, rgba(3,6,14,0.86) 0%, rgba(3,6,14,0.34) 44%, rgba(3,6,14,0.02) 78%)",
          pointerEvents: "none",
          zIndex: 12,
        }}
      />

      {/* Left Floating Glassmorphic Atlas Panel */}
      <div
        style={{
          position: "absolute",
          left: 88,
          top: "50%",
          transform: `translateY(-52%) translateX(${interpolate(enter, [0, 1], [-28, 0])}px)`,
          opacity: enter,
          maxWidth: 620,
          zIndex: 22,
        }}
      >
        <div
          style={{
            fontFamily: MONO_FONT,
            fontWeight: 700,
            fontSize: 13,
            letterSpacing: "0.26em",
            color: accentColor,
            marginBottom: 12,
            textTransform: "uppercase",
          }}
        >
          {beat.chapterEra || "GLOBAL NETWORK"} · 3D ATLAS
        </div>
        <div
          style={{
            fontFamily: SERIF_FONT,
            fontSize: 64,
            lineHeight: 1.05,
            color: "#FFFFFF",
            marginBottom: 28,
            textShadow: "0 10px 36px rgba(0,0,0,0.88)",
          }}
        >
          {beat.onScreenTitle || beat.chapterTitle}
        </div>

        {/* Connected Route Legend Chips */}
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {nodes.map((node, i) => {
            const p = spring({
              frame: Math.max(0, frame - (8 + i * 9)),
              fps,
              config: { damping: 16, stiffness: 125 },
            });
            return (
              <div
                key={i}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 14,
                  alignSelf: "flex-start",
                  padding: "10px 20px",
                  borderRadius: 12,
                  backgroundColor: "rgba(6, 12, 24, 0.62)",
                  backdropFilter: "blur(12px)",
                  border: `1px solid ${i === 0 ? accentColor : "rgba(56,189,248,0.42)"}`,
                  opacity: p,
                  transform: `translateX(${interpolate(p, [0, 1], [-18, 0])}px)`,
                }}
              >
                <span
                  style={{
                    width: 10,
                    height: 10,
                    borderRadius: "50%",
                    backgroundColor: i === 0 ? accentColor : "#38BDF8",
                    boxShadow: `0 0 12px ${i === 0 ? accentColor : "#38BDF8"}`,
                  }}
                />
                <span
                  style={{
                    fontFamily: MONO_FONT,
                    fontWeight: 700,
                    fontSize: 16,
                    letterSpacing: "0.14em",
                    color: "#FFFFFF",
                  }}
                >
                  {node.name}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </AbsoluteFill>
  );
};

/**
 * 3. Modern 3D Collage Desk over Three.js Glass & Chrome Studio Monolith
 */
const MotionCollageScene: React.FC<{
  beat: DocumentaryBeat;
  accentColor: string;
  beatIndex: number;
}> = ({ beat, accentColor, beatIndex }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const photos = (beat.motionData?.collagePhotos || []).filter(Boolean).slice(0, 3);
  if (photos.length === 0 && beat.bgImageSrc) photos.push(beat.bgImageSrc);

  const camX = noise2D(`col3d-x-${beatIndex}`, frame * 0.014, 0.1) * 9;
  const camY = noise2D(`col3d-y-${beatIndex}`, 0.3, frame * 0.014) * 6;
  const highlightW = interpolate(frame, [14, 42], [0, 100], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.out(Easing.cubic),
  });
  const placements = [
    { left: 108, top: 140, rot: -5, w: 500, h: 350 },
    { left: 685, top: 200, rot: 4, w: 480, h: 330 },
    { left: 1210, top: 126, rot: -3, w: 520, h: 360 },
  ];

  return (
    <AbsoluteFill style={{ backgroundColor: "#05070E", overflow: "hidden" }}>
      <ThreeDStudioMonolithBackdrop accentColor={accentColor} secondaryColor="#38BDF8" beatIndex={beatIndex} />

      <AbsoluteFill
        style={{
          perspective: 1400,
          transform: `translate(${camX.toFixed(2)}px, ${camY.toFixed(2)}px)`,
          zIndex: 20,
        }}
      >
        {photos.map((src, i) => {
          const p = placements[i % placements.length];
          const slam = spring({
            frame: Math.max(0, frame - i * 8),
            fps,
            config: { damping: 14, stiffness: 130 },
          });
          const sc = interpolate(slam, [0, 1], [1.22, 1]);
          const rx = interpolate(slam, [0, 1], [20, 3]);
          const ry = interpolate(slam, [0, 1], [i % 2 === 0 ? -16 : 16, i % 2 === 0 ? 5 : -5]);
          return (
            <div
              key={i}
              style={{
                position: "absolute",
                left: p.left,
                top: p.top,
                width: p.w,
                height: p.h,
                padding: 10,
                backgroundColor: "rgba(255, 255, 255, 0.92)",
                borderRadius: 10,
                boxShadow: `0 38px 90px rgba(0,0,0,0.82), 0 0 28px ${accentColor}22`,
                opacity: slam,
                transform: `scale(${sc.toFixed(3)}) rotateX(${rx.toFixed(1)}deg) rotateY(${ry.toFixed(1)}deg) rotateZ(${p.rot}deg)`,
                zIndex: 20 + i,
              }}
            >
              <Img
                src={resolveAsset(src)}
                style={{ width: "100%", height: "100%", objectFit: "cover", borderRadius: 6 }}
              />
            </div>
          );
        })}

        <div
          style={{
            position: "absolute",
            left: 100,
            bottom: 136,
            maxWidth: 1340,
            zIndex: 30,
          }}
        >
          <div
            style={{
              fontFamily: MONO_FONT,
              fontWeight: 700,
              fontSize: 13,
              letterSpacing: "0.26em",
              color: accentColor,
              marginBottom: 10,
              textTransform: "uppercase",
            }}
          >
            {beat.chapterEra || "ARCHIVE"} · {beat.chapterTitle}
          </div>
          <div style={{ position: "relative", display: "inline-block" }}>
            <div
              style={{
                position: "absolute",
                left: -8,
                bottom: 4,
                height: 24,
                width: `${highlightW.toFixed(1)}%`,
                backgroundColor: accentColor,
                opacity: 0.42,
                borderRadius: 4,
                zIndex: 0,
              }}
            />
            <span
              style={{
                position: "relative",
                fontFamily: SERIF_FONT,
                fontSize: 64,
                lineHeight: 1.08,
                color: "#FFFFFF",
                textShadow: "0 10px 36px rgba(0,0,0,0.92)",
                zIndex: 1,
              }}
            >
              {beat.onScreenTitle || beat.chapterTitle}
            </span>
          </div>
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

/**
 * 4. Glassmorphic 3D Split-Screen Comparison over Three.js Studio Monolith
 */
const MotionSplitCompareScene: React.FC<{
  beat: DocumentaryBeat;
  accentColor: string;
  beatIndex: number;
}> = ({ beat, accentColor, beatIndex }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const left = beat.motionData?.compareLeft || { label: "BEFORE", value: "24%", percent: 0.24 };
  const right = beat.motionData?.compareRight || { label: "AFTER", value: "76%", percent: 0.76 };
  const enterL = spring({ frame, fps, config: { damping: 18, stiffness: 110 } });
  const enterR = spring({ frame: Math.max(0, frame - 8), fps, config: { damping: 18, stiffness: 110 } });

  return (
    <AbsoluteFill style={{ backgroundColor: "#05070E", overflow: "hidden" }}>
      <ThreeDStudioMonolithBackdrop accentColor={accentColor} secondaryColor="#818CF8" beatIndex={beatIndex} />

      <div
        style={{
          position: "absolute",
          top: 66,
          left: 0,
          right: 0,
          textAlign: "center",
          fontFamily: MONO_FONT,
          fontWeight: 700,
          fontSize: 15,
          letterSpacing: "0.28em",
          color: "rgba(255,255,255,0.78)",
          textTransform: "uppercase",
          zIndex: 28,
        }}
      >
        {beat.onScreenTitle || beat.chapterTitle}
      </div>

      <AbsoluteFill style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 68, padding: "80px 120px 130px", zIndex: 24 }}>
        {[
          { item: left, enter: enterL, color: "#38BDF8", tilt: 5 },
          { item: right, enter: enterR, color: accentColor, tilt: -5 },
        ].map(({ item, enter, color, tilt }, idx) => (
          <div
            key={idx}
            style={{
              flex: 1,
              maxWidth: 620,
              padding: "46px 40px",
              borderRadius: 24,
              backgroundColor: "rgba(8, 13, 25, 0.62)",
              backdropFilter: "blur(18px)",
              border: `1.5px solid ${idx === 1 ? accentColor + "88" : "rgba(255,255,255,0.16)"}`,
              boxShadow: "0 30px 76px rgba(0,0,0,0.62)",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              opacity: enter,
              transform: `perspective(1200px) rotateY(${tilt}deg) translateY(${interpolate(enter, [0, 1], [34, 0])}px)`,
            }}
          >
            <div style={{ position: "relative", width: 250, height: 250, display: "flex", alignItems: "center", justifyContent: "center" }}>
              <Pie radius={120} progress={1} fill="rgba(255,255,255,0.08)" />
              <div style={{ position: "absolute" }}>
                <Pie radius={120} progress={Math.max(0.05, Math.min(1, item.percent * enter))} fill={color} />
              </div>
              <div
                style={{
                  position: "absolute",
                  width: 176,
                  height: 176,
                  borderRadius: "50%",
                  backgroundColor: "#080D19",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontFamily: INTER_FONT,
                  fontWeight: 900,
                  fontSize: item.value.length > 5 ? 38 : 52,
                  color,
                }}
              >
                {item.value}
              </div>
            </div>
            <div
              style={{
                marginTop: 28,
                fontFamily: INTER_FONT,
                fontWeight: 800,
                fontSize: 32,
                letterSpacing: "-0.02em",
                color: "#FFFFFF",
              }}
            >
              {item.label}
            </div>
          </div>
        ))}
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

/**
 * 5. Floating Glassmorphic 3D Editorial Headline Card over Three.js Studio Monolith
 */
const MotionKineticHeadlinesScene: React.FC<{
  beat: DocumentaryBeat;
  accentColor: string;
  beatIndex: number;
}> = ({ beat, accentColor, beatIndex }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const cardEnter = spring({ frame, fps, config: { damping: 16, stiffness: 110 } });
  const highlightPct = interpolate(frame, [16, 48], [0, 100], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.bezier(0.22, 1, 0.36, 1),
  });
  const underlinePath = "M 0 18 Q 340 4 720 16";
  const evolvedLine = evolvePath(
    interpolate(frame, [20, 50], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }),
    underlinePath
  );
  const headline =
    beat.motionData?.highlightPhrase || beat.highlightText || beat.onScreenTitle || beat.chapterTitle;
  const pressSource = beat.motionData?.pressSource || beat.citationLabel || "ARCHIVE REPORT";

  return (
    <AbsoluteFill style={{ backgroundColor: "#05070E", overflow: "hidden" }}>
      <ThreeDStudioMonolithBackdrop accentColor={accentColor} secondaryColor="#FACC15" beatIndex={beatIndex} />

      <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", padding: "60px 140px 130px", zIndex: 25 }}>
        <div
          style={{
            width: "100%",
            maxWidth: 1300,
            padding: "56px 72px",
            borderRadius: 22,
            backgroundColor: "rgba(9, 13, 24, 0.68)",
            backdropFilter: "blur(20px)",
            border: "1.5px solid rgba(255,255,255,0.18)",
            boxShadow: `0 40px 100px rgba(0,0,0,0.78), 0 0 48px ${accentColor}1E`,
            opacity: cardEnter,
            transform: `perspective(1200px) rotateX(${interpolate(cardEnter, [0, 1], [14, 1.5])}deg) rotateY(${beatIndex % 2 === 0 ? -3 : 3}deg) scale(${interpolate(cardEnter, [0, 1], [0.92, 1])})`,
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              borderBottom: `1px solid ${accentColor}66`,
              paddingBottom: 14,
              marginBottom: 28,
            }}
          >
            <span
              style={{
                fontFamily: MONO_FONT,
                fontWeight: 800,
                fontSize: 15,
                letterSpacing: "0.22em",
                color: accentColor,
                textTransform: "uppercase",
              }}
            >
              {pressSource}
            </span>
            <span
              style={{
                fontFamily: MONO_FONT,
                fontWeight: 700,
                fontSize: 14,
                letterSpacing: "0.14em",
                color: "rgba(255,255,255,0.62)",
              }}
            >
              {beat.chapterEra || "KEY RECORD"}
            </span>
          </div>

          <div
            style={{
              fontFamily: SERIF_FONT,
              fontSize: headline.length > 72 ? 50 : 64,
              lineHeight: 1.15,
              color: "#FFFFFF",
            }}
          >
            <span
              style={{
                backgroundImage: `linear-gradient(120deg, ${accentColor}44 0%, ${accentColor}66 100%)`,
                backgroundRepeat: "no-repeat",
                backgroundSize: `${highlightPct.toFixed(1)}% 78%`,
                backgroundPosition: "0 86%",
                padding: "2px 8px",
                borderRadius: 6,
              }}
            >
              {headline}
            </span>
          </div>

          <svg width="720" height="28" viewBox="0 0 720 28" style={{ marginTop: 22 }}>
            <path
              d={underlinePath}
              fill="none"
              stroke={accentColor}
              strokeWidth={5}
              strokeLinecap="round"
              strokeDasharray={evolvedLine.strokeDasharray}
              strokeDashoffset={evolvedLine.strokeDashoffset}
            />
          </svg>
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

/**
 * 6. Floating 3D Glassmorphic Process Flow over Three.js Studio Monolith
 */
const MotionProcessFlowScene: React.FC<{
  beat: DocumentaryBeat;
  accentColor: string;
  beatIndex: number;
}> = ({ beat, accentColor, beatIndex }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const rawSteps = beat.motionData?.flowSteps;
  const steps =
    Array.isArray(rawSteps) && rawSteps.length >= 2
      ? rawSteps.slice(0, 4)
      : [
          { step: "01", title: "The Trigger", detail: "Initial turning point." },
          { step: "02", title: "The Escalation", detail: "Momentum builds rapidly." },
          { step: "03", title: "The Impact", detail: "Reshapes the outcome." },
        ];

  return (
    <AbsoluteFill style={{ backgroundColor: "#05070E", overflow: "hidden" }}>
      <ThreeDStudioMonolithBackdrop accentColor={accentColor} secondaryColor="#38BDF8" beatIndex={beatIndex} />

      <AbsoluteFill style={{ padding: "88px 110px 140px", justifyContent: "center", gap: 56, zIndex: 24 }}>
        <div>
          <div
            style={{
              fontFamily: MONO_FONT,
              fontWeight: 700,
              fontSize: 14,
              letterSpacing: "0.26em",
              color: accentColor,
              marginBottom: 10,
              textTransform: "uppercase",
            }}
          >
            HOW IT WORKED · {beat.chapterTitle}
          </div>
          <div
            style={{
              fontFamily: SERIF_FONT,
              fontSize: 60,
              lineHeight: 1.06,
              color: "#FFFFFF",
              textShadow: "0 6px 26px rgba(0,0,0,0.7)",
            }}
          >
            {beat.onScreenTitle || beat.chapterTitle}
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 22 }}>
          {steps.map((s, idx) => {
            const cardPop = spring({
              frame: Math.max(0, frame - idx * 14),
              fps,
              config: { damping: 16, stiffness: 130 },
            });
            const arrowProg = interpolate(frame, [idx * 14 + 8, idx * 14 + 28], [0, 1], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
              easing: Easing.out(Easing.cubic),
            });
            const arrowPath = "M 0 24 C 24 8, 48 40, 76 24";
            const evolvedArrow = evolvePath(arrowProg, arrowPath);

            return (
              <React.Fragment key={idx}>
                <div
                  style={{
                    flex: 1,
                    minHeight: 280,
                    padding: "32px 28px",
                    borderRadius: 20,
                    backgroundColor: "rgba(8, 13, 25, 0.62)",
                    backdropFilter: "blur(16px)",
                    border: `1.5px solid ${idx === steps.length - 1 ? accentColor : "rgba(255,255,255,0.16)"}`,
                    boxShadow: "0 28px 70px rgba(0,0,0,0.62)",
                    opacity: cardPop,
                    transform: `perspective(1000px) translateY(${interpolate(cardPop, [0, 1], [36, 0])}px) rotateX(${interpolate(cardPop, [0, 1], [12, 0])}deg)`,
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "space-between",
                  }}
                >
                  <div
                    style={{
                      fontFamily: MONO_FONT,
                      fontWeight: 800,
                      fontSize: 42,
                      color: accentColor,
                      lineHeight: 1,
                    }}
                  >
                    {s.step || String(idx + 1).padStart(2, "0")}
                  </div>
                  <div>
                    <div
                      style={{
                        fontFamily: INTER_FONT,
                        fontWeight: 800,
                        fontSize: 28,
                        lineHeight: 1.18,
                        color: "#FFFFFF",
                        marginBottom: 10,
                      }}
                    >
                      {s.title}
                    </div>
                    {s.detail && (
                      <div
                        style={{
                          fontFamily: INTER_FONT,
                          fontWeight: 500,
                          fontSize: 19,
                          lineHeight: 1.38,
                          color: "rgba(255,255,255,0.78)",
                        }}
                      >
                        {s.detail}
                      </div>
                    )}
                  </div>
                </div>

                {idx < steps.length - 1 && (
                  <svg width="78" height="48" viewBox="0 0 78 48" style={{ flexShrink: 0 }}>
                    <path
                      d={arrowPath}
                      fill="none"
                      stroke={accentColor}
                      strokeWidth={4}
                      strokeLinecap="round"
                      strokeDasharray={evolvedArrow.strokeDasharray}
                      strokeDashoffset={evolvedArrow.strokeDashoffset}
                    />
                    {arrowProg > 0.8 && (
                      <polygon points="66,14 78,24 66,34" fill={accentColor} />
                    )}
                  </svg>
                )}
              </React.Fragment>
            );
          })}
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

export const MotionGraphicsBeatView: React.FC<{
  beat: DocumentaryBeat;
  beatIndex: number;
  accentColor: string;
  visualStyle?: DocumentaryVisualStyle;
}> = ({ beat, beatIndex, accentColor }) => {
  const safeAccent = accentColor || "#FACC15";
  switch (beat.layout) {
    case "motion-chart":
      return <MotionChartScene beat={beat} accentColor={safeAccent} beatIndex={beatIndex} />;
    case "motion-collage":
      return <MotionCollageScene beat={beat} accentColor={safeAccent} beatIndex={beatIndex} />;
    case "motion-map-network":
      return <MotionMapNetworkScene beat={beat} accentColor={safeAccent} />;
    case "motion-split-compare":
      return <MotionSplitCompareScene beat={beat} accentColor={safeAccent} beatIndex={beatIndex} />;
    case "motion-kinetic-headlines":
      return <MotionKineticHeadlinesScene beat={beat} accentColor={safeAccent} beatIndex={beatIndex} />;
    case "motion-process-flow":
    default:
      return <MotionProcessFlowScene beat={beat} accentColor={safeAccent} beatIndex={beatIndex} />;
  }
};
