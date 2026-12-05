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
  const resolvedAvatar = resolveAsset(avatarSrc);

  const fallbackTheme: PosterTheme =
    styleVariant === "neon-cyber"
      ? "cyber-tall-blue"
      : styleVariant === "editorial-stack"
        ? "blockbuster-impact"
        : "sunset-3d-gold";

  const activeDesign: ThumbDesign = design || {
    posterTheme: fallbackTheme,
    primaryColor: "#FFB347",
    secondaryColor: "#7C3AED",
    accentColor: "#FFE600",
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
  const isVsBoxing = theme === "vs-1v1-boxing";
  const fighterA =
    activeDesign.fighterA ||
    topText.replace(/\s+(VS|X)$/i, "").trim() ||
    "FIGHTER A";
  const fighterB = activeDesign.fighterB || mainText || "FIGHTER B";
  const vsBadgeText = activeDesign.categoryBadge || "1V1 SHOWDOWN";

  return (
    <AbsoluteFill style={{ backgroundColor: "#08090E", overflow: "hidden" }}>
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
            objectPosition: "50% 24%",
            filter: "contrast(1.08) saturate(1.18)",
          }}
        />
      ) : (
        <AbsoluteFill
          style={{
            background: isVsBoxing
              ? "linear-gradient(90deg, #991B1B 0%, #090A10 50%, #1D4ED8 100%)"
              : `radial-gradient(circle at 50% 28%, ${pColor}55 0%, ${sColor}66 55%, #07070b 100%)`,
          }}
        />
      )}

      {/* Atmospheric theme tint + readable bottom poster vignette */}
      <AbsoluteFill
        style={{
          background: isVsBoxing
            ? "linear-gradient(90deg, rgba(255,45,45,0.28) 0%, rgba(255,45,45,0.06) 40%, rgba(0,180,255,0.06) 60%, rgba(0,180,255,0.28) 100%), linear-gradient(180deg, rgba(8,10,16,0.34) 0%, transparent 18%, transparent 50%, rgba(6,8,14,0.86) 79%, rgba(5,6,10,0.97) 100%)"
            : `radial-gradient(circle at 50% 20%, ${hexAlpha(pColor, 0.22)} 0%, transparent 56%), linear-gradient(180deg, rgba(6,8,14,0.16) 0%, transparent 22%, transparent 48%, ${hexAlpha(sColor, 0.56)} 78%, rgba(6,7,12,0.94) 100%)`,
          pointerEvents: "none",
        }}
      />

      {isVsBoxing ? (
        <>
          {/* Championship 1v1 Boxing Face-Off Split Divider + Glow */}
          <svg
            width="120"
            height="1920"
            viewBox="0 0 120 1920"
            style={{
              position: "absolute",
              top: 0,
              left: 480,
              zIndex: 18,
              pointerEvents: "none",
            }}
          >
            <defs>
              <filter id="vsBoltGlow" x="-60%" y="-5%" width="220%" height="110%">
                <feGaussianBlur stdDeviation="7" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>
            <polyline
              points="60,120 42,390 74,640 44,920 72,1180 54,1460"
              fill="none"
              stroke="#FFD60A"
              strokeWidth="12"
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity="0.72"
              filter="url(#vsBoltGlow)"
            />
            <polyline
              points="60,120 42,390 74,640 44,920 72,1180 54,1460"
              fill="none"
              stroke="#FFFFFF"
              strokeWidth="4.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>

          <BrushSignature brandName={brandName} position="top-left" />

          {/* Top Fight-Night Category Badge */}
          <div
            style={{
              position: "absolute",
              top: 56,
              left: 0,
              right: 0,
              display: "flex",
              justifyContent: "center",
              zIndex: 25,
              pointerEvents: "none",
            }}
          >
            <div
              style={{
                padding: "10px 30px",
                borderRadius: 999,
                background: "linear-gradient(90deg, rgba(185,28,28,0.9), rgba(15,23,42,0.92), rgba(29,78,216,0.9))",
                border: "2.5px solid rgba(255,214,10,0.82)",
                boxShadow: "0 10px 28px rgba(0,0,0,0.68)",
                fontFamily: "'Montserrat', sans-serif",
                fontWeight: 900,
                fontSize: 23,
                letterSpacing: "0.14em",
                color: "#FFFFFF",
              }}
            >
              {vsBadgeText}
            </div>
          </div>

          {/* Lower Fight-Card Nameplates + Central 3D VS */}
          <div
            style={{
              position: "absolute",
              bottom: 225,
              left: 0,
              right: 0,
              height: 230,
              zIndex: 24,
              pointerEvents: "none",
            }}
          >
            {/* Left Fighter Slab (Red Corner) */}
            <div
              style={{
                position: "absolute",
                left: 34,
                bottom: 36,
                width: 382,
                padding: "14px 18px",
                transform: "skewX(-8deg)",
                borderRadius: 14,
                background: "linear-gradient(135deg, rgba(127,29,29,0.92) 0%, rgba(15,15,22,0.94) 100%)",
                border: "3px solid #FF2D2D",
                boxShadow: "0 14px 34px rgba(0,0,0,0.8), 0 0 26px rgba(255,45,45,0.4)",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
              }}
            >
              <span
                style={{
                  fontFamily: "'Montserrat', sans-serif",
                  fontWeight: 900,
                  fontSize: 15,
                  letterSpacing: "0.18em",
                  color: "#FCA5A5",
                  marginBottom: 4,
                }}
              >
                RED CORNER
              </span>
              <svg width="340" height="62" viewBox="0 0 340 62" style={{ overflow: "visible" }}>
                <text
                  x="170"
                  y="49"
                  textAnchor="middle"
                  fontFamily="'Archivo Black', 'Montserrat', sans-serif"
                  fontWeight="900"
                  fontSize={Math.min(52, fitSvgFontSize(fighterA, 52, 330, 0.68))}
                  fill="#FFFFFF"
                  stroke="#000000"
                  strokeWidth="5"
                  paintOrder="stroke"
                >
                  {fighterA}
                </text>
              </svg>
            </div>

            {/* Right Fighter Slab (Blue Corner) */}
            <div
              style={{
                position: "absolute",
                right: 34,
                bottom: 36,
                width: 382,
                padding: "14px 18px",
                transform: "skewX(-8deg)",
                borderRadius: 14,
                background: "linear-gradient(135deg, rgba(15,23,42,0.94) 0%, rgba(30,58,138,0.92) 100%)",
                border: "3px solid #00B4FF",
                boxShadow: "0 14px 34px rgba(0,0,0,0.8), 0 0 26px rgba(0,180,255,0.4)",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
              }}
            >
              <span
                style={{
                  fontFamily: "'Montserrat', sans-serif",
                  fontWeight: 900,
                  fontSize: 15,
                  letterSpacing: "0.18em",
                  color: "#7DD3FC",
                  marginBottom: 4,
                }}
              >
                BLUE CORNER
              </span>
              <svg width="340" height="62" viewBox="0 0 340 62" style={{ overflow: "visible" }}>
                <text
                  x="170"
                  y="49"
                  textAnchor="middle"
                  fontFamily="'Archivo Black', 'Montserrat', sans-serif"
                  fontWeight="900"
                  fontSize={Math.min(52, fitSvgFontSize(fighterB, 52, 330, 0.68))}
                  fill="#FFFFFF"
                  stroke="#000000"
                  strokeWidth="5"
                  paintOrder="stroke"
                >
                  {fighterB}
                </text>
              </svg>
            </div>

            {/* Center Giant 3D Metallic VS Emblem */}
            <svg
              width="240"
              height="200"
              viewBox="0 0 240 200"
              style={{
                position: "absolute",
                left: 420,
                bottom: 10,
                zIndex: 28,
                overflow: "visible",
              }}
            >
              <defs>
                <linearGradient id="vsGoldGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#FFF7AE" />
                  <stop offset="48%" stopColor="#FFD60A" />
                  <stop offset="100%" stopColor="#FF5A1F" />
                </linearGradient>
                <filter id="vsShadow" x="-25%" y="-25%" width="150%" height="160%">
                  <feDropShadow dx="0" dy="14" stdDeviation="12" floodColor="#000000" floodOpacity="0.92" />
                </filter>
              </defs>
              <g filter="url(#vsShadow)" transform="rotate(-7 120 110)">
                {[10, 8, 6, 4, 2].map((d) => (
                  <text
                    key={`vs-ext-${d}`}
                    x={120 + d * 0.65}
                    y={144 + d}
                    textAnchor="middle"
                    fontFamily="'Archivo Black', 'Montserrat', sans-serif"
                    fontWeight="900"
                    fontStyle="italic"
                    fontSize="138"
                    fill="#180904"
                    stroke="#180904"
                    strokeWidth="14"
                    strokeLinejoin="round"
                  >
                    VS
                  </text>
                ))}
                <text
                  x="120"
                  y="144"
                  textAnchor="middle"
                  fontFamily="'Archivo Black', 'Montserrat', sans-serif"
                  fontWeight="900"
                  fontStyle="italic"
                  fontSize="138"
                  fill="url(#vsGoldGrad)"
                  stroke="#FFFFFF"
                  strokeWidth="4"
                  strokeLinejoin="round"
                >
                  VS
                </text>
              </g>
            </svg>
          </div>

          {/* Bottom Callout + Channel Footer */}
          <div
            style={{
              position: "absolute",
              bottom: 78,
              left: 0,
              right: 0,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: 10,
              zIndex: 25,
              pointerEvents: "none",
            }}
          >
            <div
              style={{
                fontFamily: "'Montserrat', sans-serif",
                fontWeight: 900,
                fontStyle: "italic",
                fontSize: 38,
                letterSpacing: "0.08em",
                color: "#FFD60A",
                textShadow: "0 6px 20px rgba(0, 0, 0, 0.95)",
              }}
            >
              {bottomText || "WHO WON? VOTE BELOW"}
            </div>
            <div
              style={{
                fontFamily: "'JetBrains Mono', monospace",
                fontWeight: 700,
                fontSize: 22,
                letterSpacing: "0.12em",
                color: "#FFFFFF",
                opacity: 0.9,
                textShadow: "0 4px 14px rgba(0, 0, 0, 0.9)",
              }}
            >
              YOUTUBE SHORTS · {brandHandle.toUpperCase()}
            </div>
          </div>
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
