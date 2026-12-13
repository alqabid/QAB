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
    glowColor: string;
    highlightColor: string;
    layout: "split-left-type" | "center-behind" | "mugshot";
  }
> = {
  "empire-noir": {
    bgGradient:
      "radial-gradient(ellipse at 68% 36%, rgba(56, 189, 248, 0.24) 0%, #0F1A2B 44%, #05080F 100%)",
    rimColor: "#38BDF8",
    glowColor: "rgba(245, 158, 11, 0.22)",
    highlightColor: "#F59E0B",
    layout: "split-left-type",
  },
  "spotlight-stage": {
    bgGradient:
      "radial-gradient(ellipse at 50% 18%, rgba(250, 204, 21, 0.28) 0%, #191526 46%, #06070B 100%)",
    rimColor: "#FDE047",
    glowColor: "rgba(253, 224, 71, 0.24)",
    highlightColor: "#FACC15",
    layout: "center-behind",
  },
  "scandal-files": {
    bgGradient:
      "radial-gradient(ellipse at 64% 34%, rgba(239, 68, 68, 0.26) 0%, #1C0D12 45%, #06070A 100%)",
    rimColor: "#F87171",
    glowColor: "rgba(239, 68, 68, 0.26)",
    highlightColor: "#EF4444",
    layout: "split-left-type",
  },
  "mugshot-drama": {
    bgGradient:
      "radial-gradient(ellipse at 50% 18%, rgba(203, 213, 225, 0.22) 0%, #1C2229 45%, #07090D 100%)",
    rimColor: "#E0F2FE",
    glowColor: "rgba(216, 243, 255, 0.34)",
    highlightColor: "#FACC15",
    layout: "mugshot",
  },
};

function computeHookLines(displayWord: string, documentaryTitle?: string): { topLine: string; bottomLine: string } {
  const cleanWord = String(displayWord || "").trim().toUpperCase();
  const words = cleanWord.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return {
      topLine: words[0].slice(0, 12),
      bottomLine: words.slice(1).join(" ").slice(0, 14),
    };
  }
  const titleWords = String(documentaryTitle || "")
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, "")
    .trim()
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !["THE", "AND", "FOR", "WITH", "FROM"].includes(w));

  const single = words[0] || titleWords[titleWords.length - 1] || "UNTOLD";
  const lead = titleWords.find((w) => w !== single) || "THE REAL";
  return {
    topLine: lead.slice(0, 12),
    bottomLine: single.slice(0, 13),
  };
}

function computeSplitFontSize(topLine: string, bottomLine: string): number {
  const maxLen = Math.max(topLine.length, bottomLine.length);
  if (maxLen <= 5) return 184;
  if (maxLen <= 7) return 154;
  if (maxLen <= 10) return 126;
  return 104;
}

function computeCenterFontSize(word: string): number {
  const len = Math.max(3, String(word || "").trim().length);
  if (len <= 5) return 268;
  if (len <= 8) return 212;
  if (len <= 11) return 168;
  return 136;
}

/**
 * 16:9 High-CTR Documentary Thumbnail (Rule of Three + Chiaroscuro Lighting + Mobile Squint Legibility)
 * Zero cluttered corner pills, zero crammed banners, bottom-right duration safe zone preserved.
 */
