// Vintage Dossier PRO primitives (adapted for QAB Remotion 4.0.548 + React 19).
// Strict determinism: ONLY useCurrentFrame / interpolate / spring (zero CSS animations/timers).
// Performance: ZERO SVG turbulence CPU filters so GPU-less Linux CI renders fast.
import React from "react";
import {
  AbsoluteFill,
  Easing,
  Img,
  interpolate,
  random,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { noise2D } from "@remotion/noise";
import {
  geoArea,
  geoDistance,
  geoGraticule,
  geoInterpolate,
  geoOrthographic,
  geoPath,
  type GeoPermissibleObjects,
  type GeoProjection,
} from "d3-geo";
import { DOSSIER_T, type DossierTheme } from "./tokens";
import worldLandRaw from "./world-land.json";

export const INK = DOSSIER_T.color.ink;
export const PAPER = {
  ocean: DOSSIER_T.color.ocean,
  land: DOSSIER_T.color.land,
  landDark: DOSSIER_T.color.landDark,
  ink: INK,
};
export const DOSSIER_RGB = {
  red: "168,44,40",
  blue: "52,98,160",
  ochre: "196,150,60",
};

export const clamp = {
  extrapolateLeft: "clamp",
  extrapolateRight: "clamp",
} as const;

export const useSec = () => {
  const f = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  return { f, fps, width, height, s: f / fps, fr: (t: number) => Math.round(t * fps) };
};

export type EaseName = "io" | "soft" | "crash" | "over" | "out" | "in" | "lin";
export const DOSSIER_EZ: Record<EaseName, (u: number) => number> = {
  io: Easing.bezier(0.65, 0, 0.35, 1),
  soft: Easing.bezier(0.45, 0, 0.55, 1),
  crash: Easing.bezier(0.9, 0, 0.12, 1),
  over: Easing.out(Easing.back(1.5)),
  out: Easing.bezier(0.16, 1, 0.3, 1),
  in: Easing.bezier(0.7, 0, 0.84, 0),
  lin: (u) => u,
};

export type P2 = [number, number];
export type CK = {
  t: number;
  x: number;
  y: number;
  z: number;
  tilt?: number;
  roll?: number;
  e?: EaseName;
};
export type Shake = { t: number; amp: number; dur?: number };

export const camAt = (keys: CK[], s: number) => {
  const pick = (a: CK) => ({
    x: a.x,
    y: a.y,
    z: a.z,
    tilt: a.tilt ?? 0,
    roll: a.roll ?? 0,
  });
  if (keys.length === 0) return { x: 0, y: 0, z: 1, tilt: 0, roll: 0 };
  if (s <= keys[0].t) return pick(keys[0]);
  if (s >= keys[keys.length - 1].t) return pick(keys[keys.length - 1]);
  let i = 0;
  while (i < keys.length - 2 && s >= keys[i + 1].t) i++;
  const a = keys[i];
  const b = keys[i + 1];
  const u = DOSSIER_EZ[b.e ?? "io"]((s - a.t) / Math.max(1e-6, b.t - a.t));
  const L = (p: number, q: number) => p + (q - p) * u;
  return {
    x: L(a.x, b.x),
    y: L(a.y, b.y),
    z: Math.exp(L(Math.log(Math.max(0.01, a.z)), Math.log(Math.max(0.01, b.z)))),
    tilt: L(a.tilt ?? 0, b.tilt ?? 0),
    roll: L(a.roll ?? 0, b.roll ?? 0),
  };
};

/**
 * 3D Perspective Low-Angle Desk Camera with Perlin handheld drift & impact shakes.
 */
export const Cam3D: React.FC<{
  keys: CK[];
  shakes?: Shake[];
  hand?: number;
  maxBlur?: number;
  children: React.ReactNode;
}> = ({ keys, shakes = [], hand = 0.75, maxBlur = 5, children }) => {
  const { s, fps, width, height } = useSec();
  const c = camAt(keys, s);
  const p = camAt(keys, s - 1 / fps);
  const nx = noise2D("hx", s * 0.45, 0) * 10 * hand;
  const ny = noise2D("hy", 0, s * 0.42) * 7 * hand;
  const nr = noise2D("hr", s * 0.3, 4) * 0.25 * hand;
  let sx = 0;
  let sy = 0;
  let sr = 0;
  for (const sh of shakes) {
    const d = sh.dur ?? 0.5;
    if (s < sh.t || s > sh.t + d) continue;
    const k = (1 - (s - sh.t) / d) ** 2;
    sx += noise2D(`sx${sh.t}`, s * 22, 0) * sh.amp * k;
    sy += noise2D(`sy${sh.t}`, 0, s * 22) * sh.amp * 0.75 * k;
    sr += noise2D(`sr${sh.t}`, s * 18, 2) * sh.amp * 0.02 * k;
  }
  const vx = (c.x - p.x) * c.z;
  const vy = (c.y - p.y) * c.z;
  const vz = Math.abs(Math.log(Math.max(0.01, c.z) / Math.max(0.01, p.z))) * 500;
  const speedBlur = Math.min(maxBlur, (Math.hypot(vx, vy) / 28 + vz / 32));
  const cx0 = width / 2;
  const cy0 = height / 2;

  return (
    <AbsoluteFill style={{ overflow: "hidden", background: "#0c0a08" }}>
      <AbsoluteFill
        style={{
          perspective: 1500,
          perspectiveOrigin: "50% 50%",
          filter: speedBlur > 0.7 ? `blur(${speedBlur.toFixed(1)}px)` : undefined,
        }}
      >
        <div
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            transformOrigin: "0 0",
            transform: `translate(${(cx0 + sx + nx).toFixed(1)}px, ${(cy0 + sy + ny).toFixed(1)}px) rotateX(${c.tilt.toFixed(2)}deg) rotateZ(${(c.roll + sr + nr).toFixed(2)}deg) scale(${c.z.toFixed(4)}) translate(${(-c.x).toFixed(1)}px, ${(-c.y).toFixed(1)}px)`,
          }}
        >
          {children}
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

// ------------------------------------------------------------------ desk, lighting & film layers
export const ProDesk: React.FC<{ x0: number; y0: number; w: number; h: number }> = ({
  x0,
  y0,
  w,
  h,
}) => (
  <div
    style={{
      position: "absolute",
      left: x0,
      top: y0,
      width: w,
      height: h,
      backgroundImage: `url(${staticFile("dossier/desk_big.jpg")})`,
      backgroundSize: "100% 100%",
      backgroundRepeat: "no-repeat",
      backgroundColor: DOSSIER_T.color.desk,
    }}
  />
);

export const LampPools: React.FC<{
  pools: Array<{ x: number; y: number; r: number; a?: number }>;
}> = ({ pools }) => {
  const { s } = useSec();
  const fl = 1 + noise2D("lamp", s * 1.8, 0) * 0.03;
  return (
    <>
      {pools.map((p, i) => (
        <div
          key={i}
          style={{
            position: "absolute",
            left: p.x - p.r,
            top: p.y - p.r,
            width: p.r * 2,
            height: p.r * 2,
            borderRadius: "50%",
            background: `radial-gradient(circle, rgba(255,206,150,${((p.a ?? 0.24) * fl).toFixed(3)}) 0%, rgba(255,190,130,${((p.a ?? 0.24) * 0.45 * fl).toFixed(3)}) 40%, rgba(0,0,0,0) 70%)`,
            mixBlendMode: "soft-light",
            pointerEvents: "none",
          }}
        />
      ))}
    </>
  );
};

export const Blinds: React.FC<{
  x0?: number;
  y0?: number;
  w?: number;
  h?: number;
  angle?: number;
  op?: number;
}> = ({ x0 = -1200, y0 = -1200, w = 4400, h = 3400, angle = -24, op = 0.22 }) => {
  const { s } = useSec();
  const drift = s * 6;
  return (
    <div
      style={{
        position: "absolute",
        left: x0,
        top: y0,
        width: w,
        height: h,
        overflow: "hidden",
        pointerEvents: "none",
        mixBlendMode: "multiply",
        opacity: op,
      }}
    >
      <div
        style={{
          position: "absolute",
          left: -w * 0.5,
          top: -h * 0.5,
          width: w * 2,
          height: h * 2,
          transform: `rotate(${angle}deg) translateY(${drift.toFixed(1)}px)`,
          background:
            "repeating-linear-gradient(0deg, rgba(255,255,255,1) 0px, rgba(255,255,255,1) 80px, rgba(40,30,22,1) 114px, rgba(40,30,22,1) 132px, rgba(255,255,255,1) 162px)",
        }}
      />
    </div>
  );
};

export const DustBeam: React.FC<{ n?: number; op?: number }> = ({ n = 22, op = 1 }) => {
  const { s, width, height } = useSec();
  return (
    <AbsoluteFill style={{ pointerEvents: "none", mixBlendMode: "screen", opacity: op }}>
      <AbsoluteFill
        style={{
          background:
            "linear-gradient(118deg, rgba(255,214,160,0.12) 0%, rgba(255,214,160,0.05) 22%, rgba(0,0,0,0) 48%)",
        }}
      />
      <svg width={width} height={height} style={{ position: "absolute", inset: 0 }}>
        {Array.from({ length: n }, (_, i) => {
          const bx = random(`dmx${i}`) * width * 0.85;
          const by = random(`dmy${i}`) * height * 0.85;
          const r = 1.5 + random(`dmr${i}`) * 4;
          const x = bx + noise2D(`dnx${i}`, s * 0.08, i) * 140 + s * 8;
          const y = by + noise2D(`dny${i}`, i, s * 0.08) * 100 - s * 4;
          const tw = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(s * (0.8 + random(`dmt${i}`)) + i));
          return (
            <circle
              key={i}
              cx={x}
              cy={y}
              r={r}
              fill={`rgba(255,232,200,${(0.22 * tw).toFixed(3)})`}
            />
          );
        })}
      </svg>
    </AbsoluteFill>
  );
};

