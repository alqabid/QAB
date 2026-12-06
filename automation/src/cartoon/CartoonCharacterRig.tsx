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
  facing?: "left" | "right";
  viewMode?: "full" | "bust" | "extreme-face";
  scale?: number;
  uid?: string;
}

type NormStyle = "saturday-2d" | "south-park" | "anime-2d" | "comic-book" | "chibi-pop";

function normalizeRigStyle(style: CartoonArtStyle): {
  mode: NormStyle;
  inkW: number;
  headScaleMult: number;
} {
  switch (style) {
    case "spiderverse-3d":
    case "comic-book":
      return { mode: "comic-book", inkW: 3.4, headScaleMult: 1.0 };
    case "clay-3d":
    case "south-park":
      return { mode: "south-park", inkW: 2.8, headScaleMult: 1.04 };
    case "anime-3d":
    case "anime-2d":
    case "neural-anime":
      return { mode: "anime-2d", inkW: 2.6, headScaleMult: 1.0 };
    case "vinyl-toy-3d":
    case "chibi-pop":
      return { mode: "chibi-pop", inkW: 3.1, headScaleMult: 1.1 };
    case "pixar-3d":
    case "saturday-2d":
    default:
      return { mode: "saturday-2d", inkW: 3.0, headScaleMult: 1.0 };
  }
}

