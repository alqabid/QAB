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
import {
  TransitionSeries,
  linearTiming,
  springTiming,
} from "@remotion/transitions";
import { fade } from "@remotion/transitions/fade";
import { slide } from "@remotion/transitions/slide";
import { wipe } from "@remotion/transitions/wipe";
import { flip } from "@remotion/transitions/flip";
import { clockWipe } from "@remotion/transitions/clock-wipe";
import { loadBrandFonts } from "./fonts";
import { CartoonCharacterRig } from "./cartoon/CartoonCharacterRig";
import type {
  CaptionPage,
  CartoonArtStyle,
  CartoonCharacterTraits,
  StoryboardCharacter,
  StoryboardJobProps,
  StoryboardMotion,
  StoryboardScene,
  StoryboardTransition,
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

export function getSceneTransitionFrames(
  scene: StoryboardScene,
  nextScene?: StoryboardScene
): number {
  if (!nextScene || scene.transition === "none") return 0;
  const maxAllowed = Math.floor(
    Math.min(scene.durationInFrames || 90, nextScene.durationInFrames || 90) * 0.3
  );
  const target = Math.max(6, Math.round(scene.transitionFrames || 12));
  return Math.max(0, Math.min(18, maxAllowed, target));
}

export function computeStoryboardTotalFrames(scenes: StoryboardScene[] = []): number {
  if (!scenes.length) return 90;
  let total = 0;
  let overlap = 0;
  for (let i = 0; i < scenes.length; i++) {
    const dur = Math.max(36, Math.round(scenes[i].durationInFrames || 90));
    total += dur;
    if (i < scenes.length - 1) {
      overlap += getSceneTransitionFrames(scenes[i], scenes[i + 1]);
    }
  }
  return Math.max(36, total - overlap);
}

const DEFAULT_TRAITS: CartoonCharacterTraits = {
  species: "human",
  skinTone: "#C68642",
  hairStyle: "spiky",
  hairColor: "#18181B",
  facialHair: "stubble",
  glasses: "none",
  headphones: false,
  chain: false,
  outfitStyle: "hoodie",
  shirtColor: "#1E293B",
  shirtAccent: "#FACC15",
  build: "athletic",
};

const SceneCaptionsOverlay: React.FC<{
  pages: CaptionPage[];
  frame: number;
  fps: number;
}> = ({ pages, frame, fps }) => {
  const currentMs = (frame / fps) * 1000;
  const activePage = pages.find((p) => currentMs >= p.startMs && currentMs <= p.endMs);
  if (!activePage) return null;

  const pageStartFrame = Math.floor((activePage.startMs / 1000) * fps);
  const pop = spring({
    frame: Math.max(0, frame - pageStartFrame),
    fps,
    config: { damping: 16, stiffness: 320, mass: 0.6 },
  });

  return (
    <div
      style={{
        position: "absolute",
        top: 1365,
        left: 64,
        right: 64,
        display: "flex",
        justifyContent: "center",
        alignItems: "center",
        zIndex: 28,
        pointerEvents: "none",
        transform: `scale(${interpolate(pop, [0, 1], [0.94, 1])})`,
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
          backgroundColor: "rgba(12, 14, 18, 0.84)",
          boxShadow: "0 8px 24px rgba(0, 0, 0, 0.38)",
        }}
      >
        {activePage.words.map((w, idx) => {
          const isAccent = w.emphasis === "volt" || w.emphasis === "crimson";
          const isActive = currentMs >= w.startMs && currentMs <= w.endMs;
          return (
            <span
              key={`${w.startMs}-${idx}`}
              style={{
                fontFamily: "'Montserrat', 'Inter', Arial, sans-serif",
                fontWeight: 800,
                fontSize: 50,
                lineHeight: 1.18,
                letterSpacing: "-0.01em",
                color: isAccent || isActive ? "#FDE047" : "#FFFFFF",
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

function computeCameraTransform(
  motion: StoryboardMotion | undefined,
  frame: number,
  durationInFrames: number
) {
  const progress = Math.min(1, Math.max(0, frame / Math.max(1, durationInFrames)));
  switch (motion) {
    case "zoom-out":
      return `scale(${interpolate(progress, [0, 1], [1.14, 1.02]).toFixed(4)})`;
    case "pan-left":
      return `scale(1.1) translateX(${interpolate(progress, [0, 1], [28, -28]).toFixed(1)}px)`;
    case "pan-right":
      return `scale(1.1) translateX(${interpolate(progress, [0, 1], [-28, 28]).toFixed(1)}px)`;
    case "dramatic-push":
      return `scale(${interpolate(progress, [0, 1], [1.02, 1.18]).toFixed(4)})`;
    case "bounce-talk":
    case "zoom-in":
    default:
      return `scale(${interpolate(progress, [0, 1], [1.02, 1.11]).toFixed(4)})`;
  }
}

const StoryboardSceneView: React.FC<{
  scene: StoryboardScene;
  sceneIndex: number;
  style: CartoonArtStyle;
  character?: StoryboardCharacter;
}> = ({ scene, sceneIndex, style, character }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const dur = Math.max(36, Math.round(scene.durationInFrames || 90));

  const bgSrc = resolveMedia(scene.bgImageSrc);
  const spriteSrc = resolveMedia(scene.characterSpriteSrc);
  const videoSrc = resolveMedia(scene.animatedVideoSrc);
  const audioSrc = resolveMedia(scene.audioSrc);
  const accent = character?.accentColor || (sceneIndex % 2 === 0 ? "#FACC15" : "#38BDF8");

  const enterSpring = spring({
    frame,
    fps,
    config: { damping: 16, stiffness: 210, mass: 0.72 },
  });

  const talkBounce =
    scene.motion === "bounce-talk"
      ? Math.abs(Math.sin(frame * 0.38)) * -10
      : Math.sin(frame * 0.09) * 3;
  const charScale = interpolate(enterSpring, [0, 1], [0.92, 1.0]);
  const bgTransform = computeCameraTransform(scene.motion, frame, dur);

  const fallbackCaptions: CaptionPage[] = scene.captions?.length
    ? scene.captions
    : [
        {
          startMs: 0,
          endMs: Math.round((dur / fps) * 1000),
          words: String(scene.dialogue || "")
            .trim()
            .split(/\s+/)
            .filter(Boolean)
            .slice(0, 6)
            .map((t, i, arr) => {
              const totalMs = (dur / fps) * 1000;
              const slot = totalMs / Math.max(1, arr.length);
              return {
                text: t,
                startMs: Math.round(i * slot),
                endMs: Math.round((i + 1) * slot),
                emphasis: i === arr.length - 1 ? "volt" : "normal",
              };
            }),
        },
      ];

  return (
    <AbsoluteFill style={{ backgroundColor: "#0f1422", overflow: "hidden" }}>
      {/* Animated 2.5D Background Layer */}
      <AbsoluteFill style={{ transform: bgTransform }}>
        {bgSrc ? (
          <Img
            src={bgSrc}
            style={{ width: "100%", height: "100%", objectFit: "cover" }}
          />
        ) : (
          <AbsoluteFill
            style={{
              background:
                sceneIndex % 2 === 0
                  ? "radial-gradient(circle at 50% 34%, #2e2560 0%, #14192d 55%, #090c16 100%)"
                  : "radial-gradient(circle at 48% 36%, #1e3a5f 0%, #111b2e 58%, #090d16 100%)",
            }}
          >
            {/* Subtle animated depth horizon lines when rendered without external image */}
            <div
              style={{
                position: "absolute",
                left: "-10%",
                right: "-10%",
                bottom: 0,
                height: "36%",
                borderTop: `3px solid ${accent}44`,
                background:
                  "linear-gradient(180deg, rgba(15,23,42,0.75) 0%, rgba(7,10,19,0.96) 100%)",
              }}
            />
          </AbsoluteFill>
        )}
      </AbsoluteFill>

      {/* Light Framing Vignette */}
      <AbsoluteFill
        style={{
          background:
            "radial-gradient(circle at 50% 45%, rgba(0,0,0,0) 56%, rgba(0,0,0,0.28) 100%)",
          pointerEvents: "none",
        }}
      />

      {/* Foreground Animated Character Layer */}
      {videoSrc ? (
        <div
          style={{
            position: "absolute",
            left: "50%",
            bottom: 0,
            width: "100%",
            height: "78%",
            transform: `translate(-50%, 0) scale(${charScale.toFixed(4)})`,
            display: "flex",
            justifyContent: "center",
            alignItems: "flex-end",
            zIndex: 14,
          }}
        >
          <OffthreadVideo
            src={videoSrc}
            volume={0}
            style={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
              borderRadius: "24px 24px 0 0",
            }}
          />
        </div>
      ) : spriteSrc ? (
        <div
          style={{
            position: "absolute",
            left: "50%",
            bottom: -30,
            width: 920,
            height: 1280,
            transform: `translate(-50%, ${talkBounce.toFixed(1)}px) scale(${charScale.toFixed(4)})`,
            transformOrigin: "center bottom",
            display: "flex",
            justifyContent: "center",
            alignItems: "flex-end",
            filter: "drop-shadow(0 20px 34px rgba(0,0,0,0.55))",
            zIndex: 14,
          }}
        >
          <Img
            src={spriteSrc}
            style={{
              width: "100%",
              height: "100%",
              objectFit: "contain",
              objectPosition: "center bottom",
            }}
          />
        </div>
      ) : (
        <div
          style={{
            position: "absolute",
            left: sceneIndex % 2 === 0 ? "56%" : "44%",
            bottom: -140,
            width: 900,
            height: 1575,
            transform: `translate(-50%, ${talkBounce.toFixed(1)}px) scale(${charScale.toFixed(4)})`,
            transformOrigin: "center bottom",
            filter: "drop-shadow(0 18px 30px rgba(0,0,0,0.45))",
            zIndex: 14,
          }}
        >
          <CartoonCharacterRig
            traits={character?.traits || DEFAULT_TRAITS}
            style={style}
            emotion={scene.emotion || "talking"}
            gesture={scene.gesture || (sceneIndex % 2 === 0 ? "point" : "peace")}
            isSpeaking
            audioLevel={0.68}
            frame={frame}
            fps={fps}
            seedOffset={sceneIndex * 19}
            facing={sceneIndex % 2 === 0 ? "left" : "right"}
            lookDirection={sceneIndex % 2 === 0 ? "left" : "right"}
            accentColor={accent}
            uid={`sb-${sceneIndex}`}
          />
        </div>
      )}

      {/* Subtle Speaker Indicator Tag */}
      {scene.speakerName ? (
        <div
          style={{
            position: "absolute",
            top: 96,
            left: 56,
            zIndex: 25,
            display: "inline-flex",
            alignItems: "center",
            gap: 10,
            padding: "9px 20px",
            borderRadius: 999,
            backgroundColor: "rgba(12, 14, 18, 0.80)",
            border: `2px solid ${accent}`,
          }}
        >
          <span
            style={{
              width: 10,
              height: 10,
              borderRadius: "50%",
              backgroundColor: accent,
            }}
          />
          <span
            style={{
              fontFamily: "'Montserrat', 'Inter', sans-serif",
              fontWeight: 800,
              fontSize: 24,
              color: "#FFFFFF",
              letterSpacing: "0.04em",
              textTransform: "uppercase",
            }}
          >
            {scene.speakerName}
          </span>
        </div>
      ) : null}

      {/* Timed Scene Captions */}
      <SceneCaptionsOverlay pages={fallbackCaptions} frame={frame} fps={fps} />

      {/* Synchronized Neural TTS Audio */}
      {audioSrc ? <Audio src={audioSrc} volume={1.0} /> : null}

      {/* Beat SFX */}
      {scene.sfx && scene.sfx !== "none" ? (
        <Sequence from={2} durationInFrames={20}>
          <Audio src={staticFile(SFX_FILE_MAP[scene.sfx] || SFX_FILE_MAP.whoosh)} volume={0.2} />
        </Sequence>
      ) : null}
    </AbsoluteFill>
  );
};

function renderSceneTransitionEl(
  type: StoryboardTransition | undefined,
  sceneIndex: number,
  width: number,
  height: number,
  durationInFrames: number
) {
  const dir = sceneIndex % 2 === 0 ? "from-right" : "from-left";
  if (type === "wipe") {
    return (
      <TransitionSeries.Transition
        presentation={wipe({ direction: dir })}
        timing={springTiming({ durationInFrames, config: { damping: 200 } })}
      />
    );
  }
  if (type === "fade") {
    return (
      <TransitionSeries.Transition
        presentation={fade()}
        timing={linearTiming({ durationInFrames })}
      />
    );
  }
  if (type === "flip") {
    return (
      <TransitionSeries.Transition
        presentation={flip({ direction: "from-right" })}
        timing={springTiming({ durationInFrames, config: { damping: 200 } })}
      />
    );
  }
  if (type === "clock-wipe") {
    return (
      <TransitionSeries.Transition
        presentation={clockWipe({ width, height })}
        timing={linearTiming({ durationInFrames })}
      />
    );
  }
  return (
    <TransitionSeries.Transition
      presentation={slide({ direction: dir })}
      timing={springTiming({ durationInFrames, config: { damping: 200 } })}
    />
  );
}

export const QabStoryboardShort: React.FC<StoryboardJobProps> = ({
  scenes = [],
  characters = [],
  style = "saturday-2d",
  musicSrc,
  musicBaseVolume = 0.06,
  durationInFrames,
}) => {
  loadBrandFonts();
  const { width, height } = useVideoConfig();
  const resolvedMusicSrc = resolveMedia(musicSrc);
  const totalFrames = durationInFrames || computeStoryboardTotalFrames(scenes);

  return (
    <AbsoluteFill style={{ backgroundColor: "#090c16" }}>
      <TransitionSeries>
        {scenes.map((scene, idx) => {
          const nextScene = scenes[idx + 1];
          const tFrames = getSceneTransitionFrames(scene, nextScene);
          const charMatch = characters.find(
            (c) => c.name?.toLowerCase() === scene.speakerName?.toLowerCase()
          );

          return (
            <React.Fragment key={scene.id || `scene-${idx}`}>
              <TransitionSeries.Sequence
                durationInFrames={Math.max(36, Math.round(scene.durationInFrames || 90))}
              >
                <StoryboardSceneView
                  scene={scene}
                  sceneIndex={idx}
                  style={style}
                  character={charMatch || characters[idx % Math.max(1, characters.length)]}
                />
              </TransitionSeries.Sequence>

              {nextScene && tFrames > 0
                ? renderSceneTransitionEl(scene.transition, idx, width, height, tFrames)
                : null}
            </React.Fragment>
          );
        })}
      </TransitionSeries>

      {resolvedMusicSrc ? (
        <Audio
          src={resolvedMusicSrc}
          loop
          volume={(f) => {
            const fadeOutStart = Math.max(0, totalFrames - 18);
            if (f >= fadeOutStart) {
              return interpolate(f, [fadeOutStart, totalFrames], [musicBaseVolume, 0], {
                extrapolateLeft: "clamp",
                extrapolateRight: "clamp",
              });
            }
            return musicBaseVolume;
          }}
        />
      ) : null}
    </AbsoluteFill>
  );
};
