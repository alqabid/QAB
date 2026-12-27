// Open-source AI motion-graphics primitives synthesized & adapted for QAB Remotion 4.0.548.
// Sources studied & adapted (zero cost, zero external APIs):
//   - Vincentwei1021/video-shotcraft (motion physics, OdometerDigitRoll, VerticalTicker, FlashCut, ClipCard)
//   - Remocn/remocn (blur-in kinetic text, synchronous 2D-canvas DimensionalRing)
//   - haidrrrry/claude-remotion-skill (spring word reveals, fast exits)
// Strict determinism: ONLY useCurrentFrame / interpolate / spring. Deterministic frame hooks only, zero SVG turbulence filters.
import React, { useLayoutEffect, useRef } from "react";
import {
  AbsoluteFill,
  Easing,
  Img,
  OffthreadVideo,
  interpolate,
  random,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { evolvePath } from "@remotion/paths";

const INTER_FONT = "'Plus Jakarta Sans', Inter, -apple-system, sans-serif";
const MONO_FONT = "'JetBrains Mono', monospace";

/**
 * Named cubic-bezier presets from Shotcraft Polish system.
 */
export const SHOTCRAFT_EASE = {
  snappy: Easing.bezier(0.16, 1, 0.3, 1),
  out: Easing.bezier(0.22, 1, 0.36, 1),
  smooth: Easing.bezier(0.65, 0, 0.35, 1),
  swift: Easing.bezier(0.4, 0, 0.2, 1),
  exit: Easing.bezier(0.7, 0, 0.84, 0),
  anticip: Easing.bezier(0.5, -0.32, 0.25, 1),
  overshoot: Easing.bezier(0.34, 1.45, 0.64, 1),
} as const;

/**
 * Central-difference velocity, speed, and heading on any pure frame trajectory.
 */
export function velocityAt(
  posAt: (f: number) => { x: number; y: number },
  frame: number,
  dt = 0.5
): { vx: number; vy: number; speed: number; direction: number } {
  const before = posAt(frame - dt);
  const after = posAt(frame + dt);
  const vx = (after.x - before.x) / (2 * dt);
  const vy = (after.y - before.y) / (2 * dt);
  return { vx, vy, speed: Math.hypot(vx, vy), direction: Math.atan2(vy, vx) };
}

/**
 * Pure frame-offset follow-through (trailing shadow/ghost without stateful refs).
 */
export function lagged<T>(stateAt: (f: number) => T, frame: number, delayFrames: number): T {
  return stateAt(frame - delayFrames);
}

/**
 * Closed-form damped oscillation for recoil/settle tails (t in frames from impact).
 */
export function dampedSettle(t: number, freq = 0.12, damping = 0.18): number {
  return t <= 0 ? 0 : Math.exp(-damping * t) * Math.sin(2 * Math.PI * freq * t);
}

const DIGITS = "0123456789";

/**
 * True mechanical odometer vertical digit-strip roll for hero KPI numbers.
 */
export const OdometerDigitRoll: React.FC<{
  value: string;
  delay?: number;
  startFrame?: number;
  fontSize?: number;
  color?: string;
  glowColor?: string;
  style?: React.CSSProperties;
}> = ({
  value,
  delay = 0,
  startFrame,
  fontSize = 84,
  color = "#FFFFFF",
  glowColor = "rgba(255, 170, 76, 0.35)",
  style,
}) => {
  const rawFrame = useCurrentFrame();
  const frame = typeof startFrame === "number" ? startFrame : rawFrame;
  const lineH = Math.round(fontSize * 1.12);
  const chars = String(value || "").split("");

  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "flex-end",
        overflow: "hidden",
        height: lineH,
        verticalAlign: "bottom",
        fontFamily: INTER_FONT,
        fontWeight: 900,
        letterSpacing: "-0.04em",
        fontVariantNumeric: "tabular-nums",
        textShadow: glowColor ? `0 0 28px ${glowColor}` : undefined,
        ...style,
      }}
    >
      {chars.map((ch, i) => {
        const target = DIGITS.indexOf(ch);
        if (target < 0) {
          const op = interpolate(frame, [delay + i * 2, delay + i * 2 + 12], [0, 1], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
            easing: SHOTCRAFT_EASE.snappy,
          });
          return (
            <span
              key={`sep-${i}`}
              style={{
                fontSize,
                lineHeight: `${lineH}px`,
                color,
                opacity: op,
                display: "inline-block",
              }}
            >
              {ch}
            </span>
          );
        }
        const t = interpolate(frame, [delay + i * 3, delay + i * 3 + 26], [0, 1], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
          easing: SHOTCRAFT_EASE.snappy,
        });
        const offset = (10 + target) * t * lineH;
        const motionBlur = Math.sin(t * Math.PI) * 1.8;
        return (
          <span
            key={`dig-${i}`}
            style={{
              display: "inline-block",
              height: lineH,
              overflow: "hidden",
              filter: motionBlur > 0.35 ? `blur(${motionBlur.toFixed(1)}px)` : undefined,
            }}
          >
            <span style={{ display: "block", transform: `translateY(${(-offset).toFixed(1)}px)` }}>
              {(DIGITS + DIGITS).split("").map((d, j) => (
                <span
                  key={j}
                  style={{
                    display: "block",
                    height: lineH,
                    fontSize,
                    lineHeight: `${lineH}px`,
                    color,
                  }}
                >
                  {d}
                </span>
              ))}
            </span>
          </span>
        );
      })}
    </span>
  );
};

export interface TickerColumnDef {
  items: React.ReactNode[];
  durationInSeconds: number;
  direction: -1 | 1;
}

const TickerColumnView: React.FC<
  TickerColumnDef & { width: number; gap: number; itemHeight: number }
