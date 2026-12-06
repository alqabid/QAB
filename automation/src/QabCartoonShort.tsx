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
import { loadBrandFonts } from "./fonts";
import { CartoonBackground } from "./cartoon/CartoonBackgrounds";
import { CartoonCharacterRig } from "./cartoon/CartoonCharacterRig";
import type {
  CaptionPage,
  CartoonArtStyle,
  CartoonBeat,
  CartoonCameraShot,
  CartoonCharacterAsset,
  CartoonCharacterTraits,
  CartoonEmotion,
  CartoonGesture,
  CartoonPoseKey,
  CartoonSceneData,
  CartoonSceneRoom,
  PhonemeMouthCode,
  ShortJobProps,
} from "./types";

const SFX_FILE_MAP = {
  whoosh: "audio/whoosh.mp3",
  boom: "audio/vine-boom.mp3",
  pop: "audio/pop-ding.mp3",
  scratch: "audio/record-scratch.mp3",
} as const;

function resolveMedia(src?: string): string | undefined {
  if (!src) return undefined;
  return src.startsWith("http") || src.startsWith("data:") ? src : staticFile(src);
}

const DEFAULT_FALLBACK_TRAITS_A: CartoonCharacterTraits = {
  species: "human",
  skinTone: "#8D5524",
  hairStyle: "cap-backwards",
  hairColor: "#18181B",
  hatColor: "#F8FAFC",
  facialHair: "goatee",
  glasses: "none",
  headphones: false,
  chain: true,
  outfitStyle: "tshirt",
  shirtColor: "#18181B",
  shirtAccent: "#FACC15",
  build: "athletic",
  pantsColor: "#374151",
};

const DEFAULT_FALLBACK_TRAITS_B: CartoonCharacterTraits = {
  species: "human",
  skinTone: "#C68642",
  hairStyle: "braids",
  hairColor: "#18181B",
  facialHair: "goatee",
  glasses: "none",
  headphones: false,
  chain: false,
  outfitStyle: "jersey",
  shirtColor: "#FACC15",
  shirtAccent: "#6D28D9",
  build: "athletic",
  jerseyText: "LIVE",
  jerseyNumber: "9",
};

export function resolveSceneRoom(scene: CartoonSceneData): CartoonSceneRoom {
  if (scene.sceneRoom) return scene.sceneRoom;
  switch (scene.bgPreset) {
    case "gaming-studio":
    case "podcast-desk":
    case "city-street":
    case "court-arena":
    case "boxing-ring":
    case "space-station":
    case "living-room":
      return scene.bgPreset;
    default:
      return "living-room";
  }
}

const CartoonCaptionOverlay: React.FC<{
  pages: CaptionPage[];
  currentMs: number;
  frame: number;
  fps: number;
  topPx?: number;
}> = ({ pages, currentMs, frame, fps, topPx = 1365 }) => {
  const activePage = pages.find((p) => currentMs >= p.startMs && currentMs <= p.endMs);
  if (!activePage) return null;

  const pageStartFrame = Math.floor((activePage.startMs / 1000) * fps);
  const captionPop = spring({
    frame: Math.max(0, frame - pageStartFrame),
    fps,
    config: { damping: 16, stiffness: 320, mass: 0.6 },
  });

  return (
    <div
      style={{
        position: "absolute",
        top: topPx,
        left: 64,
        right: 64,
        display: "flex",
        justifyContent: "center",
        alignItems: "center",
        zIndex: 28,
        pointerEvents: "none",
        transform: `scale(${interpolate(captionPop, [0, 1], [0.94, 1])})`,
      }}
    >
      <div
        style={{
          display: "inline-flex",
          flexWrap: "wrap",
          justifyContent: "center",
          alignItems: "center",
          gap: "4px 12px",
          maxWidth: 920,
          padding: "14px 28px",
          borderRadius: 16,
          backgroundColor: "rgba(12, 14, 18, 0.82)",
          boxShadow: "0 8px 24px rgba(0, 0, 0, 0.35)",
        }}
      >
        {activePage.words.map((w, idx) => {
          const isAccent = w.emphasis === "volt" || w.emphasis === "crimson";
          return (
            <span
              key={`${w.startMs}-${idx}`}
              style={{
                fontFamily: "'Montserrat', 'Inter', Arial, sans-serif",
                fontWeight: 800,
                fontSize: 50,
                lineHeight: 1.18,
                letterSpacing: "-0.01em",
                color: isAccent ? "#FDE047" : "#FFFFFF",
              }}
            >
              {w.text}
            </span>
          );
        })}
      </div>
    </div>
  );
};

