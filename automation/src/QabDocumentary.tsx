import React from "react";
import {
  AbsoluteFill,
  Audio,
  Easing,
  Img,
  Loop,
  OffthreadVideo,
  Sequence,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { TransitionSeries, linearTiming } from "@remotion/transitions";
import { fade } from "@remotion/transitions/fade";
import { slide } from "@remotion/transitions/slide";
import { wipe } from "@remotion/transitions/wipe";
import { isMotionGraphicsLayout, MotionGraphicsBeatView } from "./motion/DocumentaryMotionScenes";
import { ContinuousDossierWorld } from "./motion/DossierDeskScenes";
import {
  pickCinemaTransitionPresentation,
  rackFocusTransition,
} from "./motion/CinemaTransitions";
import { EditorialChapterBar } from "./motion/ShotcraftPrimitives";
import { loadBrandFonts } from "./fonts";
import type {
  BibliographySource,
  CaptionPage,
  DocumentaryBeat,
  DocumentaryJobProps,
  DocumentaryTone,
  DocumentaryVisualCue,
  DocumentaryVisualStyle,
  VerifiedSocial,
} from "./types";

const INTER_FONT = "Inter, -apple-system, BlinkMacSystemFont, sans-serif";
const SERIF_FONT = "'DM Serif Display', Georgia, serif";
const MONO_FONT = "'JetBrains Mono', monospace";

const COLD_OPEN_FRAMES = 105; // 3.5s theatrical cold open title sequence
const TRANSITION_FRAMES = 12; // 0.4s cinema cross-dissolve
const CHAPTER_AUDIO_DELAY_FRAMES = 32; // ~1.07s breathing room so chapter title card clears before narration starts
const CREDITS_FRAMES = 300; // 10s closing archive + Subscribe End-Screen Outro

const SFX_MAP: Record<string, string> = {
  whoosh: "audio/whoosh.mp3",
  boom: "audio/vine-boom.mp3",
  pop: "audio/pop-ding.mp3",
  paper: "audio/paper-flip.mp3",
  shutter: "audio/camera-shutter.mp3",
};

function resolveAsset(src?: string): string {
  if (!src) return "";
  if (src.startsWith("data:") || src.startsWith("http")) return src;
  return staticFile(src);
}

export function computeDocumentaryTotalFrames(beats: DocumentaryBeat[] = []): number {
  if (!Array.isArray(beats) || beats.length === 0) {
    return COLD_OPEN_FRAMES + CREDITS_FRAMES + 90;
  }
  const totalBeats = beats.reduce((acc, b) => acc + Math.max(45, Number(b.durationInFrames) || 120), 0);
  const transitions = Math.max(0, beats.length + 1) * TRANSITION_FRAMES;
  const rawTotal = COLD_OPEN_FRAMES + totalBeats + CREDITS_FRAMES - transitions;
  // Cap at 12 minutes (720s @ 30fps = 21,600 frames; AI documentaries enforce 480s in documentary.mjs)
  return Math.min(21600, Math.max(90, rawTotal));
}

function getToneColorGrade(tone?: DocumentaryTone): { filter: string; tint: string } {
  switch (tone) {
    case "prestige":
      return {
        filter: "contrast(1.07) saturate(0.92) sepia(0.06)",
        tint: "rgba(30, 20, 10, 0.16)",
      };
    case "rise-and-fall":
      return {
        filter: "contrast(1.12) saturate(0.88) brightness(0.95)",
        tint: "rgba(22, 10, 12, 0.18)",
      };
    case "tech-empire":
      return {
        filter: "contrast(1.08) saturate(0.86) hue-rotate(-4deg)",
        tint: "rgba(8, 22, 34, 0.20)",
      };
    case "investigative":
    default:
      return {
        filter: "contrast(1.09) saturate(0.84) brightness(0.96)",
        tint: "rgba(8, 18, 32, 0.22)",
      };
  }
}

function getCameraTransform(
  beatIdx: number,
  cueIdx: number,
  localFrame: number,
  segLen: number,
  isVideo: boolean
): string {
  const safeLen = Math.max(2, segLen);
  const p = interpolate(localFrame, [0, safeLen], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.bezier(0.25, 0.1, 0.25, 1),
  });

  if (isVideo) {
    const vidScale = beatIdx % 2 === 0 ? 1.01 + p * 0.028 : 1.038 - p * 0.024;
    return `scale(${vidScale.toFixed(4)})`;
  }

  const move = Math.abs(beatIdx * 3 + cueIdx) % 6;
  switch (move) {
    case 0: // Slow push-in
      return `scale(${(1.0 + p * 0.075).toFixed(4)})`;
    case 1: // Slow pull-out reveal
      return `scale(${(1.085 - p * 0.075).toFixed(4)})`;
    case 2: { // Ken Burns pan left -> right
      const tx = -18 + p * 36;
      return `scale(1.07) translateX(${tx.toFixed(2)}px)`;
    }
    case 3: { // Ken Burns pan right -> left
      const tx = 18 - p * 36;
      return `scale(1.07) translateX(${tx.toFixed(2)}px)`;
    }
    case 4: { // Subtle crane tilt upward
      const ty = 14 - p * 26;
      return `scale(1.065) translateY(${ty.toFixed(2)}px)`;
    }
    case 5:
    default: { // Gentle diagonal float
      const tx = -10 + p * 20;
      const ty = 8 - p * 16;
      return `scale(1.06) translate(${tx.toFixed(2)}px, ${ty.toFixed(2)}px)`;
    }
  }
}

function resolveVisualCues(beat: DocumentaryBeat): DocumentaryVisualCue[] {
  if (Array.isArray(beat.visualCues) && beat.visualCues.length > 0) {
    const valid = beat.visualCues.filter((c) => c?.src);
    if (valid.length > 0) return valid;
  }
  const out: DocumentaryVisualCue[] = [];
  if (beat.bgVideoSrc) {
    out.push({
      kind: "video",
      src: beat.bgVideoSrc,
      videoStartFrame: beat.bgVideoStartFrame,
      videoDurationFrames: beat.bgVideoDurationFrames,
      aspectRatio: 1.778,
      credit: beat.sourceCredit || beat.mediaCredit,
    });
  } else if (beat.bgImageSrc) {
    out.push({
      kind: "photo",
      src: beat.bgImageSrc,
      aspectRatio: beat.bgImageAspect ?? 1.778,
      credit: beat.sourceCredit || beat.mediaCredit,
    });
  }
  return out;
}

function getTimedWordsFromBeat(beat: DocumentaryBeat, durationFrames: number, fps: number) {
  const fromCaptions = (beat.captions || []).flatMap((p) => p.words || []);
  if (fromCaptions.length > 0) return fromCaptions;

  const tokens = String(beat.narration || "").trim().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return [];
  const totalMs = Math.max(1200, ((durationFrames - 18) / fps) * 1000);
  const stepMs = Math.floor(totalMs / tokens.length);
  return tokens.map((text, idx) => ({
    text,
    startMs: idx * stepMs,
    endMs: (idx + 1) * stepMs,
    emphasis: "normal" as const,
  }));
}

function isHeroPunchWord(word: string, emphasisList: string[] = []): boolean {
  const clean = String(word || "").replace(/[.,!?;:"'()]/g, "");
  if (!clean) return false;
  if (/^\$?\d[\d,.%kKmMbB+]*$/.test(clean)) return true;
  if (emphasisList.some((e) => e.toLowerCase() === clean.toLowerCase())) return true;
  return false;
}

function parseAnimatedStat(rawVal: string, frame: number): string {
  const str = String(rawVal || "").trim();
  if (!str) return "";
  const m = str.match(/^([^0-9-]*)(-?\d[\d,]*(?:\.\d+)?)(.*)$/);
  if (!m) return str;
  const [, prefix, numPart, suffix] = m;
  const hasComma = numPart.includes(",");
  const target = Number(numPart.replace(/,/g, ""));
  if (!Number.isFinite(target) || Math.abs(target) > 1e12) return str;

  const decimals = numPart.includes(".") ? numPart.split(".")[1].length : 0;
  const startVal = target >= 1800 && target <= 2099 && decimals === 0 ? target - 12 : 0;
  const progress = interpolate(frame, [4, 28], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.out(Easing.cubic),
  });
  const current = startVal + (target - startVal) * progress;
  const formatted =
    decimals > 0
      ? current.toFixed(decimals)
      : hasComma
        ? Math.round(current).toLocaleString("en-US")
        : String(Math.round(current));
  return `${prefix}${formatted}${suffix}`;
}

/**
 * Lightweight 35mm optical lens vignette & subtle matte bars (zero CPU SVG filter overhead).
 */
const CinemaAtmosphereOverlay: React.FC<{ letterboxHeight?: number }> = ({ letterboxHeight = 0 }) => {
  return (
    <AbsoluteFill style={{ pointerEvents: "none", zIndex: 38 }}>
      {/* Subtle static CSS halftone micro-texture (fast GPU/CSS compositing) */}
      <AbsoluteFill
        style={{
          opacity: 0.028,
          backgroundImage:
            "radial-gradient(rgba(255,255,255,0.6) 0.5px, transparent 0.5px)",
          backgroundSize: "4px 4px",
        }}
      />

      {/* Subtle 35mm optical lens vignette */}
      <AbsoluteFill
        style={{
          background:
            "radial-gradient(ellipse at center, rgba(0,0,0,0) 54%, rgba(4,5,8,0.48) 100%)",
        }}
      />

      {letterboxHeight > 0 && (
        <>
          <div
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              right: 0,
              height: letterboxHeight,
              backgroundColor: "#040507",
            }}
          />
          <div
            style={{
              position: "absolute",
              bottom: 0,
              left: 0,
              right: 0,
              height: letterboxHeight,
              backgroundColor: "#040507",
            }}
          />
        </>
      )}
    </AbsoluteFill>
  );
};

