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
import { ShortMotionHudOverlay } from "./motion/ShortMotionGraphics";
import type {
  CaptionPage,
  NewsBeat,
  NewsRegion,
  NewsStyle,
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
  genz: {
    label: "GEN Z · CULTURE",
    primary: "#F59E0B",
    accent: "#FACC15",
    gradient: "radial-gradient(circle at 50% 30%, #2E1F06 0%, #111218 58%, #0A0C10 100%)",
  },
  campus: {
    label: "CAMPUS · SCHOOLS",
    primary: "#06B6D4",
    accent: "#FACC15",
    gradient: "radial-gradient(circle at 50% 30%, #0A2530 0%, #0D141C 58%, #0A0C10 100%)",
  },
};

const REGION_DISPLAY: Record<NewsRegion, string> = {
  global: "",
  us: "USA",
  uk: "UK",
  europe: "EUROPE",
  africa: "AFRICA",
  "middle-east": "MIDDLE EAST",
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
        bottom: 222,
        left: 64,
        right: 64,
        display: "flex",
        justifyContent: "center",
        alignItems: "center",
        zIndex: 30,
        pointerEvents: "none",
        transform: `scale(${interpolate(pop, [0, 1], [0.94, 1]).toFixed(4)})`,
      }}
    >
      <div
        style={{
          display: "inline-flex",
          flexWrap: "wrap",
          justifyContent: "center",
          alignItems: "center",
          gap: "8px 10px",
          maxWidth: 940,
          textAlign: "center",
          padding: "4px 8px",
        }}
      >
        {activePage.words.map((w, idx) => {
          const isActive = currentMs >= w.startMs && currentMs <= w.endMs;
          const isEmph = w.emphasis === "volt" || w.emphasis === "crimson";
          const pillBg = isActive ? accentColor : "transparent";
          const color = isActive ? "#0A0C10" : isEmph ? accentColor : "#FFFFFF";
          return (
            <span
              key={`${w.startMs}-${idx}`}
              style={{
                display: "inline-block",
                fontFamily: "'Montserrat', 'Inter', Arial, sans-serif",
                fontWeight: 900,
                fontSize: 48,
                lineHeight: 1.12,
                letterSpacing: "-0.015em",
                textTransform: "uppercase",
                color,
                backgroundColor: pillBg,
                padding: isActive ? "3px 12px" : "3px 2px",
                borderRadius: 10,
                transform: isActive ? "scale(1.07)" : "scale(1)",
                WebkitTextStroke: isActive ? "0px transparent" : "10px rgba(8, 10, 14, 0.96)",
                paintOrder: "stroke fill",
                boxShadow: isActive ? "0 8px 24px rgba(0, 0, 0, 0.55)" : undefined,
                textShadow: isActive ? "none" : "0 6px 18px rgba(0, 0, 0, 0.92)",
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

const GenZIntroOverlay: React.FC<{
  headline: string;
  categoryLabel: string;
  regionLabel: string;
  frame: number;
  fps: number;
}> = ({ headline, categoryLabel, regionLabel, frame, fps }) => {
  if (frame >= 66) return null;

  const opacity = interpolate(frame, [0, 5, 52, 66], [0, 1, 1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const introSpring = spring({
    frame,
    fps,
    config: { damping: 15, stiffness: 280, mass: 0.55 },
  });
  const scale = interpolate(introSpring, [0, 1], [0.9, 1.0]);
  const barWidth = interpolate(frame, [2, 13], [0, 380], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const pillLabel = regionLabel ? `${categoryLabel} · ${regionLabel}` : categoryLabel;

  return (
    <AbsoluteFill
      style={{
        background:
          "radial-gradient(circle at 50% 50%, rgba(8,10,14,0.62) 0%, rgba(8,10,14,0.22) 70%, rgba(8,10,14,0.48) 100%)",
        opacity,
        zIndex: 28,
        pointerEvents: "none",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "0 60px",
      }}
    >
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          textAlign: "center",
          maxWidth: 920,
          gap: 16,
          transform: `scale(${scale.toFixed(4)})`,
        }}
      >
        <div
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 8,
            padding: "5px 14px",
            borderRadius: 99,
            backgroundColor: "rgba(10, 12, 18, 0.78)",
            border: "1px solid rgba(250, 204, 21, 0.42)",
          }}
        >
          <span
            style={{
              width: 8,
              height: 8,
              borderRadius: "50%",
              backgroundColor: "#FACC15",
            }}
          />
          <span
            style={{
              fontFamily: "'JetBrains Mono', monospace",
              fontWeight: 700,
              fontSize: 15,
              letterSpacing: "0.14em",
              textTransform: "uppercase",
              color: "#FACC15",
            }}
          >
            {pillLabel}
          </span>
        </div>

        <div
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 10,
          }}
        >
          <span
            style={{
              fontFamily: "'Montserrat', 'Inter', sans-serif",
              fontWeight: 900,
              fontSize: 42,
              lineHeight: 1,
              letterSpacing: "-0.04em",
              color: "#FFFFFF",
              textShadow: "0 4px 18px rgba(0, 0, 0, 0.82)",
            }}
          >
            QAB
          </span>
          <span
            style={{
              backgroundColor: "#FACC15",
              color: "#0A0C10",
              padding: "6px 14px",
              borderRadius: 4,
              fontFamily: "'Montserrat', 'Inter', sans-serif",
              fontWeight: 900,
              fontSize: 32,
              lineHeight: 1,
              letterSpacing: "0.02em",
              boxShadow: "0 6px 20px rgba(250, 204, 21, 0.32)",
            }}
          >
            CULTURE
          </span>
        </div>

        <div
          style={{
            width: Math.round(barWidth),
            height: 8,
            backgroundColor: "#FACC15",
            borderRadius: 2,
            boxShadow: "0 4px 16px rgba(250, 204, 21, 0.48)",
          }}
        />

        <div
          style={{
            fontFamily: "'Anton', 'Archivo Black', Impact, sans-serif",
            fontWeight: 400,
            fontSize: headline.length > 68 ? 50 : headline.length > 48 ? 56 : 62,
            lineHeight: 1.07,
            letterSpacing: "0.012em",
            textTransform: "uppercase",
            color: "#FFFFFF",
            WebkitTextStroke: "2px rgba(10, 12, 18, 0.45)",
            paintOrder: "stroke fill",
            textShadow: "0 8px 30px rgba(0, 0, 0, 0.94)",
          }}
        >
          {headline}
        </div>
      </div>
    </AbsoluteFill>
  );
};

const TabloidIntroOverlay: React.FC<{
  headline: string;
  categoryLabel: string;
  frame: number;
  fps: number;
}> = ({ headline, categoryLabel, frame, fps }) => {
  if (frame >= 66) return null;

  const opacity = interpolate(frame, [0, 5, 52, 66], [0, 1, 1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const introSpring = spring({
    frame,
    fps,
    config: { damping: 16, stiffness: 260, mass: 0.6 },
  });
  const scale = interpolate(introSpring, [0, 1], [0.92, 1.0]);
  const barWidth = interpolate(frame, [2, 14], [0, 360], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <AbsoluteFill
      style={{
        background:
          "radial-gradient(circle at 50% 50%, rgba(8,10,14,0.58) 0%, rgba(8,10,14,0.22) 70%, rgba(8,10,14,0.45) 100%)",
        opacity,
        zIndex: 28,
        pointerEvents: "none",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "0 64px",
      }}
    >
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          textAlign: "center",
          maxWidth: 920,
          gap: 16,
          transform: `scale(${scale.toFixed(4)})`,
        }}
      >
        <div
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 8,
            padding: "4px 12px",
            borderRadius: 99,
            backgroundColor: "rgba(10, 12, 18, 0.72)",
            border: "1px solid rgba(255, 255, 255, 0.16)",
          }}
        >
          <span
            style={{
              width: 8,
              height: 8,
              borderRadius: "50%",
              backgroundColor: "#E11D2E",
            }}
          />
          <span
            style={{
              fontFamily: "'JetBrains Mono', monospace",
              fontWeight: 700,
              fontSize: 15,
              letterSpacing: "0.14em",
              textTransform: "uppercase",
              color: "#FFFFFF",
            }}
          >
            BREAKING · {categoryLabel}
          </span>
        </div>

        <div
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 10,
          }}
        >
          <span
            style={{
              fontFamily: "'Montserrat', 'Inter', sans-serif",
              fontWeight: 900,
              fontSize: 42,
              lineHeight: 1,
              letterSpacing: "-0.04em",
              color: "#FFFFFF",
              textShadow: "0 4px 18px rgba(0, 0, 0, 0.78)",
            }}
          >
            QAB
          </span>
          <span
            style={{
              backgroundColor: "#E11D2E",
              color: "#FFFFFF",
              padding: "6px 14px",
              borderRadius: 3,
              fontFamily: "'Montserrat', 'Inter', sans-serif",
              fontWeight: 900,
              fontSize: 34,
              lineHeight: 1,
              letterSpacing: "0.02em",
              boxShadow: "0 6px 20px rgba(0, 0, 0, 0.45)",
            }}
          >
            NEWS
          </span>
        </div>

        <div
          style={{
            width: Math.round(barWidth),
            height: 7,
            backgroundColor: "#E11D2E",
            borderRadius: 2,
            boxShadow: "0 4px 16px rgba(225, 29, 46, 0.55)",
          }}
        />

        <div
          style={{
            fontFamily: "'Anton', 'Archivo Black', Impact, sans-serif",
            fontWeight: 400,
            fontSize: headline.length > 68 ? 50 : headline.length > 48 ? 56 : 60,
            lineHeight: 1.07,
            letterSpacing: "0.012em",
            textTransform: "uppercase",
            color: "#FFFFFF",
            textShadow: "0 8px 30px rgba(0, 0, 0, 0.92)",
          }}
        >
          {headline}
        </div>
      </div>
    </AbsoluteFill>
  );
};

