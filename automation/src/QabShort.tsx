import React from "react";
import {
  AbsoluteFill,
  Audio,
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
import { QabCartoonShort } from "./QabCartoonShort";
import { ShortMotionHudOverlay } from "./motion/ShortMotionGraphics";
import type { CaptionPage, ShortJobProps, TimelineSegment } from "./types";

function resolveMedia(src?: string): string | undefined {
  if (!src) return undefined;
  return src.startsWith("http") || src.startsWith("data:") ? src : staticFile(src);
}

export function computeBoxVideoStyle(
  panelW: number,
  panelH: number,
  srcW: number,
  srcH: number,
  box: [number, number, number, number],
  maxZoom = 4.6
): React.CSSProperties {
  const [ymin, xmin, ymax, xmax] = box;
  const boxW = Math.max(0.1, (xmax - xmin) / 1000);
  const boxH = Math.max(0.12, (ymax - ymin) / 1000);
  const cx = (xmin + xmax) / 2000;
  const cy = (ymin + ymax) / 2000;
  const srcAspect = Math.max(0.5, (srcW || 1920) / Math.max(1, srcH || 1080));

  let vidW = Math.min(
    panelW * maxZoom,
    Math.max(panelW, panelW / boxW, (panelH / boxH) * srcAspect)
  );
  let vidH = vidW / srcAspect;
  if (vidH < panelH) {
    vidH = panelH;
    vidW = vidH * srcAspect;
  }

  const left = Math.max(panelW - vidW, Math.min(0, panelW / 2 - cx * vidW));
  const top = Math.max(panelH - vidH, Math.min(0, panelH / 2 - cy * vidH));

  return {
    position: "absolute",
    width: Math.round(vidW),
    height: Math.round(vidH),
    left: Math.round(left),
    top: Math.round(top),
    maxWidth: "none",
    maxHeight: "none",
  };
}

const CaptionOverlay: React.FC<{
  pages: CaptionPage[];
  currentMs: number;
  frame: number;
  fps: number;
  topPx?: number;
}> = ({ pages, currentMs, frame, fps, topPx = 860 }) => {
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
        left: 80,
        right: 80,
        height: 220,
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        justifyContent: "center",
        gap: "10px 22px",
        zIndex: 10,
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
              fontSize: 80,
              lineHeight: 1.06,
              letterSpacing: "0.02em",
              textTransform: "uppercase",
              color: fillColor,
              WebkitTextStroke: "16px #000000",
              paintOrder: "stroke fill",
              filter: "drop-shadow(0 6px 14px rgba(0, 0, 0, 0.9))",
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

const SegmentView: React.FC<{ segment: TimelineSegment }> = ({ segment }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const currentMs = (frame / fps) * 1000;

  let activeScale = 1;
  let shakeX = 0;
  let shakeY = 0;

  for (const pulse of segment.zoomPulses || []) {
    if (frame >= pulse.startFrame && frame <= pulse.startFrame + pulse.durationFrames) {
      const localFrame = frame - pulse.startFrame;
      const half = Math.max(4, Math.floor(pulse.durationFrames / 2));
      const punch =
        localFrame < half
          ? spring({ frame: localFrame, fps, config: { damping: 14, stiffness: 260 } })
          : interpolate(localFrame, [half, pulse.durationFrames], [1, 0], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            });
      const cappedScale = Math.min(1.12, pulse.scale);
      activeScale = Math.max(activeScale, 1 + (cappedScale - 1) * punch);

      if (localFrame < 8 && pulse.shakePx > 0) {
        const decay = 1 - localFrame / 8;
        const cappedShake = Math.min(4, pulse.shakePx);
        shakeX = Math.sin(localFrame * 2.7) * cappedShake * decay;
        shakeY = Math.cos(localFrame * 3.4) * cappedShake * decay;
      }
    }
  }

  // Smooth Ken Burns drift on VO preview / news B-roll segments
  const isNarratedVisual =
    segment.kind === "vo-intro" ||
    segment.kind === "vo-bridge" ||
    segment.kind === "vo-outro" ||
    segment.kind === "news-broll";

  if (isNarratedVisual && segment.durationFrames > 1) {
    const drift = interpolate(frame, [0, segment.durationFrames], [1.0, 1.07], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    });
    activeScale = Math.max(activeScale, drift);
  }

  // Crisp 7-frame zoom-whip + subtle flash on segment entry
  let entryBrightness = 1;
  if (segment.transitionIn === "whip" && frame < 7) {
    const whipScale = interpolate(frame, [0, 6], [1.12, 1.0], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    });
    activeScale = Math.max(activeScale, whipScale);
    entryBrightness = interpolate(frame, [0, 6], [1.18, 1.0], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    });
  }

  const videoSrc = resolveMedia(segment.videoSrc);
  const secondaryVideoSrc = resolveMedia(segment.secondaryVideoSrc || segment.videoSrc);
  const voSrc = resolveMedia(segment.voSrc);
  const startFromA = Math.max(0, Math.round(segment.videoStartFromFrame || 0));
  const startFromB = Math.max(
    0,
    Math.round(segment.secondaryStartFromFrame ?? segment.videoStartFromFrame ?? 0)
  );
  const gradeFilter = "contrast(1.06) saturate(1.1)";
  const filterStyle =
    entryBrightness > 1.005
      ? `brightness(${entryBrightness.toFixed(3)}) ${gradeFilter}`
      : gradeFilter;
  const srcW = segment.sourceWidth || 1920;
  const srcH = segment.sourceHeight || 1080;
  const hasFacecamSplit = segment.layout === "split" && Boolean(segment.facecamBox);
  const faceCx = segment.facecamBox
    ? (segment.facecamBox[1] + segment.facecamBox[3]) / 2000
    : 0.5;
  const gamePosX = faceCx < 0.35 ? 62 : faceCx > 0.65 ? 38 : 50;

  let trackX = segment.faceFocus ? segment.faceFocus[0] : 50;
  let trackY = segment.faceFocus ? segment.faceFocus[1] : 42;
  const ft = segment.faceTrack;
  if (ft && ft.length > 0) {
    if (frame <= ft[0].frame || ft.length === 1) {
      trackX = ft[0].xPct;
      trackY = ft[0].yPct;
    } else if (frame >= ft[ft.length - 1].frame) {
      trackX = ft[ft.length - 1].xPct;
      trackY = ft[ft.length - 1].yPct;
    } else {
      for (let i = 0; i < ft.length - 1; i++) {
        const a = ft[i];
        const b = ft[i + 1];
        if (frame >= a.frame && frame <= b.frame) {
          const span = Math.max(1, b.frame - a.frame);
          const t = (frame - a.frame) / span;
          trackX = a.xPct + (b.xPct - a.xPct) * t;
          trackY = a.yPct + (b.yPct - a.yPct) * t;
          break;
        }
      }
    }
  }
  const fullFocusPos = `${trackX.toFixed(1)}% ${trackY.toFixed(1)}%`;
  const captionTopPx = segment.layout === "cinema" ? 1135 : hasFacecamSplit ? 705 : 860;

  return (
    <AbsoluteFill style={{ backgroundColor: "#000000", overflow: "hidden", filter: filterStyle }}>
      {segment.layout === "cinema" && videoSrc ? (
        <AbsoluteFill style={{ backgroundColor: "#050609" }}>
          {/* Ambient Cinema Backdrop (muted, heavily blurred) */}
          <OffthreadVideo
            src={videoSrc}
            startFrom={startFromA}
            muted
            style={{
              position: "absolute",
              inset: 0,
              width: "100%",
              height: "100%",
              objectFit: "cover",
              transform: "scale(1.18)",
              filter: "blur(26px) brightness(0.36) saturate(1.18)",
            }}
          />
          {/* Centered Uncropped Widescreen Cinema Showcase Frame */}
          <div
            style={{
              position: "absolute",
              top: 430,
              left: 0,
              width: 1080,
              height: 675,
              overflow: "hidden",
              borderTop: "2px solid rgba(255, 255, 255, 0.22)",
              borderBottom: "2px solid rgba(255, 255, 255, 0.22)",
              boxShadow: "0 28px 80px rgba(0, 0, 0, 0.85)",
              backgroundColor: "#000000",
            }}
          >
            <OffthreadVideo
              src={videoSrc}
              startFrom={startFromA}
              muted={segment.videoVolume <= 0}
              volume={segment.videoVolume}
              style={{
                width: "100%",
                height: "100%",
                objectFit: "cover",
                objectPosition: fullFocusPos,
                transform: `translate(${shakeX}px, ${shakeY}px) scale(${activeScale})`,
              }}
            />
          </div>
        </AbsoluteFill>
      ) : segment.layout === "split" && videoSrc ? (
        hasFacecamSplit && segment.facecamBox ? (
          <div
            style={{
              width: "100%",
              height: "100%",
              display: "flex",
              flexDirection: "column",
              backgroundColor: "#000000",
            }}
          >
            {/* Top 40% (768px): locked tightly onto the streamer's facecam corner/side */}
            <div
              style={{
                width: 1080,
                height: 768,
                overflow: "hidden",
                borderBottom: "3px solid #000000",
                position: "relative",
              }}
            >
              <OffthreadVideo
                src={videoSrc}
                startFrom={startFromA}
                muted
                style={{
                  ...computeBoxVideoStyle(1080, 768, srcW, srcH, segment.facecamBox, 4.8),
                  transform: `translate(${shakeX}px, ${shakeY}px) scale(${activeScale})`,
                }}
              />
            </div>
            {/* Bottom 60% (1152px): gameplay focus excluding the facecam overlay */}
            <div
              style={{
                width: 1080,
                height: 1152,
                overflow: "hidden",
                position: "relative",
              }}
            >
              <OffthreadVideo
                src={videoSrc}
                startFrom={startFromA}
                muted={segment.videoVolume <= 0}
                volume={segment.videoVolume}
                style={
                  segment.gameFocusBox
                    ? {
                        ...computeBoxVideoStyle(1080, 1152, srcW, srcH, segment.gameFocusBox, 2.1),
                        transform: `translate(${shakeX}px, ${shakeY}px) scale(${activeScale})`,
                      }
                    : {
                        width: "100%",
                        height: "100%",
                        objectFit: "cover",
                        objectPosition: `${gamePosX}% 50%`,
                        transform: `translate(${shakeX}px, ${shakeY}px) scale(${activeScale})`,
                      }
                }
              />
            </div>
          </div>
        ) : (
          <div
            style={{
              width: "100%",
              height: "100%",
              display: "flex",
              flexDirection: "column",
              backgroundColor: "#000000",
            }}
          >
            {/* Top panel: wide stream context crop (muted to avoid doubled audio) */}
            <div
              style={{
                width: "100%",
                height: "48%",
                overflow: "hidden",
                borderBottom: "2px solid #000000",
                position: "relative",
              }}
            >
              <OffthreadVideo
                src={videoSrc}
                startFrom={startFromA}
                muted
                style={{
                  width: "100%",
                  height: "100%",
                  objectFit: "cover",
                  objectPosition: "50% 35%",
                  transform: `translate(${shakeX}px, ${shakeY}px) scale(${activeScale})`,
                }}
              />
            </div>
            {/* Bottom panel: closer reaction/subject crop carrying the clip's audio */}
            <div
              style={{
                width: "100%",
                height: "52%",
                overflow: "hidden",
                position: "relative",
              }}
            >
              <OffthreadVideo
                src={videoSrc}
                startFrom={startFromA}
                muted={segment.videoVolume <= 0}
                volume={segment.videoVolume}
                style={{
                  width: "100%",
                  height: "100%",
                  objectFit: "cover",
                  objectPosition: "50% 44%",
                  transform: `translate(${shakeX}px, ${shakeY}px) scale(${(activeScale * 1.32).toFixed(3)})`,
                }}
              />
            </div>
          </div>
        )
      ) : segment.layout === "dual-split" && videoSrc && secondaryVideoSrc ? (
        <div
          style={{
            width: "100%",
            height: "100%",
            display: "flex",
            flexDirection: "column",
            backgroundColor: "#000000",
          }}
        >
          {/* Top 50%: Streamer A muted */}
          <div
            style={{
              width: "100%",
              height: "50%",
              overflow: "hidden",
              borderBottom: "2px solid #000000",
            }}
          >
            <OffthreadVideo
              src={videoSrc}
              startFrom={startFromA}
              muted
              style={{
                width: "100%",
                height: "100%",
                objectFit: "cover",
                objectPosition: "50% 38%",
                transform: `scale(${activeScale})`,
              }}
            />
          </div>
          {/* Bottom 50%: Streamer B muted */}
          <div
            style={{
              width: "100%",
              height: "50%",
              overflow: "hidden",
            }}
          >
            <OffthreadVideo
              src={secondaryVideoSrc}
              startFrom={startFromB}
              muted
              style={{
                width: "100%",
                height: "100%",
                objectFit: "cover",
                objectPosition: "50% 38%",
                transform: `scale(${activeScale})`,
              }}
            />
          </div>
        </div>
      ) : videoSrc ? (
        <OffthreadVideo
          src={videoSrc}
          startFrom={startFromA}
          muted={segment.videoVolume <= 0}
          volume={segment.videoVolume}
          style={{
            width: "100%",
            height: "100%",
            objectFit: "cover",
            objectPosition: fullFocusPos,
            transform: `translate(${shakeX}px, ${shakeY}px) scale(${activeScale})`,
          }}
        />
      ) : null}

      {voSrc ? <Audio src={voSrc} volume={1.0} /> : null}

      {segment.captions?.length > 0 ? (
        <CaptionOverlay
          pages={segment.captions}
          currentMs={currentMs}
          frame={frame}
          fps={fps}
          topPx={captionTopPx}
        />
      ) : null}
    </AbsoluteFill>
  );
};

