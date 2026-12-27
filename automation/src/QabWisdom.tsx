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
import { evolvePath } from "@remotion/paths";
import { Star } from "@remotion/shapes";
import { ShortAnimatedGraphicsStage, ShortMotionHudOverlay } from "./motion/ShortMotionGraphics";
import type { CaptionPage, ShortEditStyle, WisdomJobProps, WisdomSegment } from "./types";

const FPS = 30;
const SLATE_FRAMES = 42;
const OUTRO_FRAMES = 60;

function resolveAssetUrl(src: string): string {
  if (!src) return "";
  if (/^https?:\/\//i.test(src) || src.startsWith("data:") || src.startsWith("blob:")) {
    return src;
  }
  return staticFile(src.replace(/^\/+/, ""));
}

export function computeWisdomTotalFrames(props: WisdomJobProps): number {
  const segs = Array.isArray(props?.segments) ? props.segments : [];
  if (segs.length === 0) return 150;
  let total = 0;
  for (const s of segs) {
    if (props.isCountdown) total += SLATE_FRAMES;
    total += Math.max(45, Number(s.durationInFrames) || 120);
  }
  if (!props.isCountdown && props.aspect === "16:9") {
    total += OUTRO_FRAMES;
  } else if (props.isCountdown) {
    total += OUTRO_FRAMES;
  }
  const ceiling = props.aspect === "9:16" ? 59 * FPS : 420 * FPS;
  return Math.min(ceiling, Math.max(60, total));
}