> = ({ items, durationInSeconds, direction, width, gap, itemHeight }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const safeItems = items.length > 0 ? items : ["ARCHIVE"];
  const loopFrames = Math.max(30, durationInSeconds * fps);
  const progress = (frame % loopFrames) / loopFrames;
  // Exact single-copy height with marginBottom = gap guarantees pixel-seamless wrap
  const copyPx = safeItems.length * (itemHeight + gap);
  const ty = direction === -1 ? -progress * copyPx : -(1 - progress) * copyPx;

  return (
    <div style={{ width, flexShrink: 0, overflow: "visible" }}>
      <div style={{ transform: `translate3d(0, ${ty.toFixed(1)}px, 0)` }}>
        {[...safeItems, ...safeItems].map((item, idx) => (
          <div key={idx} style={{ marginBottom: gap, height: itemHeight }}>
            {item}
          </div>
        ))}
      </div>
    </div>
  );
};

/**
 * 3D perspective tilted infinite counter-scrolling card wall (adapted from Shotcraft VerticalTicker).
 */
export const Vertical3DTickerWall: React.FC<{
  columns: TickerColumnDef[];
  backgroundColor?: string;
  maskHeight?: number;
  tiltDeg?: number;
  perspective?: number;
  scale?: number;
  columnWidth?: number;
  itemHeight?: number;
  gap?: number;
  opacity?: number;
}> = ({
  columns,
  backgroundColor = "transparent",
  maskHeight = 200,
  tiltDeg = 20,
  perspective = 1100,
  scale = 1.18,
  columnWidth = 340,
  itemHeight = 148,
  gap = 24,
  opacity = 0.28,
}) => {
  return (
    <AbsoluteFill
      style={{
        backgroundColor,
        overflow: "hidden",
        opacity,
        pointerEvents: "none",
      }}
    >
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          justifyContent: "center",
          gap,
          transform: `perspective(${perspective}px) rotateX(${tiltDeg}deg) scale(${scale})`,
          transformOrigin: "center center",
        }}
      >
        {columns.map((col, idx) => (
          <TickerColumnView
            key={idx}
            {...col}
            width={columnWidth}
            gap={gap}
            itemHeight={itemHeight}
          />
        ))}
      </div>
      <div
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          height: Math.max(maskHeight, 240),
          background: "linear-gradient(180deg, rgba(4,8,20,1) 0%, rgba(4,8,20,0.82) 38%, rgba(4,8,20,0) 100%)",
        }}
      />
      <div
        style={{
          position: "absolute",
          bottom: 0,
          left: 0,
          right: 0,
          height: maskHeight,
          background: "linear-gradient(0deg, rgba(4,8,20,1) 0%, rgba(4,8,20,0) 100%)",
        }}
      />
    </AbsoluteFill>
  );
};

/**
 * Word-by-word spring rise + Gaussian blur-in kinetic typography
 * (synthesizing Remocn blur-in + haidrrrry WordReveal + fast exits).
 */
export const BlurInKineticText: React.FC<{
  text: string;
  delay?: number;
  staggerFrames?: number;
  startFrame?: number;
  exitAfterFrames?: number;
  heroWord?: string;
  accentColor?: string;
  fontSize?: number;
  fontWeight?: number;
  align?: "left" | "center" | "right";
  color?: string;
  maxWidth?: number;
  style?: React.CSSProperties;
}> = ({
  text,
  delay = 0,
  staggerFrames = 3,
  startFrame,
  exitAfterFrames,
  heroWord,
  accentColor = "#FFAA4C",
  fontSize = 58,
  fontWeight = 800,
  align = "left",
  color = "#FFFFFF",
  maxWidth,
  style,
}) => {
  const rawFrame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const frame = typeof startFrame === "number" ? startFrame : rawFrame;
  const words = String(text || "").trim().split(/\s+/).filter(Boolean);
  const heroClean = heroWord ? heroWord.replace(/[^a-z0-9]/gi, "").toLowerCase() : "";

  const exitProgress =
    typeof exitAfterFrames === "number" && exitAfterFrames > 0
      ? interpolate(frame, [exitAfterFrames - 10, exitAfterFrames], [0, 1], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
          easing: SHOTCRAFT_EASE.exit,
        })
      : 0;

  return (
    <div
      style={{
        display: "flex",
        flexWrap: "wrap",
        fontSize,
        gap: "0.14em 0.30em",
        justifyContent:
          align === "center" ? "center" : align === "right" ? "flex-end" : "flex-start",
        maxWidth,
        transform: exitProgress > 0 ? `translateY(${(-exitProgress * 28).toFixed(1)}px)` : undefined,
        opacity: 1 - exitProgress * 0.95,
        ...style,
      }}
    >
      {words.map((word, i) => {
        const p = spring({
          frame: Math.max(0, frame - delay - i * staggerFrames),
          fps,
          config: { damping: 16, stiffness: 180, mass: 0.75 },
        });
        const blurPx = interpolate(p, [0, 1], [10, 0], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
        });
        const ty = interpolate(p, [0, 1], [26, 0]);
        const sc = interpolate(p, [0, 1], [0.94, 1]);
        const isHero =
          Boolean(heroClean) &&
          word.replace(/[^a-z0-9]/gi, "").toLowerCase() === heroClean;
        return (
          <span
            key={`${word}-${i}`}
            style={{
              display: "inline-block",
              fontFamily: INTER_FONT,
              fontSize,
              fontWeight,
              lineHeight: 1.08,
              letterSpacing: "-0.015em",
              color: isHero ? accentColor : color,
              opacity: Math.min(1, Math.max(0, p * 1.15)),
              transform: `translateY(${ty.toFixed(1)}px) scale(${sc.toFixed(3)})`,
              filter: blurPx > 0.35 ? `blur(${blurPx.toFixed(1)}px)` : undefined,
              textShadow: isHero
                ? `0 0 36px ${accentColor}77, 0 0 80px ${accentColor}33`
                : "0 4px 20px rgba(0,0,0,0.45)",
            }}
          >
            {word}
          </span>
        );
      })}
    </div>
  );
};

/**
 * Warm-white bright-field radial bloom flash over hard beat switches (Shotcraft FlashCut).
 */
