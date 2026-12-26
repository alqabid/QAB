import React from "react";
import { AbsoluteFill, Img, staticFile } from "remotion";
import { loadBrandFonts } from "./fonts";
import type { DocumentaryThumbDesignSpec, DocumentaryThumbProps } from "./types";

function resolveAsset(src?: string): string {
  if (!src) return "";
  if (src.startsWith("data:") || src.startsWith("http")) return src;
  return staticFile(src);
}

function computeMinimalWordSize(word: string): number {
  const len = Math.max(3, String(word || "").trim().length);
  if (len <= 6) return 212;
  if (len <= 9) return 172;
  if (len <= 13) return 134;
  return 102;
}

function computeFreeformLineSize(lines: Array<{ text: string }>): number {
  const maxLen = lines.reduce((m, l) => Math.max(m, String(l?.text || "").trim().length), 4);
  if (lines.length >= 3) {
    if (maxLen <= 12) return 96;
    if (maxLen <= 18) return 76;
    return 62;
  }
  if (maxLen <= 10) return 126;
  if (maxLen <= 15) return 98;
  if (maxLen <= 21) return 78;
  return 64;
}

function getTypographyStyle(typography: DocumentaryThumbDesignSpec["typography"]): React.CSSProperties {
  switch (typography) {
    case "editorial-serif":
      return {
        fontFamily: "'DM Serif Display', Georgia, serif",
        fontWeight: 400,
        letterSpacing: "-0.015em",
        lineHeight: 0.98,
      };
    case "brutalist-impact":
      return {
        fontFamily: "Impact, 'Arial Black', Inter, sans-serif",
        fontWeight: 900,
        letterSpacing: "0.01em",
        lineHeight: 0.9,
      };
    case "bold-condensed":
      return {
        fontFamily: "Inter, -apple-system, BlinkMacSystemFont, sans-serif",
        fontWeight: 900,
        letterSpacing: "-0.055em",
        lineHeight: 0.91,
      };
    case "clean-geometric":
    default:
      return {
        fontFamily: "Inter, -apple-system, BlinkMacSystemFont, sans-serif",
        fontWeight: 800,
        letterSpacing: "-0.04em",
        lineHeight: 0.96,
      };
  }
}

function getScrimBackground(scrimStyle: DocumentaryThumbDesignSpec["scrimStyle"]): string {
  switch (scrimStyle) {
    case "right-fade":
      return "linear-gradient(270deg, rgba(4,6,12,0.88) 0%, rgba(4,6,12,0.52) 48%, rgba(4,6,12,0.08) 100%)";
    case "bottom-fade":
      return "linear-gradient(0deg, rgba(4,6,12,0.92) 0%, rgba(4,6,12,0.52) 48%, rgba(4,6,12,0.06) 100%)";
    case "top-fade":
      return "linear-gradient(180deg, rgba(4,6,12,0.88) 0%, rgba(4,6,12,0.46) 46%, rgba(4,6,12,0.08) 100%)";
    case "radial-vignette":
      return "radial-gradient(ellipse at center, rgba(4,6,12,0.16) 20%, rgba(4,6,12,0.82) 100%)";
    case "left-fade":
    default:
      return "linear-gradient(90deg, rgba(4,6,12,0.9) 0%, rgba(4,6,12,0.52) 48%, rgba(4,6,12,0.08) 100%)";
  }
}

function getPlacementStyle(placement: DocumentaryThumbDesignSpec["placement"]): React.CSSProperties {
  switch (placement) {
    case "top-left":
      return { left: 68, top: 64, maxWidth: "66%", textAlign: "left" };
    case "bottom-left":
      return { left: 68, bottom: 64, maxWidth: "68%", textAlign: "left" };
    case "center-bottom":
      return { left: 72, right: 72, bottom: 58, textAlign: "center" };
    case "top-center":
      return { left: 72, right: 72, top: 56, textAlign: "center" };
    case "right-stack":
      return { right: 68, top: "50%", transform: "translateY(-50%)", maxWidth: "60%", textAlign: "right" };
    case "split-top-bottom":
      return { inset: "56px 68px", display: "flex", flexDirection: "column", justifyContent: "space-between", textAlign: "left" };
    default:
      return { left: 68, bottom: 64, maxWidth: "68%", textAlign: "left" };
  }
}