const QabLiveShort: React.FC<ShortJobProps> = ({
  videoSrc,
  durationInFrames,
  template,
  captions,
  zoomPulses,
  introVoSrc,
  introVoDurationFrames = 0,
  segments,
  whooshFrames = [],
  sfxCues = [],
  stickerCues = [],
  seamlessLoop = false,
  musicSrc,
  musicBaseVolume = 0.09,
  continuousVoSrc,
  globalCaptions = [],
  hookHeadline = "",
  hookSublabel = "",
  rankingTitle,
  rankingItems = [],
  sourceCallout,
}) => {
  loadBrandFonts();
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const currentMs = (frame / fps) * 1000;
  const loopSnapScale =
    seamlessLoop && durationInFrames > 30 && frame >= durationInFrames - 10
      ? interpolate(frame, [durationInFrames - 10, durationInFrames], [1, 1.04], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
        })
      : 1;

  const activeSegNow = (segments && segments.length > 0 ? segments : []).find(
    (s) => frame >= s.startFrame && frame < s.startFrame + s.durationFrames
  );
  const currentRank = activeSegNow?.rankNumber ?? null;

  const activeSegments: TimelineSegment[] =
    segments && segments.length > 0
      ? segments
      : [
          {
            id: "legacy-main",
            kind: "clip",
            startFrame: 0,
            durationFrames: durationInFrames,
            layout: template === "split" ? "split" : "full",
            videoSrc,
            videoStartFromFrame: 0,
            videoVolume:
              introVoSrc && introVoDurationFrames > 0 ? 0.35 : 1.0,
            voSrc: introVoSrc,
            captions,
            zoomPulses,
            transitionIn: "none",
          },
        ];

  const resolvedMusicSrc = resolveMedia(musicSrc);
  const resolvedContinuousVoSrc = resolveMedia(continuousVoSrc);
  const resolvedWhooshSrc = staticFile("audio/whoosh.mp3");

  return (
    <AbsoluteFill
      style={{
        backgroundColor: "#000000",
        overflow: "hidden",
        transform: loopSnapScale !== 1 ? `scale(${loopSnapScale.toFixed(4)})` : undefined,
      }}
    >
      {activeSegments.map((seg) => (
        <Sequence
          key={seg.id}
          from={seg.startFrame}
          durationInFrames={Math.max(1, seg.durationFrames)}
        >
          <SegmentView segment={seg} />
        </Sequence>
      ))}

      {/* Subtle looped copyright-free background beat ducked cleanly under voices */}
      {resolvedMusicSrc ? (
        <Audio
          src={resolvedMusicSrc}
          loop
          volume={(f) => {
            const seg = activeSegments.find(
              (s) => f >= s.startFrame && f < s.startFrame + s.durationFrames
            );
            const targetVol =
              seg?.kind === "clip"
                ? Math.min(0.06, musicBaseVolume)
                : musicBaseVolume;
            const fadeOutStart = Math.max(0, durationInFrames - 15);
            if (f >= fadeOutStart) {
              return interpolate(f, [fadeOutStart, durationInFrames], [targetVol, 0], {
                extrapolateLeft: "clamp",
                extrapolateRight: "clamp",
              });
            }
            return targetVol;
          }}
        />
      ) : null}

      {/* Whoosh SFX on VO -> clip and clip -> clip transitions */}
      {whooshFrames.map((wf, idx) => (
        <Sequence
          key={`whoosh-${idx}-${wf}`}
          from={Math.max(0, Math.round(wf) - 4)}
          durationInFrames={18}
        >
          <Audio src={resolvedWhooshSrc} volume={0.55} />
        </Sequence>
      ))}

      {/* Comedy SFX soundboard cues */}
      {sfxCues.map((cue, idx) => {
        const sfxFile =
          cue.sfx === "boom"
            ? "audio/vine-boom.mp3"
            : cue.sfx === "pop"
              ? "audio/pop-ding.mp3"
              : cue.sfx === "scratch"
                ? "audio/record-scratch.mp3"
                : "audio/whoosh.mp3";
        return (
          <Sequence
            key={`live-sfx-${idx}-${cue.frame}-${cue.sfx}`}
            from={Math.max(0, Math.round(cue.frame))}
            durationInFrames={cue.sfx === "boom" ? 22 : 16}
          >
            <Audio src={staticFile(sfxFile)} volume={cue.volume ?? 0.22} />
          </Sequence>
        );
      })}

      {/* Keyword-triggered animated comic sticker popups */}
      {stickerCues.map((st, idx) => {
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
            key={`live-sticker-${idx}-${st.frame}`}
            style={{
              position: "absolute",
              top: 220,
              right: 48,
              zIndex: 38,
              display: "flex",
              alignItems: "center",
              gap: 10,
              padding: "10px 20px",
              borderRadius: 24,
              background: "#111827",
              border: "4px solid #FACC15",
              boxShadow: "0 12px 26px rgba(0,0,0,0.62)",
              transform: `rotate(5deg) scale(${popScale.toFixed(3)})`,
              opacity: op,
              pointerEvents: "none",
            }}
          >
            <span style={{ fontSize: 40, lineHeight: 1 }}>{st.emoji}</span>
            {st.label ? (
              <span
                style={{
                  fontFamily: "'Archivo Black', 'Montserrat', sans-serif",
                  fontSize: 26,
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

      {/* Continuous narrator VO & global subtitles for Streamer News Shorts */}
      {resolvedContinuousVoSrc ? (
        <Audio src={resolvedContinuousVoSrc} volume={1.0} />
      ) : null}

      {globalCaptions.length > 0 ? (
        <CaptionOverlay
          pages={globalCaptions}
          currentMs={currentMs}
          frame={frame}
          fps={fps}
          topPx={860}
        />
      ) : null}

      {rankingItems.length > 0 ? (
        <>
          {/* Polar Ranks-inspired top header */}
          <div
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              right: 0,
              padding: "68px 36px 28px",
              background:
                "linear-gradient(180deg, #000000 0%, rgba(0,0,0,0.92) 70%, rgba(0,0,0,0) 100%)",
              display: "flex",
              justifyContent: "center",
              zIndex: 40,
              pointerEvents: "none",
            }}
          >
            <div
              style={{
                fontFamily: "'Archivo Black', 'Montserrat', sans-serif",
                fontWeight: 900,
                fontSize: 46,
                lineHeight: 1.08,
                textAlign: "center",
                letterSpacing: "0.01em",
                textShadow: "0 4px 16px rgba(0,0,0,0.9)",
                maxWidth: 920,
              }}
            >
              {(rankingTitle || "TOP 3 RANKING")
                .split(/\s+/)
                .map((word, idx, arr) => {
                  const color =
                    idx === 1
                      ? "#FACC15"
                      : idx === arr.length - 1 && arr.length >= 3
                        ? "#38BDF8"
                        : "#FFFFFF";
                  return (
                    <span key={`rt-${idx}`} style={{ color, marginRight: 10 }}>
                      {word}
                    </span>
                  );
                })}
            </div>
          </div>

          {/* Clean outlined countdown numbers on the left (1. Gold, 2. Blue, 3. Red) */}
          <div
            style={{
              position: "absolute",
              top: 290,
              left: 34,
              display: "flex",
              flexDirection: "column",
              gap: 16,
              zIndex: 40,
              pointerEvents: "none",
              maxWidth: 620,
            }}
          >
            {[...rankingItems]
              .sort((a, b) => a.rank - b.rank)
              .map((item) => {
                const isCurrent = currentRank === item.rank;
                const isRevealed = currentRank !== null && currentRank <= item.rank;
                const numColor =
                  item.rank === 1
                    ? "#FACC15"
                    : item.rank === 2
                      ? "#38BDF8"
                      : item.rank === 3
                        ? "#EF1A1A"
                        : "#FFFFFF";
                return (
                  <div
                    key={`rank-${item.rank}`}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 12,
                      transform: isCurrent ? "scale(1.06)" : "scale(1)",
                      transformOrigin: "left center",
                    }}
                  >
                    <span
                      style={{
                        fontFamily: "'Archivo Black', 'Montserrat', sans-serif",
                        fontSize: 44,
                        fontWeight: 900,
                        color: numColor,
                        WebkitTextStroke: "9px #000000",
                        paintOrder: "stroke fill",
                        filter: "drop-shadow(0 4px 10px rgba(0,0,0,0.9))",
                        minWidth: 52,
                        lineHeight: 1,
                      }}
                    >
                      {item.rank}.
                    </span>
                    {isRevealed ? (
                      <span
                        style={{
                          fontFamily: "'Archivo Black', 'Montserrat', sans-serif",
                          fontSize: 30,
                          fontWeight: 900,
                          color: isCurrent ? "#FACC15" : "#FFFFFF",
                          WebkitTextStroke: "7px #000000",
                          paintOrder: "stroke fill",
                          filter: "drop-shadow(0 4px 10px rgba(0,0,0,0.9))",
                          whiteSpace: "nowrap",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          maxWidth: 520,
                        }}
                      >
                        {item.label}
                      </span>
                    ) : null}
                  </div>
                );
              })}
          </div>
        </>
      ) : null}
      {rankingItems.length === 0 && hookHeadline && frame < 42 ? (
        <div
          style={{
            position: "absolute",
            top: sourceCallout?.isMovie ? 215 : 108,
            left: 48,
            right: 48,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 10,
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
              fontSize: 42,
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
          <div
            style={{
              width: Math.round(
                interpolate(frame, [0, 12], [0, 240], {
                  extrapolateLeft: "clamp",
                  extrapolateRight: "clamp",
                })
              ),
              height: 5,
              borderRadius: 99,
              backgroundColor: sourceCallout?.isMovie ? "#FACC15" : "#EF1A1A",
              boxShadow: "0 4px 12px rgba(0, 0, 0, 0.7)",
            }}
          />
        </div>
      ) : null}

      {/* Sleek 4px Top Retention Progress Bar */}
      <div
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          height: 4,
          backgroundColor: "rgba(255, 255, 255, 0.16)",
          zIndex: 50,
          pointerEvents: "none",
        }}
      >
        <div
          style={{
            height: "100%",
            width: `${Math.min(100, Math.max(0, (frame / Math.max(1, durationInFrames)) * 100)).toFixed(2)}%`,
            backgroundColor: sourceCallout?.isMovie ? "#FACC15" : "#EF1A1A",
          }}
        />
      </div>

      {/* Original YouTube Video / Movie Callout Popup + Ending Watch-Full CTA */}
      {sourceCallout && (sourceCallout.videoTitle || sourceCallout.channelName) && frame >= 12 ? (
        (() => {
          const calloutStart = 12;
          const localFrame = Math.max(0, frame - calloutStart);
          const enterPop = spring({
            frame: localFrame,
            fps,
            config: { damping: 15, stiffness: 240, mass: 0.7 },
          });
          const endCtaFrames = Math.round(fps * 2.8);
          const isEndingCta = durationInFrames > endCtaFrames + 20 && frame >= durationInFrames - endCtaFrames;
          const ctaSpring = isEndingCta
            ? spring({
                frame: frame - (durationInFrames - endCtaFrames),
                fps,
                config: { damping: 14, stiffness: 260, mass: 0.65 },
              })
            : 1;
          const hasParts = Number(sourceCallout.partNumber || 0) > 0 && Number(sourceCallout.totalParts || 0) > 1;
          return (
            <div
              style={{
                position: "absolute",
                bottom: 268,
                left: 34,
                maxWidth: 850,
                zIndex: 41,
                pointerEvents: "none",
                opacity: interpolate(localFrame, [0, 8], [0, 1], {
                  extrapolateLeft: "clamp",
                  extrapolateRight: "clamp",
                }),
                transform: `translateY(${interpolate(enterPop, [0, 1], [18, 0]).toFixed(1)}px) scale(${
                  isEndingCta ? interpolate(ctaSpring, [0, 1], [1.0, 1.04]).toFixed(3) : "1"
                })`,
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 14,
                  padding: isEndingCta ? "14px 18px" : "10px 16px",
                  borderRadius: 16,
                  background: isEndingCta
                    ? "rgba(17, 12, 16, 0.94)"
                    : "rgba(10, 12, 18, 0.84)",
                  border: isEndingCta
                    ? "2.5px solid #FACC15"
                    : "1.5px solid rgba(255, 255, 255, 0.22)",
                  boxShadow: isEndingCta
                    ? "0 14px 36px rgba(239, 26, 26, 0.35), 0 8px 24px rgba(0, 0, 0, 0.75)"
                    : "0 10px 28px rgba(0, 0, 0, 0.65)",
                  backdropFilter: "blur(8px)",
                }}
              >
                <div
                  style={{
                    width: 44,
                    height: 32,
                    borderRadius: 8,
                    background: "#FF0000",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    flexShrink: 0,
                    boxShadow: "0 4px 12px rgba(255,0,0,0.45)",
                  }}
                >
                  <span style={{ color: "#FFFFFF", fontSize: 18, fontWeight: 900, marginLeft: 2 }}>
                    ▶
                  </span>
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 3, minWidth: 0 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    {hasParts ? (
                      <span
                        style={{
                          fontFamily: "'Archivo Black', 'Montserrat', sans-serif",
                          fontSize: 17,
                          fontWeight: 900,
                          color: "#111827",
                          backgroundColor: "#FACC15",
                          padding: "2px 8px",
                          borderRadius: 6,
                          letterSpacing: "0.04em",
                        }}
                      >
                        {`PART ${sourceCallout.partNumber}/${sourceCallout.totalParts}`}
                      </span>
                    ) : null}
                    <span
                      style={{
                        fontFamily: "'Archivo Black', 'Montserrat', sans-serif",
                        fontSize: isEndingCta ? 22 : 19,
                        fontWeight: 900,
                        color: isEndingCta ? "#FACC15" : "#FFFFFF",
                        letterSpacing: "0.01em",
                        textTransform: isEndingCta ? "uppercase" : "none",
                      }}
                    >
                      {isEndingCta
                        ? `${sourceCallout.ctaText || "Watch Full Video on"} ${sourceCallout.channelName}`
                        : `Full Video on ${sourceCallout.channelName}`}
                    </span>
                  </div>
                  <div
                    style={{
                      fontFamily: "'Montserrat', 'Inter', sans-serif",
                      fontSize: 21,
                      fontWeight: 700,
                      color: "#E5E7EB",
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      maxWidth: 740,
                    }}
                  >
                    {sourceCallout.videoTitle}
                  </div>
                  <div
                    style={{
                      fontFamily: "'Montserrat', 'Inter', sans-serif",
                      fontSize: 17,
                      fontWeight: 800,
                      color: isEndingCta ? "#FFFFFF" : "#38BDF8",
                      letterSpacing: "0.02em",
                    }}
                  >
                    {isEndingCta
                      ? "Tap link in description / caption below to watch full ↓"
                      : "Watch full video · link in description ↓"}
                  </div>
                </div>
              </div>
            </div>
          );
        })()
      ) : null}
    </AbsoluteFill>
  );
};

export const QabShort: React.FC<ShortJobProps> = (props) => {
  if (props.cartoonScene) {
    return <QabCartoonShort {...props} cartoonScene={props.cartoonScene} />;
  }
  const style = props.editStyle || "original";
  if (style === "original") {
    return <QabLiveShort {...props} />;
  }
  return (
    <AbsoluteFill>
      <QabLiveShort {...props} />
      <ShortMotionHudOverlay
        aspect="9:16"
        captions={props.globalCaptions || props.captions || []}
        speakerLabel={props.streamerHandle || ""}
        accentColor="#FACC15"
        durationInFrames={props.durationInFrames}
      />
    </AbsoluteFill>
  );
};