export const FlashCutBloom: React.FC<{
  duration?: number;
  localFrame?: number;
  peakOpacity?: number;
}> = ({ duration = 10, localFrame, peakOpacity = 0.76 }) => {
  const rawFrame = useCurrentFrame();
  const f = typeof localFrame === "number" ? localFrame : rawFrame;
  if (f < 0 || f > duration) return null;
  const o = interpolate(f, [0, duration * 0.38, duration], [0, peakOpacity, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  return (
    <AbsoluteFill
      style={{
        pointerEvents: "none",
        opacity: o,
        mixBlendMode: "screen",
        background:
          "radial-gradient(ellipse at 50% 44%, rgba(255,248,232,0.96) 0%, rgba(255,220,175,0.52) 48%, rgba(255,180,95,0) 82%)",
        zIndex: 36,
      }}
    />
  );
};

/**
 * Hero card frame wrapping real footage or stills with lagged follow-through depth plate
 * and directional studio specular highlight (adapted from Shotcraft ClipCard).
 */
export const ClipHeroCard: React.FC<{
  videoSrc?: string;
  imageSrc?: string;
  startFromFrame?: number;
  width: number;
  height: number;
  caption?: string;
  accentColor?: string;
  rotateY?: number;
  rotateX?: number;
  localFrame?: number;
  style?: React.CSSProperties;
}> = ({
  videoSrc,
  imageSrc,
  startFromFrame = 0,
  width,
  height,
  caption,
  accentColor = "#6E6BF5",
  rotateY = -6,
  rotateX = 3,
  localFrame,
  style,
}) => {
  const rawFrame = useCurrentFrame();
  const f = typeof localFrame === "number" ? localFrame : rawFrame;
  const yAt = (fr: number) =>
    interpolate(fr, [0, 28], [46, 0], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: SHOTCRAFT_EASE.snappy,
    });
  const cardY = yAt(f);
  const ghostY = lagged(yAt, f, 4);
  const op = interpolate(f, [0, 14], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });

  return (
    <div style={{ perspective: 1200, position: "relative", width, height, ...style }}>
      {/* Lagged follow-through depth backing plate (pure frame-offset drag) */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          borderRadius: 24,
          border: `1.5px solid ${accentColor}55`,
          backgroundColor: `${accentColor}14`,
          transform: `translate(-16px, ${(ghostY + 14).toFixed(1)}px) rotateY(${rotateY}deg) rotateX(${rotateX}deg) scale(0.985)`,
          opacity: op * 0.62,
        }}
      />

      {/* Primary bezel card */}
      <div
        style={{
          position: "relative",
          width: "100%",
          height: "100%",
          borderRadius: 24,
          overflow: "hidden",
          backgroundColor: "#080C18",
          border: "1.5px solid rgba(255,255,255,0.22)",
          boxShadow:
            "0 34px 72px rgba(0,0,0,0.68), 0 0 42px rgba(110,107,245,0.2), inset 0 1px 0 rgba(255,255,255,0.34)",
          transform: `translateY(${cardY.toFixed(1)}px) rotateY(${rotateY}deg) rotateX(${rotateX}deg)`,
          opacity: op,
        }}
      >
        {videoSrc ? (
          <OffthreadVideo
            src={videoSrc}
            startFrom={Math.max(0, startFromFrame)}
            muted
            style={{ width: "100%", height: "100%", objectFit: "cover" }}
          />
        ) : imageSrc ? (
          <Img src={imageSrc} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
        ) : (
          <div
            style={{
              width: "100%",
              height: "100%",
              background: "linear-gradient(135deg, #0D1530 0%, #1B2A6B 100%)",
            }}
          />
        )}

        {/* Top specular glass glint */}
        <div
          style={{
            position: "absolute",
            inset: 0,
            background:
              "linear-gradient(135deg, rgba(255,255,255,0.14) 0%, rgba(255,255,255,0) 38%)",
            pointerEvents: "none",
          }}
        />

        {caption && (
          <div
            style={{
              position: "absolute",
              left: 20,
              bottom: 20,
              right: 20,
              display: "flex",
            }}
          >
            <span
              style={{
                backgroundColor: "rgba(4,8,20,0.78)",
                border: "1px solid rgba(255,255,255,0.2)",
                color: "#FFFFFF",
                fontFamily: MONO_FONT,
                fontWeight: 700,
                fontSize: 20,
                letterSpacing: "0.08em",
                padding: "7px 14px",
                borderRadius: 10,
                textTransform: "uppercase",
              }}
            >
              {caption}
            </span>
          </div>
        )}
      </div>
    </div>
  );
};

type Vec3 = [number, number, number];
type RingFace = { vertices: Vec3[]; center: Vec3; normal: Vec3 };

function buildTorusFaces(R = 1.65, r = 0.44, segU = 34, segV = 16): RingFace[] {
  const faces: RingFace[] = [];
  const pt = (u: number, v: number): Vec3 => {
    const cu = Math.cos(u);
    const su = Math.sin(u);
    const cv = Math.cos(v);
    const sv = Math.sin(v);
    return [(R + r * cv) * cu, (R + r * cv) * su, r * sv];
  };
  for (let i = 0; i < segU; i++) {
    const u0 = (i / segU) * Math.PI * 2;
    const u1 = ((i + 1) / segU) * Math.PI * 2;
    for (let j = 0; j < segV; j++) {
      const v0 = (j / segV) * Math.PI * 2;
      const v1 = ((j + 1) / segV) * Math.PI * 2;
      const a = pt(u0, v0);
      const b = pt(u1, v0);
      const c = pt(u1, v1);
      const d = pt(u0, v1);
      const cx = (a[0] + b[0] + c[0] + d[0]) * 0.25;
      const cy = (a[1] + b[1] + c[1] + d[1]) * 0.25;
      const cz = (a[2] + b[2] + c[2] + d[2]) * 0.25;
      const um = (u0 + u1) * 0.5;
      const vm = (v0 + v1) * 0.5;
      const nx = Math.cos(vm) * Math.cos(um);
      const ny = Math.cos(vm) * Math.sin(um);
      const nz = Math.sin(vm);
      faces.push({ vertices: [a, b, c, d], center: [cx, cy, cz], normal: [nx, ny, nz] });
    }
  }
  return faces;
}