/**
 * Autonomous, Zero-Template 16:9 YouTube Thumbnail Renderer.
 * Priority:
 * 1) User uploaded custom artwork (`mode === "custom"`)
 * 2) AI self-designed complete 1280x720 thumbnail (`selfDesignedSrc`) — untouched full-bleed
 * 3) Freeform AI-directed composition (`designSpec` or `mood === "auto"`) — unique placement, typography, scrim & colors
 * 4) Legacy mood rendering only when an explicit legacy mood is passed without `designSpec`
 */
export const QabDocumentaryThumb: React.FC<DocumentaryThumbProps> = ({
  displayWord = "",
  topicLabel,
  documentaryTitle,
  plaqueTitle = "",
  mood = "auto",
  accentColor = "#FACC15",
  bgImageSrc,
  subjectCutoutSrc,
  subjectPhotoFallbackSrc,
  mode = "generated",
  customThumbSrc,
  selfDesignedSrc,
  designSpec,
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

  // Self-designed complete thumbnail from Gemini Image (no overlays, no template)
  if (selfDesignedSrc) {
    return (
      <AbsoluteFill style={{ backgroundColor: "#050608" }}>
        <Img
          src={resolveAsset(selfDesignedSrc)}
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

  // Freeform AI-directed design mode (no fixed template, no corner badges, no plaques)
  if (designSpec || mood === "auto") {
    const derivedText = String(documentaryTitle || displayWord || plaqueTitle || "")
      .replace(/#shorts/gi, "")
      .trim();
    const fallbackWords = derivedText.split(/\s+/).filter(Boolean).slice(0, 6);
    const mid = Math.max(1, Math.ceil(fallbackWords.length / 2));
    const spec: DocumentaryThumbDesignSpec = designSpec || {
      placement: "bottom-left",
      typography: "bold-condensed",
      headlineLines:
        fallbackWords.length > 2
          ? [
              { text: fallbackWords.slice(0, mid).join(" ").toUpperCase(), highlight: false },
              { text: fallbackWords.slice(mid).join(" ").toUpperCase(), highlight: true },
            ]
          : [{ text: (derivedText || "WATCH NOW").toUpperCase(), highlight: true }],
      primaryTextColor: "#FFFFFF",
      highlightTextColor: accentColor || "#FACC15",
      accentColor: accentColor || "#FACC15",
      scrimStyle: "bottom-fade",
      cutoutSide: "right",
    };

    const lines = spec.headlineLines?.length
      ? spec.headlineLines
      : [{ text: (derivedText || "WATCH NOW").toUpperCase(), highlight: true }];
    const fontSize = computeFreeformLineSize(lines);
    const typoStyle = getTypographyStyle(spec.typography);
    const posStyle = getPlacementStyle(spec.placement);
    const cutoutStyle: React.CSSProperties =
      spec.cutoutSide === "left"
        ? { left: 26, right: "auto" }
        : spec.cutoutSide === "center"
          ? { left: "50%", transform: "translateX(-50%)" }
          : { right: 26, left: "auto" };

    return (
      <AbsoluteFill style={{ backgroundColor: "#06080D", overflow: "hidden" }}>
        {heroBg ? (
          <Img
            src={heroBg}
            style={{
              position: "absolute",
              inset: 0,
              width: "100%",
              height: "100%",
              objectFit: "cover",
              objectPosition: "center 28%",
              filter: "contrast(1.08) saturate(1.08)",
            }}
          />
        ) : (
          <AbsoluteFill
            style={{
              background: `radial-gradient(ellipse at 68% 36%, ${spec.accentColor}44 0%, #0E1522 50%, #05070B 100%)`,
            }}
          />
        )}

        {cutoutUrl && (
          <Img
            src={cutoutUrl}
            style={{
              position: "absolute",
              bottom: 0,
              height: 675,
              maxWidth: 660,
              objectFit: "contain",
              objectPosition: "bottom center",
              filter: "drop-shadow(0 24px 48px rgba(0,0,0,0.88))",
              maskImage: "linear-gradient(to top, transparent 0%, black 12%, black 100%)",
              WebkitMaskImage: "linear-gradient(to top, transparent 0%, black 12%, black 100%)",
              zIndex: 10,
              ...cutoutStyle,
            }}
          />
        )}

        <AbsoluteFill
          style={{
            background: getScrimBackground(spec.scrimStyle),
            zIndex: 12,
          }}
        />

        <div
          style={{
            position: "absolute",
            zIndex: 20,
            ...posStyle,
          }}
        >
          {spec.placement === "split-top-bottom" ? (
            <>
              <div>
                {lines.slice(0, 1).map((line, i) => (
                  <div
                    key={i}
                    style={{
                      ...typoStyle,
                      fontSize: Math.round(fontSize * 1.04),
                      color: line.highlight ? spec.highlightTextColor : spec.primaryTextColor,
                      textShadow: "0 10px 36px rgba(0,0,0,0.92)",
                    }}
                  >
                    {line.text}
                  </div>
                ))}
              </div>
              <div>
                {lines.slice(1).map((line, i) => (
                  <div
                    key={i}
                    style={{
                      ...typoStyle,
                      fontSize: Math.round(fontSize * 1.08),
                      color: line.highlight ? spec.highlightTextColor : spec.primaryTextColor,
                      textShadow: "0 10px 36px rgba(0,0,0,0.92)",
                    }}
                  >
                    {line.text}
                  </div>
                ))}
              </div>
            </>
          ) : (
            <>
              {spec.subHook && (
                <div
                  style={{
                    fontFamily: INTER_FONT,
                    fontWeight: 700,
                    fontSize: 22,
                    letterSpacing: "0.14em",
                    textTransform: "uppercase",
                    color: spec.highlightTextColor,
                    marginBottom: 10,
                    textShadow: "0 4px 18px rgba(0,0,0,0.92)",
                  }}
                >
                  {spec.subHook}
                </div>
              )}
              {lines.map((line, i) => (
                <div
                  key={i}
                  style={{
                    ...typoStyle,
                    fontSize,
                    color: line.highlight ? spec.highlightTextColor : spec.primaryTextColor,
                    textShadow: "0 10px 40px rgba(0,0,0,0.94), 0 2px 10px rgba(0,0,0,0.7)",
                    marginTop: i > 0 ? 4 : 0,
                  }}
                >
                  {line.text}
                </div>
              ))}
            </>
          )}
        </div>
      </AbsoluteFill>
    );
  }

  // Legacy explicit mood fallback (only if caller explicitly requests an older mood name without designSpec)
  const rawHook = String(displayWord || plaqueTitle || documentaryTitle || "")
    .replace(/#shorts/gi, "")
    .replace(/\s+/g, " ")
    .trim();
  const minimalSize = computeMinimalWordSize(rawHook);

  return (
    <AbsoluteFill style={{ backgroundColor: "#050608", overflow: "hidden" }}>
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
            filter: "contrast(1.08) brightness(0.84)",
          }}
        />
      ) : (
        <AbsoluteFill
          style={{
            background: "radial-gradient(ellipse at 68% 42%, rgba(56, 189, 248, 0.22) 0%, #101926 48%, #050608 100%)",
          }}
        />
      )}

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

      <AbsoluteFill
        style={{
          background:
            mood === "spotlight-stage"
              ? "linear-gradient(180deg, rgba(5,6,8,0.22) 0%, rgba(5,6,8,0.58) 72%, rgba(5,6,8,0.86) 100%)"
              : "radial-gradient(ellipse at 42% 45%, rgba(0,0,0,0.18) 0%, rgba(5,6,8,0.56) 80%, rgba(5,6,8,0.82) 100%)",
          zIndex: 6,
        }}
      />

      <div
        style={{
          position: "absolute",
          left: 68,
          bottom: 72,
          maxWidth: "80%",
          zIndex: 20,
        }}
      >
        {topicLabel && (
          <div
            style={{
              fontFamily: INTER_FONT,
              fontWeight: 600,
              fontSize: 28,
              letterSpacing: "0.08em",
              color: "rgba(255,255,255,0.84)",
              marginBottom: 8,
              textShadow: "0 2px 16px rgba(0,0,0,0.85)",
            }}
          >
            {String(topicLabel).toUpperCase()}
          </div>
        )}
        <div
          style={{
            fontFamily: INTER_FONT,
            fontWeight: 800,
            fontSize: Math.min(128, minimalSize),
            lineHeight: 0.96,
            letterSpacing: "-0.04em",
            color: "#FFFFFF",
            textShadow: "0 8px 34px rgba(0,0,0,0.92)",
          }}
        >
          {rawHook.toUpperCase()}
        </div>
      </div>
    </AbsoluteFill>
  );
};