export const QabDocumentaryThumb: React.FC<DocumentaryThumbProps> = ({
  displayWord = "UNTOLD",
  documentaryTitle,
  plaqueTitle = "FULL STORY",
  plaqueSub = "2026",
  mood = "empire-noir",
  accentColor,
  bgImageSrc,
  subjectCutoutSrc,
  subjectPhotoFallbackSrc,
  showPlaque = true,
  mode = "generated",
  customThumbSrc,
}) => {
  loadBrandFonts();

  if (mode === "custom" && customThumbSrc) {
    return (
      <AbsoluteFill style={{ backgroundColor: "#06080D" }}>
        <Img
          src={resolveAsset(customThumbSrc)}
          style={{ width: "100%", height: "100%", objectFit: "cover" }}
        />
      </AbsoluteFill>
    );
  }

  const preset = MOOD_PRESETS[mood] || MOOD_PRESETS["empire-noir"];
  const activeAccent = accentColor || preset.highlightColor;
  const bgUrl = resolveAsset(bgImageSrc);
  const cutoutUrl = resolveAsset(subjectCutoutSrc);
  const fallbackUrl = resolveAsset(subjectPhotoFallbackSrc);

  const isSplit = preset.layout === "split-left-type";
  const isMugshot = preset.layout === "mugshot";
  const { topLine, bottomLine } = computeHookLines(displayWord, documentaryTitle);
  const splitSize = computeSplitFontSize(topLine, bottomLine);
  const centerWord = String(displayWord || bottomLine || "UNTOLD").toUpperCase().slice(0, 14);
  const centerSize = computeCenterFontSize(centerWord);

  return (
    <AbsoluteFill style={{ backgroundColor: "#06080D", overflow: "hidden" }}>
      {/* LAYER 1: Moody Chiaroscuro Backdrop */}
      {bgUrl ? (
        <Img
          src={bgUrl}
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            objectFit: "cover",
            filter: "contrast(1.12) saturate(0.86) brightness(0.76)",
          }}
        />
      ) : (
        <AbsoluteFill style={{ background: preset.bgGradient }} />
      )}

      {/* Dramatic Chiaroscuro Rim Wash & Deep Vignette */}
      <AbsoluteFill
        style={{
          background: isSplit
            ? `linear-gradient(90deg, rgba(6,8,13,0.92) 0%, rgba(6,8,13,0.68) 46%, ${preset.glowColor} 100%)`
            : "radial-gradient(ellipse at 50% 40%, rgba(0,0,0,0) 26%, rgba(4,6,10,0.88) 92%)",
        }}
      />

      {/* Overhead or Side Volumetric Light */}
      {isMugshot ? (
        <div
          style={{
            position: "absolute",
            top: 12,
            left: "50%",
            transform: "translateX(-50%)",
            width: 460,
            height: 10,
            borderRadius: 999,
            background: preset.rimColor,
            boxShadow: `0 0 70px 28px ${preset.glowColor}`,
            opacity: 0.92,
            zIndex: 4,
          }}
        />
      ) : (
        <div
          style={{
            position: "absolute",
            top: "-15%",
            right: isSplit ? "10%" : "28%",
            width: 520,
            height: "130%",
            transform: "rotate(-16deg)",
            background: `linear-gradient(180deg, ${preset.glowColor} 0%, transparent 72%)`,
            filter: "blur(36px)",
            zIndex: 4,
          }}
        />
      )}

      {/* Subtle Mugshot Height Chart ONLY in mugshot-drama */}
      {isMugshot && (
        <div
          style={{
            position: "absolute",
            inset: "68px 180px 150px",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            pointerEvents: "none",
            opacity: 0.36,
            zIndex: 5,
          }}
        >
          {['6\'6"', '6\'0"', '5\'6"', '5\'0"', '4\'6"'].map((ft) => (
            <div
              key={ft}
              style={{
                display: "flex",
                justifyContent: "space-between",
                borderTop: "2px solid rgba(255,255,255,0.42)",
                paddingTop: 2,
                fontFamily: "JetBrains Mono, monospace",
                fontWeight: 700,
                fontSize: 19,
                color: "rgba(255,255,255,0.82)",
              }}
            >
              <span>{ft}</span>
              <span>{ft}</span>
            </div>
          ))}
        </div>
      )}

      {/* LAYER 2: Massive Clean Hook Typography (2–3 words max, ZERO clutter) */}
      {isSplit ? (
        <div
          style={{
            position: "absolute",
            top: 0,
            bottom: 0,
            left: 56,
            display: "flex",
            flexDirection: "column",
            justifyContent: "center",
            zIndex: 10,
            pointerEvents: "none",
          }}
        >
          <div
            style={{
              fontFamily: "Anton, Impact, sans-serif",
              fontSize: splitSize,
              lineHeight: 0.9,
              letterSpacing: "0.02em",
              color: "#FFFFFF",
              textShadow: "0 12px 38px rgba(0,0,0,0.92)",
              whiteSpace: "nowrap",
            }}
          >
            {topLine}
          </div>
          <div
            style={{
              fontFamily: "Anton, Impact, sans-serif",
              fontSize: splitSize,
              lineHeight: 0.9,
              letterSpacing: "0.02em",
              color: preset.highlightColor,
              textShadow: `0 14px 44px rgba(0,0,0,0.95), 0 0 42px ${preset.glowColor}`,
              whiteSpace: "nowrap",
            }}
          >
            {bottomLine}
          </div>
        </div>
      ) : (
        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            paddingBottom: isMugshot ? 84 : 28,
            zIndex: 8,
            pointerEvents: "none",
          }}
        >
          <div
            style={{
              fontFamily: "Anton, Impact, sans-serif",
              fontSize: centerSize,
              lineHeight: 0.88,
              letterSpacing: "0.025em",
              color: "rgba(248, 250, 252, 0.9)",
              textAlign: "center",
              textShadow: "0 14px 46px rgba(0,0,0,0.86)",
              whiteSpace: "nowrap",
            }}
          >
            {centerWord}
          </div>
        </div>
      )}

      {/* LAYER 3: Rim-Lit Expressive Foreground Subject */}
      {cutoutUrl ? (
        <Img
          src={cutoutUrl}
          style={{
            position: "absolute",
            bottom: 0,
            left: isSplit ? "67%" : "50%",
            transform: "translateX(-50%)",
            height: 675,
            maxWidth: 780,
            objectFit: "contain",
            objectPosition: "bottom center",
            filter: `drop-shadow(0 -8px 26px ${preset.rimColor}55) drop-shadow(0 22px 48px rgba(0,0,0,0.92))`,
            zIndex: 14,
          }}
        />
      ) : fallbackUrl ? (
        <div
          style={{
            position: "absolute",
            bottom: 24,
            left: isSplit ? "68%" : "50%",
            transform: "translateX(-50%)",
            width: 470,
            height: 610,
            borderRadius: "235px 235px 18px 18px",
            overflow: "hidden",
            border: `3px solid ${preset.rimColor}`,
            boxShadow: `0 22px 60px rgba(0,0,0,0.9), 0 0 60px ${preset.glowColor}`,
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
              filter: "contrast(1.22) saturate(1.12)",
            }}
          />
        </div>
      ) : (
        <div
          style={{
            position: "absolute",
            bottom: 0,
            left: isSplit ? "68%" : "50%",
            transform: "translateX(-50%)",
            width: 540,
            height: 630,
            zIndex: 14,
            display: "flex",
            alignItems: "flex-end",
            justifyContent: "center",
          }}
        >
          <svg width="520" height="620" viewBox="0 0 520 600" fill="none">
            <defs>
              <linearGradient id="docSuit" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor={isMugshot ? "#F97316" : "#1E293B"} />
                <stop offset="55%" stopColor={isMugshot ? "#C2410C" : "#0F172A"} />
                <stop offset="100%" stopColor="#05070B" />
              </linearGradient>
              <linearGradient id="docSkin2" x1="0.2" y1="0" x2="0.8" y2="1">
                <stop offset="0%" stopColor="#C28154" />
                <stop offset="60%" stopColor="#8A4E27" />
                <stop offset="100%" stopColor="#43200D" />
              </linearGradient>
            </defs>
            <path
              d="M62 600 C72 415, 146 346, 260 346 C374 346, 448 415, 458 600 Z"
              fill="url(#docSuit)"
              stroke={preset.rimColor}
              strokeWidth="4"
            />
            <rect x="222" y="274" width="76" height="92" rx="28" fill="url(#docSkin2)" />
            <ellipse cx="164" cy="196" rx="18" ry="28" fill="#7C4321" stroke={preset.rimColor} strokeWidth="2.5" />
            <ellipse cx="356" cy="196" rx="18" ry="28" fill="#7C4321" stroke={preset.rimColor} strokeWidth="2.5" />
            <path
              d="M168 176 C168 92, 206 58, 260 58 C314 58, 352 92, 352 176 C352 254, 304 298, 260 298 C216 298, 168 254, 168 176 Z"
              fill="url(#docSkin2)"
              stroke={preset.rimColor}
              strokeWidth="3.5"
            />
            <path
              d="M164 166 C158 84, 208 42, 260 44 C312 42, 362 84, 356 166 C334 118, 294 102, 260 104 C226 102, 186 118, 164 166 Z"
              fill="#090D16"
              stroke={preset.rimColor}
              strokeWidth="2.5"
            />
            <path d="M196 154 Q220 144 242 156" stroke="#090B0E" strokeWidth="7" strokeLinecap="round" />
            <path d="M278 156 Q300 144 324 154" stroke="#090B0E" strokeWidth="7" strokeLinecap="round" />
            <ellipse cx="218" cy="176" rx="18" ry="10" fill="#F8FAFC" />
            <circle cx="219" cy="176" r="7" fill="#1E140B" />
            <ellipse cx="302" cy="176" rx="18" ry="10" fill="#F8FAFC" />
            <circle cx="301" cy="176" r="7" fill="#1E140B" />
            <path d="M236 248 Q260 258 286 246" stroke="#421C10" strokeWidth="4.5" strokeLinecap="round" fill="none" />
          </svg>
        </div>
      )}

      {/* Mugshot Placard ONLY in mugshot-drama */}
      {isMugshot && showPlaque && (
        <div
          style={{
            position: "absolute",
            bottom: 34,
            left: "50%",
            transform: "translateX(-50%)",
            minWidth: 420,
            maxWidth: 580,
            padding: "12px 30px",
            borderRadius: 8,
            background: "linear-gradient(180deg, #1E232C 0%, #101318 100%)",
            border: `2.5px solid ${activeAccent}66`,
            boxShadow: "0 18px 42px rgba(0,0,0,0.92)",
            textAlign: "center",
            zIndex: 24,
          }}
        >
          <div
            style={{
              fontFamily: "Montserrat, sans-serif",
              fontWeight: 900,
              fontSize: 34,
              lineHeight: 1.06,
              color: "#FFFFFF",
            }}
          >
            {plaqueTitle}
          </div>
          <div
            style={{
              marginTop: 4,
              fontFamily: "JetBrains Mono, monospace",
              fontWeight: 700,
              fontSize: 22,
              letterSpacing: "0.22em",
              color: "#CBD5E1",
            }}
          >
            {String(plaqueSub || "FULL STORY").toUpperCase().slice(0, 26)}
          </div>
        </div>
      )}
    </AbsoluteFill>
  );
};
