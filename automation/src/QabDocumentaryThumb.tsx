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
    highlightColor: string;
    showHeightLines?: boolean;
  }
> = {
  "mugshot-drama": {
    bgGradient:
      "radial-gradient(ellipse at 50% 18%, rgba(210, 232, 240, 0.24) 0%, #1E242B 45%, #080A0D 100%)",
    rimColor: "#E0F2FE",
    overheadColor: "#D8F3FF",
    wordColor: "rgba(232, 238, 236, 0.86)",
    highlightColor: "#FACC15",
    showHeightLines: true,
  },
  "spotlight-stage": {
    bgGradient:
      "radial-gradient(ellipse at 50% 15%, rgba(250, 204, 21, 0.28) 0%, #191628 48%, #07080D 100%)",
    rimColor: "#FDE047",
    overheadColor: "#FEF08A",
    wordColor: "rgba(255, 250, 235, 0.88)",
    highlightColor: "#FACC15",
  },
  "empire-noir": {
    bgGradient:
      "radial-gradient(ellipse at 50% 20%, rgba(56, 189, 248, 0.25) 0%, #101A2B 48%, #060911 100%)",
    rimColor: "#7DD3FC",
    overheadColor: "#BAE6FD",
    wordColor: "rgba(235, 245, 255, 0.86)",
    highlightColor: "#38BDF8",
  },
  "scandal-files": {
    bgGradient:
      "radial-gradient(ellipse at 50% 22%, rgba(239, 68, 68, 0.28) 0%, #241216 48%, #08090C 100%)",
    rimColor: "#FCA5A5",
    overheadColor: "#FECACA",
    wordColor: "rgba(255, 240, 240, 0.88)",
    highlightColor: "#FB7185",
  },
};

function computeBehindWordSize(word: string): number {
  const len = Math.max(3, String(word || "").trim().length);
  if (len <= 5) return 256;
  if (len <= 8) return 208;
  if (len <= 11) return 168;
  return 138;
}

function computeTitleFontSize(title: string): number {
  const len = Math.max(8, String(title || "").trim().length);
  if (len <= 24) return 62;
  if (len <= 36) return 52;
  if (len <= 50) return 44;
  return 38;
}

/**
 * 16:9 Painted-Cartoon Documentary Thumbnail with 4-Layer Hierarchy:
 *   1. Moody atmospheric background + overhead rim fixture
 *   2. Massive condensed uppercase displayWord BEHIND subject head/shoulders
 *   3. Painted-cartoon subject portrait cutout (or cel-shaded detailed fallback illustration)
 *   4. Topic/name badge + chest nameplate placard + unmistakable bold Documentary Title across bottom
 */