const WisdomCaptions: React.FC<{
  captions: CaptionPage[];
  aspect: "9:16" | "16:9";
}> = ({ captions, aspect }) => {
  const frame = useCurrentFrame();
  const ms = (frame / FPS) * 1000;
  const activePage = (captions || []).find((p) => ms >= p.startMs && ms <= p.endMs + 140);
  if (!activePage || !Array.isArray(activePage.words) || activePage.words.length === 0) {
    return null;
  }

  return (
    <div
      style={{
        position: "absolute",
        left: aspect === "9:16" ? 64 : 160,
        right: aspect === "9:16" ? 64 : 160,
        bottom: aspect === "9:16" ? 240 : 86,
        display: "flex",
        flexWrap: "wrap",
        justifyContent: "center",
        alignItems: "center",
        gap: aspect === "9:16" ? "8px 12px" : "6px 10px",
        textAlign: "center",
        pointerEvents: "none",
      }}
    >
      {activePage.words.map((w, idx) => {
        const spoken = ms >= w.startMs;
        const active = ms >= w.startMs && ms <= w.endMs + 80;
        return (
          <span
            key={`${w.startMs}-${idx}`}
            style={{
              fontFamily: '"Plus Jakarta Sans", "Inter", system-ui, sans-serif',
              fontWeight: active ? 900 : 700,
              fontSize: aspect === "9:16" ? 48 : 40,
              lineHeight: 1.18,
              letterSpacing: "-0.02em",
              color: active ? "#FACC15" : spoken ? "#FFFFFF" : "rgba(255,255,255,0.72)",
              textShadow: "0 4px 18px rgba(0,0,0,0.95), 0 1px 4px rgba(0,0,0,1)",
              transform: active ? "scale(1.06)" : "scale(1)",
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

const CountdownSlate: React.FC<{
  number: number;
  title: string;
  speaker: string;
  aspect: "9:16" | "16:9";
  editStyle?: ShortEditStyle;
}> = ({ number, title, speaker, aspect, editStyle = "original" }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const pop = spring({ frame, fps, config: { damping: 18, stiffness: 120 } });
  const isStyled = editStyle !== "original";
  const ruleProg = interpolate(frame, [4, 24], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const rulePath = "M 0 2 L 160 2";
  const ruleEvolved = evolvePath(ruleProg, rulePath);
  const opacity = interpolate(frame, [0, 8, SLATE_FRAMES - 8, SLATE_FRAMES], [0, 1, 1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <AbsoluteFill
      style={{
        backgroundColor: "#060607",
        justifyContent: "center",
        alignItems: "center",
        opacity,
        padding: aspect === "9:16" ? "0 72px" : "0 180px",
      }}
    >
      <div
        style={{
          textAlign: "center",
          transform: `translateY(${interpolate(pop, [0, 1], [18, 0])}px)`,
        }}
      >
        <div
          style={{
            fontFamily: '"JetBrains Mono", monospace',
            fontSize: aspect === "9:16" ? 28 : 24,
            fontWeight: 700,
            letterSpacing: "0.24em",
            color: "rgba(255,255,255,0.55)",
            marginBottom: 14,
          }}
        >
          {String(number).padStart(2, "0")}
        </div>
        <div
          style={{
            fontFamily: '"Plus Jakarta Sans", "Inter", sans-serif',
            fontSize: aspect === "9:16" ? 56 : 64,
            fontWeight: 800,
            letterSpacing: "-0.03em",
            lineHeight: 1.08,
            color: "#FFFFFF",
          }}
        >
          {speaker}
        </div>
        {isStyled ? (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10, margin: "20px auto" }}>
            <Star points={4} innerRadius={4} outerRadius={11} fill="#FACC15" />
            <svg width="160" height="4" viewBox="0 0 160 4">
              <path
                d={rulePath}
                stroke="#FACC15"
                strokeWidth={3}
                fill="none"
                strokeDasharray={ruleEvolved.strokeDasharray}
                strokeDashoffset={ruleEvolved.strokeDashoffset}
              />
            </svg>
          </div>
        ) : (
          <div
            style={{
              width: 56,
              height: 2,
              backgroundColor: "rgba(255,255,255,0.45)",
              margin: "20px auto",
            }}
          />
        )}
        <div
          style={{
            fontFamily: '"Plus Jakarta Sans", "Inter", sans-serif',
            fontSize: aspect === "9:16" ? 28 : 26,
            fontWeight: 500,
            color: "rgba(244,244,245,0.75)",
            lineHeight: 1.35,
          }}
        >
          {title}
        </div>
      </div>
    </AbsoluteFill>
  );
};

const WisdomClipScene: React.FC<{
  seg: WisdomSegment;
  aspect: "9:16" | "16:9";
  brandHandle: string;
  editStyle?: ShortEditStyle;
}> = ({ seg, aspect, brandHandle, editStyle = "original" }) => {
  const frame = useCurrentFrame();
  const fade = interpolate(
    frame,
    [0, 10, Math.max(12, seg.durationInFrames - 10), seg.durationInFrames],
    [0, 1, 1, 0.15],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
  );
  const src = resolveAssetUrl(seg.videoSrc);
  const startFrom = Math.max(0, Number(seg.startFromFrame) || 0);

  // Full Animated Graphics Set, Editorial Explainer, Vintage Dossier PRO, or Luxury Kinetic Minimal Stage (original audio always preserved!)
  if (
    editStyle === "animated-story" ||
    editStyle === "kinetic-minimal" ||
    editStyle === "vintage-dossier" ||
    editStyle === "editorial-explainer"
  ) {
    return (
      <AbsoluteFill style={{ backgroundColor: "#050506", opacity: fade }}>
        {src ? <Audio src={src} startFrom={startFrom} volume={1.0} /> : null}
        <ShortAnimatedGraphicsStage
          mode={editStyle}
          aspect={aspect}
          videoSrc={src}
          faceImageSrc={seg.faceImageSrc ? resolveAssetUrl(seg.faceImageSrc) : undefined}
          speakerCutoutSrc={seg.speakerCutoutSrc ? resolveAssetUrl(seg.speakerCutoutSrc) : undefined}
          startFromFrame={startFrom}
          captions={seg.captions || []}
          visualBeats={seg.visualBeats}
          title={seg.title || "Life Wisdom"}
          speaker={seg.speaker || "Reflection"}
          brandHandle={brandHandle || "@qabid1"}
          accentColor="#FFAA4C"
        />
      </AbsoluteFill>
    );
  }

  return (
    <AbsoluteFill style={{ backgroundColor: "#050506", opacity: fade }}>
      {src ? (
        <>
          <OffthreadVideo
            src={src}
            startFrom={startFrom}
            muted
            style={{
              width: "100%",
              height: "100%",
              objectFit: "contain",
              filter: "contrast(1.02) saturate(1.03)",
            }}
          />
          <Audio src={src} startFrom={startFrom} volume={1.0} />
        </>
      ) : null}

      {/* Light top & bottom edge scrim for crisp caption readability while preserving vivid original colors */}
      <AbsoluteFill
        style={{
          background:
            aspect === "9:16"
              ? "linear-gradient(180deg, rgba(0,0,0,0.34) 0%, rgba(0,0,0,0) 20%, rgba(0,0,0,0) 68%, rgba(0,0,0,0.68) 100%)"
              : "linear-gradient(180deg, rgba(0,0,0,0.28) 0%, rgba(0,0,0,0) 18%, rgba(0,0,0,0) 72%, rgba(0,0,0,0.64) 100%)",
          pointerEvents: "none",
        }}
      />

      {/* Minimalist Speaker + Source attribution header */}
      <div
        style={{
          position: "absolute",
          top: aspect === "9:16" ? 86 : 36,
          left: aspect === "9:16" ? 44 : 52,
          right: aspect === "9:16" ? 44 : 52,
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
        }}
      >
        <div
          style={{
            fontFamily: '"JetBrains Mono", monospace',
            fontSize: aspect === "9:16" ? 20 : 16,
            fontWeight: 700,
            letterSpacing: "0.08em",
            textTransform: "uppercase",
            color: "rgba(255,255,255,0.78)",
          }}
        >
          {seg.speaker || "Reflection"}
        </div>
        <div
          style={{
            fontFamily: '"JetBrains Mono", monospace',
            fontSize: aspect === "9:16" ? 18 : 15,
            fontWeight: 600,
            color: "rgba(255,255,255,0.5)",
          }}
        >
          {brandHandle || "@qabid1"}
        </div>
      </div>

      <WisdomCaptions captions={seg.captions || []} aspect={aspect} />
      {editStyle === "motion-graphics" ? (
        <ShortMotionHudOverlay
          aspect={aspect}
          captions={seg.captions || []}
          accentColor="#FACC15"
          speakerLabel={seg.speaker || ""}
          durationInFrames={seg.durationInFrames}
        />
      ) : null}
    </AbsoluteFill>
  );
};

const WisdomOutro: React.FC<{ aspect: "9:16" | "16:9"; brandHandle: string }> = ({ aspect, brandHandle }) => {
  const frame = useCurrentFrame();
  const op = interpolate(frame, [0, 14, OUTRO_FRAMES - 8, OUTRO_FRAMES], [0, 1, 1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  return (
    <AbsoluteFill
      style={{
        backgroundColor: "#050506",
        justifyContent: "center",
        alignItems: "center",
        opacity: op,
      }}
    >
      <div style={{ textAlign: "center" }}>
        <div
          style={{
            fontFamily: '"Plus Jakarta Sans", sans-serif',
            fontSize: aspect === "9:16" ? 44 : 50,
            fontWeight: 800,
            letterSpacing: "-0.02em",
            color: "#FFFFFF",
          }}
        >
          Save This For Later.
        </div>
        <div
          style={{
            marginTop: 12,
            fontFamily: '"JetBrains Mono", monospace',
            fontSize: aspect === "9:16" ? 20 : 18,
            color: "rgba(255,255,255,0.56)",
            letterSpacing: "0.14em",
          }}
        >
          SUBSCRIBE · {brandHandle || "@qabid1"}
        </div>
      </div>
    </AbsoluteFill>
  );
};

export const QabWisdom: React.FC<WisdomJobProps> = (props) => {
  const { durationInFrames } = useVideoConfig();
  const segments = Array.isArray(props.segments) ? props.segments : [];
  const musicUrl = props.musicSrc ? resolveAssetUrl(props.musicSrc) : "";
  const baseVol = Math.min(0.14, Math.max(0.02, Number(props.musicBaseVolume ?? 0.06)));

  let cursor = 0;
  const timelineItems: Array<{
    key: string;
    start: number;
    dur: number;
    type: "slate" | "clip";
    seg: WisdomSegment;
    index: number;
  }> = [];

  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    if (cursor >= durationInFrames - 20) break;
    if (props.isCountdown) {
      const sDur = Math.min(SLATE_FRAMES, durationInFrames - cursor);
      if (sDur > 10) {
        timelineItems.push({ key: `slate-${seg.id}-${i}`, start: cursor, dur: sDur, type: "slate", seg, index: i });
        cursor += sDur;
      }
    }
    const maxRemain = Math.max(0, durationInFrames - cursor - (props.isCountdown || props.aspect === "16:9" ? OUTRO_FRAMES : 0));
    const clipDur = Math.min(Math.max(45, Number(seg.durationInFrames) || 120), Math.max(45, maxRemain));
    if (clipDur >= 30 && cursor < durationInFrames) {
      timelineItems.push({ key: `clip-${seg.id}-${i}`, start: cursor, dur: clipDur, type: "clip", seg, index: i });
      cursor += clipDur;
    }
  }

  return (
    <AbsoluteFill style={{ backgroundColor: "#050506" }}>
      {musicUrl ? (
        <Audio
          src={musicUrl}
          loop
          volume={(f) => {
            const fadeOut = interpolate(f, [Math.max(0, durationInFrames - 36), durationInFrames], [1, 0], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            });
            return baseVol * fadeOut;
          }}
        />
      ) : null}

      {timelineItems.map((item) =>
        item.type === "slate" ? (
          <Sequence key={item.key} from={item.start} durationInFrames={item.dur}>
            <CountdownSlate
              number={item.seg.countdownNumber || item.index + 1}
              title={item.seg.title}
              speaker={item.seg.speaker}
              aspect={props.aspect}
              editStyle={props.editStyle || "original"}
            />
          </Sequence>
        ) : (
          <Sequence key={item.key} from={item.start} durationInFrames={item.dur}>
            <WisdomClipScene
              seg={item.seg}
              aspect={props.aspect}
              brandHandle={props.brandHandle}
              editStyle={props.editStyle || "original"}
            />
          </Sequence>
        )
      )}

      {(props.isCountdown || props.aspect === "16:9") && durationInFrames > OUTRO_FRAMES + 30 ? (
        <Sequence from={Math.max(0, durationInFrames - OUTRO_FRAMES)} durationInFrames={OUTRO_FRAMES}>
          <WisdomOutro aspect={props.aspect} brandHandle={props.brandHandle} />
        </Sequence>
      ) : null}
    </AbsoluteFill>
  );
};
