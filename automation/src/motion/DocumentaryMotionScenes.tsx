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
import { evolvePath, getLength, getPointAtLength } from "@remotion/paths";
import { Circle, Pie, Star } from "@remotion/shapes";
import { noise2D } from "@remotion/noise";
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
 * Shared atmospheric motion-canvas backdrop with subtle animated blueprint grid
 * and organic noise2D ambient glow drift (fast GPU compositing, zero feTurbulence).
 */
const MotionCanvasBackdrop: React.FC<{
  accentColor: string;
  secondaryColor?: string;
  variant?: "atlas" | "editorial" | "blueprint" | "desk";
  beatIndex: number;
}> = ({ accentColor, secondaryColor = "#38BDF8", variant = "editorial", beatIndex }) => {
  const frame = useCurrentFrame();
  const driftX = noise2D(`bg-x-${beatIndex}`, frame * 0.008, 0.2) * 32;
  const driftY = noise2D(`bg-y-${beatIndex}`, 0.4, frame * 0.008) * 24;

  const baseBg =
    variant === "desk"
      ? "radial-gradient(circle at 52% 46%, #1B1D24 0%, #0D0F14 58%, #06070A 100%)"
      : variant === "atlas"
        ? "radial-gradient(circle at 50% 45%, #0C1B2A 0%, #060D16 62%, #03060B 100%)"
        : variant === "blueprint"
          ? "radial-gradient(circle at 40% 35%, #071929 0%, #040B14 68%, #02050A 100%)"
          : "radial-gradient(circle at 50% 40%, #141926 0%, #080B12 65%, #040508 100%)";

  return (
    <AbsoluteFill style={{ background: baseBg, overflow: "hidden" }}>
      {/* Crisp animated coordinate grid */}
      <AbsoluteFill
        style={{
          opacity: variant === "atlas" ? 0.16 : variant === "blueprint" ? 0.22 : 0.11,
          backgroundImage: `linear-gradient(to right, rgba(255,255,255,0.22) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.22) 1px, transparent 1px)`,
          backgroundSize: variant === "atlas" ? "88px 88px" : "64px 64px",
          transform: `translate(${driftX.toFixed(1)}px, ${driftY.toFixed(1)}px)`,
        }}
      />

      {/* Ambient accent radial orbs */}
      <div
        style={{
          position: "absolute",
          top: -180,
          right: -120,
          width: 780,
          height: 780,
          borderRadius: "50%",
          background: `radial-gradient(circle, ${accentColor}2A 0%, transparent 66%)`,
          transform: `translate(${(-driftX * 0.7).toFixed(1)}px, ${(driftY * 0.7).toFixed(1)}px)`,
        }}
      />
      <div
        style={{
          position: "absolute",
          bottom: -200,
          left: -140,
          width: 680,
          height: 680,
          borderRadius: "50%",
          background: `radial-gradient(circle, ${secondaryColor}22 0%, transparent 65%)`,
          transform: `translate(${(driftX * 0.6).toFixed(1)}px, ${(-driftY * 0.6).toFixed(1)}px)`,
        }}
      />

      {/* Subtle corner film registration marks */}
      <div
        style={{
          position: "absolute",
          top: 34,
          left: 44,
          fontFamily: MONO_FONT,
          fontSize: 12,
          letterSpacing: "0.22em",
          color: "rgba(255,255,255,0.34)",
        }}
      >
        + FIG.{String(beatIndex + 1).padStart(2, "0")}
      </div>
    </AbsoluteFill>
  );
};

/**
 * 1. Animated Spline Curve + Bar Chart Scene (@remotion/paths evolvePath & getPointAtLength)
 */
