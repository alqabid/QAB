import React from "react";
import {
  AbsoluteFill,
  Audio,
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
  VerifiedSocial,
} from "./types";

const TRANSITION_FRAMES = 14;
const CREDITS_FRAMES = 105;

const TONE_PALETTES: Record<
  DocumentaryTone,
  { accent: string; bgGlow: string; surface: string; kicker: string }
> = {
  investigative: {
    accent: "#EF4444",
    bgGlow: "radial-gradient(circle at 22% 20%, rgba(239,68,68,0.16) 0%, transparent 55%)",
    surface: "rgba(12, 15, 22, 0.84)",
    kicker: "INVESTIGATIVE FILE",
  },
  prestige: {
    accent: "#F59E0B",
    bgGlow: "radial-gradient(circle at 75% 22%, rgba(245,158,11,0.14) 0%, transparent 55%)",
    surface: "rgba(13, 15, 20, 0.84)",
    kicker: "DOCUMENTARY FEATURE",
  },
  "rise-and-fall": {
    accent: "#F97316",
    bgGlow: "radial-gradient(circle at 50% 15%, rgba(249,115,22,0.16) 0%, transparent 60%)",
    surface: "rgba(14, 14, 18, 0.86)",
    kicker: "CHRONICLE",
  },
  "tech-empire": {
    accent: "#38BDF8",
    bgGlow: "radial-gradient(circle at 25% 25%, rgba(56,189,248,0.15) 0%, transparent 58%)",
    surface: "rgba(9, 14, 24, 0.84)",
    kicker: "CASE STUDY",
  },
};

const SFX_MAP = {
  whoosh: "audio/whoosh.mp3",
  boom: "audio/vine-boom.mp3",
  pop: "audio/pop-ding.mp3",
} as const;

function resolveAsset(src?: string): string {
  if (!src) return "";
  if (src.startsWith("data:") || src.startsWith("http")) return src;
  return staticFile(src);
}

export function computeDocumentaryTotalFrames(beats: DocumentaryBeat[] = []): number {
  if (!Array.isArray(beats) || beats.length === 0) return 300;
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
        width: 58,
        height: 58,
        borderRadius: 16,
        background: `${color}22`,
        border: `1.5px solid ${color}66`,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        fontFamily: "Montserrat, sans-serif",
        fontWeight: 900,
        fontSize: 26,
        color: "#FFFFFF",
      }}
    >
      {glyphMap[platform] || "•"}
    </div>
  );
};

