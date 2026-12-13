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

const TRANSITION_FRAMES = 14;
const CREDITS_FRAMES = 300; // 10s closing archive + Subscribe End-Screen Outro

const TONE_PALETTES: Record<
  DocumentaryTone,
  { accent: string; highlightBg: string; bgGlow: string; kicker: string }
> = {
  investigative: {
    accent: "#EF4444",
    highlightBg: "rgba(250, 204, 21, 0.58)",
    bgGlow: "radial-gradient(circle at 24% 20%, rgba(239,68,68,0.14) 0%, transparent 56%)",
    kicker: "INVESTIGATIVE RECORD",
  },
  prestige: {
    accent: "#F59E0B",
    highlightBg: "rgba(251, 191, 36, 0.52)",
    bgGlow: "radial-gradient(circle at 74% 24%, rgba(245,158,11,0.13) 0%, transparent 56%)",
    kicker: "CHRONICLE",
  },
  "rise-and-fall": {
    accent: "#F97316",
    highlightBg: "rgba(253, 186, 116, 0.54)",
    bgGlow: "radial-gradient(circle at 50% 16%, rgba(249,115,22,0.15) 0%, transparent 60%)",
    kicker: "ARCHIVE",
  },
  "tech-empire": {
    accent: "#38BDF8",
    highlightBg: "rgba(125, 211, 252, 0.45)",
    bgGlow: "radial-gradient(circle at 26% 26%, rgba(56,189,248,0.14) 0%, transparent 58%)",
    kicker: "CASE FILE",
  },
};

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

const PlatformGlyph: React.FC<{ platform: VerifiedSocial["platform"]; color: string }> = ({
  platform,
  color,
}) => {
  const glyphMap: Record<VerifiedSocial["platform"], string> = {
    x: "𝕏",
    instagram: "IG",
    youtube: "▶",
    tiktok: "♪",
    facebook: "f",
    spotify: "◉",
    website: "⌘",
  };
  return (
    <div
      style={{
        width: 52,
        height: 52,
        borderRadius: "50%",
        border: `1.5px solid ${color}88`,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        fontFamily: "Montserrat, sans-serif",
        fontWeight: 900,
        fontSize: 22,
        color: "#FFFFFF",
      }}
    >
      {glyphMap[platform] || "•"}
    </div>
  );
};

/**
 * 12fps Organic Film Grain + Floating Warm Cinema Dust Motes + Sleek Letterbox
 */
const CinemaAtmosphereOverlay: React.FC<{ accentColor: string }> = ({ accentColor }) => {
  const frame = useCurrentFrame();
  const grainSeed = (Math.floor(frame / 2) % 24) + 1;

  const dustMotes = [
    { x: 18, y: 24, size: 4, speed: 0.011, phase: 0.4 },
    { x: 76, y: 31, size: 3, speed: 0.008, phase: 1.8 },
    { x: 42, y: 66, size: 5, speed: 0.013, phase: 3.1 },
    { x: 84, y: 74, size: 3, speed: 0.009, phase: 4.5 },
    { x: 12, y: 80, size: 4, speed: 0.01, phase: 2.2 },
    { x: 63, y: 18, size: 3, speed: 0.012, phase: 5.0 },
  ];

  return (
    <AbsoluteFill style={{ pointerEvents: "none", zIndex: 38 }}>
      {/* Soft bokeh light specks */}
      {dustMotes.map((m, i) => {
        const dy = Math.sin(frame * m.speed + m.phase) * 26;
        const dx = Math.cos(frame * m.speed * 0.7 + m.phase) * 18;
        const alpha = 0.08 + 0.07 * Math.sin(frame * 0.04 + m.phase);
        return (
          <div
            key={i}
            style={{
              position: "absolute",
              left: `${m.x}%`,
              top: `${m.y}%`,
              width: m.size,
              height: m.size,
              borderRadius: "50%",
              backgroundColor: i % 2 === 0 ? "#F8FAFC" : accentColor,
              opacity: alpha,
              transform: `translate(${dx}px, ${dy}px)`,
              filter: "blur(1px)",
            }}
          />
        );
      })}

      {/* 12fps fine archival film grain */}
      <svg
        width="100%"
        height="100%"
        style={{ position: "absolute", inset: 0, opacity: 0.042, mixBlendMode: "overlay" }}
      >
        <filter id={`docGrain-${grainSeed}`}>
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.78"
            numOctaves="2"
            seed={grainSeed}
            stitchTiles="stitch"
          />
        </filter>
        <rect width="100%" height="100%" filter={`url(#docGrain-${grainSeed})`} />
      </svg>

      {/* Subtle cinema letterbox framing (26px top/bottom) */}
      <div
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          height: 26,
          backgroundColor: "#040508",
        }}
      />
      <div
        style={{
          position: "absolute",
          bottom: 0,
          left: 0,
          right: 0,
          height: 26,
          backgroundColor: "#040508",
        }}
      />
    </AbsoluteFill>
  );
};

/**
 * Multi-shot seamless cut engine across beat visual cues (real video B-roll + archival photos)
 */
