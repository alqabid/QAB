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
import type {
  CaptionPage,
  NewsBeat,
  NewsSubject,
  StoryboardMotion,
  StoryboardTransition,
  WorldNewsCategory,
  WorldNewsJobProps,
} from "./types";

const SFX_FILE_MAP = {
  whoosh: "audio/whoosh.mp3",
  boom: "audio/vine-boom.mp3",
  pop: "audio/pop-ding.mp3",
  scratch: "audio/record-scratch.mp3",
} as const;

const EDITORIAL_PAPER = "#F6F3EC";
const EDITORIAL_CALLOUT_PAPER = "#FAF7F0";
const EDITORIAL_INK = "#111318";
const STUDIO_CANVAS = "#0B0D12";

const CATEGORY_THEME: Record<
  WorldNewsCategory,
  {
    label: string;
    primary: string;
    accent: string;
    paperTint: string;
    gradient: string;
  }
> = {
  world: {
    label: "WORLD",
    primary: "#D93829",
    accent: "#F5C842",
    paperTint: EDITORIAL_PAPER,
    gradient:
      "radial-gradient(circle at 50% 28%, #2E1316 0%, #12151E 56%, #0B0D12 100%)",
  },
  sports: {
    label: "SPORTS",
    primary: "#0D9468",
    accent: "#F5C842",
    paperTint: EDITORIAL_PAPER,
    gradient:
      "radial-gradient(circle at 50% 28%, #0C2A21 0%, #101720 58%, #0B0D12 100%)",
  },
  entertainment: {
    label: "ENTERTAINMENT",
    primary: "#C8347A",
    accent: "#F5C842",
    paperTint: EDITORIAL_PAPER,
    gradient:
      "radial-gradient(circle at 50% 28%, #2E1328 0%, #141422 58%, #0B0D12 100%)",
  },
  politics: {
    label: "POLITICS",
    primary: "#1D56B8",
    accent: "#F5C842",
    paperTint: EDITORIAL_PAPER,
    gradient:
      "radial-gradient(circle at 50% 28%, #122444 0%, #111622 58%, #0B0D12 100%)",
  },
  tech: {
    label: "TECH & VIRAL",
    primary: "#6D42D8",
    accent: "#38BDF8",
    paperTint: EDITORIAL_PAPER,
    gradient:
      "radial-gradient(circle at 50% 28%, #221742 0%, #121622 58%, #0B0D12 100%)",
  },
};

function isBrightColor(hex?: string): boolean {
  const clean = String(hex || "").replace("#", "").trim();
  if (!/^[0-9a-f]{6}$/i.test(clean)) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return (r * 299 + g * 587 + b * 114) / 1000 > 155;
}

function resolveMedia(src?: string): string | undefined {
  if (!src) return undefined;
  return src.startsWith("http") || src.startsWith("data:") ? src : staticFile(src);
}

export function getNewsTransitionFrames(
  beat: NewsBeat,
  nextBeat?: NewsBeat
): number {
  if (!nextBeat || beat.transition === "none") return 0;
  const maxAllowed = Math.floor(
    Math.min(beat.durationInFrames || 90, nextBeat.durationInFrames || 90) * 0.25
  );
  const target = Math.max(6, Math.round(beat.transitionFrames || 10));
  return Math.max(0, Math.min(16, maxAllowed, target));
}

export function computeNewsTotalFrames(beats: NewsBeat[] = []): number {
  if (!beats.length) return 90;
  let total = 0;
  let overlap = 0;
  for (let i = 0; i < beats.length; i++) {
    const dur = Math.max(42, Math.round(beats[i].durationInFrames || 90));
    total += dur;
    if (i < beats.length - 1) {
      overlap += getNewsTransitionFrames(beats[i], beats[i + 1]);
    }
  }
  return Math.max(42, total - overlap);
}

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
      return `scale(1.1) translateX(${interpolate(progress, [0, 1], [26, -26]).toFixed(1)}px)`;
    case "pan-right":
      return `scale(1.1) translateX(${interpolate(progress, [0, 1], [-26, 26]).toFixed(1)}px)`;
    case "dramatic-push":
      return `scale(${interpolate(progress, [0, 1], [1.02, 1.16]).toFixed(4)})`;
    case "bounce-talk":
    case "zoom-in":
    default:
      return `scale(${interpolate(progress, [0, 1], [1.02, 1.1]).toFixed(4)})`;
  }
}