export const DepthOfField: React.FC<{ amt?: number }> = ({ amt = 4 }) => {
  if (amt < 0.3) return null;
  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      <div
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          right: 0,
          height: "28%",
          backdropFilter: `blur(${amt}px)`,
          WebkitMaskImage:
            "linear-gradient(180deg, #000 0%, rgba(0,0,0,0.5) 45%, rgba(0,0,0,0) 100%)",
          maskImage:
            "linear-gradient(180deg, #000 0%, rgba(0,0,0,0.5) 45%, rgba(0,0,0,0) 100%)",
        }}
      />
      <div
        style={{
          position: "absolute",
          left: 0,
          bottom: 0,
          right: 0,
          height: "22%",
          backdropFilter: `blur(${amt * 0.75}px)`,
          WebkitMaskImage: "linear-gradient(0deg, #000 0%, rgba(0,0,0,0) 100%)",
          maskImage: "linear-gradient(0deg, #000 0%, rgba(0,0,0,0) 100%)",
        }}
      />
    </AbsoluteFill>
  );
};

export const LightGrade: React.FC<{ v?: number }> = ({ v = 0.78 }) => (
  <AbsoluteFill style={{ pointerEvents: "none" }}>
    <AbsoluteFill
      style={{
        background:
          "radial-gradient(ellipse 62% 58% at 38% 36%, rgba(255,210,150,0.14) 0%, rgba(0,0,0,0) 70%)",
        mixBlendMode: "screen",
      }}
    />
    <AbsoluteFill
      style={{
        background: `radial-gradient(ellipse 78% 72% at 48% 48%, rgba(0,0,0,0) 38%, rgba(8,5,3,${v}) 100%)`,
      }}
    />
  </AbsoluteFill>
);

export const ThemeGrade: React.FC<{ theme: DossierTheme }> = ({ theme }) => (
  <AbsoluteFill
    style={{
      background: theme.grade,
      mixBlendMode: theme.gradeMode,
      opacity: theme.gradeOp,
      pointerEvents: "none",
    }}
  />
);

