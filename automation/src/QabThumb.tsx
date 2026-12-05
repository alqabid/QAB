import React from "react";
import { AbsoluteFill, staticFile } from "remotion";
import { loadBrandFonts } from "./fonts";
import type { PosterTheme, ThumbDesign, ThumbJobProps } from "./types";

function resolveAsset(src?: string): string {
  if (!src) return "";
  if (src.startsWith("data:") || src.startsWith("http")) return src;
  return staticFile(src);
}

function parseHexRgb(hex: string, fallback: [number, number, number]): [number, number, number] {
  const m = /^#([0-9a-fA-F]{2})([0-9a-fA-F]{2})([0-9a-fA-F]{2})$/.exec(hex.trim());
  if (!m) return fallback;
  return [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)];
}

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function toHex(r: number, g: number, b: number): string {
  return (
    "#" +
    [clampByte(r), clampByte(g), clampByte(b)]
      .map((x) => x.toString(16).padStart(2, "0"))
      .join("")
  );
}

function mixHex(hexA: string, hexB: string, t: number): string {
  const [r1, g1, b1] = parseHexRgb(hexA, [255, 180, 70]);
  const [r2, g2, b2] = parseHexRgb(hexB, [255, 255, 255]);
  return toHex(r1 + (r2 - r1) * t, g1 + (g2 - g1) * t, b1 + (b2 - b1) * t);
}

