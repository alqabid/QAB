import React from "react";
import { AbsoluteFill } from "remotion";
import { loadBrandFonts } from "./fonts";
import { CartoonBackground } from "./cartoon/CartoonBackgrounds";
import { CartoonCharacterRig } from "./cartoon/CartoonCharacterRig";
import { resolveSceneRoom } from "./QabCartoonShort";
import type { CartoonCharacterTraits, CartoonThumbProps } from "./types";

const FALLBACK_TRAITS_A: CartoonCharacterTraits = {
  species: "human",
  skinTone: "#8D5524",
  hairStyle: "cap-backwards",
  hairColor: "#18181B",
  hatColor: "#F8FAFC",
  facialHair: "goatee",
  glasses: "none",
  headphones: false,
  chain: true,
  outfitStyle: "tshirt",
  shirtColor: "#F8FAFC",
  shirtAccent: "#FACC15",
};

const FALLBACK_TRAITS_B: CartoonCharacterTraits = {
  species: "human",
  skinTone: "#C68642",
  hairStyle: "curly-top",
  hairColor: "#18181B",
  facialHair: "none",
  glasses: "none",
  headphones: false,
  chain: false,
  outfitStyle: "jersey",
  shirtColor: "#111827",
  shirtAccent: "#22C55E",
};

export const QabCartoonThumb: React.FC<CartoonThumbProps> = ({
  cartoonScene,
  headline,
  kicker,
  brandName,
  brandHandle,
}) => {
  loadBrandFonts();
  const chars = cartoonScene?.characters || [];
  const charA = chars[0];
  const charB = chars[1];
  const hasTwo = Boolean(charA && charB);
  const room = resolveSceneRoom(cartoonScene);
  const words = String(headline || "WHAT JUST HAPPENED?!")
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  const rays = Array.from({ length: 18 }, (_, i) => i * 20);

  return (
    <AbsoluteFill style={{ backgroundColor: "#090b12", overflow: "hidden" }}>
      {/* Illustrated Cartoon World Background */}
      <AbsoluteFill style={{ transform: "scale(1.06)" }}>
        <CartoonBackground
          frame={12}
          room={room}
          style={cartoonScene.style}
          palette={cartoonScene.roomPalette}
          accentColor={charA?.accentColor || "#FACC15"}
          pulseIntensity={0.8}
        />
      </AbsoluteFill>

      {/* Comic sunburst glow behind character(s) */}
      <svg
        viewBox="0 0 1080 1920"
        style={{ position: "absolute", inset: 0, width: "100%", height: "100%", opacity: 0.25, pointerEvents: "none" }}
      >
        {rays.map((deg) => (
          <polygon
            key={deg}
            points="540,940 480,-120 600,-120"
            fill="#FACC15"
            transform={`rotate(${deg} 540 940)`}
          />
        ))}
      </svg>

      {/* Dramatic vignette for poster readability */}
      <AbsoluteFill
        style={{
          background:
            "linear-gradient(180deg, rgba(0,0,0,0.78) 0%, rgba(0,0,0,0.08) 28%, rgba(0,0,0,0.12) 60%, rgba(0,0,0,0.88) 100%)",
          pointerEvents: "none",
        }}
      />

      {/* Hero Cartoon Character(s) */}
      {charA ? (
        <div
          style={{
            position: "absolute",
            left: hasTwo ? "30%" : "50%",
            bottom: 340,
            width: hasTwo ? 620 : 880,
            height: hasTwo ? 760 : 1080,
            transform: "translateX(-50%)",
            filter: `drop-shadow(0 26px 46px rgba(0,0,0,0.75)) drop-shadow(0 0 32px ${
              charA.accentColor || "#FACC15"
            }55)`,
          }}
        >
          <CartoonCharacterRig
            traits={charA.traits || FALLBACK_TRAITS_A}
            style={cartoonScene.style}
            emotion="shocked"
            gesture="hands-up"
            isSpeaking
            audioLevel={0.95}
            frame={10}
            fps={30}
            seedOffset={5}
            lookDirection={hasTwo ? "right" : "camera"}
            accentColor={charA.accentColor || "#FACC15"}
            uid="thumb-a"
          />
        </div>
      ) : null}

      {hasTwo && charB ? (
        <div
          style={{
            position: "absolute",
            left: "72%",
            bottom: 340,
            width: 600,
            height: 740,
            transform: "translateX(-50%)",
            filter: `drop-shadow(0 26px 46px rgba(0,0,0,0.75)) drop-shadow(0 0 32px ${
              charB.accentColor || "#38BDF8"
            }55)`,
          }}
        >
          <CartoonCharacterRig
            traits={charB.traits || FALLBACK_TRAITS_B}
            style={cartoonScene.style}
            emotion="laughing"
            gesture="point"
            isSpeaking
            audioLevel={0.85}
            frame={16}
            fps={30}
            seedOffset={41}
            lookDirection="left"
            accentColor={charB.accentColor || "#38BDF8"}
            uid="thumb-b"
          />
        </div>
      ) : null}

      {/* Top Brand Kicker Badge */}
      <div
        style={{
          position: "absolute",
          top: 96,
          left: 48,
          right: 48,
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
          gap: 14,
          zIndex: 25,
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 12,
            padding: "10px 26px",
            borderRadius: 999,
            background: "linear-gradient(135deg, #FACC15 0%, #F97316 100%)",
            border: "5px solid #000000",
            boxShadow: "0 10px 26px rgba(0,0,0,0.65)",
          }}
        >
          <span
            style={{
              fontFamily: "'Archivo Black', 'Montserrat', sans-serif",
              fontWeight: 900,
              fontSize: 30,
              color: "#111111",
              letterSpacing: "0.04em",
              textTransform: "uppercase",
            }}
          >
            ★ {kicker || brandName}
          </span>
        </div>
      </div>

      {/* Bottom Impact Headline */}
      <div
        style={{
          position: "absolute",
          bottom: 145,
          left: 44,
          right: 44,
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "center",
          alignItems: "center",
          gap: "8px 20px",
          zIndex: 30,
        }}
      >
        {words.map((w, idx) => {
          const isPop = idx === 1 || idx === words.length - 1;
          return (
            <span
              key={idx}
              style={{
                fontFamily: "'Anton', 'Archivo Black', Impact, sans-serif",
                fontSize: 128,
                lineHeight: 0.96,
                textTransform: "uppercase",
                color: isPop ? "#FFE600" : "#FFFFFF",
                WebkitTextStroke: "24px #000000",
                paintOrder: "stroke fill",
                filter: "drop-shadow(0 12px 24px rgba(0,0,0,0.9))",
              }}
            >
              {w}
            </span>
          );
        })}
      </div>

      {/* Subtle footer handle */}
      <div
        style={{
          position: "absolute",
          bottom: 58,
          left: 0,
          right: 0,
          textAlign: "center",
          fontFamily: "'Archivo Black', 'Montserrat', sans-serif",
          fontSize: 26,
          color: "#E2E8F0",
          letterSpacing: "0.08em",
          WebkitTextStroke: "7px #000000",
          paintOrder: "stroke fill",
          zIndex: 30,
        }}
      >
        {brandHandle}
      </div>
    </AbsoluteFill>
  );
};