export const FilmLayer: React.FC<{ grainOpacity?: number }> = ({ grainOpacity = 0.16 }) => {
  const { f, width, height } = useSec();
  const flick = 1 + (random(`fl${f}`) - 0.5) * 0.04;
  const scratchX = random(`sc${Math.floor(f / 4)}`) > 0.88 ? random(`sx${Math.floor(f / 4)}`) * width : -20;
  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      <Img
        src={staticFile(`dossier/grain${f % 4}.png`)}
        style={{
          position: "absolute",
          inset: 0,
          width: "100%",
          height: "100%",
          objectFit: "cover",
          mixBlendMode: "overlay",
          opacity: grainOpacity,
        }}
      />
      <AbsoluteFill
        style={{ background: `rgba(255,236,200,${((flick - 1) * 0.5 + 0.01).toFixed(4)})` }}
      />
      {scratchX >= 0 && (
        <svg width={width} height={height} style={{ position: "absolute", inset: 0 }}>
          <line
            x1={scratchX}
            y1={0}
            x2={scratchX + 3}
            y2={height}
            stroke="rgba(235,225,200,0.09)"
            strokeWidth={1.3}
          />
        </svg>
      )}
    </AbsoluteFill>
  );
};

// ------------------------------------------------------------------ paper, pin, stamp, pen, string, tape
export const Pin: React.FC<{ x: number; y: number; color?: string }> = ({
  x,
  y,
  color = DOSSIER_T.color.red,
}) => (
  <div
    style={{
      position: "absolute",
      left: x - DOSSIER_T.shape.pin,
      top: y - DOSSIER_T.shape.pin,
      width: DOSSIER_T.shape.pin * 2,
      height: DOSSIER_T.shape.pin * 2,
      borderRadius: "50%",
      background: `radial-gradient(circle at 35% 35%, #e47066, ${color} 58%, #520d10)`,
      boxShadow: "2px 4px 6px rgba(0,0,0,0.6)",
      zIndex: 10,
    }}
  />
);

export const PaperCard: React.FC<{
  x: number;
  y: number;
  w: number;
  h: number;
  rot?: number;
  t0?: number;
  from?: [number, number, number];
  tape?: boolean;
  pin?: boolean;
  bg?: string;
  children?: React.ReactNode;
}> = ({
  x,
  y,
  w,
  h,
  rot = 0,
  t0 = 0,
  from = [0, -64, 6],
  tape = true,
  pin = false,
  bg,
  children,
}) => {
  const { f, fr, fps } = useSec();
  if (f < fr(t0)) return null;
  const p = spring({ frame: Math.max(0, f - fr(t0)), fps, config: DOSSIER_T.motion.printIn });
  const lift = Math.max(0, 1 - p);
  const tx = lift * from[0];
  const ty = lift * from[1];
  const r = rot + lift * from[2];
  const sc = 1 + 0.16 * lift;

  return (
    <div
      style={{
        position: "absolute",
        left: x - w / 2,
        top: y - h / 2,
        width: w,
        height: h,
        transform: `translate(${tx.toFixed(1)}px,${ty.toFixed(1)}px) rotate(${r.toFixed(2)}deg) scale(${sc.toFixed(4)})`,
        opacity: Math.min(1, p * 3.2),
      }}
    >
      <div
        style={{
          position: "absolute",
          inset: 0,
          boxShadow: `${(14 + 34 * lift).toFixed(0)}px ${(22 + 56 * lift).toFixed(0)}px ${(28 + 56 * lift).toFixed(0)}px rgba(0,0,0,${(0.62 - 0.2 * lift).toFixed(2)}), 2px 3px 6px rgba(0,0,0,0.48)`,
        }}
      />
      <div
        style={{
          position: "absolute",
          inset: 0,
          background: bg ?? DOSSIER_T.color.paper,
          overflow: "hidden",
        }}
      >
        <Img
          src={staticFile("dossier/paper_fiber.jpg")}
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            objectFit: "cover",
            mixBlendMode: "multiply",
            opacity: 0.9,
          }}
        />
        <div
          style={{
            position: "absolute",
            inset: 0,
            background:
              "linear-gradient(112deg, rgba(255,250,236,0.24) 0%, rgba(0,0,0,0) 38%, rgba(0,0,0,0) 70%, rgba(40,25,10,0.18) 100%)",
            pointerEvents: "none",
          }}
        />
        <div
          style={{
            position: "absolute",
            inset: 0,
            boxShadow: "inset 0 0 54px rgba(90,60,25,0.34), inset 0 0 5px rgba(70,45,20,0.45)",
            pointerEvents: "none",
          }}
        />
        {children}
      </div>
      {tape && (
        <>
          <div
            style={{
              position: "absolute",
              left: -30,
              top: -14,
              width: 118,
              height: 36,
              transform: "rotate(-38deg)",
              background: "rgba(226,214,178,0.68)",
              boxShadow: "0 1px 3px rgba(0,0,0,0.25)",
            }}
          />
          <div
            style={{
              position: "absolute",
              right: -30,
              top: -14,
              width: 118,
              height: 36,
              transform: "rotate(38deg)",
              background: "rgba(226,214,178,0.68)",
              boxShadow: "0 1px 3px rgba(0,0,0,0.25)",
            }}
          />
        </>
      )}
      {pin && <Pin x={w / 2} y={20} />}
    </div>
  );
};

export const Stamp: React.FC<{
  text: string;
  t: number;
  x: number;
  y: number;
  rot?: number;
  size?: number;
  color?: string;
}> = ({ text, t, x, y, rot = -9, size = 56, color = DOSSIER_T.color.red }) => {
  const { f, fr, fps } = useSec();
  if (f < fr(t)) return null;
  const p = spring({ frame: f - fr(t), fps, config: { damping: 14, stiffness: 420, mass: 0.5 } });
  const sc = interpolate(p, [0, 1], [2.1, 1]);
  const op = interpolate(p, [0, 0.4], [0, 0.92], clamp);
  return (
    <div
      style={{
        position: "absolute",
        left: x,
        top: y,
        transform: `translate(-50%,-50%) rotate(${rot}deg) scale(${sc.toFixed(3)})`,
        opacity: op,
        border: `5px solid ${color}`,
        outline: `2px solid ${color}`,
        outlineOffset: 4,
        color,
        fontFamily: DOSSIER_T.font.mono,
        fontWeight: 700,
        fontSize: size,
        letterSpacing: "0.14em",
        padding: "6px 20px",
        whiteSpace: "nowrap",
        mixBlendMode: "multiply",
      }}
    >
      {text}
    </div>
  );
};