const BeatBackdropSequence: React.FC<{
  beat: DocumentaryBeat;
  blur?: boolean;
  dimOpacity?: number;
}> = ({ beat, blur = false, dimOpacity = 0.34 }) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();

  const fallbackCue: DocumentaryVisualCue = beat.bgVideoSrc
    ? {
        kind: "video",
        src: beat.bgVideoSrc,
        videoStartFrame: beat.bgVideoStartFrame,
        videoDurationFrames: beat.bgVideoDurationFrames,
        durationFraction: 1,
      }
    : {
        kind: "photo",
        src: beat.bgImageSrc,
        durationFraction: 1,
      };

  const cues: DocumentaryVisualCue[] =
    Array.isArray(beat.visualCues) && beat.visualCues.length > 0
      ? beat.visualCues.filter((c) => c?.src)
      : fallbackCue.src
        ? [fallbackCue]
        : [];

  if (cues.length === 0) {
    return (
      <AbsoluteFill
        style={{
          background: "radial-gradient(circle at 48% 36%, #182032 0%, #090C14 64%, #05060A 100%)",
        }}
      />
    );
  }

  const totalDur = Math.max(45, durationInFrames);
  const segLen = Math.max(30, Math.floor(totalDur / cues.length));
  const activeIdx = Math.min(cues.length - 1, Math.floor(frame / segLen));
  const localFrame = frame - activeIdx * segLen;
  const activeCue = cues[activeIdx];
  const crossFade = cues.length > 1 ? interpolate(localFrame, [0, 8], [0, 1], { extrapolateRight: "clamp" }) : 1;

  const zoom = interpolate(localFrame, [0, segLen], activeIdx % 2 === 0 ? [1.02, 1.11] : [1.09, 1.02], {
    extrapolateRight: "clamp",
    easing: Easing.bezier(0.25, 0.1, 0.25, 1),
  });
  const panX = interpolate(localFrame, [0, segLen], activeIdx % 2 === 0 ? [-14, 14] : [14, -14], {
    extrapolateRight: "clamp",
  });

  const mediaUrl = resolveAsset(activeCue.src);
  const safeLoopFrames = Math.max(60, Math.floor(Number(activeCue.videoDurationFrames || beat.bgVideoDurationFrames || 300)) - 10);

  return (
    <AbsoluteFill style={{ overflow: "hidden", backgroundColor: "#06080D" }}>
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
                transform: `scale(${blur ? 1.08 : zoom})`,
                filter: blur
                  ? "blur(22px) brightness(0.65) saturate(0.82)"
                  : "contrast(1.06) saturate(0.94)",
              }}
            />
          </Loop>
        ) : mediaUrl ? (
          <Img
            src={mediaUrl}
            style={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
              transform: `translateX(${blur ? 0 : panX}px) scale(${blur ? 1.12 : zoom})`,
              filter: blur
                ? "blur(24px) brightness(0.62) saturate(0.8)"
                : "contrast(1.07) saturate(0.92)",
            }}
          />
        ) : null}
      </AbsoluteFill>

      {/* Atmospheric vignette + editorial darkness scrim */}
      <AbsoluteFill
        style={{
          background: `radial-gradient(ellipse at 50% 44%, rgba(6,8,12,${dimOpacity * 0.45}) 25%, rgba(6,8,12,${Math.min(0.95, dimOpacity + 0.42)}) 100%)`,
        }}
      />
      <AbsoluteFill
        style={{
          background:
            "linear-gradient(180deg, rgba(5,7,11,0.45) 0%, rgba(5,7,11,0.08) 42%, rgba(5,7,11,0.88) 100%)",
        }}
      />
    </AbsoluteFill>
  );
};

/**
 * Clean Netflix-style floating cinema subtitles (ZERO rounded card box!)
 */
