import React from "react";
import type {
  CartoonArtStyle,
  CartoonCharacterTraits,
  CartoonEmotion,
  CartoonGesture,
  PhonemeMouthCode,
} from "../types";

export interface CartoonCharacterRigProps {
  traits: CartoonCharacterTraits;
  style: CartoonArtStyle;
  emotion: CartoonEmotion;
  gesture: CartoonGesture;
  isSpeaking: boolean;
  audioLevel: number;
  phonemeMouth?: PhonemeMouthCode;
  frame: number;
  fps: number;
  seedOffset: number;
  lookDirection: "left" | "right" | "camera";
  accentColor: string;
  scale?: number;
  uid?: string;
}

type NormStyle = "saturday-2d" | "south-park" | "anime-2d" | "comic-book" | "chibi-pop";

function normalizeRigStyle(style: CartoonArtStyle): {
  mode: NormStyle;
  extraVolume: boolean;
} {
  switch (style) {
    case "pixar-3d":
      return { mode: "saturday-2d", extraVolume: true };
    case "spiderverse-3d":
    case "comic-book":
      return { mode: "comic-book", extraVolume: false };
    case "clay-3d":
    case "south-park":
      return { mode: "south-park", extraVolume: false };
    case "anime-3d":
    case "anime-2d":
    case "neural-anime":
      return { mode: "anime-2d", extraVolume: style === "neural-anime" };
    case "vinyl-toy-3d":
    case "chibi-pop":
      return { mode: "chibi-pop", extraVolume: true };
    case "saturday-2d":
    default:
      return { mode: "saturday-2d", extraVolume: false };
  }
}

function shadeHex(hex: string, factor: number): string {
  const clean = String(hex || "#8D5524").replace("#", "");
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return hex;
  const r = Math.min(255, Math.max(0, Math.round(parseInt(clean.slice(0, 2), 16) * factor)));
  const g = Math.min(255, Math.max(0, Math.round(parseInt(clean.slice(2, 4), 16) * factor)));
  const b = Math.min(255, Math.max(0, Math.round(parseInt(clean.slice(4, 6), 16) * factor)));
  return `#${r.toString(16).padStart(2, "0")}${g.toString(16).padStart(2, "0")}${b
    .toString(16)
    .padStart(2, "0")}`;
}

const ANIMAL_COLORS: Record<string, { fur: string; muzzle: string; innerEar: string; nose: string }> = {
  fox: { fur: "#EA580C", muzzle: "#FFEDD5", innerEar: "#FDBA74", nose: "#111827" },
  bulldog: { fur: "#A16207", muzzle: "#FDE68A", innerEar: "#78350F", nose: "#111827" },
  cat: { fur: "#475569", muzzle: "#E2E8F0", innerEar: "#F472B6", nose: "#FB7185" },
  bear: { fur: "#78350F", muzzle: "#D6B08C", innerEar: "#92400E", nose: "#111827" },
  panda: { fur: "#F8FAFC", muzzle: "#FFFFFF", innerEar: "#111827", nose: "#111827" },
  alien: { fur: "#22C55E", muzzle: "#4ADE80", innerEar: "#15803D", nose: "#14532D" },
  robot: { fur: "#94A3B8", muzzle: "#CBD5E1", innerEar: "#38BDF8", nose: "#0284C7" },
};