export const wobblyEllipse = (cx: number, cy: number, rx: number, ry: number, seed = 1) => {
  const pts: string[] = [];
  const N = 60;
  for (let i = 0; i <= N; i++) {
    const a = -2.2 + (i / N) * Math.PI * 2.12;
    const w = 1 + 0.035 * Math.sin(a * 3 + seed) + 0.02 * Math.sin(a * 7 + seed * 2);
    const drift = 1 + (i / N) * 0.04;
    pts.push(`${(cx + Math.cos(a) * rx * w * drift).toFixed(1)},${(cy + Math.sin(a) * ry * w).toFixed(1)}`);
  }
  return "M" + pts.join("L");
};

export const PenPath: React.FC<{
  d: string;
  t: number;
  dur: number;
  width?: number;
  color?: string;
}> = ({ d, t, dur, width = 5, color = DOSSIER_T.color.red }) => {
  const { s } = useSec();
  const p = interpolate(s, [t, t + dur], [0, 1], { ...clamp, easing: Easing.inOut(Easing.quad) });
  if (p <= 0) return null;
  return (
    <path
      d={d}
      pathLength={1}
      strokeDasharray="1 1"
      strokeDashoffset={1 - p}
      fill="none"
      stroke={color}
      strokeWidth={width}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  );
};

export const StringLine: React.FC<{
  a: P2;
  b: P2;
  t: number;
  dur: number;
  sag?: number;
  color?: string;
}> = ({ a, b, t, dur, sag = 72, color = DOSSIER_T.color.red }) => {
  const { s } = useSec();
  const p = interpolate(s, [t, t + dur], [0, 1], { ...clamp, easing: DOSSIER_EZ.out });
  if (p <= 0) return null;
  const sway =
    Math.sin((s - t) * 6.5) * 9 * interpolate(s, [t + dur, t + dur + 0.9], [1, 0], clamp);
  const c: P2 = [(a[0] + b[0]) / 2, Math.max(a[1], b[1]) + sag + sway];
  const d = `M${a[0]},${a[1]} Q${c[0]},${c[1]} ${b[0]},${b[1]}`;
  return (
    <g>
      <path
        d={d}
        pathLength={1}
        strokeDasharray="1 1"
        strokeDashoffset={1 - p}
        fill="none"
        stroke="rgba(0,0,0,0.45)"
        strokeWidth={4.5}
        transform="translate(3,6)"
      />
      <path
        d={d}
        pathLength={1}
        strokeDasharray="1 1"
        strokeDashoffset={1 - p}
        fill="none"
        stroke={color}
        strokeWidth={3.4}
      />
    </g>
  );
};

const CW = 0.65;
export const SvgTape: React.FC<{
  x: number;
  y: number;
  text: string;
  t: number;
  cps?: number;
  size?: number;
  red?: boolean;
  anchor?: "start" | "end" | "middle";
}> = ({ x, y, text, t, cps = 30, size = 24, red = false, anchor = "start" }) => {
  const { s } = useSec();
  if (s < t) return null;
  const n = Math.min(text.length, Math.floor((s - t) * cps) + 1);
  const done = n >= text.length;
  const cur = !done || Math.floor(s * 4) % 2 === 0 ? "_" : " ";
  const w = (text.length + 1) * size * CW + size * 0.85;
  const h = size * 1.48;
  const x0 = anchor === "start" ? x : anchor === "end" ? x - w : x - w / 2;
  const open = interpolate(s, [t - 0.02, t + 0.14], [0, 1], { ...clamp, easing: DOSSIER_EZ.out });
  return (
    <g>
      <rect x={x0 + 3} y={y - h / 2 + 4} width={w * open} height={h} fill="rgba(0,0,0,0.35)" />
      <rect x={x0} y={y - h / 2} width={w * open} height={h} fill={red ? DOSSIER_T.color.red : DOSSIER_T.color.tape} />
      <text
        x={x0 + size * 0.42}
        y={y + size * 0.34}
        fontFamily={DOSSIER_T.font.mono}
        fontWeight={700}
        fontSize={size}
        letterSpacing="0.08em"
        fill={red ? "#f6eee0" : DOSSIER_T.color.tapeText}
        style={{ whiteSpace: "pre" }}
      >
        {text.slice(0, n) + cur}
      </text>
    </g>
  );
};

export const Leader: React.FC<{
  a: P2;
  b: P2;
  t: number;
  text: string;
  size?: number;
  red?: boolean;
  anchor?: "start" | "end";
}> = ({ a, b, t, text, size = 22, red, anchor = "start" }) => {
  const { s } = useSec();
  if (s < t) return null;
  const p = interpolate(s, [t, t + 0.3], [0, 1], { ...clamp, easing: DOSSIER_EZ.io });
  const ring = interpolate(s, [t, t + 0.25], [0, 1], { ...clamp, easing: DOSSIER_EZ.over });
  return (
    <g>
      <circle cx={a[0]} cy={a[1]} r={8 * ring} fill="none" stroke={INK} strokeWidth={2.5} />
      <circle cx={a[0]} cy={a[1]} r={3.5 * ring} fill={INK} />
      <path
        d={`M${a[0]},${a[1]} L${b[0]},${b[1]}`}
        pathLength={1}
        strokeDasharray="1 1"
        strokeDashoffset={1 - p}
        stroke={INK}
        strokeWidth={2.2}
        fill="none"
      />
      <SvgTape
        x={b[0] + (anchor === "start" ? 6 : -6)}
        y={b[1]}
        text={text}
        t={t + 0.22}
        size={size}
        red={red}
        anchor={anchor}
      />
    </g>
  );
};

export const Engrave: React.FC<{
  x: number;
  y: number;
  text: string;
  t: number;
  size?: number;
  italic?: boolean;
  op?: number;
}> = ({ x, y, text, t, size = 28, italic = false, op = 0.65 }) => {
  const { s } = useSec();
  const p = interpolate(s, [t, t + 0.85], [0, 1], { ...clamp, easing: DOSSIER_EZ.out });
  if (p <= 0) return null;
  return (
    <text
      x={x}
      y={y}
      textAnchor="middle"
      fontFamily={DOSSIER_T.font.serif}
      fontStyle={italic ? "italic" : undefined}
      fontSize={size}
      letterSpacing={`${(0.14 + 0.28 * p).toFixed(3)}em`}
      fill={`rgba(40,28,16,${(op * p).toFixed(3)})`}
    >
      {text}
    </text>
  );
};

// ------------------------------------------------------------------ split-flap mechanical calendar
export type Flip = { t: number; ch: string };