function parseHexRgb(hex: string, fallback = "#8D5524"): [number, number, number] {
  const clean = String(hex || fallback).replace("#", "");
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return [141, 85, 36];
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function toHex(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.min(255, Math.max(0, Math.round(v)));
  return `#${clamp(r).toString(16).padStart(2, "0")}${clamp(g).toString(16).padStart(2, "0")}${clamp(b)
    .toString(16)
    .padStart(2, "0")}`;
}

function shadeHex(hex: string, factor: number): string {
  const [r, g, b] = parseHexRgb(hex);
  return toHex(r * factor, g * factor, b * factor);
}

function mixHex(hexA: string, hexB: string, t: number): string {
  const [r1, g1, b1] = parseHexRgb(hexA);
  const [r2, g2, b2] = parseHexRgb(hexB);
  const k = Math.max(0, Math.min(1, t));
  return toHex(r1 + (r2 - r1) * k, g1 + (g2 - g1) * k, b1 + (b2 - b1) * k);
}

const ANIMAL_COLORS: Record<string, { fur: string; muzzle: string; innerEar: string; nose: string }> = {
  fox: { fur: "#EA580C", muzzle: "#FFEDD5", innerEar: "#FDBA74", nose: "#111827" },
  bulldog: { fur: "#A16207", muzzle: "#FDE68A", innerEar: "#78350F", nose: "#111827" },
  cat: { fur: "#475569", muzzle: "#E2E8F0", innerEar: "#F472B6", nose: "#FB7185" },
  bear: { fur: "#78350F", muzzle: "#D6B08C", innerEar: "#92400E", nose: "#111827" },
  panda: { fur: "#F8FAFC", muzzle: "#FFFFFF", innerEar: "#111827", nose: "#111827" },
  alien: { fur: "#22C55E", muzzle: "#86EFAC", innerEar: "#15803D", nose: "#14532D" },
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
  facing = "right",
  scale = 1,
  uid = "rig",
}) => {
  const { mode, inkW, headScaleMult } = normalizeRigStyle(style);
  const idPrefix = `${uid}-${seedOffset}`;
  const ink = "#11131A";
  const thinInk = Number((inkW * 0.72).toFixed(2));

  const isAnimal = traits.species !== "human";
  const speciesColors = ANIMAL_COLORS[traits.species];
  const baseSkin = isAnimal ? speciesColors?.fur || "#EA580C" : traits.skinTone || "#8D5524";
  const skinShadow = shadeHex(baseSkin, 0.85);
  const skinDeepShadow = shadeHex(baseSkin, 0.72);
  const lipColor = mixHex(baseSkin, "#D47A78", 0.56);
  const lipUpper = shadeHex(lipColor, 0.85);

  const shirtColor = traits.shirtColor || "#FACC15";
  const shirtShadow = shadeHex(shirtColor, 0.84);
  const shirtAccent = traits.shirtAccent || accentColor || "#7C3AED";
  const pantsColor = traits.pantsColor || (traits.outfitStyle === "jersey" ? shirtColor : "#374151");
  const pantsShadow = shadeHex(pantsColor, 0.8);

  const buildFactor = traits.build === "lean" ? 0.93 : traits.build === "broad" ? 1.08 : 1.0;

  // Speech & breathing rhythm
  const speakPhase = isSpeaking
    ? Math.abs(Math.sin(frame * 0.7 + seedOffset) * 0.56 + Math.cos(frame * 1.15) * 0.44)
    : 0;
  const mouthDrive = isSpeaking
    ? Math.min(1, Math.max(0.22, audioLevel * 0.82 + speakPhase * 0.52))
    : 0;

  // Natural eye blink (~every 104 frames), disabled during shock/laugh/scream
  const blinkCycle = (frame + seedOffset * 29) % 104;
  const isBlinking =
    emotion !== "shocked" &&
    emotion !== "screaming" &&
    emotion !== "laughing" &&
    (blinkCycle === 0 || blinkCycle === 1 || blinkCycle === 2);

  // Subtle TV-animation head nod / breathing
  const talkBob = isSpeaking
    ? Math.sin(frame * 0.52 + seedOffset) * (1.8 + audioLevel * 3.4)
    : Math.sin(frame * 0.08 + seedOffset) * 1.4;
  const headNodDeg = isSpeaking
    ? Math.sin(frame * 0.46 + seedOffset) * (1.2 + audioLevel * 1.8)
    : Math.sin(frame * 0.07 + seedOffset) * 0.6;

  // Compute local horizontal pupil look inside the base facing-right head
  const isMirrored = facing === "left";
  let localPupilX = 1.6; // slightly forward toward 3/4 gaze by default
  if (lookDirection === "camera") localPupilX = 0.2;
  else if (lookDirection === "left") localPupilX = isMirrored ? 3.2 : -3.4;
  else if (lookDirection === "right") localPupilX = isMirrored ? -3.4 : 3.2;

  const jawDropPx =
    mode === "south-park" && (isSpeaking || (phonemeMouth && phonemeMouth !== "X" && phonemeMouth !== "A"))
      ? phonemeMouth === "D" || phonemeMouth === "E"
        ? 12
        : 8
      : 0;

  // Articulated Hand Renderers (with thumb + individual finger lines)
  const renderRelaxedHand = (cx: number, cy: number, rotDeg = 0, flipX = false, scaleH = 1) => (
    <g
      transform={`translate(${cx}, ${cy}) rotate(${rotDeg}) scale(${flipX ? -scaleH : scaleH}, ${scaleH})`}
    >
      {/* Palm + 4 relaxed fingers + thumb */}
      <path
        d="M -11 -16 C -15 -8, -16 6, -12 18 C -9 26, -2 28, 3 24 L 6 12 C 9 20, 14 22, 16 14 L 14 -2 C 18 -10, 12 -18, 2 -18 Z"
        fill={baseSkin}
        stroke={ink}
        strokeWidth={inkW}
        strokeLinejoin="round"
      />
      {/* Finger separation lines */}
      <path d="M -6 4 L -5 22" fill="none" stroke={ink} strokeWidth={thinInk} strokeLinecap="round" />
      <path d="M 1 4 L 2 22" fill="none" stroke={ink} strokeWidth={thinInk} strokeLinecap="round" />
      <path d="M 8 2 L 9 18" fill="none" stroke={ink} strokeWidth={thinInk} strokeLinecap="round" />
      {/* Inner thumb crease */}
      <path d="M -12 -6 C -7 -4, -6 2, -10 8" fill="none" stroke={ink} strokeWidth={thinInk} strokeLinecap="round" />
    </g>
  );

  const renderPeaceHand = (cx: number, cy: number, rotDeg = 0) => (
    <g transform={`translate(${cx}, ${cy}) rotate(${rotDeg})`}>
      {/* Palm base + curled ring/pinky + thumb */}
      <path
        d="M -16 18 C -18 4, -14 -8, -8 -14 L -12 -46 C -13 -54, -4 -55, -2 -47 L 4 -16 L 14 -45 C 17 -53, 25 -50, 23 -42 L 14 -12 C 20 -8, 22 4, 18 16 C 14 26, -12 28, -16 18 Z"
        fill={baseSkin}
        stroke={ink}
        strokeWidth={inkW}
        strokeLinejoin="round"
      />
      {/* Curled knuckles + thumb wrapping over curled ring/pinky */}
      <ellipse cx="4" cy="4" rx="7" ry="9" fill={skinShadow} stroke={ink} strokeWidth={thinInk} />
      <ellipse cx="13" cy="6" rx="5.5" ry="7.5" fill={skinShadow} stroke={ink} strokeWidth={thinInk} />
      <path
        d="M -12 4 C -6 -2, 6 -1, 8 7 C 7 14, -4 14, -12 10"
        fill={baseSkin}
        stroke={ink}
        strokeWidth={thinInk}
        strokeLinecap="round"
      />
    </g>
  );

  const renderPointHand = (cx: number, cy: number, rotDeg = 0) => (
    <g transform={`translate(${cx}, ${cy}) rotate(${rotDeg})`}>
      <path
        d="M -14 14 C -18 2, -14 -10, -4 -14 L 32 -16 C 40 -16, 40 -5, 32 -5 L 8 -3 C 14 2, 12 14, 4 18 C -4 20, -11 19, -14 14 Z"
        fill={baseSkin}
        stroke={ink}
        strokeWidth={inkW}
        strokeLinejoin="round"
      />
      <path d="M 4 -2 L 10 10" fill="none" stroke={ink} strokeWidth={thinInk} strokeLinecap="round" />
      <path d="M -3 0 L 2 14" fill="none" stroke={ink} strokeWidth={thinInk} strokeLinecap="round" />
      <path
        d="M -8 -13 C 0 -19, 10 -15, 7 -6"
        fill={baseSkin}
        stroke={ink}
        strokeWidth={thinInk}
        strokeLinecap="round"
      />
    </g>
  );

  const renderOpenHand = (cx: number, cy: number, rotDeg = 0, flipX = false) => (
    <g transform={`translate(${cx}, ${cy}) rotate(${rotDeg}) scale(${flipX ? -1 : 1}, 1)`}>
      <path
        d="M -12 18 L -18 -2 C -21 -8, -14 -12, -11 -5 L -8 2 L -11 -26 C -11 -33, -4 -34, -3 -26 L 0 -6 L 2 -31 C 3 -38, 10 -37, 10 -30 L 9 -6 L 14 -26 C 16 -32, 22 -30, 20 -23 L 16 -3 L 22 -14 C 25 -19, 30 -15, 27 -9 L 17 16 C 12 25, -8 25, -12 18 Z"
        fill={baseSkin}
        stroke={ink}
        strokeWidth={inkW}
        strokeLinejoin="round"
      />
    </g>
  );

  const renderFistHand = (cx: number, cy: number, rotDeg = 0) => (
    <g transform={`translate(${cx}, ${cy}) rotate(${rotDeg})`}>
      <rect x="-15" y="-13" width="30" height="26" rx="10" fill={baseSkin} stroke={ink} strokeWidth={inkW} />
      <line x1="-6" y1="-12" x2="-6" y2="2" stroke={ink} strokeWidth={thinInk} />
      <line x1="2" y1="-12" x2="2" y2="2" stroke={ink} strokeWidth={thinInk} />
      <line x1="9" y1="-12" x2="9" y2="2" stroke={ink} strokeWidth={thinInk} />
      <path d="M -13 4 C -4 1, 6 2, 10 9" fill="none" stroke={ink} strokeWidth={thinInk} strokeLinecap="round" />
    </g>
  );

  // Render Prop held by front hand
  const renderHeldProp = (hx: number, hy: number) => {
    const p = traits.prop || (gesture === "mic" ? "mic" : gesture === "phone" ? "phone" : "none");
    if (p === "none") return null;
    if (p === "phone") {
      return (
        <g transform={`translate(${hx}, ${hy - 18}) rotate(14)`}>
          <rect x="-18" y="-34" width="36" height="68" rx="6" fill="#18181B" stroke={ink} strokeWidth={inkW} />
          <rect x="-13" y="-27" width="26" height="52" rx="3" fill="#38BDF8" />
          <rect x="-10" y="-22" width="20" height="10" rx="2" fill="#FFFFFF" opacity="0.7" />
        </g>
      );
    }
    if (p === "mic") {
      return (
        <g transform={`translate(${hx}, ${hy - 22}) rotate(-16)`}>
          <rect x="-7" y="-8" width="14" height="56" rx="5" fill="#27272A" stroke={ink} strokeWidth={inkW} />
          <circle cx="0" cy="-16" r="15" fill="#94A3B8" stroke={ink} strokeWidth={inkW} />
          <line x1="-13" y1="-16" x2="13" y2="-16" stroke={ink} strokeWidth={thinInk} />
        </g>
      );
    }
    if (p === "remote" || p === "controller") {
      return (
        <g transform={`translate(${hx + 6}, ${hy - 4}) rotate(-20)`}>
          <rect x="-10" y="-24" width="20" height="48" rx="5" fill="#1F2937" stroke={ink} strokeWidth={inkW} />
          <circle cx="0" cy="-12" r="3.5" fill="#EF4444" />
          <circle cx="-3" cy="-2" r="2.2" fill="#94A3B8" />
          <circle cx="3" cy="-2" r="2.2" fill="#94A3B8" />
        </g>
      );
    }
    if (p === "cash") {
      return (
        <g transform={`translate(${hx}, ${hy - 14}) rotate(-18)`}>
          <rect x="-24" y="-12" width="48" height="24" rx="3" fill="#22C55E" stroke={ink} strokeWidth={inkW} />
          <circle cx="0" cy="0" r="6" fill="#BBF7D0" stroke={ink} strokeWidth="2" />
        </g>
      );
    }
    return null;
  };

  // Back Arm (left side of 3/4 body, rendered slightly behind torso)
  const renderBackArm = () => {
    const sway = isSpeaking ? Math.sin(frame * 0.25 + seedOffset) * 3 : Math.sin(frame * 0.08) * 1.5;
    const isLongSleeve =
      traits.outfitStyle === "hoodie" || traits.outfitStyle === "jacket" || traits.outfitStyle === "tracksuit";
    const armFill = isLongSleeve ? shirtShadow : skinShadow;
    const upperSleeveFill =
      traits.outfitStyle === "tshirt" ? shirtShadow : isLongSleeve ? shirtShadow : undefined;

    if (gesture === "crossed-arms") return null; // Crossed arms drawn together in front

    if (gesture === "hands-up") {
      return (
        <g>
          <path
            d="M 192 406 C 142 422, 118 424, 116 390 L 106 276 L 138 272 L 152 372 L 204 374 Z"
            fill={armFill}
            stroke={ink}
            strokeWidth={inkW}
            strokeLinejoin="round"
          />
          {upperSleeveFill && traits.outfitStyle === "tshirt" ? (
            <path
              d="M 204 356 C 166 362, 148 392, 152 426 L 204 418 Z"
              fill={upperSleeveFill}
              stroke={ink}
              strokeWidth={inkW}
              strokeLinejoin="round"
            />
          ) : null}
          {renderOpenHand(120, 260, -14, true)}
        </g>
      );
    }

    if (gesture === "shrug") {
      return (
        <g>
          <path
            d="M 196 392 C 158 430, 128 498, 134 522 C 138 534, 156 534, 164 516 L 192 448 L 210 422 Z"
            fill={armFill}
            stroke={ink}
            strokeWidth={inkW}
            strokeLinejoin="round"
          />
          <path
            d="M 138 524 L 96 440 L 122 426 L 160 508 Z"
            fill={armFill}
            stroke={ink}
            strokeWidth={inkW}
            strokeLinejoin="round"
          />
          {renderOpenHand(102, 418, -28, true)}
        </g>
      );
    }

    // Default relaxed back arm hanging naturally at side (anatomical bicep + forearm taper)
    const hx = 158 + sway * 0.4;
    const hy = 706;
    return (
      <g>
        <path
          d={`M 204 374 C 166 410, 152 486, 152 544 C 144 600, 144 654, ${hx - 14} ${hy} L ${hx + 18} ${hy} C 180 654, 188 598, 198 544 L 214 446 Z`}
          fill={armFill}
          stroke={ink}
          strokeWidth={inkW}
          strokeLinejoin="round"
        />
        {traits.outfitStyle === "tshirt" ? (
          <path
            d="M 204 366 C 172 384, 156 438, 154 476 L 204 484 L 214 416 Z"
            fill={shirtShadow}
            stroke={ink}
            strokeWidth={inkW}
            strokeLinejoin="round"
          />
        ) : null}
        {renderRelaxedHand(hx + 2, hy + 14, 6, true, 1.02)}
      </g>
    );
  };

  // Front Arm (right/foreground side of 3/4 body, rendered in front of torso)
  const renderFrontArm = () => {
    const speakSway = isSpeaking ? Math.sin(frame * 0.36 + seedOffset) * (4 + audioLevel * 10) : Math.sin(frame * 0.08) * 1.5;
    const isLongSleeve =
      traits.outfitStyle === "hoodie" || traits.outfitStyle === "jacket" || traits.outfitStyle === "tracksuit";
    const foreFill = isLongSleeve ? shirtColor : baseSkin;
    const upperFill = isLongSleeve ? shirtColor : baseSkin;

    const renderTeeSleeveCap = (raised = false) =>
      traits.outfitStyle === "tshirt" ? (
        <path
          d={
            raised
              ? "M 380 356 C 420 360, 444 390, 438 424 L 382 418 Z"
              : "M 380 358 C 422 368, 444 416, 448 470 L 390 478 L 378 414 Z"
          }
          fill={shirtColor}
          stroke={ink}
          strokeWidth={inkW}
          strokeLinejoin="round"
        />
      ) : null;

    if (gesture === "crossed-arms") {
      // Folded chest-level arms with thick anatomical bicep/forearm & t-shirt sleeves (ref_5.jpg left)
      return (
        <g>
          {/* Left-to-right under forearm */}
          <path
            d="M 192 388 C 166 452, 172 520, 212 544 L 362 558 C 382 560, 386 520, 362 512 L 228 494 L 224 402 Z"
            fill={isLongSleeve ? shirtShadow : skinShadow}
            stroke={ink}
            strokeWidth={inkW}
            strokeLinejoin="round"
          />
          {/* Right-to-left top folded forearm */}
          <path
            d="M 398 388 C 430 448, 424 528, 388 548 C 350 568, 256 554, 218 534 C 200 524, 208 486, 234 494 L 372 508 L 374 412 Z"
            fill={foreFill}
            stroke={ink}
            strokeWidth={inkW}
            strokeLinejoin="round"
          />
          {/* T-shirt short sleeves wrapping upper arms seamlessly */}
          {traits.outfitStyle === "tshirt" ? (
            <>
              <path d="M 198 366 C 170 384, 160 434, 164 472 L 216 476 L 218 408 Z" fill={shirtShadow} stroke={ink} strokeWidth={inkW} strokeLinejoin="round" />
              <path d="M 382 364 C 418 378, 434 426, 434 472 L 380 474 L 376 410 Z" fill={shirtColor} stroke={ink} strokeWidth={inkW} strokeLinejoin="round" />
            </>
          ) : null}
          <path d="M 362 508 C 378 502, 388 514, 380 528" fill="none" stroke={ink} strokeWidth={thinInk} strokeLinecap="round" />
          <path d="M 218 496 C 202 498, 200 522, 218 530" fill={baseSkin} stroke={ink} strokeWidth={inkW} />
        </g>
      );
    }

    if (gesture === "peace") {
      // Raised forearm flashing a crisp V peace sign (modeled after ref_3.jpg)
      const wristX = 492;
      const wristY = 294 + speakSway * 0.4;
      return (
        <g>
          {/* Thick deltoid + bicep down to elbow */}
          <path
            d="M 384 368 C 424 380, 448 442, 460 502 C 464 526, 434 542, 418 518 L 386 442 Z"
            fill={upperFill}
            stroke={ink}
            strokeWidth={inkW}
            strokeLinejoin="round"
          />
          {/* Forearm angling up-right */}
          <path
            d={`M 422 514 C 436 536, 466 530, 470 504 L ${wristX + 14} ${wristY + 14} L ${wristX - 18} ${wristY + 6} Z`}
            fill={foreFill}
            stroke={ink}
            strokeWidth={inkW}
            strokeLinejoin="round"
          />
          {renderTeeSleeveCap(true)}
          {renderPeaceHand(wristX, wristY - 8, 10)}
        </g>
      );
    }

    if (gesture === "hands-up") {
      return (
        <g>
          <path
            d="M 384 374 C 430 392, 468 424, 488 398 L 510 270 L 472 264 L 450 356 L 392 346 Z"
            fill={foreFill}
            stroke={ink}
            strokeWidth={inkW}
            strokeLinejoin="round"
          />
          {renderTeeSleeveCap(true)}
          {renderOpenHand(492, 250, 12, false)}
        </g>
      );
    }

    if (gesture === "point") {
      const hy = 456 + speakSway * 0.5;
      return (
        <g>
          <path
            d={`M 384 372 C 422 396, 434 452, 438 488 L 496 ${hy + 12} L 486 ${hy - 20} L 444 452 L 404 396 Z`}
            fill={foreFill}
            stroke={ink}
            strokeWidth={inkW}
            strokeLinejoin="round"
          />
          {renderTeeSleeveCap(false)}
          {renderPointHand(508, hy - 4, -6)}
        </g>
      );
    }

    if (gesture === "shrug") {
      return (
        <g>
          <path
            d="M 384 372 C 426 414, 460 484, 454 510 C 448 526, 426 524, 418 504 L 390 434 L 378 402 Z"
            fill={foreFill}
            stroke={ink}
            strokeWidth={inkW}
            strokeLinejoin="round"
          />
          <path
            d="M 450 512 L 496 426 L 464 410 L 422 496 Z"
            fill={foreFill}
            stroke={ink}
            strokeWidth={inkW}
            strokeLinejoin="round"
          />
          {renderTeeSleeveCap(false)}
          {renderOpenHand(488, 404, 28, false)}
        </g>
      );
    }

    if (gesture === "facepalm") {
      return (
        <g>
          <path
            d="M 384 374 C 430 408, 448 462, 418 486 L 348 220 L 376 212 L 442 452 Z"
            fill={foreFill}
            stroke={ink}
            strokeWidth={inkW}
            strokeLinejoin="round"
          />
          {renderTeeSleeveCap(true)}
          {renderOpenHand(342, 198, -18, true)}
        </g>
      );
    }

    if (gesture === "laugh-clutch") {
      const clutchY = Math.sin(frame * 0.65) * 6;
      return (
        <g transform={`translate(0, ${clutchY.toFixed(1)})`}>
          <path
            d="M 384 374 C 428 426, 424 516, 386 534 L 284 514 L 292 482 L 378 494 L 386 418 Z"
            fill={foreFill}
            stroke={ink}
            strokeWidth={inkW}
            strokeLinejoin="round"
          />
          {renderTeeSleeveCap(false)}
          {renderRelaxedHand(280, 496, 72, false, 0.96)}
        </g>
      );
    }

    if (gesture === "wave") {
      const waveRot = Math.sin(frame * 0.4) * 14;
      return (
        <g>
          <path
            d="M 384 372 C 428 402, 460 426, 480 404 L 502 270 L 466 264 L 446 368 L 392 356 Z"
            fill={foreFill}
            stroke={ink}
            strokeWidth={inkW}
            strokeLinejoin="round"
          />
          {renderTeeSleeveCap(true)}
          <g transform={`rotate(${waveRot.toFixed(1)} 484 268)`}>{renderOpenHand(484, 246, 8, false)}</g>
        </g>
      );
    }

    if (gesture === "mic" || gesture === "phone" || (traits.prop && traits.prop !== "none")) {
      const gripX = 402;
      const gripY = 462 + speakSway * 0.35;
      return (
        <g>
          <path
            d={`M 384 374 C 426 426, 448 498, 438 528 C 430 544, 404 540, 396 516 L ${gripX - 12} ${gripY} L ${gripX + 16} ${gripY - 8} L 424 490 L 402 402 Z`}
            fill={foreFill}
            stroke={ink}
            strokeWidth={inkW}
            strokeLinejoin="round"
          />
          {renderTeeSleeveCap(false)}
          {renderHeldProp(gripX, gripY - 8)}
          {renderFistHand(gripX, gripY, -16)}
        </g>
      );
    }

    // Default natural relaxed front arm (modeled after ref_5.jpg right — compression sleeve starts BELOW deltoid!)
    const handX = 442 + speakSway * 0.3;
    const handY = 710;
    return (
      <g>
        {/* Full skin/long-sleeve arm silhouette */}
        <path
          d={`M 382 366 C 424 380, 442 442, 444 504 C 452 576, 456 648, ${handX + 16} ${handY} L ${handX - 20} ${handY} C 416 648, 404 576, 398 510 L 382 436 Z`}
          fill={foreFill}
          stroke={ink}
          strokeWidth={inkW}
          strokeLinejoin="round"
        />
        {/* Athletic compression sleeve below bare shoulder/deltoid (ref_5.jpg LeBron) */}
        {!isLongSleeve && traits.armSleeve ? (
          <path
            d={`M 392 456 Q 418 464 442 456 L 444 504 C 452 576, 456 648, ${handX + 16} ${handY} L ${handX - 20} ${handY} C 416 648, 404 576, 398 510 Z`}
            fill={shirtAccent}
            stroke={ink}
            strokeWidth={inkW}
            strokeLinejoin="round"
          />
        ) : null}
        {/* Short tee sleeve when tshirt */}
        {renderTeeSleeveCap(false)}
        {/* Elbow bend crease */}
        <path d="M 408 520 Q 424 528 436 518" fill="none" stroke={ink} strokeWidth={thinInk} strokeLinecap="round" />
        {renderRelaxedHand(handX - 2, handY + 14, -6, false, 1.06)}
      </g>
    );
  };

  // Torso, Neck, Outfits, Shorts/Pants & Upper Legs (bleeds cleanly off bottom)
  const renderTorsoAndLower = () => {
    const oStyle = traits.outfitStyle || "tshirt";
    const isJersey = oStyle === "jersey";
    const textLabel = String(traits.jerseyText || "").trim().slice(0, 10).toUpperCase();
    const numLabel = String(traits.jerseyNumber || "").trim().slice(0, 3);
    const labelScaleX = isMirrored ? -1 : 1;

    return (
      <g transform={`translate(300, 355) scale(${buildFactor}, 1) translate(-300, -355)`}>
        {/* Shorter Strong Neck & Trapezii */}
        <path
          d="M 228 272 L 228 346 C 228 368, 336 376, 338 342 L 326 286 Z"
          fill={baseSkin}
          stroke={ink}
          strokeWidth={inkW}
          strokeLinejoin="round"
        />
        {/* Under-chin cel shadow */}
        <path d="M 230 278 C 254 312, 304 324, 326 304 L 328 292 L 230 268 Z" fill={skinShadow} />
        {/* Sternocleidomastoid / collarbone anatomical ink ticks */}
        <path d="M 272 308 L 280 348" fill="none" stroke={ink} strokeWidth={thinInk} strokeLinecap="round" />
        <path d="M 250 364 Q 272 376 290 368" fill="none" stroke={ink} strokeWidth={thinInk} strokeLinecap="round" />
        <path d="M 304 368 Q 322 374 338 360" fill="none" stroke={ink} strokeWidth={thinInk} strokeLinecap="round" />

        {/* Lower Legs bleeding smoothly past y=1095 */}
        <g>
          {/* Back Leg */}
          <path
            d="M 218 892 L 222 1095 L 274 1095 L 274 892 Z"
            fill={isJersey ? skinShadow : pantsShadow}
            stroke={ink}
            strokeWidth={inkW}
          />
          {/* Front Leg */}
          <path
            d="M 302 892 L 306 1095 L 364 1095 L 358 892 Z"
            fill={isJersey ? baseSkin : pantsColor}
            stroke={ink}
            strokeWidth={inkW}
          />
          {isJersey ? (
            <path d="M 220 960 L 274 960 L 274 1095 L 222 1095 Z" fill="#F8FAFC" stroke={ink} strokeWidth={inkW} />
          ) : null}
        </g>

        {/* Shorts (when Jersey) OR Fitted Pants / Joggers */}
        {isJersey ? (
          <g>
            <path
              d="M 206 668 L 382 668 L 392 918 L 296 914 L 290 792 L 278 914 L 194 912 Z"
              fill={shirtColor}
              stroke={ink}
              strokeWidth={inkW}
              strokeLinejoin="round"
            />
            <polygon points="362,670 382,670 392,916 370,916" fill={shirtAccent} stroke={ink} strokeWidth={thinInk} />
            <polygon points="195,902 279,904 278,914 194,912" fill="#FFFFFF" stroke={ink} strokeWidth={thinInk} />
            <polygon points="296,904 392,908 392,918 296,914" fill="#FFFFFF" stroke={ink} strokeWidth={thinInk} />
            <path d="M 288 730 L 290 794" fill="none" stroke={ink} strokeWidth={thinInk} />
          </g>
        ) : (
          <g>
            <path
              d="M 208 668 L 380 668 L 386 1095 L 298 1095 L 292 798 L 276 1095 L 200 1095 Z"
              fill={pantsColor}
              stroke={ink}
              strokeWidth={inkW}
              strokeLinejoin="round"
            />
            <polygon points="208,670 234,670 226,1094 200,1094" fill={pantsShadow} opacity="0.7" />
            <path d="M 294 674 L 292 798" fill="none" stroke={ink} strokeWidth={thinInk} />
            <path d="M 224 678 Q 222 728 210 740" fill="none" stroke={ink} strokeWidth={thinInk} />
            <path d="M 366 678 Q 368 728 378 740" fill="none" stroke={ink} strokeWidth={thinInk} />
          </g>
        )}

        {/* Main Upper Torso raised cleanly to y=345 */}
        <path
          d="M 196 364 Q 214 344 232 342 C 254 366, 314 368, 336 342 L 392 364 C 402 402, 396 472, 386 520 L 386 678 C 330 690, 246 690, 204 674 L 204 510 C 194 466, 188 402, 196 364 Z"
          fill={shirtColor}
          stroke={ink}
          strokeWidth={inkW}
          strokeLinejoin="round"
        />
        <path
          d="M 196 364 L 222 354 L 228 680 L 204 674 L 204 510 C 194 466, 188 402, 196 364 Z"
          fill={shirtShadow}
          opacity="0.88"
        />

        {/* Outfit Details */}
        {isJersey ? (
          <g>
            <path
              d="M 224 346 C 244 390, 318 390, 344 344"
              fill="none"
              stroke={shirtAccent}
              strokeWidth="13"
              strokeLinecap="round"
            />
            <path
              d="M 224 346 C 244 390, 318 390, 344 344"
              fill="none"
              stroke="#FFFFFF"
              strokeWidth="4"
              strokeLinecap="round"
            />
            <path
              d="M 218 344 C 240 398, 322 398, 350 344"
              fill="none"
              stroke={ink}
              strokeWidth={thinInk}
              strokeLinecap="round"
            />
            <path d="M 200 364 C 222 394, 224 452, 204 494" fill="none" stroke={shirtAccent} strokeWidth="9" />
            <path d="M 386 364 C 362 394, 360 452, 384 496" fill="none" stroke={shirtAccent} strokeWidth="9" />
            <path d="M 366 492 L 386 492 L 386 676 L 366 678 Z" fill={shirtAccent} stroke={ink} strokeWidth={thinInk} />
            <path d="M 374 492 L 384 492 L 384 676 L 374 678 Z" fill="#FFFFFF" opacity="0.8" />
            <g transform={`translate(302, 0) scale(${labelScaleX}, 1) translate(-302, 0)`}>
              {textLabel ? (
                <text
                  x="302"
                  y="454"
                  textAnchor="middle"
                  fill={shirtAccent}
                  stroke="#FFFFFF"
                  strokeWidth="2.5"
                  paintOrder="stroke fill"
                  fontFamily="'Archivo Black', Impact, sans-serif"
                  fontStyle="italic"
                  fontSize={textLabel.length > 7 ? "30" : "36"}
                  letterSpacing="1"
                >
                  {textLabel}
                </text>
              ) : null}
              {numLabel ? (
                <text
                  x="302"
                  y={textLabel ? "538" : "512"}
                  textAnchor="middle"
                  fill={shirtAccent}
                  stroke="#FFFFFF"
                  strokeWidth="3"
                  paintOrder="stroke fill"
                  fontFamily="'Anton', Impact, sans-serif"
                  fontSize="74"
                  letterSpacing="2"
                >
                  {numLabel}
                </text>
              ) : null}
            </g>
          </g>
        ) : oStyle === "hoodie" || traits.hairStyle === "hoodie-up" ? (
          <g>
            <path
              d="M 224 344 C 254 396, 326 396, 344 344 C 330 328, 240 328, 224 344 Z"
              fill={shirtShadow}
              stroke={ink}
              strokeWidth={inkW}
            />
            <line x1="274" y1="380" x2="268" y2="452" stroke={shirtAccent} strokeWidth="5" strokeLinecap="round" />
            <line x1="322" y1="380" x2="328" y2="452" stroke={shirtAccent} strokeWidth="5" strokeLinecap="round" />
            <path d="M 224 650 L 242 582 L 354 582 L 370 650 Z" fill={shirtShadow} stroke={ink} strokeWidth={thinInk} opacity="0.55" />
            <line x1="204" y1="654" x2="386" y2="656" stroke={ink} strokeWidth={thinInk} />
          </g>
        ) : oStyle === "jacket" ? (
          <g>
            <polygon points="274,348 334,348 320,678 282,678" fill={shirtAccent} stroke={ink} strokeWidth={inkW} />
            <line x1="280" y1="348" x2="282" y2="678" stroke={ink} strokeWidth={inkW} />
            <line x1="334" y1="348" x2="320" y2="678" stroke={ink} strokeWidth={inkW} />
          </g>
        ) : oStyle === "tracksuit" ? (
          <g>
            <path d="M 218 352 L 218 674" stroke={shirtAccent} strokeWidth="10" />
            <path d="M 378 354 L 378 676" stroke={shirtAccent} strokeWidth="10" />
            <line x1="300" y1="358" x2="300" y2="682" stroke={ink} strokeWidth={thinInk} />
          </g>
        ) : (
          <g>
            <path d="M 232 342 C 254 378, 318 378, 336 344" fill="none" stroke={ink} strokeWidth={inkW} strokeLinecap="round" />
            <circle cx="344" cy="430" r="14" fill={shirtAccent} stroke={ink} strokeWidth={thinInk} />
            <path d="M 250 456 Q 280 466 308 458" fill="none" stroke={ink} strokeWidth={1.8} opacity="0.35" strokeLinecap="round" />
            <path d="M 224 620 Q 268 628 310 618" fill="none" stroke={ink} strokeWidth={1.8} opacity="0.35" strokeLinecap="round" />
          </g>
        )}

        {traits.chain ? (
          <g>
            <path
              d="M 234 346 C 258 412, 314 412, 338 348"
              fill="none"
              stroke="#FACC15"
              strokeWidth="8"
              strokeLinecap="round"
            />
            <path
              d="M 234 346 C 258 412, 314 412, 338 348"
              fill="none"
              stroke={ink}
              strokeWidth="2"
              strokeDasharray="6 7"
              strokeLinecap="round"
            />
            <polygon points="292,396 304,410 292,424 280,410" fill="#FACC15" stroke={ink} strokeWidth={thinInk} />
          </g>
        ) : null}
      </g>
    );
  };

  // Sculpted 3/4 Adult Nose
  const renderNose = () => {
    if (isAnimal) {
      return (
        <g>
          <ellipse cx="332" cy="224" rx="28" ry="22" fill={speciesColors?.muzzle || "#FFFFFF"} stroke={ink} strokeWidth={inkW} />
          <ellipse cx="342" cy="212" rx="11" ry="8" fill={speciesColors?.nose || ink} />
        </g>
      );
    }
    return (
      <g>
        {/* Nose bridge & sculpted 3/4 rounded tip + nostril crease */}
        <path
          d="M 326 178 C 334 194, 342 204, 344 214 C 345 223, 332 228, 320 224"
          fill={baseSkin}
          stroke={ink}
          strokeWidth={thinInk}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path d="M 314 216 Q 319 224 326 222" fill="none" stroke={ink} strokeWidth={thinInk} strokeLinecap="round" />
        <path d="M 340 210 C 348 210, 349 220, 341 222" fill="none" stroke={ink} strokeWidth={1.8} strokeLinecap="round" />
      </g>
    );
  };

  // Sculpted 3/4 Adult Cartoon Eyes & Brows
  const renderEyesAndBrows = () => {
    const lx = 286;
    const rx = 342;
    const eyeY = 176;
    const eyeRxL = mode === "anime-2d" ? 17 : 15;
    const eyeRxR = mode === "anime-2d" ? 14 : 12.5;
    const eyeRy = emotion === "shocked" || emotion === "screaming" ? 14 : mode === "anime-2d" ? 13 : 11;
    const hairC = traits.hairColor || "#18181B";

    // Brows positioned with crisp 3/4 taper
    let browL = `M ${lx - 18} ${eyeY - 22} Q ${lx} ${eyeY - 29} ${lx + 16} ${eyeY - 21}`;
    let browR = `M ${rx - 14} ${eyeY - 21} Q ${rx} ${eyeY - 28} ${rx + 14} ${eyeY - 22}`;
    if (emotion === "shocked" || emotion === "screaming") {
      browL = `M ${lx - 18} ${eyeY - 29} Q ${lx} ${eyeY - 40} ${lx + 15} ${eyeY - 27}`;
      browR = `M ${rx - 14} ${eyeY - 27} Q ${rx} ${eyeY - 39} ${rx + 14} ${eyeY - 28}`;
    } else if (emotion === "angry") {
      browL = `M ${lx - 18} ${eyeY - 28} L ${lx + 16} ${eyeY - 15}`;
      browR = `M ${rx + 14} ${eyeY - 27} L ${rx - 14} ${eyeY - 15}`;
    } else if (emotion === "smug") {
      browL = `M ${lx - 18} ${eyeY - 20} L ${lx + 16} ${eyeY - 18}`;
      browR = `M ${rx - 14} ${eyeY - 26} Q ${rx} ${eyeY - 34} ${rx + 15} ${eyeY - 22}`;
    } else if (emotion === "deadpan") {
      browL = `M ${lx - 18} ${eyeY - 16} L ${lx + 16} ${eyeY - 16}`;
      browR = `M ${rx - 14} ${eyeY - 16} L ${rx + 14} ${eyeY - 16}`;
    }

    const lidCutRatio =
      emotion === "deadpan" ? 0.5 : emotion === "smug" ? 0.36 : emotion === "talking" ? 0.28 : 0;

    return (
      <g>
        {/* Forehead / Brow Creases */}
        {emotion === "shocked" || emotion === "screaming" ? (
          <g opacity="0.72">
            <path d="M 284 128 Q 312 122 336 128" fill="none" stroke={ink} strokeWidth="2.2" strokeLinecap="round" />
            <path d="M 290 137 Q 314 132 332 137" fill="none" stroke={ink} strokeWidth="2.0" strokeLinecap="round" />
          </g>
        ) : emotion === "angry" ? (
          <path d="M 312 154 L 315 166 M 320 155 L 320 166" fill="none" stroke={ink} strokeWidth="2.2" strokeLinecap="round" />
        ) : null}

        {/* Tapered Eyebrows */}
        <path d={browL} fill="none" stroke={hairC} strokeWidth="6.5" strokeLinecap="round" />
        <path d={browR} fill="none" stroke={hairC} strokeWidth="6" strokeLinecap="round" />

        {emotion === "laughing" ? (
          // Cheerful closed laughing eye arcs (ref_5.jpg left)
          <g>
            <path d={`M ${lx - 14} ${eyeY + 3} Q ${lx} ${eyeY - 11} ${lx + 14} ${eyeY + 3}`} fill="none" stroke={ink} strokeWidth="3.6" strokeLinecap="round" />
            <path d={`M ${rx - 12} ${eyeY + 3} Q ${rx} ${eyeY - 10} ${rx + 12} ${eyeY + 3}`} fill="none" stroke={ink} strokeWidth="3.4" strokeLinecap="round" />
            <path d={`M ${lx - 14} ${eyeY + 11} Q ${lx} ${eyeY + 7} ${lx + 12} ${eyeY + 11}`} fill="none" stroke={ink} strokeWidth="1.8" opacity="0.55" />
          </g>
        ) : isBlinking ? (
          <g>
            <path d={`M ${lx - 14} ${eyeY} Q ${lx} ${eyeY + 4} ${lx + 14} ${eyeY}`} fill="none" stroke={ink} strokeWidth="3.2" strokeLinecap="round" />
            <path d={`M ${rx - 12} ${eyeY} Q ${rx} ${eyeY + 4} ${rx + 12} ${eyeY}`} fill="none" stroke={ink} strokeWidth="3.2" strokeLinecap="round" />
          </g>
        ) : (
          <g>
            <defs>
              <clipPath id={`${idPrefix}-eyeL`}>
                <ellipse cx={lx} cy={eyeY} rx={eyeRxL} ry={eyeRy} />
              </clipPath>
              <clipPath id={`${idPrefix}-eyeR`}>
                <ellipse cx={rx} cy={eyeY} rx={eyeRxR} ry={eyeRy} />
              </clipPath>
            </defs>

            {/* Sclera */}
            <ellipse cx={lx} cy={eyeY} rx={eyeRxL} ry={eyeRy} fill="#FFFFFF" stroke={ink} strokeWidth={thinInk} />
            <ellipse cx={rx} cy={eyeY} rx={eyeRxR} ry={eyeRy} fill="#FFFFFF" stroke={ink} strokeWidth={thinInk} />

            {/* Iris / Pupil + Catchlight clipped cleanly inside eye */}
            <g clipPath={`url(#${idPrefix}-eyeL)`}>
              <circle
                cx={lx + localPupilX}
                cy={eyeY + 0.5}
                r={emotion === "shocked" ? 5.0 : 6.4}
                fill={traits.species === "robot" ? "#38BDF8" : "#181412"}
              />
              <circle cx={lx + localPupilX - 2} cy={eyeY - 2} r="1.9" fill="#FFFFFF" />
              {lidCutRatio > 0 ? (
                <rect
                  x={lx - eyeRxL - 2}
                  y={eyeY - eyeRy - 2}
                  width={eyeRxL * 2 + 4}
                  height={eyeRy * 2 * lidCutRatio}
                  fill={baseSkin}
                  stroke={ink}
                  strokeWidth={thinInk}
                />
              ) : null}
            </g>

            <g clipPath={`url(#${idPrefix}-eyeR)`}>
              <circle
                cx={rx + localPupilX * 0.9}
                cy={eyeY + 0.5}
                r={emotion === "shocked" ? 4.4 : 5.6}
                fill={traits.species === "robot" ? "#38BDF8" : "#181412"}
              />
              <circle cx={rx + localPupilX * 0.9 - 1.8} cy={eyeY - 2} r="1.7" fill="#FFFFFF" />
              {lidCutRatio > 0 ? (
                <rect
                  x={rx - eyeRxR - 2}
                  y={eyeY - eyeRy - 2}
                  width={eyeRxR * 2 + 4}
                  height={eyeRy * 2 * lidCutRatio}
                  fill={baseSkin}
                  stroke={ink}
                  strokeWidth={thinInk}
                />
              ) : null}
            </g>

            {/* Re-ink outer eye contour cleanly */}
            <ellipse cx={lx} cy={eyeY} rx={eyeRxL} ry={eyeRy} fill="none" stroke={ink} strokeWidth={thinInk} />
            <ellipse cx={rx} cy={eyeY} rx={eyeRxR} ry={eyeRy} fill="none" stroke={ink} strokeWidth={thinInk} />
          </g>
        )}

        {/* Glasses / Sunglasses in 3/4 */}
        {traits.glasses === "glasses" ? (
          <g>
            <rect x={lx - 19} y={eyeY - 13} width="38" height="26" rx="6" fill="rgba(255,255,255,0.16)" stroke={ink} strokeWidth="3.2" />
            <rect x={rx - 15} y={eyeY - 13} width="32" height="26" rx="6" fill="rgba(255,255,255,0.16)" stroke={ink} strokeWidth="3.2" />
            <line x1={lx + 19} y1={eyeY - 2} x2={rx - 15} y2={eyeY - 2} stroke={ink} strokeWidth="3.2" />
            <line x1="218" y1={eyeY - 4} x2={lx - 19} y2={eyeY - 4} stroke={ink} strokeWidth="3.0" />
          </g>
        ) : null}
        {traits.glasses === "shades" ? (
          <g>
            <rect x={lx - 20} y={eyeY - 13} width="40" height="26" rx="7" fill="#0F172A" stroke={ink} strokeWidth="3.2" />
            <rect x={rx - 16} y={eyeY - 13} width="34" height="26" rx="7" fill="#0F172A" stroke={ink} strokeWidth="3.2" />
            <line x1={lx + 20} y1={eyeY - 2} x2={rx - 16} y2={eyeY - 2} stroke={ink} strokeWidth="3.6" />
            <line x1="218" y1={eyeY - 4} x2={lx - 20} y2={eyeY - 4} stroke={ink} strokeWidth="3.2" />
            <line x1={lx - 10} y1={eyeY - 8} x2={lx - 1} y2={eyeY + 6} stroke="#FFFFFF" strokeWidth="2.5" opacity="0.55" />
            <line x1={rx - 8} y1={eyeY - 8} x2={rx + 1} y2={eyeY + 6} stroke="#FFFFFF" strokeWidth="2.5" opacity="0.55" />
          </g>
        ) : null}
      </g>
    );
  };

  // Drawn Cartoon Lips + Rhubarb Phonemes (A..H, X) & Expressive Emotions
  const renderMouth = () => {
    const mx = 322;
    const my = 249;

    const renderLipWrappedOpenMouth = (
      halfW: number,
      topDrop: number,
      botDrop: number,
      teethH = 6,
      showTongue = true,
      showBottomTeeth = false
    ) => {
      // Smooth wide D/oval cubic bottom curve so open mouths stay rounded like TV animation (never a sharp V)
      const cX = halfW * 0.68;
      return (
        <g>
          {/* Dark Mouth Cavity */}
          <path
            d={`M ${mx - halfW} ${my} Q ${mx} ${my + topDrop} ${mx + halfW} ${my} C ${mx + cX} ${my + botDrop}, ${mx - cX} ${my + botDrop}, ${mx - halfW} ${my} Z`}
            fill="#4A0B14"
          />
          {/* Upper Curved Teeth */}
          {teethH > 0 ? (
            <path
              d={`M ${mx - halfW * 0.8} ${my + 1} Q ${mx} ${my + topDrop * 0.7 + 1} ${mx + halfW * 0.8} ${my + 1} L ${mx + halfW * 0.74} ${my + teethH + 1} Q ${mx} ${my + teethH + 3} ${mx - halfW * 0.74} ${my + teethH + 1} Z`}
              fill="#FFFFFF"
              stroke={ink}
              strokeWidth="1.4"
            />
          ) : null}
          {/* Lower Teeth */}
          {showBottomTeeth ? (
            <path
              d={`M ${mx - halfW * 0.68} ${my + botDrop * 0.78} C ${mx - cX * 0.5} ${my + botDrop * 0.92}, ${mx + cX * 0.5} ${my + botDrop * 0.92}, ${mx + halfW * 0.68} ${my + botDrop * 0.78} L ${mx + halfW * 0.62} ${my + botDrop * 0.6} Q ${mx} ${my + botDrop * 0.68} ${mx - halfW * 0.62} ${my + botDrop * 0.6} Z`}
              fill="#FFFFFF"
            />
          ) : null}
          {/* Rounded Pink Tongue */}
          {showTongue ? (
            <path
              d={`M ${mx - halfW * 0.46} ${my + botDrop * 0.78} Q ${mx} ${my + botDrop * 0.42} ${mx + halfW * 0.46} ${my + botDrop * 0.78} C ${mx + halfW * 0.25} ${my + botDrop * 0.94}, ${mx - halfW * 0.25} ${my + botDrop * 0.94}, ${mx - halfW * 0.46} ${my + botDrop * 0.78} Z`}
              fill="#EB6B88"
              stroke={ink}
              strokeWidth="1.4"
            />
          ) : null}
          {/* Upper Sculpted Lip */}
          <path
            d={`M ${mx - halfW - 3} ${my + 1} Q ${mx - halfW * 0.3} ${my - 7} ${mx} ${my - 4} Q ${mx + halfW * 0.35} ${my - 7} ${mx + halfW + 3} ${my + 1} Q ${mx} ${my + topDrop} ${mx - halfW - 3} ${my + 1} Z`}
            fill={lipUpper}
            stroke={ink}
            strokeWidth={thinInk}
            strokeLinejoin="round"
          />
          {/* Lower Sculpted Lip wrapping snugly beneath mouth opening */}
          <path
            d={`M ${mx - halfW - 2} ${my + 1} C ${mx - cX} ${my + botDrop}, ${mx + cX} ${my + botDrop}, ${mx + halfW + 2} ${my + 1} C ${mx + cX * 0.9} ${my + botDrop + 7}, ${mx - cX * 0.9} ${my + botDrop + 7}, ${mx - halfW - 2} ${my + 1} Z`}
            fill={lipColor}
            stroke={ink}
            strokeWidth={thinInk}
            strokeLinejoin="round"
          />
        </g>
      );
    };

    const renderClosedLips = (curveOffset = 3, smileLift = 0) => (
      <g>
        <path
          d={`M ${mx - 22} ${my + smileLift} Q ${mx - 8} ${my - 6} ${mx + 2} ${my - 3} Q ${mx + 12} ${my - 6} ${mx + 21} ${my + smileLift} Q ${mx} ${my + curveOffset} ${mx - 22} ${my + smileLift} Z`}
          fill={lipUpper}
          stroke={ink}
          strokeWidth={thinInk}
          strokeLinejoin="round"
        />
        <path
          d={`M ${mx - 20} ${my + smileLift} Q ${mx} ${my + curveOffset} ${mx + 19} ${my + smileLift} C ${mx + 12} ${my + curveOffset + 8}, ${mx - 12} ${my + curveOffset + 8}, ${mx - 20} ${my + smileLift} Z`}
          fill={lipColor}
          stroke={ink}
          strokeWidth={thinInk}
          strokeLinejoin="round"
        />
      </g>
    );

    // 1. Frame-accurate Rhubarb Phoneme shapes
    if (
      phonemeMouth &&
      isSpeaking &&
      emotion !== "shocked" &&
      emotion !== "screaming" &&
      !(emotion === "laughing" && mouthDrive > 0.72)
    ) {
      if (phonemeMouth === "A") return renderClosedLips(2, 0);
      if (phonemeMouth === "B") return renderLipWrappedOpenMouth(22, -2, 10, 6, false, false);
      if (phonemeMouth === "C") return renderLipWrappedOpenMouth(24, -2, 16, 6, true, false);
      if (phonemeMouth === "D") return renderLipWrappedOpenMouth(27, -3, 24, 7, true, true);
      if (phonemeMouth === "E") return renderLipWrappedOpenMouth(15, -2, 18, 4, true, false);
      if (phonemeMouth === "F") return renderLipWrappedOpenMouth(21, -2, 9, 5, false, false);
      if (phonemeMouth === "G") return renderLipWrappedOpenMouth(21, -2, 16, 5, true, false);
      if (phonemeMouth === "H") return renderLipWrappedOpenMouth(12, -2, 14, 3, true, false);
    }

    // 2. Emotional & Envelope-driven Mouths
    if (emotion === "shocked" || emotion === "screaming") {
      const openDrop = 22 + mouthDrive * 10;
      return renderLipWrappedOpenMouth(26, -3, openDrop, 6, true, true);
    }
    if (emotion === "laughing") {
      const openDrop = 16 + mouthDrive * 7;
      return renderLipWrappedOpenMouth(26, -2, openDrop, 6, true, false);
    }
    if (isSpeaking && mouthDrive > 0.56) {
      return renderLipWrappedOpenMouth(25, -2, 19, 6, true, false);
    }
    if (isSpeaking && mouthDrive > 0.25) {
      return renderLipWrappedOpenMouth(20, -2, 12, 5, false, false);
    }
    if (emotion === "smug") return renderClosedLips(4, -3);
    if (emotion === "deadpan") return renderClosedLips(1, 1);
    return renderClosedLips(3, -1.5);
  };

  // Sculpted 3/4 Hairstyles & Hats
  const renderHairAndHat = () => {
    const hc = traits.hairColor || "#18181B";
    const hShade = shadeHex(hc, 0.72);
    const hatC = traits.hatColor || shirtAccent || "#FACC15";
    const hStyle = traits.hairStyle || "curly-top";

    const headbandEl = traits.headband ? (
      <path
        d="M 218 142 C 254 128, 326 132, 368 144 L 368 158 C 324 146, 254 144, 218 156 Z"
        fill={shirtAccent}
        stroke={ink}
        strokeWidth={thinInk}
      />
    ) : null;

    if (hStyle === "cap-backwards") {
      return (
        <g>
          {/* Temple hair */}
          <path d="M 216 146 L 236 146 L 234 196 L 218 202 Z" fill={hc} stroke={ink} strokeWidth={thinInk} />
          {/* Backwards brim trailing behind left */}
          <path d="M 218 128 C 166 132, 148 150, 152 162 L 222 152 Z" fill={shadeHex(hatC, 0.84)} stroke={ink} strokeWidth={inkW} />
          <path
            d="M 214 144 C 216 84, 272 72, 324 76 C 358 80, 372 104, 370 138 L 328 138 C 314 124, 286 126, 274 144 Z"
            fill={hatC}
            stroke={ink}
            strokeWidth={inkW}
            strokeLinejoin="round"
          />
        </g>
      );
    }

    if (hStyle === "cap-forwards") {
      return (
        <g>
          <path
            d="M 214 144 C 216 84, 272 72, 324 76 C 358 80, 372 104, 370 138 Z"
            fill={hatC}
            stroke={ink}
            strokeWidth={inkW}
          />
          <path d="M 248 138 C 308 118, 378 122, 412 146 C 378 156, 306 150, 248 138 Z" fill={shadeHex(hatC, 0.82)} stroke={ink} strokeWidth={inkW} />
        </g>
      );
    }

    if (hStyle === "beanie") {
      return (
        <g>
          <path d="M 214 144 C 218 76, 278 68, 328 74 C 362 80, 372 110, 370 144 Z" fill={hatC} stroke={ink} strokeWidth={inkW} />
          <rect x="210" y="128" width="164" height="24" rx="10" fill={shadeHex(hatC, 0.82)} stroke={ink} strokeWidth={inkW} />
        </g>
      );
    }

    if (hStyle === "hoodie-up") {
      return (
        <path
          d="M 192 310 C 176 200, 186 98, 250 74 C 324 62, 378 96, 376 168 C 362 124, 308 112, 260 124 C 228 136, 224 232, 226 308 Z"
          fill={shirtColor}
          stroke={ink}
          strokeWidth={inkW}
        />
      );
    }

    if (hStyle === "braids" || hStyle === "dreads") {
      // Sculpted cornrows / dreads flowing cleanly back & behind neck (modeled after ref_3.jpg)
      const isBraids = hStyle === "braids";
      return (
        <g>
          {/* Trailing locs behind ear/neck */}
          {[-2, 0, 2, 4].map((o, idx) => (
            <path
              key={idx}
              d={`M ${214 + o * 2} ${156 + idx * 14} C ${194 + o} ${194 + idx * 10}, ${196 + o} ${248 + idx * 8}, ${206 + o} ${292 + idx * 6}`}
              fill="none"
              stroke={hc}
              strokeWidth={isBraids ? 9 : 13}
              strokeLinecap="round"
            />
          ))}
          {[-2, 0, 2, 4].map((o, idx) => (
            <path
              key={`ink-${idx}`}
              d={`M ${214 + o * 2} ${156 + idx * 14} C ${194 + o} ${194 + idx * 10}, ${196 + o} ${248 + idx * 8}, ${206 + o} ${292 + idx * 6}`}
              fill="none"
              stroke={ink}
              strokeWidth="2.2"
              strokeLinecap="round"
              opacity="0.55"
            />
          ))}
          {/* Fitted hair cap following 3/4 hairline */}
          <path
            d="M 212 198 C 210 112, 248 80, 306 82 C 344 84, 366 106, 370 138 C 350 118, 308 110, 272 120 C 244 130, 232 162, 230 198 Z"
            fill={hc}
            stroke={ink}
            strokeWidth={inkW}
            strokeLinejoin="round"
          />
          {/* Crisp part lines along scalp */}
          <path d="M 234 110 Q 288 94 334 106" fill="none" stroke={baseSkin} strokeWidth="2.2" opacity="0.65" />
          <path d="M 226 128 Q 282 108 342 118" fill="none" stroke={baseSkin} strokeWidth="2.2" opacity="0.65" />
          {headbandEl}
        </g>
      );
    }

    if (hStyle === "buzz") {
      // Barbershop sharp edge-up hairline (ref_5.jpg LeBron right)
      return (
        <g>
          <path
            d="M 212 204 C 210 112, 248 82, 306 84 C 344 86, 366 106, 370 134 C 344 126, 294 126, 260 130 L 256 156 L 232 162 L 230 202 Z"
            fill={hc}
            stroke={ink}
            strokeWidth={thinInk}
            strokeLinejoin="round"
          />
          {headbandEl}
        </g>
      );
    }

    if (hStyle === "afro") {
      return (
        <g>
          <path
            d="M 206 206 C 174 176, 174 104, 224 72 C 276 42, 356 64, 374 122 C 354 114, 306 112, 266 124 C 238 136, 228 170, 228 202 Z"
            fill={hc}
            stroke={ink}
            strokeWidth={inkW}
            strokeLinejoin="round"
          />
          <path d="M 230 78 Q 252 62 276 74" fill="none" stroke={hShade} strokeWidth="2.4" />
          {headbandEl}
        </g>
      );
    }

    // Default textured adult spiky / wavy / curly-top (modeled after ref_5.jpg left)
    const spikyTop = hStyle === "spiky";
    return (
      <g>
        <path
          d={
            spikyTop
              ? "M 214 202 L 204 166 L 210 132 L 204 108 L 232 94 L 246 72 L 284 86 L 314 66 L 336 90 L 368 82 L 362 116 L 372 134 C 346 118, 292 118, 260 128 C 242 136, 232 166, 230 200 Z"
              : "M 212 204 C 204 148, 214 82, 276 74 C 334 66, 372 94, 372 138 C 348 118, 298 114, 260 128 C 242 138, 232 168, 230 202 Z"
          }
          fill={hc}
          stroke={ink}
          strokeWidth={inkW}
          strokeLinejoin="round"
        />
        {/* Clean internal ink hair-texture lines */}
        <path d="M 236 102 Q 282 88 328 104" fill="none" stroke={hShade} strokeWidth="2.2" strokeLinecap="round" />
        <path d="M 224 134 Q 248 116 292 116" fill="none" stroke={hShade} strokeWidth="2.0" strokeLinecap="round" />
        {headbandEl}
      </g>
    );
  };

  // Sculpted 3/4 Facial Hair
  const renderFacialHair = () => {
    const fc = traits.hairColor || "#18181B";
    if (traits.facialHair === "beard") {
      // Sculpted jaw-to-chin beard + neat mustache (modeled after ref_5.jpg right)
      return (
        <g>
          <path
            d="M 220 200 L 232 202 C 240 248, 262 274, 298 274 L 302 252 Q 324 244 352 252 L 358 274 C 350 302, 332 314, 304 314 C 260 314, 224 294, 218 258 Z"
            fill={fc}
            stroke={ink}
            strokeWidth={thinInk}
            strokeLinejoin="round"
          />
          <path d="M 294 242 Q 324 232 350 242 L 348 248 Q 324 238 296 248 Z" fill={fc} stroke={ink} strokeWidth="1.6" />
        </g>
      );
    }
    if (traits.facialHair === "goatee") {
      // Tapered jawline strap & chin goatee (modeled after ref_3.jpg)
      return (
        <g>
          <path
            d="M 224 226 L 232 228 C 238 266, 262 292, 296 296 C 318 298, 334 292, 342 284 L 338 302 C 316 312, 262 308, 230 278 C 222 264, 222 244, 224 226 Z"
            fill={fc}
            stroke={ink}
            strokeWidth="1.8"
          />
          <path d="M 300 242 Q 324 234 346 242" fill="none" stroke={fc} strokeWidth="3.2" strokeLinecap="round" />
        </g>
      );
    }
    if (traits.facialHair === "stubble") {
      // Crisp 5 o'clock shadow jaw wrap (modeled after ref_5.jpg left)
      return (
        <path
          d="M 222 208 L 232 208 C 238 250, 268 278, 314 278 C 338 278, 356 268, 362 254 L 356 276 C 344 300, 324 310, 298 308 C 254 306, 224 286, 220 250 Z"
          fill={fc}
          opacity="0.34"
          stroke={ink}
          strokeWidth="1.6"
        />
      );
    }
    if (traits.facialHair === "mustache") {
      return (
        <path
          d="M 294 242 Q 324 230 350 244 Q 324 246 294 242 Z"
          fill={fc}
          stroke={ink}
          strokeWidth="2"
        />
      );
    }
    return null;
  };

  // Sculpted 3/4 Adult Head + Hair + Features
  const renderHead = () => {
    const animalEars =
      traits.species === "fox" || traits.species === "cat" ? (
        <g>
          <polygon points="222,126 206,56 266,94" fill={baseSkin} stroke={ink} strokeWidth={inkW} strokeLinejoin="round" />
          <polygon points="224,116 214,72 254,96" fill={speciesColors.innerEar} />
          <polygon points="326,96 364,54 360,122" fill={baseSkin} stroke={ink} strokeWidth={inkW} strokeLinejoin="round" />
          <polygon points="332,96 356,70 354,112" fill={speciesColors.innerEar} />
        </g>
      ) : traits.species === "bear" || traits.species === "panda" ? (
        <g>
          <circle cx="222" cy="96" r="24" fill={speciesColors.innerEar} stroke={ink} strokeWidth={inkW} />
          <circle cx="352" cy="98" r="22" fill={speciesColors.innerEar} stroke={ink} strokeWidth={inkW} />
        </g>
      ) : traits.species === "bulldog" ? (
        <g>
          <ellipse cx="208" cy="144" rx="16" ry="28" transform="rotate(-14 208 144)" fill={speciesColors.innerEar} stroke={ink} strokeWidth={inkW} />
        </g>
      ) : traits.species === "alien" ? (
        <g>
          <line x1="292" y1="86" x2="292" y2="50" stroke={ink} strokeWidth="4" />
          <circle cx="292" cy="46" r="10" fill="#FACC15" stroke={ink} strokeWidth={thinInk} />
        </g>
      ) : null;

    return (
      <g
        transform={`translate(292, 310) scale(${headScaleMult}) rotate(${headNodDeg.toFixed(
          2
        )}) translate(-292, -310) translate(0, ${talkBob.toFixed(1)})`}
      >
        {animalEars}

        {/* Headband band over forehead/back */}
        {traits.headphones ? (
          <path d="M 206 196 C 204 80, 260 64, 328 72 C 352 76, 368 94, 370 118" fill="none" stroke="#1E293B" strokeWidth="14" strokeLinecap="round" />
        ) : null}

        {/* 3/4 Sculpted Adult Skull & Jaw Contour */}
        <path
          d={
            mode === "south-park"
              ? "M 218 186 C 218 96, 264 86, 316 90 C 354 94, 372 130, 370 198 C 368 276, 344 308, 294 310 C 242 310, 218 268, 218 186 Z"
              : "M 218 175 C 218 96, 260 84, 308 88 C 350 92, 370 118, 372 155 C 374 176, 376 198, 369 216 C 375 232, 372 252, 360 268 C 352 292, 336 306, 310 308 C 272 312, 236 294, 222 262 L 218 232 C 214 210, 214 192, 218 175 Z"
          }
          fill={baseSkin}
          stroke={ink}
          strokeWidth={inkW}
          strokeLinejoin="round"
        />

        {/* Back-of-jawline & temple subtle hard cel shadow */}
        <path
          d="M 218 228 C 228 270, 260 296, 306 304 C 270 310, 234 292, 220 260 Z"
          fill={skinShadow}
        />

        {/* Panda Eye Patches if panda */}
        {traits.species === "panda" ? (
          <g>
            <ellipse cx="286" cy="176" rx="22" ry="18" transform="rotate(-10 286 176)" fill="#111827" />
            <ellipse cx="342" cy="174" rx="18" ry="16" transform="rotate(8 342 174)" fill="#111827" />
          </g>
        ) : null}

        {renderHairAndHat()}

        {/* Trailing Left Ear + Helix Stroke */}
        {!isAnimal ? (
          <g>
            <path
              d="M 222 198 C 194 190, 188 226, 202 246 C 210 258, 224 252, 224 236"
              fill={baseSkin}
              stroke={ink}
              strokeWidth={inkW}
              strokeLinejoin="round"
            />
            <path
              d="M 214 208 C 204 208, 200 226, 212 238"
              fill="none"
              stroke={ink}
              strokeWidth={thinInk}
              strokeLinecap="round"
            />
          </g>
        ) : null}

        {/* Facial Hair wraps below nose/around mouth */}
        {renderFacialHair()}

        {/* Nose, Eyes, Lips */}
        {renderNose()}
        {renderEyesAndBrows()}
        <g transform={`translate(0, ${jawDropPx.toFixed(1)})`}>{renderMouth()}</g>

        {/* Headphones Earcup on visible side */}
        {traits.headphones ? (
          <g>
            <rect x="192" y="182" width="32" height="72" rx="14" fill="#334155" stroke={ink} strokeWidth={inkW} />
            <circle cx="208" cy="218" r="9" fill={shirtAccent} stroke={ink} strokeWidth="2" />
          </g>
        ) : null}

        {/* Subtle Angry Forehead Vein */}
        {emotion === "angry" ? (
          <path d="M 248 118 L 256 126 L 248 134 M 266 118 L 258 126 L 266 134" fill="none" stroke="#EF4444" strokeWidth="3.5" strokeLinecap="round" />
        ) : null}
      </g>
    );
  };

  return (
    <svg
      viewBox="0 0 600 1050"
      width="100%"
      height="100%"
      style={{
        display: "block",
        overflow: "visible",
        transform: scale !== 1 ? `scale(${scale})` : undefined,
      }}
    >
      <g transform={isMirrored ? "translate(600, 0) scale(-1, 1)" : undefined}>
        {renderBackArm()}
        {renderTorsoAndLower()}
        {renderFrontArm()}
        {renderHead()}
      </g>
    </svg>
  );
};
