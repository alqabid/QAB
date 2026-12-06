import React from "react";
import {
  AbsoluteFill,
  Audio,
  Img,
  OffthreadVideo,
  Sequence,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import tokens from "../../_brand/tokens.json";
import { loadBrandFonts } from "./fonts";
import type {
  CaptionPage,
  CartoonArtStyle,
  CartoonBeat,
  CartoonCharacterAsset,
  CartoonPoseKey,
  CartoonSceneData,
  ShortJobProps,
} from "./types";

function resolveMedia(src?: string): string | undefined {
  if (!src) return undefined;
  return src.startsWith("http") || src.startsWith("data:") ? src : staticFile(src);
}

const CartoonCaptionOverlay: React.FC<{
  pages: CaptionPage[];
  currentMs: number;
  frame: number;
  fps: number;
  topPx?: number;
}> = ({ pages, currentMs, frame, fps, topPx = 1240 }) => {
  const activePage = pages.find((p) => currentMs >= p.startMs && currentMs <= p.endMs);
  if (!activePage) return null;

  const pageStartFrame = Math.floor((activePage.startMs / 1000) * fps);
  const captionPop = spring({
    frame: Math.max(0, frame - pageStartFrame),
    fps,
    config: { damping: 13, stiffness: 340, mass: 0.6 },
  });

  return (
    <div
      style={{
        position: "absolute",
        top: topPx,
        left: 64,
        right: 64,
        height: 230,
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        justifyContent: "center",
        gap: "8px 20px",
        zIndex: 28,
        pointerEvents: "none",
        transform: `scale(${interpolate(captionPop, [0, 1], [0.88, 1])})`,
      }}
    >
      {activePage.words.map((w, idx) => {
        const isSpeaking = currentMs >= w.startMs && currentMs <= w.endMs;
        const highlightYellow =
          w.emphasis === "volt" ||
          w.emphasis === "crimson" ||
          (activePage.words.length > 1 && isSpeaking);

        const fillColor = highlightYellow
          ? tokens.colors.brand.voltYellow
          : tokens.colors.brand.pureWhite;

        return (
          <span
            key={`${w.startMs}-${idx}`}
            style={{
              fontFamily: "'Anton', 'Archivo Black', Impact, sans-serif",
              fontWeight: 400,
              fontSize: 98,
              lineHeight: 1.0,
              letterSpacing: "0.02em",
              textTransform: "uppercase",
              color: fillColor,
              WebkitTextStroke: "22px #000000",
              paintOrder: "stroke fill",
              filter: "drop-shadow(0 8px 16px rgba(0, 0, 0, 0.85))",
              transform: isSpeaking ? "scale(1.06)" : "scale(1)",
            }}
          >
            {w.text}
          </span>
        );
      })}
    </div>
  );
};

function getStyleFilter(style: CartoonArtStyle): string {
  switch (style) {
    case "spiderverse-3d":
      return "contrast(1.12) saturate(1.22)";
    case "clay-3d":
      return "contrast(1.05) saturate(1.16) brightness(1.03)";
    case "anime-3d":
      return "contrast(1.1) saturate(1.24)";
    case "vinyl-toy-3d":
      return "contrast(1.06) saturate(1.18) brightness(1.02)";
    case "pixar-3d":
    default:
      return "contrast(1.07) saturate(1.14)";
  }
}

const ComicSpeedLines: React.FC<{ color: string; rotationDeg: number }> = ({
  color,
  rotationDeg,
}) => {
  const rays = Array.from({ length: 16 }, (_, i) => i * 22.5);
  return (
    <svg
      viewBox="0 0 800 800"
      style={{
        position: "absolute",
        inset: -120,
        width: "120%",
        height: "120%",
        transform: `rotate(${rotationDeg}deg)`,
        opacity: 0.34,
        pointerEvents: "none",
      }}
    >
      {rays.map((deg) => (
        <polygon
          key={deg}
          points="400,400 375,18 425,18"
          fill={color}
          transform={`rotate(${deg} 400 400)`}
        />
      ))}
    </svg>
  );
};

export const QabCartoonShort: React.FC<
  ShortJobProps & { cartoonScene: CartoonSceneData }
> = ({
  cartoonScene,
  durationInFrames,
  captions = [],
  zoomPulses = [],
  whooshFrames = [],
  musicSrc,
  musicBaseVolume = 0.06,
  hookHeadline = "",
}) => {
  loadBrandFonts();
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const currentMs = (frame / fps) * 1000;

  const beats = cartoonScene.beats || [];
  const activeBeat: CartoonBeat =
    beats.find((b) => frame >= b.startFrame && frame < b.endFrame) ||
    beats[beats.length - 1] || {
      startFrame: 0,
      endFrame: durationInFrames,
      activeSpeaker: "A",
      poseA: "talking",
      cameraShot: "closeup-a",
    };

  const beatLocalFrame = Math.max(0, frame - activeBeat.startFrame);
  const beatSpring = spring({
    frame: beatLocalFrame,
    fps,
    config: { damping: 14, stiffness: 210, mass: 0.72 },
  });

  const envRaw = cartoonScene.audioEnvelope?.[frame] ?? 0.25;
  const env = Math.max(0, Math.min(1, Number.isFinite(envRaw) ? envRaw : 0.25));

  // Audio peak / zoom pulse detection
  let activePulseIntensity = 0;
  let shakeX = 0;
  let shakeY = 0;
  for (const pulse of zoomPulses) {
    if (frame >= pulse.startFrame && frame <= pulse.startFrame + pulse.durationFrames) {
      const local = frame - pulse.startFrame;
      const half = Math.max(4, Math.floor(pulse.durationFrames / 2));
      const p =
        local < half
          ? interpolate(local, [0, half], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })
          : interpolate(local, [half, pulse.durationFrames], [1, 0], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            });
      activePulseIntensity = Math.max(activePulseIntensity, p);
      if (local < 10) {
        const decay = 1 - local / 10;
        shakeX = Math.sin(local * 3.1) * 4 * decay;
        shakeY = Math.cos(local * 2.7) * 4 * decay;
      }
    }
  }

  const chars = cartoonScene.characters || [];
  const charA: CartoonCharacterAsset | undefined = chars[0];
  const charB: CartoonCharacterAsset | undefined = chars[1];
  const hasTwoChars = Boolean(charA && charB);

  const isCloseupA =
    !hasTwoChars ||
    activeBeat.cameraShot === "closeup-a" ||
    activeBeat.cameraShot === "dutch-punchline";
  const isCloseupB = hasTwoChars && activeBeat.cameraShot === "closeup-b";

  // 2.5D Background camera motion & depth-of-field
  const isCloseup = isCloseupA || isCloseupB;
  const baseBgScale = isCloseup ? 1.14 : 1.05;
  const bgScale =
    baseBgScale +
    (isCloseup ? 0.04 * beatSpring : 0.025 * Math.sin(frame / 45)) +
    activePulseIntensity * 0.05;
  const bgPanX =
    (isCloseupA && hasTwoChars ? 24 : isCloseupB ? -24 : 0) +
    Math.sin(frame / 55) * 10;
  const bgTilt =
    activeBeat.cameraShot === "dutch-punchline"
      ? interpolate(beatSpring, [0, 1], [0, -2.6])
      : 0;
  const bgBlurPx = isCloseup ? 4 : 1.5;

  const styleFilter = getStyleFilter(cartoonScene.style);
  const bgSrc = resolveMedia(cartoonScene.bgImageSrc);
  const audioSrc = resolveMedia(cartoonScene.audioSrc);
  const resolvedMusicSrc = resolveMedia(musicSrc);
  const resolvedWhooshSrc = staticFile("audio/whoosh.mp3");

  const renderCharacter = (
    char: CartoonCharacterAsset | undefined,
    role: "A" | "B"
  ) => {
    if (!char) return null;
    const isSpeaker =
      activeBeat.activeSpeaker === role || activeBeat.activeSpeaker === "BOTH";

    let hiddenForCloseup = false;
    if (hasTwoChars) {
      if (isCloseupA && role === "B" && activeBeat.cameraShot !== "dutch-punchline") {
        hiddenForCloseup = true;
      }
      if (isCloseupB && role === "A") {
        hiddenForCloseup = true;
      }
    }
    if (hiddenForCloseup) return null;

    let poseKey: CartoonPoseKey =
      role === "A" ? activeBeat.poseA || "talking" : activeBeat.poseB || "talking";
    if (isSpeaker && (env > 0.78 || activePulseIntensity > 0.55) && char.poses.shocked) {
      poseKey = poseKey === "laughing" ? "laughing" : "shocked";
    }
    const poseSrc = resolveMedia(char.poses[poseKey] || char.poses.talking);
    if (!poseSrc) return null;

    // Live audio-reactive puppet animation
    const speakingEnergy = isSpeaker ? env : env * 0.18;
    const breathY = Math.sin(frame * 0.09 + (role === "B" ? 1.7 : 0)) * 6;
    const bounceY = -speakingEnergy * 24 - activePulseIntensity * (isSpeaker ? 16 : 4);
    const squashX = 1 - speakingEnergy * 0.028;
    const stretchY = 1 + speakingEnergy * 0.056;
    const headTiltDeg = isSpeaker
      ? Math.sin(frame * 0.24) * (1.2 + speakingEnergy * 2.8)
      : Math.sin(frame * 0.08 + 1.1) * 1.1;

    const isHeroSolo =
      !hasTwoChars ||
      isCloseupB ||
      (isCloseupA && activeBeat.cameraShot !== "dutch-punchline");

    const widthPx = isHeroSolo ? 860 : 620;
    const heightPx = isHeroSolo ? 1080 : 880;
    const bottomPx = isHeroSolo ? 240 : 280;
    const leftExpr = isHeroSolo
      ? "50%"
      : role === "A"
        ? "28%"
        : "72%";

    const shotScale = isHeroSolo
      ? interpolate(beatSpring, [0, 1], [0.94, 1.02])
      : isSpeaker
        ? 1.06
        : 0.91;

    const brightness = isSpeaker ? 1.03 : 0.86;
    const showBurst = isSpeaker && (activePulseIntensity > 0.35 || env > 0.75);

    return (
      <div
        key={`char-${role}`}
        style={{
          position: "absolute",
          left: leftExpr,
          bottom: bottomPx,
          width: widthPx,
          height: heightPx,
          display: "flex",
          alignItems: "flex-end",
          justifyContent: "center",
          transform: `translate(-50%, ${(breathY + bounceY).toFixed(1)}px) scale(${(
            shotScale * squashX
          ).toFixed(4)}, ${(shotScale * stretchY).toFixed(4)}) rotate(${headTiltDeg.toFixed(
            2
          )}deg)`,
          transformOrigin: "center bottom",
          zIndex: isSpeaker ? 16 : 12,
          filter: `brightness(${brightness}) drop-shadow(0 26px 42px rgba(0, 0, 0, 0.72)) drop-shadow(0 0 28px ${char.accentColor}44)`,
          pointerEvents: "none",
        }}
      >
        {showBurst ? (
          <ComicSpeedLines color={char.accentColor} rotationDeg={frame * 2.5} />
        ) : null}
        <Img
          src={poseSrc}
          style={{
            width: "100%",
            height: "100%",
            objectFit: "contain",
            objectPosition: "center bottom",
          }}
        />
      </div>
    );
  };

  const showReactionTag =
    Boolean(activeBeat.reactionTag) && beatLocalFrame < 34;

  return (
    <AbsoluteFill
      style={{
        backgroundColor: "#090b12",
        overflow: "hidden",
        filter: styleFilter,
      }}
    >
      {/* 2.5D Parallax 3D Cartoon World Background */}
      {bgSrc ? (
        <AbsoluteFill
          style={{
            transform: `translate(${(bgPanX + shakeX).toFixed(1)}px, ${shakeY.toFixed(
              1
            )}px) scale(${bgScale.toFixed(4)}) rotate(${bgTilt.toFixed(2)}deg)`,
            filter: `blur(${bgBlurPx}px)`,
          }}
        >
          <Img
            src={bgSrc}
            style={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
            }}
          />
        </AbsoluteFill>
      ) : null}

      {/* Atmospheric vignette + bottom caption legibility scrim */}
      <AbsoluteFill
        style={{
          background:
            "radial-gradient(circle at 50% 38%, rgba(0,0,0,0) 38%, rgba(0,0,0,0.48) 100%), linear-gradient(180deg, rgba(0,0,0,0.38) 0%, rgba(0,0,0,0) 22%, rgba(0,0,0,0) 58%, rgba(0,0,0,0.82) 100%)",
          pointerEvents: "none",
          zIndex: 8,
        }}
      />

      {/* Synchronized Original Funny Audio Source (hidden video layer keeps exact frame sync) */}
      {audioSrc ? (
        <OffthreadVideo
          src={audioSrc}
          startFrom={Math.max(0, Math.round(cartoonScene.audioStartFromFrame || 0))}
          volume={1.0}
          style={{
            position: "absolute",
            width: 2,
            height: 2,
            opacity: 0.001,
            pointerEvents: "none",
          }}
        />
      ) : null}

      {/* Character Layers */}
      <AbsoluteFill
        style={{
          transform: `translate(${shakeX.toFixed(1)}px, ${shakeY.toFixed(1)}px) rotate(${bgTilt.toFixed(
            2
          )}deg)`,
          zIndex: 14,
          pointerEvents: "none",
        }}
      >
        {renderCharacter(charA, "A")}
        {renderCharacter(charB, "B")}
      </AbsoluteFill>

      {/* Stylized Reaction Pill on comedic beats */}
      {showReactionTag ? (
        <div
          style={{
            position: "absolute",
            top: 280,
            right: 54,
            zIndex: 30,
            padding: "10px 22px",
            borderRadius: 999,
            background: "linear-gradient(135deg, #FACC15 0%, #F97316 100%)",
            color: "#111111",
            fontFamily: "'Archivo Black', 'Montserrat', sans-serif",
            fontWeight: 900,
            fontSize: 34,
            letterSpacing: "0.03em",
            border: "4px solid #000000",
            boxShadow: "0 10px 24px rgba(0,0,0,0.55)",
            transform: `rotate(6deg) scale(${spring({
              frame: beatLocalFrame,
              fps,
              config: { damping: 11, stiffness: 280 },
            })})`,
            opacity: interpolate(beatLocalFrame, [0, 4, 24, 34], [0, 1, 1, 0], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            }),
            pointerEvents: "none",
          }}
        >
          {activeBeat.reactionTag}
        </div>
      ) : null}

      {/* Top Cartoon Style Pill */}
      {cartoonScene.styleBadge ? (
        <div
          style={{
            position: "absolute",
            top: 52,
            left: 44,
            zIndex: 34,
            padding: "8px 16px",
            borderRadius: 999,
            backgroundColor: "rgba(15, 23, 42, 0.72)",
            border: "2px solid rgba(255,255,255,0.22)",
            color: "#FFFFFF",
            fontFamily: "'Montserrat', sans-serif",
            fontWeight: 800,
            fontSize: 22,
            letterSpacing: "0.08em",
            textTransform: "uppercase",
            pointerEvents: "none",
          }}
        >
          {cartoonScene.styleBadge}
        </div>
      ) : null}

      {/* Optional subtle background groove */}
      {resolvedMusicSrc ? (
        <Audio
          src={resolvedMusicSrc}
          loop
          volume={(f) => {
            const fadeOutStart = Math.max(0, durationInFrames - 15);
            if (f >= fadeOutStart) {
              return interpolate(f, [fadeOutStart, durationInFrames], [musicBaseVolume, 0], {
                extrapolateLeft: "clamp",
                extrapolateRight: "clamp",
              });
            }
            return musicBaseVolume;
          }}
        />
      ) : null}

      {/* Subtle transition whooshes on comedic camera cuts */}
      {whooshFrames.map((wf, idx) => (
        <Sequence
          key={`c-whoosh-${idx}-${wf}`}
          from={Math.max(0, Math.round(wf) - 4)}
          durationInFrames={18}
        >
          <Audio src={resolvedWhooshSrc} volume={0.18} />
        </Sequence>
      ))}

      {/* Word-by-word punchy captions below faces */}
      <CartoonCaptionOverlay
        pages={captions}
        currentMs={currentMs}
        frame={frame}
        fps={fps}
        topPx={1240}
      />

      {/* Opening kinetic hook banner (first 1.4s) */}
      {hookHeadline && frame < 42 ? (
        <div
          style={{
            position: "absolute",
            top: 120,
            left: 48,
            right: 48,
            display: "flex",
            justifyContent: "center",
            zIndex: 42,
            pointerEvents: "none",
            opacity: interpolate(frame, [0, 4, 30, 42], [0, 1, 1, 0], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            }),
            transform: `scale(${spring({
              frame,
              fps,
              config: { damping: 14, stiffness: 220, mass: 0.65 },
            })})`,
          }}
        >
          <div
            style={{
              color: "#FFFFFF",
              fontFamily: "'Archivo Black', 'Montserrat', sans-serif",
              fontSize: 44,
              lineHeight: 1.08,
              textAlign: "center",
              letterSpacing: "0.01em",
              WebkitTextStroke: "10px #000000",
              paintOrder: "stroke fill",
              filter: "drop-shadow(0 6px 14px rgba(0,0,0,0.92))",
            }}
          >
            {hookHeadline}
          </div>
        </div>
      ) : null}
    </AbsoluteFill>
  );
};
