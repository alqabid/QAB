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
import { loadBrandFonts } from "./fonts";
import type {
  BibliographySource,
  CaptionPage,
  DocumentaryBeat,
  DocumentaryJobProps,
  DocumentaryTone,
  DocumentaryVisualCue,
  VerifiedSocial,
} from "./types";

const INTER_FONT = "Inter, -apple-system, BlinkMacSystemFont, sans-serif";
const TRANSITION_FRAMES = 10;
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
  if (!Array.isArray(beats) || beats.length === 0) return CREDITS_FRAMES + 90;
  const totalBeats = beats.reduce((acc, b) => acc + Math.max(45, Number(b.durationInFrames) || 120), 0);
  const transitions = Math.max(0, beats.length) * TRANSITION_FRAMES;
  const rawTotal = totalBeats + CREDITS_FRAMES - transitions;
  // Cap at 8 minutes (480s @ 30fps = 14,400 frames)
  return Math.min(14400, Math.max(90, rawTotal));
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

/**
 * 35mm Cinema Atmosphere: subtle 12fps fine film grain + dark cinema vignette (no boxes or dust clutter)
 */
const CinemaAtmosphereOverlay: React.FC = () => {
  const frame = useCurrentFrame();
  const grainSeed = (Math.floor(frame / 2) % 24) + 1;

  return (
    <AbsoluteFill style={{ pointerEvents: "none", zIndex: 38 }}>
      <svg
        width="100%"
        height="100%"
        style={{ position: "absolute", inset: 0, opacity: 0.048, mixBlendMode: "overlay" }}
      >
        <filter id={`docFilmGrain-${grainSeed}`}>
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.82"
            numOctaves="2"
            seed={grainSeed}
            stitchTiles="stitch"
          />
        </filter>
        <rect width="100%" height="100%" filter={`url(#docFilmGrain-${grainSeed})`} />
      </svg>
    </AbsoluteFill>
  );
};

/**
 * Multi-shot aspect-ratio-safe cinema backdrop:
 * - Videos & landscape photos (>= 1.25 aspect ratio): clean full-bleed with gentle 1.0 -> 1.045 push
 * - Portrait/square photos (< 1.25): blurred atmospheric background + sharp uncropped frame on right half
 */
