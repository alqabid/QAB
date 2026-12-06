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
import { CartoonBackground } from "./cartoon/CartoonBackgrounds";
import { CartoonCharacterRig } from "./cartoon/CartoonCharacterRig";
import type {
  CaptionPage,
  CartoonArtStyle,
  CartoonBeat,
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
  shirtColor: "#F8FAFC",
  shirtAccent: "#FACC15",
};

const DEFAULT_FALLBACK_TRAITS_B: CartoonCharacterTraits = {
  species: "human",
  skinTone: "#C68642",
  hairStyle: "curly-top",
  hairColor: "#18181B",
  facialHair: "none",
  glasses: "none",
  headphones: false,
  chain: false,
  outfitStyle: "jersey",
  shirtColor: "#111827",
  shirtAccent: "#22C55E",
};

export function resolveSceneRoom(scene: CartoonSceneData): CartoonSceneRoom {
  if (scene.sceneRoom) return scene.sceneRoom;
  switch (scene.bgPreset) {
    case "gaming-studio":
    case "podcast-desk":
    case "city-street":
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
}> = ({ pages, currentMs, frame, fps, topPx = 1310 }) => {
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
    case "comic-book":
      return "contrast(1.1) saturate(1.2)";
    case "clay-3d":
    case "south-park":
      return "contrast(1.04) saturate(1.12)";
    case "anime-3d":
    case "anime-2d":
    case "neural-anime":
      return "contrast(1.09) saturate(1.22)";
    case "vinyl-toy-3d":
    case "chibi-pop":
      return "contrast(1.05) saturate(1.16)";
    case "pixar-3d":
    case "saturday-2d":
    default:
      return "contrast(1.06) saturate(1.14)";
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
        inset: -90,
        width: "120%",
        height: "120%",
        transform: `rotate(${rotationDeg}deg)`,
        opacity: 0.24,
        zIndex: 0,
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

function mapPoseToEmotion(pose: CartoonPoseKey): CartoonEmotion {
  if (pose === "laughing") return "laughing";
  if (pose === "shocked") return "shocked";
  return "talking";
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
  stickerCues = [],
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
  const effStickerCues = stickerCues.length > 0 ? stickerCues : cartoonScene.stickerCues || [];
  const isLoopEnabled = Boolean(seamlessLoop || cartoonScene.seamlessLoop);
  const activePhonemeMouth: PhonemeMouthCode | undefined = (cartoonScene.mouthCues || []).find(
    (c) => frame >= c.startFrame && frame < c.endFrame
  )?.mouth;

  const loopSnapScale =
    isLoopEnabled && durationInFrames > 30 && frame >= durationInFrames - 10
      ? interpolate(frame, [durationInFrames - 10, durationInFrames], [1, 1.04], {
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
    config: { damping: 14, stiffness: 210, mass: 0.72 },
  });

  const envRaw = cartoonScene.audioEnvelope?.[frame] ?? 0.32;
  const env = Math.max(0, Math.min(1, Number.isFinite(envRaw) ? envRaw : 0.32));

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

  const isAiSprites =
    cartoonScene.renderMode === "ai-sprites" &&
    Boolean(cartoonScene.bgImageSrc) &&
    Boolean(charA?.poses?.talking);

  const isCloseupA =
    !hasTwoChars ||
    activeBeat.cameraShot === "closeup-a" ||
    activeBeat.cameraShot === "dutch-punchline";
  const isCloseupB = hasTwoChars && activeBeat.cameraShot === "closeup-b";

  // 2.5D Background camera motion
  const isCloseup = isCloseupA || isCloseupB;
  const baseBgScale = isCloseup ? 1.1 : 1.03;
  const bgScale =
    baseBgScale +
    (isCloseup ? 0.03 * beatSpring : 0.02 * Math.sin(frame / 45)) +
    activePulseIntensity * 0.045;
  const bgPanX =
    (isCloseupA && hasTwoChars ? 22 : isCloseupB ? -22 : 0) +
    Math.sin(frame / 55) * 9;
  const bgTilt =
    activeBeat.cameraShot === "dutch-punchline"
      ? interpolate(beatSpring, [0, 1], [0, -2.2])
      : 0;

  const styleFilter = getStyleFilter(cartoonScene.style);
  const bgSrc = resolveMedia(cartoonScene.bgImageSrc);
  const audioSrc = resolveMedia(cartoonScene.audioSrc);
  const resolvedMusicSrc = resolveMedia(musicSrc);
  const resolvedWhooshSrc = staticFile("audio/whoosh.mp3");
  const room = resolveSceneRoom(cartoonScene);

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
    if (isSpeaker && (env > 0.78 || activePulseIntensity > 0.55)) {
      poseKey = poseKey === "laughing" ? "laughing" : "shocked";
    }

    const baseEmotion: CartoonEmotion =
      (role === "A" ? activeBeat.emotionA : activeBeat.emotionB) || mapPoseToEmotion(poseKey);
    const effectiveEmotion: CartoonEmotion =
      isSpeaker && (env > 0.8 || activePulseIntensity > 0.6) && baseEmotion === "talking"
        ? "shocked"
        : baseEmotion;

    const gesture: CartoonGesture =
      (role === "A" ? activeBeat.gestureA : activeBeat.gestureB) ||
      (effectiveEmotion === "shocked" || effectiveEmotion === "screaming"
        ? "hands-up"
        : effectiveEmotion === "laughing"
          ? "laugh-clutch"
          : isSpeaker
            ? "point"
            : "idle");

    const spriteSrc = isAiSprites
      ? resolveMedia(char.poses?.[poseKey] || char.poses?.talking)
      : undefined;

    // Live audio-reactive puppet animation
    const speakingEnergy = isSpeaker ? env : env * 0.16;
    const breathY = Math.sin(frame * 0.09 + (role === "B" ? 1.7 : 0)) * 5;
    const bounceY = -speakingEnergy * 20 - activePulseIntensity * (isSpeaker ? 14 : 4);
    const squashX = 1 - speakingEnergy * 0.024;
    const stretchY = 1 + speakingEnergy * 0.048;
    const headTiltDeg = isSpeaker
      ? Math.sin(frame * 0.22) * (1.1 + speakingEnergy * 2.4)
      : Math.sin(frame * 0.08 + 1.1) * 1.0;

    const isHeroSolo =
      !hasTwoChars ||
      isCloseupB ||
      (isCloseupA && activeBeat.cameraShot !== "dutch-punchline");

    const widthPx = isAiSprites ? (isHeroSolo ? 860 : 620) : isHeroSolo ? 820 : 560;
    const heightPx = isAiSprites ? (isHeroSolo ? 1080 : 880) : isHeroSolo ? 1020 : 710;
    const bottomPx = isAiSprites ? (isHeroSolo ? 240 : 280) : isHeroSolo ? 300 : 395;
    const leftExpr = isHeroSolo ? "50%" : role === "A" ? "27%" : "73%";

    const shotScale = isHeroSolo
      ? interpolate(beatSpring, [0, 1], [0.94, 1.02])
      : isSpeaker
        ? 1.06
        : 0.93;

    const brightness = isSpeaker ? 1.02 : 0.9;
    const showBurst = isSpeaker && (activePulseIntensity > 0.35 || env > 0.72);
    const lookDirection: "left" | "right" | "camera" =
      isHeroSolo ||
      activeBeat.cameraShot === "dutch-punchline" ||
      effectiveEmotion === "deadpan" ||
      activeBeat.activeSpeaker === "BOTH"
        ? "camera"
        : role === "A"
          ? "right"
          : "left";

    const traits: CartoonCharacterTraits =
      char.traits || (role === "A" ? DEFAULT_FALLBACK_TRAITS_A : DEFAULT_FALLBACK_TRAITS_B);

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
          filter: isAiSprites
            ? `brightness(${brightness}) drop-shadow(0 26px 42px rgba(0, 0, 0, 0.72)) drop-shadow(0 0 28px ${char.accentColor}44)`
            : `brightness(${brightness}) drop-shadow(0 22px 34px rgba(0, 0, 0, 0.55))`,
          pointerEvents: "none",
        }}
      >
        {showBurst ? (
          <ComicSpeedLines color={char.accentColor} rotationDeg={frame * 2.5} />
        ) : null}

        {isAiSprites && spriteSrc ? (
          <Img
            src={spriteSrc}
            style={{
              position: "relative",
              zIndex: 2,
              width: "100%",
              height: "100%",
              objectFit: "contain",
              objectPosition: "center bottom",
            }}
          />
        ) : (
          <div style={{ position: "relative", zIndex: 2, width: "100%", height: "100%" }}>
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
              lookDirection={lookDirection}
              accentColor={char.accentColor || "#FACC15"}
              uid={`short-${role}`}
            />
          </div>
        )}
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
        transform: loopSnapScale !== 1 ? `scale(${loopSnapScale.toFixed(4)})` : undefined,
      }}
    >
      {/* 2.5D Animated Illustrated Cartoon World (or AI / FLUX / AnimeGAN BG when available) */}
      <AbsoluteFill
        style={{
          transform: `translate(${(bgPanX + shakeX).toFixed(1)}px, ${shakeY.toFixed(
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

      {/* Atmospheric vignette + bottom caption legibility scrim */}
      <AbsoluteFill
        style={{
          background:
            "radial-gradient(circle at 50% 38%, rgba(0,0,0,0) 42%, rgba(0,0,0,0.42) 100%), linear-gradient(180deg, rgba(0,0,0,0.34) 0%, rgba(0,0,0,0) 20%, rgba(0,0,0,0) 56%, rgba(0,0,0,0.82) 100%)",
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
            top: 250,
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

      {/* Optional subtle background groove with speech-aware auto-ducking */}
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

      {/* Comedy Soundboard SFX (whoosh, vine-boom, pop-ding, record-scratch) */}
      {effSfxCues.map((cue, idx) => (
        <Sequence
          key={`c-sfx-${idx}-${cue.frame}-${cue.sfx}`}
          from={Math.max(0, Math.round(cue.frame))}
          durationInFrames={cue.sfx === "boom" ? 22 : 16}
        >
          <Audio src={staticFile(SFX_FILE_MAP[cue.sfx] || SFX_FILE_MAP.whoosh)} volume={cue.volume ?? 0.22} />
        </Sequence>
      ))}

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

      {/* Keyword-triggered Animated Comic Sticker Popups */}
      {effStickerCues.map((st, idx) => {
        if (frame < st.frame || frame >= st.frame + st.durationFrames) return null;
        const local = frame - st.frame;
        const popScale = spring({
          frame: local,
          fps,
          config: { damping: 10, stiffness: 300, mass: 0.65 },
        });
        const op = interpolate(local, [0, 4, st.durationFrames - 8, st.durationFrames], [0, 1, 1, 0], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
        });
        return (
          <div
            key={`c-sticker-${idx}-${st.frame}`}
            style={{
              position: "absolute",
              top: 250,
              left: 48,
              zIndex: 34,
              display: "flex",
              alignItems: "center",
              gap: 10,
              padding: "10px 20px",
              borderRadius: 24,
              background: "#111827",
              border: "4px solid #FACC15",
              boxShadow: "0 12px 26px rgba(0,0,0,0.62)",
              transform: `rotate(-6deg) scale(${popScale.toFixed(3)})`,
              opacity: op,
              pointerEvents: "none",
            }}
          >
            <span style={{ fontSize: 42, lineHeight: 1 }}>{st.emoji}</span>
            {st.label ? (
              <span
                style={{
                  fontFamily: "'Archivo Black', 'Montserrat', sans-serif",
                  fontSize: 28,
                  color: "#FACC15",
                  letterSpacing: "0.03em",
                }}
              >
                {st.label}
              </span>
            ) : null}
          </div>
        );
      })}

      {/* Word-by-word punchy captions below faces */}
      <CartoonCaptionOverlay
        pages={captions}
        currentMs={currentMs}
        frame={frame}
        fps={fps}
        topPx={1360}
      />

      {/* Opening kinetic hook banner (first 1.4s) */}
      {hookHeadline && frame < 42 ? (
        <div
          style={{
            position: "absolute",
            top: 112,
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