function hexAlpha(hex: string, alpha: number): string {
  const [r, g, b] = parseHexRgb(hex, [10, 10, 14]);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function fitSvgFontSize(text: string, maxFont: number, maxWidth = 910, widthRatio = 0.64): number {
  const len = Math.max(1, String(text || "").length);
  const fit = Math.floor(maxWidth / (len * widthRatio));
  return Math.max(54, Math.min(maxFont, fit));
}

const BrushSignature: React.FC<{
  brandName: string;
  position?: "top-right" | "top-left" | "bottom-center";
}> = ({ brandName, position = "top-right" }) => {
  const cleanTop = (brandName || "Qab").replace(/[^a-zA-Z0-9]/g, "") || "Qab";
  const displayTop = cleanTop.charAt(0).toUpperCase() + cleanTop.slice(1).toLowerCase();

  const posStyle: React.CSSProperties =
    position === "bottom-center"
      ? {
          bottom: 44,
          left: "50%",
          transform: "translateX(-50%) rotate(-5deg)",
        }
      : position === "top-left"
        ? {
            top: 52,
            left: 58,
            transform: "rotate(-6deg)",
          }
        : {
            top: 56,
            right: 58,
            transform: "rotate(-6deg)",
          };

  const mainSize = position === "bottom-center" ? 36 : 48;
  const subSize = position === "bottom-center" ? 32 : 42;

  return (
    <div
      style={{
        position: "absolute",
        ...posStyle,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        zIndex: 25,
        pointerEvents: "none",
      }}
    >
      <div
        style={{
          fontFamily: "'Yellowtail', 'Montserrat', sans-serif",
          fontSize: mainSize,
          lineHeight: 0.8,
          color: "#FFFFFF",
          textShadow: "0 4px 16px rgba(0, 0, 0, 0.85)",
        }}
      >
        {displayTop}
      </div>
      <div
        style={{
          fontFamily: "'Yellowtail', 'Montserrat', sans-serif",
          fontSize: subSize,
          lineHeight: 0.78,
          color: "#FFFFFF",
          marginTop: -2,
          textShadow: "0 4px 16px rgba(0, 0, 0, 0.85)",
        }}
      >
        Studio
      </div>
    </div>
  );
};

const CreatorPill: React.FC<{ avatarSrc: string; brandName: string; brandHandle: string }> = ({
  avatarSrc,
  brandName,
  brandHandle,
}) => (
  <div
    style={{
      position: "absolute",
      top: 56,
      right: 54,
      zIndex: 25,
      display: "flex",
      alignItems: "center",
      gap: 12,
      padding: "7px 22px 7px 8px",
      borderRadius: 999,
      backgroundColor: "rgba(12, 13, 18, 0.78)",
      border: "1.5px solid rgba(255, 255, 255, 0.22)",
      boxShadow: "0 10px 26px rgba(0, 0, 0, 0.55)",
    }}
  >
    {avatarSrc ? (
      <img
        src={avatarSrc}
        alt=""
        style={{
          width: 52,
          height: 52,
          borderRadius: "50%",
          objectFit: "cover",
          backgroundColor: "#141418",
          border: "2px solid rgba(255, 255, 255, 0.28)",
        }}
      />
    ) : null}
    <div style={{ display: "flex", flexDirection: "column", gap: 1 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="#38BDF8">
          <circle cx="12" cy="12" r="10" />
          <path
            d="M8.5 12.2l2.3 2.3 4.8-4.8"
            fill="none"
            stroke="#FFFFFF"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        <span
          style={{
            fontFamily: "'Montserrat', sans-serif",
            fontWeight: 900,
            fontSize: 20,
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
          fontWeight: 600,
          fontSize: 14,
          color: "rgba(255, 255, 255, 0.75)",
        }}
      >
        {brandHandle}
      </span>
    </div>
  </div>
);

const YouTubeFooterTag: React.FC<{ brandHandle: string }> = ({ brandHandle }) => (
  <div
    style={{
      position: "absolute",
      bottom: 86,
      left: 0,
      right: 0,
      display: "flex",
      flexDirection: "column",
      alignItems: "center",
      gap: 6,
      zIndex: 24,
      pointerEvents: "none",
    }}
  >
    <div
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 9,
        padding: "6px 16px",
        borderRadius: 10,
        backgroundColor: "rgba(15, 15, 18, 0.74)",
        border: "1.5px solid rgba(255, 255, 255, 0.2)",
      }}
    >
      <svg width="24" height="17" viewBox="0 0 24 17">
        <rect width="24" height="17" rx="4.5" fill="#FF0000" />
        <polygon points="10,4.5 16.5,8.5 10,12.5" fill="#FFFFFF" />
      </svg>
      <span
        style={{
          fontFamily: "'Montserrat', sans-serif",
          fontWeight: 900,
          fontSize: 19,
          letterSpacing: "0.06em",
          color: "#FFFFFF",
        }}
      >
        YOUTUBE SHORTS
      </span>
    </div>
    <div
      style={{
        fontFamily: "'Montserrat', sans-serif",
        fontWeight: 700,
        fontSize: 25,
        letterSpacing: "0.01em",
        color: "#FFFFFF",
        textShadow: "0 4px 16px rgba(0, 0, 0, 0.9)",
      }}
    >
      youtube.com/{brandHandle}
    </div>
  </div>
);

/**
 * Renders 3D Extruded + Metallic Beveled SVG Blockbuster Title (mirrors Sample 1 & Sample 4)
 */
const Extruded3DTitleLockup: React.FC<{
  topLine: string;
  mainTitle: string;
  bottomLine?: string;
  primaryColor: string;
  accentColor: string;
  skewDeg?: number;
  maxMainFont?: number;
  chromeSplit?: boolean;
}> = ({
  topLine,
  mainTitle,
  bottomLine,
  primaryColor,
  accentColor,
  skewDeg = -3,
  maxMainFont = 165,
  chromeSplit = false,
}) => {
  const lightGold = mixHex(primaryColor, "#FFFFFF", 0.58);
  const darkGold = mixHex(primaryColor, "#000000", 0.36);
  const extrudeColor = mixHex(primaryColor, "#000000", 0.78);
  const accentLight = mixHex(accentColor, "#FFFFFF", 0.45);
  const accentDark = mixHex(accentColor, "#000000", 0.35);

  const mainFont = fitSvgFontSize(mainTitle, maxMainFont, 930, 0.62);
  const topFont = fitSvgFontSize(topLine || "QAB", 86, 820, 0.58);
  const extrudeLayers = [12, 10, 8, 6, 4, 2];

  return (
    <div
      style={{
        position: "absolute",
        bottom: 195,
        left: 0,
        right: 0,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        zIndex: 22,
        transform: `rotate(${skewDeg}deg)`,
        pointerEvents: "none",
      }}
    >
      <svg
        width="1020"
        height="340"
        viewBox="0 0 1020 340"
        style={{ overflow: "visible" }}
      >
        <defs>
          <linearGradient id="metalPrimary" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={chromeSplit ? "#FFFFFF" : lightGold} />
            <stop offset="48%" stopColor={chromeSplit ? "#E2E8F0" : primaryColor} />
            <stop offset="100%" stopColor={chromeSplit ? "#94A3B8" : darkGold} />
          </linearGradient>
          <linearGradient id="metalSilver" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="55%" stopColor="#E5E7EB" />
            <stop offset="100%" stopColor="#9CA3AF" />
          </linearGradient>
          <linearGradient id="metalAccent" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={accentLight} />
            <stop offset="52%" stopColor={accentColor} />
            <stop offset="100%" stopColor={accentDark} />
          </linearGradient>
          <filter id="posterShadow" x="-15%" y="-15%" width="130%" height="140%">
            <feDropShadow dx="0" dy="14" stdDeviation="14" floodColor="#000000" floodOpacity="0.82" />
          </filter>
        </defs>

        {topLine ? (
          <g filter="url(#posterShadow)">
            {[6, 4, 2].map((d) => (
              <text
                key={`top-ext-${d}`}
                x={510 + d * 0.7}
                y={104 + d}
                textAnchor="middle"
                fontFamily="'Archivo Black', 'Montserrat', sans-serif"
                fontWeight="900"
                fontStyle="italic"
                fontSize={topFont}
                fill="#11131A"
                stroke="#11131A"
                strokeWidth="7"
                strokeLinejoin="round"
              >
                {topLine}
              </text>
            ))}
            <text
              x="510"
              y="104"
              textAnchor="middle"
              fontFamily="'Archivo Black', 'Montserrat', sans-serif"
              fontWeight="900"
              fontStyle="italic"
              fontSize={topFont}
              fill={chromeSplit ? "url(#metalAccent)" : "url(#metalSilver)"}
              stroke="#FFFFFF"
              strokeWidth="2.5"
              strokeLinejoin="round"
            >
              {topLine}
            </text>
          </g>
        ) : null}

        <g filter="url(#posterShadow)">
          {extrudeLayers.map((d) => (
            <text
              key={`ext-${d}`}
              x={510 + d * 0.65}
              y={240 + d}
              textAnchor="middle"
              fontFamily="'Archivo Black', 'Montserrat', sans-serif"
              fontWeight="900"
              fontStyle="italic"
              fontSize={mainFont}
              fill={extrudeColor}
              stroke={extrudeColor}
              strokeWidth="12"
              strokeLinejoin="round"
            >
              {mainTitle}
            </text>
          ))}
          <text
            x="510"
            y="240"
            textAnchor="middle"
            fontFamily="'Archivo Black', 'Montserrat', sans-serif"
            fontWeight="900"
            fontStyle="italic"
            fontSize={mainFont}
            fill="url(#metalPrimary)"
            stroke={chromeSplit ? accentColor : "#FFFFFF"}
            strokeWidth="3.5"
            strokeLinejoin="round"
          >
            {mainTitle}
          </text>
        </g>

        {bottomLine ? (
          <text
            x="510"
            y="302"
            textAnchor="middle"
            fontFamily="'Montserrat', sans-serif"
            fontWeight="900"
            fontStyle="italic"
            fontSize="38"
            letterSpacing="3"
            fill="#FFFFFF"
            stroke="#000000"
            strokeWidth="6"
            paintOrder="stroke"
          >
            {bottomLine}
          </text>
        ) : null}
      </svg>
    </div>
  );
};

export const QabThumb: React.FC<ThumbJobProps> = ({
  bgImageSrc,
  subjectImageSrc,
  secondarySubjectImageSrc,
  brandName,
  brandHandle = "@qabid1",
  avatarSrc = "logo.png",
  styleVariant,
  design,
  kicker,
  headlineWords,
  pillText,
}) => {
  loadBrandFonts();

  const resolvedBg = resolveAsset(bgImageSrc);
  const resolvedSubjectA = resolveAsset(subjectImageSrc);
  const resolvedSubjectB = resolveAsset(secondarySubjectImageSrc);
  const resolvedAvatar = resolveAsset(avatarSrc);

  const fallbackTheme: PosterTheme =
    styleVariant === "neon-cyber"
      ? "cyber-tall-blue"
      : styleVariant === "editorial-stack"
        ? "blockbuster-impact"
        : "mafiathon-vintage";

  const activeDesign: ThumbDesign = design || {
    posterTheme: fallbackTheme,
    primaryColor: "#FFD447",
    secondaryColor: "#2C241B",
    accentColor: "#F6EFE2",
    topLine: kicker || (headlineWords?.[0]?.text ?? "LIVE"),
    mainTitle: (headlineWords || []).slice(0, 2).map((w) => w.text).join(" ") || "VIRAL",
    bottomLine: pillText || "",
  };

  const theme = activeDesign.posterTheme;
  const pColor = activeDesign.primaryColor || "#FFB347";
  const sColor = activeDesign.secondaryColor || "#7C3AED";
  const aColor = activeDesign.accentColor || "#FFE600";
  const topText = activeDesign.topLine || kicker || "";
  const mainText = activeDesign.mainTitle || "VIRAL";
  const bottomText = activeDesign.bottomLine || pillText || "";
  const isMafiathon = theme === "mafiathon-vintage";
  const isVsBoxing = theme === "vs-1v1-boxing";
  const isDarkDocTop = theme === "dark-doc-top";
  const isDarkDocBottom = theme === "dark-doc-bottom";
  const isDarkDoc = isDarkDocTop || isDarkDocBottom;
  const isVideoFrame3DBlue = theme === "video-frame-3d-blue";
  const hasFighterB = Boolean(activeDesign.fighterB && activeDesign.fighterB.trim());
  const fighterA =
    activeDesign.fighterA ||
    topText.replace(/\s+(VS|X)$/i, "").trim() ||
    "FIGHTER A";
  const fighterB = activeDesign.fighterB || mainText || "FIGHTER B";
  const vsTitleText = `${fighterA.split(/\s+/)[0]} x ${fighterB.split(/\s+/)[0]}`;

  const maskFeather = isDarkDocBottom
    ? "linear-gradient(180deg, #000000 0%, #000000 72%, rgba(0,0,0,0) 100%)"
    : "linear-gradient(180deg, #000000 0%, #000000 84%, rgba(0,0,0,0) 100%)";

  return (
    <AbsoluteFill
      style={{
        backgroundColor: isMafiathon ? "#F6EFE2" : isDarkDoc ? "#050507" : "#08090E",
        overflow: "hidden",
      }}
    >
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
            filter: isMafiathon
              ? "contrast(1.06) saturate(1.12) sepia(0.08)"
              : isDarkDoc
                ? "contrast(1.14) saturate(0.94) brightness(0.92)"
                : "contrast(1.08) saturate(1.18)",
          }}
        />
      ) : (
        <AbsoluteFill
          style={{
            background: `radial-gradient(circle at 50% 28%, ${pColor}55 0%, ${sColor}66 55%, #07070b 100%)`,
          }}
        />
      )}

      {/* Atmospheric theme tint + readable bottom poster vignette */}
      <AbsoluteFill
        style={{
          background: isMafiathon
            ? "linear-gradient(180deg, rgba(255,214,130,0.12) 0%, transparent 30%, transparent 56%, rgba(28,18,8,0.45) 82%, rgba(16,12,6,0.78) 100%)"
            : isDarkDocTop
              ? "radial-gradient(circle at 50% 56%, rgba(250,204,21,0.08) 0%, transparent 48%), linear-gradient(180deg, rgba(5,6,8,0.92) 0%, rgba(5,6,8,0.72) 28%, rgba(5,6,8,0.12) 50%, rgba(5,6,8,0.65) 86%, rgba(5,6,8,0.94) 100%)"
              : isDarkDocBottom
                ? "linear-gradient(180deg, rgba(5,5,7,0.14) 0%, transparent 28%, rgba(5,5,7,0.68) 62%, #050507 76%, #050507 100%)"
                : isVideoFrame3DBlue
                  ? "linear-gradient(180deg, rgba(4,10,28,0.12) 0%, transparent 24%, transparent 54%, rgba(4,10,28,0.58) 76%, rgba(4,10,28,0.88) 100%)"
                : `radial-gradient(circle at 50% 20%, ${hexAlpha(pColor, 0.2)} 0%, transparent 56%), linear-gradient(180deg, rgba(6,8,14,0.12) 0%, transparent 22%, transparent 50%, ${hexAlpha(sColor, 0.52)} 80%, rgba(6,7,12,0.92) 100%)`,
          pointerEvents: "none",
        }}
      />

      {/* Mafiathon-style Cream Art-Print Border Frame (fades out softly above lower foreground) */}
      {isDarkDocTop ? (
        <>
          {/* Sample Ref 1: Dark Documentary Studio — Top Distressed White + Lime Green + Brush-Stroke Banners + Glowing '?' */}
          <div
            style={{
              position: "absolute",
              top: 520,
              right: 70,
              fontFamily: "'Archivo Black', 'Montserrat', sans-serif",
              fontWeight: 900,
              fontSize: 250,
              lineHeight: 1,
              color: "#FACC15",
              textShadow:
                "0 0 42px rgba(250, 204, 21, 0.85), 0 0 90px rgba(250, 204, 21, 0.45)",
              transform: "rotate(7deg)",
              zIndex: 19,
              pointerEvents: "none",
            }}
          >
            ?
          </div>

          <div
            style={{
              position: "absolute",
              top: 54,
              left: 44,
              right: 44,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              textAlign: "center",
              zIndex: 25,
              pointerEvents: "none",
            }}
          >
            {topText ? (
              <svg width="990" height="145" viewBox="0 0 990 145" style={{ overflow: "visible" }}>
                <defs>
                  <filter id="docTopShadow" x="-10%" y="-10%" width="120%" height="130%">
                    <feDropShadow dx="0" dy="10" stdDeviation="10" floodColor="#000000" floodOpacity="0.92" />
                  </filter>
                </defs>
                <text
                  x="495"
                  y="126"
                  textAnchor="middle"
                  fontFamily="'Archivo Black', 'Montserrat', sans-serif"
                  fontWeight="900"
                  fontSize={fitSvgFontSize(topText, 134, 920, 0.66)}
                  letterSpacing="-1"
                  fill="#FFFFFF"
                  filter="url(#docTopShadow)"
                >
                  {topText}
                </text>
              </svg>
            ) : null}

            <svg
              width="990"
              height="185"
              viewBox="0 0 990 185"
              style={{ overflow: "visible", marginTop: -10 }}
            >
              <defs>
                <linearGradient id="limeDocGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#B6FF2E" />
                  <stop offset="55%" stopColor="#95F61A" />
                  <stop offset="100%" stopColor="#65C40D" />
                </linearGradient>
                <filter id="limeDocShadow" x="-10%" y="-10%" width="120%" height="135%">
                  <feDropShadow dx="0" dy="12" stdDeviation="12" floodColor="#000000" floodOpacity="0.95" />
                </filter>
              </defs>
              <text
                x="495"
                y="162"
                textAnchor="middle"
                fontFamily="'Archivo Black', 'Montserrat', sans-serif"
                fontWeight="900"
                fontSize={fitSvgFontSize(mainText, 178, 930, 0.68)}
                letterSpacing="-2"
                fill="url(#limeDocGrad)"
                filter="url(#limeDocShadow)"
              >
                {mainText}
              </text>
            </svg>

            {/* White ragged brush-stroke bar */}
            <div
              style={{
                position: "relative",
                marginTop: 10,
                padding: "12px 46px",
                backgroundColor: "#FFFFFF",
                clipPath:
                  "polygon(2% 10%, 14% 2%, 34% 7%, 58% 1%, 82% 8%, 97% 2%, 100% 24%, 96% 52%, 99% 84%, 95% 98%, 74% 93%, 48% 99%, 22% 94%, 3% 98%, 0% 72%, 4% 40%)",
                boxShadow: "0 12px 30px rgba(0, 0, 0, 0.85)",
              }}
            >
              <span
                style={{
                  fontFamily: "'Archivo Black', 'Montserrat', sans-serif",
                  fontWeight: 900,
                  fontSize: 54,
                  letterSpacing: "0.02em",
                  color: "#090A0D",
                  lineHeight: 1,
                  display: "block",
                }}
              >
                {bottomText || "WATCH THIS"}
              </span>
            </div>

            {/* Yellow ragged brush-stroke bar */}
            <div
              style={{
                position: "relative",
                marginTop: 10,
                padding: "11px 44px",
                backgroundColor: "#FACC15",
                clipPath:
                  "polygon(1% 6%, 22% 1%, 48% 8%, 76% 2%, 98% 9%, 100% 34%, 96% 64%, 99% 94%, 84% 99%, 56% 93%, 28% 99%, 4% 92%, 0% 60%, 3% 28%)",
                boxShadow: "0 12px 30px rgba(0, 0, 0, 0.85)",
              }}
            >
              <span
                style={{
                  fontFamily: "'Archivo Black', 'Montserrat', sans-serif",
                  fontWeight: 900,
                  fontSize: 52,
                  letterSpacing: "0.02em",
                  color: "#090A0D",
                  lineHeight: 1,
                  display: "block",
                }}
              >
                {activeDesign.categoryBadge ||
                  (hasFighterB ? `VS ${fighterB}` : brandHandle.toUpperCase())}
              </span>
            </div>
          </div>
        </>
      ) : isDarkDocBottom ? (
        <>
          {/* Sample Ref 2: Dark Investigative Collage — Blurred Depth Hazard Badges + White & Red Box + Textured Gold Block Title */}
          <div
            style={{
              position: "absolute",
              top: 760,
              left: -26,
              width: 148,
              height: 148,
              borderRadius: "50%",
              background: "radial-gradient(circle, #FACC15 28%, #854D0E 78%, transparent 100%)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              filter: "blur(5px)",
              opacity: 0.88,
              zIndex: 21,
              pointerEvents: "none",
            }}
          >
            <span
              style={{
                fontFamily: "'Archivo Black', sans-serif",
                fontSize: 82,
                color: "#090A0D",
                fontWeight: 900,
              }}
            >
              !
            </span>
          </div>

          <div
            style={{
              position: "absolute",
              bottom: 24,
              left: 24,
              width: 112,
              height: 98,
              backgroundColor: "#EF1A1A",
              clipPath: "polygon(50% 0%, 100% 100%, 0% 100%)",
              display: "flex",
              alignItems: "flex-end",
              justifyContent: "center",
              paddingBottom: 14,
              filter: "blur(4px)",
              opacity: 0.9,
              transform: "rotate(-14deg)",
              zIndex: 21,
              pointerEvents: "none",
            }}
          >
            <span
              style={{
                fontFamily: "'Archivo Black', sans-serif",
                fontSize: 48,
                color: "#FFFFFF",
                fontWeight: 900,
                lineHeight: 1,
              }}
            >
              !
            </span>
          </div>

          <div
            style={{
              position: "absolute",
              bottom: 72,
              left: 44,
              right: 44,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              textAlign: "center",
              zIndex: 25,
              pointerEvents: "none",
            }}
          >
            <div
              style={{
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 16,
                flexWrap: "wrap",
                marginBottom: 8,
              }}
            >
              <span
                style={{
                  fontFamily: "'Archivo Black', 'Montserrat', sans-serif",
                  fontWeight: 900,
                  fontSize: 64,
                  color: "#FFFFFF",
                  letterSpacing: "0.02em",
                  lineHeight: 1,
                }}
              >
                {hasFighterB ? "VS" : "THE"}
              </span>
              <span
                style={{
                  backgroundColor: "#EF1A1A",
                  color: "#FFFFFF",
                  padding: "10px 26px",
                  fontFamily: "'Archivo Black', 'Montserrat', sans-serif",
                  fontWeight: 900,
                  fontSize: 60,
                  letterSpacing: "0.02em",
                  lineHeight: 1,
                  boxShadow: "0 10px 26px rgba(239, 26, 26, 0.42)",
                }}
              >
                {topText || fighterA || "STORY"}
              </span>
            </div>

            <svg width="990" height="225" viewBox="0 0 990 225" style={{ overflow: "visible" }}>
              <defs>
                <linearGradient id="agendaGoldGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#FFE566" />
                  <stop offset="55%" stopColor="#FACC15" />
                  <stop offset="100%" stopColor="#CA8A04" />
                </linearGradient>
                <pattern
                  id="agendaHalftone"
                  width="8"
                  height="8"
                  patternUnits="userSpaceOnUse"
                  patternTransform="rotate(24)"
                >
                  <circle cx="4" cy="4" r="1.4" fill="#92400E" fillOpacity="0.32" />
                </pattern>
                <filter id="agendaShadow" x="-10%" y="-10%" width="120%" height="135%">
                  <feDropShadow dx="0" dy="14" stdDeviation="12" floodColor="#000000" floodOpacity="0.95" />
                </filter>
              </defs>
              <g filter="url(#agendaShadow)">
                <text
                  x="495"
                  y="192"
                  textAnchor="middle"
                  fontFamily="'Archivo Black', 'Montserrat', sans-serif"
                  fontWeight="900"
                  fontSize={fitSvgFontSize(mainText, 206, 940, 0.66)}
                  letterSpacing="-2"
                  fill="url(#agendaGoldGrad)"
                >
                  {mainText}
                </text>
                <text
                  x="495"
                  y="192"
                  textAnchor="middle"
                  fontFamily="'Archivo Black', 'Montserrat', sans-serif"
                  fontWeight="900"
                  fontSize={fitSvgFontSize(mainText, 206, 940, 0.66)}
                  letterSpacing="-2"
                  fill="url(#agendaHalftone)"
                >
                  {mainText}
                </text>
              </g>
            </svg>

            <div
              style={{
                marginTop: 8,
                maxWidth: 820,
                fontFamily: "'Montserrat', sans-serif",
                fontWeight: 700,
                fontSize: 23,
                lineHeight: 1.35,
                letterSpacing: "0.08em",
                color: "#D4D4D8",
              }}
            >
              {(bottomText ? `${bottomText} · ` : "")}YOUTUBE SHORTS · {brandHandle.toUpperCase()}
            </div>
          </div>
        </>
      ) : isMafiathon ? (
        <div
          style={{
            position: "absolute",
            inset: 0,
            zIndex: 14,
            pointerEvents: "none",
          }}
        >
          <div
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              right: 0,
              height: 86,
              backgroundColor: "#F6EFE2",
            }}
          />
          <div
            style={{
              position: "absolute",
              top: 86,
              left: 0,
              width: 44,
              height: 1320,
              background:
                "linear-gradient(180deg, #F6EFE2 0%, #F6EFE2 78%, rgba(246,239,226,0) 100%)",
            }}
          />
          <div
            style={{
              position: "absolute",
              top: 86,
              right: 0,
              width: 44,
              height: 1320,
              background:
                "linear-gradient(180deg, #F6EFE2 0%, #F6EFE2 78%, rgba(246,239,226,0) 100%)",
            }}
          />
        </div>
      ) : null}

      {/* Real Seamless Foreground Cutout Layer (zIndex 18: sits cleanly in front of world & behind 3D typography) */}
      {resolvedSubjectA && resolvedSubjectB ? (
        <div
          style={{
            position: "absolute",
            inset: 0,
            zIndex: 18,
            pointerEvents: "none",
          }}
        >
          <img
            src={resolvedSubjectA}
            alt=""
            style={{
              position: "absolute",
              left: -24,
              bottom: isDarkDocTop ? 0 : isDarkDocBottom ? 420 : 355,
              width: 615,
              height: 1120,
              objectFit: "contain",
              objectPosition: "bottom center",
              WebkitMaskImage: maskFeather,
              maskImage: maskFeather,
              filter: isMafiathon
                ? "contrast(1.06) saturate(1.1) drop-shadow(0 18px 34px rgba(24,14,4,0.55))"
                : isDarkDocBottom
                  ? "contrast(1.18) saturate(0.86) drop-shadow(0 18px 40px rgba(0,0,0,0.85))"
                  : "contrast(1.12) saturate(1.04) drop-shadow(0 18px 36px rgba(0,0,0,0.75))",
            }}
          />
          <img
            src={resolvedSubjectB}
            alt=""
            style={{
              position: "absolute",
              right: -24,
              bottom: isDarkDocTop ? 0 : isDarkDocBottom ? 420 : 355,
              width: 615,
              height: 1120,
              objectFit: "contain",
              objectPosition: "bottom center",
              WebkitMaskImage: maskFeather,
              maskImage: maskFeather,
              filter: isMafiathon
                ? "contrast(1.06) saturate(1.1) drop-shadow(0 18px 34px rgba(24,14,4,0.55))"
                : isDarkDocBottom
                  ? "contrast(1.18) saturate(0.86) drop-shadow(0 18px 40px rgba(0,0,0,0.85))"
                  : "contrast(1.12) saturate(1.04) drop-shadow(0 18px 36px rgba(0,0,0,0.75))",
            }}
          />
        </div>
      ) : resolvedSubjectA ? (
        <div
          style={{
            position: "absolute",
            inset: 0,
            zIndex: 18,
            pointerEvents: "none",
          }}
        >
          <img
            src={resolvedSubjectA}
            alt=""
            style={{
              position: "absolute",
              left: isDarkDoc ? 50 : 90,
              bottom: isDarkDocTop ? -10 : isDarkDocBottom ? 415 : 355,
              width: isDarkDoc ? 980 : 900,
              height: isDarkDoc ? 1270 : 1190,
              objectFit: "contain",
              objectPosition: "bottom center",
              WebkitMaskImage: maskFeather,
              maskImage: maskFeather,
              filter: isMafiathon
                ? "contrast(1.06) saturate(1.1) drop-shadow(0 20px 38px rgba(24,14,4,0.56))"
                : isDarkDocBottom
                  ? "contrast(1.18) saturate(0.86) drop-shadow(0 22px 44px rgba(0,0,0,0.88))"
                  : "contrast(1.12) saturate(1.04) drop-shadow(0 20px 40px rgba(0,0,0,0.78))",
            }}
          />
        </div>
      ) : null}

      {/* Subtle analog 35mm paper grain texture over composition */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          opacity: isMafiathon ? 0.08 : 0.04,
          backgroundImage:
            "radial-gradient(rgba(255,255,255,0.45) 1px, transparent 0), radial-gradient(rgba(0,0,0,0.4) 1px, transparent 0)",
          backgroundSize: "4px 4px",
          backgroundPosition: "0 0, 2px 2px",
          zIndex: 20,
          pointerEvents: "none",
        }}
      />

      {isDarkDocTop ? (
        <>
          {/* Sample Ref 1: Dark Documentary Studio — Top Distressed White + Lime Green + Brush-Stroke Banners + Glowing '?' */}
          <div
            style={{
              position: "absolute",
              top: 520,
              right: 70,
              fontFamily: "'Archivo Black', 'Montserrat', sans-serif",
              fontWeight: 900,
              fontSize: 250,
              lineHeight: 1,
              color: "#FACC15",
              textShadow:
                "0 0 42px rgba(250, 204, 21, 0.85), 0 0 90px rgba(250, 204, 21, 0.45)",
              transform: "rotate(7deg)",
              zIndex: 19,
              pointerEvents: "none",
            }}
          >
            ?
          </div>

          <div
            style={{
              position: "absolute",
              top: 54,
              left: 44,
              right: 44,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              textAlign: "center",
              zIndex: 25,
              pointerEvents: "none",
            }}
          >
            {topText ? (
              <svg width="990" height="145" viewBox="0 0 990 145" style={{ overflow: "visible" }}>
                <defs>
                  <filter id="docTopShadow" x="-10%" y="-10%" width="120%" height="130%">
                    <feDropShadow dx="0" dy="10" stdDeviation="10" floodColor="#000000" floodOpacity="0.92" />
                  </filter>
                </defs>
                <text
                  x="495"
                  y="126"
                  textAnchor="middle"
                  fontFamily="'Archivo Black', 'Montserrat', sans-serif"
                  fontWeight="900"
                  fontSize={fitSvgFontSize(topText, 134, 920, 0.66)}
                  letterSpacing="-1"
                  fill="#FFFFFF"
                  filter="url(#docTopShadow)"
                >
                  {topText}
                </text>
              </svg>
            ) : null}

            <svg
              width="990"
              height="185"
              viewBox="0 0 990 185"
              style={{ overflow: "visible", marginTop: -10 }}
            >
              <defs>
                <linearGradient id="limeDocGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#B6FF2E" />
                  <stop offset="55%" stopColor="#95F61A" />
                  <stop offset="100%" stopColor="#65C40D" />
                </linearGradient>
                <filter id="limeDocShadow" x="-10%" y="-10%" width="120%" height="135%">
                  <feDropShadow dx="0" dy="12" stdDeviation="12" floodColor="#000000" floodOpacity="0.95" />
                </filter>
              </defs>
              <text
                x="495"
                y="162"
                textAnchor="middle"
                fontFamily="'Archivo Black', 'Montserrat', sans-serif"
                fontWeight="900"
                fontSize={fitSvgFontSize(mainText, 178, 930, 0.68)}
                letterSpacing="-2"
                fill="url(#limeDocGrad)"
                filter="url(#limeDocShadow)"
              >
                {mainText}
              </text>
            </svg>

            {/* White ragged brush-stroke bar */}
            <div
              style={{
                position: "relative",
                marginTop: 10,
                padding: "12px 46px",
                backgroundColor: "#FFFFFF",
                clipPath:
                  "polygon(2% 10%, 14% 2%, 34% 7%, 58% 1%, 82% 8%, 97% 2%, 100% 24%, 96% 52%, 99% 84%, 95% 98%, 74% 93%, 48% 99%, 22% 94%, 3% 98%, 0% 72%, 4% 40%)",
                boxShadow: "0 12px 30px rgba(0, 0, 0, 0.85)",
              }}
            >
              <span
                style={{
                  fontFamily: "'Archivo Black', 'Montserrat', sans-serif",
                  fontWeight: 900,
                  fontSize: 54,
                  letterSpacing: "0.02em",
                  color: "#090A0D",
                  lineHeight: 1,
                  display: "block",
                }}
              >
                {bottomText || "WATCH THIS"}
              </span>
            </div>

            {/* Yellow ragged brush-stroke bar */}
            <div
              style={{
                position: "relative",
                marginTop: 10,
                padding: "11px 44px",
                backgroundColor: "#FACC15",
                clipPath:
                  "polygon(1% 6%, 22% 1%, 48% 8%, 76% 2%, 98% 9%, 100% 34%, 96% 64%, 99% 94%, 84% 99%, 56% 93%, 28% 99%, 4% 92%, 0% 60%, 3% 28%)",
                boxShadow: "0 12px 30px rgba(0, 0, 0, 0.85)",
              }}
            >
              <span
                style={{
                  fontFamily: "'Archivo Black', 'Montserrat', sans-serif",
                  fontWeight: 900,
                  fontSize: 52,
                  letterSpacing: "0.02em",
                  color: "#090A0D",
                  lineHeight: 1,
                  display: "block",
                }}
              >
                {activeDesign.categoryBadge ||
                  (hasFighterB ? `VS ${fighterB}` : brandHandle.toUpperCase())}
              </span>
            </div>
          </div>
        </>
      ) : isDarkDocBottom ? (
        <>
          {/* Sample Ref 2: Dark Investigative Collage — Blurred Depth Hazard Badges + White & Red Box + Textured Gold Block Title */}
          <div
            style={{
              position: "absolute",
              top: 760,
              left: -26,
              width: 148,
              height: 148,
              borderRadius: "50%",
              background: "radial-gradient(circle, #FACC15 28%, #854D0E 78%, transparent 100%)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              filter: "blur(5px)",
              opacity: 0.88,
              zIndex: 21,
              pointerEvents: "none",
            }}
          >
            <span
              style={{
                fontFamily: "'Archivo Black', sans-serif",
                fontSize: 82,
                color: "#090A0D",
                fontWeight: 900,
              }}
            >
              !
            </span>
          </div>

          <div
            style={{
              position: "absolute",
              bottom: 24,
              left: 24,
              width: 112,
              height: 98,
              backgroundColor: "#EF1A1A",
              clipPath: "polygon(50% 0%, 100% 100%, 0% 100%)",
              display: "flex",
              alignItems: "flex-end",
              justifyContent: "center",
              paddingBottom: 14,
              filter: "blur(4px)",
              opacity: 0.9,
              transform: "rotate(-14deg)",
              zIndex: 21,
              pointerEvents: "none",
            }}
          >
            <span
              style={{
                fontFamily: "'Archivo Black', sans-serif",
                fontSize: 48,
                color: "#FFFFFF",
                fontWeight: 900,
                lineHeight: 1,
              }}
            >
              !
            </span>
          </div>

          <div
            style={{
              position: "absolute",
              bottom: 72,
              left: 44,
              right: 44,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              textAlign: "center",
              zIndex: 25,
              pointerEvents: "none",
            }}
          >
            <div
              style={{
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 16,
                flexWrap: "wrap",
                marginBottom: 8,
              }}
            >
              <span
                style={{
                  fontFamily: "'Archivo Black', 'Montserrat', sans-serif",
                  fontWeight: 900,
                  fontSize: 64,
                  color: "#FFFFFF",
                  letterSpacing: "0.02em",
                  lineHeight: 1,
                }}
              >
                {hasFighterB ? "VS" : "THE"}
              </span>
              <span
                style={{
                  backgroundColor: "#EF1A1A",
                  color: "#FFFFFF",
                  padding: "10px 26px",
                  fontFamily: "'Archivo Black', 'Montserrat', sans-serif",
                  fontWeight: 900,
                  fontSize: 60,
                  letterSpacing: "0.02em",
                  lineHeight: 1,
                  boxShadow: "0 10px 26px rgba(239, 26, 26, 0.42)",
                }}
              >
                {topText || fighterA || "STORY"}
              </span>
            </div>

            <svg width="990" height="225" viewBox="0 0 990 225" style={{ overflow: "visible" }}>
              <defs>
                <linearGradient id="agendaGoldGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#FFE566" />
                  <stop offset="55%" stopColor="#FACC15" />
                  <stop offset="100%" stopColor="#CA8A04" />
                </linearGradient>
                <pattern
                  id="agendaHalftone"
                  width="8"
                  height="8"
                  patternUnits="userSpaceOnUse"
                  patternTransform="rotate(24)"
                >
                  <circle cx="4" cy="4" r="1.4" fill="#92400E" fillOpacity="0.32" />
                </pattern>
                <filter id="agendaShadow" x="-10%" y="-10%" width="120%" height="135%">
                  <feDropShadow dx="0" dy="14" stdDeviation="12" floodColor="#000000" floodOpacity="0.95" />
                </filter>
              </defs>
              <g filter="url(#agendaShadow)">
                <text
                  x="495"
                  y="192"
                  textAnchor="middle"
                  fontFamily="'Archivo Black', 'Montserrat', sans-serif"
                  fontWeight="900"
                  fontSize={fitSvgFontSize(mainText, 206, 940, 0.66)}
                  letterSpacing="-2"
                  fill="url(#agendaGoldGrad)"
                >
                  {mainText}
                </text>
                <text
                  x="495"
                  y="192"
                  textAnchor="middle"
                  fontFamily="'Archivo Black', 'Montserrat', sans-serif"
                  fontWeight="900"
                  fontSize={fitSvgFontSize(mainText, 206, 940, 0.66)}
                  letterSpacing="-2"
                  fill="url(#agendaHalftone)"
                >
                  {mainText}
                </text>
              </g>
            </svg>

            <div
              style={{
                marginTop: 8,
                maxWidth: 820,
                fontFamily: "'Montserrat', sans-serif",
                fontWeight: 700,
                fontSize: 23,
                lineHeight: 1.35,
                letterSpacing: "0.08em",
                color: "#D4D4D8",
              }}
            >
              {(bottomText ? `${bottomText} · ` : "")}YOUTUBE SHORTS · {brandHandle.toUpperCase()}
            </div>
          </div>
        </>
      ) : isMafiathon ? (
        <>
          {/* Sample 8 (KAI x SZA): Tracked top margin header + Chunky Bubble-Gold Titan One title + white subtitle + script mark */}
          <div
            style={{
              position: "absolute",
              top: 28,
              left: 60,
              right: 60,
              textAlign: "center",
              fontFamily: "'Montserrat', sans-serif",
              fontWeight: 900,
              fontSize: 23,
              letterSpacing: "0.24em",
              color: "#6B5D4D",
              zIndex: 25,
              pointerEvents: "none",
            }}
          >
            {(topText || brandName || "QAB STUDIO").toUpperCase()}
          </div>

          <div
            style={{
              position: "absolute",
              bottom: 225,
              left: 0,
              right: 0,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              transform: "rotate(-2deg)",
              zIndex: 25,
              pointerEvents: "none",
            }}
          >
            <svg width="1000" height="240" viewBox="0 0 1000 240" style={{ overflow: "visible" }}>
              <defs>
                <linearGradient id="mafiathonGold" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#FFE875" />
                  <stop offset="55%" stopColor="#FBBF24" />
                  <stop offset="100%" stopColor="#D98212" />
                </linearGradient>
                <filter id="mafiathonDrop" x="-15%" y="-15%" width="130%" height="145%">
                  <feDropShadow dx="0" dy="14" stdDeviation="12" floodColor="#180E04" floodOpacity="0.82" />
                </filter>
              </defs>
              <g filter="url(#mafiathonDrop)">
                {[10, 7, 4].map((d) => (
                  <text
                    key={`maf-ext-${d}`}
                    x={500 + d * 0.4}
                    y={192 + d}
                    textAnchor="middle"
                    fontFamily="'Titan One', 'Archivo Black', sans-serif"
                    fontSize={fitSvgFontSize(mainText, 200, 920, 0.62)}
                    fill="#1B1208"
                    stroke="#1B1208"
                    strokeWidth="20"
                    strokeLinejoin="round"
                  >
                    {mainText}
                  </text>
                ))}
                <text
                  x="500"
                  y="192"
                  textAnchor="middle"
                  fontFamily="'Titan One', 'Archivo Black', sans-serif"
                  fontSize={fitSvgFontSize(mainText, 200, 920, 0.62)}
                  fill="url(#mafiathonGold)"
                  stroke="#1B1208"
                  strokeWidth="8"
                  paintOrder="stroke"
                  strokeLinejoin="round"
                >
                  {mainText}
                </text>
              </g>
            </svg>
          </div>

          {bottomText ? (
            <div
              style={{
                position: "absolute",
                bottom: 146,
                left: 60,
                right: 60,
                textAlign: "center",
                fontFamily: "'Montserrat', sans-serif",
                fontWeight: 900,
                fontSize: 54,
                letterSpacing: "0.06em",
                color: "#FFFFFF",
                textShadow: "0 4px 12px rgba(0,0,0,0.9), 0 8px 24px rgba(0,0,0,0.85)",
                zIndex: 25,
                pointerEvents: "none",
              }}
            >
              {bottomText}
            </div>
          ) : null}

          <BrushSignature brandName={brandName} position="bottom-center" />
        </>
      ) : isVsBoxing ? (
        <>
          {/* Theatrical seamless duo editorial lockup (fallback for existing comparison designs) */}
          <BrushSignature brandName={brandName} position="top-right" />
          <Extruded3DTitleLockup
            topLine={activeDesign.categoryBadge || topText || "1V1 SHOWDOWN"}
            mainTitle={vsTitleText}
            bottomLine={bottomText || "WHO WON?"}
            primaryColor={pColor}
            accentColor={aColor}
            skewDeg={-2}
            maxMainFont={160}
          />
          <YouTubeFooterTag brandHandle={brandHandle} />
        </>
      ) : theme === "cyber-tall-blue" ? (
        <>
          {/* Sample 3: Tall condensed icy metallic cyan/dynamic title */}
          <div
            style={{
              position: "absolute",
              bottom: 155,
              left: 0,
              right: 0,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              transform: "rotate(-3.5deg)",
              zIndex: 22,
              pointerEvents: "none",
            }}
          >
            <svg width="1020" height="390" viewBox="0 0 1020 390" style={{ overflow: "visible" }}>
              <defs>
                <linearGradient id="cyberGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={mixHex(pColor, "#FFFFFF", 0.5)} />
                  <stop offset="50%" stopColor={pColor} />
                  <stop offset="100%" stopColor={mixHex(sColor, "#000000", 0.2)} />
                </linearGradient>
                <filter id="cyberShadow" x="-15%" y="-15%" width="130%" height="140%">
                  <feDropShadow dx="0" dy="16" stdDeviation="16" floodColor="#000000" floodOpacity="0.9" />
                </filter>
              </defs>

              {topText ? (
                <text
                  x="76"
                  y="36"
                  textAnchor="start"
                  fontFamily="'Montserrat', sans-serif"
                  fontWeight="900"
                  fontStyle="italic"
                  fontSize="40"
                  letterSpacing="2"
                  fill="#FFFFFF"
                  stroke="#000000"
                  strokeWidth="6"
                  paintOrder="stroke"
                >
                  {topText}
                </text>
              ) : null}

              <g filter="url(#cyberShadow)" transform="translate(510, 305) scale(1, 1.24) translate(-510, -305)">
                <text
                  x="510"
                  y="286"
                  textAnchor="middle"
                  fontFamily="'Anton', 'Archivo Black', sans-serif"
                  fontSize={fitSvgFontSize(mainText, 185, 920, 0.5)}
                  letterSpacing="2"
                  fill="url(#cyberGrad)"
                  stroke="#FFFFFF"
                  strokeWidth="3.5"
                  strokeLinejoin="round"
                >
                  {mainText}
                </text>
              </g>

              {bottomText ? (
                <text
                  x="940"
                  y="364"
                  textAnchor="end"
                  fontFamily="'Montserrat', sans-serif"
                  fontWeight="900"
                  fontStyle="italic"
                  fontSize="42"
                  letterSpacing="1"
                  fill="#FFFFFF"
                  stroke="#000000"
                  strokeWidth="7"
                  paintOrder="stroke"
                >
                  {bottomText}
                </text>
              ) : null}
            </svg>
          </div>
          <BrushSignature brandName={brandName} position="bottom-center" />
        </>
      ) : theme === "chrome-gold-collab" ? (
        <>
          {/* Sample 4: 3D white chrome + metallic accent collab title */}
          <Extruded3DTitleLockup
            topLine={topText}
            mainTitle={mainText}
            bottomLine={bottomText}
            primaryColor="#FFFFFF"
            accentColor={aColor}
            skewDeg={0}
            maxMainFont={168}
            chromeSplit
          />
          <BrushSignature brandName={brandName} position="top-right" />
        </>
      ) : theme === "blockbuster-impact" ? (
        <>
          {/* Samples 5 & 7: Massive pure-white blockbuster display title */}
          <BrushSignature brandName={brandName} position="top-left" />
          <div
            style={{
              position: "absolute",
              bottom: 130,
              left: 56,
              right: 56,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              textAlign: "center",
              zIndex: 22,
              pointerEvents: "none",
            }}
          >
            {topText ? (
              <div
                style={{
                  fontFamily: "'Montserrat', sans-serif",
                  fontWeight: 900,
                  fontSize: 42,
                  letterSpacing: "0.14em",
                  color: aColor,
                  textShadow: "0 6px 20px rgba(0, 0, 0, 0.9)",
                  marginBottom: 2,
                }}
              >
                {topText}
              </div>
            ) : null}
            <svg width="960" height="190" viewBox="0 0 960 190" style={{ overflow: "visible" }}>
              <defs>
                <filter id="impactShadow" x="-15%" y="-15%" width="130%" height="140%">
                  <feDropShadow dx="0" dy="12" stdDeviation="14" floodColor="#000000" floodOpacity="0.88" />
                </filter>
              </defs>
              <text
                x="480"
                y="160"
                textAnchor="middle"
                fontFamily="'Archivo Black', 'Montserrat', sans-serif"
                fontWeight="900"
                fontSize={fitSvgFontSize(mainText, 185, 880, 0.74)}
                letterSpacing="-2"
                fill="#FFFFFF"
                filter="url(#impactShadow)"
              >
                {mainText}
              </text>
            </svg>
            {bottomText ? (
              <div
                style={{
                  fontFamily: "'Montserrat', sans-serif",
                  fontWeight: 900,
                  fontSize: 46,
                  letterSpacing: "0.06em",
                  color: "#FFFFFF",
                  marginTop: 4,
                  textShadow: "0 6px 22px rgba(0, 0, 0, 0.92)",
                }}
              >
                {bottomText}
              </div>
            ) : null}
            <div
              style={{
                marginTop: 18,
                fontFamily: "'JetBrains Mono', monospace",
                fontWeight: 700,
                fontSize: 22,
                letterSpacing: "0.12em",
                color: mixHex(pColor, "#FFFFFF", 0.55),
                textShadow: "0 4px 14px rgba(0, 0, 0, 0.9)",
              }}
            >
              YOUTUBE SHORTS · {brandHandle.toUpperCase()}
            </div>
          </div>
        </>
      ) : theme === "studio-magazine-hdr" ? (
        <>
          {/* Sample 6: Edge-to-edge wide pastel-tinted HDR title + Avatar pill */}
          <BrushSignature brandName={brandName} position="top-left" />
          <CreatorPill avatarSrc={resolvedAvatar} brandName={brandName} brandHandle={brandHandle} />
          <div
            style={{
              position: "absolute",
              bottom: 135,
              left: 52,
              right: 52,
              display: "flex",
              flexDirection: "column",
              alignItems: "flex-start",
              zIndex: 22,
              pointerEvents: "none",
            }}
          >
            {topText ? (
              <div
                style={{
                  fontFamily: "'Montserrat', sans-serif",
                  fontWeight: 900,
                  fontSize: 38,
                  letterSpacing: "0.08em",
                  color: "#FFFFFF",
                  textShadow: "0 4px 18px rgba(0, 0, 0, 0.9)",
                  marginBottom: -4,
                }}
              >
                {topText}
              </div>
            ) : null}
            <svg width="976" height="190" viewBox="0 0 976 190" style={{ overflow: "visible" }}>
              <defs>
                <linearGradient id="hdrTitleGrad" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stopColor="#FFFFFF" />
                  <stop offset="65%" stopColor={mixHex(pColor, "#FFFFFF", 0.52)} />
                  <stop offset="100%" stopColor={mixHex(pColor, "#FFFFFF", 0.25)} />
                </linearGradient>
                <filter id="hdrShadow" x="-10%" y="-15%" width="120%" height="140%">
                  <feDropShadow dx="0" dy="10" stdDeviation="12" floodColor="#000000" floodOpacity="0.68" />
                </filter>
              </defs>
              <text
                x="0"
                y="156"
                textAnchor="start"
                fontFamily="'Archivo Black', 'Montserrat', sans-serif"
                fontWeight="900"
                fontSize={fitSvgFontSize(mainText, 182, 950, 0.62)}
                letterSpacing="1"
                fill="url(#hdrTitleGrad)"
                filter="url(#hdrShadow)"
              >
                {mainText}
              </text>
            </svg>
            {bottomText ? (
              <div
                style={{
                  marginTop: 8,
                  padding: "10px 24px",
                  borderRadius: 999,
                  border: `2px solid ${mixHex(pColor, "#FFFFFF", 0.35)}`,
                  backgroundColor: "rgba(10, 12, 18, 0.45)",
                  fontFamily: "'Montserrat', sans-serif",
                  fontWeight: 700,
                  fontSize: 22,
                  letterSpacing: "0.08em",
                  color: "#FFFFFF",
                }}
              >
                {bottomText}
              </div>
            ) : null}
          </div>
        </>
      ) : (
        <>
          {/* Sample 1: Sunset 3D extruded metallic title + bottom YouTube tag */}
          <BrushSignature brandName={brandName} position="top-right" />
          <Extruded3DTitleLockup
            topLine={topText}
            mainTitle={mainText}
            bottomLine=""
            primaryColor={pColor}
            accentColor={aColor}
            skewDeg={-3}
            maxMainFont={165}
          />
          <YouTubeFooterTag brandHandle={brandHandle} />
        </>
      )}
    </AbsoluteFill>
  );
};