const MotionChartScene: React.FC<{
  beat: DocumentaryBeat;
  accentColor: string;
  beatIndex: number;
}> = ({ beat, accentColor, beatIndex }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const data: DocumentaryMotionData = beat.motionData || {};
  const points =
    Array.isArray(data.chartPoints) && data.chartPoints.length >= 3
      ? data.chartPoints
      : [
          { label: "EARLY", value: 18, display: "18" },
          { label: "PHASE 2", value: 41, display: "41" },
          { label: "PIVOT", value: 64, display: "64" },
          { label: "PEAK", value: 92, display: "92" },
        ];

  const maxVal = Math.max(1, ...points.map((p) => Number(p.value) || 0));
  const chartW = 1480;
  const chartH = 420;
  const padX = 76;
  const padTop = 36;
  const padBottom = 64;
  const plotW = chartW - padX * 2;
  const plotH = chartH - padTop - padBottom;

  const coords = points.map((p, idx) => {
    const x = padX + (plotW * idx) / Math.max(1, points.length - 1);
    const y = padTop + plotH - (Math.max(0, Number(p.value) || 0) / maxVal) * plotH * 0.9;
    return { x, y, ...p };
  });

  // Smooth cubic bezier path
  let linePath = `M ${coords[0].x} ${coords[0].y}`;
  for (let i = 1; i < coords.length; i++) {
    const prev = coords[i - 1];
    const curr = coords[i];
    const cpX = (prev.x + curr.x) / 2;
    linePath += ` C ${cpX} ${prev.y}, ${cpX} ${curr.y}, ${curr.x} ${curr.y}`;
  }
  const areaPath = `${linePath} L ${coords[coords.length - 1].x} ${padTop + plotH} L ${coords[0].x} ${padTop + plotH} Z`;

  const drawProgress = interpolate(frame, [8, 54], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.bezier(0.22, 1, 0.36, 1),
  });
  const evolved = evolvePath(drawProgress, linePath);
  const pathLen = Math.max(1, getLength(linePath));
  const beaconPt = getPointAtLength(linePath, Math.min(pathLen, Math.max(0, drawProgress * pathLen)));
  const titleEnter = spring({ frame, fps, config: { damping: 20, stiffness: 115 } });
  const highlightStat = beat.statValue || points[points.length - 1]?.display || `${maxVal}`;

  return (
    <AbsoluteFill>
      <MotionCanvasBackdrop accentColor={accentColor} secondaryColor="#38BDF8" variant="blueprint" beatIndex={beatIndex} />

      <AbsoluteFill style={{ padding: "88px 110px 140px", justifyContent: "space-between", zIndex: 20 }}>
        {/* Header + live hero figure */}
        <div
          style={{
            display: "flex",
            alignItems: "flex-end",
            justifyContent: "space-between",
            gap: 40,
            opacity: titleEnter,
            transform: `translateY(${interpolate(titleEnter, [0, 1], [18, 0])}px)`,
          }}
        >
          <div>
            <div
              style={{
                fontFamily: MONO_FONT,
                fontWeight: 700,
                fontSize: 14,
                letterSpacing: "0.24em",
                color: accentColor,
                marginBottom: 10,
                textTransform: "uppercase",
              }}
            >
              {beat.chapterEra || "DATA TRAJECTORY"} · {beat.chapterTitle}
            </div>
            <div
              style={{
                fontFamily: SERIF_FONT,
                fontSize: 60,
                lineHeight: 1.05,
                letterSpacing: "-0.02em",
                color: "#FFFFFF",
                maxWidth: 960,
              }}
            >
              {beat.onScreenTitle || beat.chapterTitle}
            </div>
          </div>

          <div style={{ textAlign: "right" }}>
            <div
              style={{
                fontFamily: INTER_FONT,
                fontWeight: 900,
                fontSize: 84,
                lineHeight: 0.94,
                letterSpacing: "-0.05em",
                color: accentColor,
                textShadow: `0 0 36px ${accentColor}55`,
              }}
            >
              {highlightStat}
            </div>
            <div
              style={{
                marginTop: 6,
                fontFamily: MONO_FONT,
                fontSize: 13,
                letterSpacing: "0.18em",
                color: "rgba(255,255,255,0.68)",
                textTransform: "uppercase",
              }}
            >
              {beat.statLabel || data.chartUnit || "KEY METRIC"}
            </div>
          </div>
        </div>

        {/* Animated Chart Stage */}
        <div style={{ width: "100%", display: "flex", justifyContent: "center" }}>
          <svg width={chartW} height={chartH} viewBox={`0 0 ${chartW} ${chartH}`} style={{ overflow: "visible" }}>
            <defs>
              <linearGradient id={`chartAreaGrad-${beatIndex}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={accentColor} stopOpacity="0.34" />
                <stop offset="100%" stopColor={accentColor} stopOpacity="0.01" />
              </linearGradient>
            </defs>

            {/* Horizontal reference rules */}
            {[0, 0.25, 0.5, 0.75, 1].map((t, idx) => {
              const gy = padTop + plotH * t;
              return (
                <line
                  key={idx}
                  x1={padX}
                  x2={chartW - padX}
                  y1={gy}
                  y2={gy}
                  stroke="rgba(255,255,255,0.12)"
                  strokeWidth={t === 1 ? 2 : 1}
                  strokeDasharray={t === 1 ? undefined : "6 8"}
                />
              );
            })}

            {/* Translucent area fill */}
            <path d={areaPath} fill={`url(#chartAreaGrad-${beatIndex})`} opacity={interpolate(drawProgress, [0.1, 1], [0, 0.92])} />

            {/* Spring-rising bar columns */}
            {coords.map((pt, i) => {
              const barGrow = spring({
                frame: Math.max(0, frame - (8 + i * 7)),
                fps,
                config: { damping: 18, stiffness: 120 },
              });
              const bh = (padTop + plotH - pt.y) * barGrow;
              return (
                <rect
                  key={`bar-${i}`}
                  x={pt.x - 24}
                  y={padTop + plotH - bh}
                  width={48}
                  height={Math.max(0, bh)}
                  rx={6}
                  fill="rgba(255,255,255,0.11)"
                />
              );
            })}

            {/* Glowing animated spline curve */}
            <path
              d={linePath}
              fill="none"
              stroke={accentColor}
              strokeWidth={11}
              strokeLinecap="round"
              opacity={0.22}
              strokeDasharray={evolved.strokeDasharray}
              strokeDashoffset={evolved.strokeDashoffset}
            />
            <path
              d={linePath}
              fill="none"
              stroke={accentColor}
              strokeWidth={5}
              strokeLinecap="round"
              strokeDasharray={evolved.strokeDasharray}
              strokeDashoffset={evolved.strokeDashoffset}
            />

            {/* Data nodes & labels */}
            {coords.map((pt, i) => {
              const nodePop = spring({
                frame: Math.max(0, frame - (16 + i * 9)),
                fps,
                config: { damping: 14, stiffness: 160 },
              });
              return (
                <g key={`pt-${i}`} opacity={nodePop}>
                  <circle cx={pt.x} cy={pt.y} r={10 * nodePop} fill="#070C14" stroke="#FFFFFF" strokeWidth={3.5} />
                  <text
                    x={pt.x}
                    y={pt.y - 22}
                    textAnchor="middle"
                    fill="#FFFFFF"
                    fontFamily={INTER_FONT}
                    fontWeight="800"
                    fontSize="24"
                  >
                    {pt.display || pt.value}
                  </text>
                  <text
                    x={pt.x}
                    y={padTop + plotH + 40}
                    textAnchor="middle"
                    fill="rgba(255,255,255,0.68)"
                    fontFamily={MONO_FONT}
                    fontWeight="700"
                    fontSize="16"
                    letterSpacing="0.1em"
                  >
                    {String(pt.label || "").toUpperCase()}
                  </text>
                </g>
              );
            })}

            {/* Travelling glowing beacon along the spline */}
            {drawProgress > 0.02 && beaconPt && (
              <g transform={`translate(${beaconPt.x}, ${beaconPt.y})`}>
                <circle cx="0" cy="0" r={22} fill={accentColor} opacity={0.26} />
                <circle cx="0" cy="0" r={9} fill="#FFFFFF" />
              </g>
            )}
          </svg>
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

/**
 * 2. Johnny Harris / MagnatesMedia 3D Collage Desk (@remotion/noise + @remotion/paths)
 */
const MotionCollageScene: React.FC<{
  beat: DocumentaryBeat;
  accentColor: string;
  beatIndex: number;
}> = ({ beat, accentColor, beatIndex }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const photos = (beat.motionData?.collagePhotos || [])
    .filter(Boolean)
    .slice(0, 3);
  if (photos.length === 0 && beat.bgImageSrc) photos.push(beat.bgImageSrc);

  // Organic handheld desk micro-drift via @remotion/noise
  const camX = noise2D(`col-x-${beatIndex}`, frame * 0.014, 0.1) * 10;
  const camY = noise2D(`col-y-${beatIndex}`, 0.3, frame * 0.014) * 7;
  const camRot = noise2D(`col-r-${beatIndex}`, frame * 0.01, 0.7) * 0.6;

  const stringPath = "M 320 420 Q 740 240 990 430 T 1560 320";
  const strProg = interpolate(frame, [10, 56], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.out(Easing.cubic),
  });
  const strEvolved = evolvePath(strProg, stringPath);
  const highlightW = interpolate(frame, [14, 42], [0, 100], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.out(Easing.cubic),
  });

  const placements = [
    { left: 108, top: 150, rot: -5, w: 500, h: 350 },
    { left: 680, top: 210, rot: 4, w: 480, h: 330 },
    { left: 1210, top: 130, rot: -3, w: 520, h: 360 },
  ];

  return (
    <AbsoluteFill>
      <MotionCanvasBackdrop accentColor={accentColor} secondaryColor="#F59E0B" variant="desk" beatIndex={beatIndex} />

      <AbsoluteFill
        style={{
          perspective: 1400,
          transform: `translate(${camX.toFixed(2)}px, ${camY.toFixed(2)}px) rotate(${camRot.toFixed(2)}deg)`,
          zIndex: 20,
        }}
      >
        {/* Animated red/accent investigative string connecting pinned artifacts */}
        <svg width="1920" height="1080" style={{ position: "absolute", inset: 0, zIndex: 24, pointerEvents: "none" }}>
          <path
            d={stringPath}
            fill="none"
            stroke={accentColor}
            strokeWidth={4}
            strokeLinecap="round"
            opacity={0.85}
            strokeDasharray={strEvolved.strokeDasharray}
            strokeDashoffset={strEvolved.strokeDashoffset}
          />
        </svg>

        {/* Pinned archival photos slamming in with 3D spring physics */}
        {photos.map((src, i) => {
          const p = placements[i % placements.length];
          const slam = spring({
            frame: Math.max(0, frame - i * 8),
            fps,
            config: { damping: 14, stiffness: 130 },
          });
          const sc = interpolate(slam, [0, 1], [1.28, 1]);
          const rx = interpolate(slam, [0, 1], [22, 2]);
          const ry = interpolate(slam, [0, 1], [i % 2 === 0 ? -18 : 18, i % 2 === 0 ? 4 : -4]);
          return (
            <div
              key={i}
              style={{
                position: "absolute",
                left: p.left,
                top: p.top,
                width: p.w,
                height: p.h,
                padding: 14,
                backgroundColor: "#F6F3EC",
                borderRadius: 6,
                boxShadow: "0 34px 80px rgba(0,0,0,0.78)",
                opacity: slam,
                transform: `scale(${sc.toFixed(3)}) rotateX(${rx.toFixed(1)}deg) rotateY(${ry.toFixed(1)}deg) rotateZ(${p.rot}deg)`,
                zIndex: 20 + i,
              }}
            >
              <Img
                src={resolveAsset(src)}
                style={{ width: "100%", height: "100%", objectFit: "cover", borderRadius: 3 }}
              />
              {/* Top pin dot */}
              <div
                style={{
                  position: "absolute",
                  top: -10,
                  left: "50%",
                  transform: "translateX(-50%)",
                  width: 22,
                  height: 22,
                  borderRadius: "50%",
                  backgroundColor: accentColor,
                  border: "3px solid #FFFFFF",
                  boxShadow: "0 6px 14px rgba(0,0,0,0.6)",
                }}
              />
            </div>
          );
        })}

        {/* Floating editorial title with sweeping highlighter marker */}
        <div
          style={{
            position: "absolute",
            left: 110,
            bottom: 138,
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
              color: "rgba(255,255,255,0.64)",
              marginBottom: 10,
              textTransform: "uppercase",
            }}
          >
            {beat.chapterEra || "EVIDENCE BOARD"} · {beat.chapterTitle}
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
                textShadow: "0 10px 34px rgba(0,0,0,0.92)",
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
 * 3. Vector Atlas & Curved Route Network (@remotion/paths + @remotion/shapes)
 */
const MotionMapNetworkScene: React.FC<{
  beat: DocumentaryBeat;
  accentColor: string;
  beatIndex: number;
}> = ({ beat, accentColor, beatIndex }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const rawNodes = beat.motionData?.mapNodes;
  const nodes =
    Array.isArray(rawNodes) && rawNodes.length >= 2
      ? rawNodes.slice(0, 5)
      : [
          { name: "NEW YORK", x: 510, y: 405, active: true },
          { name: "LONDON", x: 910, y: 345, active: true },
          { name: "TOKYO", x: 1525, y: 430, active: false },
        ];

  const routePaths = [];
  for (let i = 1; i < nodes.length; i++) {
    const a = nodes[i - 1];
    const b = nodes[i];
    const midX = (a.x + b.x) / 2;
    const midY = Math.min(a.y, b.y) - Math.max(85, Math.abs(b.x - a.x) * 0.22);
    routePaths.push(`M ${a.x} ${a.y} Q ${midX} ${midY} ${b.x} ${b.y}`);
  }

  return (
    <AbsoluteFill>
      <MotionCanvasBackdrop accentColor={accentColor} secondaryColor="#22D3EE" variant="atlas" beatIndex={beatIndex} />

      {/* Minimalist stylized vector world landmasses */}
      <svg width="1920" height="1080" viewBox="0 0 1920 1080" style={{ position: "absolute", inset: 0, zIndex: 15 }}>
        <g fill="rgba(148,163,184,0.14)" stroke="rgba(148,163,184,0.28)" strokeWidth={1.5}>
          {/* North America */}
          <path d="M 190 250 L 540 210 L 610 340 L 520 460 L 420 530 L 320 440 L 230 350 Z" />
          {/* South America */}
          <path d="M 480 560 L 610 610 L 650 760 L 550 900 L 490 790 L 460 650 Z" />
          {/* Europe */}
          <path d="M 850 245 L 1060 235 L 1085 370 L 970 420 L 855 390 Z" />
          {/* Africa */}
          <path d="M 865 445 L 1065 445 L 1140 595 L 1030 820 L 945 775 L 870 595 Z" />
          {/* Asia */}
          <path d="M 1090 235 L 1600 220 L 1665 415 L 1465 555 L 1220 515 L 1105 400 Z" />
          {/* Australia */}
          <path d="M 1460 675 L 1650 665 L 1690 790 L 1545 815 L 1465 755 Z" />
        </g>

        {/* Animated curved geodesic arcs with travelling beacons */}
        {routePaths.map((d, idx) => {
          const start = 10 + idx * 18;
          const prog = interpolate(frame, [start, start + 38], [0, 1], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
            easing: Easing.bezier(0.22, 1, 0.36, 1),
          });
          const evolved = evolvePath(prog, d);
          const len = Math.max(1, getLength(d));
          const pt = getPointAtLength(d, Math.min(len, Math.max(0, prog * len)));
          return (
            <g key={idx}>
              <path
                d={d}
                fill="none"
                stroke={accentColor}
                strokeWidth={9}
                opacity={0.22}
                strokeLinecap="round"
                strokeDasharray={evolved.strokeDasharray}
                strokeDashoffset={evolved.strokeDashoffset}
              />
              <path
                d={d}
                fill="none"
                stroke={accentColor}
                strokeWidth={4}
                strokeLinecap="round"
                strokeDasharray={evolved.strokeDasharray}
                strokeDashoffset={evolved.strokeDashoffset}
              />
              {prog > 0.03 && prog < 0.99 && pt && (
                <circle cx={pt.x} cy={pt.y} r={8} fill="#FFFFFF" />
              )}
            </g>
          );
        })}
      </svg>

      {/* Pulsing @remotion/shapes location pins & crisp place tags */}
      {nodes.map((node, i) => {
        const pop = spring({
          frame: Math.max(0, frame - (4 + i * 14)),
          fps,
          config: { damping: 14, stiffness: 150 },
        });
        const pulse = 1 + 0.25 * Math.sin(frame * 0.16 + i);
        return (
          <div
            key={i}
            style={{
              position: "absolute",
              left: node.x,
              top: node.y,
              transform: `translate(-50%, -50%) scale(${pop.toFixed(3)})`,
              zIndex: 25,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
            }}
          >
            <div style={{ position: "relative", width: 44, height: 44, display: "flex", alignItems: "center", justifyContent: "center" }}>
              <div style={{ position: "absolute", opacity: 0.35, transform: `scale(${pulse.toFixed(2)})` }}>
                <Circle radius={20} fill={accentColor} />
              </div>
              {node.active ? (
                <Star points={5} innerRadius={6} outerRadius={13} fill="#FFFFFF" stroke={accentColor} strokeWidth={2} />
              ) : (
                <Circle radius={9} fill="#FFFFFF" stroke={accentColor} strokeWidth={3} />
              )}
            </div>
            <div
              style={{
                marginTop: 4,
                padding: "4px 12px",
                borderRadius: 6,
                backgroundColor: "rgba(5, 10, 18, 0.86)",
                border: `1px solid ${accentColor}88`,
                fontFamily: MONO_FONT,
                fontWeight: 700,
                fontSize: 15,
                letterSpacing: "0.14em",
                color: "#FFFFFF",
                whiteSpace: "nowrap",
              }}
            >
              {node.name}
            </div>
          </div>
        );
      })}

      {/* Editorial Atlas Header */}
      <div style={{ position: "absolute", top: 76, left: 96, zIndex: 30, maxWidth: 960 }}>
        <div
          style={{
            fontFamily: MONO_FONT,
            fontWeight: 700,
            fontSize: 13,
            letterSpacing: "0.26em",
            color: accentColor,
            marginBottom: 8,
            textTransform: "uppercase",
          }}
        >
          {beat.chapterEra || "GLOBAL MAP"} · {nodes.map((n) => n.name).join(" → ")}
        </div>
        <div
          style={{
            fontFamily: SERIF_FONT,
            fontSize: 58,
            lineHeight: 1.06,
            color: "#FFFFFF",
            textShadow: "0 8px 30px rgba(0,0,0,0.88)",
          }}
        >
          {beat.onScreenTitle || beat.chapterTitle}
        </div>
      </div>
    </AbsoluteFill>
  );
};

/**
 * 4. Diagonal Split-Screen Comparison with Animated @remotion/shapes Pie Rings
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
  const slashProgress = interpolate(frame, [0, 22], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.out(Easing.cubic),
  });

  return (
    <AbsoluteFill style={{ backgroundColor: "#06080F", overflow: "hidden" }}>
      <MotionCanvasBackdrop accentColor={accentColor} secondaryColor="#818CF8" variant="editorial" beatIndex={beatIndex} />

      {/* Center dynamic divider */}
      <div
        style={{
          position: "absolute",
          top: 90,
          bottom: 130,
          left: "50%",
          width: 3,
          backgroundColor: accentColor,
          transform: `translateX(-50%) scaleY(${slashProgress.toFixed(3)}) rotate(6deg)`,
          boxShadow: `0 0 28px ${accentColor}99`,
          zIndex: 22,
        }}
      />

      <div
        style={{
          position: "absolute",
          top: 64,
          left: 0,
          right: 0,
          textAlign: "center",
          fontFamily: MONO_FONT,
          fontWeight: 700,
          fontSize: 15,
          letterSpacing: "0.28em",
          color: "rgba(255,255,255,0.68)",
          textTransform: "uppercase",
          zIndex: 28,
        }}
      >
        {beat.onScreenTitle || beat.chapterTitle}
      </div>

      <AbsoluteFill style={{ flexDirection: "row", alignItems: "center", padding: "80px 96px 130px", zIndex: 24 }}>
        {/* Left side */}
        <div
          style={{
            flex: 1,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            opacity: enterL,
            transform: `translateX(${interpolate(enterL, [0, 1], [-48, 0])}px)`,
          }}
        >
          <div style={{ position: "relative", width: 280, height: 280, display: "flex", alignItems: "center", justifyContent: "center" }}>
            <Pie radius={132} progress={1} fill="rgba(255,255,255,0.08)" />
            <div style={{ position: "absolute" }}>
              <Pie radius={132} progress={Math.max(0.05, Math.min(1, left.percent * enterL))} fill="rgba(148,163,184,0.72)" />
            </div>
            <div
              style={{
                position: "absolute",
                width: 196,
                height: 196,
                borderRadius: "50%",
                backgroundColor: "#0A0E17",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontFamily: INTER_FONT,
                fontWeight: 900,
                fontSize: left.value.length > 5 ? 42 : 56,
                color: "#FFFFFF",
              }}
            >
              {left.value}
            </div>
          </div>
          <div
            style={{
              marginTop: 28,
              fontFamily: INTER_FONT,
              fontWeight: 800,
              fontSize: 34,
              letterSpacing: "-0.02em",
              color: "rgba(255,255,255,0.82)",
            }}
          >
            {left.label}
          </div>
        </div>

        {/* Right side */}
        <div
          style={{
            flex: 1,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            opacity: enterR,
            transform: `translateX(${interpolate(enterR, [0, 1], [48, 0])}px)`,
          }}
        >
          <div style={{ position: "relative", width: 280, height: 280, display: "flex", alignItems: "center", justifyContent: "center" }}>
            <Pie radius={132} progress={1} fill="rgba(255,255,255,0.08)" />
            <div style={{ position: "absolute" }}>
              <Pie radius={132} progress={Math.max(0.05, Math.min(1, right.percent * enterR))} fill={accentColor} />
            </div>
            <div
              style={{
                position: "absolute",
                width: 196,
                height: 196,
                borderRadius: "50%",
                backgroundColor: "#0A0E17",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontFamily: INTER_FONT,
                fontWeight: 900,
                fontSize: right.value.length > 5 ? 42 : 56,
                color: accentColor,
              }}
            >
              {right.value}
            </div>
          </div>
          <div
            style={{
              marginTop: 28,
              fontFamily: INTER_FONT,
              fontWeight: 800,
              fontSize: 34,
              letterSpacing: "-0.02em",
              color: "#FFFFFF",
            }}
          >
            {right.label}
          </div>
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

/**
 * 5. Vox-Style Kinetic Press Clipping & Marker Highlight Scene
 */
const MotionKineticHeadlinesScene: React.FC<{
  beat: DocumentaryBeat;
  accentColor: string;
  beatIndex: number;
}> = ({ beat, accentColor, beatIndex }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const cardEnter = spring({ frame, fps, config: { damping: 16, stiffness: 115 } });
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
    <AbsoluteFill>
      <MotionCanvasBackdrop accentColor={accentColor} secondaryColor="#FACC15" variant="desk" beatIndex={beatIndex} />

      <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", padding: "60px 140px 130px", zIndex: 25 }}>
        <div
          style={{
            width: "100%",
            maxWidth: 1320,
            padding: "56px 72px",
            borderRadius: 10,
            backgroundColor: "#F8F6F0",
            color: "#0D1117",
            boxShadow: "0 40px 96px rgba(0,0,0,0.82)",
            opacity: cardEnter,
            transform: `perspective(1200px) rotateX(${interpolate(cardEnter, [0, 1], [14, 1.5])}deg) rotateZ(${beatIndex % 2 === 0 ? -1.4 : 1.4}deg) scale(${interpolate(cardEnter, [0, 1], [0.92, 1])})`,
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              borderBottom: "2px solid #0D1117",
              paddingBottom: 14,
              marginBottom: 28,
            }}
          >
            <span
              style={{
                fontFamily: MONO_FONT,
                fontWeight: 800,
                fontSize: 15,
                letterSpacing: "0.2em",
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
                color: "#4B5563",
              }}
            >
              {beat.chapterEra || "KEY RECORD"}
            </span>
          </div>

          <div style={{ position: "relative" }}>
            <div
              style={{
                position: "relative",
                fontFamily: SERIF_FONT,
                fontSize: headline.length > 72 ? 50 : 64,
                lineHeight: 1.15,
                color: "#0D1117",
              }}
            >
              <span
                style={{
                  backgroundImage: `linear-gradient(120deg, ${accentColor}66 0%, ${accentColor}88 100%)`,
                  backgroundRepeat: "no-repeat",
                  backgroundSize: `${highlightPct.toFixed(1)}% 82%`,
                  backgroundPosition: "0 85%",
                  padding: "2px 6px",
                  borderRadius: 4,
                }}
              >
                {headline}
              </span>
            </div>

            <svg width="720" height="28" viewBox="0 0 720 28" style={{ marginTop: 18 }}>
              <path
                d={underlinePath}
                fill="none"
                stroke={accentColor}
                strokeWidth={6}
                strokeLinecap="round"
                strokeDasharray={evolvedLine.strokeDasharray}
                strokeDashoffset={evolvedLine.strokeDashoffset}
              />
            </svg>
          </div>
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

/**
 * 6. Connected Process / Explainer Flow Diagram (@remotion/paths bezier arrows)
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
    <AbsoluteFill>
      <MotionCanvasBackdrop accentColor={accentColor} secondaryColor="#38BDF8" variant="blueprint" beatIndex={beatIndex} />

      <AbsoluteFill style={{ padding: "88px 110px 140px", justifyContent: "center", gap: 60, zIndex: 24 }}>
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
                    padding: "30px 28px",
                    borderRadius: 14,
                    backgroundColor: "rgba(10, 16, 28, 0.86)",
                    border: `1.5px solid ${idx === steps.length - 1 ? accentColor : "rgba(255,255,255,0.16)"}`,
                    boxShadow: "0 24px 64px rgba(0,0,0,0.58)",
                    opacity: cardPop,
                    transform: `translateY(${interpolate(cardPop, [0, 1], [32, 0])}px) scale(${interpolate(cardPop, [0, 1], [0.94, 1])})`,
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
                          color: "rgba(255,255,255,0.72)",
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
      return <MotionMapNetworkScene beat={beat} accentColor={safeAccent} beatIndex={beatIndex} />;
    case "motion-split-compare":
      return <MotionSplitCompareScene beat={beat} accentColor={safeAccent} beatIndex={beatIndex} />;
    case "motion-kinetic-headlines":
      return <MotionKineticHeadlinesScene beat={beat} accentColor={safeAccent} beatIndex={beatIndex} />;
    case "motion-process-flow":
    default:
      return <MotionProcessFlowScene beat={beat} accentColor={safeAccent} beatIndex={beatIndex} />;
  }
};