const BackdropCueMediaLayer: React.FC<{
  cue: DocumentaryVisualCue;
  beat: DocumentaryBeat;
  cameraTransform: string;
  filterCss: string;
  forceBlurBg: boolean;
}> = ({ cue, beat, cameraTransform, filterCss, forceBlurBg }) => {
  const mediaUrl = resolveAsset(cue.src);
  if (!mediaUrl) return null;

  const isPortraitPhoto = cue.kind === "photo" && Number(cue.aspectRatio || 1.778) < 1.22;
  const safeLoopFrames = Math.max(
    60,
    Math.floor(Number(cue.videoDurationFrames || beat.bgVideoDurationFrames || 300)) - 10
  );

  if (cue.kind === "video") {
    return (
      <Loop durationInFrames={safeLoopFrames} layout="none">
        <OffthreadVideo
          src={mediaUrl}
          startFrom={Math.max(0, Number(cue.videoStartFrame || beat.bgVideoStartFrame || 0))}
          muted
          style={{
            width: "100%",
            height: "100%",
            objectFit: "cover",
            transform: forceBlurBg ? "scale(1.06)" : cameraTransform,
            filter: forceBlurBg ? "blur(26px) brightness(0.42) contrast(1.06)" : filterCss,
          }}
        />
      </Loop>
    );
  }

  if (isPortraitPhoto) {
    return (
      <AbsoluteFill>
        <Img
          src={mediaUrl}
          style={{
            width: "100%",
            height: "100%",
            objectFit: "cover",
            transform: "scale(1.12)",
            filter: "blur(36px) brightness(0.28) saturate(0.85)",
          }}
        />
        {!forceBlurBg && (
          <div
            style={{
              position: "absolute",
              top: "10%",
              right: 76,
              width: "42%",
              height: "80%",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Img
              src={mediaUrl}
              style={{
                maxWidth: "100%",
                maxHeight: "100%",
                objectFit: "contain",
                borderRadius: 6,
                boxShadow: "0 24px 64px rgba(0,0,0,0.78)",
                transform: cameraTransform,
                filter: filterCss,
              }}
            />
          </div>
        )}
      </AbsoluteFill>
    );
  }

  return (
    <Img
      src={mediaUrl}
      style={{
        width: "100%",
        height: "100%",
        objectFit: "cover",
        objectPosition: "center 24%",
        transform: forceBlurBg ? "scale(1.08)" : cameraTransform,
        filter: forceBlurBg ? "blur(26px) brightness(0.4)" : filterCss,
      }}
    />
  );
};

/**
 * Multi-shot aspect-ratio-safe cinema backdrop with true dual-layer cross-dissolves
 * (zero dip-to-black flashes between B-roll cuts) and tone-calibrated film color grading.
 */
const SmartCinemaBackdrop: React.FC<{
  beat: DocumentaryBeat;
  beatIndex?: number;
  tone?: DocumentaryTone;
  dimOpacity?: number;
  forceBlurBg?: boolean;
}> = ({ beat, beatIndex = 0, tone = "investigative", dimOpacity = 0.36, forceBlurBg = false }) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();

  const cues = resolveVisualCues(beat);
  const grade = getToneColorGrade(tone);

  if (cues.length === 0) {
    return (
      <AbsoluteFill
        style={{
          background: "radial-gradient(circle at 46% 38%, #141923 0%, #080A0F 65%, #040508 100%)",
        }}
      />
    );
  }

  const totalDur = Math.max(45, durationInFrames);
  const segLen = Math.max(30, Math.floor(totalDur / cues.length));
  const activeIdx = Math.min(cues.length - 1, Math.floor(frame / segLen));
  const localFrame = frame - activeIdx * segLen;
  const activeCue = cues[activeIdx];
  const prevCue = activeIdx > 0 ? cues[activeIdx - 1] : null;
  const dissolveFrames = 10;
  const crossFade =
    prevCue && localFrame < dissolveFrames
      ? interpolate(localFrame, [0, dissolveFrames], [0, 1], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
        })
      : 1;

  const isPortraitPhoto =
    activeCue.kind === "photo" && Number(activeCue.aspectRatio || 1.778) < 1.22;
  const activeTransform = getCameraTransform(
    beatIndex,
    activeIdx,
    localFrame,
    segLen,
    activeCue.kind === "video"
  );
  const prevTransform = prevCue
    ? getCameraTransform(beatIndex, activeIdx - 1, segLen + localFrame, segLen, prevCue.kind === "video")
    : "";
  const creditLabel = activeCue.credit || beat.sourceCredit || beat.mediaCredit || "";

  return (
    <AbsoluteFill style={{ overflow: "hidden", backgroundColor: "#050608" }}>
      {prevCue && crossFade < 0.999 && (
        <AbsoluteFill style={{ opacity: 1 }}>
          <BackdropCueMediaLayer
            cue={prevCue}
            beat={beat}
            cameraTransform={prevTransform}
            filterCss={grade.filter}
            forceBlurBg={forceBlurBg}
          />
        </AbsoluteFill>
      )}

      <AbsoluteFill style={{ opacity: crossFade }}>
        <BackdropCueMediaLayer
          cue={activeCue}
          beat={beat}
          cameraTransform={activeTransform}
          filterCss={grade.filter}
          forceBlurBg={forceBlurBg}
        />
      </AbsoluteFill>

      {/* Tone-calibrated color grade tint */}
      <AbsoluteFill
        style={{
          backgroundColor: grade.tint,
          mixBlendMode: "multiply",
          pointerEvents: "none",
        }}
      />

      {/* Directional cinema readability scrim (left & bottom, zero boxed edges) */}
      <AbsoluteFill
        style={{
          background: isPortraitPhoto
            ? "linear-gradient(90deg, rgba(5,6,8,0.88) 0%, rgba(5,6,8,0.68) 48%, rgba(5,6,8,0.16) 100%)"
            : `linear-gradient(180deg, rgba(5,6,8,${dimOpacity * 0.58}) 0%, rgba(5,6,8,${dimOpacity * 0.42}) 48%, rgba(5,6,8,${Math.min(0.9, dimOpacity + 0.36)}) 100%)`,
        }}
      />

      {/* Minimalist subtle credit in bottom-right ONLY for third-party archival clips */}
      {creditLabel && !forceBlurBg && (
        <div
          style={{
            position: "absolute",
            bottom: 24,
            right: 36,
            fontFamily: MONO_FONT,
            fontWeight: 700,
            fontSize: 12,
            letterSpacing: "0.06em",
            color: "rgba(255, 255, 255, 0.42)",
            textShadow: "0 1px 8px rgba(0,0,0,0.92)",
            zIndex: 24,
          }}
        >
          {creditLabel}
        </div>
      )}
    </AbsoluteFill>
  );
};

/**
 * 3.5-Second Theatrical Cold Open Title Sequence
 */
