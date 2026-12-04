import React from "react";
import { AbsoluteFill, staticFile } from "remotion";
import tokens from "../../_brand/tokens.json";
import { loadBrandFonts } from "./fonts";
import type { ThumbJobProps } from "./types";

const DUST_PARTICLES = [
  { top: 210, left: 140, size: 7, opacity: 0.55 },
  { top: 340, left: 820, size: 5, opacity: 0.45 },
  { top: 470, left: 260, size: 9, opacity: 0.35 },
  { top: 620, left: 930, size: 6, opacity: 0.5 },
  { top: 760, left: 110, size: 8, opacity: 0.4 },
  { top: 890, left: 740, size: 5, opacity: 0.45 },
  { top: 1090, left: 890, size: 7, opacity: 0.35 },
  { top: 1210, left: 190, size: 6, opacity: 0.4 },
];

export const QabThumb: React.FC<ThumbJobProps> = ({
  bgImageSrc,
  brandName,
  kicker,
  headlineWords,
  pillText,
}) => {
  loadBrandFonts();

  const resolvedBg =
    bgImageSrc.startsWith("data:") || bgImageSrc.startsWith("http")
      ? bgImageSrc
      : bgImageSrc
        ? staticFile(bgImageSrc)
        : "";

  return (
    <AbsoluteFill style={{ backgroundColor: "#0A0A0E", overflow: "hidden" }}>
      {/* Full-bleed 9:16 stylized stream artwork */}
      {resolvedBg ? (
        <img
          src={resolvedBg}
          alt=""
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            objectFit: "cover",
            objectPosition: "50% 35%",
            filter: "contrast(1.12) saturate(1.18)",
          }}
        />
      ) : (
        <AbsoluteFill
          style={{
            background:
              "radial-gradient(circle at 55% 30%, #2d2347 0%, #14141C 58%, #09090d 100%)",
          }}
        />
      )}

      {/* Subtle warm cinematic rim tint & dark bottom vignette for poster readability */}
      <AbsoluteFill
        style={{
          background:
            "linear-gradient(180deg, rgba(10,10,14,0.34) 0%, rgba(10,10,14,0.02) 26%, rgba(10,10,14,0.12) 55%, rgba(10,10,14,0.88) 84%, rgba(10,10,14,0.96) 100%)",
          pointerEvents: "none",
        }}
      />

      {/* Atmospheric light dust particles */}
      {DUST_PARTICLES.map((p, idx) => (
        <div
          key={idx}
          style={{
            position: "absolute",
            top: p.top,
            left: p.left,
            width: p.size,
            height: p.size,
            borderRadius: "50%",
            backgroundColor: "#FFF7D6",
            opacity: p.opacity,
            boxShadow: "0 0 10px rgba(255, 230, 0, 0.45)",
            pointerEvents: "none",
          }}
        />
      ))}

      {/* Top-right studio signature mark (mirrors Gen Studio mark) */}
      <div
        style={{
          position: "absolute",
          top: 86,
          right: 76,
          display: "flex",
          flexDirection: "column",
          alignItems: "flex-end",
          zIndex: 10,
        }}
      >
        <div
          style={{
            fontFamily: "'Montserrat', sans-serif",
            fontWeight: 900,
            fontStyle: "italic",
            fontSize: 44,
            lineHeight: 0.92,
            letterSpacing: "0.02em",
            color: "#FFFFFF",
            textShadow: "0 6px 18px rgba(0, 0, 0, 0.78)",
          }}
        >
          {brandName}
        </div>
        <div
          style={{
            width: 68,
            height: 6,
            marginTop: 6,
            borderRadius: 999,
            backgroundColor: tokens.colors.brand.voltYellow,
            transform: "skewX(-18deg)",
            boxShadow: "0 0 14px rgba(255, 230, 0, 0.55)",
          }}
        />
      </div>

      {/* Bottom-left editorial poster typography lockup (mirrors Gen Studio posters) */}
      <div
        style={{
          position: "absolute",
          bottom: 240,
          left: 76,
          right: 76,
          display: "flex",
          flexDirection: "column",
          alignItems: "flex-start",
          zIndex: 12,
        }}
      >
        {kicker ? (
          <div
            style={{
              fontFamily: "'Montserrat', sans-serif",
              fontWeight: 300,
              fontStyle: "italic",
              fontSize: 44,
              lineHeight: 1.05,
              letterSpacing: "0.04em",
              textTransform: "uppercase",
              color: tokens.colors.brand.voltYellow,
              marginBottom: 14,
              textShadow: "0 4px 16px rgba(0, 0, 0, 0.85)",
            }}
          >
            {kicker}
          </div>
        ) : null}

        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: "6px 20px",
            alignItems: "baseline",
            maxWidth: 920,
          }}
        >
          {headlineWords.map((w, idx) => {
            const isYellow = w.style === "lightYellow";
            return (
              <span
                key={`${w.text}-${idx}`}
                style={{
                  fontFamily: "'Montserrat', sans-serif",
                  fontWeight: isYellow ? 300 : 900,
                  fontStyle: "italic",
                  fontSize: 94,
                  lineHeight: 0.96,
                  letterSpacing: "-0.01em",
                  textTransform: "uppercase",
                  color: isYellow
                    ? tokens.colors.brand.voltYellow
                    : tokens.colors.brand.pureWhite,
                  textShadow: "0 10px 26px rgba(0, 0, 0, 0.92)",
                }}
              >
                {w.text}
              </span>
            );
          })}
        </div>

        {/* Outlined yellow capsule pill */}
        {pillText ? (
          <div
            style={{
              marginTop: 34,
              border: `3px solid ${tokens.colors.brand.voltYellow}`,
              borderRadius: 999,
              padding: "16px 36px",
              backgroundColor: "rgba(10, 10, 14, 0.52)",
              boxShadow: "0 8px 24px rgba(0, 0, 0, 0.65)",
            }}
          >
            <span
              style={{
                fontFamily: "'Montserrat', sans-serif",
                fontWeight: 700,
                fontStyle: "italic",
                fontSize: 28,
                letterSpacing: "0.08em",
                textTransform: "uppercase",
                color: "#FFFFFF",
              }}
            >
              {pillText}
            </span>
          </div>
        ) : null}
      </div>
    </AbsoluteFill>
  );
};