function getStyleFilter(style: CartoonArtStyle): string {
  switch (style) {
    case "spiderverse-3d":
    case "comic-book":
      return "contrast(1.06) saturate(1.12)";
    case "anime-3d":
    case "anime-2d":
    case "neural-anime":
      return "contrast(1.05) saturate(1.15)";
    default:
      return "contrast(1.02) saturate(1.06)";
  }
}

function mapPoseToEmotion(pose: CartoonPoseKey): CartoonEmotion {
  if (pose === "laughing") return "laughing";
  if (pose === "shocked") return "shocked";
  return "talking";
}

type CharacterShotLayout = {
  visible: boolean;
  left: string;
  bottom: number;
  width: number;
  height: number;
  facing: "left" | "right";
  lookDirection: "left" | "right" | "camera";
  brightness: number;
  zIndex: number;
  tiltDeg?: number;
};

function getCharacterShotLayout(
  shot: CartoonCameraShot,
  role: "A" | "B",
  hasTwoChars: boolean,
  activeSpeaker: "A" | "B" | "BOTH"
): CharacterShotLayout {
  if (!hasTwoChars) {
    if (role === "B") {
      return {
        visible: false,
        left: "50%",
        bottom: -160,
        width: 900,
        height: 1575,
        facing: "left",
        lookDirection: "camera",
        brightness: 1,
        zIndex: 15,
      };
    }
    if (shot === "extreme-closeup" || shot === "dutch-punchline") {
      return {
        visible: true,
        left: "48%",
        bottom: -2420,
        width: 2400,
        height: 4200,
        facing: "right",
        lookDirection: "camera",
        brightness: 1,
        zIndex: 18,
        tiltDeg: shot === "dutch-punchline" ? -2.0 : 0,
      };
    }
    if (shot === "foreground-reaction") {
      return {
        visible: true,
        left: "24%",
        bottom: -620,
        width: 1120,
        height: 1960,
        facing: "right",
        lookDirection: "right",
        brightness: 1,
        zIndex: 18,
      };
    }
    return {
      visible: true,
      left: "58%",
      bottom: -160,
      width: 960,
      height: 1680,
      facing: "left",
      lookDirection: "left",
      brightness: 1,
      zIndex: 16,
    };
  }

  // Two-character cinematic framing
  if (shot === "extreme-closeup" || shot === "dutch-punchline") {
    const heroRole = activeSpeaker === "B" ? "B" : "A";
    if (role !== heroRole) {
      return {
        visible: false,
        left: "50%",
        bottom: -2780,
        width: 2400,
        height: 4200,
        facing: "right",
        lookDirection: "camera",
        brightness: 1,
        zIndex: 12,
      };
    }
    return {
      visible: true,
      left: "48%",
      bottom: -2420,
      width: 2400,
      height: 4200,
      facing: role === "A" ? "right" : "left",
      lookDirection: "camera",
      brightness: 1,
      zIndex: 18,
      tiltDeg: shot === "dutch-punchline" ? -2.0 : 0,
    };
  }

  if (shot === "closeup-a") {
    return role === "A"
      ? {
          visible: true,
          left: "60%",
          bottom: -160,
          width: 960,
          height: 1680,
          facing: "left",
          lookDirection: "left",
          brightness: 1,
          zIndex: 16,
        }
      : {
          visible: false,
          left: "50%",
          bottom: -160,
          width: 960,
          height: 1680,
          facing: "right",
          lookDirection: "right",
          brightness: 1,
          zIndex: 12,
        };
  }

  if (shot === "closeup-b") {
    return role === "B"
      ? {
          visible: true,
          left: "40%",
          bottom: -160,
          width: 960,
          height: 1680,
          facing: "right",
          lookDirection: "right",
          brightness: 1,
          zIndex: 16,
        }
      : {
          visible: false,
          left: "50%",
          bottom: -160,
          width: 960,
          height: 1680,
          facing: "left",
          lookDirection: "left",
          brightness: 1,
          zIndex: 12,
        };
  }

  if (shot === "over-shoulder-a") {
    return role === "A"
      ? {
          visible: true,
          left: "62%",
          bottom: -180,
          width: 920,
          height: 1610,
          facing: "left",
          lookDirection: "left",
          brightness: 1.0,
          zIndex: 15,
        }
      : {
          visible: true,
          left: "12%",
          bottom: -480,
          width: 1020,
          height: 1785,
          facing: "right",
          lookDirection: "right",
          brightness: 0.45,
          zIndex: 20,
        };
  }

  if (shot === "over-shoulder-b") {
    return role === "B"
      ? {
          visible: true,
          left: "38%",
          bottom: -180,
          width: 920,
          height: 1610,
          facing: "right",
          lookDirection: "right",
          brightness: 1.0,
          zIndex: 15,
        }
      : {
          visible: true,
          left: "88%",
          bottom: -480,
          width: 1020,
          height: 1785,
          facing: "left",
          lookDirection: "left",
          brightness: 0.45,
          zIndex: 20,
        };
  }

  if (shot === "foreground-reaction") {
    const fgRole = activeSpeaker === "B" ? "A" : "B";
    if (role === fgRole) {
      return {
        visible: true,
        left: role === "A" ? "20%" : "80%",
        bottom: -720,
        width: 1180,
        height: 2065,
        facing: role === "A" ? "right" : "left",
        lookDirection: role === "A" ? "right" : "left",
        brightness: 1.0,
        zIndex: 20,
      };
    }
    return {
      visible: true,
      left: role === "A" ? "26%" : "74%",
      bottom: 40,
      width: 680,
      height: 1190,
      facing: role === "A" ? "right" : "left",
      lookDirection: role === "A" ? "right" : "left",
      brightness: 0.96,
      zIndex: 14,
    };
  }

  // Default: "wide-two-shot" (modeled after ref_5.jpg)
  return role === "A"
    ? {
        visible: true,
        left: "27%",
        bottom: -95,
        width: 750,
        height: 1312,
        facing: "right",
        lookDirection: "right",
        brightness: activeSpeaker === "B" ? 0.96 : 1.02,
        zIndex: activeSpeaker === "A" || activeSpeaker === "BOTH" ? 16 : 13,
      }
    : {
        visible: true,
        left: "75%",
        bottom: -75,
        width: 770,
        height: 1347,
        facing: "left",
        lookDirection: "left",
        brightness: activeSpeaker === "A" ? 0.96 : 1.02,
        zIndex: activeSpeaker === "B" || activeSpeaker === "BOTH" ? 16 : 13,
      };
}