export const QabDocumentaryThumb: React.FC<DocumentaryThumbProps> = ({
  displayWord = "UNTOLD",
  topicLabel,
  documentaryTitle,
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

  const badgeText = String(topicLabel || kicker || plaqueTitle || "DOCUMENTARY").toUpperCase().slice(0, 34);
  const titleStr = String(documentaryTitle || `${plaqueTitle}: THE FULL STORY`)
    .replace(/#shorts/gi, "")
    .trim()
    .toUpperCase()
    .slice(0, 68);
  const titleWords = titleStr.split(/\s+/).filter(Boolean);
  const splitIdx = titleWords.length >= 4 ? titleWords.length - 2 : Math.max(1, titleWords.length - 1);
  const leadWords = titleWords.slice(0, splitIdx).join(" ");
  const accentWords = titleWords.slice(splitIdx).join(" ");
  const titleSize = computeTitleFontSize(titleStr);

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

      {/* Atmospheric side & edge vignette */}
      <AbsoluteFill
        style={{
          background:
            "radial-gradient(ellipse at 50% 42%, rgba(0,0,0,0) 30%, rgba(0,0,0,0.68) 82%, rgba(0,0,0,0.92) 100%)",
        }}
      />

      {/* Overhead volumetric fluorescent / stage tube light */}
      <div
        style={{
          position: "absolute",
          top: 10,
          left: "50%",
          transform: "translateX(-50%)",
          width: 440,
          height: 12,
          borderRadius: 999,
          background: preset.overheadColor,
          boxShadow: `0 0 65px 26px ${preset.overheadColor}66`,
          opacity: 0.92,
          zIndex: 4,
        }}
      />

      {/* Subtle mugshot height-chart markings */}
      {preset.showHeightLines && (
        <div
          style={{
            position: "absolute",
            inset: "62px 180px 180px",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            pointerEvents: "none",
            opacity: 0.42,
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
                fontSize: 20,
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
          paddingBottom: 92,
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

      {/* LAYER 3: Painted-Cartoon Subject Foreground Cutout */}
      {cutoutUrl ? (
        <Img
          src={cutoutUrl}
          style={{
            position: "absolute",
            bottom: 36,
            left: "50%",
            transform: "translateX(-50%)",
            height: 625,
            maxWidth: 780,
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
            bottom: 92,
            left: "50%",
            transform: "translateX(-50%)",
            width: 440,
            height: 540,
            borderRadius: "220px 220px 24px 24px",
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
        /* Detailed GTA/SunnyV2 cel-shaded vector cartoon character fallback when offline */
        <div
          style={{
            position: "absolute",
            bottom: 34,
            left: "50%",
            transform: "translateX(-50%)",
            width: 540,
            height: 610,
            zIndex: 14,
            display: "flex",
            alignItems: "flex-end",
            justifyContent: "center",
          }}
        >
          <svg width="520" height="600" viewBox="0 0 520 600" fill="none">
            <defs>
              <linearGradient id="docJacket" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#F97316" />
                <stop offset="55%" stopColor="#C2410C" />
                <stop offset="100%" stopColor="#431407" />
              </linearGradient>
              <linearGradient id="docSkin" x1="0.2" y1="0" x2="0.8" y2="1">
                <stop offset="0%" stopColor="#B47244" />
                <stop offset="55%" stopColor="#8A4E27" />
                <stop offset="100%" stopColor="#4A2511" />
              </linearGradient>
              <linearGradient id="docHair" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#1E293B" />
                <stop offset="100%" stopColor="#05070B" />
              </linearGradient>
            </defs>
            {/* Torso / Jacket / Orange Jumpsuit with creases & collar */}
            <path
              d="M66 600 C74 415, 146 346, 260 346 C374 346, 446 415, 454 600 Z"
              fill="url(#docJacket)"
              stroke={preset.overheadColor}
              strokeWidth="4"
            />
            <path d="M188 352 L260 442 L332 352" stroke="#1E1B18" strokeWidth="14" strokeLinecap="round" fill="none" />
            <path d="M126 420 Q180 460 156 540" stroke="rgba(0,0,0,0.35)" strokeWidth="6" strokeLinecap="round" />
            <path d="M394 420 Q340 460 364 540" stroke="rgba(0,0,0,0.35)" strokeWidth="6" strokeLinecap="round" />
            {/* Neck & jawline shadow */}
            <rect x="222" y="274" width="76" height="92" rx="28" fill="url(#docSkin)" />
            <path d="M222 292 Q260 326 298 292 L298 318 Q260 342 222 318 Z" fill="rgba(25,10,4,0.48)" />
            {/* Ears with rim highlight */}
            <ellipse cx="164" cy="196" rx="18" ry="28" fill="#7C4321" stroke="#EA580C" strokeWidth="2.5" />
            <ellipse cx="356" cy="196" rx="18" ry="28" fill="#7C4321" stroke="#EA580C" strokeWidth="2.5" />
            {/* Head */}
            <path
              d="M168 176 C168 92, 206 58, 260 58 C314 58, 352 92, 352 176 C352 254, 304 298, 260 298 C216 298, 168 254, 168 176 Z"
              fill="url(#docSkin)"
              stroke={preset.overheadColor}
              strokeWidth="3.5"
            />
            {/* Forehead overhead catchlight */}
            <ellipse cx="260" cy="126" rx="46" ry="18" fill="rgba(255,235,205,0.22)" />
            {/* Textured Hair / Fade */}
            <path
              d="M164 166 C158 84, 208 42, 260 44 C312 42, 362 84, 356 166 C334 118, 294 102, 260 104 C226 102, 186 118, 164 166 Z"
              fill="url(#docHair)"
              stroke={preset.overheadColor}
              strokeWidth="2.5"
            />
            {/* Expressive Eyebrows */}
            <path d="M196 154 Q220 144 242 156" stroke="#090B0E" strokeWidth="7" strokeLinecap="round" />
            <path d="M278 156 Q300 144 324 154" stroke="#090B0E" strokeWidth="7" strokeLinecap="round" />
            {/* Expressive Stylized Eyes */}
            <ellipse cx="218" cy="176" rx="18" ry="10" fill="#F8FAFC" />
            <circle cx="219" cy="176" r="7" fill="#1E140B" />
            <circle cx="222" cy="174" r="2.2" fill="#FFFFFF" />
            <ellipse cx="302" cy="176" rx="18" ry="10" fill="#F8FAFC" />
            <circle cx="301" cy="176" r="7" fill="#1E140B" />
            <circle cx="304" cy="174" r="2.2" fill="#FFFFFF" />
            {/* Nose bridge + nostrils */}
            <path d="M260 166 L254 214 L268 218" stroke="#3B1D0A" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
            <ellipse cx="249" cy="218" rx="4" ry="2.5" fill="#3B1D0A" />
            <ellipse cx="271" cy="218" rx="4" ry="2.5" fill="#3B1D0A" />
            {/* Smirk & facial hair */}
            <path d="M232 238 Q260 228 288 238" stroke="#18120E" strokeWidth="5" strokeLinecap="round" />
            <path d="M236 250 Q260 264 286 246" stroke="#421C10" strokeWidth="4.5" strokeLinecap="round" fill="none" />
            <path d="M232 276 Q260 294 288 276 L278 294 Q260 300 242 294 Z" fill="#111318" />
          </svg>
        </div>
      )}

      {/* Bottom dark gradient scrim for razor-sharp readable Documentary Title & Nameplate */}
      <AbsoluteFill
        style={{
          background:
            "linear-gradient(180deg, rgba(6,8,12,0) 48%, rgba(6,8,12,0.72) 74%, rgba(6,8,12,0.96) 100%)",
          zIndex: 18,
          pointerEvents: "none",
        }}
      />

      {/* Top-Left Topic / Subject Badge */}
      <div
        style={{
          position: "absolute",
          top: 24,
          left: 32,
          display: "inline-flex",
          alignItems: "center",
          gap: 10,
          padding: "8px 18px",
          borderRadius: 10,
          background: "rgba(9, 11, 16, 0.86)",
          border: `2px solid ${activeAccent}`,
          boxShadow: "0 10px 26px rgba(0,0,0,0.6)",
          zIndex: 24,
        }}
      >
        <span
          style={{
            width: 10,
            height: 10,
            borderRadius: "50%",
            backgroundColor: preset.highlightColor,
          }}
        />
        <span
          style={{
            fontFamily: "JetBrains Mono, monospace",
            fontWeight: 700,
            fontSize: 18,
            letterSpacing: "0.14em",
            color: "#FFFFFF",
          }}
        >
          {badgeText}
        </span>
      </div>

      {/* Chest Nameplate Placard (like mugshot board, above the bottom title banner) */}
      {showPlaque && (
        <div
          style={{
            position: "absolute",
            bottom: 148,
            left: "50%",
            transform: "translateX(-50%)",
            minWidth: 320,
            maxWidth: 480,
            padding: "10px 26px",
            borderRadius: 10,
            background: "linear-gradient(180deg, #1E242D 0%, #0F1318 100%)",
            border: "3px solid #3B4454",
            boxShadow: "0 16px 38px rgba(0,0,0,0.92)",
            textAlign: "center",
            zIndex: 25,
          }}
        >
          <div
            style={{
              fontFamily: "Montserrat, sans-serif",
              fontWeight: 900,
              fontSize: 30,
              lineHeight: 1.05,
              color: "#F8FAFC",
            }}
          >
            {plaqueTitle}
          </div>
          {plaqueSub && (
            <div
              style={{
                marginTop: 4,
                paddingTop: 4,
                borderTop: "1px solid rgba(255,255,255,0.18)",
                fontFamily: "JetBrains Mono, monospace",
                fontWeight: 700,
                fontSize: 16,
                letterSpacing: "0.2em",
                color: "#CBD5E1",
              }}
            >
              {plaqueSub}
            </div>
          )}
        </div>
      )}

      {/* LAYER 4: Unmistakable High-CTR Bottom Documentary Title */}
      <div
        style={{
          position: "absolute",
          bottom: 24,
          left: 44,
          right: 44,
          textAlign: "center",
          zIndex: 28,
          pointerEvents: "none",
        }}
      >
        <div
          style={{
            fontFamily: "Montserrat, sans-serif",
            fontWeight: 900,
            fontSize: titleSize,
            lineHeight: 1.04,
            letterSpacing: "-0.01em",
            textShadow: "0 8px 26px rgba(0,0,0,0.98), 0 3px 8px rgba(0,0,0,0.95)",
            WebkitTextStroke: "5px rgba(6,8,12,0.92)",
            paintOrder: "stroke fill",
          }}
        >
          {leadWords && <span style={{ color: "#FFFFFF" }}>{leadWords} </span>}
          {accentWords && <span style={{ color: preset.highlightColor }}>{accentWords}</span>}
        </div>
      </div>
    </AbsoluteFill>
  );
};