const BeatCaptions: React.FC<{
  captions?: CaptionPage[];
  accentColor: string;
}> = ({ captions = [], accentColor }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  if (!Array.isArray(captions) || captions.length === 0) return null;

  const currentMs = (frame / fps) * 1000;
  const activePage = captions.find((p) => currentMs >= p.startMs && currentMs <= p.endMs);
  if (!activePage || !activePage.words?.length) return null;

  return (
    <div
      style={{
        position: "absolute",
        bottom: 46,
        left: 120,
        right: 120,
        display: "flex",
        justifyContent: "center",
        pointerEvents: "none",
        zIndex: 35,
      }}
    >
      <div
        style={{
          maxWidth: 1320,
          textAlign: "center",
          lineHeight: 1.32,
          textShadow: "0 3px 16px rgba(0,0,0,0.96), 0 1px 4px rgba(0,0,0,0.98)",
        }}
      >
        {activePage.words.map((w, idx) => {
          const isActive = currentMs >= w.startMs && currentMs <= w.endMs;
          const color = isActive
            ? "#FDE047"
            : w.emphasis === "crimson"
              ? accentColor
              : "#FFFFFF";
          return (
            <span
              key={`${idx}-${w.text}`}
              style={{
                fontFamily: "Montserrat, sans-serif",
                fontWeight: 700,
                fontSize: 33,
                color,
                marginRight: 10,
                letterSpacing: "-0.01em",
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

/**
 * Minimalist A24 / Netflix full-bleed Chapter Title Card (ZERO pill badges)
 */
const ChapterOpenerOverlay: React.FC<{
  beat: DocumentaryBeat;
  accentColor: string;
}> = ({ beat, accentColor }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  if (!beat.isChapterOpener) return null;

  const openerOpacity = interpolate(frame, [0, 8, 42, 54], [0, 1, 1, 0], {
    extrapolateRight: "clamp",
  });
  if (openerOpacity <= 0.01) return null;

  const reveal = spring({ frame, fps, config: { damping: 22, stiffness: 95 } });
  const textSlide = interpolate(reveal, [0, 1], [34, 0]);
  const sweepX = interpolate(frame, [0, 48], [-50, 130], { extrapolateRight: "clamp" });
  const titleTracking = interpolate(reveal, [0, 1], [0.06, 0.005]);

  return (
    <AbsoluteFill
      style={{
        backgroundColor: "#06080D",
        opacity: openerOpacity,
        justifyContent: "center",
        alignItems: "center",
        textAlign: "center",
        padding: "0 160px",
        zIndex: 32,
        overflow: "hidden",
      }}
    >
      {/* Warm subtle diagonal cinema light sweep */}
      <div
        style={{
          position: "absolute",
          top: "-20%",
          left: `${sweepX}%`,
          width: 460,
          height: "150%",
          transform: "rotate(18deg)",
          background: `linear-gradient(90deg, transparent 0%, ${accentColor}16 50%, transparent 100%)`,
          filter: "blur(32px)",
          pointerEvents: "none",
        }}
      />

      <div
        style={{
          fontFamily: "JetBrains Mono, monospace",
          fontSize: 20,
          letterSpacing: "0.32em",
          color: accentColor,
          marginBottom: 20,
          transform: `translateY(${textSlide}px)`,
        }}
      >
        CHAPTER {String(beat.chapterIndex).padStart(2, "0")}
        {beat.chapterEra ? `   ·   ${beat.chapterEra.toUpperCase()}` : ""}
      </div>

      <div
        style={{
          width: `${Math.round(reveal * 260)}px`,
          height: 2,
          backgroundColor: accentColor,
          marginBottom: 28,
        }}
      />

      <div
        style={{
          fontFamily: "DM Serif Display, Georgia, serif",
          fontSize: 88,
          lineHeight: 1.05,
          letterSpacing: `${titleTracking}em`,
          color: "#F8FAFC",
          maxWidth: 1420,
          transform: `translateY(${textSlide}px)`,
        }}
      >
        {beat.chapterTitle}
      </div>
    </AbsoluteFill>
  );
};

/**
 * Rolling Numeric Stat Counter for Impact Beats
 */
const AnimatedStatValue: React.FC<{ value: string; progress: number }> = ({ value, progress }) => {
  const str = String(value || "KEY FACT").trim();
  const match = str.match(/^([^0-9-]*)([0-9]+(?:\.[0-9]+)?)(.*)$/);
  if (!match) return <>{str}</>;
  const [, prefix, numStr, suffix] = match;
  const target = Number(numStr);
  if (!Number.isFinite(target) || target <= 1 || /^20\d\d$|^19\d\d$/.test(numStr)) {
    // Years like 1971 count smoothly from target-25 to target for cinema realism
    const startYear = /^19\d\d$|^20\d\d$/.test(numStr) ? Math.max(1900, target - 28) : 0;
    const current = Math.round(startYear + (target - startYear) * Math.min(1, progress));
    return <>{`${prefix}${current}${suffix}`}</>;
  }
  const hasDecimal = numStr.includes(".");
  const current = target * Math.min(1, progress);
  const formatted = hasDecimal ? current.toFixed(1) : Math.round(current).toLocaleString("en-US");
  return <>{`${prefix}${formatted}${suffix}`}</>;
};

const BeatSceneView: React.FC<{
  beat: DocumentaryBeat;
  accentColor: string;
  tone: DocumentaryTone;
  showCaptions: boolean;
}> = ({ beat, accentColor, tone, showCaptions }) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const palette = TONE_PALETTES[tone] || TONE_PALETTES.investigative;
  const enter = spring({ frame, fps, config: { damping: 22, stiffness: 105 } });
  const slideUp = interpolate(enter, [0, 1], [32, 0]);

  const effectiveLayout = beat.layout === "dossier-split" ? "paper-dossier" : beat.layout;
  const isFullBleed = effectiveLayout === "cinematic-video";

  // Smooth press highlighter sweep for paper-dossier clipping
  const highlightSweep = interpolate(frame, [16, Math.max(36, Math.floor(durationInFrames * 0.45))], [0, 100], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  // 12fps subtle paper settle angle for authentic Vox/Johnny Harris desk texture
  const steppedFrame = Math.floor(frame / 2) * 2;
  const paperDrift = Math.sin(steppedFrame * 0.03) * 0.35;

  const cleanExcerpt =
    beat.highlightText ||
    beat.bullets?.[0] ||
    String(beat.narration || "").replace(/\s+/g, " ").trim().slice(0, 150);

  return (
    <AbsoluteFill>
      <BeatBackdropSequence
        beat={beat}
        blur={!isFullBleed}
        dimOpacity={isFullBleed ? 0.24 : 0.54}
      />
      <AbsoluteFill style={{ background: palette.bgGlow }} />

      {/* LAYOUT 1: Minimalist Full-Bleed Cinema B-Roll + Razor-Thin Hairline Lower-Third (ZERO pill badges) */}
      {effectiveLayout === "cinematic-video" && (
        <div
          style={{
            position: "absolute",
            left: 88,
            bottom: showCaptions ? 148 : 72,
            maxWidth: 980,
            zIndex: 20,
            display: "flex",
            alignItems: "stretch",
            gap: 22,
            opacity: enter,
            transform: `translateY(${slideUp}px)`,
          }}
        >
          <div
            style={{
              width: 4,
              borderRadius: 2,
              backgroundColor: accentColor,
              transform: `scaleY(${enter})`,
              transformOrigin: "bottom center",
            }}
          />
          <div>
            <div
              style={{
                fontFamily: "JetBrains Mono, monospace",
                fontSize: 16,
                letterSpacing: "0.24em",
                color: accentColor,
                marginBottom: 8,
                textShadow: "0 2px 10px rgba(0,0,0,0.9)",
              }}
            >
              CH. {String(beat.chapterIndex).padStart(2, "0")} — {beat.chapterTitle.toUpperCase()}
            </div>
            {beat.onScreenTitle && (
              <div
                style={{
                  fontFamily: "DM Serif Display, Georgia, serif",
                  fontSize: 56,
                  lineHeight: 1.06,
                  color: "#FFFFFF",
                  textShadow: "0 6px 28px rgba(0,0,0,0.88)",
                }}
              >
                {beat.onScreenTitle}
              </div>
            )}
          </div>
        </div>
      )}

      {/* LAYOUT 2: Johnny Harris / Vox Archival Desk — Photo Print + Aged Cream Newspaper Clipping w/ Marker Highlight */}
      {effectiveLayout === "paper-dossier" && (
        <AbsoluteFill
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "76px 92px 132px",
            gap: 54,
            perspective: "1400px",
            zIndex: 20,
          }}
        >
          {/* Left: Physical 35mm Photo Print / Archival Film Monitor Frame */}
          <div
            style={{
              flex: "1.14",
              height: "90%",
              padding: 14,
              backgroundColor: "#F3EFE4",
              boxShadow: "0 28px 65px rgba(0,0,0,0.68)",
              transform: `translateY(${slideUp}px) rotate(${interpolate(enter, [0, 1], [-2.8, -0.9]) + paperDrift}deg)`,
              opacity: enter,
              display: "flex",
              flexDirection: "column",
            }}
          >
            <div style={{ flex: 1, overflow: "hidden", position: "relative", backgroundColor: "#0D1017" }}>
              {beat.bgVideoSrc ? (
                <Loop
                  durationInFrames={Math.max(60, Math.floor(Number(beat.bgVideoDurationFrames) || 300) - 10)}
                  layout="none"
                >
                  <OffthreadVideo
                    src={resolveAsset(beat.bgVideoSrc)}
                    startFrom={Math.max(0, Number(beat.bgVideoStartFrame) || 0)}
                    muted
                    style={{ width: "100%", height: "100%", objectFit: "cover" }}
                  />
                </Loop>
              ) : beat.bgImageSrc ? (
                <Img
                  src={resolveAsset(beat.bgImageSrc)}
                  style={{
                    width: "100%",
                    height: "100%",
                    objectFit: "cover",
                    transform: `scale(${interpolate(frame, [0, Math.max(60, durationInFrames)], [1.0, 1.08], {
                      extrapolateRight: "clamp",
                    })})`,
                  }}
                />
              ) : (
                <AbsoluteFill style={{ background: "linear-gradient(135deg, #1E2430 0%, #0C0E14 100%)" }} />
              )}
            </div>
            <div
              style={{
                paddingTop: 10,
                display: "flex",
                justifyContent: "space-between",
                fontFamily: "JetBrains Mono, monospace",
                fontSize: 14,
                letterSpacing: "0.14em",
                color: "#334155",
              }}
            >
              <span>ARCHIVE PLATE // {String(beat.chapterIndex).padStart(2, "0")}</span>
              <span>{(beat.chapterEra || "RECORD").toUpperCase()}</span>
            </div>
          </div>

          {/* Right: Aged Off-White Press Clipping with Animated Marker Highlight */}
          <div
            style={{
              flex: "0.92",
              padding: "44px 48px",
              background: "linear-gradient(165deg, #F6F1E6 0%, #EAE0CC 100%)",
              color: "#15171C",
              boxShadow: "0 26px 60px rgba(0,0,0,0.58)",
              transform: `translateY(${slideUp}px) rotate(${interpolate(enter, [0, 1], [2.4, 0.8]) - paperDrift * 0.8}deg)`,
              opacity: enter,
              borderTop: `5px solid ${accentColor}`,
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                borderBottom: "1.5px solid rgba(21,23,28,0.2)",
                paddingBottom: 12,
                marginBottom: 22,
                fontFamily: "JetBrains Mono, monospace",
                fontSize: 15,
                letterSpacing: "0.18em",
                color: "#475569",
              }}
            >
              <span>{palette.kicker}</span>
              <span>{beat.citationLabel || `CH.${String(beat.chapterIndex).padStart(2, "0")}`}</span>
            </div>

            <div
              style={{
                fontFamily: "DM Serif Display, Georgia, serif",
                fontSize: 52,
                lineHeight: 1.06,
                color: "#0F172A",
                marginBottom: 24,
              }}
            >
              {beat.pressHeadline || beat.onScreenTitle || beat.chapterTitle}
            </div>

            {beat.quoteText ? (
              <div
                style={{
                  borderLeft: `4px solid ${accentColor}`,
                  paddingLeft: 20,
                  fontFamily: "Montserrat, sans-serif",
                  fontSize: 26,
                  fontWeight: 600,
                  fontStyle: "italic",
                  lineHeight: 1.44,
                  color: "#1E293B",
                }}
              >
                “{beat.quoteText}”
              </div>
            ) : (
              <div
                style={{
                  fontFamily: "Montserrat, sans-serif",
                  fontSize: 25,
                  fontWeight: 600,
                  lineHeight: 1.5,
                  color: "#1E293B",
                }}
              >
                <span
                  style={{
                    backgroundImage: `linear-gradient(120deg, ${palette.highlightBg} 0%, ${palette.highlightBg} 100%)`,
                    backgroundRepeat: "no-repeat",
                    backgroundSize: `${highlightSweep}% 86%`,
                    backgroundPosition: "0 85%",
                    padding: "2px 6px",
                    boxDecorationBreak: "clone",
                    WebkitBoxDecorationBreak: "clone",
                  }}
                >
                  {cleanExcerpt}
                </span>
              </div>
            )}

            {Array.isArray(beat.bullets) && beat.bullets.length > 1 && (
              <div
                style={{
                  marginTop: 22,
                  paddingTop: 18,
                  borderTop: "1px dashed rgba(21,23,28,0.22)",
                  display: "flex",
                  flexDirection: "column",
                  gap: 10,
                }}
              >
                {beat.bullets.slice(1, 3).map((b, idx) => (
                  <div
                    key={idx}
                    style={{
                      fontFamily: "Montserrat, sans-serif",
                      fontSize: 20,
                      fontWeight: 600,
                      color: "#334155",
                      lineHeight: 1.38,
                    }}
                  >
                    — {b}
                  </div>
                ))}
              </div>
            )}
          </div>
        </AbsoluteFill>
      )}

      {/* LAYOUT 3: Floating Editorial Statement / Social Quote (ZERO dark card box or green pill) */}
      {effectiveLayout === "social-spotlight" && (
        <AbsoluteFill
          style={{
            justifyContent: "center",
            padding: "80px 150px 140px",
            zIndex: 20,
          }}
        >
          <div
            style={{
              maxWidth: 1320,
              opacity: enter,
              transform: `translateY(${slideUp}px)`,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 18, marginBottom: 28 }}>
              <PlatformGlyph platform={beat.social?.platform || "x"} color={accentColor} />
              <div>
                <div
                  style={{
                    fontFamily: "Montserrat, sans-serif",
                    fontWeight: 900,
                    fontSize: 34,
                    color: "#FFFFFF",
                  }}
                >
                  {beat.social?.handle || beat.onScreenTitle}
                </div>
                <div
                  style={{
                    fontFamily: "JetBrains Mono, monospace",
                    fontSize: 16,
                    letterSpacing: "0.14em",
                    color: accentColor,
                  }}
                >
                  {(beat.social?.label || "OFFICIAL CHANNEL").toUpperCase()}
                  {beat.social?.followers ? ` · ${beat.social.followers}` : ""}
                </div>
              </div>
            </div>

            <div
              style={{
                width: `${Math.round(enter * 380)}px`,
                height: 2,
                backgroundColor: accentColor,
                marginBottom: 28,
              }}
            />

            <div
              style={{
                fontFamily: "DM Serif Display, Georgia, serif",
                fontSize: 64,
                lineHeight: 1.12,
                color: "#F8FAFC",
                textShadow: "0 10px 34px rgba(0,0,0,0.8)",
                marginBottom: 22,
              }}
            >
              “{beat.social?.bio || beat.quoteText || cleanExcerpt}”
            </div>

            {beat.social?.url && (
              <div
                style={{
                  fontFamily: "JetBrains Mono, monospace",
                  fontSize: 17,
                  letterSpacing: "0.08em",
                  color: "rgba(226, 232, 240, 0.72)",
                }}
              >
                {beat.social.verifiedSource || "Verified Record"} · {beat.social.url}
              </div>
            )}
          </div>
        </AbsoluteFill>
      )}

      {/* LAYOUT 4: Smooth Horizontal Camera Dolly Chronological Timeline */}
      {effectiveLayout === "timeline-arc" && (
        <AbsoluteFill
          style={{
            justifyContent: "center",
            padding: "86px 110px 148px",
            zIndex: 20,
          }}
        >
          <div
            style={{
              fontFamily: "JetBrains Mono, monospace",
              fontSize: 18,
              letterSpacing: "0.24em",
              color: accentColor,
              marginBottom: 10,
              opacity: enter,
            }}
          >
            CHRONOLOGY // {(beat.chapterEra || beat.chapterTitle).toUpperCase()}
          </div>
          <div
            style={{
              fontFamily: "DM Serif Display, Georgia, serif",
              fontSize: 68,
              lineHeight: 1.06,
              color: "#FFFFFF",
              marginBottom: 70,
              maxWidth: 1320,
              opacity: enter,
              transform: `translateY(${slideUp}px)`,
            }}
          >
            {beat.onScreenTitle || beat.chapterTitle}
          </div>

          <div
            style={{
              position: "relative",
              paddingTop: 30,
              transform: `translateX(${interpolate(frame, [0, Math.max(60, durationInFrames)], [18, -18], {
                extrapolateRight: "clamp",
              })}px)`,
            }}
          >
            <div
              style={{
                position: "absolute",
                top: 44,
                left: 0,
                right: 0,
                height: 2,
                background: "rgba(255,255,255,0.18)",
              }}
            />
            <div
              style={{
                position: "absolute",
                top: 44,
                left: 0,
                width: `${Math.round(enter * 100)}%`,
                height: 3,
                background: accentColor,
                boxShadow: `0 0 18px ${accentColor}88`,
              }}
            />
            <div style={{ display: "flex", justifyContent: "space-between", gap: 34 }}>
              {(beat.timelineNodes?.length
                ? beat.timelineNodes
                : [
                    { year: beat.chapterEra || "ORIGIN", label: beat.chapterTitle, active: true },
                    { year: "IMPACT", label: beat.onScreenTitle || "Turning Point" },
                  ]
              )
                .slice(0, 4)
                .map((node, i) => {
                  const nodeDelay = spring({
                    frame: Math.max(0, frame - i * 6),
                    fps,
                    config: { damping: 18, stiffness: 120 },
                  });
                  return (
                    <div
                      key={i}
                      style={{
                        flex: 1,
                        paddingTop: 46,
                        position: "relative",
                        opacity: nodeDelay,
                        transform: `translateY(${interpolate(nodeDelay, [0, 1], [18, 0])}px)`,
                      }}
                    >
                      <div
                        style={{
                          position: "absolute",
                          top: 5,
                          left: 0,
                          width: 22,
                          height: 22,
                          borderRadius: "50%",
                          background: node.active ? accentColor : "#0F172A",
                          border: `3px solid ${node.active ? "#FFFFFF" : accentColor}`,
                          boxShadow: node.active ? `0 0 24px ${accentColor}` : "none",
                        }}
                      />
                      <div
                        style={{
                          fontFamily: "DM Serif Display, Georgia, serif",
                          fontSize: 42,
                          color: node.active ? accentColor : "#FFFFFF",
                          marginBottom: 8,
                        }}
                      >
                        {node.year}
                      </div>
                      <div
                        style={{
                          fontFamily: "Montserrat, sans-serif",
                          fontSize: 22,
                          fontWeight: 600,
                          lineHeight: 1.38,
                          color: "#E2E8F0",
                        }}
                      >
                        {node.label}
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>
        </AbsoluteFill>
      )}

      {/* LAYOUT 5: Volumetric Chiaroscuro Animated Counter Metric Showcase */}
      {effectiveLayout === "stat-impact" && (
        <AbsoluteFill
          style={{
            alignItems: "center",
            justifyContent: "center",
            padding: "80px 140px 140px",
            textAlign: "center",
            zIndex: 20,
          }}
        >
          <div
            style={{
              fontFamily: "JetBrains Mono, monospace",
              fontSize: 19,
              letterSpacing: "0.28em",
              color: accentColor,
              marginBottom: 20,
              opacity: enter,
            }}
          >
            {beat.chapterTitle.toUpperCase()}
          </div>
          <div
            style={{
              fontFamily: "Anton, Impact, sans-serif",
              fontSize: 172,
              lineHeight: 0.94,
              color: "#FFFFFF",
              letterSpacing: "0.02em",
              textShadow: `0 18px 65px ${accentColor}55`,
              transform: `scale(${interpolate(enter, [0, 1], [0.88, 1])})`,
              opacity: enter,
            }}
          >
            <AnimatedStatValue value={beat.statValue || beat.chapterEra || "KEY FACT"} progress={enter} />
          </div>
          <div
            style={{
              width: `${Math.round(enter * 160)}px`,
              height: 3,
              backgroundColor: accentColor,
              margin: "24px auto",
            }}
          />
          <div
            style={{
              fontFamily: "DM Serif Display, Georgia, serif",
              fontSize: 48,
              lineHeight: 1.18,
              color: "#E2E8F0",
              maxWidth: 1180,
              opacity: enter,
            }}
          >
            {beat.statLabel || beat.onScreenTitle}
          </div>
        </AbsoluteFill>
      )}

      {/* LAYOUT 6: Musician Song Feature — Spinning 12-inch Vinyl + Album Cover + Animated Waveform */}
      {effectiveLayout === "music-moment" && (
        <AbsoluteFill
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            padding: "70px 120px 136px",
            gap: 88,
            zIndex: 20,
          }}
        >
          {/* Album Sleeve + Sliding Spinning Vinyl Record */}
          <div
            style={{
              position: "relative",
              width: 590,
              height: 410,
              flexShrink: 0,
              opacity: enter,
              transform: `scale(${interpolate(enter, [0, 1], [0.92, 1])})`,
            }}
          >
            {/* Spinning Vinyl Disc */}
            <div
              style={{
                position: "absolute",
                top: 10,
                left: interpolate(enter, [0, 1], [40, 200]),
                width: 390,
                height: 390,
                borderRadius: "50%",
                background:
                  "repeating-radial-gradient(circle at center, #0C0E13 0px, #0C0E13 4px, #1B1F2A 5px, #0C0E13 6px)",
                boxShadow: "0 24px 60px rgba(0,0,0,0.85)",
                transform: `rotate(${(frame * 4.5) % 360}deg)`,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <div
                style={{
                  width: 130,
                  height: 130,
                  borderRadius: "50%",
                  backgroundColor: accentColor,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  border: "4px solid #090B10",
                }}
              >
                <div
                  style={{
                    width: 24,
                    height: 24,
                    borderRadius: "50%",
                    backgroundColor: "#090B10",
                  }}
                />
              </div>
            </div>

            {/* Album Cover Art Sleeve */}
            <div
              style={{
                position: "relative",
                width: 400,
                height: 400,
                borderRadius: 12,
                overflow: "hidden",
                boxShadow: "0 28px 65px rgba(0,0,0,0.85)",
                border: "1px solid rgba(255,255,255,0.16)",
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
                    background: `radial-gradient(circle at 30% 30%, ${accentColor}88 0%, #0F172A 80%)`,
                    alignItems: "center",
                    justifyContent: "center",
                    fontFamily: "Anton, sans-serif",
                    fontSize: 64,
                    color: "#FFFFFF",
                  }}
                >
                  SOUND
                </AbsoluteFill>
              )}
            </div>
          </div>

          {/* Editorial Track Title + Animated Spectrum Bars */}
          <div style={{ flex: 1, opacity: enter, transform: `translateY(${slideUp}px)` }}>
            <div
              style={{
                fontFamily: "JetBrains Mono, monospace",
                fontSize: 17,
                letterSpacing: "0.28em",
                color: accentColor,
                marginBottom: 14,
              }}
            >
              FEATURED RECORD
              {beat.musicSnippet?.releaseYear ? `  ·  ${beat.musicSnippet.releaseYear}` : ""}
            </div>
            <div
              style={{
                fontFamily: "DM Serif Display, Georgia, serif",
                fontSize: 68,
                lineHeight: 1.05,
                color: "#FFFFFF",
                marginBottom: 12,
              }}
            >
              {beat.musicSnippet?.trackName || beat.onScreenTitle || beat.chapterTitle}
            </div>
            <div
              style={{
                fontFamily: "Montserrat, sans-serif",
                fontSize: 28,
                fontWeight: 600,
                color: "#CBD5E1",
                marginBottom: 34,
              }}
            >
              {beat.musicSnippet?.artistName || "Original Broadcast Audio"}
            </div>

            {/* Live animated audio waveform bars */}
            <div style={{ display: "flex", alignItems: "flex-end", gap: 8, height: 64 }}>
              {Array.from({ length: 20 }).map((_, bi) => {
                const wave =
                  0.24 +
                  0.76 *
                    Math.abs(Math.sin(frame * 0.22 + bi * 0.65) * Math.cos(frame * 0.09 + bi * 0.35));
                return (
                  <div
                    key={bi}
                    style={{
                      width: 10,
                      height: Math.round(14 + wave * 50),
                      borderRadius: 5,
                      backgroundColor: bi % 3 === 0 ? accentColor : "rgba(248, 250, 252, 0.85)",
                    }}
                  />
                );
              })}
            </div>
          </div>
        </AbsoluteFill>
      )}

      {showCaptions && <BeatCaptions captions={beat.captions} accentColor={accentColor} />}
      <ChapterOpenerOverlay beat={beat} accentColor={accentColor} />
    </AbsoluteFill>
  );
};

/**
 * 10-Second Closing Archive Credits + YouTube End-Screen–Safe Animated Subscribe Outro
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

  // Phase 1 (0..92): Clean rolling archival credits
  const creditsOpacity = interpolate(frame, [0, 12, 74, 94], [0, 1, 1, 0], {
    extrapolateRight: "clamp",
  });

  // Phase 2 (86..300): Cinematic Subscribe & End-Screen Safe Card
  const outroOpacity = interpolate(frame, [86, 108], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const outroScale = spring({
    frame: Math.max(0, frame - 88),
    fps,
    config: { damping: 20, stiffness: 95 },
  });

  // Animated Subscribe click at frame 152 (local to outro sequence)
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
    <AbsoluteFill style={{ backgroundColor: "#06080D", overflow: "hidden" }}>
      {/* Audio chime synced directly to the Subscribe button click */}
      <Sequence from={clickFrame - 2} durationInFrames={45}>
        <Audio src={staticFile("audio/bell-chime.mp3")} volume={0.42} />
      </Sequence>

      <AbsoluteFill
        style={{
          background: `radial-gradient(ellipse at 50% 42%, ${accentColor}1E 0%, #070A12 62%, #040509 100%)`,
        }}
      />

      {/* Phase 1: Minimalist Archival Citations */}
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
                fontFamily: "JetBrains Mono, monospace",
                fontSize: 18,
                letterSpacing: "0.26em",
                color: accentColor,
                marginBottom: 12,
              }}
            >
              ARCHIVE &amp; SOURCES
            </div>
            <div
              style={{
                fontFamily: "DM Serif Display, Georgia, serif",
                fontSize: 54,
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
                      fontFamily: "Montserrat, sans-serif",
                      fontSize: 20,
                      color: "#E2E8F0",
                    }}
                  >
                    <span style={{ color: accentColor, fontWeight: 800 }}>[{src.id}]</span>{" "}
                    <span style={{ fontWeight: 700 }}>{src.publisher}:</span> {src.title}
                  </div>
                ))}
              </div>
              {verifiedSocials?.length > 0 && (
                <div style={{ width: 460, display: "flex", flexDirection: "column", gap: 10 }}>
                  {verifiedSocials.slice(0, 4).map((soc, i) => (
                    <div
                      key={i}
                      style={{
                        fontFamily: "JetBrains Mono, monospace",
                        fontSize: 18,
                        color: "#CBD5E1",
                        borderBottom: "1px solid rgba(255,255,255,0.08)",
                        paddingBottom: 8,
                      }}
                    >
                      <span style={{ color: accentColor }}>{soc.label}:</span> {soc.handle}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
          <div
            style={{
              fontFamily: "JetBrains Mono, monospace",
              fontSize: 16,
              letterSpacing: "0.18em",
              color: "#64748B",
            }}
          >
            FULL LINKS &amp; TIMESTAMPS IN DESCRIPTION BELOW
          </div>
        </AbsoluteFill>
      )}

      {/* Phase 2: Clean YouTube End-Screen–Safe Subscribe Outro */}
      {outroOpacity > 0.01 && (
        <AbsoluteFill
          style={{
            opacity: outroOpacity,
            padding: "66px 92px 84px",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          {/* Header Wordmark */}
          <div
            style={{
              textAlign: "center",
              transform: `translateY(${interpolate(outroScale, [0, 1], [20, 0])}px)`,
            }}
          >
            <div
              style={{
                fontFamily: "JetBrains Mono, monospace",
                fontSize: 17,
                letterSpacing: "0.32em",
                color: accentColor,
                marginBottom: 10,
              }}
            >
              THANKS FOR WATCHING · {brandHandle.toUpperCase()}
            </div>
            <div
              style={{
                fontFamily: "DM Serif Display, Georgia, serif",
                fontSize: 64,
                lineHeight: 1.04,
                color: "#FFFFFF",
              }}
            >
              Enjoyed the story? Join {brandName}.
            </div>
          </div>

          {/* Left & Right YouTube End-Screen Safe Containers */}
          <div
            style={{
              width: "100%",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              padding: "0 20px",
            }}
          >
            {/* Left 16:9 End-Screen Video Slot */}
            <div
              style={{
                width: 470,
                height: 264,
                borderRadius: 16,
                border: "1.5px dashed rgba(255,255,255,0.28)",
                background: "rgba(255,255,255,0.02)",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                gap: 10,
              }}
            >
              <span
                style={{
                  fontFamily: "JetBrains Mono, monospace",
                  fontSize: 16,
                  letterSpacing: "0.24em",
                  color: accentColor,
                }}
              >
                UP NEXT
              </span>
              <span
                style={{
                  fontFamily: "Montserrat, sans-serif",
                  fontWeight: 700,
                  fontSize: 22,
                  color: "rgba(248,250,252,0.7)",
                }}
              >
                Recommended Documentary
              </span>
            </div>

            {/* Right Circular YouTube Subscribe Avatar Slot */}
            <div
              style={{
                width: 280,
                height: 280,
                borderRadius: "50%",
                border: `2px solid ${accentColor}88`,
                background: "rgba(255,255,255,0.03)",
                boxShadow: `0 0 60px ${accentColor}28`,
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                gap: 6,
              }}
            >
              <div
                style={{
                  fontFamily: "DM Serif Display, Georgia, serif",
                  fontSize: 64,
                  color: "#FFFFFF",
                  lineHeight: 1,
                }}
              >
                {brandName}
              </div>
              <div
                style={{
                  fontFamily: "JetBrains Mono, monospace",
                  fontSize: 16,
                  color: accentColor,
                  letterSpacing: "0.14em",
                }}
              >
                {brandHandle}
              </div>
            </div>
          </div>

          {/* Center-Bottom Animated Subscribe CTA + Ringing Bell */}
          <div style={{ position: "relative", display: "flex", alignItems: "center", gap: 22 }}>
            {/* Concentric ripple burst on click */}
            {isClicked && ringBurst < 1 && (
              <div
                style={{
                  position: "absolute",
                  inset: -16,
                  borderRadius: 999,
                  border: `3px solid ${accentColor}`,
                  transform: `scale(${1 + ringBurst * 0.45})`,
                  opacity: 1 - ringBurst,
                  pointerEvents: "none",
                }}
              />
            )}

            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 16,
                padding: "18px 44px",
                borderRadius: 999,
                backgroundColor: isClicked ? "#1E293B" : "#EF4444",
                border: isClicked ? "2px solid rgba(255,255,255,0.28)" : "2px solid #FCA5A5",
                boxShadow: isClicked
                  ? "0 16px 40px rgba(0,0,0,0.65)"
                  : "0 16px 46px rgba(239,68,68,0.45)",
                transform: `scale(${btnSquish})`,
              }}
            >
              <span
                style={{
                  fontFamily: "Montserrat, sans-serif",
                  fontWeight: 900,
                  fontSize: 28,
                  letterSpacing: "0.08em",
                  color: "#FFFFFF",
                }}
              >
                {isClicked ? "SUBSCRIBED  ✓" : "SUBSCRIBE"}
              </span>
            </div>

            {/* Animated Notification Bell */}
            <div
              style={{
                width: 66,
                height: 66,
                borderRadius: "50%",
                backgroundColor: isClicked ? accentColor : "rgba(255,255,255,0.08)",
                border: "1.5px solid rgba(255,255,255,0.22)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                transform: `rotate(${bellTilt}deg) scale(${isClicked ? 1.08 : 1})`,
              }}
            >
              <svg width="32" height="32" viewBox="0 0 24 24" fill="none">
                <path
                  d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"
                  stroke={isClicked ? "#080A0F" : "#FFFFFF"}
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <path
                  d="M13.73 21a2 2 0 0 1-3.46 0"
                  stroke={isClicked ? "#080A0F" : "#FFFFFF"}
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </div>

            {/* Gliding Pointer Cursor */}
            {cursorOpacity > 0.01 && (
              <div
                style={{
                  position: "absolute",
                  left: "34%",
                  top: "52%",
                  opacity: cursorOpacity,
                  transform: `translate(${cursorX}px, ${cursorY}px)`,
                  pointerEvents: "none",
                  filter: "drop-shadow(0 6px 12px rgba(0,0,0,0.85))",
                }}
              >
                <svg width="42" height="42" viewBox="0 0 24 24" fill="#FFFFFF">
                  <path
                    d="M5 3l14 9-6.5 1.8L16 20l-2.8 1.2-3.5-6.2L5 19V3z"
                    stroke="#090B10"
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
  tone = "investigative",
  accentColor,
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
  const activeAccent = accentColor || TONE_PALETTES[tone]?.accent || "#EF4444";

  // Smooth auto-ducking: quieter during narration, gently swells on Subscribe Outro, fades cleanly out
  const endCardStart = Math.max(0, durationInFrames - CREDITS_FRAMES);
  const fadeOutStart = Math.max(endCardStart + 40, durationInFrames - 36);
  const bgMusicVolume = interpolate(
    frame,
    [0, 24, Math.max(25, endCardStart - 15), Math.max(26, endCardStart), fadeOutStart, Math.max(fadeOutStart + 1, durationInFrames)],
    [musicBaseVolume * 1.45, musicBaseVolume, musicBaseVolume, musicBaseVolume * 1.65, musicBaseVolume * 1.4, 0],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
  );

  return (
    <AbsoluteFill style={{ backgroundColor: "#06080D", color: "#FFFFFF" }}>
      {musicSrc && <Audio src={resolveAsset(musicSrc)} volume={bgMusicVolume} loop />}

      <TransitionSeries>
        {beats.map((beat, idx) => {
          const beatFrames = Math.max(45, Number(beat.durationInFrames) || 120);
          const sfxFile =
            beat.sfx && beat.sfx !== "none"
              ? SFX_MAP[beat.sfx]
              : beat.isChapterOpener
                ? SFX_MAP.boom
                : beat.layout === "paper-dossier" || beat.layout === "dossier-split"
                  ? SFX_MAP.paper
                  : undefined;

          return (
            <React.Fragment key={beat.id || idx}>
              <TransitionSeries.Sequence durationInFrames={beatFrames}>
                <BeatSceneView
                  beat={beat}
                  accentColor={activeAccent}
                  tone={tone}
                  showCaptions={showCaptions}
                />
                {beat.audioSrc && <Audio src={resolveAsset(beat.audioSrc)} volume={1.0} />}
                {beat.musicSnippet?.audioSrc && (
                  <Audio src={resolveAsset(beat.musicSnippet.audioSrc)} volume={0.34} />
                )}
                {sfxFile && (
                  <Sequence from={0} durationInFrames={36}>
                    <Audio src={staticFile(sfxFile)} volume={0.16} />
                  </Sequence>
                )}
              </TransitionSeries.Sequence>

              <TransitionSeries.Transition
                presentation={
                  (idx % 3 === 0
                    ? fade()
                    : idx % 3 === 1
                      ? slide({ direction: "from-right" })
                      : wipe({ direction: "from-left" })) as ReturnType<typeof fade>
                }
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
            accentColor={activeAccent}
            verifiedSocials={verifiedSocials}
            bibliography={bibliography}
          />
        </TransitionSeries.Sequence>
      </TransitionSeries>

      <CinemaAtmosphereOverlay accentColor={activeAccent} />

      {/* Minimal 2px bottom progress hairline */}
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
            backgroundColor: activeAccent,
          }}
        />
      </div>
    </AbsoluteFill>
  );
};