const CACHED_RING_FACES = buildTorusFaces();

function parseHexRgb(hex: string, fallback: [number, number, number]): [number, number, number] {
  const clean = String(hex || "").replace("#", "");
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    if (!Number.isNaN(r)) return [r, g, b];
  }
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    if (!Number.isNaN(r)) return [r, g, b];
  }
  return fallback;
}

/**
 * Pure 2D-Canvas synchronous deterministic rotating 3D faceted sculpture ring
 * (adapted from Remocn release-teaser DimensionalRing — Cinema 4D look with zero WebGL CPU overhead).
 */
export const DimensionalRingCanvas: React.FC<{
  accentHex?: string;
  surfaceHex?: string;
  opacity?: number;
  scale?: number;
  offsetX?: number;
  offsetY?: number;
}> = ({
  accentHex = "#6E6BF5",
  surfaceHex = "#152042",
  opacity = 0.72,
  scale = 1,
  offsetX = 0,
  offsetY = 0,
}) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    const cw = canvas.width;
    const ch = canvas.height;
    ctx.clearRect(0, 0, cw, ch);

    const accent = parseHexRgb(accentHex, [110, 107, 245]);
    const surf = parseHexRgb(surfaceHex, [21, 32, 66]);

    const rx = 0.58 + Math.sin(frame * 0.017) * 0.24;
    const ry = frame * 0.014;
    const rz = 0.22 + Math.cos(frame * 0.011) * 0.12;
    const cx = Math.cos(rx), sx = Math.sin(rx);
    const cy = Math.cos(ry), sy = Math.sin(ry);
    const cz = Math.cos(rz), sz = Math.sin(rz);

    const rot = (v: Vec3): Vec3 => {
      const y1 = v[1] * cx - v[2] * sx;
      const z1 = v[1] * sx + v[2] * cx;
      const x2 = v[0] * cy + z1 * sy;
      const z2 = -v[0] * sy + z1 * cy;
      return [x2 * cz - y1 * sz, x2 * sz + y1 * cz, z2];
    };

    const keyLen = Math.hypot(0.65, -0.55, 0.52);
    const key: Vec3 = [0.65 / keyLen, -0.55 / keyLen, 0.52 / keyLen];
    const rimLen = Math.hypot(-0.72, 0.45, 0.35);
    const rim: Vec3 = [-0.72 / rimLen, 0.45 / rimLen, 0.35 / rimLen];
    const halfLen = Math.hypot(key[0], key[1], key[2] + 1);
    const half: Vec3 = [key[0] / halfLen, key[1] / halfLen, (key[2] + 1) / halfLen];

    const projScale = Math.min(cw, ch) * 0.34 * scale;
    const midX = cw * 0.5 + offsetX * (cw / Math.max(1, width));
    const midY = ch * 0.5 + offsetY * (ch / Math.max(1, height));

    const transformed = CACHED_RING_FACES.map((f) => ({
      verts: f.vertices.map(rot),
      center: rot(f.center),
      normal: rot(f.normal),
    })).sort((a, b) => a.center[2] - b.center[2]);

    for (const face of transformed) {
      if (face.normal[2] < -0.15) continue;
      const n = face.normal;
      const diff = Math.max(0, n[0] * key[0] + n[1] * key[1] + n[2] * key[2]);
      const rimHit = Math.pow(Math.max(0, n[0] * rim[0] + n[1] * rim[1] + n[2] * rim[2]), 2);
      const spec = Math.pow(Math.max(0, n[0] * half[0] + n[1] * half[1] + n[2] * half[2]), 18);

      const rr = Math.min(255, Math.round(surf[0] * (0.45 + diff * 0.9) + accent[0] * (rimHit * 0.8 + spec * 0.95) + spec * 120));
      const gg = Math.min(255, Math.round(surf[1] * (0.45 + diff * 0.9) + accent[1] * (rimHit * 0.8 + spec * 0.95) + spec * 120));
      const bb = Math.min(255, Math.round(surf[2] * (0.45 + diff * 0.9) + accent[2] * (rimHit * 0.8 + spec * 0.95) + spec * 120));

      ctx.beginPath();
      face.verts.forEach((v, idx) => {
        const persp = 5.4 / (5.4 - v[2]);
        const px = midX + v[0] * projScale * persp;
        const py = midY + v[1] * projScale * persp;
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.closePath();
      ctx.fillStyle = `rgb(${rr},${gg},${bb})`;
      ctx.fill();
      ctx.strokeStyle = `rgba(${accent[0]},${accent[1]},${accent[2]},0.16)`;
      ctx.lineWidth = 0.8;
      ctx.stroke();
    }
  }, [frame, accentHex, surfaceHex, scale, offsetX, offsetY, width, height]);

  const canvasScale = Math.min(1, 960 / Math.max(1, width, height));
  const canvasW = Math.max(360, Math.round(width * canvasScale));
  const canvasH = Math.max(360, Math.round(height * canvasScale));

  return (
    <AbsoluteFill style={{ pointerEvents: "none", opacity }}>
      <canvas
        ref={canvasRef}
        width={canvasW}
        height={canvasH}
        style={{ width: "100%", height: "100%" }}
      />
    </AbsoluteFill>
  );
};

// =========================================================================
// Batch 2: Shotcraft + Remocn + anything2explainer Motion Modules
// =========================================================================

const INITIALS = ["AI", "FX", "HQ", "Q1", "DB", "RX", "MK", "VL", "S2", "NX", "PL", "GT"];
const GLYPHS = ["◆", "▲", "●", "■", "✦", "◐", "❖", "▣"];

/**
 * 1. Radial Signal Anomaly Grid (adapted from Shotcraft AvatarGridRadialBuildColorize).
 * Cards bloom ring-by-ring from the center around a clean hollow title window, then a seeded
 * fraction (`flagRatio`) shifts to crimson/accent with a pulsing status indicator.
 */
