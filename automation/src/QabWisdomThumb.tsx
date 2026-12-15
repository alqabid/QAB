import React from "react";
import { AbsoluteFill, Img, staticFile } from "remotion";
import type { WisdomThumbProps } from "./types";

function resolveImg(src?: string): string {
  if (!src) return "";
  if (/^https?:\/\//i.test(src) || src.startsWith("data:") || src.startsWith("blob:")) {
    return src;
  }
  return staticFile(src.replace(/^\/+/, ""));
}

export function computeWisdomThumbTitleSize(title: string): number {
  const len = String(title || "").trim().length;
  if (len <= 28) return 64;
  if (len <= 46) return 54;
  if (len <= 68) return 46;
  if (len <= 90) return 40;
  return 35;
}

export function splitWisdomThumbTitle(title: string): { lead: string; accent: string } {
  const clean = String(title || "")
    .replace(/\s*#shorts\b/gi, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!clean) {
    return { lead: "Life Wisdom", accent: "" };
  }
  const colonIdx = clean.indexOf(":");
  if (colonIdx > 2 && colonIdx < clean.length - 4) {
    return {
      lead: clean.slice(0, colonIdx + 1).trim(),
      accent: clean.slice(colonIdx + 1).trim(),
    };
  }
  const words = clean.split(" ").filter(Boolean);
  if (words.length >= 5) {
    const splitAt = words.length - 3;
    return {
      lead: words.slice(0, splitAt).join(" "),
      accent: words.slice(splitAt).join(" "),
    };
  }
  return { lead: clean, accent: "" };
}