const DirectClipHeadlineOverlay: React.FC<{
  headline: string;
  frame: number;
}> = ({ headline, frame }) => {
  if (frame >= 78) return null;

  const opacity = interpolate(frame, [0, 5, 64, 78], [0, 1, 1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <div
      style={{
        position: "absolute",
        left: 56,
        right: 56,
        bottom: 390,
        zIndex: 28,
        pointerEvents: "none",
        display: "flex",
        justifyContent: "center",
        opacity,
      }}
    >
      <div
        style={{
          backgroundColor: "#FFFFFF",
          color: "#111318",
          padding: "20px 28px",
          borderRadius: 4,
          maxWidth: 920,
          textAlign: "center",
          boxShadow: "0 14px 40px rgba(0, 0, 0, 0.55)",
          borderTop: "6px solid #E11D2E",
        }}
      >
        <div
          style={{
            fontFamily: "'Montserrat', 'Inter', sans-serif",
            fontWeight: 900,
            fontSize: 38,
            lineHeight: 1.14,
            letterSpacing: "-0.015em",
            textTransform: "uppercase",
            color: "#111318",
          }}
        >
          {headline}
        </div>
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
  regionLabel: string;
  sourceName: string;
  newsStyle: NewsStyle;
}> = ({ beat, beatIndex, headline, category, regionLabel, sourceName, newsStyle }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const dur = Math.max(42, Math.round(beat.durationInFrames || 90));
  const theme = CATEGORY_THEME[category] || CATEGORY_THEME.world;
  const bgSrc = resolveMedia(beat.bgImageSrc);
  const videoSrc = resolveMedia(beat.bgVideoSrc);
  const secondaryVideoSrc = resolveMedia(beat.secondaryVideoSrc);
  const audioSrc = resolveMedia(beat.audioSrc);
  const keepOriginal = Boolean(beat.keepOriginalAudio);

  const isSplit = beat.layout === "split" && Boolean(videoSrc) && Boolean(secondaryVideoSrc);
  const isGenZ = newsStyle === "genz-culture";
  const driftScale = isSplit
    ? interpolate(frame, [0, dur], [1.0, 1.032], { extrapolateRight: "clamp" })
    : beatIndex % 2 === 0
      ? interpolate(frame, [0, dur], [isGenZ ? 1.03 : 1.02, isGenZ ? 1.09 : 1.07], {
          extrapolateRight: "clamp",
        })
      : interpolate(frame, [0, dur], [isGenZ ? 1.09 : 1.07, isGenZ ? 1.03 : 1.02], {
          extrapolateRight: "clamp",
        });
  const cutFlashBrightness =
    beatIndex > 0 && frame <= 3
      ? interpolate(frame, [0, 3], [1.12, 1.0], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
        })
      : 1.0;
  const videoGradeFilter = `brightness(${cutFlashBrightness.toFixed(3)}) contrast(1.04) saturate(1.06)`;

  const displayName = beat.speakerName || beat.subjects?.[0]?.name || "";
  const displayRole = beat.speakerRole || beat.subjects?.[0]?.role || "";
  const lowerThirdStart = beatIndex === 0 ? 58 : 6;
  const showLowerThird =
    Boolean(displayName) &&
    (beatIndex > 0 || (newsStyle !== "tabloid-brief" && newsStyle !== "genz-culture")) &&
    frame >= lowerThirdStart;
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
  const bgRelCheck = String(beat.bgImageSrc || "");
  const kenBurnsMotion = beat.motion || "zoom-in";
  const kbScale =
    kenBurnsMotion === "zoom-out"
      ? interpolate(frame, [0, dur], [1.12, 1.02], { extrapolateRight: "clamp" })
      : interpolate(frame, [0, dur], [1.02, 1.11], { extrapolateRight: "clamp" });
  const kbShiftX =
    kenBurnsMotion === "pan-left"
      ? interpolate(frame, [0, dur], [18, -18], { extrapolateRight: "clamp" })
      : kenBurnsMotion === "pan-right"
        ? interpolate(frame, [0, dur], [-18, 18], { extrapolateRight: "clamp" })
        : 0;
  const editorialShowcaseImg = !videoSrc && bgRelCheck ? bgSrc : undefined;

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
                muted={!keepOriginal}
                volume={keepOriginal ? 1.0 : 0}
                style={{
                  width: "100%",
                  height: "100%",
                  objectFit: "cover",
                  objectPosition: "50% 38%",
                  filter: videoGradeFilter,
                }}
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
                style={{
                  width: "100%",
                  height: "100%",
                  objectFit: "cover",
                  objectPosition: "50% 38%",
                  filter: videoGradeFilter,
                }}
              />
            </AbsoluteFill>
          </div>
        </AbsoluteFill>
      ) : videoSrc ? (
        <AbsoluteFill style={{ transform: `scale(${driftScale.toFixed(4)})` }}>
          <OffthreadVideo
            src={videoSrc}
            startFrom={Math.max(0, Math.round(beat.bgVideoStartFrame || 0))}
            muted={!keepOriginal}
            volume={keepOriginal ? 1.0 : 0}
            style={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
              objectPosition: "50% 38%",
              filter: videoGradeFilter,
            }}
          />
        </AbsoluteFill>
      ) : bgSrc ? (
        <AbsoluteFill>
          <Img
            src={bgSrc}
            style={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
              transform: `scale(${Math.max(1.06, driftScale).toFixed(4)})`,
              filter: "brightness(0.42) blur(14px) saturate(1.1)",
            }}
          />
        </AbsoluteFill>
      ) : (
        <AbsoluteFill style={{ background: theme.gradient }} />
      )}

      {/* Editorial Photo / Portrait Broadcast Showcase when no video clip is active */}
      {!videoSrc && (fallbackSubjectImg || editorialShowcaseImg) ? (
        <AbsoluteFill
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            paddingBottom: 170,
            zIndex: 6,
          }}
        >
          <div
            style={{
              width: editorialShowcaseImg && !fallbackSubjectImg ? 920 : 660,
              height: editorialShowcaseImg && !fallbackSubjectImg ? 780 : 780,
              borderRadius: 12,
              overflow: "hidden",
              border: `3px solid rgba(255, 255, 255, 0.16)`,
              boxShadow: "0 26px 70px rgba(0, 0, 0, 0.78)",
              backgroundColor: "#0B0E14",
            }}
          >
            <Img
              src={(editorialShowcaseImg && !fallbackSubjectImg ? editorialShowcaseImg : fallbackSubjectImg)!}
              style={{
                width: "100%",
                height: "100%",
                objectFit: "cover",
                objectPosition: "50% 22%",
                transform: `translateX(${kbShiftX.toFixed(1)}px) scale(${kbScale.toFixed(4)})`,
              }}
            />
          </div>
        </AbsoluteFill>
      ) : null}

      {/* Gentle Top, Edge Vignette & Lower-Third Legibility Scrim — Center Stays Bright */}
      <AbsoluteFill
        style={{
          background:
            "radial-gradient(circle at 50% 45%, rgba(0,0,0,0) 56%, rgba(0,0,0,0.46) 100%), linear-gradient(180deg, rgba(8,10,14,0.74) 0%, rgba(8,10,14,0) 17%, rgba(8,10,14,0) 63%, rgba(8,10,14,0.92) 100%)",
          pointerEvents: "none",
          zIndex: 14,
        }}
      />

      {/* Pro Highlight Stat Callout Pill */}
      {beat.highlightStat && !(beatIndex === 0 && frame < 52) ? (
        <div
          style={{
            position: "absolute",
            top: 158,
            left: 44,
            zIndex: 28,
            pointerEvents: "none",
            display: "inline-flex",
            alignItems: "center",
            gap: 8,
            padding: "8px 16px",
            borderRadius: 10,
            backgroundColor: "rgba(10, 12, 18, 0.86)",
            border: `2px solid ${theme.accent}`,
            boxShadow: "0 10px 26px rgba(0, 0, 0, 0.65)",
            transform: `scale(${spring({
              frame: Math.max(0, frame - (beatIndex === 0 ? 52 : 4)),
              fps,
              config: { damping: 15, stiffness: 260, mass: 0.6 },
            }).toFixed(3)})`,
          }}
        >
          <span
            style={{
              fontFamily: "'Archivo Black', 'Montserrat', sans-serif",
              fontSize: 24,
              fontWeight: 900,
              color: theme.accent,
              letterSpacing: "0.02em",
              textTransform: "uppercase",
            }}
          >
            {beat.highlightStat}
          </span>
        </div>
      ) : null}

      {/* Opening Card Overlay (Beat 0 only, per newsStyle) */}
      {beatIndex === 0 ? (
        newsStyle === "genz-culture" ? (
          <GenZIntroOverlay
            headline={headline}
            categoryLabel={theme.label}
            regionLabel={regionLabel}
            frame={frame}
            fps={fps}
          />
        ) : newsStyle === "tabloid-brief" || newsStyle === "deep-brief" ? (
          <TabloidIntroOverlay
            headline={headline}
            categoryLabel={regionLabel ? `${theme.label} · ${regionLabel}` : theme.label}
            frame={frame}
            fps={fps}
          />
        ) : newsStyle === "direct-clip" ? (
          <DirectClipHeadlineOverlay headline={headline} frame={frame} />
        ) : (
          <OpeningTitleGridOverlay headline={headline} frame={frame} />
        )
      ) : null}

      {/* Sleek Glass Lower-Third Broadcast Nameplate */}
      {showLowerThird ? (
        <div
          style={{
            position: "absolute",
            left: 44,
            bottom: 392,
            maxWidth: 780,
            zIndex: 26,
            display: "inline-flex",
            alignItems: "stretch",
            gap: 12,
            padding: "8px 16px 8px 12px",
            borderRadius: 10,
            backgroundColor: "rgba(10, 12, 18, 0.78)",
            border: "1px solid rgba(255, 255, 255, 0.14)",
            boxShadow: "0 10px 28px rgba(0, 0, 0, 0.62)",
            backdropFilter: "blur(6px)",
            pointerEvents: "none",
            opacity: interpolate(ltSpring, [0, 1], [0, 1]),
            transform: `translateY(${interpolate(ltSpring, [0, 1], [14, 0]).toFixed(1)}px)`,
          }}
        >
          <div
            style={{
              width: 5,
              backgroundColor: theme.primary,
              borderRadius: 2,
              flexShrink: 0,
            }}
          />
          <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
            <div
              style={{
                fontFamily: "'Montserrat', 'Inter', sans-serif",
                fontWeight: 900,
                fontSize: 30,
                lineHeight: 1.12,
                color: "#FFFFFF",
                textShadow: "0 2px 10px rgba(0, 0, 0, 0.9)",
              }}
            >
              {displayName}
            </div>
            {displayRole ? (
              <div
                style={{
                  fontFamily: "'Montserrat', 'Inter', sans-serif",
                  fontWeight: 700,
                  fontSize: 19,
                  lineHeight: 1.2,
                  color: "rgba(255, 255, 255, 0.86)",
                  textShadow: "0 2px 8px rgba(0, 0, 0, 0.9)",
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
            ...(newsStyle === "tabloid-brief" ||
            newsStyle === "deep-brief" ||
            newsStyle === "genz-culture"
              ? { top: 78, right: 44 }
              : { bottom: 126, right: 44 }),
            zIndex: 26,
            pointerEvents: "none",
            fontFamily: "'JetBrains Mono', monospace",
            fontWeight: 700,
            fontSize: 14,
            letterSpacing: "0.08em",
            textTransform: "uppercase",
            color: "rgba(255, 255, 255, 0.72)",
            textShadow: "0 2px 8px rgba(0, 0, 0, 0.85)",
          }}
        >
          {newsStyle === "tabloid-brief" ||
          newsStyle === "deep-brief" ||
          newsStyle === "genz-culture"
            ? creditText
            : `SOURCE · ${creditText}`}
        </div>
      ) : null}

      {/* Clean Compact Broadcast Captions (hidden during opening splash) */}
      {!(
        beatIndex === 0 &&
        (newsStyle === "tabloid-brief" ||
          newsStyle === "deep-brief" ||
          newsStyle === "genz-culture") &&
        frame < 52
      ) ? (
        <NewsCaptionsOverlay
          pages={fallbackCaptions}
          frame={frame}
          fps={fps}
          accentColor={theme.accent}
        />
      ) : null}

      {/* Synchronized Narration Audio (suppressed when direct clip keeps original audio) */}
      {audioSrc && !keepOriginal ? <Audio src={audioSrc} volume={1.0} /> : null}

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

function buildSpeechFrameIntervals(beats: NewsBeat[], fps: number): Array<[number, number]> {
  const intervals: Array<[number, number]> = [];
  let cursorFrame = 0;
  for (let i = 0; i < beats.length; i++) {
    const beat = beats[i];
    const beatDur = Math.max(42, Math.round(beat.durationInFrames || 90));
    const tFrames = getNewsTransitionFrames(beat, beats[i + 1]);
    if (Array.isArray(beat.captions) && beat.captions.length > 0) {
      for (const page of beat.captions) {
        const sFrame = cursorFrame + Math.max(0, Math.floor((page.startMs / 1000) * fps));
        const endMs = Math.max(page.startMs + 150, page.endMs || page.startMs + 450);
        const eFrame = cursorFrame + Math.max(0, Math.ceil((endMs / 1000) * fps));
        if (eFrame > sFrame) intervals.push([sFrame, eFrame]);
      }
    } else if (beat.audioSrc) {
      intervals.push([cursorFrame + 2, cursorFrame + Math.max(4, beatDur - 6)]);
    }
    cursorFrame += Math.max(1, beatDur - tFrames);
  }
  return intervals;
}

function buildKeepOriginalFrameIntervals(beats: NewsBeat[]): Array<[number, number]> {
  const intervals: Array<[number, number]> = [];
  let cursorFrame = 0;
  for (let i = 0; i < beats.length; i++) {
    const beat = beats[i];
    const beatDur = Math.max(42, Math.round(beat.durationInFrames || 90));
    const tFrames = getNewsTransitionFrames(beat, beats[i + 1]);
    if (beat.keepOriginalAudio) {
      intervals.push([cursorFrame, cursorFrame + beatDur]);
    }
    cursorFrame += Math.max(1, beatDur - tFrames);
  }
  return intervals;
}

export const QabNewsShort: React.FC<WorldNewsJobProps> = ({
  category = "world",
  region = "global",
  newsStyle = "tabloid-brief",
  headline = "Breaking Global News",
  sourceName = "QAB News Desk",
  beats = [],
  musicSrc,
  musicBaseVolume = 0.06,
  durationInFrames,
}) => {
  loadBrandFonts();
  const frame = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const theme = CATEGORY_THEME[category] || CATEGORY_THEME.world;
  const regionLabel = REGION_DISPLAY[region] || "";
  const resolvedMusicSrc = resolveMedia(musicSrc);
  const totalFrames = durationInFrames || computeNewsTotalFrames(beats);
  const speechIntervals = React.useMemo(
    () => buildSpeechFrameIntervals(beats, fps || 30),
    [beats, fps]
  );
  const keepOriginalIntervals = React.useMemo(
    () => buildKeepOriginalFrameIntervals(beats),
    [beats]
  );
  const isFullDirectClip = newsStyle === "direct-clip" || beats.every((b) => Boolean(b.keepOriginalAudio));
  const effectiveMusicVolume = isFullDirectClip ? 0 : musicBaseVolume;
  const showTabloidBug =
    (newsStyle === "tabloid-brief" ||
      newsStyle === "deep-brief" ||
      newsStyle === "genz-culture") &&
    frame >= 54;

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
                  regionLabel={regionLabel}
                  sourceName={sourceName}
                  newsStyle={newsStyle}
                />
              </TransitionSeries.Sequence>

              {nextBeat && tFrames > 0
                ? renderNewsTransitionEl(beat.transition, idx, width, height, tFrames)
                : null}
            </React.Fragment>
          );
        })}
      </TransitionSeries>

      {/* Sleek 4px Top Broadcast Progress Bar */}
      <div
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          height: 4,
          backgroundColor: "rgba(255, 255, 255, 0.18)",
          zIndex: 50,
          pointerEvents: "none",
        }}
      >
        <div
          style={{
            height: "100%",
            width: `${Math.min(100, Math.max(0, (frame / Math.max(1, totalFrames)) * 100)).toFixed(2)}%`,
            backgroundColor: newsStyle === "genz-culture" ? "#FACC15" : "#E11D2E",
          }}
        />
      </div>

      {/* Corner Broadcast Bug per News Style */}
      {newsStyle === "genz-culture" ? (
        showTabloidBug ? (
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
              gap: 5,
            }}
          >
            <div style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <span
                style={{
                  fontFamily: "'Montserrat', 'Inter', sans-serif",
                  fontWeight: 900,
                  fontSize: 30,
                  lineHeight: 1,
                  letterSpacing: "-0.04em",
                  color: "#FFFFFF",
                  textShadow: "0 3px 14px rgba(0, 0, 0, 0.78)",
                }}
              >
                QAB
              </span>
              <span
                style={{
                  backgroundColor: "#FACC15",
                  color: "#0A0C10",
                  padding: "4px 10px",
                  borderRadius: 3,
                  fontFamily: "'Montserrat', 'Inter', sans-serif",
                  fontWeight: 900,
                  fontSize: 22,
                  lineHeight: 1,
                  letterSpacing: "0.02em",
                  boxShadow: "0 3px 12px rgba(0, 0, 0, 0.42)",
                }}
              >
                CULTURE
              </span>
            </div>
            {regionLabel ? (
              <div
                style={{
                  fontFamily: "'JetBrains Mono', monospace",
                  fontWeight: 700,
                  fontSize: 13,
                  letterSpacing: "0.12em",
                  color: "rgba(250, 204, 21, 0.92)",
                  textShadow: "0 2px 8px rgba(0, 0, 0, 0.85)",
                }}
              >
                {regionLabel}
              </div>
            ) : null}
          </div>
        ) : null
      ) : newsStyle === "tabloid-brief" || newsStyle === "deep-brief" ? (
        showTabloidBug ? (
          <div
            style={{
              position: "absolute",
              top: 74,
              left: 44,
              zIndex: 40,
              pointerEvents: "none",
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
            }}
          >
            <span
              style={{
                fontFamily: "'Montserrat', 'Inter', sans-serif",
                fontWeight: 900,
                fontSize: 30,
                lineHeight: 1,
                letterSpacing: "-0.04em",
                color: "#FFFFFF",
                textShadow: "0 3px 14px rgba(0, 0, 0, 0.78)",
              }}
            >
              QAB
            </span>
            <span
              style={{
                backgroundColor: "#E11D2E",
                color: "#FFFFFF",
                padding: "4px 10px",
                borderRadius: 2,
                fontFamily: "'Montserrat', 'Inter', sans-serif",
                fontWeight: 900,
                fontSize: 24,
                lineHeight: 1,
                letterSpacing: "0.02em",
                boxShadow: "0 3px 12px rgba(0, 0, 0, 0.42)",
              }}
            >
              NEWS
            </span>
          </div>
        ) : null
      ) : newsStyle === "direct-clip" ? (
        <div
          style={{
            position: "absolute",
            top: 74,
            right: 44,
            zIndex: 40,
            pointerEvents: "none",
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
          }}
        >
          <span
            style={{
              fontFamily: "'Montserrat', 'Inter', sans-serif",
              fontWeight: 900,
              fontSize: 28,
              lineHeight: 1,
              letterSpacing: "-0.04em",
              color: "#FFFFFF",
              textShadow: "0 3px 14px rgba(0, 0, 0, 0.78)",
            }}
          >
            QAB
          </span>
          <span
            style={{
              backgroundColor: "#E11D2E",
              color: "#FFFFFF",
              padding: "4px 9px",
              borderRadius: 2,
              fontFamily: "'Montserrat', 'Inter', sans-serif",
              fontWeight: 900,
              fontSize: 22,
              lineHeight: 1,
              letterSpacing: "0.02em",
              boxShadow: "0 3px 12px rgba(0, 0, 0, 0.42)",
            }}
          >
            NEWS
          </span>
        </div>
      ) : (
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
      )}

      {totalFrames > 75 && frame >= Math.max(0, totalFrames - 60) ? (
        <div
          style={{
            position: "absolute",
            bottom: 132,
            left: 44,
            zIndex: 42,
            pointerEvents: "none",
            display: "inline-flex",
            alignItems: "center",
            gap: 8,
            padding: "6px 14px",
            borderRadius: 8,
            backgroundColor: "rgba(10, 12, 18, 0.86)",
            border: `1.5px solid ${theme.accent}`,
            opacity: interpolate(frame, [Math.max(0, totalFrames - 60), Math.max(1, totalFrames - 48)], [0, 1], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            }),
          }}
        >
          <span
            style={{
              fontFamily: "'Montserrat', 'Inter', sans-serif",
              fontWeight: 900,
              fontSize: 16,
              color: "#FFFFFF",
              letterSpacing: "0.04em",
            }}
          >
            QAB · @qabid1 · Follow for Daily News
          </span>
        </div>
      ) : null}

      {(newsStyle === "motion-graphics" || newsStyle === "animated-story") ? (
        <ShortMotionHudOverlay
          aspect="9:16"
          accentColor={theme.accent}
          durationInFrames={totalFrames}
        />
      ) : null}

      {resolvedMusicSrc && effectiveMusicVolume > 0 ? (
        <Audio
          src={resolvedMusicSrc}
          loop
          volume={(f) => {
            const safeBase = Math.max(0, Math.min(1, Number(effectiveMusicVolume) || 0));
            let env = 1.0;
            if (f < 15) {
              env = interpolate(f, [0, 15], [0, 1], {
                extrapolateLeft: "clamp",
                extrapolateRight: "clamp",
              });
            } else {
              const fadeOutStart = Math.max(0, totalFrames - 18);
              if (f >= fadeOutStart) {
                env = interpolate(f, [fadeOutStart, totalFrames], [1, 0], {
                  extrapolateLeft: "clamp",
                  extrapolateRight: "clamp",
                });
              }
            }
            if (keepOriginalIntervals.some(([s, e]) => f >= s && f <= e)) {
              return 0;
            }
            const isSpeaking = speechIntervals.some(([s, e]) => f >= s && f <= e);
            const inOutroSwell = totalFrames > 75 && f >= Math.max(0, totalFrames - 60);
            const duckMult = inOutroSwell && !isSpeaking ? 1.35 : isSpeaking ? 0.72 : 1.18;
            return Math.max(0, Math.min(1, safeBase * env * duckMult));
          }}
        />
      ) : null}
    </AbsoluteFill>
  );
};