export const flipSeq = (
  init: string,
  final: string,
  tLand: number,
  spins: number,
  step: number,
  set: string[],
  key: string
): Flip[] => {
  const out: Flip[] = [{ t: -10, ch: init }];
  for (let i = 0; i < spins; i++) {
    out.push({
      t: tLand - (spins - i) * step,
      ch: set[Math.floor(random(`${key}${i}`) * set.length)],
    });
  }
  out.push({ t: tLand, ch: final });
  return out;
};

export const FlapCell: React.FC<{
  seq: Flip[];
  w: number;
  h: number;
  size: number;
  dur?: number;
  font?: string;
}> = ({ seq, w, h, size, dur = 0.13, font = DOSSIER_T.font.serif }) => {
  const { s } = useSec();
  let i = 0;
  for (let k = 0; k < seq.length; k++) {
    if (seq[k].t <= s) i = k;
  }
  const cur = seq[i].ch;
  const prev = i > 0 ? seq[i - 1].ch : cur;
  const p = i > 0 ? Math.min(1, (s - seq[i].t) / dur) : 1;

  const half = (ch: string, top: boolean, extra?: React.CSSProperties, shade = 0) => (
    <div
      style={{
        position: "absolute",
        left: 0,
        top: top ? 0 : h / 2,
        width: w,
        height: h / 2,
        overflow: "hidden",
        borderRadius: top ? "8px 8px 0 0" : "0 0 8px 8px",
        background: top
          ? "linear-gradient(180deg,#2c2620,#1d1915)"
          : "linear-gradient(180deg,#191511,#231e19)",
        backfaceVisibility: "hidden",
        ...extra,
      }}
    >
      <div
        style={{
          position: "absolute",
          left: 0,
          top: top ? 0 : -h / 2,
          width: w,
          height: h,
          lineHeight: `${h}px`,
          textAlign: "center",
          fontFamily: font,
          fontWeight: 700,
          fontSize: size,
          color: "#efe4cc",
          letterSpacing: "0.02em",
        }}
      >
        {ch}
      </div>
      {shade > 0 && (
        <div style={{ position: "absolute", inset: 0, background: `rgba(0,0,0,${shade})` }} />
      )}
    </div>
  );

  return (
    <div style={{ position: "relative", width: w, height: h, perspective: 600 }}>
      {half(cur, true)}
      {half(p < 1 ? prev : cur, false, undefined, p < 0.5 ? 0 : 0.35 * (1 - p))}
      {p < 0.5
        ? half(prev, true, { transformOrigin: "50% 100%", transform: `rotateX(${-180 * p}deg)` }, p * 0.9)
        : null}
      {p >= 0.5 && p < 1
        ? half(
            cur,
            false,
            { transformOrigin: "50% 0%", transform: `rotateX(${180 * (1 - p)}deg)` },
            (1 - p) * 0.9
          )
        : null}
      <div style={{ position: "absolute", left: 0, top: h / 2 - 1.5, width: w, height: 3, background: "#0b0908" }} />
      <div style={{ position: "absolute", left: -3, top: h / 2 - 7, width: 6, height: 14, background: "#6d5a3c", borderRadius: 2 }} />
      <div style={{ position: "absolute", right: -3, top: h / 2 - 7, width: 6, height: 14, background: "#6d5a3c", borderRadius: 2 }} />
    </div>
  );
};

// ------------------------------------------------------------------ geometry & real d3-geo brass globe
export const fixWinding = <G extends GeoJSON.Geometry>(g: G): G => {
  const fixPoly = (rings: number[][][]) =>
    geoArea({ type: "Polygon", coordinates: rings } as GeoJSON.Polygon) > 2 * Math.PI
      ? rings.map((r) => r.slice().reverse())
      : rings;
  if (g.type === "Polygon") {
    return { ...g, coordinates: fixPoly((g as GeoJSON.Polygon).coordinates) };
  }
  if (g.type === "MultiPolygon") {
    return {
      ...g,
      coordinates: (g as GeoJSON.MultiPolygon).coordinates.map(fixPoly),
    };
  }
  return g;
};

const WORLD_LAND: GeoPermissibleObjects = {
  type: "FeatureCollection",
  features: ((worldLandRaw as unknown as GeoJSON.FeatureCollection).features || []).map((f) => ({
    ...f,
    geometry: fixWinding(f.geometry),
  })),
};

const GRAT = geoGraticule().step([15, 15])();

export const computeGreatCircleMiles = (a: P2, b: P2): number => {
  const rad = geoDistance(a, b);
  return Math.round(rad * 3958.8);
};

export const geoDense = (pts: P2[], step = 0.02): P2[] => {
  const out: P2[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const d = geoDistance(pts[i], pts[i + 1]);
    const n = Math.max(2, Math.ceil(d / step));
    const ip = geoInterpolate(pts[i], pts[i + 1]);
    for (let k = 0; k < n; k++) out.push(ip(k / n) as P2);
  }
  out.push(pts[pts.length - 1]);
  return out;
};