const CinematicColdOpen: React.FC<{
  title: string;
  subtitle: string;
  brandName: string;
  accentColor: string;
  tone?: DocumentaryTone;
  heroImageSrc?: string;
  fallbackBeat?: DocumentaryBeat;
}> = ({ title, subtitle, brandName, accentColor, tone = "investigative", heroImageSrc, fallbackBeat }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const reveal = spring({ frame: Math.max(0, frame - 8), fps, config: { damping: 24, stiffness: 95 } });
  const subReveal = spring({ frame: Math.max(0, frame - 22), fps, config: { damping: 24, stiffness: 90 } });
  const barWidth = interpolate(frame, [10, 42], [0, 110], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.out(Easing.cubic),
  });
  const bgScale = interpolate(frame, [0, COLD_OPEN_FRAMES], [1.02, 1.09], {
    extrapolateRight: "clamp",
  });
  const letterboxH = Math.round(
    interpolate(frame, [0, 22], [0, 52], {
      extrapolateRight: "clamp",
      easing: Easing.out(Easing.cubic),
    })
  );

  const fallbackPhoto =
    heroImageSrc ||
    fallbackBeat?.bgImageSrc ||
    fallbackBeat?.visualCues?.find((c) => c.kind === "photo" && c.src)?.src;
  const fallbackVideo =
    fallbackBeat?.bgVideoSrc || fallbackBeat?.visualCues?.find((c) => c.kind === "video" && c.src)?.src;
  const grade = getToneColorGrade(tone);

  return (
    <AbsoluteFill style={{ backgroundColor: "#040508", overflow: "hidden" }}>
      {fallbackVideo ? (
        <OffthreadVideo
          src={resolveAsset(fallbackVideo)}
          startFrom={Math.max(0, Number(fallbackBeat?.bgVideoStartFrame || 0))}
          muted
          style={{
            width: "100%",
            height: "100%",
            objectFit: "cover",
            transform: `scale(${bgScale.toFixed(4)})`,
            filter: `${grade.filter} brightness(0.62)`,
          }}
        />
      ) : fallbackPhoto ? (
        <Img
          src={resolveAsset(fallbackPhoto)}
          style={{
            width: "100%",
            height: "100%",
            objectFit: "cover",
            objectPosition: "center 24%",
            transform: `scale(${bgScale.toFixed(4)})`,
            filter: `${grade.filter} brightness(0.58)`,
          }}
        />
      ) : (
        <AbsoluteFill
          style={{
            background: "radial-gradient(circle at 50% 42%, #182030 0%, #07090F 70%, #030407 100%)",
          }}
        />
      )}

      <AbsoluteFill
        style={{
          background:
            "linear-gradient(180deg, rgba(4,5,8,0.68) 0%, rgba(4,5,8,0.52) 45%, rgba(4,5,8,0.88) 100%)",
        }}
      />

      <AbsoluteFill
        style={{
          justifyContent: "center",
          alignItems: "center",
          textAlign: "center",
          padding: "0 170px",
          zIndex: 20,
        }}
      >
        <div
          style={{
            fontFamily: MONO_FONT,
            fontWeight: 700,
            fontSize: 15,
            letterSpacing: "0.34em",
            color: "rgba(255,255,255,0.64)",
            marginBottom: 22,
            opacity: reveal,
            transform: `translateY(${interpolate(reveal, [0, 1], [14, 0])}px)`,
          }}
        >
          {brandName.toUpperCase()} · ORIGINAL DOCUMENTARY
        </div>

        <div
          style={{
            fontFamily: SERIF_FONT,
            fontWeight: 400,
            fontSize: title.length > 48 ? 64 : 78,
            lineHeight: 1.06,
            letterSpacing: "-0.02em",
            color: "#FFFFFF",
            maxWidth: 1420,
            textShadow: "0 10px 44px rgba(0,0,0,0.92)",
            opacity: reveal,
            transform: `translateY(${interpolate(reveal, [0, 1], [22, 0])}px)`,
          }}
        >
          {title}
        </div>

        <div
          style={{
            width: barWidth,
            height: 3,
            borderRadius: 2,
            backgroundColor: accentColor || "#EF4444",
            marginTop: 28,
            marginBottom: 24,
            boxShadow: `0 0 22px ${accentColor || "#EF4444"}88`,
          }}
        />

        {subtitle && (
          <div
            style={{
              fontFamily: INTER_FONT,
              fontWeight: 400,
              fontSize: 23,
              lineHeight: 1.45,
              color: "rgba(255,255,255,0.78)",
              maxWidth: 980,
              opacity: subReveal,
              transform: `translateY(${interpolate(subReveal, [0, 1], [12, 0])}px)`,
              textShadow: "0 2px 16px rgba(0,0,0,0.95)",
            }}
          >
            {subtitle}
          </div>
        )}
      </AbsoluteFill>

      {/* 2.35:1 Cinema letterbox matte bars */}
      <div
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          height: letterboxH,
          backgroundColor: "#040507",
          zIndex: 35,
        }}
      />
      <div
        style={{
          position: "absolute",
          bottom: 0,
          left: 0,
          right: 0,
          height: letterboxH,
          backgroundColor: "#040507",
          zIndex: 35,
        }}
      />
    </AbsoluteFill>
  );
};

/**
 * Illuminated-Style Pure Movie Subtitles (small Inter Medium white text, zero boxes)
 */
const SubtleCinemaSubtitles: React.FC<{ captions?: CaptionPage[]; audioDelayFrames?: number }> = ({
  captions = [],
  audioDelayFrames = 0,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  if (!Array.isArray(captions) || captions.length === 0) return null;

  const currentMs = ((frame - audioDelayFrames) / fps) * 1000;
  if (currentMs < 0) return null;
  const activePage = captions.find((p) => currentMs >= p.startMs && currentMs <= p.endMs);
  if (!activePage || !activePage.words?.length) return null;

  const phraseFade = interpolate(currentMs - activePage.startMs, [0, 120], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const line = activePage.words.map((w) => w.text).join(" ");

  return (
    <div
      style={{
        position: "absolute",
        bottom: 52,
        left: 160,
        right: 160,
        display: "flex",
        justifyContent: "center",
        pointerEvents: "none",
        opacity: phraseFade,
        zIndex: 35,
      }}
    >
      <div
        style={{
          fontFamily: INTER_FONT,
          fontWeight: 500,
          fontSize: 25,
          lineHeight: 1.38,
          letterSpacing: "-0.015em",
          color: "rgba(255, 255, 255, 0.94)",
          textAlign: "center",
          textShadow: "0 2px 12px rgba(0,0,0,0.96), 0 0 5px rgba(0,0,0,0.98)",
        }}
      >
        {line}
      </div>
    </div>
  );
};

/**
 * Vox / Founders Style Rhythmic 9-Word Narrative Flow in the Lower-Left Safe Zone
 */
const FoundersNarrativeTypography: React.FC<{
  beat: DocumentaryBeat;
  hasPortraitOnRight: boolean;
  accentColor: string;
}> = ({ beat, hasPortraitOnRight, accentColor }) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const audioDelayFrames = beat.isChapterOpener ? CHAPTER_AUDIO_DELAY_FRAMES : 0;
  const effectiveDurationFrames = Math.max(45, durationInFrames - audioDelayFrames);
  const timedWords = getTimedWordsFromBeat(beat, effectiveDurationFrames, fps);
  const currentMs = ((frame - audioDelayFrames) / fps) * 1000;

  if (frame < audioDelayFrames) return null;

  // Compact 9-word rhythmic phrases so visuals & faces stay unobstructed
  const chunkSize = 9;
  let activeWordIdx = -1;
  for (let k = timedWords.length - 1; k >= 0; k--) {
    if (currentMs >= timedWords[k].startMs) {
      activeWordIdx = k;
      break;
    }
  }
  const currentIdx = Math.max(0, activeWordIdx);
  const chunkIdx = Math.floor(currentIdx / chunkSize);
  const visibleSlice = timedWords.slice(chunkIdx * chunkSize, (chunkIdx + 1) * chunkSize);
  const chunkOffset = chunkIdx * chunkSize;

  return (
    <div
      style={{
        position: "absolute",
        left: 88,
        ...(hasPortraitOnRight
          ? { top: "50%", transform: "translateY(-50%)", width: 740 }
          : { bottom: 118, width: 960 }),
        zIndex: 25,
        display: "flex",
        flexWrap: "wrap",
        alignItems: "baseline",
        columnGap: 14,
        rowGap: 10,
      }}
    >
      {visibleSlice.map((w, i) => {
        const globalIdx = chunkOffset + i;
        const isCurrent = globalIdx === currentIdx;
        const alreadySpoken = globalIdx < currentIdx;
        const appeared = currentMs >= w.startMs || (globalIdx === 0 && frame >= audioDelayFrames + 2);
        const appearProgress = appeared
          ? interpolate(Math.max(0, currentMs - w.startMs), [0, 140], [0, 1], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            })
          : 0;
        const heroWord = isHeroPunchWord(w.text, beat.emphasisWords);
        return (
          <span
            key={`${globalIdx}-${w.text}`}
            style={{
              fontFamily: INTER_FONT,
              fontWeight: heroWord ? 800 : isCurrent ? 700 : 600,
              fontSize: heroWord ? 56 : 42,
              lineHeight: 1.16,
              letterSpacing: heroWord ? "-0.04em" : "-0.03em",
              color: alreadySpoken && !heroWord ? "rgba(255, 255, 255, 0.7)" : "#FFFFFF",
              opacity: appearProgress,
              transform: `translateY(${interpolate(appearProgress, [0, 1], [8, 0])}px)`,
              borderBottom: heroWord ? `3px solid ${accentColor || "#EF4444"}` : "none",
              paddingBottom: heroWord ? 2 : 0,
              textShadow: isCurrent || heroWord
                ? "0 4px 28px rgba(0,0,0,0.92), 0 0 24px rgba(255,255,255,0.26)"
                : "0 3px 20px rgba(0,0,0,0.9)",
              display: "inline-block",
            }}
          >
            {w.text}
          </span>
        );
      })}
    </div>
  );
};

/**
 * Minimalist Cinema Chapter Title Card (DM Serif Display + JetBrains Mono Kicker)
 */
const ChapterOpenerOverlay: React.FC<{ beat: DocumentaryBeat; accentColor: string }> = ({
  beat,
  accentColor,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  if (!beat.isChapterOpener) return null;

  const openerOpacity = interpolate(frame, [0, 7, 28, 42], [0, 1, 1, 0], {
    extrapolateRight: "clamp",
  });
  if (openerOpacity <= 0.01) return null;

  const reveal = spring({ frame, fps, config: { damping: 24, stiffness: 110 } });
  const textSlide = interpolate(reveal, [0, 1], [20, 0]);
  const ruleW = interpolate(frame, [2, 22], [0, 72], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.out(Easing.cubic),
  });

  return (
    <AbsoluteFill
      style={{
        backgroundColor: "rgba(5, 6, 8, 0.86)",
        opacity: openerOpacity,
        justifyContent: "center",
        alignItems: "center",
        textAlign: "center",
        padding: "0 160px",
        zIndex: 34,
      }}
    >
      <div
        style={{
          fontFamily: MONO_FONT,
          fontWeight: 700,
          fontSize: 15,
          letterSpacing: "0.34em",
          color: "rgba(255, 255, 255, 0.58)",
          marginBottom: 16,
          transform: `translateY(${textSlide}px)`,
        }}
      >
        PART {String(beat.chapterIndex).padStart(2, "0")}
        {beat.chapterEra ? `   ·   ${beat.chapterEra.toUpperCase()}` : ""}
      </div>

      <div
        style={{
          width: ruleW,
          height: 2,
          backgroundColor: accentColor || "#EF4444",
          marginBottom: 20,
        }}
      />

      <div
        style={{
          fontFamily: SERIF_FONT,
          fontWeight: 400,
          fontSize: 82,
          lineHeight: 1.04,
          letterSpacing: "-0.02em",
          color: "#FFFFFF",
          maxWidth: 1380,
          textShadow: "0 6px 38px rgba(0,0,0,0.85)",
          transform: `translateY(${textSlide}px)`,
        }}
      >
        {beat.chapterTitle}
      </div>
    </AbsoluteFill>
  );
};