export const RadialSignalGrid: React.FC<{
  title: string;
  subtitle?: string;
  flagRatio?: number;
  dark?: boolean;
  accentColor?: string;
  cols?: number;
  rows?: number;
  localFrame?: number;
}> = ({
  title,
  subtitle = "",
  flagRatio = 0.28,
  dark = false,
  accentColor = "#E11D48",
  cols,
  rows,
  localFrame,
}) => {
  const rawFrame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const f = typeof localFrame === "number" ? localFrame : rawFrame;
  const isVert = height > width;
  const C = cols || (isVert ? 5 : 8);
  const R = rows || (isVert ? 8 : 6);
  const padX = isVert ? 54 : 68;
  const padY = isVert ? 120 : 62;
  const gap = isVert ? 14 : 18;
  const cellW = (width - padX * 2 - (C - 1) * gap) / C;
  const cellH = (height - padY * 2 - (R - 1) * gap) / R;

  const centerR = (R - 1) / 2;
  const centerC = (C - 1) / 2;
  const holeR1 = isVert ? 3 : 2;
  const holeR2 = isVert ? 4 : 3;
  const holeC1 = isVert ? 1 : 2;
  const holeC2 = isVert ? 3 : 5;

  const visibleCells: Array<{ r: number; c: number; idx: number; ring: number; seed: number }> = [];
  for (let r = 0; r < R; r++) {
    for (let c = 0; c < C; c++) {
      if (r >= holeR1 && r <= holeR2 && c >= holeC1 && c <= holeC2) continue;
      const dist = Math.hypot(r - centerR, c - centerC);
      visibleCells.push({
        r,
        c,
        idx: r * C + c,
        ring: Math.round(dist),
        seed: random(`rsg-${r}-${c}`),
      });
    }
  }

  const clampedRatio = Math.max(0.08, Math.min(0.85, flagRatio));
  const sortedForFlag = [...visibleCells].sort((a, b) => a.seed - b.seed);
  const flaggedSet = new Set(
    sortedForFlag.slice(0, Math.round(visibleCells.length * clampedRatio)).map((x) => x.idx)
  );

  const bg = dark ? "#070B16" : "#F3F2EE";
  const cardBase = dark ? "#111A30" : "#FFFFFF";
  const cardBorder = dark ? "rgba(148,163,206,0.2)" : "rgba(17,17,19,0.09)";
  const ink = dark ? "#F8FAFC" : "#111113";
  const muted = dark ? "#94A3B8" : "#64676D";
  const flagBg = dark ? "rgba(225,29,72,0.22)" : "#FDECEC";

  const titleEnter = interpolate(f, [4, 24], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: SHOTCRAFT_EASE.snappy,
  });

  return (
    <AbsoluteFill style={{ backgroundColor: bg, overflow: "hidden" }}>
      {/* Subtle architectural dot backdrop */}
      <AbsoluteFill
        style={{
          backgroundImage: dark
            ? "radial-gradient(rgba(148,163,206,0.16) 1px, transparent 1px)"
            : "radial-gradient(rgba(17,17,19,0.10) 1px, transparent 1px)",
          backgroundSize: "34px 34px",
          opacity: 0.55,
        }}
      />

      {visibleCells.map((cell) => {
        const delay = cell.ring * 4;
        const p = interpolate(f - delay, [0, 16], [0, 1], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
          easing: SHOTCRAFT_EASE.overshoot,
        });
        const isFlagged = flaggedSet.has(cell.idx);
        const flagStart = 28 + Math.round(cell.seed * 24);
        const flagT = isFlagged
          ? interpolate(f - flagStart, [0, 14], [0, 1], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            })
          : 0;
        const pulse = isFlagged && flagT > 0.6 ? 0.6 + 0.4 * Math.sin(f * 0.22 + cell.idx) : 1;

        const left = padX + cell.c * (cellW + gap);
        const top = padY + cell.r * (cellH + gap);
        const kind = cell.idx % 3;

        return (
          <div
            key={cell.idx}
            style={{
              position: "absolute",
              left,
              top,
              width: cellW,
              height: cellH,
              borderRadius: isVert ? 14 : 16,
              backgroundColor: flagT > 0.4 ? flagBg : cardBase,
              border: `1.5px solid ${flagT > 0.4 ? `${accentColor}AA` : cardBorder}`,
              boxShadow:
                flagT > 0.4
                  ? `0 12px 28px ${accentColor}26`
                  : dark
                    ? "0 8px 20px rgba(0,0,0,0.45)"
                    : "0 6px 18px rgba(17,17,19,0.06)",
              opacity: Math.min(1, p * 1.1),
              transform: `scale(${interpolate(p, [0, 1], [0.78, 1]).toFixed(3)})`,
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              padding: isVert ? "0 14px" : "0 18px",
              boxSizing: "border-box",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              {kind === 0 && (
                <span
                  style={{
                    fontFamily: MONO_FONT,
                    fontWeight: 800,
                    fontSize: isVert ? 18 : 16,
                    color: flagT > 0.4 ? accentColor : ink,
                  }}
                >
                  {INITIALS[cell.idx % INITIALS.length]}
                </span>
              )}
              {kind === 1 && (
                <span style={{ fontSize: isVert ? 22 : 20, color: flagT > 0.4 ? accentColor : muted }}>
                  {GLYPHS[cell.idx % GLYPHS.length]}
                </span>
              )}
              {kind === 2 && (
                <div
                  style={{
                    width: isVert ? 42 : 48,
                    height: 8,
                    borderRadius: 4,
                    backgroundColor: flagT > 0.4 ? `${accentColor}88` : dark ? "rgba(148,163,206,0.3)" : "rgba(17,17,19,0.14)",
                  }}
                />
              )}
            </div>
            <div
              style={{
                width: isVert ? 11 : 10,
                height: isVert ? 11 : 10,
                borderRadius: "50%",
                backgroundColor: flagT > 0.4 ? accentColor : dark ? "#334155" : "#CBD5E1",
                opacity: pulse,
                boxShadow: flagT > 0.4 ? `0 0 12px ${accentColor}88` : undefined,
              }}
            />
          </div>
        );
      })}

      {/* Hollow Center Editorial Title Window */}
      <AbsoluteFill
        style={{
          justifyContent: "center",
          alignItems: "center",
          pointerEvents: "none",
          padding: isVert ? "0 110px" : "0 300px",
          opacity: titleEnter,
          transform: `translateY(${interpolate(titleEnter, [0, 1], [18, 0]).toFixed(1)}px)`,
        }}
      >
        <div
          style={{
            textAlign: "center",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 12,
          }}
        >
          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 8,
              padding: "6px 16px",
              borderRadius: 999,
              backgroundColor: `${accentColor}1A`,
              border: `1px solid ${accentColor}55`,
              fontFamily: MONO_FONT,
              fontWeight: 700,
              fontSize: isVert ? 16 : 14,
              letterSpacing: "0.18em",
              color: accentColor,
              textTransform: "uppercase",
            }}
          >
            <span style={{ width: 8, height: 8, borderRadius: "50%", backgroundColor: accentColor }} />
            SIGNAL CHECK
          </div>
          <div
            style={{
              fontFamily: INTER_FONT,
              fontWeight: 900,
              fontSize: isVert ? 66 : 82,
              lineHeight: 0.98,
              letterSpacing: "-0.04em",
              color: ink,
            }}
          >
            {title}
          </div>
          {subtitle && (
            <div
              style={{
                fontFamily: MONO_FONT,
                fontWeight: 600,
                fontSize: isVert ? 22 : 20,
                letterSpacing: "0.06em",
                color: muted,
              }}
            >
              {subtitle}
            </div>
          )}
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

