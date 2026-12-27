// Custom cinema film transitions for Remotion 4.0.548.
// Modeled on documentary editing craft (whip-pan, crash-zoom light burn, rack focus, shutter snap).
// Strict determinism: ONLY useCurrentFrame / interpolate / Easing. Zero SVG turbulence CPU filters.
import React from "react";
import { AbsoluteFill, Easing, Img, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import type {
  TransitionPresentation,
  TransitionPresentationComponentProps,
} from "@remotion/transitions";
import { fade } from "@remotion/transitions/fade";

export type CinemaTransitionType =
  | "whip-pan"
  | "crash-zoom-burn"
  | "rack-focus"
  | "shutter-snap"
  | "fade";

const WHIP_EASE = Easing.bezier(0.76, 0, 0.24, 1);
const CRASH_EASE = Easing.bezier(0.84, 0, 0.16, 1);
const SETTLE_EASE = Easing.bezier(0.16, 1, 0.3, 1);

type WhipPanProps = {
  direction?: "left" | "right" | "up";
};

const WhipPanPresentation: React.FC<TransitionPresentationComponentProps<WhipPanProps>> = ({
  children,
  presentationDirection,
  presentationProgress,
  passedProps,
}) => {
  const dir = passedProps.direction || "left";
  const isExiting = presentationDirection === "exiting";
  const p = WHIP_EASE(Math.min(1, Math.max(0, presentationProgress)));

  // Directional blur arcs sharply at midpoint (0 -> 9px -> 0) for crisp film whip energy
  const midCurve = Math.sin(presentationProgress * Math.PI);
  const blurPx = midCurve * 9;
  const rollSign = dir === "right" ? 1 : -1;
  const rollDeg = isExiting
    ? rollSign * interpolate(p, [0, 1], [0, -1.6])
    : rollSign * interpolate(p, [0, 1], [1.6, 0]);

  let translate = "translate3d(0, 0, 0)";
  if (dir === "up") {
    const pct = isExiting ? interpolate(p, [0, 1], [0, -100]) : interpolate(p, [0, 1], [100, 0]);
    translate = `translate3d(0, ${pct.toFixed(2)}%, 0)`;
  } else if (dir === "right") {
    const pct = isExiting ? interpolate(p, [0, 1], [0, 100]) : interpolate(p, [0, 1], [-100, 0]);
    translate = `translate3d(${pct.toFixed(2)}%, 0, 0)`;
  } else {
    const pct = isExiting ? interpolate(p, [0, 1], [0, -100]) : interpolate(p, [0, 1], [100, 0]);
    translate = `translate3d(${pct.toFixed(2)}%, 0, 0)`;
  }

  return (
    <AbsoluteFill
      style={{
        overflow: "hidden",
        transform: `${translate} scale(1.03) rotate(${rollDeg.toFixed(2)}deg)`,
        filter: blurPx > 0.35 ? `blur(${blurPx.toFixed(1)}px)` : undefined,
        willChange: "transform, filter",
      }}
    >
      {children}
      {/* Subtle warm motion streak across mid-whip */}
      {midCurve > 0.15 && (
        <AbsoluteFill
          style={{
            background:
              dir === "up"
                ? "linear-gradient(180deg, rgba(255,224,180,0) 0%, rgba(255,214,158,0.16) 50%, rgba(255,224,180,0) 100%)"
                : "linear-gradient(90deg, rgba(255,224,180,0) 0%, rgba(255,214,158,0.16) 50%, rgba(255,224,180,0) 100%)",
            mixBlendMode: "screen",
            opacity: midCurve * 0.75,
            pointerEvents: "none",
          }}
        />
      )}
    </AbsoluteFill>
  );
};

export function whipPanTransition(
  props: WhipPanProps = { direction: "left" }
): TransitionPresentation<WhipPanProps> {
  return {
    component: WhipPanPresentation,
    props,
  };
}

type EmptyProps = Record<string, never>;

const CrashZoomBurnPresentation: React.FC<TransitionPresentationComponentProps<EmptyProps>> = ({
  children,
  presentationDirection,
  presentationProgress,
}) => {
  const isExiting = presentationDirection === "exiting";
  const u = Math.min(1, Math.max(0, presentationProgress));
  const burn = Math.sin(u * Math.PI);
  const burnOpacity = Math.pow(burn, 1.45) * 0.78;

  const scale = isExiting
    ? interpolate(CRASH_EASE(u), [0, 1], [1.0, 1.52])
    : interpolate(SETTLE_EASE(u), [0, 1], [1.16, 1.0]);
  const opacity = isExiting
    ? interpolate(u, [0.35, 0.72], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })
    : interpolate(u, [0.22, 0.65], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const blurPx = isExiting
    ? interpolate(u, [0.1, 0.85], [0, 10], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })
    : interpolate(u, [0.0, 0.7], [8, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });

  return (
    <AbsoluteFill style={{ overflow: "hidden", opacity }}>
      <AbsoluteFill
        style={{
          transform: `scale(${scale.toFixed(4)})`,
          filter: blurPx > 0.35 ? `blur(${blurPx.toFixed(1)}px)` : undefined,
        }}
      >
        {children}
      </AbsoluteFill>
      {/* Warm amber/cream screen-blend film burn peaking at transition center */}
      {burnOpacity > 0.02 && (
        <AbsoluteFill
          style={{
            background:
              "radial-gradient(ellipse 92% 84% at 50% 48%, rgba(255,244,214,0.98) 0%, rgba(255,176,78,0.88) 44%, rgba(206,76,24,0.64) 76%, rgba(36,12,4,0.2) 100%)",
            mixBlendMode: "screen",
            opacity: burnOpacity,
            pointerEvents: "none",
          }}
        />
      )}
    </AbsoluteFill>
  );
};