const DocumentaryBackdrop: React.FC<{
  bgVideoSrc?: string;
  bgVideoStartFrame?: number;
  bgVideoDurationFrames?: number;
  bgImageSrc?: string;
  blur?: boolean;
  dimOpacity?: number;
  zoomMotion?: boolean;
}> = ({
  bgVideoSrc,
  bgVideoStartFrame = 0,
  bgVideoDurationFrames = 300,
  bgImageSrc,
  blur = false,
  dimOpacity = 0.35,
  zoomMotion = true,
}) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const scale = zoomMotion
    ? interpolate(frame, [0, Math.max(1, durationInFrames)], [1.02, 1.1], {
        extrapolateRight: "clamp",
      })
    : 1.03;

  const videoUrl = resolveAsset(bgVideoSrc);
  const imgUrl = resolveAsset(bgImageSrc);
  const safeLoopFrames = Math.max(60, Math.floor(Number(bgVideoDurationFrames) || 300) - 10);

  return (
    <AbsoluteFill style={{ overflow: "hidden", backgroundColor: "#080A0F" }}>
      {videoUrl ? (
        <Loop durationInFrames={safeLoopFrames} layout="none">
          <OffthreadVideo
            src={videoUrl}
            startFrom={Math.max(0, Number(bgVideoStartFrame) || 0)}
            muted
            style={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
              transform: `scale(${blur ? 1.08 : scale})`,
              filter: blur ? "blur(18px) saturate(0.85)" : "contrast(1.04) saturate(0.95)",
            }}
          />
        </Loop>
      ) : imgUrl ? (
        <Img
          src={imgUrl}
          style={{
            width: "100%",
            height: "100%",
            objectFit: "cover",
            transform: `scale(${blur ? 1.08 : scale})`,
            filter: blur ? "blur(18px) saturate(0.85)" : "contrast(1.05) saturate(0.92)",
          }}
        />
      ) : (
        <AbsoluteFill
          style={{
            background:
              "radial-gradient(circle at 50% 35%, #182032 0%, #0B0E16 62%, #06080C 100%)",
          }}
        />
      )}

      {/* Subtle architectural editorial grid */}
      <AbsoluteFill
        style={{
          backgroundImage:
            "linear-gradient(rgba(255,255,255,0.028) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.028) 1px, transparent 1px)",
          backgroundSize: "72px 72px",
          opacity: 0.55,
        }}
      />

      {/* Cinematic dim + vignette */}
      <AbsoluteFill
        style={{
          background: `linear-gradient(180deg, rgba(6,8,12,${dimOpacity * 0.85}) 0%, rgba(6,8,12,${dimOpacity * 0.55}) 48%, rgba(6,8,12,${Math.min(0.94, dimOpacity + 0.35)}) 100%)`,
        }}
      />
    </AbsoluteFill>
  );
};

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
        bottom: 54,
        left: 0,
        right: 0,
        display: "flex",
        justifyContent: "center",
        pointerEvents: "none",
        zIndex: 35,
      }}
    >
      <div
        style={{
          maxWidth: 1280,
          padding: "12px 26px",
          borderRadius: 14,
          background: "rgba(8, 10, 15, 0.78)",
          border: "1px solid rgba(255,255,255,0.12)",
          backdropFilter: "blur(8px)",
          boxShadow: "0 12px 34px rgba(0,0,0,0.45)",
          textAlign: "center",
          lineHeight: 1.35,
        }}
      >
        {activePage.words.map((w, idx) => {
          const isActive = currentMs >= w.startMs && currentMs <= w.endMs;
          const color = isActive
            ? accentColor
            : w.emphasis === "crimson"
              ? "#FCA5A5"
              : w.emphasis === "volt"
                ? "#FDE047"
                : "#F8FAFC";
          return (
            <span
              key={`${idx}-${w.text}`}
              style={{
                fontFamily: "Montserrat, sans-serif",
                fontWeight: isActive ? 900 : 700,
                fontSize: 34,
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

  const barScale = spring({ frame, fps, config: { damping: 18, stiffness: 110 } });
  const textSlide = interpolate(barScale, [0, 1], [28, 0]);

  return (
    <AbsoluteFill
      style={{
        backgroundColor: "rgba(7, 9, 14, 0.94)",
        opacity: openerOpacity,
        justifyContent: "center",
        padding: "0 140px",
        zIndex: 30,
      }}
    >
      <div
        style={{
          fontFamily: "JetBrains Mono, monospace",
          fontSize: 22,
          letterSpacing: "0.22em",
          color: accentColor,
          marginBottom: 18,
          transform: `translateY(${textSlide}px)`,
        }}
      >
        CHAPTER {String(beat.chapterIndex).padStart(2, "0")}
        {beat.chapterEra ? `  //  ${beat.chapterEra.toUpperCase()}` : ""}
      </div>
      <div
        style={{
          width: `${Math.round(barScale * 220)}px`,
          height: 4,
          backgroundColor: accentColor,
          marginBottom: 24,
        }}
      />
      <div
        style={{
          fontFamily: "DM Serif Display, Georgia, serif",
          fontSize: 82,
          lineHeight: 1.06,
          color: "#F8FAFC",
          maxWidth: 1380,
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
  tone: DocumentaryTone;
  showCaptions: boolean;
}> = ({ beat, accentColor, tone, showCaptions }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const palette = TONE_PALETTES[tone] || TONE_PALETTES.investigative;
  const enter = spring({ frame, fps, config: { damping: 20, stiffness: 110 } });
  const slideUp = interpolate(enter, [0, 1], [30, 0]);

  const citationBadge = beat.citationLabel ? (
    <div
      style={{
        position: "absolute",
        top: 42,
        right: 54,
        padding: "8px 16px",
        borderRadius: 999,
        background: "rgba(10, 12, 18, 0.78)",
        border: "1px solid rgba(255,255,255,0.16)",
        fontFamily: "JetBrains Mono, monospace",
        fontSize: 16,
        color: "#CBD5E1",
        letterSpacing: "0.06em",
        zIndex: 22,
      }}
    >
      SOURCE · {beat.citationLabel}
    </div>
  ) : null;

  return (
    <AbsoluteFill>
      {/* Background visual depending on layout */}
      {beat.layout === "cinematic-video" ? (
        <DocumentaryBackdrop
          bgVideoSrc={beat.bgVideoSrc}
          bgVideoStartFrame={beat.bgVideoStartFrame}
          bgVideoDurationFrames={beat.bgVideoDurationFrames}
          bgImageSrc={beat.bgImageSrc}
          dimOpacity={0.28}
        />
      ) : (
        <DocumentaryBackdrop
          bgVideoSrc={beat.bgVideoSrc}
          bgVideoStartFrame={beat.bgVideoStartFrame}
          bgVideoDurationFrames={beat.bgVideoDurationFrames}
          bgImageSrc={beat.bgImageSrc}
          blur
          dimOpacity={0.62}
          zoomMotion={false}
        />
      )}

      <AbsoluteFill style={{ background: palette.bgGlow }} />
      {citationBadge}

      {/* Layout 1: Cinematic Full-Bleed Video / Editorial Frame */}
      {beat.layout === "cinematic-video" && (
        <div
          style={{
            position: "absolute",
            left: 72,
            bottom: showCaptions ? 156 : 74,
            opacity: enter,
            transform: `translateY(${slideUp}px)`,
            maxWidth: 920,
            zIndex: 20,
          }}
        >
          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 10,
              padding: "6px 14px",
              borderRadius: 6,
              background: accentColor,
              color: "#090B10",
              fontFamily: "JetBrains Mono, monospace",
              fontSize: 16,
              fontWeight: 700,
              letterSpacing: "0.1em",
              marginBottom: 12,
            }}
          >
            CHAPTER {String(beat.chapterIndex).padStart(2, "0")} · {beat.chapterTitle.toUpperCase()}
          </div>
          {beat.onScreenTitle && (
            <div
              style={{
                fontFamily: "Montserrat, sans-serif",
                fontWeight: 900,
                fontSize: 48,
                lineHeight: 1.1,
                color: "#FFFFFF",
                textShadow: "0 8px 28px rgba(0,0,0,0.75)",
              }}
            >
              {beat.onScreenTitle}
            </div>
          )}
          {beat.mediaCredit && (
            <div
              style={{
                marginTop: 8,
                fontFamily: "JetBrains Mono, monospace",
                fontSize: 15,
                color: "rgba(255,255,255,0.68)",
              }}
            >
              {beat.mediaCredit}
            </div>
          )}
        </div>
      )}

      {/* Layout 2: Modern Editorial Split Dossier */}
      {beat.layout === "dossier-split" && (
        <AbsoluteFill
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "92px 84px 136px",
            gap: 48,
            zIndex: 20,
          }}
        >
          <div
            style={{
              flex: "1.18",
              height: "100%",
              borderRadius: 24,
              overflow: "hidden",
              border: "1px solid rgba(255,255,255,0.14)",
              boxShadow: "0 24px 60px rgba(0,0,0,0.55)",
              backgroundColor: "#0B0E15",
              position: "relative",
              transform: `scale(${interpolate(enter, [0, 1], [0.95, 1])})`,
              opacity: enter,
            }}
          >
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
                  transform: `scale(${interpolate(frame, [0, 180], [1.0, 1.07], { extrapolateRight: "clamp" })})`,
                }}
              />
            ) : (
              <AbsoluteFill
                style={{
                  background: "linear-gradient(135deg, #161C2B 0%, #0C0F18 100%)",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <span
                  style={{
                    fontFamily: "JetBrains Mono, monospace",
                    fontSize: 22,
                    color: "rgba(255,255,255,0.45)",
                  }}
                >
                  DOSSIER ARCHIVE // CH.{String(beat.chapterIndex).padStart(2, "0")}
                </span>
              </AbsoluteFill>
            )}
          </div>

          <div
            style={{
              flex: "0.92",
              padding: "42px 44px",
              borderRadius: 24,
              background: palette.surface,
              border: "1px solid rgba(255,255,255,0.14)",
              boxShadow: "0 24px 55px rgba(0,0,0,0.45)",
              opacity: enter,
              transform: `translateY(${slideUp}px)`,
            }}
          >
            <div
              style={{
                fontFamily: "JetBrains Mono, monospace",
                fontSize: 17,
                letterSpacing: "0.18em",
                color: accentColor,
                marginBottom: 14,
              }}
            >
              {palette.kicker} // CH. {String(beat.chapterIndex).padStart(2, "0")}
            </div>
            <div
              style={{
                fontFamily: "DM Serif Display, Georgia, serif",
                fontSize: 52,
                lineHeight: 1.08,
                color: "#F8FAFC",
                marginBottom: 22,
              }}
            >
              {beat.onScreenTitle || beat.chapterTitle}
            </div>
            {beat.quoteText ? (
              <div
                style={{
                  borderLeft: `4px solid ${accentColor}`,
                  paddingLeft: 20,
                  marginBottom: 20,
                }}
              >
                <div
                  style={{
                    fontFamily: "Montserrat, sans-serif",
                    fontSize: 27,
                    fontWeight: 600,
                    fontStyle: "italic",
                    color: "#E2E8F0",
                    lineHeight: 1.4,
                  }}
                >
                  “{beat.quoteText}”
                </div>
                {beat.quoteAuthor && (
                  <div
                    style={{
                      marginTop: 10,
                      fontFamily: "JetBrains Mono, monospace",
                      fontSize: 17,
                      color: accentColor,
                    }}
                  >
                    — {beat.quoteAuthor}
                  </div>
                )}
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                {(beat.bullets?.length ? beat.bullets : [beat.narration.slice(0, 145)]).slice(0, 3).map((b, i) => (
                  <div
                    key={i}
                    style={{
                      display: "flex",
                      alignItems: "flex-start",
                      gap: 14,
                      fontFamily: "Montserrat, sans-serif",
                      fontSize: 24,
                      lineHeight: 1.4,
                      color: "#E2E8F0",
                    }}
                  >
                    <span style={{ color: accentColor, fontWeight: 900 }}>▸</span>
                    <span>{b}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </AbsoluteFill>
      )}

      {/* Layout 3: Verified Social Spotlight Card */}
      {beat.layout === "social-spotlight" && (
        <AbsoluteFill
          style={{
            alignItems: "center",
            justifyContent: "center",
            padding: "80px 120px 140px",
            zIndex: 20,
          }}
        >
          <div
            style={{
              width: "100%",
              maxWidth: 1120,
              padding: "46px 56px",
              borderRadius: 28,
              background: "rgba(12, 16, 24, 0.88)",
              border: `1.5px solid ${accentColor}55`,
              boxShadow: `0 28px 80px rgba(0,0,0,0.6), 0 0 80px ${accentColor}1A`,
              opacity: enter,
              transform: `translateY(${slideUp}px)`,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 26 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
                <PlatformGlyph platform={beat.social?.platform || "x"} color={accentColor} />
                <div>
                  <div
                    style={{
                      fontFamily: "Montserrat, sans-serif",
                      fontWeight: 900,
                      fontSize: 40,
                      color: "#FFFFFF",
                    }}
                  >
                    {beat.social?.handle || beat.onScreenTitle}
                  </div>
                  <div
                    style={{
                      fontFamily: "JetBrains Mono, monospace",
                      fontSize: 18,
                      color: "#94A3B8",
                    }}
                  >
                    {beat.social?.label || "Official Account"} · {beat.social?.verifiedSource || "Verified"}
                  </div>
                </div>
              </div>
              <div
                style={{
                  padding: "8px 18px",
                  borderRadius: 999,
                  background: "rgba(16, 185, 129, 0.16)",
                  border: "1px solid rgba(16, 185, 129, 0.55)",
                  fontFamily: "JetBrains Mono, monospace",
                  fontSize: 17,
                  fontWeight: 700,
                  color: "#34D399",
                }}
              >
                ✓ LEGIT ACCOUNT
              </div>
            </div>

            <div
              style={{
                fontFamily: "DM Serif Display, Georgia, serif",
                fontSize: 46,
                lineHeight: 1.14,
                color: "#F8FAFC",
                marginBottom: 16,
              }}
            >
              {beat.onScreenTitle || beat.chapterTitle}
            </div>

            {beat.social?.bio && (
              <div
                style={{
                  fontFamily: "Montserrat, sans-serif",
                  fontSize: 23,
                  lineHeight: 1.45,
                  color: "#CBD5E1",
                  marginBottom: 16,
                }}
              >
                {beat.social.bio}
              </div>
            )}

            <div
              style={{
                display: "flex",
                gap: 24,
                fontFamily: "JetBrains Mono, monospace",
                fontSize: 18,
                color: accentColor,
              }}
            >
              {beat.social?.followers && <span>{beat.social.followers} FOLLOWERS</span>}
              {beat.social?.url && <span style={{ color: "#94A3B8" }}>{beat.social.url}</span>}
            </div>
          </div>
        </AbsoluteFill>
      )}

      {/* Layout 4: Animated Chronological Timeline Arc */}
      {beat.layout === "timeline-arc" && (
        <AbsoluteFill
          style={{
            justifyContent: "center",
            padding: "90px 110px 150px",
            zIndex: 20,
          }}
        >
          <div
            style={{
              fontFamily: "JetBrains Mono, monospace",
              fontSize: 20,
              letterSpacing: "0.2em",
              color: accentColor,
              marginBottom: 12,
              opacity: enter,
            }}
          >
            CHRONOLOGY // {beat.chapterEra || beat.chapterTitle.toUpperCase()}
          </div>
          <div
            style={{
              fontFamily: "DM Serif Display, Georgia, serif",
              fontSize: 64,
              lineHeight: 1.08,
              color: "#FFFFFF",
              marginBottom: 62,
              maxWidth: 1320,
              opacity: enter,
              transform: `translateY(${slideUp}px)`,
            }}
          >
            {beat.onScreenTitle || beat.chapterTitle}
          </div>

          <div style={{ position: "relative", paddingTop: 28 }}>
            <div
              style={{
                position: "absolute",
                top: 44,
                left: 0,
                right: 0,
                height: 4,
                background: "rgba(255,255,255,0.14)",
              }}
            />
            <div
              style={{
                position: "absolute",
                top: 44,
                left: 0,
                width: `${Math.round(enter * 100)}%`,
                height: 4,
                background: accentColor,
              }}
            />
            <div style={{ display: "flex", justifyContent: "space-between", gap: 28 }}>
              {(beat.timelineNodes?.length
                ? beat.timelineNodes
                : [
                    { year: beat.chapterEra || "ORIGIN", label: beat.chapterTitle, active: true },
                    { year: "IMPACT", label: beat.onScreenTitle || "Turning Point" },
                  ]
              )
                .slice(0, 4)
                .map((node, i) => (
                  <div
                    key={i}
                    style={{
                      flex: 1,
                      paddingTop: 42,
                      position: "relative",
                      opacity: enter,
                    }}
                  >
                    <div
                      style={{
                        position: "absolute",
                        top: 6,
                        left: 0,
                        width: 24,
                        height: 24,
                        borderRadius: "50%",
                        background: node.active ? accentColor : "#1E293B",
                        border: `3px solid ${node.active ? "#FFFFFF" : accentColor}`,
                        boxShadow: node.active ? `0 0 24px ${accentColor}` : "none",
                      }}
                    />
                    <div
                      style={{
                        fontFamily: "JetBrains Mono, monospace",
                        fontWeight: 700,
                        fontSize: 30,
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
                        lineHeight: 1.35,
                        color: "#CBD5E1",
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

      {/* Layout 5: Kinetic Stat Impact Showcase */}
      {beat.layout === "stat-impact" && (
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
              fontSize: 20,
              letterSpacing: "0.22em",
              color: accentColor,
              marginBottom: 18,
              opacity: enter,
            }}
          >
            {beat.chapterTitle.toUpperCase()}
          </div>
          <div
            style={{
              fontFamily: "Anton, Impact, sans-serif",
              fontSize: 156,
              lineHeight: 0.96,
              color: "#FFFFFF",
              letterSpacing: "0.02em",
              textShadow: `0 18px 60px ${accentColor}55`,
              transform: `scale(${interpolate(enter, [0, 1], [0.88, 1])})`,
              opacity: enter,
            }}
          >
            {beat.statValue || beat.chapterEra || "KEY FACT"}
          </div>
          <div
            style={{
              marginTop: 22,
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

      {showCaptions && <BeatCaptions captions={beat.captions} accentColor={accentColor} />}
      <ChapterOpenerOverlay beat={beat} accentColor={accentColor} />
    </AbsoluteFill>
  );
};

const BibliographyEndCard: React.FC<{
  title: string;
  accentColor: string;
  verifiedSocials: VerifiedSocial[];
  bibliography: BibliographySource[];
}> = ({ title, accentColor, verifiedSocials, bibliography }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const reveal = spring({ frame, fps, config: { damping: 20, stiffness: 100 } });

  return (
    <AbsoluteFill
      style={{
        backgroundColor: "#07090E",
        padding: "84px 100px",
        justifyContent: "space-between",
        opacity: reveal,
      }}
    >
      <div>
        <div
          style={{
            fontFamily: "JetBrains Mono, monospace",
            fontSize: 20,
            letterSpacing: "0.22em",
            color: accentColor,
            marginBottom: 12,
          }}
        >
          VERIFIED ARCHIVE &amp; BIBLIOGRAPHY
        </div>
        <div
          style={{
            fontFamily: "DM Serif Display, Georgia, serif",
            fontSize: 56,
            color: "#FFFFFF",
            marginBottom: 34,
          }}
        >
          {title}
        </div>

        <div style={{ display: "flex", gap: 48 }}>
          <div style={{ flex: 1 }}>
            <div
              style={{
                fontFamily: "JetBrains Mono, monospace",
                fontSize: 17,
                color: "#94A3B8",
                marginBottom: 14,
              }}
            >
              SOURCES &amp; CITATIONS
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              {(bibliography || []).slice(0, 6).map((src) => (
                <div
                  key={src.id}
                  style={{
                    fontFamily: "Montserrat, sans-serif",
                    fontSize: 20,
                    color: "#E2E8F0",
                    lineHeight: 1.35,
                  }}
                >
                  <span style={{ color: accentColor, fontWeight: 800 }}>[{src.id}]</span>{" "}
                  <span style={{ fontWeight: 700 }}>{src.publisher}:</span> {src.title}
                </div>
              ))}
            </div>
          </div>

          <div style={{ width: 520 }}>
            <div
              style={{
                fontFamily: "JetBrains Mono, monospace",
                fontSize: 17,
                color: "#94A3B8",
                marginBottom: 14,
              }}
            >
              VERIFIED OFFICIAL SOCIALS
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              {(verifiedSocials || []).slice(0, 5).map((soc, i) => (
                <div
                  key={i}
                  style={{
                    padding: "12px 16px",
                    borderRadius: 12,
                    background: "rgba(255,255,255,0.04)",
                    border: "1px solid rgba(255,255,255,0.1)",
                    fontFamily: "JetBrains Mono, monospace",
                    fontSize: 18,
                    color: "#F8FAFC",
                  }}
                >
                  <span style={{ color: accentColor }}>{soc.label}:</span> {soc.handle}
                </div>
              ))}
              {(!verifiedSocials || verifiedSocials.length === 0) && (
                <div
                  style={{
                    fontFamily: "Montserrat, sans-serif",
                    fontSize: 20,
                    color: "#94A3B8",
                  }}
                >
                  Full clickable source list available in the description below.
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      <div
        style={{
          fontFamily: "JetBrains Mono, monospace",
          fontSize: 18,
          color: "#64748B",
        }}
      >
        FULL VERIFIED LINKS &amp; CHAPTERS IN DESCRIPTION BELOW
      </div>
    </AbsoluteFill>
  );
};

export const QabDocumentary: React.FC<DocumentaryJobProps> = ({
  title,
  tone = "investigative",
  accentColor,
  brandName = "QAB",
  showCaptions = true,
  beats = [],
  verifiedSocials = [],
  bibliography = [],
  musicSrc,
  musicBaseVolume = 0.12,
}) => {
  loadBrandFonts();
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const activeAccent = accentColor || TONE_PALETTES[tone]?.accent || "#EF4444";

  // Smooth auto-ducking: slightly lower while narrating beats, slightly higher on end card
  const endCardStart = Math.max(0, durationInFrames - CREDITS_FRAMES);
  const bgMusicVolume = interpolate(
    frame,
    [0, 20, Math.max(21, endCardStart - 15), Math.max(22, endCardStart)],
    [musicBaseVolume * 1.4, musicBaseVolume, musicBaseVolume, musicBaseVolume * 1.9],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
  );

  return (
    <AbsoluteFill style={{ backgroundColor: "#07090E", color: "#FFFFFF" }}>
      {musicSrc && <Audio src={resolveAsset(musicSrc)} volume={bgMusicVolume} loop />}

      <TransitionSeries>
        {beats.map((beat, idx) => {
          const beatFrames = Math.max(45, Number(beat.durationInFrames) || 120);
          const sfxFile =
            beat.sfx && beat.sfx !== "none" ? SFX_MAP[beat.sfx] : beat.isChapterOpener ? SFX_MAP.boom : undefined;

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
                {sfxFile && (
                  <Sequence from={0} durationInFrames={36}>
                    <Audio src={staticFile(sfxFile)} volume={0.18} />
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
          <BibliographyEndCard
            title={title}
            accentColor={activeAccent}
            verifiedSocials={verifiedSocials}
            bibliography={bibliography}
          />
        </TransitionSeries.Sequence>
      </TransitionSeries>

      {/* Top-left subtle persistent series tag */}
      <div
        style={{
          position: "absolute",
          top: 38,
          left: 54,
          display: "flex",
          alignItems: "center",
          gap: 10,
          pointerEvents: "none",
          zIndex: 40,
        }}
      >
        <div
          style={{
            width: 9,
            height: 9,
            borderRadius: "50%",
            backgroundColor: activeAccent,
          }}
        />
        <span
          style={{
            fontFamily: "JetBrains Mono, monospace",
            fontSize: 16,
            fontWeight: 700,
            letterSpacing: "0.18em",
            color: "rgba(248, 250, 252, 0.72)",
          }}
        >
          {brandName.toUpperCase()} DOCUMENTARY
        </span>
      </div>

      {/* Bottom 3px progress hairline */}
      <div
        style={{
          position: "absolute",
          bottom: 0,
          left: 0,
          right: 0,
          height: 3,
          background: "rgba(255,255,255,0.08)",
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