/**
 * 2. Kinetic Counter Tick Sparks (adapted from Shotcraft CounterTickSparks).
 * Fires crisp deterministic radial ticks & micro-diamonds outward right when an odometer number lands.
 */
export const CounterTickSparks: React.FC<{
  burstFrame?: number;
  localFrame?: number;
  color?: string;
  radius?: number;
  count?: number;
  style?: React.CSSProperties;
}> = ({ burstFrame = 28, localFrame, color = "#FFAA4C", radius = 66, count = 12, style }) => {
  const rawFrame = useCurrentFrame();
  const f = (typeof localFrame === "number" ? localFrame : rawFrame) - burstFrame;
  if (f < 0 || f > 22) return null;
  const u = f / 22;
  const ease = SHOTCRAFT_EASE.snappy(u);
  const fade = interpolate(u, [0, 0.2, 1], [0.2, 1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const size = radius * 2.6;
  const cx = size / 2;
  const cy = size / 2;

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      style={{
        position: "absolute",
        pointerEvents: "none",
        opacity: fade,
        ...style,
      }}
    >
      {Array.from({ length: count }, (_, i) => {
        const ang = (i / count) * Math.PI * 2 + (i % 2) * 0.08;
        const r0 = radius * (0.28 + ease * 0.62);
        const r1 = r0 + (i % 2 === 0 ? 16 : 9) * (1 - u * 0.65);
        const x1 = cx + Math.cos(ang) * r0;
        const y1 = cy + Math.sin(ang) * r0;
        const x2 = cx + Math.cos(ang) * r1;
        const y2 = cy + Math.sin(ang) * r1;
        return i % 3 === 0 ? (
          <circle key={i} cx={x2} cy={y2} r={Math.max(1.5, 4.2 * (1 - u))} fill={color} />
        ) : (
          <line
            key={i}
            x1={x1}
            y1={y1}
            x2={x2}
            y2={y2}
            stroke={color}
            strokeWidth={Math.max(1.2, 3.2 * (1 - u * 0.6))}
            strokeLinecap="round"
          />
        );
      })}
    </svg>
  );
};

/**
 * 3. Animated Chat Message Thread (adapted from Remocn remocn-ui/chat-flow).
 * Shows an animated 3-dot typing indicator that resolves into spring-popping message bubbles
 * with floating reaction pills.
 */
export const ChatMessageThread: React.FC<{
  messages: Array<{ from: "me" | "them"; text: string; reaction?: string }>;
  senderLabel?: string;
  accentColor?: string;
  localFrame?: number;
  dark?: boolean;
  width?: number;
}> = ({
  messages,
  senderLabel = "FIELD NOTES",
  accentColor = "#6E6BF5",
  localFrame,
  dark = true,
  width = 860,
}) => {
  const rawFrame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const f = typeof localFrame === "number" ? localFrame : rawFrame;
  const list =
    messages.length > 0
      ? messages.slice(0, 4)
      : [
          { from: "them" as const, text: "What changed everything?", reaction: "★" },
          { from: "me" as const, text: "Showing up every single day.", reaction: "✓" },
        ];

  const surface = dark ? "rgba(10, 16, 36, 0.88)" : "#FFFFFF";
  const border = dark ? "rgba(148,163,206,0.22)" : "rgba(17,17,19,0.1)";
  const incomingBg = dark ? "rgba(30, 41, 75, 0.92)" : "#F1F5F9";
  const incomingText = dark ? "#F1F5F9" : "#0F172A";

  return (
    <div
      style={{
        width,
        maxWidth: "92%",
        borderRadius: 28,
        backgroundColor: surface,
        border: `1.5px solid ${border}`,
        boxShadow: dark
          ? "0 36px 80px rgba(0,0,0,0.68), 0 0 40px rgba(110,107,245,0.18)"
          : "0 24px 60px rgba(15,23,42,0.14)",
        overflow: "hidden",
      }}
    >
      {/* Header bar */}
      <div
        style={{
          padding: "20px 28px",
          borderBottom: `1px solid ${border}`,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <span
            style={{
              width: 11,
              height: 11,
              borderRadius: "50%",
              backgroundColor: "#22C55E",
              boxShadow: "0 0 10px rgba(34,197,94,0.8)",
            }}
          />
          <span
            style={{
              fontFamily: MONO_FONT,
              fontWeight: 700,
              fontSize: 18,
              letterSpacing: "0.14em",
              color: dark ? "#E2E8F0" : "#0F172A",
            }}
          >
            {senderLabel.toUpperCase()}
          </span>
        </div>
        <span style={{ fontFamily: MONO_FONT, fontSize: 14, color: dark ? "#94A3B8" : "#64748B" }}>
          LIVE THREAD
        </span>
      </div>

      {/* Message stream */}
      <div style={{ padding: "28px 26px 34px", display: "flex", flexDirection: "column", gap: 20 }}>
        {list.map((msg, idx) => {
          const typingStart = idx * 24;
          const revealAt = typingStart + 12;
          const showTyping = f >= typingStart && f < revealAt;
          const popP = spring({
            frame: Math.max(0, f - revealAt),
            fps,
            config: { damping: 14, stiffness: 210, mass: 0.7 },
          });
          const reactP = msg.reaction
            ? spring({
                frame: Math.max(0, f - (revealAt + 12)),
                fps,
                config: { damping: 12, stiffness: 260, mass: 0.5 },
              })
            : 0;
          const isMe = msg.from === "me";

          if (f < typingStart) return null;

          if (showTyping) {
            return (
              <div
                key={`typ-${idx}`}
                style={{
                  alignSelf: isMe ? "flex-end" : "flex-start",
                  padding: "16px 22px",
                  borderRadius: 20,
                  backgroundColor: isMe ? accentColor : incomingBg,
                  display: "flex",
                  gap: 8,
                  alignItems: "center",
                }}
              >
                {[0, 1, 2].map((d) => {
                  const bounce = Math.sin((f - typingStart) * 0.55 - d * 0.9) * 4;
                  return (
                    <span
                      key={d}
                      style={{
                        width: 10,
                        height: 10,
                        borderRadius: "50%",
                        backgroundColor: isMe ? "#FFFFFF" : dark ? "#94A3B8" : "#475569",
                        transform: `translateY(${bounce.toFixed(1)}px)`,
                      }}
                    />
                  );
                })}
              </div>
            );
          }

          return (
            <div
              key={`msg-${idx}`}
              style={{
                alignSelf: isMe ? "flex-end" : "flex-start",
                maxWidth: "84%",
                position: "relative",
                transform: `translateY(${interpolate(popP, [0, 1], [18, 0]).toFixed(1)}px) scale(${interpolate(popP, [0, 1], [0.92, 1]).toFixed(3)})`,
                opacity: Math.min(1, popP * 1.2),
              }}
            >
              <div
                style={{
                  padding: "18px 26px",
                  borderRadius: isMe ? "22px 22px 6px 22px" : "22px 22px 22px 6px",
                  backgroundColor: isMe ? accentColor : incomingBg,
                  color: isMe ? "#FFFFFF" : incomingText,
                  fontFamily: INTER_FONT,
                  fontWeight: 600,
                  fontSize: 30,
                  lineHeight: 1.28,
                  boxShadow: isMe
                    ? `0 10px 26px ${accentColor}44`
                    : "0 6px 18px rgba(0,0,0,0.22)",
                }}
              >
                {msg.text}
              </div>
              {msg.reaction && reactP > 0.05 && (
                <div
                  style={{
                    position: "absolute",
                    bottom: -12,
                    right: isMe ? 14 : undefined,
                    left: isMe ? undefined : 14,
                    padding: "4px 10px",
                    borderRadius: 999,
                    backgroundColor: dark ? "#0F172A" : "#FFFFFF",
                    border: `1.5px solid ${accentColor}`,
                    color: accentColor,
                    fontFamily: MONO_FONT,
                    fontWeight: 800,
                    fontSize: 16,
                    transform: `scale(${reactP.toFixed(3)})`,
                    boxShadow: "0 6px 14px rgba(0,0,0,0.35)",
                  }}
                >
                  {msg.reaction}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

/**
 * 4. Causal 3-Node Glass Cycle Loop (adapted from Shotcraft CycleGlassNodeMorph).
 * Renders 3 glassmorphic mechanism nodes in a balanced causal triangle/loop connected by
 * evolving curved SVG arrows and an active-node glow highlight.
 */
export const CycleProcessNodes: React.FC<{
  steps: Array<{ step: string; title: string; detail?: string }>;
  accentColor?: string;
  localFrame?: number;
  compact?: boolean;
}> = ({ steps, accentColor = "#6E6BF5", localFrame, compact = false }) => {
  const rawFrame = useCurrentFrame();
  const f = typeof localFrame === "number" ? localFrame : rawFrame;
  const list =
    steps.length >= 3
      ? steps.slice(0, 3)
      : [
          steps[0] || { step: "01", title: "Catalyst", detail: "The spark that triggered the shift." },
          steps[1] || { step: "02", title: "Escalation", detail: "Momentum builds across systems." },
          steps[2] || { step: "03", title: "Feedback", detail: "Results reinforce the next cycle." },
        ];

  const activeIdx = Math.floor(f / 32) % 3;
  const boxW = compact ? 740 : 1220;
  const boxH = compact ? 720 : 620;
  const nodeW = compact ? 520 : 380;

  const coords = compact
    ? [
        { x: boxW * 0.5, y: 120 },
        { x: boxW * 0.5, y: 360 },
        { x: boxW * 0.5, y: 600 },
      ]
    : [
        { x: boxW * 0.5, y: 128 },
        { x: 235, y: 470 },
        { x: boxW - 235, y: 470 },
      ];

  const arrowPaths = compact
    ? [
        `M ${boxW * 0.5} 188 L ${boxW * 0.5} 288`,
        `M ${boxW * 0.5} 428 L ${boxW * 0.5} 528`,
        `M ${boxW * 0.5 + 266} 600 C ${boxW - 24} 600, ${boxW - 24} 120, ${boxW * 0.5 + 266} 120`,
      ]
    : [
        `M ${boxW * 0.5 - 196} 145 Q 250 185, 235 378`,
        `M 432 480 Q ${boxW * 0.5} 532, ${boxW - 432} 480`,
        `M ${boxW - 235} 378 Q ${boxW - 250} 185, ${boxW * 0.5 + 196} 145`,
      ];

  return (
    <div style={{ position: "relative", width: boxW, height: boxH, maxWidth: "96%" }}>
      <svg
        width={boxW}
        height={boxH}
        viewBox={`0 0 ${boxW} ${boxH}`}
        style={{ position: "absolute", inset: 0, overflow: "visible", pointerEvents: "none" }}
      >
        {arrowPaths.map((d, idx) => {
          const drawP = interpolate(f - (idx * 10 + 12), [0, 26], [0, 1], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
            easing: SHOTCRAFT_EASE.snappy,
          });
          const evolved = evolvePath(drawP, d);
          const isLit = idx === activeIdx;
          return (
            <path
              key={idx}
              d={d}
              fill="none"
              stroke={isLit ? accentColor : "rgba(148,163,206,0.45)"}
              strokeWidth={isLit ? 4 : 2.5}
              strokeDasharray={evolved.strokeDasharray}
              strokeDashoffset={evolved.strokeDashoffset}
              strokeLinecap="round"
            />
          );
        })}
      </svg>

      {list.map((st, idx) => {
        const c = coords[idx];
        const enterP = interpolate(f - idx * 8, [0, 22], [0, 1], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
          easing: SHOTCRAFT_EASE.snappy,
        });
        const isLit = idx === activeIdx;
        return (
          <div
            key={`${st.step}-${idx}`}
            style={{
              position: "absolute",
              left: c.x - nodeW / 2,
              top: c.y - (compact ? 68 : 82),
              width: nodeW,
              padding: compact ? "22px 28px" : "26px 30px",
              borderRadius: 22,
              background: isLit
                ? "linear-gradient(145deg, rgba(24,36,78,0.94), rgba(10,16,38,0.96))"
                : "linear-gradient(145deg, rgba(14,22,48,0.88), rgba(6,11,26,0.92))",
              border: `1.5px solid ${isLit ? accentColor : "rgba(148,163,206,0.24)"}`,
              boxShadow: isLit
                ? `0 24px 54px rgba(0,0,0,0.6), 0 0 34px ${accentColor}44`
                : "0 18px 40px rgba(0,0,0,0.5)",
              opacity: enterP,
              transform: `translateY(${interpolate(enterP, [0, 1], [24, 0]).toFixed(1)}px) scale(${isLit ? 1.03 : 1})`,
              boxSizing: "border-box",
            }}
          >
            <div
              style={{
                fontFamily: MONO_FONT,
                fontWeight: 700,
                fontSize: 13,
                letterSpacing: "0.22em",
                color: isLit ? accentColor : "#94A3CE",
                marginBottom: 8,
              }}
            >
              {`STEP ${st.step}`}
            </div>
            <div
              style={{
                fontFamily: INTER_FONT,
                fontWeight: 800,
                fontSize: compact ? 30 : 28,
                lineHeight: 1.12,
                letterSpacing: "-0.025em",
                color: "#FFFFFF",
              }}
            >
              {st.title}
            </div>
            {st.detail && (
              <div
                style={{
                  fontFamily: INTER_FONT,
                  fontWeight: 400,
                  fontSize: compact ? 18 : 17,
                  lineHeight: 1.4,
                  color: "rgba(218,226,245,0.78)",
                  marginTop: 8,
                }}
              >
                {st.detail}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};

/**
 * 5. Segmented Editorial Chapter Progress Bar (adapted from anything2explainer).
 * Clean bottom chapter timeline showing live progress inside each documentary chapter.
 */
export const EditorialChapterBar: React.FC<{
  chapters: Array<{ title: string; startFrame: number; endFrame: number }>;
  accentColor?: string;
}> = ({ chapters, accentColor = "#F59E0B" }) => {
  const frame = useCurrentFrame();
  if (!Array.isArray(chapters) || chapters.length < 2) return null;
  const visible = chapters.slice(0, 6);

  return (
    <>
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 0,
          height: 52,
          background: "linear-gradient(0deg, rgba(4,7,16,0.68) 0%, rgba(4,7,16,0) 100%)",
          zIndex: 45,
          pointerEvents: "none",
        }}
      />
      <div
        style={{
          position: "absolute",
          left: 36,
          right: 36,
          bottom: 10,
          display: "flex",
          gap: 8,
          alignItems: "flex-end",
          zIndex: 46,
          pointerEvents: "none",
        }}
      >
        {visible.map((ch, idx) => {
          const len = Math.max(1, ch.endFrame - ch.startFrame);
          const pct =
            frame < ch.startFrame
              ? 0
              : frame >= ch.endFrame
                ? 100
                : Math.min(100, Math.max(0, ((frame - ch.startFrame) / len) * 100));
          const active = frame >= ch.startFrame && frame < ch.endFrame;
          return (
            <div key={`${ch.title}-${idx}`} style={{ flex: Math.max(1, len), minWidth: 0 }}>
              <div
                style={{
                  fontFamily: MONO_FONT,
                  fontWeight: active ? 700 : 500,
                  fontSize: 10,
                  letterSpacing: "0.14em",
                  color: active ? "#FFFFFF" : "rgba(255,255,255,0.58)",
                  textTransform: "uppercase",
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  marginBottom: 4,
                  textShadow: "0 1px 4px rgba(0,0,0,0.6)",
                }}
              >
                {`${String(idx + 1).padStart(2, "0")} ${ch.title}`}
              </div>
              <div
                style={{
                  height: active ? 3.5 : 2.5,
                  borderRadius: 999,
                  backgroundColor: "rgba(255,255,255,0.24)",
                  overflow: "hidden",
                }}
              >
                <div
                  style={{
                    height: "100%",
                    width: `${pct.toFixed(1)}%`,
                    backgroundColor: active ? accentColor : "rgba(255,255,255,0.78)",
                  }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
};
