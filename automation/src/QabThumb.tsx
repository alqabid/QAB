import React from "react";
import { AbsoluteFill, staticFile } from "remotion";
import tokens from "../../_brand/tokens.json";
import { loadBrandFonts } from "./fonts";
import type { ThumbJobProps } from "./types";

const MICRO_DUST = [
  { top: 155, left: 108, size: 3, opacity: 0.42 },
  { top: 245, left: 185, size: 2, opacity: 0.35 },
  { top: 320, left: 95, size: 3, opacity: 0.28 },
  { top: 410, left: 260, size: 2, opacity: 0.4 },
  { top: 530, left: 145, size: 3, opacity: 0.32 },
  { top: 280, left: 790, size: 2, opacity: 0.35 },
  { top: 460, left: 930, size: 3, opacity: 0.38 },
  { top: 690, left: 860, size: 2, opacity: 0.32 },
  { top: 820, left: 120, size: 3, opacity: 0.36 },
  { top: 1080, left: 940, size: 2, opacity: 0.3 },
  { top: 1180, left: 210, size: 3, opacity: 0.26 },
  { top: 1320, left: 810, size: 2, opacity: 0.28 },
];

function resolveAsset(src?: string): string {
  if (!src) return "";
  if (src.startsWith("data:") || src.startsWith("http")) return src;
  return staticFile(src);
}

const BrushSignature: React.FC<{ brandName: string }> = ({ brandName }) => {
  const cleanTop = (brandName || "Qab").replace(/[^a-zA-Z0-9]/g, "") || "Qab";
  const displayTop =
    cleanTop.charAt(0).toUpperCase() + cleanTop.slice(1).toLowerCase();

  return (
    <div
      style={{
        position: "absolute",
        top: 66,
        right: 68,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        transform: "rotate(-6deg)",
        zIndex: 20,
        pointerEvents: "none",
      }}
    >
      <div
        style={{
          fontFamily: "'Yellowtail', 'Montserrat', sans-serif",
          fontWeight: 400,
          fontSize: 54,
          lineHeight: 0.82,
          color: "#FFFFFF",
          textShadow: "0 4px 18px rgba(0, 0, 0, 0.78)",
        }}
      >
        {displayTop}
      </div>
      <div
        style={{
          fontFamily: "'Yellowtail', 'Montserrat', sans-serif",
          fontWeight: 400,
          fontSize: 48,
          lineHeight: 0.8,
          color: "#FFFFFF",
          marginTop: -4,
          textShadow: "0 4px 18px rgba(0, 0, 0, 0.78)",
        }}
      >
        Studio
      </div>
    </div>
  );
};

const TransparentYellowPill: React.FC<{ text: string }> = ({ text }) => (
  <div
    style={{
      marginTop: 26,
      border: `2.5px solid ${tokens.colors.brand.voltYellow}`,
      borderRadius: 999,
      padding: "13px 34px",
      backgroundColor: "rgba(0, 0, 0, 0.16)",
      boxShadow: "0 6px 20px rgba(0, 0, 0, 0.35)",
      display: "inline-flex",
      alignItems: "center",
      justifyContent: "center",
    }}
  >
    <span
      style={{
        fontFamily: "'Montserrat', sans-serif",
        fontWeight: 700,
        fontStyle: "italic",
        fontSize: 23,
        letterSpacing: "0.08em",
        textTransform: "uppercase",
        color: "#FFFFFF",
      }}
    >
      {text}
    </span>
  </div>
);

const ChamferBadge: React.FC<{
  label: string;
  fontSize?: number;
  width?: number;
  height?: number;
}> = ({ label, fontSize = 20, width = 285, height = 56 }) => {
  const cut = 14;
  return (
    <div
      style={{
        position: "relative",
        width,
        height,
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        gap: 12,
      }}
    >
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        style={{ position: "absolute", inset: 0, pointerEvents: "none" }}
      >
        <polygon
          points={`2,2 ${width - 2},2 ${width - 2},${height - cut - 2} ${width - cut - 2},${height - 2} 2,${height - 2}`}
          fill="rgba(10, 12, 18, 0.42)"
          stroke="rgba(255, 255, 255, 0.9)"
          strokeWidth="2"
        />
      </svg>
      <span
        style={{
          position: "relative",
          zIndex: 2,
          fontFamily: "'Montserrat', sans-serif",
          fontWeight: 700,
          fontSize,
          letterSpacing: "0.07em",
          textTransform: "uppercase",
          color: "#FFFFFF",
          display: "inline-flex",
          alignItems: "center",
          gap: 10,
        }}
      >
        <span>{label}</span>
        <svg
          width={fontSize * 0.9}
          height={fontSize * 0.9}
          viewBox="0 0 24 24"
          fill="none"
          stroke="#FFFFFF"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <line x1="7" y1="17" x2="17" y2="7" />
          <polyline points="7 7 17 7 17 17" />
        </svg>
      </span>
    </div>
  );
};