export const QabCartoonShort: React.FC<
  ShortJobProps & { cartoonScene: CartoonSceneData }
> = ({
  cartoonScene,
  durationInFrames,
  captions = [],
  zoomPulses = [],
  whooshFrames = [],
  sfxCues = [],
  seamlessLoop = false,
  musicSrc,
  musicBaseVolume = 0.06,
  hookHeadline = "",
}) => {
  loadBrandFonts();
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const currentMs = (frame / fps) * 1000;

  const effSfxCues = sfxCues.length > 0 ? sfxCues : cartoonScene.sfxCues || [];
  const isLoopEnabled = Boolean(seamlessLoop || cartoonScene.seamlessLoop);
  const activePhonemeMouth: PhonemeMouthCode | undefined = (cartoonScene.mouthCues || []).find(
    (c) => frame >= c.startFrame && frame < c.endFrame
  )?.mouth;

  const loopSnapScale =
    isLoopEnabled && durationInFrames > 30 && frame >= durationInFrames - 10
      ? interpolate(frame, [durationInFrames - 10, durationInFrames], [1, 1.03], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
        })
      : 1;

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
    config: { damping: 16, stiffness: 230, mass: 0.68 },
  });
  // Subtle whip-slide entrance at each beat cut so scene shifts feel snappy and alive
  const cutIndex = beats.findIndex((b) => b === activeBeat);
  const whipOffsetPx =
    cutIndex > 0 && beatLocalFrame < 9
      ? interpolate(beatSpring, [0, 1], [cutIndex % 2 === 0 ? 34 : -34, 0], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
        })
      : 0;

  const envRaw = cartoonScene.audioEnvelope?.[frame] ?? 0.3;
  const env = Math.max(0, Math.min(1, Number.isFinite(envRaw) ? envRaw : 0.3));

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
      if (local < 8) {
        const decay = 1 - local / 8;
        shakeX = Math.sin(local * 3.1) * 3 * decay;
        shakeY = Math.cos(local * 2.7) * 3 * decay;
      }
    }
  }

  const chars = cartoonScene.characters || [];
  const charA: CartoonCharacterAsset | undefined = chars[0];
  const charB: CartoonCharacterAsset | undefined = chars[1];
  const hasTwoChars = Boolean(charA && charB);

  const isAiSprites =
    cartoonScene.renderMode === "ai-sprites" &&
    Boolean(cartoonScene.bgImageSrc) &&
    Boolean(charA?.poses?.talking);

  const shot = activeBeat.cameraShot;
  const isCloseShot =
    shot === "closeup-a" ||
    shot === "closeup-b" ||
    shot === "extreme-closeup" ||
    shot === "dutch-punchline";

  const bgScale =
    (isCloseShot ? 1.07 : 1.02) +
    0.015 * beatSpring +
    activePulseIntensity * 0.025;
  const bgPanX =
    (shot === "closeup-a" || shot === "over-shoulder-a"
      ? 16
      : shot === "closeup-b" || shot === "over-shoulder-b"
        ? -16
        : 0) +
    Math.sin(frame / 65) * 6;
  const bgTilt =
    shot === "dutch-punchline" ? interpolate(beatSpring, [0, 1], [0, -1.8]) : 0;

  const styleFilter = getStyleFilter(cartoonScene.style);
  const bgSrc = resolveMedia(cartoonScene.bgImageSrc);
  const audioSrc = resolveMedia(cartoonScene.audioSrc);
  const resolvedMusicSrc = resolveMedia(musicSrc);
  const resolvedWhooshSrc = staticFile("audio/whoosh.mp3");
  const room = resolveSceneRoom(cartoonScene);

  const renderCharacter = (char: CartoonCharacterAsset | undefined, role: "A" | "B") => {
    if (!char) return null;
    const layout = getCharacterShotLayout(shot, role, hasTwoChars, activeBeat.activeSpeaker);
    if (!layout.visible) return null;

    const isSpeaker =
      activeBeat.activeSpeaker === role || activeBeat.activeSpeaker === "BOTH";

    let poseKey: CartoonPoseKey =
      role === "A" ? activeBeat.poseA || "talking" : activeBeat.poseB || "talking";
    if (isSpeaker && (env > 0.8 || activePulseIntensity > 0.6)) {
      poseKey = poseKey === "laughing" ? "laughing" : "shocked";
    }

    const baseEmotion: CartoonEmotion =
      (role === "A" ? activeBeat.emotionA : activeBeat.emotionB) || mapPoseToEmotion(poseKey);
    const effectiveEmotion: CartoonEmotion =
      isSpeaker && (env > 0.82 || activePulseIntensity > 0.62) && baseEmotion === "talking"
        ? "shocked"
        : baseEmotion;

    const gesture: CartoonGesture =
      (shot === "foreground-reaction" && role !== activeBeat.activeSpeaker && (role === "A" ? activeBeat.gestureA : activeBeat.gestureB) === "hands-up"
        ? "idle"
        : role === "A"
          ? activeBeat.gestureA
          : activeBeat.gestureB) ||
      (effectiveEmotion === "shocked" || effectiveEmotion === "screaming"
        ? shot === "foreground-reaction"
          ? "idle"
          : "hands-up"
        : effectiveEmotion === "laughing"
          ? "laugh-clutch"
          : isSpeaker
            ? "point"
            : "idle");

    const spriteSrc = isAiSprites
      ? resolveMedia(char.poses?.[poseKey] || char.poses?.talking)
      : undefined;

    const speakingEnergy = isSpeaker ? env : env * 0.14;
    const breathY = Math.sin(frame * 0.08 + (role === "B" ? 1.7 : 0)) * 2.5;
    const speakY = isSpeaker ? -speakingEnergy * 6 : 0;
    const cameraScale = interpolate(beatSpring, [0, 1], [0.985, 1.0]);
    const headTiltDeg = (layout.tiltDeg || 0) + (isSpeaker ? Math.sin(frame * 0.16) * 1.1 : 0);

    const traits: CartoonCharacterTraits =
      char.traits || (role === "A" ? DEFAULT_FALLBACK_TRAITS_A : DEFAULT_FALLBACK_TRAITS_B);

    return (
      <div
        key={`char-${role}`}
        style={{
          position: "absolute",
          left: layout.left,
          bottom: layout.bottom,
          width: layout.width,
          height: layout.height,
          display: "flex",
          alignItems: "flex-end",
          justifyContent: "center",
          transform: `translate(-50%, ${(breathY + speakY).toFixed(1)}px) scale(${cameraScale.toFixed(
            4
          )}) rotate(${headTiltDeg.toFixed(2)}deg)`,
          transformOrigin: "center bottom",
          zIndex: layout.zIndex,
          filter: `brightness(${layout.brightness}) drop-shadow(0 16px 26px rgba(0, 0, 0, 0.35))`,
          pointerEvents: "none",
        }}
      >
        {isAiSprites && spriteSrc ? (
          <Img
            src={spriteSrc}
            style={{
              width: "100%",
              height: "100%",
              objectFit: "contain",
              objectPosition: "center bottom",
            }}
          />
        ) : (
          <CartoonCharacterRig
            traits={traits}
            style={cartoonScene.style}
            emotion={effectiveEmotion}
            gesture={gesture}
            isSpeaking={isSpeaker}
            audioLevel={speakingEnergy}
            phonemeMouth={isSpeaker ? activePhonemeMouth : undefined}
            frame={frame}
            fps={fps}
            seedOffset={role === "A" ? 0 : 37}
            facing={layout.facing}
            lookDirection={layout.lookDirection}
            accentColor={char.accentColor || "#FACC15"}
            uid={`short-${role}`}
          />
        )}
      </div>
    );
  };

  return (
    <AbsoluteFill
      style={{
        backgroundColor: "#141824",
        overflow: "hidden",
        filter: styleFilter,
        transform: loopSnapScale !== 1 ? `scale(${loopSnapScale.toFixed(4)})` : undefined,
      }}
    >
      {/* Clean 2D Perspective Background Set */}
      <AbsoluteFill
        style={{
          transform: `translate(${(bgPanX + shakeX + whipOffsetPx).toFixed(1)}px, ${shakeY.toFixed(
            1
          )}px) scale(${bgScale.toFixed(4)}) rotate(${bgTilt.toFixed(2)}deg)`,
        }}
      >
        {bgSrc ? (
          <Img
            src={bgSrc}
            style={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
            }}
          />
        ) : (
          <CartoonBackground
            frame={frame}
            room={room}
            style={cartoonScene.style}
            palette={cartoonScene.roomPalette}
            accentColor={charA?.accentColor || "#FACC15"}
            pulseIntensity={activePulseIntensity}
          />
        )}
      </AbsoluteFill>

      {/* Light edge vignette only — keeps characters & arena bright and clean */}
      <AbsoluteFill
        style={{
          background:
            "radial-gradient(circle at 50% 45%, rgba(0,0,0,0) 58%, rgba(0,0,0,0.22) 100%)",
          pointerEvents: "none",
          zIndex: 8,
        }}
      />

      {/* Synchronized Source Audio */}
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
          transform: `translate(${(shakeX + whipOffsetPx * 0.65).toFixed(1)}px, ${shakeY.toFixed(
            1
          )}px) rotate(${bgTilt.toFixed(2)}deg)`,
          zIndex: 14,
          pointerEvents: "none",
        }}
      >
        {renderCharacter(charA, "A")}
        {renderCharacter(charB, "B")}
      </AbsoluteFill>

      {/* Background groove with speech-aware auto-ducking */}
      {resolvedMusicSrc ? (
        <Audio
          src={resolvedMusicSrc}
          loop
          volume={(f) => {
            const activeEnv = cartoonScene.audioEnvelope?.[f] ?? 0.25;
            const ducked = activeEnv > 0.25 ? musicBaseVolume * 0.34 : musicBaseVolume;
            const fadeOutStart = Math.max(0, durationInFrames - (isLoopEnabled ? 10 : 15));
            if (f >= fadeOutStart) {
              return interpolate(f, [fadeOutStart, durationInFrames], [ducked, 0], {
                extrapolateLeft: "clamp",
                extrapolateRight: "clamp",
              });
            }
            return ducked;
          }}
        />
      ) : null}

      {/* Comedy SFX */}
      {effSfxCues.map((cue, idx) => (
        <Sequence
          key={`c-sfx-${idx}-${cue.frame}-${cue.sfx}`}
          from={Math.max(0, Math.round(cue.frame))}
          durationInFrames={cue.sfx === "boom" ? 22 : 16}
        >
          <Audio src={staticFile(SFX_FILE_MAP[cue.sfx] || SFX_FILE_MAP.whoosh)} volume={cue.volume ?? 0.22} />
        </Sequence>
      ))}

      {/* Subtle transition whooshes */}
      {whooshFrames.map((wf, idx) => (
        <Sequence
          key={`c-whoosh-${idx}-${wf}`}
          from={Math.max(0, Math.round(wf) - 4)}
          durationInFrames={18}
        >
          <Audio src={resolvedWhooshSrc} volume={0.16} />
        </Sequence>
      ))}

      {/* Clean Broadcast Pill Subtitles */}
      <CartoonCaptionOverlay
        pages={captions}
        currentMs={currentMs}
        frame={frame}
        fps={fps}
        topPx={1365}
      />

      {/* Brief Clean Opening Hook Title (first 1.2s) */}
      {hookHeadline && frame < 36 ? (
        <div
          style={{
            position: "absolute",
            top: 112,
            left: 56,
            right: 56,
            display: "flex",
            justifyContent: "center",
            zIndex: 40,
            pointerEvents: "none",
            opacity: interpolate(frame, [0, 4, 26, 36], [0, 1, 1, 0], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            }),
          }}
        >
          <div
            style={{
              padding: "10px 24px",
              borderRadius: 14,
              backgroundColor: "rgba(12, 14, 18, 0.82)",
              color: "#FFFFFF",
              fontFamily: "'Montserrat', 'Inter', Arial, sans-serif",
              fontWeight: 800,
              fontSize: 38,
              lineHeight: 1.15,
              textAlign: "center",
            }}
          >
            {hookHeadline}
          </div>
        </div>
      ) : null}
    </AbsoluteFill>
  );
};
