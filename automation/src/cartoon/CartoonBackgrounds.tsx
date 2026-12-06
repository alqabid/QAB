import React from "react";
import type { CartoonArtStyle, CartoonSceneRoom } from "../types";

export interface CartoonBackgroundProps {
  frame: number;
  room: CartoonSceneRoom;
  style: CartoonArtStyle;
  palette?: {
    wall?: string;
    accent?: string;
    floor?: string;
  };
  accentColor?: string;
  pulseIntensity?: number;
}

function normalizeBgStyle(style: CartoonArtStyle): "saturday-2d" | "south-park" | "anime-2d" | "comic-book" | "chibi-pop" {
  switch (style) {
    case "spiderverse-3d":
    case "comic-book":
      return "comic-book";
    case "clay-3d":
    case "south-park":
      return "south-park";
    case "anime-3d":
    case "anime-2d":
      return "anime-2d";
    case "vinyl-toy-3d":
    case "chibi-pop":
      return "chibi-pop";
    default:
      return "saturday-2d";
  }
}

export const CartoonBackground: React.FC<CartoonBackgroundProps> = ({
  frame,
  room,
  style,
  palette,
  accentColor = "#FACC15",
  pulseIntensity = 0,
}) => {
  const normStyle = normalizeBgStyle(style);
  const ink = "#11131A";
  const inkW = normStyle === "south-park" ? 4 : normStyle === "comic-book" ? 6 : 5;
  const glowBoost = 0.72 + pulseIntensity * 0.28;

  const wallHex = palette?.wall || "#2A3252";
  const floorHex = palette?.floor || "#3E2C24";
  const accentHex = palette?.accent || accentColor || "#FACC15";

  const renderRoom = () => {
    switch (room) {
      case "gaming-studio": {
        const eqHeights = [36, 72, 54, 88, 60, 44, 78, 50];
        return (
          <g>
            <defs>
              <linearGradient id="bg-gs-wall" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#12142B" />
                <stop offset="68%" stopColor="#1E1B4B" />
                <stop offset="100%" stopColor="#2E1065" />
              </linearGradient>
              <linearGradient id="bg-gs-desk" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#24273A" />
                <stop offset="100%" stopColor="#12131F" />
              </linearGradient>
              <radialGradient id="bg-gs-neon" cx="50%" cy="35%" r="55%">
                <stop offset="0%" stopColor="#EC4899" stopOpacity={0.34 * glowBoost} />
                <stop offset="60%" stopColor="#38BDF8" stopOpacity={0.14 * glowBoost} />
                <stop offset="100%" stopColor="#12142B" stopOpacity="0" />
              </radialGradient>
            </defs>
            <rect width="1080" height="1920" fill="url(#bg-gs-wall)" />
            <rect width="1080" height="1920" fill="url(#bg-gs-neon)" />

            {/* Diagonal wall paneling lines */}
            <line x1="0" y1="220" x2="1080" y2="220" stroke="#312E81" strokeWidth="6" />
            <rect x="65" y="255" width="950" height="44" rx="16" fill="#0F172A" stroke={ink} strokeWidth={inkW} />
            <rect x="75" y="265" width="930" height="12" rx="6" fill="#38BDF8" opacity={glowBoost} />

            {/* Glowing Hexagon LED tiles on left wall */}
            {[
              { x: 220, y: 460, c: "#38BDF8" },
              { x: 325, y: 400, c: "#EC4899" },
              { x: 325, y: 520, c: "#A855F7" },
              { x: 430, y: 460, c: "#22D3EE" },
              { x: 220, y: 580, c: "#FACC15" },
            ].map((h, i) => {
              const op = 0.58 + 0.35 * Math.sin(frame * 0.08 + i * 1.1);
              return (
                <polygon
                  key={i}
                  points={`${h.x},${h.y - 52} ${h.x + 46},${h.y - 26} ${h.x + 46},${h.y + 26} ${h.x},${h.y + 52} ${h.x - 46},${h.y + 26} ${h.x - 46},${h.y - 26}`}
                  fill={h.c}
                  fillOpacity={op * 0.4}
                  stroke={h.c}
                  strokeWidth="7"
                />
              );
            })}

            {/* Framed Neon Play Button / Creator Sign on right wall */}
            <rect x="650" y="370" width="320" height="210" rx="26" fill="#171933" stroke={ink} strokeWidth={inkW} />
            <rect x="668" y="388" width="284" height="174" rx="16" fill="#0B1024" stroke="#EC4899" strokeWidth="6" />
            <polygon points="785,435 855,475 785,515" fill="#FACC15" stroke={ink} strokeWidth="5" />

            {/* Shelf with cartoon trophies & headphones */}
            <rect x="620" y="690" width="380" height="24" rx="6" fill="#334155" stroke={ink} strokeWidth={inkW} />
            <rect x="665" y="615" width="60" height="75" rx="12" fill="#38BDF8" stroke={ink} strokeWidth={inkW} />
            <circle cx="805" cy="645" r="34" fill="#EC4899" stroke={ink} strokeWidth={inkW} />
            <rect x="885" y="595" width="76" height="95" rx="14" fill="#FACC15" stroke={ink} strokeWidth={inkW} />

            {/* Gaming chair silhouette behind desk */}
            <path d="M 380 860 Q 540 780 700 860 L 735 1290 L 345 1290 Z" fill="#1E293B" stroke={ink} strokeWidth={inkW} />
            <path d="M 425 890 Q 540 835 655 890 L 675 1260 L 405 1260 Z" fill="#38BDF8" fillOpacity="0.22" stroke="#38BDF8" strokeWidth="4" />

            {/* Dual Gaming Monitors */}
            <rect x="115" y="885" width="390" height="260" rx="18" fill="#0F172A" stroke={ink} strokeWidth={inkW} />
            <rect x="135" y="905" width="350" height="215" rx="10" fill="#1E1B4B" />
            {eqHeights.map((h, i) => {
              const barH = h + Math.sin(frame * 0.25 + i) * 24;
              return (
                <rect
                  key={i}
                  x={160 + i * 40}
                  y={1100 - barH}
                  width="24"
                  height={barH}
                  rx="6"
                  fill={i % 2 === 0 ? "#38BDF8" : "#FACC15"}
                />
              );
            })}

            <rect x="575" y="885" width="390" height="260" rx="18" fill="#0F172A" stroke={ink} strokeWidth={inkW} />
            <rect x="595" y="905" width="350" height="215" rx="10" fill="#2E1065" />
            <circle cx="770" cy="1012" r="56" fill="none" stroke="#EC4899" strokeWidth="10" />
            <circle cx="770" cy="1012" r="24" fill="#22D3EE" />

            {/* RGB Desk & Floor */}
            <rect x="0" y="1220" width="1080" height="700" fill="url(#bg-gs-desk)" stroke={ink} strokeWidth={inkW} />
            <rect x="0" y="1224" width="1080" height="14" fill="#EC4899" opacity={glowBoost} />
            <rect x="0" y="1390" width="1080" height="530" fill="#0D0F1A" stroke={ink} strokeWidth={inkW} />
          </g>
        );
      }

      case "podcast-desk": {
        return (
          <g>
            <defs>
              <linearGradient id="bg-pd-wall" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#1F1612" />
                <stop offset="70%" stopColor="#3B2316" />
                <stop offset="100%" stopColor="#261710" />
              </linearGradient>
              <radialGradient id="bg-pd-spot" cx="50%" cy="22%" r="60%">
                <stop offset="0%" stopColor="#F59E0B" stopOpacity={0.38 * glowBoost} />
                <stop offset="65%" stopColor="#EA580C" stopOpacity={0.12} />
                <stop offset="100%" stopColor="#1F1612" stopOpacity="0" />
              </radialGradient>
            </defs>
            <rect width="1080" height="1920" fill="url(#bg-pd-wall)" />
            <rect width="1080" height="1920" fill="url(#bg-pd-spot)" />

            {/* Vertical wood acoustic slats */}
            {Array.from({ length: 14 }, (_, i) => (
              <rect
                key={i}
                x={36 + i * 74}
                y={0}
                width="38"
                height="1280"
                rx="6"
                fill="#4A2C1D"
                stroke={ink}
                strokeWidth="4"
                opacity="0.72"
              />
            ))}

            {/* Glowing ON AIR Neon Sign */}
            <rect x="315" y="255" width="450" height="135" rx="28" fill="#181216" stroke="#EF4444" strokeWidth="9" />
            <rect x="330" y="270" width="420" height="105" rx="20" fill="#2A0E12" />
            <text
              x="540"
              y="342"
              textAnchor="middle"
              fill="#FCA5A5"
              stroke="#EF4444"
              strokeWidth="2"
              fontFamily="Impact, sans-serif"
              fontSize="66"
              letterSpacing="8"
            >
              LIVE STUDIO
            </text>

            {/* Acoustic foam diamond tiles left & right */}
            {[155, 925].map((cx) =>
              [520, 690, 860].map((cy, idx) => (
                <rect
                  key={`${cx}-${idx}`}
                  x={cx - 48}
                  y={cy - 48}
                  width="96"
                  height="96"
                  rx="14"
                  transform={`rotate(45 ${cx} ${cy})`}
                  fill="#292524"
                  stroke={ink}
                  strokeWidth={inkW}
                />
              ))
            )}

            {/* Studio Desk + Broadcast Mics */}
            <path d="M 60 1180 L 1020 1180 L 1080 1280 L 0 1280 Z" fill="#78350F" stroke={ink} strokeWidth={inkW} />
            <rect x="0" y="1280" width="1080" height="640" fill="#291710" stroke={ink} strokeWidth={inkW} />

            {/* Left & right boom microphone arms */}
            <path d="M 0 1120 L 210 990 L 300 1030" fill="none" stroke="#18181B" strokeWidth="22" strokeLinecap="round" />
            <rect x="285" y="1005" width="68" height="46" rx="18" fill="#52525B" stroke={ink} strokeWidth={inkW} />
            <path d="M 1080 1120 L 870 990 L 780 1030" fill="none" stroke="#18181B" strokeWidth="22" strokeLinecap="round" />
            <rect x="727" y="1005" width="68" height="46" rx="18" fill="#52525B" stroke={ink} strokeWidth={inkW} />
          </g>
        );
      }

      case "city-street": {
        const cloudDrift = (frame * 0.45) % 1200;
        return (
          <g>
            <defs>
              <linearGradient id="bg-cs-sky" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#1E1B4B" />
                <stop offset="48%" stopColor="#7C2D12" />
                <stop offset="85%" stopColor="#F59E0B" />
                <stop offset="100%" stopColor="#FDE047" />
              </linearGradient>
            </defs>
            <rect width="1080" height="1920" fill="url(#bg-cs-sky)" />

            {/* Big golden twilight sun */}
            <circle cx="540" cy="640" r="220" fill="#FDE047" opacity="0.88" stroke="#F97316" strokeWidth="10" />

            {/* Stylized drifting clouds */}
            <g transform={`translate(${cloudDrift - 240}, 0)`} opacity="0.82">
              <path d="M 90 360 Q 130 315 190 330 Q 245 290 310 330 Q 355 320 385 360 Z" fill="#FDBA74" stroke={ink} strokeWidth="4" />
              <path d="M 650 280 Q 695 235 755 250 Q 810 215 875 255 Q 920 245 945 280 Z" fill="#FED7AA" stroke={ink} strokeWidth="4" />
            </g>

            {/* City skyline silhouettes */}
            <rect x="20" y="540" width="180" height="720" fill="#1E293B" stroke={ink} strokeWidth={inkW} />
            <rect x="215" y="450" width="210" height="810" fill="#0F172A" stroke={ink} strokeWidth={inkW} />
            <rect x="440" y="610" width="180" height="650" fill="#334155" stroke={ink} strokeWidth={inkW} />
            <rect x="640" y="480" width="220" height="780" fill="#1E293B" stroke={ink} strokeWidth={inkW} />
            <rect x="875" y="560" width="190" height="700" fill="#0F172A" stroke={ink} strokeWidth={inkW} />

            {/* Lit cartoon building windows */}
            {[60, 130, 250, 340, 685, 770, 915, 990].map((wx, wi) =>
              [620, 710, 800, 890].map((wy, hi) => (
                <rect
                  key={`${wi}-${hi}`}
                  x={wx}
                  y={wy}
                  width="36"
                  height="46"
                  rx="4"
                  fill={(wi + hi) % 3 === 0 ? "#FACC15" : "#38BDF8"}
                  opacity={(wi + hi) % 2 === 0 ? 0.9 : 0.35}
                  stroke={ink}
                  strokeWidth="3"
                />
              ))
            )}

            {/* Foreground Brick Bodega & Neon Shop Awning */}
            <rect x="0" y="1060" width="1080" height="220" fill="#7F1D1D" stroke={ink} strokeWidth={inkW} />
            <rect x="40" y="1040" width="1000" height="58" rx="12" fill="#EF4444" stroke={ink} strokeWidth={inkW} />

            {/* Warm streetlamp */}
            <rect x="92" y="760" width="22" height="520" fill="#334155" stroke={ink} strokeWidth={inkW} />
            <circle cx="103" cy="755" r="46" fill="#FEF08A" stroke={ink} strokeWidth={inkW} />

            {/* Sidewalk & Asphalt Road */}
            <rect x="0" y="1280" width="1080" height="120" fill="#64748B" stroke={ink} strokeWidth={inkW} />
            <rect x="0" y="1400" width="1080" height="520" fill="#1E293B" stroke={ink} strokeWidth={inkW} />
          </g>
        );
      }

      case "boxing-ring": {
        const crowdBob = Math.sin(frame * 0.22) * 8;
        return (
          <g>
            <defs>
              <linearGradient id="bg-br-arena" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#090D16" />
                <stop offset="65%" stopColor="#1E1B4B" />
                <stop offset="100%" stopColor="#0F172A" />
              </linearGradient>
            </defs>
            <rect width="1080" height="1920" fill="url(#bg-br-arena)" />

            {/* Sweeping arena spotlight beams */}
            <polygon points="180,0 500,1260 60,1260" fill="#38BDF8" opacity={0.18 * glowBoost} />
            <polygon points="540,0 790,1260 290,1260" fill="#FACC15" opacity={0.2 * glowBoost} />
            <polygon points="900,0 1020,1260 580,1260" fill="#EF4444" opacity={0.18 * glowBoost} />

            {/* Overhead Jumbo Scoreboard */}
            <rect x="330" y="95" width="420" height="145" rx="18" fill="#111827" stroke="#FACC15" strokeWidth="6" />
            <rect x="355" y="118" width="370" height="98" rx="10" fill="#1E293B" />

            {/* Animated cartoon crowd silhouettes */}
            <g transform={`translate(0, ${crowdBob.toFixed(1)})`}>
              {Array.from({ length: 12 }, (_, i) => (
                <g key={i}>
                  <circle cx={45 + i * 92} cy={1045 + (i % 2) * 18} r="36" fill="#0F172A" stroke="#334155" strokeWidth="3" />
                  <rect x={5 + i * 92} y={1075 + (i % 2) * 18} width="80" height="140" rx="28" fill="#0F172A" />
                </g>
              ))}
            </g>

            {/* Ring Corner Posts */}
            <rect x="24" y="640" width="66" height="620" rx="14" fill="#DC2626" stroke={ink} strokeWidth={inkW} />
            <rect x="990" y="640" width="66" height="620" rx="14" fill="#2563EB" stroke={ink} strokeWidth={inkW} />

            {/* Tensioned Ring Ropes */}
            <line x1="90" y1="740" x2="990" y2="740" stroke="#EF4444" strokeWidth="18" />
            <line x1="90" y1="740" x2="990" y2="740" stroke={ink} strokeWidth="4" />
            <line x1="90" y1="880" x2="990" y2="880" stroke="#F8FAFC" strokeWidth="18" />
            <line x1="90" y1="880" x2="990" y2="880" stroke={ink} strokeWidth="4" />
            <line x1="90" y1="1020" x2="990" y2="1020" stroke="#3B82F6" strokeWidth="18" />
            <line x1="90" y1="1020" x2="990" y2="1020" stroke={ink} strokeWidth="4" />

            {/* Ring Canvas & Apron */}
            <rect x="0" y="1200" width="1080" height="720" fill="#1D4ED8" stroke={ink} strokeWidth={inkW} />
            <rect x="0" y="1285" width="1080" height="635" fill="#0F172A" stroke={ink} strokeWidth={inkW} />
          </g>
        );
      }

      case "space-station": {
        return (
          <g>
            <defs>
              <linearGradient id="bg-sp-void" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#040714" />
                <stop offset="70%" stopColor="#0F172A" />
                <stop offset="100%" stopColor="#1E1B4B" />
              </linearGradient>
              <radialGradient id="bg-sp-planet" cx="35%" cy="35%" r="65%">
                <stop offset="0%" stopColor="#38BDF8" />
                <stop offset="60%" stopColor="#2563EB" />
                <stop offset="100%" stopColor="#1E1B4B" />
              </radialGradient>
            </defs>
            <rect width="1080" height="1920" fill="url(#bg-sp-void)" />

            {/* Twinkling stars */}
            {Array.from({ length: 28 }, (_, i) => {
              const sx = (i * 193 + 70) % 1020 + 30;
              const sy = (i * 137 + 90) % 980 + 40;
              const r = 3 + (i % 4) * 1.6;
              return (
                <circle
                  key={i}
                  cx={sx}
                  cy={sy}
                  r={r}
                  fill="#F8FAFC"
                  opacity={0.45 + 0.5 * Math.abs(Math.sin(frame * 0.08 + i))}
                />
              );
            })}

            {/* Huge Ringed Planet outside viewport */}
            <circle cx="760" cy="460" r="195" fill="url(#bg-sp-planet)" stroke={ink} strokeWidth={inkW} />
            <ellipse
              cx="760"
              cy="470"
              rx="320"
              ry="62"
              fill="none"
              stroke="#FACC15"
              strokeWidth="20"
              transform="rotate(-18 760 470)"
              opacity="0.86"
            />

            {/* Small Moon */}
            <circle cx="230" cy="390" r="78" fill="#A855F7" stroke={ink} strokeWidth={inkW} />
            <circle cx="205" cy="370" r="18" fill="#7E22CE" />
            <circle cx="255" cy="415" r="14" fill="#7E22CE" />

            {/* Spaceship Cockpit Frame */}
            <path d="M 0 0 L 1080 0 L 1080 1920 L 0 1920 Z M 85 170 L 995 170 L 1030 1160 L 50 1160 Z" fill="#1E293B" fillRule="evenodd" stroke={ink} strokeWidth={inkW} />

            {/* Console Displays */}
            <rect x="0" y="1160" width="1080" height="760" fill="#0F172A" stroke={ink} strokeWidth={inkW} />
            <rect x="80" y="1210" width="380" height="120" rx="18" fill="#020617" stroke="#22D3EE" strokeWidth="6" />
            <rect x="620" y="1210" width="380" height="120" rx="18" fill="#020617" stroke="#EC4899" strokeWidth="6" />
            <rect x="120" y="1250" width="220" height="22" rx="10" fill="#22D3EE" />
            <rect x="660" y="1250" width="260" height="22" rx="10" fill="#FACC15" />
          </g>
        );
      }

      case "living-room":
      default: {
        // Warm vibrant animated hangout / creator living room
        return (
          <g>
            <defs>
              <linearGradient id="bg-lr-wall" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={wallHex} />
                <stop offset="72%" stopColor="#1E2542" />
                <stop offset="100%" stopColor="#14182B" />
              </linearGradient>
              <radialGradient id="bg-lr-lamp" cx="22%" cy="30%" r="55%">
                <stop offset="0%" stopColor="#FACC15" stopOpacity={0.28 * glowBoost} />
                <stop offset="70%" stopColor={accentHex} stopOpacity="0.08" />
                <stop offset="100%" stopColor="#1E2542" stopOpacity="0" />
              </radialGradient>
            </defs>
            <rect width="1080" height="1920" fill="url(#bg-lr-wall)" />
            <rect width="1080" height="1920" fill="url(#bg-lr-lamp)" />

            {/* Subtle ceiling molding */}
            <rect x="0" y="0" width="1080" height="68" fill="#171C33" stroke={ink} strokeWidth={inkW} />

            {/* Left Window looking out at stylized night/sunset skyline */}
            <rect x="68" y="255" width="305" height="390" rx="22" fill="#0F172A" stroke={ink} strokeWidth={inkW} />
            <rect x="86" y="273" width="269" height="354" rx="14" fill="#312E81" />
            <circle cx="285" cy="340" r="36" fill="#FDE047" />
            <rect x="100" y="450" width="75" height="177" fill="#1E1B4B" />
            <rect x="190" y="405" width="85" height="222" fill="#0F172A" />
            <rect x="285" y="470" width="60" height="157" fill="#1E293B" />
            <line x1="220" y1="273" x2="220" y2="627" stroke={ink} strokeWidth="7" />
            <line x1="86" y1="450" x2="355" y2="450" stroke={ink} strokeWidth="7" />

            {/* Center Creator Plaque Frames */}
            {[445, 585].map((px, idx) => (
              <g key={idx}>
                <rect x={px} y="310" width="110" height="140" rx="14" fill="#0F172A" stroke={ink} strokeWidth={inkW} />
                <rect x={px + 14} y="324" width="82" height="112" rx="8" fill={idx === 0 ? "#FACC15" : "#E2E8F0"} />
                <polygon
                  points={`${px + 45},362 ${px + 75},380 ${px + 45},398`}
                  fill="#111827"
                />
              </g>
            ))}

            {/* Right Neon Crown / Poster Wall Art */}
            <rect x="755" y="260" width="255" height="215" rx="22" fill="#171C33" stroke={ink} strokeWidth={inkW} />
            <rect x="773" y="278" width="219" height="179" rx="14" fill="#0B1024" stroke={accentHex} strokeWidth="5" />
            <polygon
              points="825,410 838,340 882,375 940,340 935,410"
              fill={accentHex}
              stroke={ink}
              strokeWidth="4"
            />

            {/* Retro Arcade Cabinet silhouette left side */}
            <path d="M 45 780 L 235 780 L 265 920 L 265 1250 L 45 1250 Z" fill="#0EA5E9" stroke={ink} strokeWidth={inkW} />
            <rect x="75" y="810" width="135" height="44" rx="8" fill="#FACC15" stroke={ink} strokeWidth="4" />
            <rect x="78" y="875" width="142" height="115" rx="10" fill="#0F172A" stroke={ink} strokeWidth="5" />

            {/* Cozy Lounge Couch in Center-Right */}
            <rect x="330" y="965" width="690" height="215" rx="44" fill="#DC2626" stroke={ink} strokeWidth={inkW} />
            <rect x="305" y="1065" width="740" height="165" rx="34" fill="#EF4444" stroke={ink} strokeWidth={inkW} />
            <rect x="430" y="995" width="120" height="90" rx="20" fill="#FACC15" stroke={ink} strokeWidth={inkW} />
            <rect x="810" y="995" width="120" height="90" rx="20" fill="#38BDF8" stroke={ink} strokeWidth={inkW} />

            {/* Wainscoting & Warm Wood Floor */}
            <rect x="0" y="1215" width="1080" height="705" fill={floorHex} stroke={ink} strokeWidth={inkW} />
            <ellipse cx="540" cy="1475" rx="430" ry="125" fill="#1E293B" stroke={accentHex} strokeWidth="8" opacity="0.88" />
          </g>
        );
      }
    }
  };

  return (
    <svg
      viewBox="0 0 1080 1920"
      width="100%"
      height="100%"
      preserveAspectRatio="xMidYMid slice"
      style={{ display: "block" }}
    >
      {renderRoom()}

      {/* Style-specific texture overlay */}
      {normStyle === "comic-book" ? (
        <g opacity="0.16">
          <defs>
            <pattern id="comic-dots-bg" width="22" height="22" patternUnits="userSpaceOnUse">
              <circle cx="6" cy="6" r="3" fill="#000000" />
            </pattern>
          </defs>
          <rect width="1080" height="1920" fill="url(#comic-dots-bg)" />
        </g>
      ) : null}

      {normStyle === "anime-2d" ? (
        <radialGradient id="anime-rim-bg" cx="50%" cy="45%" r="60%">
          <stop offset="40%" stopColor="#FFFFFF" stopOpacity="0" />
          <stop offset="100%" stopColor="#090D16" stopOpacity="0.42" />
        </radialGradient>
      ) : null}
      {normStyle === "anime-2d" ? (
        <rect width="1080" height="1920" fill="url(#anime-rim-bg)" />
      ) : null}
    </svg>
  );
};