export function crashZoomBurnTransition(): TransitionPresentation<EmptyProps> {
  return {
    component: CrashZoomBurnPresentation,
    props: {},
  };
}

const RackFocusPresentation: React.FC<TransitionPresentationComponentProps<EmptyProps>> = ({
  children,
  presentationDirection,
  presentationProgress,
}) => {
  const isExiting = presentationDirection === "exiting";
  const u = Math.min(1, Math.max(0, presentationProgress));
  const blurPx = isExiting
    ? interpolate(u, [0, 0.85], [0, 16], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })
    : interpolate(u, [0.15, 1], [16, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const scale = isExiting
    ? interpolate(u, [0, 1], [1.0, 1.05])
    : interpolate(u, [0, 1], [1.04, 1.0]);
  const opacity = isExiting
    ? interpolate(u, [0.2, 0.95], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })
    : interpolate(u, [0.05, 0.8], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });

  return (
    <AbsoluteFill
      style={{
        overflow: "hidden",
        opacity,
        transform: `scale(${scale.toFixed(4)})`,
        filter: blurPx > 0.35 ? `blur(${blurPx.toFixed(1)}px)` : undefined,
      }}
    >
      {children}
    </AbsoluteFill>
  );
};

export function rackFocusTransition(): TransitionPresentation<EmptyProps> {
  return {
    component: RackFocusPresentation,
    props: {},
  };
}

const ShutterSnapPresentation: React.FC<TransitionPresentationComponentProps<EmptyProps>> = ({
  children,
  presentationDirection,
  presentationProgress,
}) => {
  const isExiting = presentationDirection === "exiting";
  const u = Math.min(1, Math.max(0, presentationProgress));
  const flash = Math.pow(Math.max(0, 1 - Math.abs(u - 0.5) * 4.2), 1.6);
  const scale = isExiting
    ? interpolate(u, [0, 0.5], [1.0, 1.03], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })
    : interpolate(SETTLE_EASE(u), [0, 1], [1.06, 1.0]);
  const opacity = isExiting ? (u < 0.5 ? 1 : 0) : u >= 0.5 ? 1 : 0;

  return (
    <AbsoluteFill style={{ overflow: "hidden", opacity }}>
      <AbsoluteFill style={{ transform: `scale(${scale.toFixed(4)})` }}>{children}</AbsoluteFill>
      {/* Crisp mechanical camera gate flash */}
      {flash > 0.02 && (
        <AbsoluteFill
          style={{
            background: "linear-gradient(180deg, #fff8ec 0%, #f5ebd6 100%)",
            mixBlendMode: "screen",
            opacity: flash * 0.82,
            pointerEvents: "none",
          }}
        />
      )}
      {flash > 0.15 && (
        <AbsoluteFill
          style={{
            borderTop: `${Math.round(flash * 48)}px solid #090806`,
            borderBottom: `${Math.round(flash * 48)}px solid #090806`,
            pointerEvents: "none",
          }}
        />
      )}
    </AbsoluteFill>
  );
};

