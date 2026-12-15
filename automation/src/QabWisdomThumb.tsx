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

export const QabWisdomThumb: React.FC<WisdomThumbProps> = ({
  faceImageSrc,
  quoteText,
  speakerName,
  topicTag = "LIFE WISDOM",
  brandHandle = "@qabid1",
}) => {
  const imgUrl = resolveImg(faceImageSrc);

  return (
    <AbsoluteFill
      style={{
        backgroundColor: "#09090B",
        overflow: "hidden",
      }}
    >
      {/* Vivid, ultra-clear original-color speaker portrait on the right */}
      {imgUrl ? (
        <Img
          src={imgUrl}
          style={{
            position: "absolute",
            right: -30,
            top: 0,
            width: "72%",
            height: "100%",
            objectFit: "cover",
            objectPosition: "center 22%",
            filter: "contrast(1.08) saturate(1.08) brightness(1.02)",
          }}
        />
      ) : null}

      {/* Smooth dark-to-clear gradient framing left typography without dimming true subject color */}
      <AbsoluteFill
        style={{
          background:
            "linear-gradient(90deg, #09090B 0%, #09090B 34%, rgba(9,9,11,0.84) 54%, rgba(9,9,11,0.10) 82%, rgba(9,9,11,0.28) 100%)",
        }}
      />

      {/* Crisp film frame inset */}
      <div
        style={{
          position: "absolute",
          inset: 26,
          border: "1.5px solid rgba(255,255,255,0.16)",
          borderRadius: 6,
          pointerEvents: "none",
        }}
      />

      {/* Left typography stack summarizing what the speaker says */}
      <div
        style={{
          position: "absolute",
          left: 68,
          top: 64,
          bottom: 64,
          width: "54%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 12,
          }}
        >
          <span
            style={{
              width: 28,
              height: 3,
              backgroundColor: "#F59E0B",
              display: "inline-block",
              borderRadius: 2,
            }}
          />
          <span
            style={{
              fontFamily: '"JetBrains Mono", monospace',
              fontSize: 18,
              fontWeight: 700,
              letterSpacing: "0.2em",
              color: "rgba(255,255,255,0.74)",
              textTransform: "uppercase",
            }}
          >
            {topicTag}
          </span>
        </div>

        <div
          style={{
            fontFamily: '"Plus Jakarta Sans", "Inter", system-ui, sans-serif',
            fontSize: quoteText.length > 42 ? 56 : quoteText.length > 26 ? 66 : 78,
            fontWeight: 900,
            lineHeight: 1.04,
            letterSpacing: "-0.03em",
            color: "#FFFFFF",
            textShadow: "0 10px 30px rgba(0,0,0,0.85)",
          }}
        >
          “{quoteText}”
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div>
            <div
              style={{
                fontFamily: '"Plus Jakarta Sans", sans-serif',
                fontSize: 28,
                fontWeight: 800,
                color: "#F4F4F5",
              }}
            >
              {speakerName}
            </div>
            <div
              style={{
                fontFamily: '"JetBrains Mono", monospace',
                fontSize: 16,
                color: "rgba(255,255,255,0.48)",
                marginTop: 4,
              }}
            >
              {brandHandle}
            </div>
          </div>
        </div>
      </div>
    </AbsoluteFill>
  );
};