/**
 * Procedural motion-graphics stage inspired by HyperFrames, OpenMotion, and Lemo-Opuscar.
 * Adds crisp vector geometry, blueprint grids, orbital telemetry, or halftone pop depth
 * without external video dependencies or CPU-heavy filters.
 */
const AnimatedExplainerStage: React.FC<{
  visualStyle?: DocumentaryVisualStyle;
  accentColor: string;
  beatIndex: number;
  subtle?: boolean;
}> = ({ visualStyle = "cinematic-hybrid", accentColor, beatIndex, subtle = false }) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  if (visualStyle === "cinematic-hybrid" || visualStyle === "noir-chronicle") {
    return null;
  }

  const p = interpolate(frame, [0, Math.max(60, durationInFrames)], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const driftX = Math.round(p * 48 * (beatIndex % 2 === 0 ? 1 : -1));
  const driftY = Math.round(Math.sin(p * Math.PI * 2) * 14);
  const rotSlow = (frame * 0.22 + beatIndex * 28) % 360;
  const rotCounter = (-frame * 0.14 + beatIndex * 14) % 360;
  const opacityScale = subtle ? 0.48 : 0.85;

  const isBlueprint = visualStyle === "tech-blueprint";
  const isPop = visualStyle === "stylized-cartoon";
  const isEditorial = visualStyle === "kinetic-editorial";

  const strokeColor = accentColor || (isBlueprint ? "#22D3EE" : isPop ? "#EC4899" : "#38BDF8");

  return (
    <AbsoluteFill style={{ pointerEvents: "none", overflow: "hidden", zIndex: 14, opacity: opacityScale }}>
      {/* Animated grid / halftone substrate */}
      {isPop ? (
        <AbsoluteFill
          style={{
            opacity: 0.18,
            backgroundImage: `radial-gradient(${strokeColor} 2px, transparent 2px)`,
            backgroundSize: "28px 28px",
            transform: `translate(${driftX * 0.4}px, ${driftY * 0.6}px)`,
          }}
        />
      ) : (
        <AbsoluteFill
          style={{
            opacity: isBlueprint ? 0.22 : isEditorial ? 0.12 : 0.16,
            backgroundImage: `linear-gradient(to right, ${strokeColor}44 1px, transparent 1px), linear-gradient(to bottom, ${strokeColor}44 1px, transparent 1px)`,
            backgroundSize: isBlueprint ? "56px 56px" : "84px 84px",
            transform: `translate(${driftX * 0.5}px, ${driftY * 0.3}px)`,
          }}
        />
      )}

      {/* Ambient vector glow orb */}
      <div
        style={{
          position: "absolute",
          right: isEditorial ? -120 : -60,
          top: -90,
          width: 620,
          height: 620,
          borderRadius: "50%",
          background: `radial-gradient(circle, ${strokeColor}33 0%, transparent 66%)`,
          transform: `translate(${-driftX * 0.4}px, ${driftY}px)`,
        }}
      />

      {/* Orbital / CAD rings for Animated Explainer & Tech Blueprint */}
      {(visualStyle === "animated-explainer" || isBlueprint) && (
        <svg
          width="540"
          height="540"
          viewBox="0 0 540 540"
          style={{
            position: "absolute",
            right: -84,
            bottom: -96,
            opacity: isBlueprint ? 0.38 : 0.28,
          }}
        >
          <g transform={`translate(270 270) rotate(${rotSlow.toFixed(1)})`}>
            <circle cx="0" cy="0" r="220" fill="none" stroke={strokeColor} strokeWidth="1.5" strokeDasharray="10 14" />
            <circle cx="220" cy="0" r="6" fill={strokeColor} />
            <circle cx="-220" cy="0" r="4" fill="#FFFFFF" />
          </g>
          <g transform={`translate(270 270) rotate(${rotCounter.toFixed(1)})`}>
            <circle cx="0" cy="0" r="150" fill="none" stroke="#FFFFFF" strokeWidth="1" strokeDasharray="6 10" opacity="0.65" />
            <rect x="-152" y="-12" width="4" height="24" fill={strokeColor} />
          </g>
          {isBlueprint && (
            <g stroke={strokeColor} strokeWidth="1" opacity="0.55">
              <line x1="270" y1="20" x2="270" y2="520" />
              <line x1="20" y1="270" x2="520" y2="270" />
            </g>
          )}
        </svg>
      )}

      {/* Editorial dynamic diagonal accent bars */}
      {(isEditorial || isPop) && (
        <div
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            height: isPop ? 7 : 4,
            background: `linear-gradient(90deg, ${strokeColor} 0%, ${strokeColor}00 ${Math.round(45 + p * 45)}%)`,
          }}
        />
      )}
    </AbsoluteFill>
  );
};

/**
 * 2.5D Shotcraft motion overlays (inspired by Vincentwei1021/video-shotcraft).
 * Surfaces crisp data callouts, mini chronology bars, or evidence strips cleanly
 * in the upper-right / side margin so main typography and subtitles never collide.
 */
const ShotcraftMotionOverlay: React.FC<{
  beat: DocumentaryBeat;
  visualStyle?: DocumentaryVisualStyle;
  accentColor: string;
}> = ({ beat, visualStyle = "cinematic-hybrid", accentColor }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const recipe = beat.shotRecipe || "none";
  if (recipe === "none") return null;

  const layout = beat.layout || "narrative-flow";
  // Avoid duplicating full-screen layouts already showing the same info
  if (layout === "black-breath" || layout === "music-moment" || layout === "quote-spotlight") return null;
  if (recipe === "kinetic-stat-burst" && layout === "impact-word") return null;
  if (recipe === "timeline-chronicle" && layout === "timeline-arc") return null;

  const delay = beat.isChapterOpener ? CHAPTER_AUDIO_DELAY_FRAMES + 4 : 6;
  const enter = spring({
    frame: Math.max(0, frame - delay),
    fps,
    config: { damping: 20, stiffness: 135 },
  });
  if (enter <= 0.02) return null;

  const slideX = interpolate(enter, [0, 1], [34, 0]);
  const accent = accentColor || "#38BDF8";
  const animatedStat = beat.statValue
    ? parseAnimatedStat(beat.statValue, Math.max(0, frame - delay))
    : "";
  const isPop = visualStyle === "stylized-cartoon";

  if (recipe === "kinetic-stat-burst" && beat.statValue) {
    return (
      <div
        style={{
          position: "absolute",
          top: 66,
          right: 72,
          maxWidth: 390,
          padding: "16px 22px",
          borderRadius: isPop ? 18 : 10,
          backgroundColor: "rgba(6, 9, 16, 0.78)",
          borderLeft: `4px solid ${accent}`,
          borderTop: "1px solid rgba(255,255,255,0.12)",
          borderRight: "1px solid rgba(255,255,255,0.12)",
          borderBottom: "1px solid rgba(255,255,255,0.12)",
          boxShadow: "0 18px 46px rgba(0,0,0,0.62)",
          opacity: enter,
          transform: `translateX(${slideX}px) scale(${interpolate(enter, [0, 1], [0.94, 1])})`,
          zIndex: 28,
        }}
      >
        <div
          style={{
            fontFamily: INTER_FONT,
            fontWeight: 800,
            fontSize: animatedStat.length > 9 ? 40 : 52,
            lineHeight: 0.98,
            letterSpacing: "-0.04em",
            color: "#FFFFFF",
          }}
        >
          {animatedStat}
        </div>
        {beat.statLabel && (
          <div
            style={{
              marginTop: 6,
              fontFamily: MONO_FONT,
              fontWeight: 600,
              fontSize: 12,
              letterSpacing: "0.14em",
              color: "rgba(255,255,255,0.72)",
              textTransform: "uppercase",
            }}
          >
            {beat.statLabel}
          </div>
        )}
      </div>
    );
  }

  if (recipe === "split-evidence-desk") {
    const label = beat.citationLabel || `PART ${String(beat.chapterIndex).padStart(2, "0")}`;
    const kickerText = beat.chapterEra ? beat.chapterEra.toUpperCase() : "KEY CONTEXT";
    return (
      <div
        style={{
          position: "absolute",
          top: 66,
          right: 72,
          padding: "12px 18px",
          borderRadius: 8,
          backgroundColor: "rgba(6, 9, 16, 0.72)",
          border: "1px solid rgba(255,255,255,0.14)",
          opacity: enter,
          transform: `translateX(${slideX}px)`,
          zIndex: 28,
          display: "flex",
          alignItems: "center",
          gap: 12,
        }}
      >
        <div style={{ width: 8, height: 8, borderRadius: "50%", backgroundColor: accent }} />
        <div>
          <div
            style={{
              fontFamily: MONO_FONT,
              fontWeight: 700,
              fontSize: 11,
              letterSpacing: "0.18em",
              color: accent,
            }}
          >
            {kickerText}
          </div>
          <div
            style={{
              fontFamily: INTER_FONT,
              fontWeight: 600,
              fontSize: 14,
              color: "rgba(255,255,255,0.88)",
            }}
          >
            {label}
          </div>
        </div>
      </div>
    );
  }

  if (recipe === "spotlight-quote-card" && beat.highlightText) {
    return (
      <div
        style={{
          position: "absolute",
          top: 66,
          right: 72,
          maxWidth: 380,
          padding: "14px 18px",
          borderRadius: 8,
          backgroundColor: "rgba(6, 9, 16, 0.72)",
          borderTop: `2px solid ${accent}`,
          opacity: enter,
          transform: `translateX(${slideX}px)`,
          zIndex: 28,
        }}
      >
        <div
          style={{
            fontFamily: SERIF_FONT,
            fontSize: 20,
            lineHeight: 1.28,
            color: "#FFFFFF",
          }}
        >
          “{beat.highlightText.slice(0, 92)}”
        </div>
      </div>
    );
  }

  if (recipe === "timeline-chronicle") {
    return (
      <div
        style={{
          position: "absolute",
          top: 68,
          right: 72,
          display: "flex",
          alignItems: "center",
          gap: 10,
          padding: "10px 16px",
          borderRadius: 999,
          backgroundColor: "rgba(6, 9, 16, 0.72)",
          border: "1px solid rgba(255,255,255,0.14)",
          opacity: enter,
          transform: `translateX(${slideX}px)`,
          zIndex: 28,
        }}
      >
        <span
          style={{
            fontFamily: MONO_FONT,
            fontWeight: 700,
            fontSize: 12,
            letterSpacing: "0.14em",
            color: accent,
          }}
        >
          {beat.chapterEra || `CH ${String(beat.chapterIndex).padStart(2, "0")}`}
        </span>
        <span style={{ width: 22, height: 1, backgroundColor: "rgba(255,255,255,0.35)" }} />
        <span
          style={{
            fontFamily: INTER_FONT,
            fontWeight: 600,
            fontSize: 13,
            color: "rgba(255,255,255,0.88)",
            maxWidth: 210,
            whiteSpace: "nowrap",
            overflow: "hidden",
            textOverflow: "ellipsis",
          }}
        >
          {beat.chapterTitle}
        </span>
      </div>
    );
  }

  return null;
};