const NewsCaptionsOverlay: React.FC<{
  pages: CaptionPage[];
  frame: number;
  fps: number;
  primaryColor: string;
  accentColor: string;
}> = ({ pages, frame, fps, primaryColor, accentColor }) => {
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
        top: 1265,
        left: 60,
        right: 60,
        display: "flex",
        justifyContent: "center",
        alignItems: "center",
        zIndex: 28,
        pointerEvents: "none",
        transform: `scale(${interpolate(pop, [0, 1], [0.93, 1]).toFixed(4)})`,
      }}
    >
      <div
        style={{
          display: "inline-flex",
          flexWrap: "wrap",
          justifyContent: "center",
          alignItems: "center",
          gap: "8px 14px",
          maxWidth: 940,
          textAlign: "center",
        }}
      >
        {activePage.words.map((w, idx) => {
          const isActive = currentMs >= w.startMs && currentMs <= w.endMs;
          const isCrimson = w.emphasis === "crimson";
          const isVolt = w.emphasis === "volt";
          const isHighlighted = isActive || isCrimson || isVolt;

          if (isHighlighted) {
            const bgColor = isCrimson ? primaryColor : accentColor;
            const fgColor = isCrimson ? "#FFFFFF" : "#0D0F14";
            return (
              <span
                key={`${w.startMs}-${idx}`}
                style={{
                  display: "inline-block",
                  fontFamily: "'Montserrat', 'Inter', Arial, sans-serif",
                  fontWeight: 900,
                  fontSize: 54,
                  lineHeight: 1.08,
                  letterSpacing: "-0.015em",
                  textTransform: "uppercase",
                  padding: "4px 14px 5px",
                  borderRadius: 4,
                  backgroundColor: bgColor,
                  color: fgColor,
                  transform: isActive
                    ? "skewX(-5deg) scale(1.06)"
                    : "skewX(-4deg) scale(1.0)",
                  boxShadow: "0 8px 22px rgba(0, 0, 0, 0.55)",
                }}
              >
                {w.text}
              </span>
            );
          }

          return (
            <span
              key={`${w.startMs}-${idx}`}
              style={{
                display: "inline-block",
                fontFamily: "'Montserrat', 'Inter', Arial, sans-serif",
                fontWeight: 900,
                fontSize: 54,
                lineHeight: 1.12,
                letterSpacing: "-0.015em",
                textTransform: "uppercase",
                color: "#FAF8F3",
                WebkitTextStroke: "10px rgba(10, 12, 18, 0.96)",
                paintOrder: "stroke fill",
                textShadow: "0 6px 18px rgba(0, 0, 0, 0.85)",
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

const SubjectPortraitCard: React.FC<{
  subject: NewsSubject;
  width: number;
  height: number;
  accent: string;
  delayFrames: number;
  tiltDeg?: number;
  indexLabel?: string;
  compact?: boolean;
}> = ({
  subject,
  width,
  height,
  accent,
  delayFrames,
  tiltDeg = 0,
  indexLabel = "IN FOCUS",
  compact = false,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const enter = spring({
    frame: Math.max(0, frame - delayFrames),
    fps,
    config: { damping: 16, stiffness: 220, mass: 0.72 },
  });
  const src = resolveMedia(subject.imageSrc);
  const rim = subject.accentColor || accent;
  const floatY = compact ? 0 : Math.sin(frame * 0.05 + delayFrames) * 3.5;
  const initials = String(subject.name || "?")
    .split(/\s+/)
    .slice(0, 2)
    .map((x) => x.charAt(0).toUpperCase())
    .join("");

  const framePad = compact ? 8 : 12;
  const nameplateHeight = compact ? 82 : width > 480 ? 112 : 98;

  return (
    <div
      style={{
        width,
        height,
        borderRadius: 4,
        padding: `${framePad}px ${framePad}px 0 ${framePad}px`,
        backgroundColor: EDITORIAL_PAPER,
        boxShadow: "0 24px 54px rgba(0, 0, 0, 0.72), 0 2px 0 rgba(255,255,255,0.4) inset",
        display: "flex",
        flexDirection: "column",
        boxSizing: "border-box",
        transform: `rotate(${tiltDeg}deg) translateY(${(
          interpolate(enter, [0, 1], [26, 0]) + floatY
        ).toFixed(1)}px) scale(${interpolate(enter, [0, 1], [0.92, 1]).toFixed(4)})`,
        opacity: interpolate(enter, [0, 1], [0, 1]),
      }}
    >
      {/* Archival Photo Inset */}
      <div
        style={{
          flex: 1,
          minHeight: 0,
          position: "relative",
          overflow: "hidden",
          borderRadius: 2,
          backgroundColor: "#141821",
        }}
      >
        {src ? (
          <Img
            src={src}
            style={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
              objectPosition: "50% 18%",
              filter: "contrast(1.04) saturate(1.03)",
              transform: `scale(${interpolate(frame, [0, 180], [1.0, 1.05], {
                extrapolateRight: "clamp",
              }).toFixed(4)})`,
            }}
          />
        ) : (
          <div
            style={{
              width: "100%",
              height: "100%",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              background: `linear-gradient(155deg, ${rim}30 0%, #151922 72%)`,
            }}
          >
            <div
              style={{
                width: compact ? 88 : 132,
                height: compact ? 88 : 132,
                borderRadius: "50%",
                backgroundColor: rim,
                color: "#FFFFFF",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontFamily: "'Anton', 'Archivo Black', sans-serif",
                fontSize: compact ? 40 : 58,
                letterSpacing: "0.04em",
              }}
            >
              {initials || "?"}
            </div>
          </div>
        )}

        {/* Flush Top-Left Editorial Index Tab */}
        <div
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            backgroundColor: rim,
            color: isBrightColor(rim) ? EDITORIAL_INK : "#FFFFFF",
            padding: compact ? "4px 10px" : "5px 12px",
            fontFamily: "'JetBrains Mono', monospace",
            fontWeight: 700,
            fontSize: compact ? 11 : 13,
            letterSpacing: "0.10em",
            textTransform: "uppercase",
          }}
        >
          {indexLabel}
        </div>
      </div>

      {/* Archival Paper Nameplate */}
      <div
        style={{
          height: nameplateHeight,
          padding: compact ? "8px 4px 10px" : "10px 6px 12px",
          display: "flex",
          alignItems: "center",
          gap: compact ? 10 : 12,
          boxSizing: "border-box",
        }}
      >
        <div
          style={{
            width: compact ? 5 : 6,
            height: "78%",
            backgroundColor: rim,
            flexShrink: 0,
          }}
        />
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            justifyContent: "center",
            minWidth: 0,
            gap: 2,
          }}
        >
          <div
            style={{
              fontFamily: "'Anton', 'Archivo Black', sans-serif",
              fontSize: compact ? 25 : width > 480 ? 37 : 30,
              color: EDITORIAL_INK,
              letterSpacing: "0.02em",
              textTransform: "uppercase",
              lineHeight: 1.0,
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
            }}
          >
            {subject.name}
          </div>
          {subject.role ? (
            <div
              style={{
                fontFamily: "'JetBrains Mono', monospace",
                fontWeight: 700,
                fontSize: compact ? 12 : width > 480 ? 16 : 14,
                color: "#4B5563",
                letterSpacing: "0.06em",
                textTransform: "uppercase",
                lineHeight: 1.15,
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis",
              }}
            >
              {subject.role}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
};

const NewsBeatView: React.FC<{
  beat: NewsBeat;
  beatIndex: number;
  headline: string;
  category: WorldNewsCategory;
  sourceName: string;
}> = ({ beat, beatIndex, headline, category, sourceName }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const dur = Math.max(42, Math.round(beat.durationInFrames || 90));
  const theme = CATEGORY_THEME[category] || CATEGORY_THEME.world;
  const bgSrc = resolveMedia(beat.bgImageSrc);
  const videoSrc = resolveMedia(beat.bgVideoSrc);
  const audioSrc = resolveMedia(beat.audioSrc);
  const bgTransform = computeCameraTransform(beat.motion, frame, dur);

  const statSpring = spring({
    frame: Math.max(0, frame - 5),
    fps,
    config: { damping: 16, stiffness: 230, mass: 0.7 },
  });

  const subjects = (beat.subjects || []).slice(0, 2);
  const hasVideo = Boolean(videoSrc);
  const fallbackCaptions: CaptionPage[] = beat.captions?.length
    ? beat.captions
    : [
        {
          startMs: 0,
          endMs: Math.round((dur / fps) * 1000),
          words: String(beat.text || "")
            .trim()
            .split(/\s+/)
            .filter(Boolean)
            .slice(0, 6)
            .map((t, i, arr) => {
              const totalMs = (dur / fps) * 1000;
              const slot = totalMs / Math.max(1, arr.length);
              return {
                text: t.toUpperCase(),
                startMs: Math.round(i * slot),
                endMs: Math.round((i + 1) * slot),
                emphasis: i === arr.length - 1 ? "volt" : "normal",
              };
            }),
        },
      ];

  return (
    <AbsoluteFill style={{ backgroundColor: STUDIO_CANVAS, overflow: "hidden" }}>
      {/* Full-Bleed Animated Footage OR Editorial Studio Backdrop */}
      <AbsoluteFill style={{ transform: bgTransform }}>
        {videoSrc ? (
          <OffthreadVideo
            src={videoSrc}
            startFrom={Math.max(0, Math.round(beat.bgVideoStartFrame || 0))}
            muted
            style={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
            }}
          />
        ) : bgSrc ? (
          <Img
            src={bgSrc}
            style={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
              filter:
                subjects.length > 0
                  ? "brightness(0.46) contrast(1.06) saturate(1.05)"
                  : "brightness(0.56) contrast(1.05)",
            }}
          />
        ) : (
          <AbsoluteFill style={{ background: theme.gradient }}>
            <AbsoluteFill
              style={{
                backgroundImage:
                  "linear-gradient(rgba(246,243,236,0.03) 1px, transparent 1px), linear-gradient(90deg, rgba(246,243,236,0.03) 1px, transparent 1px)",
                backgroundSize: "68px 68px",
              }}
            />
          </AbsoluteFill>
        )}
      </AbsoluteFill>

      {/* Atmospheric Broadcast Scrim & Edge Vignette */}
      <AbsoluteFill
        style={{
          background: hasVideo
            ? "linear-gradient(180deg, rgba(11,13,18,0.84) 0%, rgba(11,13,18,0.08) 23%, rgba(11,13,18,0.08) 59%, rgba(11,13,18,0.94) 100%)"
            : "linear-gradient(180deg, rgba(11,13,18,0.78) 0%, rgba(11,13,18,0.12) 26%, rgba(11,13,18,0.22) 62%, rgba(11,13,18,0.94) 100%)",
          boxShadow: "inset 0 0 110px rgba(0, 0, 0, 0.55)",
          pointerEvents: "none",
        }}
      />

      {/* Minimal Editorial Footage Credit Slate */}
      {hasVideo && beat.videoCredit ? (
        <div
          style={{
            position: "absolute",
            top: 170,
            left: 48,
            zIndex: 25,
            borderLeft: `3px solid ${theme.accent}`,
            paddingLeft: 10,
            fontFamily: "'JetBrains Mono', monospace",
            fontWeight: 700,
            fontSize: 15,
            letterSpacing: "0.08em",
            textTransform: "uppercase",
            color: "rgba(246, 243, 236, 0.86)",
            textShadow: "0 2px 10px rgba(0, 0, 0, 0.85)",
          }}
        >
          FOOTAGE · {beat.videoCredit}
        </div>
      ) : null}

      {/* Named Subject Portrait Layer: Archival Newsprint Photo-Print Cutouts */}
      {hasVideo ? (
        subjects.length >= 2 ? (
          <div
            style={{
              position: "absolute",
              top: 224,
              left: 48,
              right: 48,
              display: "flex",
              justifyContent: "center",
              gap: 24,
              zIndex: 18,
            }}
          >
            <SubjectPortraitCard
              subject={subjects[0]}
              width={318}
              height={386}
              accent={theme.primary}
              delayFrames={0}
              tiltDeg={-1.8}
              indexLabel="01 · KEY FIGURE"
              compact
            />
            <SubjectPortraitCard
              subject={subjects[1]}
              width={318}
              height={386}
              accent={theme.primary}
              delayFrames={4}
              tiltDeg={1.6}
              indexLabel="02 · KEY FIGURE"
              compact
            />
          </div>
        ) : subjects.length === 1 ? (
          <div
            style={{
              position: "absolute",
              top: 224,
              right: 52,
              zIndex: 18,
            }}
          >
            <SubjectPortraitCard
              subject={subjects[0]}
              width={344}
              height={418}
              accent={theme.primary}
              delayFrames={0}
              tiltDeg={-1.3}
              indexLabel="IN FOCUS"
              compact
            />
          </div>
        ) : null
      ) : (
        <div
          style={{
            position: "absolute",
            top: 235,
            left: 52,
            right: 52,
            height: 790,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 28,
            zIndex: 15,
          }}
        >
          {subjects.length >= 2 ? (
            <>
              <SubjectPortraitCard
                subject={subjects[0]}
                width={444}
                height={590}
                accent={theme.primary}
                delayFrames={0}
                tiltDeg={-1.8}
                indexLabel="01 · FEATURED"
              />
              <SubjectPortraitCard
                subject={subjects[1]}
                width={444}
                height={590}
                accent={theme.primary}
                delayFrames={5}
                tiltDeg={1.6}
                indexLabel="02 · FEATURED"
              />
            </>
          ) : subjects.length === 1 ? (
            <SubjectPortraitCard
              subject={subjects[0]}
              width={576}
              height={700}
              accent={theme.primary}
              delayFrames={0}
              tiltDeg={-1.1}
              indexLabel="LEAD SUBJECT"
            />
          ) : (
            <div
              style={{
                width: "100%",
                maxWidth: 910,
                padding: "36px 40px 44px",
                borderRadius: 4,
                backgroundColor: EDITORIAL_PAPER,
                boxShadow: "0 28px 66px rgba(0, 0, 0, 0.68)",
              }}
            >
              <div
                style={{
                  borderTop: `6px solid ${EDITORIAL_INK}`,
                  borderBottom: `1px solid ${EDITORIAL_INK}`,
                  height: 5,
                  marginBottom: 22,
                }}
              />
              <div
                style={{
                  fontFamily: "'JetBrains Mono', monospace",
                  fontWeight: 700,
                  fontSize: 18,
                  color: theme.primary,
                  textTransform: "uppercase",
                  letterSpacing: "0.10em",
                  marginBottom: 14,
                }}
              >
                {beat.lowerThird || `${theme.label} · ${sourceName || "DISPATCH"}`}
              </div>
              <div
                style={{
                  fontFamily: "'DM Serif Display', Georgia, serif",
                  fontWeight: 400,
                  fontSize: 56,
                  lineHeight: 1.1,
                  color: EDITORIAL_INK,
                  letterSpacing: "-0.01em",
                }}
              >
                {headline}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Editorial Paper-Strip Key Fact Callout */}
      {beat.highlightStat || beat.lowerThird ? (
        <div
          style={{
            position: "absolute",
            top: 1095,
            left: 56,
            right: 56,
            display: "flex",
            justifyContent: "center",
            zIndex: 24,
            transform: `translateY(${interpolate(statSpring, [0, 1], [14, 0]).toFixed(1)}px) scale(${interpolate(statSpring, [0, 1], [0.94, 1]).toFixed(4)})`,
            opacity: interpolate(statSpring, [0, 1], [0, 1]),
          }}
        >
          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 16,
              padding: "13px 26px",
              borderRadius: 3,
              backgroundColor: EDITORIAL_CALLOUT_PAPER,
              borderLeft: `8px solid ${theme.primary}`,
              boxShadow: "0 16px 38px rgba(0, 0, 0, 0.58)",
              maxWidth: 930,
            }}
          >
            <span
              style={{
                fontFamily: "'JetBrains Mono', monospace",
                fontWeight: 700,
                fontSize: 14,
                color: theme.primary,
                letterSpacing: "0.10em",
                textTransform: "uppercase",
                flexShrink: 0,
              }}
            >
              KEY FACT
            </span>
            <span
              style={{
                width: 1,
                height: 22,
                backgroundColor: "rgba(17, 19, 24, 0.22)",
                flexShrink: 0,
              }}
            />
            <span
              style={{
                fontFamily: "'Montserrat', 'Inter', sans-serif",
                fontWeight: 900,
                fontSize: 26,
                lineHeight: 1.18,
                color: EDITORIAL_INK,
                letterSpacing: "-0.01em",
              }}
            >
              {beat.highlightStat || beat.lowerThird}
            </span>
          </div>
        </div>
      ) : null}

      {/* Human-Edited Kinetic Highlighter Captions */}
      <NewsCaptionsOverlay
        pages={fallbackCaptions}
        frame={frame}
        fps={fps}
        primaryColor={theme.primary}
        accentColor={theme.accent}
      />

      {/* Synchronized Anchor Narration Audio */}
      {audioSrc ? <Audio src={audioSrc} volume={1.0} /> : null}

      {/* Transition / Impact SFX */}
      {beat.sfx && beat.sfx !== "none" ? (
        <Sequence from={1} durationInFrames={22}>
          <Audio
            src={staticFile(SFX_FILE_MAP[beat.sfx] || SFX_FILE_MAP.whoosh)}
            volume={beatIndex === 0 ? 0.28 : 0.2}
          />
        </Sequence>
      ) : null}
    </AbsoluteFill>
  );
};

function renderNewsTransitionEl(
  type: StoryboardTransition | undefined,
  beatIndex: number,
  width: number,
  height: number,
  durationInFrames: number
) {
  const dir = beatIndex % 2 === 0 ? "from-right" : "from-left";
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

export const QabNewsShort: React.FC<WorldNewsJobProps> = ({
  category = "world",
  headline = "Breaking Global News",
  kicker = "BREAKING",
  sourceName = "QAB News Desk",
  tickerText,
  brandHandle = "@qabid1",
  beats = [],
  musicSrc,
  musicBaseVolume = 0.08,
  durationInFrames,
}) => {
  loadBrandFonts();
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const theme = CATEGORY_THEME[category] || CATEGORY_THEME.world;
  const resolvedMusicSrc = resolveMedia(musicSrc);
  const totalFrames = durationInFrames || computeNewsTotalFrames(beats);
  const progressPct = Math.min(100, Math.max(2, (frame / Math.max(1, totalFrames)) * 100));
  const dotOpacity = 0.4 + 0.6 * Math.abs(Math.sin(frame * 0.18));

  const scrollLine =
    tickerText ||
    `${kicker} · ${headline.toUpperCase()} · ${sourceName.toUpperCase()} · ${brandHandle} · `;
  const tickerLoop = `${scrollLine}   //   ${scrollLine}   //   ${scrollLine}`;
  const tickerX = -(frame * 3.8) % 1400;

  return (
    <AbsoluteFill style={{ backgroundColor: STUDIO_CANVAS }}>
      <TransitionSeries>
        {beats.map((beat, idx) => {
          const nextBeat = beats[idx + 1];
          const tFrames = getNewsTransitionFrames(beat, nextBeat);
          return (
            <React.Fragment key={beat.id || `beat-${idx}`}>
              <TransitionSeries.Sequence
                durationInFrames={Math.max(42, Math.round(beat.durationInFrames || 90))}
              >
                <NewsBeatView
                  beat={beat}
                  beatIndex={idx}
                  headline={headline}
                  category={category}
                  sourceName={sourceName}
                />
              </TransitionSeries.Sequence>

              {nextBeat && tFrames > 0
                ? renderNewsTransitionEl(beat.transition, idx, width, height, tFrames)
                : null}
            </React.Fragment>
          );
        })}
      </TransitionSeries>

      {/* Razor-Sharp Top Broadcast Masthead */}
      <div
        style={{
          position: "absolute",
          top: 86,
          left: 48,
          right: 48,
          zIndex: 40,
          borderTop: "1.5px solid rgba(246, 243, 236, 0.34)",
        }}
      >
        <div
          style={{
            padding: "11px 0 11px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 16,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 14, flexShrink: 0 }}>
            <div
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                padding: "5px 12px",
                borderRadius: 2,
                backgroundColor: theme.primary,
                color: "#FFFFFF",
                fontFamily: "'JetBrains Mono', monospace",
                fontWeight: 700,
                fontSize: 18,
                letterSpacing: "0.10em",
                textTransform: "uppercase",
              }}
            >
              <span
                style={{
                  width: 8,
                  height: 8,
                  backgroundColor: "#FFFFFF",
                  opacity: dotOpacity,
                }}
              />
              {kicker || "BREAKING"}
            </div>

            <span
              style={{
                width: 1,
                height: 22,
                backgroundColor: "rgba(246, 243, 236, 0.36)",
              }}
            />

            <span
              style={{
                fontFamily: "'JetBrains Mono', monospace",
                fontWeight: 700,
                fontSize: 18,
                letterSpacing: "0.12em",
                textTransform: "uppercase",
                color: EDITORIAL_PAPER,
                textShadow: "0 2px 8px rgba(0, 0, 0, 0.8)",
              }}
            >
              {theme.label}
            </span>
          </div>

          <div
            style={{
              fontFamily: "'JetBrains Mono', monospace",
              fontWeight: 700,
              fontSize: 16,
              letterSpacing: "0.06em",
              textTransform: "uppercase",
              color: "rgba(246, 243, 236, 0.88)",
              textShadow: "0 2px 8px rgba(0, 0, 0, 0.85)",
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
            }}
          >
            {sourceName} <span style={{ opacity: 0.45 }}>//</span> QAB DESK
          </div>
        </div>

        {/* Integrated Story Retention Progress Rail */}
        <div
          style={{
            width: "100%",
            height: 3,
            backgroundColor: "rgba(246, 243, 236, 0.20)",
          }}
        >
          <div
            style={{
              height: "100%",
              width: `${progressPct.toFixed(2)}%`,
              backgroundColor: theme.accent,
            }}
          />
        </div>
      </div>

      {/* Edge-to-Edge Broadcast Chyron Ticker */}
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 108,
          height: 52,
          backgroundColor: "rgba(11, 13, 18, 0.95)",
          borderTop: `2.5px solid ${theme.primary}`,
          borderBottom: "1px solid rgba(246, 243, 236, 0.14)",
          overflow: "hidden",
          display: "flex",
          alignItems: "center",
          zIndex: 38,
        }}
      >
        <div
          style={{
            backgroundColor: theme.primary,
            color: "#FFFFFF",
            height: "100%",
            padding: "0 20px 0 48px",
            display: "inline-flex",
            alignItems: "center",
            gap: 8,
            fontFamily: "'JetBrains Mono', monospace",
            fontWeight: 700,
            fontSize: 19,
            letterSpacing: "0.10em",
            textTransform: "uppercase",
            flexShrink: 0,
            zIndex: 2,
          }}
        >
          <span
            style={{
              width: 8,
              height: 8,
              backgroundColor: "#FFFFFF",
              opacity: dotOpacity,
            }}
          />
          LIVE
        </div>
        <div style={{ flex: 1, overflow: "hidden", whiteSpace: "nowrap", paddingLeft: 20 }}>
          <span
            style={{
              display: "inline-block",
              transform: `translateX(${tickerX.toFixed(1)}px)`,
              fontFamily: "'JetBrains Mono', monospace",
              fontWeight: 700,
              fontSize: 19,
              color: EDITORIAL_PAPER,
              letterSpacing: "0.06em",
              textTransform: "uppercase",
            }}
          >
            {tickerLoop}
          </span>
        </div>
      </div>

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
