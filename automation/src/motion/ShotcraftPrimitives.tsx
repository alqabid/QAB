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
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";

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