export function shutterSnapTransition(): TransitionPresentation<EmptyProps> {
  return {
    component: ShutterSnapPresentation,
    props: {},
  };
}

export function pickCinemaTransitionPresentation(
  kind: CinemaTransitionType | string | undefined,
  idx: number
): ReturnType<typeof fade> {
  const normalized = String(kind || "").toLowerCase() as CinemaTransitionType;
  const fallbackOrder: CinemaTransitionType[] = [
    "whip-pan",
    "crash-zoom-burn",
    "shutter-snap",
    "rack-focus",
  ];
  const chosen =
    normalized === "whip-pan" ||
    normalized === "crash-zoom-burn" ||
    normalized === "rack-focus" ||
    normalized === "shutter-snap" ||
    normalized === "fade"
      ? normalized
      : fallbackOrder[idx % fallbackOrder.length];

  switch (chosen) {
    case "whip-pan": {
      const dirs: Array<"left" | "right" | "up"> = ["left", "right", "up"];
      return whipPanTransition({ direction: dirs[idx % dirs.length] }) as unknown as ReturnType<
        typeof fade
      >;
    }
    case "crash-zoom-burn":
      return crashZoomBurnTransition() as unknown as ReturnType<typeof fade>;
    case "rack-focus":
      return rackFocusTransition() as unknown as ReturnType<typeof fade>;
    case "shutter-snap":
      return shutterSnapTransition() as unknown as ReturnType<typeof fade>;
    case "fade":
    default:
      return fade() as ReturnType<typeof fade>;
  }
}

/**
 * Standalone warm amber/cream screen-blend light burn overlay synced to crash-zoom timestamps
 * inside a single continuous camera world (`ContinuousDossierWorld`).
 */
export const BurnFlashOverlay: React.FC<{
  peaks: number[];
  dur?: number;
  intensity?: number;
}> = ({ peaks, dur = 0.52, intensity = 0.9 }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const s = frame / Math.max(1, fps);

  let maxAlpha = 0;
  for (const t of peaks) {
    const dist = Math.abs(s - t);
    const half = dur * 0.5;
    if (dist < half) {
      const norm = 1 - dist / half;
      const a = Math.pow(Math.sin(norm * Math.PI * 0.5), 1.8) * intensity;
      if (a > maxAlpha) maxAlpha = a;
    }
  }
  if (maxAlpha < 0.02) return null;

  return (
    <AbsoluteFill
      style={{
        background:
          "radial-gradient(ellipse 96% 88% at 52% 46%, rgba(255,246,220,0.98) 0%, rgba(255,178,76,0.86) 42%, rgba(204,74,22,0.58) 76%, rgba(28,10,4,0.12) 100%)",
        mixBlendMode: "screen",
        opacity: maxAlpha,
        pointerEvents: "none",
        zIndex: 48,
      }}
    />
  );
};

/**
 * Ken Burns 2.0: steep 7-frame ease-in snap with blur (18px -> 0) settling into a slow continuous push-in.
 */
export const KenBurnsSnapImage: React.FC<{
  src: string;
  style?: React.CSSProperties;
  pushScale?: number;
  startScale?: number;
  snapFrames?: number;
}> = ({ src, style, pushScale = 1.07, startScale = 1.24, snapFrames = 7 }) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();

  const snapU = interpolate(frame, [0, Math.max(1, snapFrames)], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.bezier(0.14, 0.96, 0.24, 1),
  });
  const driftU = interpolate(
    frame,
    [Math.max(1, snapFrames), Math.max(snapFrames + 1, durationInFrames)],
    [0, 1],
    {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    }
  );
  const scale =
    frame <= snapFrames
      ? interpolate(snapU, [0, 1], [startScale, 1.0])
      : interpolate(driftU, [0, 1], [1.0, pushScale]);
  const blurPx = interpolate(snapU, [0, 1], [18, 0]);

  return (
    <Img
      src={src}
      style={{
        width: "100%",
        height: "100%",
        objectFit: "cover",
        transform: `scale(${scale.toFixed(4)})`,
        filter: blurPx > 0.35 ? `blur(${blurPx.toFixed(1)}px)` : style?.filter,
        ...style,
      }}
    />
  );
};