export const QabWisdomThumb: React.FC<WisdomThumbProps> = ({
  faceImageSrc,
  speakerCutoutSrc,
  fullTitle,
  quoteText,
  speakerName,
  topicTag = "LIFE WISDOM",
  brandHandle = "@qabid1",
}) => {
  const bgUrl = resolveImg(faceImageSrc);
  const cutoutUrl = resolveImg(speakerCutoutSrc);
  const displayTitle = String(fullTitle || quoteText || "Life Wisdom")
    .replace(/\s*#shorts\b/gi, "")
    .replace(/\s+/g, " ")
    .trim();
  const titleFontSize = computeWisdomThumbTitleSize(displayTitle);
  const { lead, accent } = splitWisdomThumbTitle(displayTitle);
  const cleanSpeaker = String(speakerName || "").trim();
  const hasRealSpeaker = Boolean(
    cleanSpeaker && !/^(speaker|reflection|wisdom|life wisdom|clip|unknown)$/i.test(cleanSpeaker)
  );

  return (
    <AbsoluteFill
      style={{
        backgroundColor: "#060609",
        overflow: "hidden",
      }}
    >
      {/* Layer 1: Atmospheric full-color blurred scene backdrop + warm studio spotlight */}
      {bgUrl ? (
        <Img
          src={bgUrl}
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            objectFit: "cover",
            objectPosition: "center 24%",
            filter: "blur(18px) brightness(0.42) saturate(1.18) contrast(1.06)",
            transform: "scale(1.1)",
          }}
        />
      ) : null}

      <AbsoluteFill
        style={{
          background:
            "radial-gradient(circle at 50% 34%, rgba(245,158,11,0.34) 0%, rgba(15,23,42,0.72) 52%, rgba(6,6,9,0.96) 100%)",
          pointerEvents: "none",
        }}
      />

      {/* Layer 2: Hero portrait of the talking person with soft edge feathering (no hard box seams) */}
      {cutoutUrl ? (
        <div
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            top: 18,
            height: "72%",
            display: "flex",
            justifyContent: "center",
            alignItems: "flex-start",
            pointerEvents: "none",
          }}
        >
          <Img
            src={cutoutUrl}
            style={{
              height: "100%",
              maxWidth: "82%",
              objectFit: "contain",
              objectPosition: "center top",
              WebkitMaskImage:
                "linear-gradient(90deg, transparent 0%, #000 12%, #000 88%, transparent 100%), linear-gradient(180deg, #000 0%, #000 72%, transparent 100%)",
              WebkitMaskComposite: "source-in",
              maskImage:
                "linear-gradient(90deg, transparent 0%, #000 12%, #000 88%, transparent 100%), linear-gradient(180deg, #000 0%, #000 72%, transparent 100%)",
              maskComposite: "intersect",
              filter:
                "contrast(1.08) saturate(1.08) brightness(1.06) drop-shadow(0 0 26px rgba(245,158,11,0.42)) drop-shadow(0 18px 34px rgba(0,0,0,0.88))",
            }}
          />
        </div>
      ) : bgUrl ? (
        <Img
          src={bgUrl}
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            width: "100%",
            height: "76%",
            objectFit: "cover",
            objectPosition: "center 20%",
            WebkitMaskImage: "linear-gradient(180deg, #000 0%, #000 68%, transparent 100%)",
            maskImage: "linear-gradient(180deg, #000 0%, #000 68%, transparent 100%)",
            filter: "contrast(1.10) saturate(1.08) brightness(1.06)",
          }}
        />
      ) : null}

      {/* Layer 3: Bottom cinema gradient keeping speaker bright & grounding the full title below */}
      <AbsoluteFill
        style={{
          background:
            "linear-gradient(180deg, rgba(6,6,9,0.22) 0%, rgba(6,6,9,0.0) 18%, rgba(6,6,9,0.06) 44%, rgba(6,6,9,0.82) 66%, rgba(6,6,9,0.97) 84%, #060609 100%)",
          pointerEvents: "none",
        }}
      />

      {/* Subtle cinema frame inset */}
      <div
        style={{
          position: "absolute",
          inset: 22,
          border: "1.5px solid rgba(255,255,255,0.14)",
          borderRadius: 8,
          pointerEvents: "none",
        }}
      />

      {/* Layer 4: Minimal top editorial metadata bar */}
      <div
        style={{
          position: "absolute",
          left: 44,
          right: 44,
          top: 38,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 16,
          pointerEvents: "none",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 8,
              padding: "6px 14px",
              borderRadius: 999,
              backgroundColor: "rgba(9,9,11,0.68)",
              border: "1px solid rgba(245,158,11,0.48)",
            }}
          >
            <span
              style={{
                width: 8,
                height: 8,
                borderRadius: 999,
                backgroundColor: "#F59E0B",
                display: "inline-block",
              }}
            />
            <span
              style={{
                fontFamily: '"JetBrains Mono", monospace',
                fontSize: 15,
                fontWeight: 700,
                letterSpacing: "0.16em",
                color: "#FEF3C7",
                textTransform: "uppercase",
              }}
            >
              {topicTag}
            </span>
          </div>

          {hasRealSpeaker ? (
            <div
              style={{
                padding: "6px 14px",
                borderRadius: 999,
                backgroundColor: "rgba(9,9,11,0.68)",
                border: "1px solid rgba(255,255,255,0.18)",
                fontFamily: '"Plus Jakarta Sans", "Inter", sans-serif',
                fontSize: 16,
                fontWeight: 700,
                color: "#F4F4F5",
              }}
            >
              {cleanSpeaker}
            </div>
          ) : null}
        </div>

        <div
          style={{
            fontFamily: '"JetBrains Mono", monospace',
            fontSize: 16,
            fontWeight: 700,
            color: "rgba(255,255,255,0.68)",
            textShadow: "0 2px 10px rgba(0,0,0,0.9)",
          }}
        >
          {brandHandle}
        </div>
      </div>

      {/* Layer 3b: Complete untruncated full title underneath the talking speaker */}
      <div
        style={{
          position: "absolute",
          left: 52,
          right: 52,
          bottom: 36,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          textAlign: "center",
          pointerEvents: "none",
        }}
      >
        <div
          style={{
            width: 72,
            height: 4,
            borderRadius: 999,
            backgroundColor: "#F59E0B",
            marginBottom: 14,
            boxShadow: "0 0 14px rgba(245,158,11,0.65)",
          }}
        />
        <div
          style={{
            fontFamily: '"Plus Jakarta Sans", "Inter", system-ui, sans-serif',
            fontSize: titleFontSize,
            fontWeight: 900,
            lineHeight: 1.12,
            letterSpacing: "-0.025em",
            textShadow: "0 6px 24px rgba(0,0,0,0.98), 0 2px 6px rgba(0,0,0,1)",
            maxWidth: "100%",
          }}
        >
          <span style={{ color: "#FFFFFF" }}>{lead}</span>
          {accent ? <span style={{ color: "#FACC15" }}>{` ${accent}`}</span> : null}
        </div>
      </div>
    </AbsoluteFill>
  );
};