export const CartoonCharacterRig: React.FC<CartoonCharacterRigProps> = ({
  traits,
  style,
  emotion,
  gesture,
  isSpeaking,
  audioLevel,
  phonemeMouth,
  frame,
  seedOffset,
  lookDirection,
  accentColor,
  scale = 1,
  uid = "rig",
}) => {
  const { mode, extraVolume } = normalizeRigStyle(style);
  const idPrefix = `${uid}-${seedOffset}`;
  const ink = "#11131A";
  const inkW = mode === "comic-book" ? 6.5 : mode === "south-park" ? 4.5 : 5.5;

  const isAnimal = traits.species !== "human";
  const speciesColors = ANIMAL_COLORS[traits.species];
  const baseSkin = isAnimal ? speciesColors?.fur || "#EA580C" : traits.skinTone || "#8D5524";
  const darkSkin = shadeHex(baseSkin, 0.78);
  const brightSkin = shadeHex(baseSkin, 1.15);
  const shirtDark = shadeHex(traits.shirtColor || "#F8FAFC", 0.78);

  // Live mouth cadence & audio responsiveness
  const speakPhase = isSpeaking
    ? Math.abs(Math.sin(frame * 0.72 + seedOffset) * 0.55 + Math.cos(frame * 1.18) * 0.45)
    : 0;
  const mouthDrive = isSpeaking ? Math.min(1, Math.max(0.18, audioLevel * 0.8 + speakPhase * 0.55)) : 0;

  // Periodic natural blink (~every 96 frames), suppressed during wide-eyed shock
  const blinkCycle = (frame + seedOffset * 23) % 96;
  const isBlinking =
    emotion !== "shocked" &&
    emotion !== "screaming" &&
    emotion !== "laughing" &&
    (blinkCycle === 0 || blinkCycle === 1 || blinkCycle === 2);

  // Subtle head bob & jaw bounce synced to speech
  const talkBob = isSpeaking ? Math.sin(frame * 0.55 + seedOffset) * (2.5 + audioLevel * 5) : Math.sin(frame * 0.08 + seedOffset) * 2;
  const jawDropPx =
    mode === "south-park" && (isSpeaking || (phonemeMouth && phonemeMouth !== "X" && phonemeMouth !== "A"))
      ? phonemeMouth === "D" || phonemeMouth === "E"
        ? 16
        : phonemeMouth === "C" || phonemeMouth === "G"
          ? 11
          : mouthDrive * 15
      : 0;
  const headScale = mode === "chibi-pop" ? 1.2 : mode === "south-park" ? 1.06 : 1.0;
  const pupilXOffset = lookDirection === "left" ? -6.5 : lookDirection === "right" ? 6.5 : 0;

  const renderTorsoAndOutfit = () => {
    const sc = traits.shirtColor || "#F8FAFC";
    const ac = traits.shirtAccent || accentColor || "#FACC15";
    const oStyle = traits.outfitStyle || "tshirt";

    return (
      <g>
        {/* Neck */}
        <rect
          x="216"
          y="330"
          width="68"
          height="68"
          rx="18"
          fill={darkSkin}
          stroke={ink}
          strokeWidth={inkW}
        />

        {/* Shoulders / Torso Silhouette */}
        <path
          d="M 108 585 Q 112 418 164 388 Q 250 368 336 388 Q 388 418 392 585 Z"
          fill={`url(#${idPrefix}-shirt)`}
          stroke={ink}
          strokeWidth={inkW}
          strokeLinejoin="round"
        />

        {/* Outfit-specific details */}
        {oStyle === "jersey" ? (
          <g>
            {/* V-neck / collar trim */}
            <path
              d="M 192 382 Q 250 442 308 382"
              fill="none"
              stroke={ac}
              strokeWidth="15"
              strokeLinecap="round"
            />
            <path
              d="M 192 382 Q 250 442 308 382"
              fill="none"
              stroke={ink}
              strokeWidth="4"
              strokeLinecap="round"
            />
            {/* Sleeve stripes */}
            <path d="M 132 428 L 160 444" stroke={ac} strokeWidth="14" strokeLinecap="round" />
            <path d="M 368 428 L 340 444" stroke={ac} strokeWidth="14" strokeLinecap="round" />
            {/* Chest crest */}
            <circle cx="294" cy="466" r="17" fill={ac} stroke={ink} strokeWidth="3.5" />
            <rect x="208" y="452" width="44" height="12" rx="6" fill={ac} opacity="0.9" />
          </g>
        ) : null}

        {oStyle === "hoodie" || traits.hairStyle === "hoodie-up" ? (
          <g>
            <path
              d="M 176 386 Q 250 430 324 386 Q 312 362 250 362 Q 188 362 176 386 Z"
              fill={shirtDark}
              stroke={ink}
              strokeWidth={inkW}
            />
            {/* Drawstrings */}
            <line x1="226" y1="406" x2="222" y2="478" stroke={ac} strokeWidth="7" strokeLinecap="round" />
            <line x1="274" y1="406" x2="278" y2="478" stroke={ac} strokeWidth="7" strokeLinecap="round" />
            {/* Front pocket seam */}
            <path d="M 175 568 L 195 512 L 305 512 L 325 568" fill="none" stroke={ink} strokeWidth="4" opacity="0.45" />
          </g>
        ) : null}

        {oStyle === "jacket" ? (
          <g>
            {/* Open inner tee */}
            <polygon points="212,382 288,382 268,585 232,585" fill={ac} stroke={ink} strokeWidth="4" />
            <line x1="212" y1="382" x2="228" y2="585" stroke={ink} strokeWidth={inkW} />
            <line x1="288" y1="382" x2="272" y2="585" stroke={ink} strokeWidth={inkW} />
          </g>
        ) : null}

        {oStyle === "tracksuit" ? (
          <g>
            <path d="M 142 406 L 164 585" stroke={ac} strokeWidth="14" />
            <path d="M 358 406 L 336 585" stroke={ac} strokeWidth="14" />
            <line x1="250" y1="386" x2="250" y2="585" stroke={ink} strokeWidth="4" />
          </g>
        ) : null}

        {oStyle === "tshirt" ? (
          <g>
            <path
              d="M 198 380 Q 250 420 302 380"
              fill="none"
              stroke={ink}
              strokeWidth={inkW}
              strokeLinecap="round"
            />
            <rect
              x="212"
              y="450"
              width="76"
              height="36"
              rx="10"
              fill={ac}
              stroke={ink}
              strokeWidth="4"
              opacity="0.92"
            />
          </g>
        ) : null}

        {/* Bling Gold/Chrome Chain Necklace */}
        {traits.chain ? (
          <g>
            <path
              d="M 196 382 Q 250 452 304 382"
              fill="none"
              stroke="#FACC15"
              strokeWidth="11"
              strokeLinecap="round"
            />
            <path
              d="M 196 382 Q 250 452 304 382"
              fill="none"
              stroke="#FEF08A"
              strokeWidth="4"
              strokeDasharray="10 8"
              strokeLinecap="round"
            />
            <polygon
              points="250,432 265,450 250,468 235,450"
              fill="#FACC15"
              stroke={ink}
              strokeWidth="3.5"
            />
          </g>
        ) : null}
      </g>
    );
  };

  const renderAnimatedArms = () => {
    const waveOffset = Math.sin(frame * 0.42 + seedOffset) * 16;
    const talkHandL = isSpeaking ? Math.sin(frame * 0.52) * (10 + audioLevel * 20) : Math.sin(frame * 0.1) * 4;
    const talkHandR = isSpeaking ? Math.cos(frame * 0.58) * (12 + audioLevel * 24) : Math.cos(frame * 0.1) * 4;
    const sleeveColor = traits.shirtColor || "#F8FAFC";

    const drawArm = (d: string) => (
      <g>
        <path d={d} fill="none" stroke={ink} strokeWidth={34 + inkW * 2} strokeLinecap="round" strokeLinejoin="round" />
        <path d={d} fill="none" stroke={sleeveColor} strokeWidth="34" strokeLinecap="round" strokeLinejoin="round" />
      </g>
    );

    if (gesture === "hands-up") {
      return (
        <g>
          {drawArm("M 134 426 Q 76 376 74 285")}
          <circle cx="74" cy="272" r="28" fill={baseSkin} stroke={ink} strokeWidth={inkW} />
          {drawArm("M 366 426 Q 424 376 426 285")}
          <circle cx="426" cy="272" r="28" fill={baseSkin} stroke={ink} strokeWidth={inkW} />
        </g>
      );
    }

    if (gesture === "point") {
      return (
        <g>
          {drawArm("M 130 436 Q 94 505 118 552")}
          <circle cx="118" cy="558" r="24" fill={baseSkin} stroke={ink} strokeWidth={inkW} />
          <g transform={`translate(0, ${talkHandR * 0.35})`}>
            {drawArm("M 365 432 Q 435 420 468 380")}
            <circle cx="466" cy="378" r="24" fill={baseSkin} stroke={ink} strokeWidth={inkW} />
            <rect x="462" y="366" width="34" height="14" rx="7" fill={baseSkin} stroke={ink} strokeWidth="4" />
          </g>
        </g>
      );
    }

    if (gesture === "facepalm") {
      return (
        <g>
          {drawArm("M 130 436 Q 94 505 118 552")}
          <circle cx="118" cy="558" r="24" fill={baseSkin} stroke={ink} strokeWidth={inkW} />
          {drawArm("M 366 432 Q 405 345 288 232")}
          <ellipse cx="282" cy="222" rx="28" ry="24" fill={baseSkin} stroke={ink} strokeWidth={inkW} />
        </g>
      );
    }

    if (gesture === "laugh-clutch") {
      const clutchBounce = Math.sin(frame * 0.7) * 9;
      return (
        <g transform={`translate(0, ${clutchBounce.toFixed(1)})`}>
          {drawArm("M 130 432 Q 124 496 205 505")}
          <circle cx="212" cy="505" r="25" fill={baseSkin} stroke={ink} strokeWidth={inkW} />
          {drawArm("M 370 432 Q 376 496 295 505")}
          <circle cx="288" cy="505" r="25" fill={baseSkin} stroke={ink} strokeWidth={inkW} />
        </g>
      );
    }

    if (gesture === "wave") {
      return (
        <g>
          {drawArm("M 130 436 Q 94 505 118 552")}
          <circle cx="118" cy="558" r="24" fill={baseSkin} stroke={ink} strokeWidth={inkW} />
          <g transform={`rotate(${(waveOffset * 0.7).toFixed(1)} 365 432)`}>
            {drawArm("M 366 432 Q 430 375 432 292")}
            <circle cx="432" cy="280" r="27" fill={baseSkin} stroke={ink} strokeWidth={inkW} />
          </g>
        </g>
      );
    }

    if (gesture === "mic") {
      return (
        <g>
          {drawArm("M 130 436 Q 94 505 118 552")}
          <circle cx="118" cy="558" r="24" fill={baseSkin} stroke={ink} strokeWidth={inkW} />
          {drawArm("M 366 432 Q 380 465 305 365")}
          <rect x="288" y="316" width="14" height="58" rx="6" fill="#334155" stroke={ink} strokeWidth="4" />
          <circle cx="295" cy="306" r="18" fill="#94A3B8" stroke={ink} strokeWidth="4" />
          <circle cx="305" cy="365" r="23" fill={baseSkin} stroke={ink} strokeWidth={inkW} />
        </g>
      );
    }

    // Default expressive animated idle/talking hands
    return (
      <g>
        {drawArm(`M 132 434 Q 82 475 ${136 + talkHandL * 0.4} ${498 + talkHandL * 0.6}`)}
        <circle
          cx={136 + talkHandL * 0.4}
          cy={498 + talkHandL * 0.6}
          r="24"
          fill={baseSkin}
          stroke={ink}
          strokeWidth={inkW}
        />
        {drawArm(`M 368 434 Q 418 475 ${364 + talkHandR * 0.4} ${498 + talkHandR * 0.6}`)}
        <circle
          cx={364 + talkHandR * 0.4}
          cy={498 + talkHandR * 0.6}
          r="24"
          fill={baseSkin}
          stroke={ink}
          strokeWidth={inkW}
        />
      </g>
    );
  };

  const renderHairAndHat = () => {
    const hc = traits.hairColor || "#18181B";
    const hatC = traits.hatColor || traits.shirtAccent || "#FACC15";
    const hStyle = traits.hairStyle || "curly-top";

    if (hStyle === "cap-backwards") {
      return (
        <g>
          {/* Side hair peek */}
          <path d="M 145 190 Q 152 145 174 148 L 172 204 Z" fill={hc} stroke={ink} strokeWidth="4" />
          <path d="M 355 190 Q 348 145 326 148 L 328 204 Z" fill={hc} stroke={ink} strokeWidth="4" />
          {/* Backwards brim */}
          <path d="M 326 150 Q 408 158 416 184 Q 375 195 326 184 Z" fill={shadeHex(hatC, 0.85)} stroke={ink} strokeWidth={inkW} />
          {/* Dome crown with open arch above forehead */}
          <path
            d="M 148 176 Q 152 80 250 78 Q 348 80 352 176 L 296 176 Q 250 144 204 176 Z"
            fill={hatC}
            stroke={ink}
            strokeWidth={inkW}
            strokeLinejoin="round"
          />
          <rect x="218" y="160" width="64" height="14" rx="7" fill={shadeHex(hatC, 0.72)} stroke={ink} strokeWidth="3.5" />
        </g>
      );
    }

    if (hStyle === "cap-forwards") {
      return (
        <g>
          <path d="M 148 184 Q 152 82 250 80 Q 348 82 352 184 Z" fill={hatC} stroke={ink} strokeWidth={inkW} />
          {/* Curved front visor */}
          <path d="M 142 182 Q 250 156 362 182 Q 332 204 250 198 Q 168 204 142 182 Z" fill={shadeHex(hatC, 0.82)} stroke={ink} strokeWidth={inkW} />
          <circle cx="250" cy="134" r="14" fill="#FFFFFF" stroke={ink} strokeWidth="3.5" opacity="0.9" />
        </g>
      );
    }

    if (hStyle === "beanie") {
      return (
        <g>
          <path d="M 145 186 Q 152 72 250 66 Q 348 72 355 186 Z" fill={hatC} stroke={ink} strokeWidth={inkW} />
          <rect x="138" y="160" width="224" height="34" rx="14" fill={shadeHex(hatC, 0.84)} stroke={ink} strokeWidth={inkW} />
          <circle cx="250" cy="64" r="18" fill={shadeHex(hatC, 1.1)} stroke={ink} strokeWidth="4" />
        </g>
      );
    }

    if (hStyle === "hoodie-up") {
      return (
        <path
          d="M 128 345 Q 110 185 150 105 Q 250 54 350 105 Q 390 185 372 345 L 334 345 Q 345 200 326 140 Q 250 108 174 140 Q 155 200 166 345 Z"
          fill={traits.shirtColor || "#334155"}
          stroke={ink}
          strokeWidth={inkW}
        />
      );
    }

    if (hStyle === "dreads" || hStyle === "braids") {
      // Side hanging locks + short swept crown strands so eyes and brows stay 100% clear
      const sideLocks = [-108, -94, 74, 88];
      const topLocks = [-70, -44, -18, 10, 36, 62];
      return (
        <g>
          {sideLocks.map((dx, i) => (
            <rect
              key={`sl-${i}`}
              x={240 + dx}
              y={114 + (i % 2) * 8}
              width="19"
              height={hStyle === "braids" ? "118" : "130"}
              rx="9.5"
              fill={hc}
              stroke={ink}
              strokeWidth="4"
              transform={`rotate(${dx < 0 ? 12 : -12} ${250 + dx} 125)`}
            />
          ))}
          {topLocks.map((dx, i) => (
            <rect
              key={`tl-${i}`}
              x={241 + dx}
              y={74 + (i % 2) * 6}
              width="20"
              height={hStyle === "braids" ? "76" : "82"}
              rx="10"
              fill={hc}
              stroke={ink}
              strokeWidth="4"
              transform={`rotate(${dx * 0.16} ${250 + dx} 100)`}
            />
          ))}
          <path d="M 156 154 Q 250 86 344 154" fill={hc} stroke={ink} strokeWidth={inkW} />
        </g>
      );
    }

    if (hStyle === "afro") {
      return (
        <g>
          <circle cx="176" cy="144" r="46" fill={hc} stroke={ink} strokeWidth={inkW} />
          <circle cx="324" cy="144" r="46" fill={hc} stroke={ink} strokeWidth={inkW} />
          <circle cx="215" cy="108" r="52" fill={hc} stroke={ink} strokeWidth={inkW} />
          <circle cx="285" cy="108" r="52" fill={hc} stroke={ink} strokeWidth={inkW} />
          <circle cx="250" cy="96" r="56" fill={hc} stroke={ink} strokeWidth={inkW} />
        </g>
      );
    }

    if (hStyle === "spiky") {
      return (
        <path
          d="M 148 188 L 136 128 L 182 138 L 194 74 L 242 114 L 274 62 L 302 118 L 352 88 L 340 144 L 368 148 L 348 192 Q 250 140 148 188 Z"
          fill={hc}
          stroke={ink}
          strokeWidth={inkW}
          strokeLinejoin="round"
        />
      );
    }

    if (hStyle === "buzz") {
      return (
        <path
          d="M 154 188 Q 158 104 250 100 Q 342 104 346 188 Q 305 144 250 144 Q 195 144 154 188 Z"
          fill={hc}
          stroke={ink}
          strokeWidth="4"
        />
      );
    }

    // Default lush curly-top / wavy taper
    return (
      <g>
        <path
          d="M 148 196 Q 144 102 250 92 Q 356 102 352 196 Q 312 152 250 152 Q 188 152 148 196 Z"
          fill={hc}
          stroke={ink}
          strokeWidth={inkW}
        />
        {hStyle === "curly-top"
          ? [-64, -32, 0, 32, 64].map((dx, i) => (
              <circle
                key={i}
                cx={250 + dx}
                cy={122 - (i % 2) * 14}
                r="30"
                fill={hc}
                stroke={ink}
                strokeWidth="4"
              />
            ))
          : null}
      </g>
    );
  };

  const renderFacialHair = () => {
    const fc = traits.hairColor || "#18181B";
    if (traits.facialHair === "beard") {
      return (
        <path
          d="M 158 265 Q 162 355 250 364 Q 338 355 342 265 L 324 272 Q 312 325 250 328 Q 188 325 176 272 Z"
          fill={fc}
          stroke={ink}
          strokeWidth="4"
        />
      );
    }
    if (traits.facialHair === "goatee") {
      return (
        <path
          d="M 222 332 Q 250 356 278 332 L 268 352 Q 250 362 232 352 Z"
          fill={fc}
          stroke={ink}
          strokeWidth="3"
        />
      );
    }
    if (traits.facialHair === "mustache") {
      return (
        <path
          d="M 206 286 Q 230 270 250 282 Q 270 270 294 286 Q 270 292 250 288 Q 230 292 206 286 Z"
          fill={fc}
          stroke={ink}
          strokeWidth="3"
        />
      );
    }
    return null;
  };

  const renderEyesAndBrows = () => {
    const leftCx = 208;
    const rightCx = 292;
    const eyeY = 232;
    const eyeW = mode === "anime-2d" ? 26 : 22;
    const eyeH = emotion === "shocked" || emotion === "screaming" ? 29 : mode === "anime-2d" ? 27 : 23;

    // Eyebrow shapes per emotion
    let browL = `M ${leftCx - 24} ${eyeY - 34} Q ${leftCx} ${eyeY - 42} ${leftCx + 22} ${eyeY - 32}`;
    let browR = `M ${rightCx - 22} ${eyeY - 32} Q ${rightCx} ${eyeY - 42} ${rightCx + 24} ${eyeY - 34}`;
    if (emotion === "shocked" || emotion === "screaming") {
      browL = `M ${leftCx - 24} ${eyeY - 44} Q ${leftCx} ${eyeY - 58} ${leftCx + 20} ${eyeY - 42}`;
      browR = `M ${rightCx - 20} ${eyeY - 42} Q ${rightCx} ${eyeY - 58} ${rightCx + 24} ${eyeY - 44}`;
    } else if (emotion === "angry") {
      browL = `M ${leftCx - 24} ${eyeY - 40} L ${leftCx + 24} ${eyeY - 22}`;
      browR = `M ${rightCx + 24} ${eyeY - 40} L ${rightCx - 24} ${eyeY - 22}`;
    } else if (emotion === "smug") {
      browL = `M ${leftCx - 24} ${eyeY - 30} L ${leftCx + 22} ${eyeY - 30}`;
      browR = `M ${rightCx - 22} ${eyeY - 38} Q ${rightCx} ${eyeY - 50} ${rightCx + 24} ${eyeY - 34}`;
    } else if (emotion === "deadpan") {
      browL = `M ${leftCx - 24} ${eyeY - 26} L ${leftCx + 22} ${eyeY - 26}`;
      browR = `M ${rightCx - 22} ${eyeY - 26} L ${rightCx + 24} ${eyeY - 26}`;
    }

    return (
      <g>
        {/* Eyebrows */}
        <path d={browL} fill="none" stroke={traits.hairColor || ink} strokeWidth="9" strokeLinecap="round" />
        <path d={browR} fill="none" stroke={traits.hairColor || ink} strokeWidth="9" strokeLinecap="round" />

        {emotion === "laughing" ? (
          // Happy squinting laugh arcs ^ ^
          <g>
            <path
              d={`M ${leftCx - 22} ${eyeY + 4} Q ${leftCx} ${eyeY - 18} ${leftCx + 22} ${eyeY + 4}`}
              fill="none"
              stroke={ink}
              strokeWidth="7"
              strokeLinecap="round"
            />
            <path
              d={`M ${rightCx - 22} ${eyeY + 4} Q ${rightCx} ${eyeY - 18} ${rightCx + 22} ${eyeY + 4}`}
              fill="none"
              stroke={ink}
              strokeWidth="7"
              strokeLinecap="round"
            />
          </g>
        ) : isBlinking ? (
          // Closed natural blink lines
          <g>
            <path d={`M ${leftCx - 20} ${eyeY} Q ${leftCx} ${eyeY + 6} ${leftCx + 20} ${eyeY}`} fill="none" stroke={ink} strokeWidth="6" strokeLinecap="round" />
            <path d={`M ${rightCx - 20} ${eyeY} Q ${rightCx} ${eyeY + 6} ${rightCx + 20} ${eyeY}`} fill="none" stroke={ink} strokeWidth="6" strokeLinecap="round" />
          </g>
        ) : (
          // Wide expressive cartoon eyes + live tracking pupils
          <g>
            <ellipse cx={leftCx} cy={eyeY} rx={eyeW} ry={eyeH} fill="#FFFFFF" stroke={ink} strokeWidth="4.5" />
            <ellipse cx={rightCx} cy={eyeY} rx={eyeW} ry={eyeH} fill="#FFFFFF" stroke={ink} strokeWidth="4.5" />

            {/* Robot cyan eyes or standard ink pupils */}
            <circle
              cx={leftCx + pupilXOffset}
              cy={eyeY}
              r={emotion === "shocked" ? 8 : 11}
              fill={traits.species === "robot" ? "#38BDF8" : ink}
            />
            <circle
              cx={rightCx + pupilXOffset}
              cy={eyeY}
              r={emotion === "shocked" ? 8 : 11}
              fill={traits.species === "robot" ? "#38BDF8" : ink}
            />

            {/* Specular eye catchlights */}
            <circle cx={leftCx + pupilXOffset - 4} cy={eyeY - 5} r="4" fill="#FFFFFF" />
            <circle cx={rightCx + pupilXOffset - 4} cy={eyeY - 5} r="4" fill="#FFFFFF" />
            {mode === "anime-2d" ? (
              <>
                <circle cx={leftCx + pupilXOffset + 4} cy={eyeY + 4} r="2.2" fill="#FFFFFF" />
                <circle cx={rightCx + pupilXOffset + 4} cy={eyeY + 4} r="2.2" fill="#FFFFFF" />
              </>
            ) : null}

            {/* Deadpan heavy half-eyelids */}
            {emotion === "deadpan" ? (
              <g>
                <rect x={leftCx - eyeW - 2} y={eyeY - eyeH - 2} width={eyeW * 2 + 4} height={eyeH} fill={baseSkin} stroke={ink} strokeWidth="4" />
                <rect x={rightCx - eyeW - 2} y={eyeY - eyeH - 2} width={eyeW * 2 + 4} height={eyeH} fill={baseSkin} stroke={ink} strokeWidth="4" />
              </g>
            ) : null}
          </g>
        )}

        {/* Glasses / Sunglasses */}
        {traits.glasses === "glasses" ? (
          <g>
            <rect x={leftCx - 30} y={eyeY - 22} width="60" height="44" rx="10" fill="rgba(255,255,255,0.16)" stroke={ink} strokeWidth="5.5" />
            <rect x={rightCx - 30} y={eyeY - 22} width="60" height="44" rx="10" fill="rgba(255,255,255,0.16)" stroke={ink} strokeWidth="5.5" />
            <line x1={leftCx + 30} y1={eyeY - 4} x2={rightCx - 30} y2={eyeY - 4} stroke={ink} strokeWidth="5.5" />
          </g>
        ) : null}
        {traits.glasses === "shades" ? (
          <g>
            <rect x={leftCx - 32} y={eyeY - 20} width="64" height="40" rx="12" fill="#0F172A" stroke={ink} strokeWidth="5" />
            <rect x={rightCx - 32} y={eyeY - 20} width="64" height="40" rx="12" fill="#0F172A" stroke={ink} strokeWidth="5" />
            <line x1={leftCx + 32} y1={eyeY - 4} x2={rightCx - 32} y2={eyeY - 4} stroke={ink} strokeWidth="6" />
            <line x1={leftCx - 20} y1={eyeY - 12} x2={leftCx - 4} y2={eyeY + 8} stroke="#FFFFFF" strokeWidth="4" opacity="0.55" />
            <line x1={rightCx - 20} y1={eyeY - 12} x2={rightCx - 4} y2={eyeY + 8} stroke="#FFFFFF" strokeWidth="4" opacity="0.55" />
          </g>
        ) : null}
      </g>
    );
  };

  const renderMouth = () => {
    const mx = 250;
    const my = 306;

    // 1. Frame-accurate Rhubarb Lip Sync Preston Blair phoneme mouth shapes (when active & not screaming)
    if (
      phonemeMouth &&
      isSpeaking &&
      emotion !== "shocked" &&
      emotion !== "screaming" &&
      !(emotion === "laughing" && mouthDrive > 0.72)
    ) {
      if (phonemeMouth === "A") {
        // Pressed closed lips (P, B, M)
        return (
          <path
            d={`M ${mx - 22} ${my + 1} Q ${mx} ${my + 5} ${mx + 22} ${my + 1}`}
            fill="none"
            stroke={ink}
            strokeWidth="6"
            strokeLinecap="round"
          />
        );
      }
      if (phonemeMouth === "B") {
        // Slightly open clenched teeth (K, S, T, D, EE)
        return (
          <g>
            <rect x={mx - 24} y={my - 4} width="48" height="14" rx="6" fill="#FFFFFF" stroke={ink} strokeWidth="4" />
            <line x1={mx - 20} y1={my + 3} x2={mx + 20} y2={my + 3} stroke={ink} strokeWidth="2.5" opacity="0.55" />
          </g>
        );
      }
      if (phonemeMouth === "C") {
        // Medium open mouth (EH, AE)
        return (
          <g>
            <path
              d={`M ${mx - 26} ${my - 4} Q ${mx} ${my + 26} ${mx + 26} ${my - 4} Z`}
              fill="#450A0A"
              stroke={ink}
              strokeWidth="4.5"
              strokeLinejoin="round"
            />
            <rect x={mx - 18} y={my - 3} width="36" height="6" rx="2" fill="#FFFFFF" />
            <ellipse cx={mx} cy={my + 9} rx="12" ry="5" fill="#FB7185" />
          </g>
        );
      }
      if (phonemeMouth === "D") {
        // Wide open mouth (AA, AH, loud exclamation)
        return (
          <g>
            <path
              d={`M ${mx - 33} ${my - 7} Q ${mx} ${my + 42} ${mx + 33} ${my - 7} Z`}
              fill="#450A0A"
              stroke={ink}
              strokeWidth="4.5"
              strokeLinejoin="round"
            />
            <rect x={mx - 22} y={my - 6} width="44" height="8" rx="3" fill="#FFFFFF" />
            <ellipse cx={mx} cy={my + 16} rx="15" ry="7" fill="#FB7185" />
          </g>
        );
      }
      if (phonemeMouth === "E") {
        // Rounded vowel mouth (AO, ER, OH)
        return (
          <ellipse cx={mx} cy={my + 4} rx="17" ry="15" fill="#450A0A" stroke={ink} strokeWidth="4.5" />
        );
      }
      if (phonemeMouth === "F") {
        // Upper teeth tucked on lower lip (F, V)
        return (
          <g>
            <rect x={mx - 22} y={my - 4} width="44" height="10" rx="4" fill="#FFFFFF" stroke={ink} strokeWidth="4" />
            <path d={`M ${mx - 18} ${my + 7} Q ${mx} ${my + 12} ${mx + 18} ${my + 7}`} fill="none" stroke={ink} strokeWidth="4" strokeLinecap="round" />
          </g>
        );
      }
      if (phonemeMouth === "G") {
        // Open mouth with raised tongue (L)
        return (
          <g>
            <ellipse cx={mx} cy={my + 4} rx="22" ry="15" fill="#450A0A" stroke={ink} strokeWidth="4.5" />
            <path d={`M ${mx - 14} ${my + 12} Q ${mx} ${my - 4} ${mx + 14} ${my + 12}`} fill="#FB7185" stroke={ink} strokeWidth="2.5" />
          </g>
        );
      }
      if (phonemeMouth === "H") {
        // Tight rounded O/W (OO, W)
        return <ellipse cx={mx} cy={my + 3} rx="12" ry="12" fill="#450A0A" stroke={ink} strokeWidth="4.5" />;
      }
    }

    // 2. South Park snappy paper cutout flap when phoneme unavailable
    if (mode === "south-park" && (isSpeaking || emotion === "shocked" || emotion === "screaming")) {
      const openH = Math.max(12, Math.round(14 + mouthDrive * 30));
      return (
        <ellipse
          cx={mx}
          cy={my + openH * 0.25}
          rx={24 + mouthDrive * 10}
          ry={openH * 0.5}
          fill="#450A0A"
          stroke={ink}
          strokeWidth="4.5"
        />
      );
    }

    if (emotion === "shocked" || emotion === "screaming") {
      const h = 32 + mouthDrive * 14;
      return (
        <g>
          <ellipse cx={mx} cy={my + 6} rx="24" ry={h} fill="#450A0A" stroke={ink} strokeWidth="4.5" />
          <ellipse cx={mx} cy={my + h * 0.45} rx="14" ry="8" fill="#FB7185" />
        </g>
      );
    }

    if (emotion === "laughing") {
      const laughOpen = 22 + mouthDrive * 14;
      return (
        <g>
          <path
            d={`M ${mx - 40} ${my - 8} Q ${mx} ${my + laughOpen * 1.9} ${mx + 40} ${my - 8} Z`}
            fill="#450A0A"
            stroke={ink}
            strokeWidth="4.5"
            strokeLinejoin="round"
          />
          <path d={`M ${mx - 30} ${my - 6} L ${mx + 30} ${my - 6} L ${mx + 25} ${my + 5} L ${mx - 25} ${my + 5} Z`} fill="#FFFFFF" />
          <ellipse cx={mx} cy={my + laughOpen * 0.72} rx="16" ry="8" fill="#FB7185" />
        </g>
      );
    }

    if (isSpeaking && mouthDrive > 0.55) {
      // Wide active talking mouth with teeth & tongue
      return (
        <g>
          <path
            d={`M ${mx - 32} ${my - 6} Q ${mx} ${my + 36} ${mx + 32} ${my - 6} Z`}
            fill="#450A0A"
            stroke={ink}
            strokeWidth="4.5"
            strokeLinejoin="round"
          />
          <rect x={mx - 20} y={my - 5} width="40" height="8" rx="3" fill="#FFFFFF" />
          <ellipse cx={mx} cy={my + 12} rx="13" ry="6" fill="#FB7185" />
        </g>
      );
    }

    if (isSpeaking && mouthDrive > 0.28) {
      return (
        <ellipse
          cx={mx}
          cy={my + 2}
          rx="20"
          ry="12"
          fill="#450A0A"
          stroke={ink}
          strokeWidth="4.5"
        />
      );
    }

    if (emotion === "deadpan") {
      return <line x1={mx - 24} y1={my + 2} x2={mx + 24} y2={my + 2} stroke={ink} strokeWidth="5.5" strokeLinecap="round" />;
    }

    if (emotion === "smug") {
      return <path d={`M ${mx - 24} ${my + 4} Q ${mx + 6} ${my + 14} ${mx + 28} ${my - 4}`} fill="none" stroke={ink} strokeWidth="5.5" strokeLinecap="round" />;
    }

    // Friendly resting cartoon smile
    return <path d={`M ${mx - 24} ${my - 2} Q ${mx} ${my + 16} ${mx + 24} ${my - 2}`} fill="none" stroke={ink} strokeWidth="5.5" strokeLinecap="round" />;
  };

  const renderHead = () => {
    const pandaPatches =
      traits.species === "panda" ? (
        <g>
          <ellipse cx="206" cy="232" rx="30" ry="25" transform="rotate(-14 206 232)" fill="#111827" />
          <ellipse cx="294" cy="232" rx="30" ry="25" transform="rotate(14 294 232)" fill="#111827" />
        </g>
      ) : null;

    const animalEars =
      traits.species === "fox" || traits.species === "cat" ? (
        <g>
          <polygon points="150,152 132,74 202,118" fill={baseSkin} stroke={ink} strokeWidth={inkW} strokeLinejoin="round" />
          <polygon points="154,140 144,92 188,118" fill={speciesColors.innerEar} />
          <polygon points="350,152 368,74 298,118" fill={baseSkin} stroke={ink} strokeWidth={inkW} strokeLinejoin="round" />
          <polygon points="346,140 356,92 312,118" fill={speciesColors.innerEar} />
        </g>
      ) : traits.species === "bear" || traits.species === "panda" ? (
        <g>
          <circle cx="164" cy="116" r="34" fill={speciesColors.innerEar} stroke={ink} strokeWidth={inkW} />
          <circle cx="336" cy="116" r="34" fill={speciesColors.innerEar} stroke={ink} strokeWidth={inkW} />
        </g>
      ) : traits.species === "bulldog" ? (
        <g>
          <ellipse cx="144" cy="168" rx="22" ry="38" transform="rotate(-18 144 168)" fill={speciesColors.innerEar} stroke={ink} strokeWidth={inkW} />
          <ellipse cx="356" cy="168" rx="22" ry="38" transform="rotate(18 356 168)" fill={speciesColors.innerEar} stroke={ink} strokeWidth={inkW} />
        </g>
      ) : traits.species === "alien" ? (
        <g>
          <line x1="250" y1="100" x2="250" y2="56" stroke={ink} strokeWidth="6" />
          <circle cx="250" cy="52" r="14" fill="#FACC15" stroke={ink} strokeWidth="4" />
        </g>
      ) : null;

    return (
      <g transform={`translate(250, 345) scale(${headScale}) translate(-250, -345) translate(0, ${talkBob.toFixed(1)})`}>
        {animalEars}

        {/* Human Ears */}
        {!isAnimal ? (
          <g>
            <ellipse cx="145" cy="242" rx="18" ry="26" fill={darkSkin} stroke={ink} strokeWidth={inkW} />
            <ellipse cx="355" cy="242" rx="18" ry="26" fill={darkSkin} stroke={ink} strokeWidth={inkW} />
          </g>
        ) : null}

        {/* Over-ear Headphones band */}
        {traits.headphones ? (
          <path
            d="M 134 220 Q 140 82 250 76 Q 360 82 366 220"
            fill="none"
            stroke="#1E293B"
            strokeWidth="18"
            strokeLinecap="round"
          />
        ) : null}

        {/* Head Base */}
        <path
          d={
            mode === "south-park"
              ? "M 148 228 Q 148 110 250 110 Q 352 110 352 228 Q 352 346 250 352 Q 148 346 148 228 Z"
              : "M 150 220 Q 152 106 250 106 Q 348 106 350 220 Q 346 338 250 352 Q 154 338 150 220 Z"
          }
          fill={`url(#${idPrefix}-skin)`}
          stroke={ink}
          strokeWidth={inkW}
        />

        {/* Extra soft specular sheen on Pixar/Chibi styles */}
        {extraVolume ? (
          <ellipse cx="222" cy="158" rx="54" ry="26" fill="#FFFFFF" opacity="0.14" transform="rotate(-12 222 158)" />
        ) : null}

        {/* Animal Muzzle */}
        {isAnimal ? (
          <g>
            <ellipse cx="250" cy="296" rx="52" ry="38" fill={speciesColors?.muzzle || "#FFFFFF"} stroke={ink} strokeWidth="4" />
            <ellipse cx="250" cy="272" rx="18" ry="12" fill={speciesColors?.nose || ink} />
          </g>
        ) : (
          /* Stylized Cartoon Nose */
          <path d="M 244 252 Q 258 268 242 276" fill="none" stroke={shadeHex(baseSkin, 0.68)} strokeWidth="5" strokeLinecap="round" />
        )}

        {pandaPatches}
        {renderFacialHair()}
        {renderEyesAndBrows()}

        {/* Hinged lower jaw group (animates cleanly on mouth + south-park) */}
        <g transform={`translate(0, ${jawDropPx.toFixed(1)})`}>{renderMouth()}</g>

        {/* Hair or Hat */}
        {renderHairAndHat()}

        {/* Headphones Earcups */}
        {traits.headphones ? (
          <g>
            <rect x="120" y="206" width="30" height="66" rx="14" fill="#334155" stroke={ink} strokeWidth={inkW} />
            <rect x="350" y="206" width="30" height="66" rx="14" fill="#334155" stroke={ink} strokeWidth={inkW} />
            <circle cx="135" cy="239" r="9" fill={accentColor} />
            <circle cx="365" cy="239" r="9" fill={accentColor} />
          </g>
        ) : null}

        {/* Expressive Comic FX overlays */}
        {emotion === "angry" ? (
          <path
            d="M 316 144 L 328 156 L 316 168 M 342 144 L 330 156 L 342 168"
            fill="none"
            stroke="#EF4444"
            strokeWidth="6"
            strokeLinecap="round"
          />
        ) : null}
        {emotion === "deadpan" || emotion === "shocked" ? (
          <path
            d="M 338 156 Q 350 178 338 188 Q 326 178 338 156 Z"
            fill="#38BDF8"
            stroke={ink}
            strokeWidth="3.5"
          />
        ) : null}
      </g>
    );
  };

  return (
    <svg
      viewBox="0 0 500 620"
      width="100%"
      height="100%"
      style={{
        display: "block",
        overflow: "visible",
        transform: scale !== 1 ? `scale(${scale})` : undefined,
      }}
    >
      <defs>
        <radialGradient id={`${idPrefix}-skin`} cx="38%" cy="32%" r="68%">
          <stop offset="0%" stopColor={brightSkin} />
          <stop offset="68%" stopColor={baseSkin} />
          <stop offset="100%" stopColor={darkSkin} />
        </radialGradient>
        <linearGradient id={`${idPrefix}-shirt`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={shadeHex(traits.shirtColor || "#F8FAFC", 1.08)} />
          <stop offset="65%" stopColor={traits.shirtColor || "#F8FAFC"} />
          <stop offset="100%" stopColor={shirtDark} />
        </linearGradient>
      </defs>

      {renderTorsoAndOutfit()}
      {renderAnimatedArms()}
      {renderHead()}
    </svg>
  );
};
