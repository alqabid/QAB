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

const CATEGORY_THEME: Record<
  WorldNewsCategory,
  { label: string; primary: string; accent: string; gradient: string }
> = {
  world: {
    label: "WORLD",
    primary: "#EF4444",
    accent: "#FACC15",
    gradient: "radial-gradient(circle at 50% 30%, #3b1320 0%, #111827 56%, #070a12 100%)",
  },
  sports: {
    label: "SPORTS",
    primary: "#10B981",
    accent: "#FACC15",
    gradient: "radial-gradient(circle at 50% 30%, #093528 0%, #0b1623 58%, #060911 100%)",
  },
  entertainment: {
    label: "ENTERTAINMENT",
    primary: "#EC4899",
    accent: "#FACC15",
    gradient: "radial-gradient(circle at 50% 30%, #3b1236 0%, #16142a 58%, #070812 100%)",
  },
  politics: {
    label: "POLITICS",
    primary: "#3B82F6",
    accent: "#FACC15",
    gradient: "radial-gradient(circle at 50% 30%, #102a54 0%, #0d1626 58%, #060911 100%)",
  },
  tech: {
    label: "TECH & VIRAL",
    primary: "#8B5CF6",
    accent: "#38BDF8",
    gradient: "radial-gradient(circle at 50% 30%, #2b1954 0%, #101528 58%, #070912 100%)",
  },
};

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
  accentColor: string;
}> = ({ pages, frame, fps, accentColor }) => {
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
        top: 1320,
        left: 64,
        right: 64,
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
          gap: "4px 12px",
          maxWidth: 940,
          padding: "14px 28px",
          borderRadius: 18,
          backgroundColor: "rgba(9, 11, 16, 0.88)",
          border: `2px solid rgba(255,255,255,0.14)`,
          boxShadow: "0 12px 30px rgba(0, 0, 0, 0.45)",
        }}
      >
        {activePage.words.map((w, idx) => {
          const isActive = currentMs >= w.startMs && currentMs <= w.endMs;
          let color = "#FFFFFF";
          if (w.emphasis === "crimson") {
            color = accentColor;
          } else if (w.emphasis === "volt" || isActive) {
            color = "#FDE047";
          }
          return (
            <span
              key={`${w.startMs}-${idx}`}
              style={{
                fontFamily: "'Montserrat', 'Inter', Arial, sans-serif",
                fontWeight: 900,
                fontSize: 48,
                lineHeight: 1.18,
                letterSpacing: "-0.01em",
                color,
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
  compact?: boolean;
}> = ({ subject, width, height, accent, delayFrames, compact = false }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const enter = spring({
    frame: Math.max(0, frame - delayFrames),
    fps,
    config: { damping: 16, stiffness: 220, mass: 0.72 },
  });
  const src = resolveMedia(subject.imageSrc);
  const rim = subject.accentColor || accent;
  const floatY = compact ? 0 : Math.sin(frame * 0.06 + delayFrames) * 4;
  const initials = String(subject.name || "?")
    .split(/\s+/)
    .slice(0, 2)
    .map((x) => x.charAt(0).toUpperCase())
    .join("");

  return (
    <div
      style={{
        width,
        height,
        borderRadius: compact ? 16 : 22,
        overflow: "hidden",
        position: "relative",
        border: `${compact ? 2.5 : 3.5}px solid ${rim}`,
        boxShadow: `0 18px 42px rgba(0, 0, 0, 0.62)`,
        backgroundColor: "#141927",
        transform: `translateY(${(
          interpolate(enter, [0, 1], [24, 0]) + floatY
        ).toFixed(1)}px) scale(${interpolate(enter, [0, 1], [0.92, 1]).toFixed(4)})`,
        opacity: interpolate(enter, [0, 1], [0, 1]),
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
            background: `linear-gradient(145deg, ${rim}33, #0f172a 75%)`,
          }}
        >
          <div
            style={{
              width: compact ? 92 : 140,
              height: compact ? 92 : 140,
              borderRadius: "50%",
              backgroundColor: rim,
              color: "#090b10",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontFamily: "'Archivo Black', 'Montserrat', sans-serif",
              fontWeight: 900,
              fontSize: compact ? 36 : 54,
            }}
          >
            {initials || "?"}
          </div>
        </div>
      )}

      {/* Lower-third Nameplate inside portrait card */}
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 0,
          padding: compact ? "28px 14px 12px" : "36px 20px 18px",
          background:
            "linear-gradient(180deg, rgba(6,8,14,0) 0%, rgba(6,8,14,0.88) 42%, rgba(6,8,14,0.98) 100%)",
          display: "flex",
          flexDirection: "column",
          gap: 3,
        }}
      >
        <div
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 7,
          }}
        >
          <span
            style={{
              width: compact ? 8 : 10,
              height: compact ? 8 : 10,
              borderRadius: 2,
              backgroundColor: rim,
              flexShrink: 0,
            }}
          />
          <span
            style={{
              fontFamily: "'Archivo Black', 'Montserrat', sans-serif",
              fontWeight: 900,
              fontSize: compact ? 22 : width > 480 ? 32 : 25,
              color: "#FFFFFF",
              letterSpacing: "0.02em",
              textTransform: "uppercase",
              lineHeight: 1.08,
            }}
          >
            {subject.name}
          </span>
        </div>
        {subject.role ? (
          <div
            style={{
              fontFamily: "'JetBrains Mono', monospace",
              fontWeight: 700,
              fontSize: compact ? 13 : width > 480 ? 18 : 15,
              color: "#CBD5E1",
              paddingLeft: compact ? 15 : 18,
            }}
          >
            {subject.role}
          </div>
        ) : null}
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
    frame: Math.max(0, frame - 6),
    fps,
    config: { damping: 16, stiffness: 220, mass: 0.7 },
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
    <AbsoluteFill style={{ backgroundColor: "#070910", overflow: "hidden" }}>
      {/* Full-Bleed Animated Footage OR Editorial Backdrop */}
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
              filter: subjects.length > 0 ? "brightness(0.48) saturate(1.12)" : "brightness(0.62)",
            }}
          />
        ) : (
          <AbsoluteFill style={{ background: theme.gradient }}>
            <AbsoluteFill
              style={{
                backgroundImage:
                  "linear-gradient(rgba(255,255,255,0.035) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.035) 1px, transparent 1px)",
                backgroundSize: "64px 64px",
              }}
            />
          </AbsoluteFill>
        )}
      </AbsoluteFill>

      {/* Atmospheric Broadcast Scrim keeping footage crisp in the middle & legible top/bottom */}
      <AbsoluteFill
        style={{
          background: hasVideo
            ? "linear-gradient(180deg, rgba(7,9,16,0.82) 0%, rgba(7,9,16,0.10) 24%, rgba(7,9,16,0.12) 60%, rgba(7,9,16,0.94) 100%)"
            : "linear-gradient(180deg, rgba(7,9,16,0.72) 0%, rgba(7,9,16,0.12) 28%, rgba(7,9,16,0.22) 64%, rgba(7,9,16,0.92) 100%)",
          pointerEvents: "none",
        }}
      />

      {/* Video Reference Credit Watermark */}
      {hasVideo && beat.videoCredit ? (
        <div
          style={{
            position: "absolute",
            top: 194,
            left: 52,
            zIndex: 25,
            padding: "5px 12px",
            borderRadius: 6,
            backgroundColor: "rgba(9, 12, 18, 0.78)",
            border: "1px solid rgba(255,255,255,0.16)",
            fontFamily: "'JetBrains Mono', monospace",
            fontWeight: 700,
            fontSize: 16,
            letterSpacing: "0.05em",
            textTransform: "uppercase",
            color: "#CBD5E1",
          }}
        >
          FOOTAGE · {beat.videoCredit}
        </div>
      ) : null}

      {/* Named Subject Portrait Layer: PiP inset strip when live footage plays, center hero otherwise */}
      {hasVideo ? (
        subjects.length >= 2 ? (
          <div
            style={{
              position: "absolute",
              top: 245,
              left: 52,
              right: 52,
              display: "flex",
              justifyContent: "center",
              gap: 20,
              zIndex: 18,
            }}
          >
            <SubjectPortraitCard
              subject={subjects[0]}
              width={320}
              height={375}
              accent={theme.primary}
              delayFrames={0}
              compact
            />
            <SubjectPortraitCard
              subject={subjects[1]}
              width={320}
              height={375}
              accent={theme.accent}
              delayFrames={4}
              compact
            />
          </div>
        ) : subjects.length === 1 ? (
          <div
            style={{
              position: "absolute",
              top: 245,
              right: 52,
              zIndex: 18,
            }}
          >
            <SubjectPortraitCard
              subject={subjects[0]}
              width={340}
              height={405}
              accent={theme.primary}
              delayFrames={0}
              compact
            />
          </div>
        ) : null
      ) : (
        <div
          style={{
            position: "absolute",
            top: 255,
            left: 56,
            right: 56,
            height: 810,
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
                width={450}
                height={580}
                accent={theme.primary}
                delayFrames={0}
              />
              <SubjectPortraitCard
                subject={subjects[1]}
                width={450}
                height={580}
                accent={theme.accent}
                delayFrames={5}
              />
            </>
          ) : subjects.length === 1 ? (
            <SubjectPortraitCard
              subject={subjects[0]}
              width={580}
              height={690}
              accent={theme.primary}
              delayFrames={0}
            />
          ) : (
            <div
              style={{
                width: "100%",
                maxWidth: 920,
                padding: "44px 38px",
                borderRadius: 18,
                backgroundColor: "rgba(10, 14, 24, 0.86)",
                border: `2.5px solid ${theme.primary}`,
                boxShadow: "0 24px 60px rgba(0, 0, 0, 0.55)",
              }}
            >
              <div
                style={{
                  fontFamily: "'JetBrains Mono', monospace",
                  fontWeight: 700,
                  fontSize: 20,
                  color: theme.accent,
                  textTransform: "uppercase",
                  letterSpacing: "0.08em",
                  marginBottom: 14,
                }}
              >
                {beat.lowerThird || `${theme.label} · ${sourceName || "BREAKING"}`}
              </div>
              <div
                style={{
                  fontFamily: "'Archivo Black', 'Montserrat', sans-serif",
                  fontWeight: 900,
                  fontSize: 46,
                  lineHeight: 1.18,
                  color: "#FFFFFF",
                }}
              >
                {headline}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Key Fact / Highlight Stat Pill */}
      {beat.highlightStat || beat.lowerThird ? (
        <div
          style={{
            position: "absolute",
            top: 1125,
            left: 64,
            right: 64,
            display: "flex",
            justifyContent: "center",
            zIndex: 24,
            transform: `scale(${interpolate(statSpring, [0, 1], [0.9, 1]).toFixed(4)})`,
            opacity: interpolate(statSpring, [0, 1], [0, 1]),
          }}
        >
          <div
            style={{
              padding: "12px 26px",
              borderRadius: 14,
              backgroundColor: "rgba(10, 13, 22, 0.88)",
              borderLeft: `6px solid ${theme.accent}`,
              borderTop: "1px solid rgba(255,255,255,0.14)",
              borderRight: "1px solid rgba(255,255,255,0.14)",
              borderBottom: "1px solid rgba(255,255,255,0.14)",
              boxShadow: "0 10px 26px rgba(0,0,0,0.45)",
              fontFamily: "'Montserrat', 'Inter', sans-serif",
              fontWeight: 800,
              fontSize: 27,
              color: "#FFFFFF",
              textAlign: "center",
              maxWidth: 920,
            }}
          >
            {beat.highlightStat || beat.lowerThird}
          </div>
        </div>
      ) : null}

      {/* Addictive Kinetic Captions */}
      <NewsCaptionsOverlay
        pages={fallbackCaptions}
        frame={frame}
        fps={fps}
        accentColor={theme.primary}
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
  const dotOpacity = 0.45 + 0.55 * Math.abs(Math.sin(frame * 0.18));

  const scrollLine =
    tickerText ||
    `${kicker} • ${headline.toUpperCase()} • ${sourceName.toUpperCase()} • ${brandHandle} • `;
  const tickerLoop = `${scrollLine}   ★   ${scrollLine}   ★   ${scrollLine}`;
  const tickerX = -(frame * 3.8) % 1400;

  return (
    <AbsoluteFill style={{ backgroundColor: "#070910" }}>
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

      {/* Persistent Broadcast Header Bar */}
      <div
        style={{
          position: "absolute",
          top: 96,
          left: 52,
          right: 52,
          zIndex: 40,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 8,
              padding: "8px 16px",
              borderRadius: 6,
              backgroundColor: "#E03A22",
              color: "#FFFFFF",
              fontFamily: "'Archivo Black', 'Montserrat', sans-serif",
              fontWeight: 900,
              fontSize: 21,
              letterSpacing: "0.06em",
              textTransform: "uppercase",
              boxShadow: `0 6px 20px rgba(224, 58, 34, 0.45)`,
            }}
          >
            <span
              style={{
                width: 9,
                height: 9,
                borderRadius: "50%",
                backgroundColor: "#FFFFFF",
                opacity: dotOpacity,
              }}
            />
            {kicker || "BREAKING"}
          </div>

          <div
            style={{
              padding: "8px 16px",
              borderRadius: 6,
              backgroundColor: "rgba(9, 12, 20, 0.86)",
              border: `2px solid ${theme.accent}`,
              color: theme.accent,
              fontFamily: "'JetBrains Mono', monospace",
              fontWeight: 700,
              fontSize: 20,
              letterSpacing: "0.06em",
              textTransform: "uppercase",
            }}
          >
            {theme.label}
          </div>
        </div>

        <div
          style={{
            padding: "8px 14px",
            borderRadius: 6,
            backgroundColor: "rgba(9, 12, 20, 0.82)",
            border: "1px solid rgba(255,255,255,0.18)",
            color: "#E2E8F0",
            fontFamily: "'JetBrains Mono', monospace",
            fontWeight: 700,
            fontSize: 17,
          }}
        >
          {sourceName}
        </div>
      </div>

      {/* Top Story Retention Progress Bar */}
      <div
        style={{
          position: "absolute",
          top: 170,
          left: 52,
          right: 52,
          height: 6,
          borderRadius: 999,
          backgroundColor: "rgba(255,255,255,0.18)",
          overflow: "hidden",
          zIndex: 40,
        }}
      >
        <div
          style={{
            height: "100%",
            width: `${progressPct.toFixed(2)}%`,
            backgroundColor: theme.accent,
            borderRadius: 999,
          }}
        />
      </div>

      {/* Live Scrolling Broadcast News Ticker */}
      <div
        style={{
          position: "absolute",
          left: 44,
          right: 44,
          bottom: 112,
          height: 54,
          borderRadius: 14,
          backgroundColor: "rgba(9, 11, 16, 0.90)",
          border: `1.5px solid rgba(255,255,255,0.16)`,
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
            padding: "0 18px",
            display: "flex",
            alignItems: "center",
            fontFamily: "'Montserrat', sans-serif",
            fontWeight: 900,
            fontSize: 20,
            letterSpacing: "0.08em",
            flexShrink: 0,
            zIndex: 2,
          }}
        >
          LIVE
        </div>
        <div style={{ flex: 1, overflow: "hidden", whiteSpace: "nowrap", paddingLeft: 18 }}>
          <span
            style={{
              display: "inline-block",
              transform: `translateX(${tickerX.toFixed(1)}px)`,
              fontFamily: "'Montserrat', 'Inter', sans-serif",
              fontWeight: 800,
              fontSize: 21,
              color: "#F8FAFC",
              letterSpacing: "0.03em",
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