const BeatSceneView: React.FC<{
  beat: DocumentaryBeat;
  beatIndex: number;
  tone: DocumentaryTone;
  visualStyle?: DocumentaryVisualStyle;
  accentColor: string;
  showCaptions: boolean;
}> = ({ beat, beatIndex, tone, visualStyle = "cinematic-hybrid", accentColor, showCaptions }) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const audioDelayFrames = beat.isChapterOpener ? CHAPTER_AUDIO_DELAY_FRAMES : 0;
  const enter = spring({
    frame: Math.max(0, frame - (beat.isChapterOpener ? audioDelayFrames - 6 : 0)),
    fps,
    config: { damping: 22, stiffness: 110 },
  });
  const slideUp = interpolate(enter, [0, 1], [22, 0]);

  const cues = resolveVisualCues(beat);
  const hasPortraitOnRight = cues.some(
    (c) => c.kind === "photo" && Number(c.aspectRatio || 1.778) < 1.22
  );

  let layout = beat.layout || "narrative-flow";
  if (["paper-dossier", "dossier-split", "social-spotlight", "framed-portrait"].includes(layout)) {
    layout = "narrative-flow";
  } else if (layout === "cinematic-video") {
    layout = "cinema-broll";
  } else if (layout === "stat-impact") {
    layout = "impact-word";
  }

  // 0. VOX / JOHNNY HARRIS / MAGNATESMEDIA MOTION GRAPHICS SCENES
  if (isMotionGraphicsLayout(layout)) {
    return (
      <AbsoluteFill>
        <MotionGraphicsBeatView
          beat={beat}
          beatIndex={beatIndex}
          accentColor={accentColor}
          visualStyle={visualStyle}
          topic={beat.chapterTitle}
        />
        {showCaptions && (
          <SubtleCinemaSubtitles captions={beat.captions} audioDelayFrames={audioDelayFrames} />
        )}
        <ChapterOpenerOverlay beat={beat} accentColor={accentColor} />
      </AbsoluteFill>
    );
  }

  // 1. PURE DARK CINEMA PAUSE FRAME
  if (layout === "black-breath") {
    const safeEnd = Math.max(24, durationInFrames - 10);
    const breathAlpha = interpolate(frame, [0, 12, safeEnd, Math.max(safeEnd + 1, durationInFrames)], [0, 1, 1, 0], {
      extrapolateRight: "clamp",
    });
    return (
      <AbsoluteFill
        style={{
          backgroundColor: "#050608",
          alignItems: "center",
          justifyContent: "center",
          padding: "0 200px",
        }}
      >
        <div
          style={{
            fontFamily: SERIF_FONT,
            fontWeight: 400,
            fontSize: 48,
            lineHeight: 1.32,
            letterSpacing: "-0.015em",
            color: "#FFFFFF",
            textAlign: "center",
            opacity: breathAlpha,
            textShadow: "0 0 28px rgba(255,255,255,0.2)",
          }}
        >
          {beat.onScreenTitle || beat.narration}
        </div>
        <ChapterOpenerOverlay beat={beat} accentColor={accentColor} />
      </AbsoluteFill>
    );
  }

  // 2. PURE EDITORIAL QUOTE SPOTLIGHT (DM Serif Display, zero boxes)
  if (layout === "quote-spotlight") {
    const quoteBody = beat.quoteText || beat.onScreenTitle || beat.highlightText || beat.narration;
    const ruleW = interpolate(frame, [6, 30], [0, 96], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: Easing.out(Easing.cubic),
    });
    return (
      <AbsoluteFill>
        <SmartCinemaBackdrop
          beat={beat}
          beatIndex={beatIndex}
          tone={tone}
          dimOpacity={0.62}
          forceBlurBg
        />
        <AbsoluteFill
          style={{
            justifyContent: "center",
            alignItems: "center",
            padding: "80px 180px",
            textAlign: "center",
            zIndex: 25,
          }}
        >
          <div
            style={{
              fontFamily: SERIF_FONT,
              fontSize: 120,
              lineHeight: 0.5,
              color: accentColor || "#EF4444",
              opacity: 0.45 * enter,
              marginBottom: 14,
            }}
          >
            “
          </div>
          <div
            style={{
              fontFamily: SERIF_FONT,
              fontWeight: 400,
              fontSize: quoteBody.length > 120 ? 40 : 50,
              lineHeight: 1.24,
              letterSpacing: "-0.015em",
              color: "#FFFFFF",
              maxWidth: 1260,
              opacity: enter,
              transform: `translateY(${slideUp}px)`,
              textShadow: "0 6px 32px rgba(0,0,0,0.92)",
            }}
          >
            {quoteBody}
          </div>
          <div
            style={{
              width: ruleW,
              height: 2,
              backgroundColor: accentColor || "#EF4444",
              marginTop: 28,
              marginBottom: 18,
            }}
          />
          <div
            style={{
              fontFamily: MONO_FONT,
              fontWeight: 700,
              fontSize: 14,
              letterSpacing: "0.24em",
              color: "rgba(255,255,255,0.62)",
              opacity: enter,
            }}
          >
            {(beat.quoteAuthor || beat.chapterEra || beat.chapterTitle || "").toUpperCase()}
          </div>
        </AbsoluteFill>
        {showCaptions && (
          <SubtleCinemaSubtitles captions={beat.captions} audioDelayFrames={audioDelayFrames} />
        )}
        <ChapterOpenerOverlay beat={beat} accentColor={accentColor} />
      </AbsoluteFill>
    );
  }

  const rawStatText = beat.statValue || beat.onScreenTitle || beat.chapterEra || "KEY SHIFT";
  const animatedStatText =
    layout === "impact-word"
      ? parseAnimatedStat(rawStatText, Math.max(0, frame - (beat.isChapterOpener ? audioDelayFrames - 4 : 0)))
      : rawStatText;
  const statRuleWidth =
    layout === "impact-word"
      ? interpolate(frame, [4, 28], [0, 96], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
          easing: Easing.out(Easing.cubic),
        })
      : 0;

  return (
    <AbsoluteFill>
      <SmartCinemaBackdrop
        beat={beat}
        beatIndex={beatIndex}
        tone={tone}
        dimOpacity={layout === "cinema-broll" ? 0.2 : layout === "music-moment" ? 0.62 : 0.42}
        forceBlurBg={layout === "music-moment" || layout === "timeline-arc"}
      />

      {/* PROCEDURAL MOTION-GRAPHICS STAGE (HyperFrames / OpenMotion / Lemo-Opuscar) */}
      <AnimatedExplainerStage
        visualStyle={visualStyle}
        accentColor={accentColor}
        beatIndex={beatIndex}
        subtle={layout === "cinema-broll"}
      />

      {/* 2.5D SHOTCRAFT OVERLAYS (stats, context strips, quote cards, mini chronology) */}
      <ShotcraftMotionOverlay
        beat={beat}
        visualStyle={visualStyle}
        accentColor={accentColor}
      />

      {/* FOUNDERS / VOX KINETIC NARRATIVE FLOW */}
      {layout === "narrative-flow" && (
        <FoundersNarrativeTypography
          beat={beat}
          hasPortraitOnRight={hasPortraitOnRight}
          accentColor={accentColor}
        />
      )}

      {/* SUBTLE MOVIE SUBTITLES ACROSS B-ROLL, IMPACT, TIMELINE & MUSIC BEATS */}
      {layout !== "narrative-flow" && showCaptions && (
        <SubtleCinemaSubtitles captions={beat.captions} audioDelayFrames={audioDelayFrames} />
      )}

      {/* COLOSSAL ANIMATED IMPACT STAT / NUMBER MOMENT */}
      {layout === "impact-word" && (
        <AbsoluteFill
          style={{
            alignItems: "center",
            justifyContent: "center",
            padding: "80px 140px 130px",
            textAlign: "center",
            zIndex: 25,
          }}
        >
          <div
            style={{
              fontFamily: INTER_FONT,
              fontWeight: 800,
              fontSize: rawStatText.length > 12 ? 96 : 148,
              lineHeight: 0.96,
              letterSpacing: "-0.055em",
              color: "#FFFFFF",
              textShadow: "0 10px 42px rgba(0,0,0,0.85), 0 0 38px rgba(255,255,255,0.32)",
              opacity: enter,
              transform: `scale(${interpolate(enter, [0, 1], [0.92, 1])})`,
            }}
          >
            {animatedStatText}
          </div>
          <div
            style={{
              width: statRuleWidth,
              height: 3,
              backgroundColor: accentColor || "#EF4444",
              marginTop: 20,
              marginBottom: 16,
            }}
          />
          {(beat.statLabel || beat.onScreenTitle) && (
            <div
              style={{
                fontFamily: INTER_FONT,
                fontWeight: 500,
                fontSize: 28,
                letterSpacing: "-0.02em",
                color: "rgba(255,255,255,0.86)",
                maxWidth: 1080,
                textShadow: "0 4px 18px rgba(0,0,0,0.92)",
                opacity: enter,
              }}
            >
              {beat.statLabel || beat.onScreenTitle}
            </div>
          )}
        </AbsoluteFill>
      )}

      {/* MINIMALIST INTER CHRONOLOGY RAIL */}
      {layout === "timeline-arc" && (
        <AbsoluteFill
          style={{
            justifyContent: "center",
            padding: "70px 120px 120px",
            zIndex: 25,
          }}
        >
          <div
            style={{
              fontFamily: SERIF_FONT,
              fontWeight: 400,
              fontSize: 56,
              letterSpacing: "-0.02em",
              color: "#FFFFFF",
              marginBottom: 64,
              opacity: enter,
              transform: `translateY(${slideUp}px)`,
            }}
          >
            {beat.onScreenTitle || beat.chapterTitle}
          </div>
          <div
            style={{
              position: "relative",
              paddingTop: 26,
              transform: `translateX(${interpolate(frame, [0, Math.max(60, durationInFrames)], [14, -14], {
                extrapolateRight: "clamp",
              })}px)`,
            }}
          >
            <div
              style={{
                position: "absolute",
                top: 36,
                left: 0,
                right: 0,
                height: 1,
                background: "rgba(255,255,255,0.22)",
              }}
            />
            <div
              style={{
                position: "absolute",
                top: 35,
                left: 0,
                width: `${Math.round(enter * 100)}%`,
                height: 2,
                background: accentColor || "#FFFFFF",
                boxShadow: "0 0 18px rgba(255,255,255,0.5)",
              }}
            />
            <div style={{ display: "flex", justifyContent: "space-between", gap: 36 }}>
              {(beat.timelineNodes?.length
                ? beat.timelineNodes
                : [
                    { year: beat.chapterEra || "START", label: beat.chapterTitle, active: true },
                    { year: "TODAY", label: beat.onScreenTitle || "Global Scale" },
                  ]
              )
                .slice(0, 4)
                .map((node, i) => (
                  <div key={i} style={{ flex: 1, paddingTop: 34, position: "relative", opacity: enter }}>
                    <div
                      style={{
                        position: "absolute",
                        top: 2,
                        left: 0,
                        width: 14,
                        height: 14,
                        borderRadius: "50%",
                        background: node.active ? accentColor || "#FFFFFF" : "#090B10",
                        border: "2px solid #FFFFFF",
                        boxShadow: node.active ? "0 0 18px rgba(255,255,255,0.75)" : "none",
                      }}
                    />
                    <div
                      style={{
                        fontFamily: MONO_FONT,
                        fontWeight: 700,
                        fontSize: 28,
                        letterSpacing: "-0.02em",
                        color: "#FFFFFF",
                        marginBottom: 6,
                      }}
                    >
                      {node.year}
                    </div>
                    <div
                      style={{
                        fontFamily: INTER_FONT,
                        fontWeight: 500,
                        fontSize: 20,
                        lineHeight: 1.38,
                        color: "rgba(255,255,255,0.74)",
                      }}
                    >
                      {node.label}
                    </div>
                  </div>
                ))}
            </div>
          </div>
        </AbsoluteFill>
      )}

      {/* MUSICIAN SONG FEATURE — Spinning 12-inch Vinyl + Official Sleeve + White Spectrum */}
      {layout === "music-moment" && (
        <AbsoluteFill
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            padding: "60px 120px 120px",
            gap: 88,
            zIndex: 25,
          }}
        >
          <div
            style={{
              position: "relative",
              width: 590,
              height: 410,
              flexShrink: 0,
              opacity: enter,
              transform: `scale(${interpolate(enter, [0, 1], [0.94, 1])})`,
            }}
          >
            <div
              style={{
                position: "absolute",
                top: 10,
                left: interpolate(enter, [0, 1], [40, 200]),
                width: 390,
                height: 390,
                borderRadius: "50%",
                background:
                  "repeating-radial-gradient(circle at center, #0C0E13 0px, #0C0E13 4px, #1D212B 5px, #0C0E13 6px)",
                boxShadow: "0 24px 60px rgba(0,0,0,0.85)",
                transform: `rotate(${(frame * 4.5) % 360}deg)`,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <div
                style={{
                  width: 126,
                  height: 126,
                  borderRadius: "50%",
                  backgroundColor: accentColor,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  border: "4px solid #090B10",
                }}
              >
                <div style={{ width: 22, height: 22, borderRadius: "50%", backgroundColor: "#090B10" }} />
              </div>
            </div>

            <div
              style={{
                position: "relative",
                width: 400,
                height: 400,
                borderRadius: 10,
                overflow: "hidden",
                boxShadow: "0 28px 65px rgba(0,0,0,0.85)",
                backgroundColor: "#141824",
                zIndex: 2,
              }}
            >
              {beat.musicSnippet?.coverSrc || beat.bgImageSrc ? (
                <Img
                  src={resolveAsset(beat.musicSnippet?.coverSrc || beat.bgImageSrc)}
                  style={{ width: "100%", height: "100%", objectFit: "cover" }}
                />
              ) : (
                <AbsoluteFill
                  style={{
                    background: "radial-gradient(circle at 30% 30%, #27272A 0%, #09090B 85%)",
                    alignItems: "center",
                    justifyContent: "center",
                    fontFamily: INTER_FONT,
                    fontWeight: 800,
                    fontSize: 44,
                    letterSpacing: "-0.04em",
                    color: "#FFFFFF",
                  }}
                >
                  AUDIO
                </AbsoluteFill>
              )}
            </div>
          </div>

          <div style={{ flex: 1, opacity: enter, transform: `translateY(${slideUp}px)` }}>
            <div
              style={{
                fontFamily: MONO_FONT,
                fontWeight: 700,
                fontSize: 14,
                letterSpacing: "0.24em",
                color: "rgba(255,255,255,0.58)",
                marginBottom: 14,
              }}
            >
              FEATURED TRACK{beat.musicSnippet?.releaseYear ? `  ·  ${beat.musicSnippet.releaseYear}` : ""}
            </div>
            <div
              style={{
                fontFamily: SERIF_FONT,
                fontWeight: 400,
                fontSize: 64,
                lineHeight: 1.04,
                letterSpacing: "-0.02em",
                color: "#FFFFFF",
                marginBottom: 10,
              }}
            >
              {beat.musicSnippet?.trackName || beat.onScreenTitle || beat.chapterTitle}
            </div>
            <div
              style={{
                fontFamily: INTER_FONT,
                fontWeight: 500,
                fontSize: 26,
                color: "rgba(255,255,255,0.74)",
                marginBottom: 32,
              }}
            >
              {beat.musicSnippet?.artistName || "Original Recording"}
            </div>

            <div style={{ display: "flex", alignItems: "flex-end", gap: 8, height: 56 }}>
              {Array.from({ length: 20 }).map((_, bi) => {
                const wave =
                  0.24 +
                  0.76 *
                    Math.abs(Math.sin(frame * 0.22 + bi * 0.65) * Math.cos(frame * 0.09 + bi * 0.35));
                return (
                  <div
                    key={bi}
                    style={{
                      width: 8,
                      height: Math.round(12 + wave * 44),
                      borderRadius: 4,
                      backgroundColor: "rgba(255, 255, 255, 0.88)",
                    }}
                  />
                );
              })}
            </div>
          </div>
        </AbsoluteFill>
      )}

      <ChapterOpenerOverlay beat={beat} accentColor={accentColor} />
    </AbsoluteFill>
  );
};