const SmartCinemaBackdrop: React.FC<{
  beat: DocumentaryBeat;
  dimOpacity?: number;
  forceBlurBg?: boolean;
}> = ({ beat, dimOpacity = 0.36, forceBlurBg = false }) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();

  const cues = resolveVisualCues(beat);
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
  const crossFade = cues.length > 1 ? interpolate(localFrame, [0, 6], [0, 1], { extrapolateRight: "clamp" }) : 1;

  const isPortraitPhoto = activeCue.kind === "photo" && Number(activeCue.aspectRatio || 1.778) < 1.22;
  const gentleZoom = interpolate(localFrame, [0, segLen], [1.0, 1.045], {
    extrapolateRight: "clamp",
    easing: Easing.bezier(0.25, 0.1, 0.25, 1),
  });

  const mediaUrl = resolveAsset(activeCue.src);
  const safeLoopFrames = Math.max(
    60,
    Math.floor(Number(activeCue.videoDurationFrames || beat.bgVideoDurationFrames || 300)) - 10
  );
  const creditLabel = activeCue.credit || beat.sourceCredit || beat.mediaCredit || "";

  return (
    <AbsoluteFill style={{ overflow: "hidden", backgroundColor: "#050608" }}>
      <AbsoluteFill style={{ opacity: crossFade }}>
        {activeCue.kind === "video" && mediaUrl ? (
          <Loop durationInFrames={safeLoopFrames} layout="none">
            <OffthreadVideo
              src={mediaUrl}
              startFrom={Math.max(0, Number(activeCue.videoStartFrame || beat.bgVideoStartFrame || 0))}
              muted
              style={{
                width: "100%",
                height: "100%",
                objectFit: "cover",
                transform: `scale(${forceBlurBg ? 1.06 : gentleZoom})`,
                filter: forceBlurBg
                  ? "blur(24px) brightness(0.45) contrast(1.06)"
                  : "contrast(1.06) saturate(0.94)",
              }}
            />
          </Loop>
        ) : mediaUrl && isPortraitPhoto ? (
          /* Uncropped portrait/square photo on blurred cinema bed so heads & details are never sliced */
          <AbsoluteFill>
            <Img
              src={mediaUrl}
              style={{
                width: "100%",
                height: "100%",
                objectFit: "cover",
                transform: "scale(1.12)",
                filter: "blur(34px) brightness(0.28) saturate(0.85)",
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
                    transform: `scale(${gentleZoom})`,
                  }}
                />
              </div>
            )}
          </AbsoluteFill>
        ) : mediaUrl ? (
          <Img
            src={mediaUrl}
            style={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
              objectPosition: "center 24%",
              transform: `scale(${forceBlurBg ? 1.08 : gentleZoom})`,
              filter: forceBlurBg
                ? "blur(26px) brightness(0.42)"
                : "contrast(1.06) saturate(0.94)",
            }}
          />
        ) : null}
      </AbsoluteFill>

      {/* Subtle directional readability scrim (left & bottom, zero hard edges) */}
      <AbsoluteFill
        style={{
          background: isPortraitPhoto
            ? "linear-gradient(90deg, rgba(5,6,8,0.88) 0%, rgba(5,6,8,0.68) 48%, rgba(5,6,8,0.16) 100%)"
            : `linear-gradient(180deg, rgba(5,6,8,${dimOpacity * 0.6}) 0%, rgba(5,6,8,${dimOpacity * 0.45}) 50%, rgba(5,6,8,${Math.min(0.88, dimOpacity + 0.34)}) 100%)`,
        }}
      />

      {/* Minimalist subtle credit in bottom-right ONLY for third-party archival clips */}
      {creditLabel && !forceBlurBg && (
        <div
          style={{
            position: "absolute",
            bottom: 24,
            right: 36,
            fontFamily: INTER_FONT,
            fontWeight: 500,
            fontSize: 13.5,
            letterSpacing: "0.01em",
            color: "rgba(255, 255, 255, 0.44)",
            textShadow: "0 1px 8px rgba(0,0,0,0.9)",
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
 * Illuminated-Style Pure Movie Subtitles (small Inter Medium white text, zero boxes, zero karaoke yellow)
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

  const line = activePage.words.map((w) => w.text).join(" ");

  return (
    <div
      style={{
        position: "absolute",
        bottom: 42,
        left: 160,
        right: 160,
        display: "flex",
        justifyContent: "center",
        pointerEvents: "none",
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
          textShadow: "0 2px 12px rgba(0,0,0,0.95), 0 0 4px rgba(0,0,0,0.98)",
        }}
      >
        {line}
      </div>
    </div>
  );
};

/**
 * Founders, Inc. Style Word-by-Word Kinetic Inter Narration Building Cleanly Over Cinema Footage
 */
const FoundersNarrativeTypography: React.FC<{
  beat: DocumentaryBeat;
  hasPortraitOnRight: boolean;
}> = ({ beat, hasPortraitOnRight }) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const audioDelayFrames = beat.isChapterOpener ? CHAPTER_AUDIO_DELAY_FRAMES : 0;
  const effectiveDurationFrames = Math.max(45, durationInFrames - audioDelayFrames);
  const timedWords = getTimedWordsFromBeat(beat, effectiveDurationFrames, fps);
  const currentMs = ((frame - audioDelayFrames) / fps) * 1000;

  if (frame < audioDelayFrames) return null;

  // Group into clean readable chunks (~18 words max visible at once so long paragraphs paginate cleanly)
  const chunkSize = 18;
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
        top: "50%",
        transform: "translateY(-50%)",
        width: hasPortraitOnRight ? 760 : 1080,
        zIndex: 25,
        display: "flex",
        flexWrap: "wrap",
        alignItems: "baseline",
        columnGap: 14,
        rowGap: 8,
      }}
    >
      {visibleSlice.map((w, i) => {
        const globalIdx = chunkOffset + i;
        const appeared = currentMs >= w.startMs || (globalIdx === 0 && frame >= 2);
        const appearProgress = appeared
          ? interpolate(currentMs - w.startMs, [0, 140], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })
          : 0;
        const heroWord = isHeroPunchWord(w.text, beat.emphasisWords);
        return (
          <span
            key={`${globalIdx}-${w.text}`}
            style={{
              fontFamily: INTER_FONT,
              fontWeight: heroWord ? 800 : 600,
              fontSize: heroWord ? 62 : 44,
              lineHeight: 1.14,
              letterSpacing: heroWord ? "-0.045em" : "-0.032em",
              color: "#FFFFFF",
              opacity: appearProgress,
              transform: `translateY(${interpolate(appearProgress, [0, 1], [8, 0])}px)`,
              textShadow: heroWord
                ? "0 4px 28px rgba(0,0,0,0.9), 0 0 26px rgba(255,255,255,0.28)"
                : "0 3px 20px rgba(0,0,0,0.88)",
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
 * Minimalist Illuminated-Style Chapter Title Card (pure dark #050608 + Inter ExtraBold)
 */
const ChapterOpenerOverlay: React.FC<{ beat: DocumentaryBeat }> = ({ beat }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  if (!beat.isChapterOpener) return null;

  const openerOpacity = interpolate(frame, [0, 7, 28, 42], [0, 1, 1, 0], {
    extrapolateRight: "clamp",
  });
  if (openerOpacity <= 0.01) return null;

  const reveal = spring({ frame, fps, config: { damping: 24, stiffness: 110 } });
  const textSlide = interpolate(reveal, [0, 1], [22, 0]);

  return (
    <AbsoluteFill
      style={{
        backgroundColor: "#050608",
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
          fontFamily: INTER_FONT,
          fontWeight: 500,
          fontSize: 16,
          letterSpacing: "0.38em",
          color: "rgba(255, 255, 255, 0.56)",
          marginBottom: 18,
          transform: `translateY(${textSlide}px)`,
        }}
      >
        PART {String(beat.chapterIndex).padStart(2, "0")}
        {beat.chapterEra ? `   ·   ${beat.chapterEra.toUpperCase()}` : ""}
      </div>

      <div
        style={{
          fontFamily: INTER_FONT,
          fontWeight: 800,
          fontSize: 78,
          lineHeight: 1.04,
          letterSpacing: "-0.04em",
          color: "#FFFFFF",
          maxWidth: 1360,
          textShadow: "0 0 36px rgba(255,255,255,0.22)",
          transform: `translateY(${textSlide}px)`,
        }}
      >
        {beat.chapterTitle}
      </div>
    </AbsoluteFill>
  );
};

const BeatSceneView: React.FC<{
  beat: DocumentaryBeat;
  accentColor: string;
  showCaptions: boolean;
}> = ({ beat, accentColor, showCaptions }) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const enter = spring({ frame, fps, config: { damping: 22, stiffness: 110 } });
  const slideUp = interpolate(enter, [0, 1], [24, 0]);

  const cues = resolveVisualCues(beat);
  const hasPortraitOnRight = cues.some((c) => c.kind === "photo" && Number(c.aspectRatio || 1.778) < 1.22);

  // Map legacy layouts seamlessly into the new pure Inter cinema styles
  let layout = beat.layout || "narrative-flow";
  if (["paper-dossier", "dossier-split", "social-spotlight", "framed-portrait"].includes(layout)) {
    layout = "narrative-flow";
  } else if (layout === "cinematic-video") {
    layout = "cinema-broll";
  } else if (layout === "stat-impact") {
    layout = "impact-word";
  }

  // 1. PURE DARK CINEMA PAUSE FRAME ("And yet" in Illuminated)
  if (layout === "black-breath") {
    const breathAlpha = interpolate(frame, [0, 12, Math.max(24, durationInFrames - 10), durationInFrames], [0, 1, 1, 0], {
      extrapolateRight: "clamp",
    });
    return (
      <AbsoluteFill style={{ backgroundColor: "#050608", alignItems: "center", justifyContent: "center", padding: "0 200px" }}>
        <div
          style={{
            fontFamily: INTER_FONT,
            fontWeight: 500,
            fontSize: 44,
            lineHeight: 1.32,
            letterSpacing: "-0.025em",
            color: "#FFFFFF",
            textAlign: "center",
            opacity: breathAlpha,
            textShadow: "0 0 28px rgba(255,255,255,0.2)",
          }}
        >
          {beat.onScreenTitle || beat.narration}
        </div>
        <ChapterOpenerOverlay beat={beat} />
      </AbsoluteFill>
    );
  }

  return (
    <AbsoluteFill>
      <SmartCinemaBackdrop
        beat={beat}
        dimOpacity={layout === "cinema-broll" ? 0.2 : layout === "music-moment" ? 0.62 : 0.44}
        forceBlurBg={layout === "music-moment" || layout === "timeline-arc"}
      />

      {/* 2. FOUNDERS, INC. KINETIC NARRATIVE FLOW (Word-by-word typography over real footage) */}
      {layout === "narrative-flow" && (
        <FoundersNarrativeTypography beat={beat} hasPortraitOnRight={hasPortraitOnRight} />
      )}

      {/* 3. UNINTERRUPTED FILM B-ROLL + SUBTLE LOWER SUBTITLES (Illuminated look) */}
      {layout === "cinema-broll" && showCaptions && (
        <SubtleCinemaSubtitles
          captions={beat.captions}
          audioDelayFrames={beat.isChapterOpener ? CHAPTER_AUDIO_DELAY_FRAMES : 0}
        />
      )}

      {/* 4. COLOSSAL IMPACT WORD / NUMBER MOMENT ("So" / "$150,000" / "proved something.") */}
      {layout === "impact-word" && (
        <AbsoluteFill
          style={{
            alignItems: "center",
            justifyContent: "center",
            padding: "80px 140px",
            textAlign: "center",
            zIndex: 25,
          }}
        >
          <div
            style={{
              fontFamily: INTER_FONT,
              fontWeight: 800,
              fontSize: 152,
              lineHeight: 0.96,
              letterSpacing: "-0.055em",
              color: "#FFFFFF",
              textShadow: "0 10px 42px rgba(0,0,0,0.85), 0 0 38px rgba(255,255,255,0.34)",
              opacity: enter,
              transform: `scale(${interpolate(enter, [0, 1], [0.92, 1])})`,
            }}
          >
            {beat.statValue || beat.onScreenTitle || beat.chapterEra || "KEY SHIFT"}
          </div>
          {(beat.statLabel || beat.onScreenTitle) && (
            <div
              style={{
                marginTop: 22,
                fontFamily: INTER_FONT,
                fontWeight: 500,
                fontSize: 30,
                letterSpacing: "-0.02em",
                color: "rgba(255,255,255,0.84)",
                maxWidth: 1080,
                textShadow: "0 4px 18px rgba(0,0,0,0.9)",
                opacity: enter,
              }}
            >
              {beat.statLabel || beat.onScreenTitle}
            </div>
          )}
        </AbsoluteFill>
      )}

      {/* 5. MINIMALIST INTER CHRONOLOGY RAIL */}
      {layout === "timeline-arc" && (
        <AbsoluteFill
          style={{
            justifyContent: "center",
            padding: "80px 120px",
            zIndex: 25,
          }}
        >
          <div
            style={{
              fontFamily: INTER_FONT,
              fontWeight: 700,
              fontSize: 54,
              letterSpacing: "-0.04em",
              color: "#FFFFFF",
              marginBottom: 68,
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
            <div style={{ position: "absolute", top: 36, left: 0, right: 0, height: 1, background: "rgba(255,255,255,0.22)" }} />
            <div
              style={{
                position: "absolute",
                top: 35,
                left: 0,
                width: `${Math.round(enter * 100)}%`,
                height: 2,
                background: "#FFFFFF",
                boxShadow: "0 0 18px rgba(255,255,255,0.6)",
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
                        background: node.active ? "#FFFFFF" : "#090B10",
                        border: "2px solid #FFFFFF",
                        boxShadow: node.active ? "0 0 18px rgba(255,255,255,0.8)" : "none",
                      }}
                    />
                    <div
                      style={{
                        fontFamily: INTER_FONT,
                        fontWeight: 700,
                        fontSize: 32,
                        letterSpacing: "-0.03em",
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

      {/* 6. MUSICIAN SONG FEATURE — Spinning 12-inch Vinyl + Official Sleeve + Clean White Spectrum */}
      {layout === "music-moment" && (
        <AbsoluteFill
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            padding: "70px 120px",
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
                fontFamily: INTER_FONT,
                fontWeight: 600,
                fontSize: 15,
                letterSpacing: "0.24em",
                color: "rgba(255,255,255,0.58)",
                marginBottom: 14,
              }}
            >
              FEATURED TRACK{beat.musicSnippet?.releaseYear ? `  ·  ${beat.musicSnippet.releaseYear}` : ""}
            </div>
            <div
              style={{
                fontFamily: INTER_FONT,
                fontWeight: 800,
                fontSize: 64,
                lineHeight: 1.04,
                letterSpacing: "-0.04em",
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

      <ChapterOpenerOverlay beat={beat} />
    </AbsoluteFill>
  );
};

/**
 * 10-Second Inter Cinema Closing Credits + YouTube End-Screen–Safe Subscribe Outro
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
                fontFamily: INTER_FONT,
                fontWeight: 600,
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
                fontFamily: INTER_FONT,
                fontWeight: 700,
                fontSize: 48,
                letterSpacing: "-0.035em",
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
                fontFamily: INTER_FONT,
                fontWeight: 500,
                fontSize: 16,
                letterSpacing: "0.3em",
                color: "rgba(255,255,255,0.52)",
                marginBottom: 10,
              }}
            >
              THANKS FOR WATCHING
            </div>
            <div
              style={{
                fontFamily: INTER_FONT,
                fontWeight: 800,
                fontSize: 60,
                lineHeight: 1.04,
                letterSpacing: "-0.04em",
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
                  fontFamily: INTER_FONT,
                  fontWeight: 600,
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

export const QabDocumentary: React.FC<DocumentaryJobProps> = ({
  title,
  accentColor = "#EF4444",
  brandName = "QAB",
  brandHandle = "@qabid1",
  showCaptions = true,
  beats = [],
  verifiedSocials = [],
  bibliography = [],
  musicSrc,
  musicBaseVolume = 0.085,
}) => {
  loadBrandFonts();
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();

  const endCardStart = Math.max(0, durationInFrames - CREDITS_FRAMES);
  const fadeOutStart = Math.max(endCardStart + 40, durationInFrames - 36);
  const bgMusicVolume = interpolate(
    frame,
    [0, 24, Math.max(25, endCardStart - 15), Math.max(26, endCardStart), fadeOutStart, Math.max(fadeOutStart + 1, durationInFrames)],
    [musicBaseVolume * 1.4, musicBaseVolume, musicBaseVolume, musicBaseVolume * 1.6, musicBaseVolume * 1.35, 0],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
  );

  return (
    <AbsoluteFill style={{ backgroundColor: "#050608", color: "#FFFFFF" }}>
      {musicSrc && <Audio src={resolveAsset(musicSrc)} volume={bgMusicVolume} loop />}

      <TransitionSeries>
        {beats.map((beat, idx) => {
          const beatFrames = Math.max(45, Number(beat.durationInFrames) || 120);
          const audioDelayFrames = beat.isChapterOpener ? CHAPTER_AUDIO_DELAY_FRAMES : 0;
          const sfxFile = beat.sfx && beat.sfx !== "none" && beat.sfx !== "boom" ? SFX_MAP[beat.sfx] : undefined;

          return (
            <React.Fragment key={beat.id || idx}>
              <TransitionSeries.Sequence durationInFrames={beatFrames}>
                <BeatSceneView
                  beat={beat}
                  accentColor={accentColor}
                  showCaptions={showCaptions}
                />
                {beat.audioSrc && (
                  <Sequence from={audioDelayFrames} durationInFrames={Math.max(30, beatFrames - audioDelayFrames)}>
                    <Audio src={resolveAsset(beat.audioSrc)} volume={1.0} />
                  </Sequence>
                )}
                {beat.musicSnippet?.audioSrc && (
                  <Sequence from={audioDelayFrames} durationInFrames={Math.max(30, beatFrames - audioDelayFrames)}>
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
                presentation={(idx % 2 === 0 ? fade() : slide({ direction: "from-right" })) as ReturnType<typeof fade>}
                timing={linearTiming({ durationInFrames: TRANSITION_FRAMES })}
              />
            </React.Fragment>
          );
        })}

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

      <CinemaAtmosphereOverlay />

      {/* Minimal 2px bottom hairline */}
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
    </AbsoluteFill>
  );
};
