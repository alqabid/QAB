import React from "react";
import { AbsoluteFill, Img, staticFile } from "remotion";
import { loadBrandFonts } from "./fonts";
import type { DocumentaryThumbMood, DocumentaryThumbProps } from "./types";

function resolveAsset(src?: string): string {
  if (!src) return "";
  if (src.startsWith("data:") || src.startsWith("http")) return src;
  return staticFile(src);
}

const MOOD_PRESETS: Record<
  DocumentaryThumbMood,
  {
    bgGradient: string;
    rimColor: string;
    overheadColor: string;
    wordColor: string;
    showHeightLines?: boolean;
  }
> = {
  "mugshot-drama": {
    bgGradient:
      "radial-gradient(ellipse at 50% 18%, rgba(210, 232, 240, 0.22) 0%, #1F2429 45%, #090B0E 100%)",
    rimColor: "#E0F2FE",
    overheadColor: "#D8F3FF",
    wordColor: "rgba(232, 238, 236, 0.88)",
    showHeightLines: true,
  },
  "spotlight-stage": {
    bgGradient:
      "radial-gradient(ellipse at 50% 15%, rgba(250, 204, 21, 0.25) 0%, #191628 48%, #07080D 100%)",
    rimColor: "#FDE047",
    overheadColor: "#FEF08A",
    wordColor: "rgba(255, 250, 235, 0.90)",
  },
  "empire-noir": {
    bgGradient:
      "radial-gradient(ellipse at 50% 20%, rgba(56, 189, 248, 0.22) 0%, #101A2B 48%, #060911 100%)",
    rimColor: "#7DD3FC",
    overheadColor: "#BAE6FD",
    wordColor: "rgba(235, 245, 255, 0.88)",
  },
  "scandal-files": {
    bgGradient:
      "radial-gradient(ellipse at 50% 22%, rgba(239, 68, 68, 0.25) 0%, #241216 48%, #08090C 100%)",
    rimColor: "#FCA5A5",
    overheadColor: "#FECACA",
    wordColor: "rgba(255, 240, 240, 0.90)",
  },
};

function computeBehindWordSize(word: string): number {
  const len = Math.max(3, String(word || "").trim().length);
  if (len <= 5) return 260;
  if (len <= 8) return 212;
  if (len <= 11) return 172;
  return 142;
}

/**
 * 16:9 Painted-Cartoon Documentary Thumbnail with 3-Layer Depth:
 *   Layer 1: Moody atmospheric background + overhead rim fixture
 *   Layer 2: Massive condensed uppercase typography BEHIND subject head/shoulders
 *   Layer 3: Painted-cartoon foreground subject cutout + optional mugshot/title placard
 */
