import React from "react";
import { AbsoluteFill, Img, staticFile } from "remotion";
import { loadBrandFonts } from "./fonts";
import type { DocumentaryThumbProps } from "./types";

function resolveAsset(src?: string): string {
  if (!src) return "";
  if (src.startsWith("data:") || src.startsWith("http")) return src;
  return staticFile(src);
}

function computeMinimalWordSize(word: string): number {
  const len = Math.max(3, String(word || "").trim().length);
  if (len <= 6) return 224;
  if (len <= 9) return 182;
  if (len <= 13) return 142;
  return 112;
}

/**
 * 16:9 Cinema Documentary Thumbnail modeled directly on:
 * - empire-noir (default): Founders, Inc. ("startups") — full-bleed 35mm cinema still + huge tight-tracked white Inter word w/ optical bloom
 * - spotlight-stage: Illuminated ("A SHORT DOCUMENTARY / ILLUMINATED") — moody dark film frame + clean wide-tracked Inter poster typography
 * - scandal-files: High-contrast stacked two-word white + subtle crimson accent Inter typography
 * - mugshot-drama: Clean portrait feature over subtle studio gradient with Inter typography (never stick-figure SVG)
 */
export const QabDocumentaryThumb: React.FC<DocumentaryThumbProps> = ({
  displayWord = "bitcoin",
  topicLabel,
  documentaryTitle,
  plaqueTitle = "",
  mood = "empire-noir",
  visualStyle,
  accentColor = "#EF4444",
  bgImageSrc,
  subjectCutoutSrc,
  subjectPhotoFallbackSrc,
  mode = "generated",
  customThumbSrc,
}) => {
  loadBrandFonts();

  if (mode === "custom" && customThumbSrc) {
    return (
      <AbsoluteFill style={{ backgroundColor: "#050608" }}>
        <Img
          src={resolveAsset(customThumbSrc)}
          style={{ width: "100%", height: "100%", objectFit: "cover" }}
        />
      </AbsoluteFill>
    );
  }

  const INTER_FONT = "Inter, -apple-system, BlinkMacSystemFont, sans-serif";
  const bgUrl = resolveAsset(bgImageSrc);
  const cutoutUrl = resolveAsset(subjectCutoutSrc);
  const fallbackUrl = resolveAsset(subjectPhotoFallbackSrc);
  const heroBg = bgUrl || fallbackUrl;

  const rawHook = String(displayWord || plaqueTitle || "documentary")
    .replace(/#shorts/gi, "")
    .replace(/\s+/g, " ")
    .trim();

  const lowerHook = rawHook.toLowerCase();
  const upperHook = rawHook.toUpperCase();
  const minimalSize = computeMinimalWordSize(rawHook);

  return (
    <AbsoluteFill style={{ backgroundColor: "#050608", overflow: "hidden" }}>
      {/* Full-bleed high-res cinema backdrop */}
      {heroBg ? (
        <Img
          src={heroBg}
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            objectFit: "cover",
            objectPosition: "center 30%",
            filter:
              mood === "spotlight-stage"
                ? "contrast(1.1) brightness(0.76) saturate(0.95)"
                : mood === "scandal-files"
                  ? "contrast(1.16) brightness(0.72) saturate(0.75)"
                  : "contrast(1.08) brightness(0.88) saturate(1.05)",
          }}
        />
      ) : (
        <AbsoluteFill
          style={{
            background:
              "radial-gradient(ellipse at 68% 42%, rgba(56, 189, 248, 0.22) 0%, #101926 48%, #050608 100%)",
          }}
        />
      )}

      {/* Optional sharp cutout subject layered on right when supplied */}
      {cutoutUrl && (
        <Img
          src={cutoutUrl}
          style={{
            position: "absolute",
            bottom: 0,
            right: mood === "mugshot-drama" ? "26%" : 42,
            height: 670,
            maxWidth: 680,
            objectFit: "contain",
            objectPosition: "bottom center",
            filter: "drop-shadow(0 20px 44px rgba(0,0,0,0.88))",
            zIndex: 10,
          }}
        />
      )}

      {/* Subtle cinema dark scrim so white Inter typography pops effortlessly */}
      <AbsoluteFill
        style={{
          background:
            mood === "spotlight-stage"
              ? "linear-gradient(180deg, rgba(5,6,8,0.22) 0%, rgba(5,6,8,0.58) 72%, rgba(5,6,8,0.86) 100%)"
              : "radial-gradient(ellipse at 42% 45%, rgba(0,0,0,0.18) 0%, rgba(5,6,8,0.56) 80%, rgba(5,6,8,0.82) 100%)",
          zIndex: 6,
        }}
      />

      {/* Visual-style graphic framing for animated/blueprint/pop 16:9 thumbnails */}
      {visualStyle && visualStyle !== "cinematic-hybrid" && visualStyle !== "noir-chronicle" && (
        <AbsoluteFill style={{ pointerEvents: "none", zIndex: 8 }}>
          {visualStyle === "stylized-cartoon" ? (
            <AbsoluteFill
              style={{
                opacity: 0.22,
                backgroundImage: `radial-gradient(${accentColor} 2px, transparent 2px)`,
                backgroundSize: "24px 24px",
              }}
            />
          ) : (
            <AbsoluteFill
              style={{
                opacity: visualStyle === "tech-blueprint" ? 0.26 : 0.14,
                backgroundImage: `linear-gradient(to right, ${accentColor}55 1px, transparent 1px), linear-gradient(to bottom, ${accentColor}55 1px, transparent 1px)`,
                backgroundSize: "52px 52px",
              }}
            />
          )}
          <div
            style={{
              position: "absolute",
              bottom: 0,
              left: 0,
              right: 0,
              height: 10,
              background: `linear-gradient(90deg, ${accentColor} 0%, rgba(255,255,255,0.25) 65%, transparent 100%)`,
            }}
          />
          <div
            style={{
              position: "absolute",
              top: 42,
              right: 52,
              padding: "8px 18px",
              borderRadius: 999,
              backgroundColor: "rgba(5, 8, 16, 0.78)",
              border: `1.5px solid ${accentColor}`,
              fontFamily: INTER_FONT,
              fontWeight: 700,
              fontSize: 18,
              letterSpacing: "0.14em",
              color: "#FFFFFF",
              textTransform: "uppercase",
            }}
          >
            {visualStyle === "tech-blueprint"
              ? "DEEP DIVE"
              : visualStyle === "stylized-cartoon"
                ? "MOTION STORY"
                : visualStyle === "kinetic-editorial"
                  ? "EXPLAINED"
                  : "ANIMATED"}
          </div>
        </AbsoluteFill>
      )}

      {/* 35mm Film Grain texture matching Founders, Inc. thumbnail */}
      <svg
        width="100%"
        height="100%"
        style={{ position: "absolute", inset: 0, opacity: 0.06, mixBlendMode: "overlay", zIndex: 12 }}
      >
        <filter id="thumbGrain">
          <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed="7" stitchTiles="stitch" />
        </filter>
        <rect width="100%" height="100%" filter="url(#thumbGrain)" />
      </svg>

      {/* TYPOGRAPHY LAYER */}
      {mood === "spotlight-stage" ? (
        /* Illuminated Poster Style */
        <div
          style={{
            position: "absolute",
            left: 72,
            right: 120,
            bottom: 84,
            zIndex: 20,
          }}
        >
          <div
            style={{
              fontFamily: INTER_FONT,
              fontWeight: 500,
              fontSize: 34,
              letterSpacing: "0.06em",
              color: "rgba(255, 255, 255, 0.86)",
              marginBottom: 4,
              textShadow: "0 2px 16px rgba(0,0,0,0.85)",
            }}
          >
            {String(topicLabel || "A DOCUMENTARY").toUpperCase()}
          </div>
          <div
            style={{
              fontFamily: INTER_FONT,
              fontWeight: 800,
              fontSize: Math.min(118, Math.round(minimalSize * 0.62)),
              lineHeight: 0.96,
              letterSpacing: "0.14em",
              color: "#F8FAFC",
              textShadow: "0 6px 32px rgba(0,0,0,0.92)",
            }}
          >
            {upperHook}
          </div>
        </div>
      ) : mood === "scandal-files" ? (
        /* High-Contrast Stacked Split Editorial */
        <div
          style={{
            position: "absolute",
            left: 68,
            top: "50%",
            transform: "translateY(-50%)",
            zIndex: 20,
          }}
        >
          {rawHook.split(/\s+/).slice(0, 2).map((w, idx) => (
            <div
              key={idx}
              style={{
                fontFamily: INTER_FONT,
                fontWeight: 800,
                fontSize: Math.min(168, minimalSize),
                lineHeight: 0.92,
                letterSpacing: "-0.05em",
                color: idx === 1 ? "#EF4444" : "#FFFFFF",
                textShadow: "0 8px 34px rgba(0,0,0,0.9)",
              }}
            >
              {w.toUpperCase()}
            </div>
          ))}
        </div>
      ) : (
        /* Founders, Inc. ("startups") Clean Lowercase / Minimal Inter Word with Soft White Optical Glow */
        <div
          style={{
            position: "absolute",
            left: 64,
            top: "38%",
            transform: "translateY(-50%)",
            maxWidth: "82%",
            zIndex: 20,
          }}
        >
          <div
            style={{
              fontFamily: INTER_FONT,
              fontWeight: 700,
              fontSize: minimalSize,
              lineHeight: 0.92,
              letterSpacing: "-0.055em",
              color: "#FFFFFF",
              textShadow:
                "0 0 42px rgba(255,255,255,0.52), 0 8px 32px rgba(0,0,0,0.72)",
              whiteSpace: "nowrap",
            }}
          >
            {mood === "mugshot-drama" ? upperHook : lowerHook}
          </div>
          {mood === "mugshot-drama" && documentaryTitle && (
            <div
              style={{
                marginTop: 14,
                fontFamily: INTER_FONT,
                fontWeight: 600,
                fontSize: 30,
                letterSpacing: "-0.02em",
                color: "rgba(255,255,255,0.84)",
                textShadow: "0 4px 16px rgba(0,0,0,0.92)",
                maxWidth: 720,
              }}
            >
              {documentaryTitle}
            </div>
          )}
        </div>
      )}
    </AbsoluteFill>
  );
};
