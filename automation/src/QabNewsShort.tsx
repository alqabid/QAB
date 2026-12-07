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

const STUDIO_CANVAS = "#0A0C10";

const CATEGORY_THEME: Record<
  WorldNewsCategory,
  { label: string; primary: string; accent: string; gradient: string }
> = {
  world: {
    label: "WORLD",
    primary: "#D93829",
    accent: "#F5C842",
    gradient: "radial-gradient(circle at 50% 30%, #261216 0%, #0E1118 58%, #0A0C10 100%)",
  },
  sports: {
    label: "SPORTS",
    primary: "#0D9468",
    accent: "#F5C842",
    gradient: "radial-gradient(circle at 50% 30%, #0C251D 0%, #0E131B 58%, #0A0C10 100%)",
  },
  entertainment: {
    label: "ENTERTAINMENT",
    primary: "#C8347A",
    accent: "#F5C842",
    gradient: "radial-gradient(circle at 50% 30%, #2A1224 0%, #11121C 58%, #0A0C10 100%)",
  },
  politics: {
    label: "POLITICS",
    primary: "#1D56B8",
    accent: "#F5C842",
    gradient: "radial-gradient(circle at 50% 30%, #11223E 0%, #0E131D 58%, #0A0C10 100%)",
  },
  tech: {
    label: "TECH & VIRAL",
    primary: "#6D42D8",
    accent: "#38BDF8",
    gradient: "radial-gradient(circle at 50% 30%, #20163B 0%, #0F131D 58%, #0A0C10 100%)",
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
  if (!nextBeat || !beat.transition || beat.transition === "none") return 0;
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
    config: { damping: 18, stiffness: 340, mass: 0.55 },
  });

  return (
    <div
      style={{
        position: "absolute",
        bottom: 205,
        left: 80,
        right: 80,
        display: "flex",
        justifyContent: "center",
        alignItems: "center",
        zIndex: 30,
        pointerEvents: "none",
        transform: `scale(${interpolate(pop, [0, 1], [0.95, 1]).toFixed(4)})`,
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
          textAlign: "center",
        }}
      >
        {activePage.words.map((w, idx) => {
          const isActive = currentMs >= w.startMs && currentMs <= w.endMs;
          const isEmph = w.emphasis === "volt" || w.emphasis === "crimson";
          const color = isActive || isEmph ? accentColor : "#FFFFFF";
          return (
            <span
              key={`${w.startMs}-${idx}`}
              style={{
                display: "inline-block",
                fontFamily: "'Montserrat', 'Inter', Arial, sans-serif",
                fontWeight: 900,
                fontSize: 46,
                lineHeight: 1.14,
                letterSpacing: "-0.015em",
                textTransform: "uppercase",
                color,
                WebkitTextStroke: "8px rgba(10, 12, 18, 0.94)",
                paintOrder: "stroke fill",
                textShadow: "0 5px 16px rgba(0, 0, 0, 0.85)",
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

const OpeningTitleGridOverlay: React.FC<{
  headline: string;
  frame: number;
}> = ({ headline, frame }) => {
  if (frame >= 48) return null;

  const opacity = interpolate(frame, [0, 5, 36, 48], [0, 1, 1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const scale = interpolate(frame, [0, 48], [0.98, 1.02], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <AbsoluteFill
      style={{
        backgroundColor: "rgba(8, 10, 14, 0.44)",
        opacity,
        zIndex: 28,
        pointerEvents: "none",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {/* Subtle Architectural Broadcast Frame Grid */}
      <div
        style={{
          position: "absolute",
          top: 56,
          left: 44,
          right: 44,
          bottom: 96,
          border: "1px solid rgba(255, 255, 255, 0.16)",
        }}
      />
      <div
        style={{
          position: "absolute",
          top: 190,
          left: 0,
          right: 0,
          height: 1,
          backgroundColor: "rgba(255, 255, 255, 0.14)",
        }}
      />
      <div
        style={{
          position: "absolute",
          bottom: 240,
          left: 0,
          right: 0,
          height: 1,
          backgroundColor: "rgba(255, 255, 255, 0.14)",
        }}
      />

      <div
        style={{
          maxWidth: 920,
          padding: "0 56px",
          textAlign: "center",
          transform: `scale(${scale.toFixed(4)})`,
        }}
      >
        <div
          style={{
            fontFamily: "'Anton', 'Archivo Black', Impact, sans-serif",
            fontWeight: 400,
            fontSize: 58,
            lineHeight: 1.08,
            letterSpacing: "0.015em",
            textTransform: "uppercase",
            color: "#FFFFFF",
            textShadow: "0 8px 28px rgba(0, 0, 0, 0.85)",
          }}
        >
          {headline}
        </div>
      </div>
    </AbsoluteFill>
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
  const secondaryVideoSrc = resolveMedia(beat.secondaryVideoSrc);
  const audioSrc = resolveMedia(beat.audioSrc);

  const isSplit = beat.layout === "split" && Boolean(videoSrc) && Boolean(secondaryVideoSrc);
  const driftScale = interpolate(frame, [0, dur], [1.0, isSplit ? 1.032 : 1.04], {
    extrapolateRight: "clamp",
  });

  const displayName = beat.speakerName || beat.subjects?.[0]?.name || "";
  const displayRole = beat.speakerRole || beat.subjects?.[0]?.role || "";
  const lowerThirdStart = beatIndex === 0 ? 46 : 6;
  const showLowerThird = Boolean(displayName) && frame >= lowerThirdStart;
  const ltSpring = spring({
    frame: Math.max(0, frame - lowerThirdStart),
    fps,
    config: { damping: 18, stiffness: 220, mass: 0.7 },
  });

  const creditText = beat.videoCredit || sourceName;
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

  const fallbackSubjectImg = resolveMedia(beat.subjects?.[0]?.imageSrc);

  return (
    <AbsoluteFill style={{ backgroundColor: STUDIO_CANVAS, overflow: "hidden" }}>
      {/* Video Layer: 50/50 Vertical Split-Screen OR Full-Bleed Moving Footage */}
      {isSplit ? (
        <AbsoluteFill style={{ display: "flex", flexDirection: "column" }}>
          <div
            style={{
              height: "calc(50% - 2px)",
              width: "100%",
              overflow: "hidden",
              position: "relative",
            }}
          >
            <AbsoluteFill style={{ transform: `scale(${driftScale.toFixed(4)})` }}>
              <OffthreadVideo
                src={videoSrc!}
                startFrom={Math.max(0, Math.round(beat.bgVideoStartFrame || 0))}
                muted
                style={{ width: "100%", height: "100%", objectFit: "cover" }}
              />
            </AbsoluteFill>
          </div>
          <div
            style={{
              height: 4,
              width: "100%",
              backgroundColor: "#FFFFFF",
              zIndex: 12,
              flexShrink: 0,
            }}
          />
          <div
            style={{
              height: "calc(50% - 2px)",
              width: "100%",
              overflow: "hidden",
              position: "relative",
            }}
          >
            <AbsoluteFill style={{ transform: `scale(${driftScale.toFixed(4)})` }}>
              <OffthreadVideo
                src={secondaryVideoSrc!}
                startFrom={Math.max(0, Math.round(beat.secondaryVideoStartFrame || 0))}
                muted
                style={{ width: "100%", height: "100%", objectFit: "cover" }}
              />
            </AbsoluteFill>
          </div>
        </AbsoluteFill>
      ) : videoSrc ? (
        <AbsoluteFill style={{ transform: `scale(${driftScale.toFixed(4)})` }}>
          <OffthreadVideo
            src={videoSrc}
            startFrom={Math.max(0, Math.round(beat.bgVideoStartFrame || 0))}
            muted
            style={{ width: "100%", height: "100%", objectFit: "cover" }}
          />
        </AbsoluteFill>
      ) : bgSrc ? (
        <AbsoluteFill style={{ transform: `scale(${driftScale.toFixed(4)})` }}>
          <Img
            src={bgSrc}
            style={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
              filter: fallbackSubjectImg ? "brightness(0.48) blur(6px)" : "brightness(0.75)",
            }}
          />
        </AbsoluteFill>
      ) : (
        <AbsoluteFill style={{ background: theme.gradient }} />
      )}

      {/* Fallback Editorial Portrait ONLY when zero moving video clips exist */}
      {!videoSrc && fallbackSubjectImg ? (
        <AbsoluteFill
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            paddingBottom: 180,
            zIndex: 6,
          }}
        >
          <div
            style={{
              width: 620,
              height: 760,
              borderRadius: 6,
              overflow: "hidden",
              boxShadow: "0 24px 64px rgba(0, 0, 0, 0.72)",
            }}
          >
            <Img
              src={fallbackSubjectImg}
              style={{
                width: "100%",
                height: "100%",
                objectFit: "cover",
                objectPosition: "50% 18%",
                transform: `scale(${driftScale.toFixed(4)})`,
              }}
            />
          </div>
        </AbsoluteFill>
      ) : null}

      {/* Gentle Top & Lower-Third Legibility Scrim — Center 14%..66% Stays Bright */}
      <AbsoluteFill
        style={{
          background:
            "linear-gradient(180deg, rgba(8,10,14,0.62) 0%, rgba(8,10,14,0) 14%, rgba(8,10,14,0) 66%, rgba(8,10,14,0.88) 100%)",
          pointerEvents: "none",
          zIndex: 14,
        }}
      />

      {/* Opening 1.6s Architectural Grid Title Card (Beat 0 only) */}
      {beatIndex === 0 ? <OpeningTitleGridOverlay headline={headline} frame={frame} /> : null}

      {/* Minimalist Unboxed Sky-Style Lower-Third Nameplate */}
      {showLowerThird ? (
        <div
          style={{
            position: "absolute",
            left: 48,
            right: 80,
            bottom: 420,
            zIndex: 26,
            display: "flex",
            alignItems: "stretch",
            gap: 14,
            pointerEvents: "none",
            opacity: interpolate(ltSpring, [0, 1], [0, 1]),
            transform: `translateY(${interpolate(ltSpring, [0, 1], [14, 0]).toFixed(1)}px)`,
          }}
        >
          <div
            style={{
              width: 4,
              backgroundColor: theme.primary,
              borderRadius: 1,
              flexShrink: 0,
            }}
          />
          <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
            <div
              style={{
                fontFamily: "'Montserrat', 'Inter', sans-serif",
                fontWeight: 800,
                fontSize: 34,
                lineHeight: 1.12,
                color: "#FFFFFF",
                textShadow: "0 3px 16px rgba(0, 0, 0, 0.92)",
              }}
            >
              {displayName}
            </div>
            {displayRole ? (
              <div
                style={{
                  fontFamily: "'Montserrat', 'Inter', sans-serif",
                  fontWeight: 700,
                  fontSize: 22,
                  lineHeight: 1.2,
                  color: "rgba(255, 255, 255, 0.88)",
                  textShadow: "0 2px 12px rgba(0, 0, 0, 0.92)",
                }}
              >
                {displayRole}
              </div>
            ) : null}
          </div>
        </div>
      ) : null}

      {/* Unobtrusive Source Credit */}
      {creditText ? (
        <div
          style={{
            position: "absolute",
            bottom: 126,
            right: 44,
            zIndex: 26,
            pointerEvents: "none",
            fontFamily: "'JetBrains Mono', monospace",
            fontWeight: 700,
            fontSize: 14,
            letterSpacing: "0.08em",
            textTransform: "uppercase",
            color: "rgba(255, 255, 255, 0.64)",
            textShadow: "0 2px 8px rgba(0, 0, 0, 0.85)",
          }}
        >
          SOURCE · {creditText}
        </div>
      ) : null}

      {/* Clean Compact Broadcast Captions */}
      <NewsCaptionsOverlay
        pages={fallbackCaptions}
        frame={frame}
        fps={fps}
        accentColor={theme.accent}
      />

      {/* Synchronized Narration Audio */}
      {audioSrc ? <Audio src={audioSrc} volume={1.0} /> : null}

      {/* Subtle Cut SFX */}
      {beat.sfx && beat.sfx !== "none" ? (
        <Sequence from={1} durationInFrames={22}>
          <Audio
            src={staticFile(SFX_FILE_MAP[beat.sfx] || SFX_FILE_MAP.whoosh)}
            volume={beatIndex === 0 ? 0.22 : 0.14}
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
  sourceName = "QAB News Desk",
  beats = [],
  musicSrc,
  musicBaseVolume = 0.06,
  durationInFrames,
}) => {
  loadBrandFonts();
  const { width, height } = useVideoConfig();
  const theme = CATEGORY_THEME[category] || CATEGORY_THEME.world;
  const resolvedMusicSrc = resolveMedia(musicSrc);
  const totalFrames = durationInFrames || computeNewsTotalFrames(beats);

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

      {/* Minimal Top-Left Broadcast Bug */}
      <div
        style={{
          position: "absolute",
          top: 74,
          left: 44,
          zIndex: 40,
          pointerEvents: "none",
          display: "flex",
          flexDirection: "column",
          alignItems: "flex-start",
          gap: 6,
        }}
      >
        <div
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 8,
          }}
        >
          <span
            style={{
              fontFamily: "'Montserrat', 'Inter', sans-serif",
              fontWeight: 900,
              fontSize: 32,
              lineHeight: 1,
              letterSpacing: "-0.04em",
              color: "#FFFFFF",
              textShadow: "0 3px 14px rgba(0, 0, 0, 0.72)",
            }}
          >
            qab
          </span>
          <span
            style={{
              backgroundColor: "#FFFFFF",
              color: "#111318",
              padding: "3px 10px 4px",
              borderRadius: 2,
              fontFamily: "'Montserrat', 'Inter', sans-serif",
              fontWeight: 800,
              fontSize: 28,
              lineHeight: 1,
              letterSpacing: "-0.02em",
              boxShadow: "0 3px 12px rgba(0, 0, 0, 0.35)",
            }}
          >
            news
          </span>
        </div>

        <div
          style={{
            fontFamily: "'JetBrains Mono', monospace",
            fontWeight: 700,
            fontSize: 14,
            letterSpacing: "0.14em",
            textTransform: "uppercase",
            color: "rgba(255, 255, 255, 0.82)",
            textShadow: "0 2px 10px rgba(0, 0, 0, 0.85)",
          }}
        >
          {theme.label}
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
