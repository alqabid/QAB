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
  shirtColor: "#18181B",
  shirtAccent: "#FACC15",
  build: "athletic",
};

const FALLBACK_TRAITS_B: CartoonCharacterTraits = {
  species: "human",
  skinTone: "#C68642",
  hairStyle: "braids",
  hairColor: "#18181B",
  facialHair: "goatee",
  glasses: "none",
  headphones: false,
  chain: false,
  outfitStyle: "jersey",
  shirtColor: "#FACC15",
  shirtAccent: "#6D28D9",
  build: "athletic",
  jerseyText: "LIVE",
  jerseyNumber: "9",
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

  return (
    <AbsoluteFill style={{ backgroundColor: "#141824", overflow: "hidden" }}>
      {/* Crisp 2D Perspective Background */}
      <AbsoluteFill style={{ transform: "scale(1.04)" }}>
        <CartoonBackground
          frame={12}
          room={room}
          style={cartoonScene.style}
          palette={cartoonScene.roomPalette}
          accentColor={charA?.accentColor || "#FACC15"}
          pulseIntensity={0.3}
        />
      </AbsoluteFill>

      {/* Subtle top & bottom gradient scrim only for poster text legibility */}
      <AbsoluteFill
        style={{
          background:
            "linear-gradient(180deg, rgba(0,0,0,0.45) 0%, rgba(0,0,0,0) 24%, rgba(0,0,0,0) 64%, rgba(0,0,0,0.82) 100%)",
          pointerEvents: "none",
        }}
      />

      {/* Hero Cartoon Character(s) bleeding cleanly past bottom edge */}
      {charA ? (
        <div
          style={{
            position: "absolute",
            left: hasTwo ? "25%" : "52%",
            bottom: hasTwo ? -120 : -180,
            width: hasTwo ? 740 : 980,
            height: hasTwo ? 1295 : 1715,
            transform: "translateX(-50%)",
            filter: "drop-shadow(0 18px 28px rgba(0,0,0,0.45))",
          }}
        >
          <CartoonCharacterRig
            traits={charA.traits || FALLBACK_TRAITS_A}
            style={cartoonScene.style}
            emotion="shocked"
            gesture="hands-up"
            isSpeaking
            audioLevel={0.85}
            frame={10}
            fps={30}
            seedOffset={5}
            facing={hasTwo ? "right" : "left"}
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
            left: "76%",
            bottom: -100,
            width: 760,
            height: 1330,
            transform: "translateX(-50%)",
            filter: "drop-shadow(0 18px 28px rgba(0,0,0,0.45))",
          }}
        >
          <CartoonCharacterRig
            traits={charB.traits || FALLBACK_TRAITS_B}
            style={cartoonScene.style}
            emotion="laughing"
            gesture="peace"
            isSpeaking
            audioLevel={0.8}
            frame={16}
            fps={30}
            seedOffset={41}
            facing="left"
            lookDirection="left"
            accentColor={charB.accentColor || "#38BDF8"}
            uid="thumb-b"
          />
        </div>
      ) : null}

      {/* Top Clean Pill Kicker */}
      <div
        style={{
          position: "absolute",
          top: 92,
          left: 48,
          right: 48,
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
          zIndex: 25,
        }}
      >
        <div
          style={{
            padding: "10px 26px",
            borderRadius: 14,
            backgroundColor: "rgba(12, 14, 18, 0.85)",
            border: "2px solid #FACC15",
            boxShadow: "0 8px 20px rgba(0,0,0,0.45)",
          }}
        >
          <span
            style={{
              fontFamily: "'Montserrat', 'Inter', Arial, sans-serif",
              fontWeight: 900,
              fontSize: 30,
              color: "#FACC15",
              letterSpacing: "0.05em",
              textTransform: "uppercase",
            }}
          >
            {kicker || brandName}
          </span>
        </div>
      </div>

      {/* Bottom Impact Headline */}
      <div
        style={{
          position: "absolute",
          bottom: 130,
          left: 44,
          right: 44,
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "center",
          alignItems: "center",
          gap: "8px 18px",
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
                fontSize: 118,
                lineHeight: 0.96,
                textTransform: "uppercase",
                color: isPop ? "#FACC15" : "#FFFFFF",
                WebkitTextStroke: "18px #11131A",
                paintOrder: "stroke fill",
                filter: "drop-shadow(0 10px 18px rgba(0,0,0,0.85))",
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
          bottom: 54,
          left: 0,
          right: 0,
          textAlign: "center",
          fontFamily: "'Montserrat', 'Inter', sans-serif",
          fontWeight: 800,
          fontSize: 24,
          color: "#E2E8F0",
          letterSpacing: "0.08em",
          zIndex: 30,
        }}
      >
        {brandHandle}
      </div>
    </AbsoluteFill>
  );
};