export const along = (pts: P2[], u: number): { p: P2; ang: number; i: number } => {
  if (pts.length < 2) return { p: pts[0] || [0, 0], ang: 0, i: 0 };
  const L: number[] = [0];
  for (let i = 1; i < pts.length; i++) {
    L.push(L[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  }
  const tot = L[L.length - 1];
  const d = Math.max(0, Math.min(1, u)) * tot;
  let i = 1;
  while (i < pts.length - 1 && L[i] < d) i++;
  const a = pts[i - 1];
  const b = pts[i];
  const k = (d - L[i - 1]) / Math.max(1e-6, L[i] - L[i - 1]);
  return {
    p: [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k],
    ang: (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI,
    i,
  };
};

export const subPath = (pts: P2[], u0: number, u1: number): P2[] => {
  if (u1 <= u0 || pts.length < 2) return [];
  const a = along(pts, u0);
  const b = along(pts, u1);
  return [a.p, ...pts.slice(a.i, b.i), b.p];
};

export const dOf = (pts: P2[]) =>
  pts.length < 2 ? "" : "M" + pts.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join("L");

export type GlobeCtx = {
  proj: GeoProjection;
  path: ReturnType<typeof geoPath>;
  vis: (ll: P2) => boolean;
  P: (ll: P2) => P2 | null;
  R: number;
};

/**
 * Vintage Brass-Ringed Engraved Earth Globe rendered via real `d3-geo` geoOrthographic.
 */
export const DossierGlobe: React.FC<{
  cx: number;
  cy: number;
  R: number;
  lon: number;
  lat: number;
  id: string;
  children?: (g: GlobeCtx) => React.ReactNode;
}> = ({ cx, cy, R, lon, lat, id, children }) => {
  const proj = geoOrthographic()
    .scale(R)
    .translate([0, 0])
    .rotate([-lon, -lat, 0])
    .clipAngle(90)
    .precision(0.8);
  const path = geoPath(proj);
  const sphere = path({ type: "Sphere" }) ?? "";
  const landD = path(WORLD_LAND) ?? "";
  const g: GlobeCtx = {
    proj,
    path,
    R,
    vis: (ll) => geoDistance(ll, [lon, lat]) < Math.PI / 2 - 0.03,
    P: (ll) => {
      const pt = proj(ll);
      return pt ? [pt[0], pt[1]] : null;
    },
  };

  return (
    <svg
      width={10}
      height={10}
      style={{ position: "absolute", left: cx, top: cy, overflow: "visible" }}
    >
      <defs>
        <clipPath id={`sph${id}`}>
          <path d={sphere} />
        </clipPath>
        <pattern id={`eng${id}`} width={9} height={9} patternUnits="userSpaceOnUse">
          <line x1={0} y1={4.5} x2={9} y2={4.5} stroke="rgba(60,45,28,0.16)" strokeWidth={1.2} />
        </pattern>
        <pattern id={`pap${id}`} width={1024} height={1024} patternUnits="userSpaceOnUse">
          <image href={staticFile("dossier/paper_fiber.jpg")} width={1024} height={1024} />
        </pattern>
        <radialGradient id={`limb${id}`} cx="38%" cy="34%" r="70%">
          <stop offset="0%" stopColor="rgba(255,244,215,0.34)" />
          <stop offset="40%" stopColor="rgba(255,244,215,0)" />
          <stop offset="78%" stopColor="rgba(25,14,6,0.34)" />
          <stop offset="100%" stopColor="rgba(15,8,3,0.78)" />
        </radialGradient>
        <radialGradient id={`gsh${id}`}>
          <stop offset="0%" stopColor="rgba(0,0,0,0.72)" />
          <stop offset="60%" stopColor="rgba(0,0,0,0.34)" />
          <stop offset="100%" stopColor="rgba(0,0,0,0)" />
        </radialGradient>
        <linearGradient id={`brass${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#e8c983" />
          <stop offset="45%" stopColor="#a47b3a" />
          <stop offset="100%" stopColor="#4a3215" />
        </linearGradient>
      </defs>

      {/* Contact shadow on desk */}
      <ellipse cx={R * 0.2} cy={R * 0.98} rx={R * 1.05} ry={R * 0.28} fill={`url(#gsh${id})`} />
      {/* Ocean base */}
      <path d={sphere} fill={PAPER.ocean} />
      <g clipPath={`url(#sph${id})`}>
        <rect
          x={-R * 1.1}
          y={-R * 1.1}
          width={R * 2.2}
          height={R * 2.2}
          fill={`url(#pap${id})`}
          opacity={0.55}
          style={{ mixBlendMode: "multiply" }}
        />
        <rect
          x={-R * 1.1}
          y={-R * 1.1}
          width={R * 2.2}
          height={R * 2.2}
          fill={`url(#eng${id})`}
        />
      </g>
      <path d={path(GRAT) ?? ""} fill="none" stroke="rgba(50,38,24,0.28)" strokeWidth={1.2} />
      {/* Coastal water-lines */}
      {[10, 4.5].map((o) => (
        <g key={o}>
          <path
            d={landD}
            fill="none"
            stroke="rgba(52,38,22,0.24)"
            strokeWidth={o * 2 + 1.2}
            strokeLinejoin="round"
          />
          <path
            d={landD}
            fill="none"
            stroke={PAPER.ocean}
            strokeWidth={o * 2 - 1.2}
            strokeLinejoin="round"
          />
        </g>
      ))}
      <path d={landD} fill={PAPER.land} />
      <path
        d={landD}
        fill={`url(#pap${id})`}
        opacity={0.58}
        style={{ mixBlendMode: "multiply" }}
      />
      <path
        d={landD}
        fill="none"
        stroke="rgba(40,28,16,0.86)"
        strokeWidth={1.6}
        strokeLinejoin="round"
      />
      {children ? children(g) : null}
      {/* Limb lighting & rim */}
      <path d={sphere} fill={`url(#limb${id})`} />
      <path d={sphere} fill="none" stroke="rgba(30,20,10,0.9)" strokeWidth={3} />
      {/* Engraved brass meridian arc with degree ticks & rivets */}
      <g>
        <path
          d={`M${-R * 1.07},0 A${R * 1.07},${R * 1.07} 0 1,1 ${R * 1.07},0`}
          fill="none"
          stroke="rgba(0,0,0,0.45)"
          strokeWidth={20}
          transform="translate(10,14)"
        />
        <path
          d={`M${-R * 1.07},0 A${R * 1.07},${R * 1.07} 0 1,1 ${R * 1.07},0`}
          fill="none"
          stroke={`url(#brass${id})`}
          strokeWidth={18}
        />
        {Array.from({ length: 37 }, (_, i) => {
          const a = Math.PI + (i / 36) * Math.PI;
          return (
            <line
              key={i}
              x1={Math.cos(a) * R * 1.046}
              y1={Math.sin(a) * R * 1.046}
              x2={Math.cos(a) * R * (i % 3 === 0 ? 1.09 : 1.074)}
              y2={Math.sin(a) * R * (i % 3 === 0 ? 1.09 : 1.074)}
              stroke="#3a2610"
              strokeWidth={1.8}
            />
          );
        })}
        <circle cx={-R * 1.07} cy={0} r={13} fill={DOSSIER_T.color.brass} stroke="#3a2610" strokeWidth={2.5} />
        <circle cx={R * 1.07} cy={0} r={13} fill={DOSSIER_T.color.brass} stroke="#3a2610" strokeWidth={2.5} />
      </g>
    </svg>
  );
};

export const RoutePro: React.FC<{
  pts: P2[];
  u: number;
  color?: string;
  width?: number;
  dash?: string;
}> = ({ pts, u, color = DOSSIER_T.color.red, width = 5, dash = "13 8" }) => {
  if (u <= 0 || pts.length < 2) return null;
  const part = subPath(pts, 0, u);
  const head = along(pts, u).p;
  return (
    <g>
      <path
        d={dOf(part)}
        fill="none"
        stroke="rgba(0,0,0,0.28)"
        strokeWidth={width + 2.5}
        strokeDasharray={dash}
        transform="translate(2,3)"
      />
      <path
        d={dOf(part)}
        fill="none"
        stroke={color}
        strokeWidth={width}
        strokeDasharray={dash}
        strokeLinecap="round"
      />
      <circle cx={head[0]} cy={head[1]} r={width * 1.5} fill={color} stroke={INK} strokeWidth={2} />
    </g>
  );
};

export const PulsePro: React.FC<{
  x: number;
  y: number;
  t: number;
  r?: number;
  color?: string;
}> = ({ x, y, t, r = 10, color = DOSSIER_T.color.red }) => {
  const { s } = useSec();
  if (s < t) return null;
  const pop = interpolate(s, [t, t + 0.3], [0, 1], { ...clamp, easing: DOSSIER_EZ.over });
  return (
    <g transform={`translate(${x},${y})`}>
      {[0, 0.6].map((o, i) => {
        const ph = ((s - t + o) % 1.2) / 1.2;
        return (
          <circle
            key={i}
            r={r * (1 + ph * 3)}
            fill="none"
            stroke={color}
            strokeWidth={3}
            opacity={(1 - ph) * pop}
          />
        );
      })}
      <circle r={r * pop} fill={color} stroke={INK} strokeWidth={2.5} />
      <circle r={r * 0.35 * pop} fill="#f3e9d2" />
    </g>
  );
};

// ------------------------------------------------------------------ living engraved props & dioramas
export const Wisps: React.FC<{
  x: number;
  y: number;
  n?: number;
  height?: number;
  color?: string;
  width?: number;
  drift?: number;
  seed?: string;
}> = ({ x, y, n = 3, height = 220, color = "235,228,214", width = 9, drift = 46, seed = "w" }) => {
  const { s } = useSec();
  return (
    <g>
      {Array.from({ length: n }, (_, j) => {
        const pts: P2[] = [];
        const ph = (s * 0.35 + j / n) % 1;
        for (let i = 0; i <= 14; i++) {
          const v = i / 14;
          const yy = y - v * height - ph * 36;
          const xx =
            x +
            (j - (n - 1) / 2) * 14 +
            noise2D(`${seed}${j}`, v * 2 - s * 0.5, j) * drift * v +
            v * drift * 0.35;
          pts.push([xx, yy]);
        }
        return (
          <g key={j}>
            <path
              d={dOf(pts)}
              fill="none"
              stroke={`rgba(${color},0.10)`}
              strokeWidth={width * 2.2}
              strokeLinecap="round"
            />
            <path
              d={dOf(pts)}
              fill="none"
              stroke={`rgba(${color},0.22)`}
              strokeWidth={width}
              strokeLinecap="round"
              strokeDasharray={`${height * 0.5} ${height * 0.2}`}
              strokeDashoffset={-s * 55}
            />
          </g>
        );
      })}
    </g>
  );
};

export const CoffeeCup: React.FC<{ x: number; y: number; r?: number }> = ({ x, y, r = 74 }) => (
  <svg
    width={r * 4}
    height={r * 5}
    viewBox={`${-r * 2} ${-r * 3.2} ${r * 4} ${r * 5}`}
    style={{ position: "absolute", left: x - r * 2, top: y - r * 3.2, overflow: "visible", pointerEvents: "none" }}
  >
    <ellipse cx={8} cy={14} rx={r * 1.1} ry={r * 1.05} fill="rgba(0,0,0,0.52)" />
    <path d={`M${r * 0.72},${-r * 0.14} L${r * 1.32},${-r * 0.14} Q${r * 1.48},0 ${r * 1.32},${r * 0.14} L${r * 0.72},${r * 0.14} Z`} fill="#cfc2a4" stroke="#2c241b" strokeWidth={3} />
    <circle cx={0} cy={0} r={r} fill="#d6c9ac" stroke="#2c241b" strokeWidth={3} />
    <circle cx={0} cy={0} r={r * 0.78} fill="#1d120a" />
    <ellipse cx={-r * 0.22} cy={-r * 0.22} rx={r * 0.34} ry={r * 0.18} fill="rgba(255,220,170,0.14)" transform="rotate(-25)" />
    <Wisps x={0} y={-r * 0.2} n={3} height={r * 2.8} width={8} drift={34} seed="cup" />
  </svg>
);

export const SkyEngraved: React.FC<{ w: number; hz: number; night?: boolean }> = ({ w, hz, night }) => (
  <g>
    <rect width={w} height={hz} fill={night ? "#b9ad93" : "#ece3cc"} />
    {Array.from({ length: Math.ceil(hz / (night ? 6 : 9)) }, (_, i) => {
      const y = i * (night ? 6 : 9);
      const k = 1 - y / hz;
      return (
        <line
          key={i}
          x1={0}
          y1={y}
          x2={w}
          y2={y}
          stroke={`rgba(40,30,20,${((night ? 0.52 : 0.2) * k + (night ? 0.1 : 0)).toFixed(3)})`}
          strokeWidth={night ? 1.5 : 1.1}
        />
      );
    })}
  </g>
);

export const Skyline: React.FC<{
  w: number;
  hz: number;
  s: number;
  seed?: string;
  speed?: number;
  scale?: number;
  tone?: string;
}> = ({ w, hz, s, seed = "sk", speed = 0, scale = 1, tone = "#2b231b" }) => {
  const off = (s * speed) % 400;
  const count = Math.ceil(w / (70 * scale)) + 6;
  return (
    <g transform={`translate(${-off},0)`}>
      {Array.from({ length: count }, (_, i) => {
        const bx = i * 70 * scale - 140;
        const bw = (50 + random(`${seed}w${i}`) * 40) * scale;
        const bh = (72 + random(`${seed}h${i}`) * 165) * scale;
        return (
          <g key={i}>
            <rect x={bx} y={hz - bh} width={bw} height={bh} fill={tone} />
            {Array.from({ length: Math.floor(bh / (24 * scale)) * 3 }, (_, k) => {
              const col = k % 3;
              const row = Math.floor(k / 3);
              const on = random(`${seed}${i}-${k}-${Math.floor(s / 2.5 + random(`${seed}p${i}${k}`) * 4)}`) > 0.65;
              return on ? (
                <rect
                  key={k}
                  x={bx + 8 * scale + (col * (bw - 16 * scale)) / 3}
                  y={hz - bh + 12 * scale + row * 24 * scale}
                  width={7 * scale}
                  height={9 * scale}
                  fill={`rgba(255,214,140,${(0.75 + 0.18 * Math.sin(s * 3 + k)).toFixed(2)})`}
                />
              ) : null;
            })}
          </g>
        );
      })}
    </g>
  );
};

export const Rain: React.FC<{ w: number; h: number; s: number; n?: number; op?: number }> = ({
  w,
  h,
  s,
  n = 70,
  op = 0.45,
}) => (
  <g>
    {Array.from({ length: n }, (_, i) => {
      const near = i % 3 === 0;
      const sp = near ? 1400 : 950;
      const L = near ? 38 : 22;
      const x0 = random(`drx${i}`) * (w + 160) - 80;
      const y = ((random(`dry${i}`) * (h + L) + s * sp) % (h + L)) - L;
      return (
        <line
          key={i}
          x1={x0 + y * 0.2}
          y1={y}
          x2={x0 + (y + L) * 0.2}
          y2={y + L}
          stroke={`rgba(235,228,212,${((near ? 0.55 : 0.3) * op).toFixed(2)})`}
          strokeWidth={near ? 1.8 : 1.1}
          strokeLinecap="round"
        />
      );
    })}
  </g>
);

export const StreetLamp: React.FC<{ x: number; y: number; s: number; h?: number }> = ({
  x,
  y,
  s,
  h = 200,
}) => {
  const fl = 0.82 + 0.18 * (0.5 + 0.5 * noise2D("slamp", s * 6, x));
  return (
    <g>
      <polygon
        points={`${x},${y - h + 16} ${x - 110},${y} ${x + 110},${y}`}
        fill={`rgba(255,220,150,${(0.18 * fl).toFixed(3)})`}
      />
      <rect x={x - 3} y={y - h} width={6} height={h} fill={INK} />
      <path
        d={`M${x - 14},${y - h + 18} L${x - 10},${y - h - 6} L${x + 10},${y - h - 6} L${x + 14},${y - h + 18} Z`}
        fill={`rgba(255,226,160,${(0.9 * fl).toFixed(2)})`}
        stroke={INK}
        strokeWidth={2.5}
      />
    </g>
  );
};

export const VintageCar: React.FC<{
  x: number;
  y: number;
  s: number;
  sc?: number;
  speed?: number;
}> = ({ x, y, s, sc = 0.72, speed = 150 }) => {
  const rot = ((s * speed) / (2 * Math.PI * 22)) * 360;
  const bob = Math.sin(s * 9) * 1.1;
  return (
    <g transform={`translate(${x},${y}) scale(${sc})`}>
      <polygon points={`145,${-32 + bob} 440,-62 440,12`} fill="rgba(255,230,170,0.22)" />
      <g transform={`translate(0,${bob})`}>
        <path
          d="M-140,-20 Q-150,-40 -120,-46 L-70,-50 Q-50,-92 10,-94 Q60,-94 80,-54 L130,-48 Q160,-44 156,-20 Z"
          fill="#2e251c"
          stroke={INK}
          strokeWidth={3}
        />
        <path
          d="M-40,-54 Q-30,-84 8,-86 L8,-54 Z M18,-86 Q55,-84 68,-54 L18,-54 Z"
          fill="rgba(240,230,205,0.5)"
        />
        <circle cx={150} cy={-34} r={7} fill="#f6e2a8" />
      </g>
      {[-92, 96].map((wx) => (
        <g key={wx} transform={`translate(${wx},-10) rotate(${rot})`}>
          <circle r={22} fill="#3b3024" stroke={INK} strokeWidth={3} />
          <line x1={-18} y1={0} x2={18} y2={0} stroke="#8f7f62" strokeWidth={2} />
          <line x1={0} y1={-18} x2={0} y2={18} stroke="#8f7f62" strokeWidth={2} />
        </g>
      ))}
    </g>
  );
};

export const WaveRow: React.FC<{
  y: number;
  x0: number;
  x1: number;
  amp: number;
  wl: number;
  speed: number;
  width?: number;
  op?: number;
}> = ({ y, x0, x1, amp, wl, speed, width = 2, op = 0.6 }) => {
  const { s } = useSec();
  const off = (s * speed) % wl;
  const pts: string[] = [];
  for (let x = x0 - wl - off; x <= x1 + wl; x += wl / 8) {
    const v = ((x + off) / wl) * Math.PI * 2;
    pts.push(`${x.toFixed(1)},${(y - Math.abs(Math.sin(v)) * amp).toFixed(1)}`);
  }
  return (
    <path
      d={"M" + pts.join("L")}
      fill="none"
      stroke={`rgba(42,32,22,${op})`}
      strokeWidth={width}
      strokeLinejoin="round"
    />
  );
};

export const ShipPro: React.FC<{ x: number; y: number; size?: number; seed?: number }> = ({
  x,
  y,
  size = 110,
  seed = 0,
}) => {
  const { s } = useSec();
  const bob = Math.sin(s * 2.1 + seed) * 2.4;
  const roll = Math.sin(s * 1.6 + seed * 2) * 1.8;
  const k = size / 120;
  return (
    <g transform={`translate(${x},${y + bob}) rotate(${roll}) scale(${k})`}>
      <ellipse cx={4} cy={16} rx={70} ry={7} fill="rgba(20,12,6,0.28)" />
      <path d="M-64,0 L66,0 Q70,-2 74,-6 L58,14 L-56,14 Q-62,8 -64,0 Z" fill={INK} />
      <path d="M-40,0 L-40,-12 L-12,-12 L-12,-22 L14,-22 L14,-12 L34,-12 L34,0 Z" fill="#5b4a36" stroke={INK} strokeWidth={2.5} />
      <rect x={-4} y={-38} width={4} height={16} fill={INK} />
      <path d="M-10,-34 L8,-34" stroke={INK} strokeWidth={2.5} />
      <path d="M18,-12 L22,-24 L30,-24 L30,-12 Z" fill={INK} />
    </g>
  );
};