export const QabThumb: React.FC<ThumbJobProps> = ({
  bgImageSrc,
  brandName,
  brandHandle = "@qabid1",
  avatarSrc = "logo.png",
  styleVariant = "editorial-gold",
  kicker,
  headlineWords,
  pillText,
}) => {
  loadBrandFonts();

  const resolvedBg = resolveAsset(bgImageSrc);
  const resolvedAvatar = resolveAsset(avatarSrc);
  const compactWords = (headlineWords || []).slice(0, 4);

  const filterCss =
    styleVariant === "neon-cyber"
      ? "contrast(1.14) saturate(1.24)"
      : "contrast(1.09) saturate(1.18)";

  return (
    <AbsoluteFill style={{ backgroundColor: "#08090C", overflow: "hidden" }}>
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
            objectPosition: "50% 32%",
            filter: filterCss,
          }}
        />
      ) : (
        <AbsoluteFill
          style={{
            background:
              "radial-gradient(circle at 55% 28%, #26203c 0%, #121218 62%, #07070b 100%)",
          }}
        />
      )}

      {styleVariant === "neon-cyber" ? (
        <>
          <AbsoluteFill
            style={{
              background:
                "radial-gradient(circle at 12% 28%, rgba(0, 229, 255, 0.34) 0%, rgba(0, 229, 255, 0) 48%), radial-gradient(circle at 88% 34%, rgba(255, 38, 132, 0.30) 0%, rgba(255, 38, 132, 0) 48%)",
              mixBlendMode: "screen",
              pointerEvents: "none",
            }}
          />
          <AbsoluteFill
            style={{
              background:
                "linear-gradient(180deg, rgba(6,8,14,0.62) 0%, rgba(6,8,14,0.0) 20%, rgba(6,8,14,0.0) 64%, rgba(6,8,14,0.82) 86%, rgba(6,8,14,0.95) 100%)",
              pointerEvents: "none",
            }}
          />

          {/* Top-left chamfered badge */}
          <div style={{ position: "absolute", top: 68, left: 64, zIndex: 20 }}>
            <ChamferBadge label="WATCH NOW" width={270} height={54} fontSize={19} />
          </div>

          {/* Top-right creator avatar pill */}
          <div
            style={{
              position: "absolute",
              top: 64,
              right: 64,
              zIndex: 20,
              display: "flex",
              alignItems: "center",
              gap: 14,
              padding: "8px 26px 8px 10px",
              borderRadius: 999,
              backgroundColor: "rgba(12, 13, 18, 0.78)",
              border: "1.5px solid rgba(255, 255, 255, 0.18)",
              boxShadow: "0 12px 30px rgba(0, 0, 0, 0.55)",
            }}
          >
            {resolvedAvatar ? (
              <img
                src={resolvedAvatar}
                alt=""
                style={{
                  width: 58,
                  height: 58,
                  borderRadius: "50%",
                  objectFit: "cover",
                  backgroundColor: "#141418",
                  border: "2px solid rgba(255, 255, 255, 0.25)",
                }}
              />
            ) : null}
            <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="#38BDF8">
                  <circle cx="12" cy="12" r="10" />
                  <path
                    d="M8.5 12.2l2.3 2.3 4.8-4.8"
                    fill="none"
                    stroke="#FFFFFF"
                    strokeWidth="2.3"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                <span
                  style={{
                    fontFamily: "'Montserrat', sans-serif",
                    fontWeight: 900,
                    fontSize: 22,
                    letterSpacing: "0.04em",
                    color: "#FFFFFF",
                  }}
                >
                  {(brandName || "QAB").toUpperCase()}
                </span>
              </div>
              <span
                style={{
                  fontFamily: "'Montserrat', sans-serif",
                  fontWeight: 500,
                  fontSize: 16,
                  color: "rgba(255, 255, 255, 0.72)",
                }}
              >
                {brandHandle}
              </span>
            </div>
          </div>

          {/* Centered neon headline & chamfered action badge */}
          <div
            style={{
              position: "absolute",
              bottom: 168,
              left: 64,
              right: 64,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              textAlign: "center",
              zIndex: 20,
            }}
          >
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                justifyContent: "center",
                gap: "4px 18px",
                maxWidth: 940,
                marginBottom: 24,
              }}
            >
              {compactWords.map((w, idx) => {
                const isAccent = w.style === "lightYellow";
                return (
                  <span
                    key={`${w.text}-${idx}`}
                    style={{
                      fontFamily: "'Montserrat', sans-serif",
                      fontWeight: 900,
                      fontStyle: "italic",
                      fontSize: 82,
                      lineHeight: 0.92,
                      letterSpacing: "-0.01em",
                      textTransform: "uppercase",
                      color: isAccent ? tokens.colors.brand.voltYellow : "#FFFFFF",
                      textShadow:
                        "0 8px 24px rgba(0, 0, 0, 0.92), 0 0 28px rgba(0, 229, 255, 0.25)",
                    }}
                  >
                    {w.text}
                  </span>
                );
              })}
            </div>
            <ChamferBadge
              label={pillText || "WATCH FULL CLIP"}
              width={360}
              height={60}
              fontSize={21}
            />
          </div>

          {/* Clean 3-column bottom bar */}
          <div
            style={{
              position: "absolute",
              bottom: 54,
              left: 64,
              right: 64,
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              zIndex: 20,
              fontFamily: "'Montserrat', sans-serif",
              fontWeight: 700,
              fontSize: 20,
              letterSpacing: "0.08em",
              color: "rgba(255, 255, 255, 0.88)",
              textShadow: "0 2px 10px rgba(0, 0, 0, 0.85)",
            }}
          >
            <span>▶ SHORTS</span>
            <span>QAB.STUDIO</span>
            <span>{brandHandle.toUpperCase()}</span>
          </div>
        </>
      ) : (
        <>
          {/* Editorial Gold (Sample 3) & Editorial Stack (Sample 4) */}
          <AbsoluteFill
            style={{
              background:
                "linear-gradient(180deg, rgba(8,9,12,0.18) 0%, rgba(8,9,12,0.0) 18%, rgba(8,9,12,0.0) 58%, rgba(8,9,12,0.72) 84%, rgba(8,9,12,0.92) 100%)",
              pointerEvents: "none",
            }}
          />

          {/* Subtle analog film dust specks */}
          {MICRO_DUST.map((d, idx) => (
            <div
              key={idx}
              style={{
                position: "absolute",
                top: d.top,
                left: d.left,
                width: d.size,
                height: d.size,
                borderRadius: "50%",
                backgroundColor: "rgba(255, 250, 232, 0.9)",
                opacity: d.opacity,
                pointerEvents: "none",
              }}
            />
          ))}

          <BrushSignature brandName={brandName} />

          {/* Bottom-left editorial typography lockup */}
          <div
            style={{
              position: "absolute",
              bottom: 185,
              left: 72,
              right: 72,
              display: "flex",
              flexDirection: "column",
              alignItems: "flex-start",
              zIndex: 20,
            }}
          >
            {styleVariant === "editorial-stack" ? (
              <>
                {kicker ? (
                  <div
                    style={{
                      fontFamily: "'Montserrat', sans-serif",
                      fontWeight: 300,
                      fontStyle: "italic",
                      fontSize: 58,
                      lineHeight: 0.96,
                      letterSpacing: "0.01em",
                      textTransform: "uppercase",
                      color: tokens.colors.brand.voltYellow,
                      marginBottom: 8,
                      textShadow: "0 6px 20px rgba(0, 0, 0, 0.85)",
                    }}
                  >
                    {kicker}
                  </div>
                ) : null}

                <div
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    gap: "0px 22px",
                    alignItems: "baseline",
                    maxWidth: 880,
                  }}
                >
                  {compactWords.map((w, idx) => (
                    <span
                      key={`${w.text}-${idx}`}
                      style={{
                        fontFamily: "'Montserrat', sans-serif",
                        fontWeight: 900,
                        fontStyle: "italic",
                        fontSize: 108,
                        lineHeight: 0.88,
                        letterSpacing: "-0.02em",
                        textTransform: "uppercase",
                        color: "#FFFFFF",
                        textShadow: "0 10px 28px rgba(0, 0, 0, 0.88)",
                      }}
                    >
                      {w.text}
                    </span>
                  ))}
                </div>
              </>
            ) : (
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  gap: "2px 22px",
                  alignItems: "baseline",
                  maxWidth: 880,
                }}
              >
                {compactWords.map((w, idx) => {
                  const isLightYellow = w.style === "lightYellow";
                  return (
                    <span
                      key={`${w.text}-${idx}`}
                      style={{
                        fontFamily: "'Montserrat', sans-serif",
                        fontWeight: isLightYellow ? 300 : 900,
                        fontStyle: "italic",
                        fontSize: 102,
                        lineHeight: 0.9,
                        letterSpacing: "-0.015em",
                        textTransform: "uppercase",
                        color: isLightYellow
                          ? tokens.colors.brand.voltYellow
                          : "#FFFFFF",
                        textShadow: "0 10px 28px rgba(0, 0, 0, 0.9)",
                      }}
                    >
                      {w.text}
                    </span>
                  );
                })}
              </div>
            )}

            {pillText ? <TransparentYellowPill text={pillText} /> : null}
          </div>
        </>
      )}
    </AbsoluteFill>
  );
};