/**
 * 10-Second Cinema Closing Credits + YouTube End-Screen–Safe Subscribe Outro
 */
const CinematicSubscribeOutro: React.FC<{
  title: string;
  brandName: string;
  brandHandle: string;
  accentColor: string;
  verifiedSocials: VerifiedSocial[];
  bibliography: BibliographySource[];
}> = ({ title, brandName, brandHandle, accentColor, verifiedSocials, bibliography }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const creditsOpacity = interpolate(frame, [0, 10, 74, 92], [0, 1, 1, 0], {
    extrapolateRight: "clamp",
  });
  const outroOpacity = interpolate(frame, [84, 106], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const outroScale = spring({
    frame: Math.max(0, frame - 86),
    fps,
    config: { damping: 20, stiffness: 95 },
  });

  const clickFrame = 152;
  const isClicked = frame >= clickFrame;
  const cursorX = interpolate(frame, [112, clickFrame], [240, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.bezier(0.22, 1, 0.36, 1),
  });
  const cursorY = interpolate(frame, [112, clickFrame], [130, 6], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.bezier(0.22, 1, 0.36, 1),
  });
  const cursorOpacity = interpolate(frame, [108, 120, 182, 196], [0, 1, 1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const btnSquish =
    frame >= clickFrame - 3 && frame <= clickFrame + 10
      ? interpolate(frame, [clickFrame - 3, clickFrame, clickFrame + 10], [1, 0.9, 1], {
          extrapolateRight: "clamp",
        })
      : 1;

  const ringBurst = interpolate(frame, [clickFrame, clickFrame + 24], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const bellTilt =
    frame >= clickFrame && frame <= clickFrame + 38
      ? Math.sin((frame - clickFrame) * 0.9) * Math.exp(-(frame - clickFrame) * 0.08) * 26
      : 0;

  return (
    <AbsoluteFill style={{ backgroundColor: "#050608", overflow: "hidden" }}>
      <Sequence from={clickFrame - 2} durationInFrames={45}>
        <Audio src={staticFile("audio/bell-chime.mp3")} volume={0.42} />
      </Sequence>

      {creditsOpacity > 0.01 && (
        <AbsoluteFill
          style={{
            opacity: creditsOpacity,
            padding: "92px 120px",
            justifyContent: "space-between",
          }}
        >
          <div>
            <div
              style={{
                fontFamily: MONO_FONT,
                fontWeight: 700,
                fontSize: 15,
                letterSpacing: "0.28em",
                color: "rgba(255,255,255,0.5)",
                marginBottom: 14,
              }}
            >
              SOURCES &amp; ARCHIVE
            </div>
            <div
              style={{
                fontFamily: SERIF_FONT,
                fontWeight: 400,
                fontSize: 50,
                letterSpacing: "-0.02em",
                color: "#FFFFFF",
                marginBottom: 34,
              }}
            >
              {title}
            </div>
            <div style={{ display: "flex", gap: 64 }}>
              <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 12 }}>
                {(bibliography || []).slice(0, 5).map((src) => (
                  <div
                    key={src.id}
                    style={{
                      fontFamily: INTER_FONT,
                      fontWeight: 500,
                      fontSize: 19,
                      color: "rgba(255,255,255,0.82)",
                    }}
                  >
                    <span style={{ color: "rgba(255,255,255,0.45)", fontWeight: 700 }}>[{src.id}]</span>{" "}
                    <span style={{ fontWeight: 700 }}>{src.publisher}:</span> {src.title}
                  </div>
                ))}
              </div>
              {verifiedSocials?.length > 0 && (
                <div style={{ width: 420, display: "flex", flexDirection: "column", gap: 10 }}>
                  {verifiedSocials.slice(0, 4).map((soc, i) => (
                    <div
                      key={i}
                      style={{
                        fontFamily: INTER_FONT,
                        fontWeight: 500,
                        fontSize: 18,
                        color: "rgba(255,255,255,0.74)",
                        borderBottom: "1px solid rgba(255,255,255,0.08)",
                        paddingBottom: 8,
                      }}
                    >
                      {soc.label} · <strong style={{ color: "#FFFFFF" }}>{soc.handle}</strong>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
          <div
            style={{
              fontFamily: INTER_FONT,
              fontWeight: 500,
              fontSize: 15,
              color: "rgba(255,255,255,0.42)",
            }}
          >
            Full references and links in the description below.
          </div>
        </AbsoluteFill>
      )}

      {outroOpacity > 0.01 && (
        <AbsoluteFill
          style={{
            opacity: outroOpacity,
            padding: "66px 92px 84px",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <div
            style={{
              textAlign: "center",
              transform: `translateY(${interpolate(outroScale, [0, 1], [18, 0])}px)`,
            }}
          >
            <div
              style={{
                fontFamily: MONO_FONT,
                fontWeight: 700,
                fontSize: 15,
                letterSpacing: "0.3em",
                color: "rgba(255,255,255,0.52)",
                marginBottom: 10,
              }}
            >
              THANKS FOR WATCHING
            </div>
            <div
              style={{
                fontFamily: SERIF_FONT,
                fontWeight: 400,
                fontSize: 64,
                lineHeight: 1.04,
                letterSpacing: "-0.02em",
                color: "#FFFFFF",
              }}
            >
              Subscribe for more from {brandName}.
            </div>
          </div>

          <div
            style={{
              width: "100%",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              padding: "0 20px",
            }}
          >
            <div
              style={{
                width: 470,
                height: 264,
                borderRadius: 14,
                border: "1px dashed rgba(255,255,255,0.22)",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                gap: 8,
              }}
            >
              <span
                style={{
                  fontFamily: MONO_FONT,
                  fontWeight: 700,
                  fontSize: 14,
                  letterSpacing: "0.22em",
                  color: "rgba(255,255,255,0.46)",
                }}
              >
                UP NEXT
              </span>
              <span
                style={{
                  fontFamily: INTER_FONT,
                  fontWeight: 600,
                  fontSize: 21,
                  color: "rgba(255,255,255,0.72)",
                }}
              >
                Next Documentary
              </span>
            </div>

            <div
              style={{
                width: 260,
                height: 260,
                borderRadius: "50%",
                border: "1px solid rgba(255,255,255,0.2)",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                gap: 4,
              }}
            >
              <div
                style={{
                  fontFamily: INTER_FONT,
                  fontWeight: 800,
                  fontSize: 58,
                  letterSpacing: "-0.04em",
                  color: "#FFFFFF",
                  lineHeight: 1,
                }}
              >
                {brandName}
              </div>
              <div
                style={{
                  fontFamily: INTER_FONT,
                  fontWeight: 500,
                  fontSize: 16,
                  color: "rgba(255,255,255,0.55)",
                }}
              >
                {brandHandle}
              </div>
            </div>
          </div>

          <div style={{ position: "relative", display: "flex", alignItems: "center", gap: 20 }}>
            {isClicked && ringBurst < 1 && (
              <div
                style={{
                  position: "absolute",
                  inset: -14,
                  borderRadius: 999,
                  border: `2px solid ${accentColor || "#FFFFFF"}`,
                  transform: `scale(${1 + ringBurst * 0.42})`,
                  opacity: 1 - ringBurst,
                  pointerEvents: "none",
                }}
              />
            )}

            <div
              style={{
                display: "flex",
                alignItems: "center",
                padding: "16px 42px",
                borderRadius: 999,
                backgroundColor: isClicked ? "#18181B" : "#EF4444",
                border: isClicked ? "1.5px solid rgba(255,255,255,0.28)" : "none",
                transform: `scale(${btnSquish})`,
              }}
            >
              <span
                style={{
                  fontFamily: INTER_FONT,
                  fontWeight: 800,
                  fontSize: 25,
                  letterSpacing: "0.02em",
                  color: "#FFFFFF",
                }}
              >
                {isClicked ? "Subscribed  ✓" : "Subscribe"}
              </span>
            </div>

            <div
              style={{
                width: 60,
                height: 60,
                borderRadius: "50%",
                backgroundColor: isClicked ? "#FFFFFF" : "rgba(255,255,255,0.08)",
                border: "1px solid rgba(255,255,255,0.2)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                transform: `rotate(${bellTilt}deg) scale(${isClicked ? 1.06 : 1})`,
              }}
            >
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none">
                <path
                  d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"
                  stroke={isClicked ? "#050608" : "#FFFFFF"}
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <path
                  d="M13.73 21a2 2 0 0 1-3.46 0"
                  stroke={isClicked ? "#050608" : "#FFFFFF"}
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </div>

            {cursorOpacity > 0.01 && (
              <div
                style={{
                  position: "absolute",
                  left: "34%",
                  top: "52%",
                  opacity: cursorOpacity,
                  transform: `translate(${cursorX}px, ${cursorY}px)`,
                  pointerEvents: "none",
                }}
              >
                <svg width="38" height="38" viewBox="0 0 24 24" fill="#FFFFFF">
                  <path
                    d="M5 3l14 9-6.5 1.8L16 20l-2.8 1.2-3.5-6.2L5 19V3z"
                    stroke="#050608"
                    strokeWidth="1.5"
                  />
                </svg>
              </div>
            )}
          </div>
        </AbsoluteFill>
      )}
    </AbsoluteFill>
  );
};

type BeatSpan = {
  start: number;
  end: number;
  isOpener: boolean;
  hasNarration: boolean;
  hasMusicSnippet: boolean;
  isBreath: boolean;
};

function computeBeatSpans(beats: DocumentaryBeat[]): BeatSpan[] {
  const spans: BeatSpan[] = [];
  let cursor = Math.max(0, COLD_OPEN_FRAMES - TRANSITION_FRAMES);
  for (const b of beats) {
    const dur = Math.max(45, Number(b.durationInFrames) || 120);
    spans.push({
      start: cursor,
      end: cursor + dur,
      isOpener: Boolean(b.isChapterOpener),
      hasNarration: Boolean(b.audioSrc),
      hasMusicSnippet: Boolean(b.musicSnippet?.audioSrc),
      isBreath: b.layout === "black-breath",
    });
    cursor += Math.max(30, dur - TRANSITION_FRAMES);
  }
  return spans;
}

function computeDynamicMusicVolume(
  frame: number,
  durationInFrames: number,
  baseVol: number,
  spans: BeatSpan[]
): number {
  const endFadeStart = Math.max(10, durationInFrames - 40);
  if (frame >= endFadeStart) {
    return interpolate(frame, [endFadeStart, Math.max(endFadeStart + 1, durationInFrames)], [baseVol * 1.5, 0], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    });
  }
  const creditsStart = Math.max(0, durationInFrames - CREDITS_FRAMES);
  if (frame >= creditsStart) {
    return baseVol * 1.65;
  }
  if (frame < COLD_OPEN_FRAMES - TRANSITION_FRAMES) {
    return interpolate(frame, [0, 18, Math.max(19, COLD_OPEN_FRAMES - TRANSITION_FRAMES)], [baseVol * 1.35, baseVol * 1.85, baseVol * 1.15], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    });
  }
  const active = spans.find((s) => frame >= s.start && frame < s.end);
  if (!active) return baseVol;
  if (active.hasMusicSnippet) return 0;
  if (active.isBreath || !active.hasNarration) return baseVol * 1.35;
  if (active.isOpener && frame - active.start < CHAPTER_AUDIO_DELAY_FRAMES) {
    return baseVol * 1.35;
  }
  return baseVol * 0.8;
}

export const QabDocumentary: React.FC<DocumentaryJobProps> = ({
  title,
  subtitle,
  tone = "investigative",
  visualStyle = "cinematic-hybrid",
  accentColor = "#EF4444",
  brandName = "QAB",
  brandHandle = "@qabid1",
  showCaptions = true,
  beats = [],
  verifiedSocials = [],
  bibliography = [],
  musicSrc,
  musicBaseVolume = 0.085,
  heroImageSrc,
}) => {
  loadBrandFonts();
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();

  const beatSpans = computeBeatSpans(beats);
  const bgMusicVolume = computeDynamicMusicVolume(frame, durationInFrames, musicBaseVolume, beatSpans);
  const activeSpanIdx = beatSpans.findIndex((s) => frame >= s.start && frame < s.end);
  const activeBeat = activeSpanIdx >= 0 ? beats[activeSpanIdx] : undefined;
  const useCinemaMatte =
    activeBeat?.layout === "cinema-broll" ||
    activeBeat?.layout === "cinematic-video" ||
    activeBeat?.layout === "quote-spotlight";

  const useContinuousWorld = visualStyle === "vintage-dossier" && beats.length >= 2;
  const continuousWorldFrames = Math.max(
    90,
    beats.reduce((acc, b) => acc + Math.max(45, Number(b.durationInFrames) || 120), 0) -
      Math.max(0, beats.length - 1) * TRANSITION_FRAMES
  );

  // Retain slide/wipe transition helper for legacy explainer presets & tests
  const resolveBeatTransition = (nextBeat: DocumentaryBeat | undefined, idx: number) => {
    if (nextBeat?.transitionIn) {
      return pickCinemaTransitionPresentation(nextBeat.transitionIn, idx);
    }
    if (visualStyle === "animated-explainer" && isMotionGraphicsLayout(nextBeat?.layout)) {
      return idx % 2 === 0
        ? (slide({ direction: "from-right" }) as unknown as ReturnType<typeof fade>)
        : (wipe({ direction: "from-left" }) as unknown as ReturnType<typeof fade>);
    }
    if (nextBeat?.transitionIn === "fade") {
      return fade() as ReturnType<typeof fade>;
    }
    return pickCinemaTransitionPresentation(undefined, idx);
  };

  return (
    <AbsoluteFill style={{ backgroundColor: "#050608", color: "#FFFFFF" }}>
      {musicSrc && <Audio src={resolveAsset(musicSrc)} volume={bgMusicVolume} loop />}

      <TransitionSeries>
        <TransitionSeries.Sequence durationInFrames={COLD_OPEN_FRAMES}>
          <CinematicColdOpen
            title={title}
            subtitle={subtitle}
            brandName={brandName}
            accentColor={accentColor}
            tone={tone}
            heroImageSrc={heroImageSrc}
            fallbackBeat={beats[0]}
          />
        </TransitionSeries.Sequence>

        <TransitionSeries.Transition
          presentation={
            useContinuousWorld
              ? (rackFocusTransition() as unknown as ReturnType<typeof fade>)
              : pickCinemaTransitionPresentation("rack-focus", 0)
          }
          timing={linearTiming({ durationInFrames: TRANSITION_FRAMES })}
        />

        {useContinuousWorld ? (
          <React.Fragment>
            <TransitionSeries.Sequence durationInFrames={continuousWorldFrames}>
              <ContinuousDossierWorld
                beats={beats}
                topic={title}
                showCaptions={showCaptions}
                chapterAudioDelayFrames={CHAPTER_AUDIO_DELAY_FRAMES}
              />
            </TransitionSeries.Sequence>

            <TransitionSeries.Transition
              presentation={rackFocusTransition() as unknown as ReturnType<typeof fade>}
              timing={linearTiming({ durationInFrames: TRANSITION_FRAMES })}
            />
          </React.Fragment>
        ) : (
          beats.map((beat, idx) => {
            const beatFrames = Math.max(45, Number(beat.durationInFrames) || 120);
            const audioDelayFrames = beat.isChapterOpener ? CHAPTER_AUDIO_DELAY_FRAMES : 0;
            const sfxFile =
              beat.sfx && beat.sfx !== "none" && beat.sfx !== "boom" ? SFX_MAP[beat.sfx] : undefined;
            const nextBeat = idx + 1 < beats.length ? beats[idx + 1] : undefined;

            return (
              <React.Fragment key={beat.id || idx}>
                <TransitionSeries.Sequence durationInFrames={beatFrames}>
                  <BeatSceneView
                    beat={beat}
                    beatIndex={idx}
                    tone={tone}
                    visualStyle={visualStyle}
                    accentColor={accentColor}
                    showCaptions={showCaptions}
                  />
                  {beat.audioSrc && (
                    <Sequence
                      from={audioDelayFrames}
                      durationInFrames={Math.max(30, beatFrames - audioDelayFrames)}
                    >
                      <Audio src={resolveAsset(beat.audioSrc)} volume={1.0} />
                    </Sequence>
                  )}
                  {beat.musicSnippet?.audioSrc && (
                    <Sequence
                      from={audioDelayFrames}
                      durationInFrames={Math.max(30, beatFrames - audioDelayFrames)}
                    >
                      <Audio src={resolveAsset(beat.musicSnippet.audioSrc)} volume={0.34} />
                    </Sequence>
                  )}
                  {sfxFile && (
                    <Sequence from={0} durationInFrames={36}>
                      <Audio src={staticFile(sfxFile)} volume={0.055} />
                    </Sequence>
                  )}
                </TransitionSeries.Sequence>

                <TransitionSeries.Transition
                  presentation={
                    nextBeat
                      ? resolveBeatTransition(nextBeat, idx)
                      : (rackFocusTransition() as unknown as ReturnType<typeof fade>)
                  }
                  timing={linearTiming({ durationInFrames: TRANSITION_FRAMES })}
                />
              </React.Fragment>
            );
          })
        )}

        <TransitionSeries.Sequence durationInFrames={CREDITS_FRAMES}>
          <CinematicSubscribeOutro
            title={title}
            brandName={brandName}
            brandHandle={brandHandle}
            accentColor={accentColor}
            verifiedSocials={verifiedSocials}
            bibliography={bibliography}
          />
        </TransitionSeries.Sequence>
      </TransitionSeries>

      <CinemaAtmosphereOverlay letterboxHeight={useCinemaMatte ? 40 : 0} />

      {/* Segmented editorial chapter progress bar (anything2explainer style) with minimal 2px fallback */}
      {(() => {
        const chapterSegments: Array<{ title: string; startFrame: number; endFrame: number }> = [];
        for (let i = 0; i < beats.length; i++) {
          const sp = beatSpans[i];
          if (!sp) continue;
          const label = String(beats[i]?.chapterTitle || `Chapter ${i + 1}`).trim();
          const prev = chapterSegments[chapterSegments.length - 1];
          if (prev && prev.title.toLowerCase() === label.toLowerCase()) {
            prev.endFrame = sp.end;
          } else {
            chapterSegments.push({ title: label, startFrame: sp.start, endFrame: sp.end });
          }
        }
        if (chapterSegments.length >= 2) {
          return <EditorialChapterBar chapters={chapterSegments} accentColor={accentColor} />;
        }
        return (
          <div
            style={{
              position: "absolute",
              bottom: 0,
              left: 0,
              right: 0,
              height: 2,
              background: "rgba(255,255,255,0.06)",
              zIndex: 45,
            }}
          >
            <div
              style={{
                height: "100%",
                width: `${Math.min(100, Math.max(0, (frame / Math.max(1, durationInFrames)) * 100))}%`,
                backgroundColor: "rgba(255,255,255,0.65)",
              }}
            />
          </div>
        );
      })()}
    </AbsoluteFill>
  );
};