export const QabDocumentaryThumb: React.FC<DocumentaryThumbProps> = ({
  displayWord = "UNTOLD",
  plaqueTitle = "FULL STORY",
  plaqueSub = "2026",
  kicker,
  mood = "mugshot-drama",
  accentColor,
  bgImageSrc,
  subjectCutoutSrc,
  subjectPhotoFallbackSrc,
  showPlaque = true,
}) => {
  loadBrandFonts();
  const preset = MOOD_PRESETS[mood] || MOOD_PRESETS["mugshot-drama"];
  const activeAccent = accentColor || preset.rimColor;
  const cleanWord = String(displayWord || "STORY").toUpperCase().slice(0, 14);
  const wordSize = computeBehindWordSize(cleanWord);
  const bgUrl = resolveAsset(bgImageSrc);
  const cutoutUrl = resolveAsset(subjectCutoutSrc);
  const fallbackUrl = resolveAsset(subjectPhotoFallbackSrc);

  return (
    <AbsoluteFill style={{ backgroundColor: "#080A0F", overflow: "hidden" }}>
      {/* LAYER 1: Moody atmospheric cinematic backdrop */}
      {bgUrl ? (
        <Img
          src={bgUrl}
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            objectFit: "cover",
            filter: "contrast(1.08) brightness(0.84)",
          }}
        />
      ) : (
        <AbsoluteFill style={{ background: preset.bgGradient }} />
      )}

      {/* Atmospheric side & edge detention / stage vignette */}
      <AbsoluteFill
        style={{
          background:
            "radial-gradient(ellipse at 50% 44%, rgba(0,0,0,0) 32%, rgba(0,0,0,0.68) 84%, rgba(0,0,0,0.92) 100%)",
        }}
      />

      {/* Overhead volumetric fluorescent / stage tube light */}
      <div
        style={{
          position: "absolute",
          top: 12,
          left: "50%",
          transform: "translateX(-50%)",
          width: 440,
          height: 14,
          borderRadius: 999,
          background: preset.overheadColor,
          boxShadow: `0 0 65px 26px ${preset.overheadColor}66`,
          opacity: 0.9,
          zIndex: 4,
        }}
      />

      {/* Subtle mugshot height-chart markings when in mugshot-drama mood and no custom scene */}
      {preset.showHeightLines && (
        <div
          style={{
            position: "absolute",
            inset: "74px 190px 140px",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            pointerEvents: "none",
            opacity: 0.44,
            zIndex: 5,
          }}
        >
          {['6\'6"', '6\'0"', '5\'6"', '5\'0"', '4\'6"'].map((ft) => (
            <div
              key={ft}
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                borderTop: "2px solid rgba(255,255,255,0.42)",
                paddingTop: 2,
                fontFamily: "JetBrains Mono, monospace",
                fontWeight: 700,
                fontSize: 21,
                color: "rgba(255,255,255,0.8)",
              }}
            >
              <span>{ft}</span>
              <span>{ft}</span>
            </div>
          ))}
        </div>
      )}

      {/* LAYER 2: Massive Condensed Typography BEHIND Subject */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          paddingBottom: 38,
          zIndex: 8,
          pointerEvents: "none",
        }}
      >
        <div
          style={{
            fontFamily: "Anton, Impact, sans-serif",
            fontSize: wordSize,
            lineHeight: 0.88,
            letterSpacing: "0.025em",
            color: preset.wordColor,
            textAlign: "center",
            textShadow: "0 14px 44px rgba(0,0,0,0.75)",
            whiteSpace: "nowrap",
            userSelect: "none",
          }}
        >
          {cleanWord}
        </div>
      </div>

      {/* LAYER 3: Painted-Cartoon Subject Foreground Cutout overlapping text */}
      {cutoutUrl ? (
        <Img
          src={cutoutUrl}
          style={{
            position: "absolute",
            bottom: -10,
            left: "50%",
            transform: "translateX(-50%)",
            height: 690,
            maxWidth: 820,
            objectFit: "contain",
            objectPosition: "bottom center",
            filter: `drop-shadow(0 -6px 26px ${activeAccent}4D) drop-shadow(0 22px 46px rgba(0,0,0,0.88))`,
            zIndex: 14,
          }}
        />
      ) : fallbackUrl ? (
        <div
          style={{
            position: "absolute",
            bottom: 34,
            left: "50%",
            transform: "translateX(-50%)",
            width: 470,
            height: 590,
            borderRadius: "235px 235px 24px 24px",
            overflow: "hidden",
            border: `4px solid ${activeAccent}`,
            boxShadow: `0 22px 60px rgba(0,0,0,0.85), 0 0 50px ${activeAccent}33`,
            zIndex: 14,
          }}
        >
          <Img
            src={fallbackUrl}
            style={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
              objectPosition: "top center",
              filter: "contrast(1.18) saturate(1.15)",
            }}
          />
        </div>
      ) : (
        /* Stylized illustrated bust silhouette fallback when offline/demo */
        <div
          style={{
            position: "absolute",
            bottom: 0,
            left: "50%",
            transform: "translateX(-50%)",
            width: 520,
            height: 620,
            zIndex: 14,
            display: "flex",
            alignItems: "flex-end",
            justifyContent: "center",
          }}
        >
          <svg width="480" height="600" viewBox="0 0 480 600" fill="none">
            <defs>
              <linearGradient id="suitGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={activeAccent} stopOpacity="0.95" />
                <stop offset="100%" stopColor="#1E293B" />
              </linearGradient>
              <linearGradient id="skinGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#8D5524" />
                <stop offset="100%" stopColor="#4A2B13" />
              </linearGradient>
            </defs>
            {/* Shoulders & dramatic rim outline */}
            <path
              d="M52 600 C60 410, 128 345, 240 345 C352 345, 420 410, 428 600 Z"
              fill="url(#suitGrad)"
              stroke={preset.overheadColor}
              strokeWidth="4"
            />
            <rect x="205" y="290" width="70" height="75" rx="22" fill="url(#skinGrad)" />
            <ellipse
              cx="240"
              cy="196"
              rx="88"
              ry="112"
              fill="url(#skinGrad)"
              stroke={preset.overheadColor}
              strokeWidth="3.5"
            />
            {/* Stylized shades / hair contour */}
            <path
              d="M152 175 C150 96, 195 62, 245 64 C300 66, 332 104, 328 176 C305 132, 180 128, 152 175 Z"
              fill="#0F172A"
            />
            <rect x="174" y="176" width="54" height="24" rx="8" fill="#090D16" stroke={activeAccent} strokeWidth="2.5" />
            <rect x="252" y="176" width="54" height="24" rx="8" fill="#090D16" stroke={activeAccent} strokeWidth="2.5" />
            <line x1="228" y1="186" x2="252" y2="186" stroke={activeAccent} strokeWidth="3" />
          </svg>
        </div>
      )}

      {/* Optional top subtle kicker badge */}
      {kicker && (
        <div
          style={{
            position: "absolute",
            top: 26,
            left: 34,
            padding: "6px 14px",
            borderRadius: 8,
            background: "rgba(9,11,16,0.78)",
            border: `1.5px solid ${activeAccent}`,
            fontFamily: "JetBrains Mono, monospace",
            fontWeight: 700,
            fontSize: 16,
            letterSpacing: "0.14em",
            color: "#FFFFFF",
            zIndex: 22,
          }}
        >
          {kicker.toUpperCase()}
        </div>
      )}

      {/* LAYER 4: Lower Documentary Nameplate / Case Placard (mirrors mugshot placard) */}
      {showPlaque && (
        <div
          style={{
            position: "absolute",
            bottom: 34,
            left: "50%",
            transform: "translateX(-50%)",
            minWidth: 370,
            maxWidth: 560,
            padding: "16px 32px 14px",
            borderRadius: 10,
            background: "linear-gradient(180deg, #1F242D 0%, #101318 100%)",
            border: "4px solid #333B48",
            boxShadow: "0 18px 46px rgba(0,0,0,0.9), inset 0 1px 0 rgba(255,255,255,0.16)",
            textAlign: "center",
            zIndex: 25,
          }}
        >
          <div
            style={{
              fontFamily: "Montserrat, sans-serif",
              fontWeight: 900,
              fontSize: 40,
              lineHeight: 1.05,
              color: "#F8FAFC",
              letterSpacing: "0.02em",
            }}
          >
            {plaqueTitle}
          </div>
          {plaqueSub && (
            <div
              style={{
                marginTop: 6,
                paddingTop: 6,
                borderTop: "1px solid rgba(255,255,255,0.18)",
                fontFamily: "JetBrains Mono, monospace",
                fontWeight: 700,
                fontSize: 22,
                letterSpacing: "0.22em",
                color: "#CBD5E1",
              }}
            >
              {plaqueSub}
            </div>
          )}
        </div>
      )}
    </AbsoluteFill>
  );
};
