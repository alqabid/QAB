import React from "react";
import {
  AbsoluteFill,
  Easing,
  OffthreadVideo,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { evolvePath, getLength, getPointAtLength } from "@remotion/paths";
import { Circle, Pie, Star } from "@remotion/shapes";
import { noise2D } from "@remotion/noise";
import type { CaptionPage } from "../types";

const INTER_FONT = "'Plus Jakarta Sans', Inter, -apple-system, sans-serif";
const SERIF_FONT = "'DM Serif Display', Georgia, serif";
const MONO_FONT = "'JetBrains Mono', monospace";

function getActiveCaptionContext(captions: CaptionPage[], frame: number, fps: number) {
  const ms = (frame / Math.max(1, fps)) * 1000;
  const page = (captions || []).find((p) => ms >= p.startMs && ms <= p.endMs + 160);
  if (!page || !Array.isArray(page.words) || page.words.length === 0) {
    return { page: null, activeWord: null, ms, keyword: "" };
  }
  const activeWord = page.words.find((w) => ms >= w.startMs && ms <= w.endMs + 100) || null;
  const longest = [...page.words]
    .map((w) => String(w.text || "").replace(/[^a-zA-Z0-9$%']/g, ""))
    .filter((w) => w.length >= 6)
    .sort((a, b) => b.length - a.length)[0];
  return { page, activeWord, ms, keyword: longest || "" };
}

/**
 * Motion Graphics HUD Overlay layered cleanly over original video
 * (`editStyle === "motion-graphics"`). Adds animated SVG corner frames,
 * a circular progress ring, a reactive audio-wave bar, subtle bokeh motes,
 * and kinetic keyword pop-ups without hiding the speaker's face.
 */
export const ShortMotionHudOverlay: React.FC<{
  aspect: "9:16" | "16:9";
  captions?: CaptionPage[];
  accentColor?: string;
  speakerLabel?: string;
  durationInFrames?: number;
}> = ({
  aspect = "9:16",
  captions = [],
  accentColor = "#FACC15",
  speakerLabel = "",
  durationInFrames,
}) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames: compDuration } = useVideoConfig();
  const totalDur = Math.max(30, Number(durationInFrames || compDuration) || 120);
  const progress = Math.min(1, Math.max(0, frame / totalDur));
  const isVertical = aspect === "9:16";

  const frameTraceProg = interpolate(frame, [0, 26], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.out(Easing.cubic),
  });
  const topLeftPath = isVertical ? "M 34 150 L 34 64 L 120 64" : "M 42 128 L 42 44 L 132 44";
  const bottomRightPath = isVertical
    ? "M 1046 1770 L 1046 1856 L 960 1856"
    : "M 1878 952 L 1878 1036 L 1788 1036";
  const tlEvolved = evolvePath(frameTraceProg, topLeftPath);
  const brEvolved = evolvePath(frameTraceProg, bottomRightPath);

  const { activeWord, keyword } = getActiveCaptionContext(captions, frame, fps);
  const keywordPop = spring({
    frame: activeWord ? Math.max(0, frame % 28) : 0,
    fps,
    config: { damping: 16, stiffness: 160 },
  });

  const motes = [0, 1, 2, 3, 4].map((idx) => {
    const nx = noise2D(`mote-x-${idx}`, frame * 0.008, idx * 1.7);
    const ny = noise2D(`mote-y-${idx}`, idx * 2.1, frame * 0.007);
    const xPct = 15 + idx * 18 + nx * 8;
    const yPct = 20 + ((idx * 19) % 55) + ny * 10;
    return { xPct, yPct, r: 2 + (idx % 3) * 1.5 };
  });

  return (
    <AbsoluteFill style={{ pointerEvents: "none", zIndex: 24 }}>
      {/* Animated SVG Corner Registration Traces */}
      <svg
        width={isVertical ? 1080 : 1920}
        height={isVertical ? 1920 : 1080}
        viewBox={isVertical ? "0 0 1080 1920" : "0 0 1920 1080"}
        style={{ position: "absolute", inset: 0 }}
      >
        <path
          d={topLeftPath}
          fill="none"
          stroke={accentColor}
          strokeWidth={4}
          strokeLinecap="round"
          opacity={0.78}
          strokeDasharray={tlEvolved.strokeDasharray}
          strokeDashoffset={tlEvolved.strokeDashoffset}
        />
        <path
          d={bottomRightPath}
          fill="none"
          stroke={accentColor}
          strokeWidth={4}
          strokeLinecap="round"
          opacity={0.78}
          strokeDasharray={brEvolved.strokeDasharray}
          strokeDashoffset={brEvolved.strokeDashoffset}
        />
      </svg>

      {/* Subtle floating light motes */}
      {motes.map((m, i) => (
        <div
          key={i}
          style={{
            position: "absolute",
            left: `${m.xPct}%`,
            top: `${m.yPct}%`,
            opacity: 0.24,
          }}
        >
          <Circle radius={m.r} fill={accentColor} />
        </div>
      ))}

      {/* Top-right Circular Progress Ring (@remotion/shapes Pie) */}
      <div
        style={{
          position: "absolute",
          top: isVertical ? 76 : 44,
          right: isVertical ? 54 : 58,
          width: 48,
          height: 48,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Pie radius={22} progress={1} fill="rgba(255,255,255,0.16)" />
        <div style={{ position: "absolute" }}>
          <Pie radius={22} progress={Math.max(0.03, progress)} fill={accentColor} />
        </div>
        <div
          style={{
            position: "absolute",
            width: 30,
            height: 30,
            borderRadius: "50%",
            backgroundColor: "rgba(6, 8, 14, 0.85)",
          }}
        />
      </div>

      {/* Subtle 12-bar reactive audio spectrum pill */}
      <div
        style={{
          position: "absolute",
          top: isVertical ? 140 : 104,
          left: isVertical ? 48 : 54,
          display: "flex",
          alignItems: "flex-end",
          gap: 4,
          height: 22,
          padding: "5px 10px",
          borderRadius: 999,
          backgroundColor: "rgba(8, 10, 16, 0.54)",
          border: `1px solid ${accentColor}44`,
        }}
      >
        {Array.from({ length: 12 }).map((_, bi) => {
          const amp = activeWord
            ? 0.28 + 0.72 * Math.abs(Math.sin(frame * 0.34 + bi * 0.7) * Math.cos(frame * 0.17 + bi * 0.4))
            : 0.16 + 0.16 * Math.abs(Math.sin(frame * 0.12 + bi * 0.6));
          return (
            <div
              key={bi}
              style={{
                width: 3,
                height: Math.round(4 + amp * 16),
                borderRadius: 2,
                backgroundColor: accentColor,
              }}
            />
          );
        })}
      </div>

      {/* Dynamic floating keyword badge (upper side, never blocks speaker face) */}
      {keyword && (
        <div
          style={{
            position: "absolute",
            top: isVertical ? 198 : 112,
            right: isVertical ? 54 : 58,
            padding: "6px 14px",
            borderRadius: 8,
            backgroundColor: "rgba(6, 9, 16, 0.78)",
            borderLeft: `3px solid ${accentColor}`,
            fontFamily: MONO_FONT,
            fontWeight: 700,
            fontSize: isVertical ? 18 : 15,
            letterSpacing: "0.14em",
            color: "#FFFFFF",
            textTransform: "uppercase",
            opacity: interpolate(keywordPop, [0, 1], [0.45, 0.96]),
            transform: `translateY(${interpolate(keywordPop, [0, 1], [10, 0])}px)`,
          }}
        >
          {keyword}
        </div>
      )}

      {/* Optional subtle speaker tag in bottom-left */}
      {speakerLabel && (
        <div
          style={{
            position: "absolute",
            bottom: isVertical ? 88 : 42,
            left: isVertical ? 50 : 54,
            fontFamily: MONO_FONT,
            fontWeight: 600,
            fontSize: isVertical ? 16 : 14,
            letterSpacing: "0.16em",
            color: "rgba(255,255,255,0.62)",
            textTransform: "uppercase",
          }}
        >
          {speakerLabel}
        </div>
      )}
    </AbsoluteFill>
  );
};

/**
 * Full Animated Graphics Stage for Motivation / Wisdom / Story Shorts.
 * - `animated-story`: Glowing constellation grid + circular PiP real speaker portal + kinetic word stage.
 * - `kinetic-minimal`: Luxury editorial dark/gold stage with softly blurred speaker backdrop & serif quotes.
 * Note: Parent owns the `<Audio>` element so audio is NEVER dropped or doubled!
 */
export const ShortAnimatedGraphicsStage: React.FC<{
  mode: "animated-story" | "kinetic-minimal";
  aspect: "9:16" | "16:9";
  videoSrc: string;
  startFromFrame?: number;
  captions: CaptionPage[];
  title: string;
  speaker: string;
  brandHandle: string;
  accentColor?: string;
}> = ({
  mode,
  aspect,
  videoSrc,
  startFromFrame = 0,
  captions,
  title,
  speaker,
  brandHandle,
  accentColor = "#FACC15",
}) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const isVertical = aspect === "9:16";
  const safeStart = Math.max(0, Number(startFromFrame) || 0);
  const { page, ms } = getActiveCaptionContext(captions, frame, fps);

  const gridDriftX = noise2D("stage-gx", frame * 0.009, 0.2) * 26;
  const gridDriftY = noise2D("stage-gy", 0.5, frame * 0.009) * 20;
  const ringRot = (frame * 0.5) % 360;
  const overallProgress = Math.min(1, Math.max(0, frame / Math.max(30, durationInFrames)));

  const linePath = isVertical ? "M 140 1600 L 940 1600" : "M 140 940 L 1780 940";
  const evolvedLine = evolvePath(overallProgress, linePath);
  const lineLen = Math.max(1, getLength(linePath));
  const beaconPt = getPointAtLength(linePath, Math.min(lineLen, overallProgress * lineLen));

  if (mode === "kinetic-minimal") {
    const underlinePath = "M 0 10 Q 160 2 340 10";
    const underlineProg = interpolate(frame % 75, [0, 36], [0, 1], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: Easing.out(Easing.cubic),
    });
    const evolvedUnderline = evolvePath(underlineProg, underlinePath);

    return (
      <AbsoluteFill style={{ backgroundColor: "#070709", overflow: "hidden" }}>
        {/* Softly blurred original speaker atmosphere */}
        {videoSrc && (
          <OffthreadVideo
            src={videoSrc}
            startFrom={safeStart}
            muted
            style={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
              opacity: 0.22,
              filter: "blur(22px) contrast(1.12) saturate(0.75)",
              transform: "scale(1.12)",
            }}
          />
        )}

        <AbsoluteFill
          style={{
            background:
              "radial-gradient(ellipse at center, rgba(18,16,12,0.4) 0%, rgba(5,5,7,0.92) 78%)",
          }}
        />

        {/* Top editorial speaker monograph */}
        <div
          style={{
            position: "absolute",
            top: isVertical ? 120 : 62,
            left: isVertical ? 64 : 110,
            right: isVertical ? 64 : 110,
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <span
            style={{
              fontFamily: MONO_FONT,
              fontWeight: 700,
              fontSize: isVertical ? 20 : 16,
              letterSpacing: "0.24em",
              color: accentColor,
              textTransform: "uppercase",
            }}
          >
            {speaker || "REFLECTION"}
          </span>
          <span
            style={{
              fontFamily: MONO_FONT,
              fontSize: isVertical ? 18 : 15,
              color: "rgba(255,255,255,0.48)",
            }}
          >
            {brandHandle || "@qabid1"}
          </span>
        </div>

        {/* Center massive Serif kinetic typography */}
        <AbsoluteFill
          style={{
            justifyContent: "center",
            alignItems: "center",
            padding: isVertical ? "0 86px" : "0 200px",
            textAlign: "center",
          }}
        >
          {page ? (
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                justifyContent: "center",
                gap: isVertical ? "12px 18px" : "10px 16px",
              }}
            >
              {page.words.map((w, idx) => {
                const spoken = ms >= w.startMs;
                const active = ms >= w.startMs && ms <= w.endMs + 90;
                return (
                  <span
                    key={`${w.startMs}-${idx}`}
                    style={{
                      fontFamily: active ? SERIF_FONT : INTER_FONT,
                      fontWeight: active ? 400 : 600,
                      fontSize: isVertical ? (active ? 76 : 62) : active ? 80 : 64,
                      lineHeight: 1.15,
                      color: active ? accentColor : spoken ? "#FFFFFF" : "rgba(255,255,255,0.28)",
                      textShadow: active ? `0 0 34px ${accentColor}44` : "0 6px 24px rgba(0,0,0,0.8)",
                      transform: active ? "scale(1.06)" : "scale(1)",
                      display: "inline-block",
                    }}
                  >
                    {w.text}
                  </span>
                );
              })}
            </div>
          ) : (
            <div
              style={{
                fontFamily: SERIF_FONT,
                fontSize: isVertical ? 64 : 72,
                lineHeight: 1.14,
                color: "#FFFFFF",
              }}
            >
              {title}
            </div>
          )}

          <svg width="340" height="20" viewBox="0 0 340 20" style={{ marginTop: 34 }}>
            <path
              d={underlinePath}
              fill="none"
              stroke={accentColor}
              strokeWidth={3.5}
              strokeLinecap="round"
              strokeDasharray={evolvedUnderline.strokeDasharray}
              strokeDashoffset={evolvedUnderline.strokeDashoffset}
            />
          </svg>
        </AbsoluteFill>

        {/* Bottom thin animated timeline trace */}
        <svg
          width={isVertical ? 1080 : 1920}
          height={isVertical ? 1920 : 1080}
          viewBox={isVertical ? "0 0 1080 1920" : "0 0 1920 1080"}
          style={{ position: "absolute", inset: 0 }}
        >
          <path d={linePath} stroke="rgba(255,255,255,0.12)" strokeWidth={3} fill="none" />
          <path
            d={linePath}
            stroke={accentColor}
            strokeWidth={3}
            fill="none"
            strokeDasharray={evolvedLine.strokeDasharray}
            strokeDashoffset={evolvedLine.strokeDashoffset}
          />
        </svg>
      </AbsoluteFill>
    );
  }

  // FULL ANIMATED GRAPHICS SET (`animated-story`: Dan Koe / Vox / Kurzgesagt vibe)
  const portalSize = isVertical ? 540 : 490;
  const constPath = isVertical
    ? "M 120 340 Q 540 160 960 360 T 940 1320"
    : "M 120 260 Q 720 120 1280 340 T 1780 820";
  const constProg = interpolate(frame, [0, 72], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.bezier(0.22, 1, 0.36, 1),
  });
  const evolvedConst = evolvePath(constProg, constPath);

  const portalEnter = spring({ frame, fps, config: { damping: 16, stiffness: 105 } });

  return (
    <AbsoluteFill style={{ backgroundColor: "#060B14", overflow: "hidden" }}>
      {/* Animated geometric grid */}
      <AbsoluteFill
        style={{
          opacity: 0.16,
          backgroundImage: `linear-gradient(to right, ${accentColor}44 1px, transparent 1px), linear-gradient(to bottom, ${accentColor}44 1px, transparent 1px)`,
          backgroundSize: "72px 72px",
          transform: `translate(${gridDriftX.toFixed(1)}px, ${gridDriftY.toFixed(1)}px)`,
        }}
      />

      {/* Ambient radial energy glows */}
      <div
        style={{
          position: "absolute",
          top: isVertical ? 140 : -100,
          left: isVertical ? "50%" : "68%",
          transform: "translateX(-50%)",
          width: 780,
          height: 780,
          borderRadius: "50%",
          background: `radial-gradient(circle, ${accentColor}2E 0%, transparent 64%)`,
        }}
      />

      {/* Animated constellation vector arc */}
      <svg
        width={isVertical ? 1080 : 1920}
        height={isVertical ? 1920 : 1080}
        viewBox={isVertical ? "0 0 1080 1920" : "0 0 1920 1080"}
        style={{ position: "absolute", inset: 0 }}
      >
        <path
          d={constPath}
          fill="none"
          stroke={accentColor}
          strokeWidth={3}
          opacity={0.34}
          strokeDasharray={evolvedConst.strokeDasharray}
          strokeDashoffset={evolvedConst.strokeDashoffset}
        />
        <path d={linePath} stroke="rgba(255,255,255,0.12)" strokeWidth={4} fill="none" />
        <path
          d={linePath}
          stroke={accentColor}
          strokeWidth={4}
          fill="none"
          strokeDasharray={evolvedLine.strokeDasharray}
          strokeDashoffset={evolvedLine.strokeDashoffset}
        />
        {beaconPt && (
          <circle cx={beaconPt.x} cy={beaconPt.y} r={9} fill="#FFFFFF" />
        )}
      </svg>

      {/* Top attribution bar */}
      <div
        style={{
          position: "absolute",
          top: isVertical ? 88 : 48,
          left: isVertical ? 60 : 88,
          right: isVertical ? 60 : 88,
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          zIndex: 25,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <Star points={4} innerRadius={4} outerRadius={11} fill={accentColor} />
          <span
            style={{
              fontFamily: MONO_FONT,
              fontWeight: 700,
              fontSize: isVertical ? 22 : 18,
              letterSpacing: "0.18em",
              color: "#FFFFFF",
              textTransform: "uppercase",
            }}
          >
            {speaker || "WISDOM"}
          </span>
        </div>
        <span
          style={{
            fontFamily: MONO_FONT,
            fontSize: isVertical ? 18 : 16,
            color: "rgba(255,255,255,0.58)",
          }}
        >
          {brandHandle || "@qabid1"}
        </span>
      </div>

      {/* Real Speaker Picture-in-Picture Portal with Spinning Halo */}
      <div
        style={{
          position: "absolute",
          top: isVertical ? 210 : "50%",
          left: isVertical ? "50%" : "auto",
          right: isVertical ? "auto" : 118,
          transform: isVertical
            ? `translateX(-50%) scale(${portalEnter.toFixed(3)})`
            : `translateY(-50%) scale(${portalEnter.toFixed(3)})`,
          width: portalSize,
          height: portalSize,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          zIndex: 22,
        }}
      >
        {/* Rotating outer ring */}
        <svg
          width={portalSize + 52}
          height={portalSize + 52}
          viewBox={`0 0 ${portalSize + 52} ${portalSize + 52}`}
          style={{
            position: "absolute",
            transform: `rotate(${ringRot.toFixed(1)}deg)`,
          }}
        >
          <circle
            cx={(portalSize + 52) / 2}
            cy={(portalSize + 52) / 2}
            r={portalSize / 2 + 16}
            fill="none"
            stroke={accentColor}
            strokeWidth={3}
            strokeDasharray="18 22"
            opacity={0.78}
          />
        </svg>

        <div
          style={{
            width: portalSize,
            height: portalSize,
            borderRadius: "50%",
            overflow: "hidden",
            border: `5px solid ${accentColor}`,
            boxShadow: `0 28px 80px rgba(0,0,0,0.85), 0 0 48px ${accentColor}38`,
            backgroundColor: "#0D1322",
          }}
        >
          {videoSrc && (
            <OffthreadVideo
              src={videoSrc}
              startFrom={safeStart}
              muted
              style={{
                width: "100%",
                height: "100%",
                objectFit: "cover",
                objectPosition: "center 25%",
                filter: "contrast(1.06) saturate(1.06)",
              }}
            />
          )}
        </div>
      </div>

      {/* Expressive Kinetic Word-by-Word Typography Stage */}
      <div
        style={{
          position: "absolute",
          left: isVertical ? 76 : 92,
          right: isVertical ? 76 : 700,
          top: isVertical ? 880 : "50%",
          transform: isVertical ? "none" : "translateY(-50%)",
          display: "flex",
          flexDirection: "column",
          alignItems: isVertical ? "center" : "flex-start",
          textAlign: isVertical ? "center" : "left",
          zIndex: 25,
        }}
      >
        <div
          style={{
            fontFamily: MONO_FONT,
            fontWeight: 700,
            fontSize: isVertical ? 18 : 15,
            letterSpacing: "0.22em",
            color: accentColor,
            marginBottom: 18,
            textTransform: "uppercase",
          }}
        >
          {title.slice(0, 42)}
        </div>

        {page ? (
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              justifyContent: isVertical ? "center" : "flex-start",
              gap: isVertical ? "12px 16px" : "10px 16px",
            }}
          >
            {page.words.map((w, idx) => {
              const spoken = ms >= w.startMs;
              const active = ms >= w.startMs && ms <= w.endMs + 90;
              return (
                <span
                  key={`${w.startMs}-${idx}`}
                  style={{
                    fontFamily: INTER_FONT,
                    fontWeight: active ? 900 : 700,
                    fontSize: isVertical ? (active ? 68 : 56) : active ? 72 : 58,
                    lineHeight: 1.12,
                    letterSpacing: "-0.03em",
                    color: active ? "#05070B" : spoken ? "#FFFFFF" : "rgba(255,255,255,0.28)",
                    backgroundColor: active ? accentColor : "transparent",
                    padding: active ? "2px 14px" : "2px 2px",
                    borderRadius: 10,
                    transform: active ? "scale(1.06)" : "scale(1)",
                    display: "inline-block",
                    boxShadow: active ? `0 8px 28px ${accentColor}55` : "none",
                  }}
                >
                  {w.text}
                </span>
              );
            })}
          </div>
        ) : (
          <div
            style={{
              fontFamily: SERIF_FONT,
              fontSize: isVertical ? 64 : 72,
              lineHeight: 1.1,
              color: "#FFFFFF",
            }}
          >
            {title}
          </div>
        )}
      </div>
    </AbsoluteFill>
  );
};
