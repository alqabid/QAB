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

function normalizeBgStyle(
  style: CartoonArtStyle
): "saturday-2d" | "south-park" | "anime-2d" | "comic-book" | "chibi-pop" {
  switch (style) {
    case "spiderverse-3d":
    case "comic-book":
      return "comic-book";
    case "clay-3d":
    case "south-park":
      return "south-park";
    case "anime-3d":
    case "anime-2d":
    case "neural-anime":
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
  const inkW = normStyle === "comic-book" ? 3.2 : 2.6;
  const glowBoost = 0.78 + pulseIntensity * 0.22;

  const wallHex = palette?.wall || "#344166";
  const floorHex = palette?.floor || "#CFA06B";
  const accentHex = palette?.accent || accentColor || "#FACC15";

  const renderRoom = () => {
    switch (room) {
      case "court-arena": {
        return (
          <g>
            <defs>
              <linearGradient id="bg-ca-ribbon" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#6D28D9" />
                <stop offset="52%" stopColor="#FACC15" />
                <stop offset="100%" stopColor="#9333EA" />
              </linearGradient>
              <linearGradient id="bg-ca-wood" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#EAC18D" />
                <stop offset="100%" stopColor="#D4A268" />
              </linearGradient>
              {/* Crisp repeating stadium theater seats pattern (fast SVG pattern) */}
              <pattern id="bg-ca-seats" width="52" height="58" patternUnits="userSpaceOnUse">
                <rect x="0" y="0" width="52" height="58" fill="#4B4F58" />
                <rect x="4" y="6" width="44" height="36" rx="10" fill="#32353D" stroke={ink} strokeWidth="2.2" />
                <rect x="8" y="10" width="36" height="10" rx="5" fill="#454954" />
                <rect x="2" y="34" width="48" height="16" rx="4" fill="#23262E" stroke={ink} strokeWidth="2" />
              </pattern>
            </defs>

            {/* Upper Arena Concrete Bowl Wall */}
            <rect width="1080" height="1320" fill="#8C877E" />
            <polygon points="0,0 1080,115 1080,440 0,320" fill="#A19B90" stroke={ink} strokeWidth={inkW} />

            {/* Angled Concrete Vomitory Pillars */}
            <polygon points="180,20 260,30 260,260 180,250" fill="#C9BFAA" stroke={ink} strokeWidth={inkW} />
            <polygon points="260,30 305,65 305,275 260,260" fill="#7D766B" stroke={ink} strokeWidth={inkW} />
            <polygon points="620,65 700,74 700,310 620,300" fill="#C9BFAA" stroke={ink} strokeWidth={inkW} />
            <polygon points="700,74 745,108 745,322 700,310" fill="#7D766B" stroke={ink} strokeWidth={inkW} />

            {/* Upper & Mid Bowl Arena Seating Tiers */}
            <polygon points="0,180 1080,295 1080,680 0,540" fill="url(#bg-ca-seats)" stroke={ink} strokeWidth={inkW} />

            {/* Upper LED Fascia Ribbon */}
            <polygon points="0,280 1080,395 1080,470 0,355" fill="url(#bg-ca-ribbon)" stroke={ink} strokeWidth={inkW} />
            <line x1="0" y1="292" x2="1080" y2="407" stroke="#FFFFFF" strokeWidth="2.5" opacity="0.55" />

            {/* Lower Bowl Stadium Seating */}
            <polygon points="0,565 1080,640 1080,1265 0,1235" fill="url(#bg-ca-seats)" stroke={ink} strokeWidth={inkW} />

            {/* Mid Arena Purple/Gold LED Ribbon */}
            <polygon points="0,545 1080,625 1080,710 0,635" fill="url(#bg-ca-ribbon)" stroke={ink} strokeWidth={inkW} />
            <line x1="0" y1="560" x2="1080" y2="640" stroke="#FFFFFF" strokeWidth="2.5" opacity="0.55" />
            <line x1="0" y1="622" x2="1080" y2="698" stroke="#FFFFFF" strokeWidth="2.5" opacity="0.35" />

            {/* Court-side Pad & Apron */}
            <polygon points="0,1215 1080,1255 1080,1320 0,1290" fill="#5B21B6" stroke={ink} strokeWidth={inkW} />
            <polygon points="0,1205 1080,1245 1080,1260 0,1222" fill="#FACC15" stroke={ink} strokeWidth={inkW} />

            {/* Glass Backboard + Orange Rim + Net in Upper-Right Perspective */}
            <g transform="translate(555, 0)">
              {/* Stanchion Support */}
              <rect x="215" y="0" width="38" height="390" fill="#FACC15" stroke={ink} strokeWidth={inkW} />
              {/* Backboard Frame */}
              <rect x="20" y="38" width="435" height="295" rx="14" fill="#E2E8F0" fillOpacity="0.88" stroke={ink} strokeWidth={inkW + 1} />
              <rect x="34" y="52" width="407" height="267" rx="8" fill="#FFFFFF" fillOpacity="0.45" stroke="#94A3B8" strokeWidth="5" />
              {/* Shooter's Square */}
              <rect x="172" y="178" width="132" height="106" fill="none" stroke="#FFFFFF" strokeWidth="8" />
              <rect x="172" y="178" width="132" height="106" fill="none" stroke={ink} strokeWidth="2.5" />
              {/* Rim & Net */}
              <ellipse cx="238" cy="296" rx="76" ry="18" fill="none" stroke="#EA580C" strokeWidth="11" />
              <ellipse cx="238" cy="296" rx="76" ry="18" fill="none" stroke={ink} strokeWidth="2.5" />
              <path
                d="M 168 302 L 194 422 M 192 310 L 210 426 M 218 314 L 228 428 M 242 314 L 246 428 M 266 312 L 262 426 M 290 308 L 278 422 M 308 300 L 284 420 M 176 346 L 298 346 M 186 384 L 288 384"
                fill="none"
                stroke="#F8FAFC"
                strokeWidth="4.5"
                strokeLinecap="round"
              />
            </g>

            {/* Bright Hardwood Court Floor in Perspective */}
            <rect x="0" y="1285" width="1080" height="635" fill="url(#bg-ca-wood)" stroke={ink} strokeWidth={inkW} />
            {/* Court Boundary & Key Lines */}
            <path d="M 0 1350 L 1080 1405" fill="none" stroke="#FFFFFF" strokeWidth="10" />
            <path d="M 0 1350 L 1080 1405" fill="none" stroke="#5B21B6" strokeWidth="4" />
            <path d="M 180 1360 L 40 1920" fill="none" stroke="#FFFFFF" strokeWidth="8" opacity="0.82" />
            <path d="M 880 1395 L 1020 1920" fill="none" stroke="#FFFFFF" strokeWidth="8" opacity="0.82" />
            {/* Perspective Wood Plank Seams */}
            {Array.from({ length: 8 }, (_, i) => (
              <line
                key={i}
                x1="0"
                y1={1430 + i * 64}
                x2="1080"
                y2={1470 + i * 68}
                stroke="#B8824B"
                strokeWidth="2.5"
                opacity="0.55"
              />
            ))}
          </g>
        );
      }

      case "gaming-studio": {
        const eqHeights = [34, 68, 50, 82, 56, 40, 74, 48];
        return (
          <g>
            <defs>
              <linearGradient id="bg-gs-wall" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#1E293B" />
                <stop offset="65%" stopColor="#26254F" />
                <stop offset="100%" stopColor="#1B1A3A" />
              </linearGradient>
              <radialGradient id="bg-gs-neon" cx="55%" cy="35%" r="60%">
                <stop offset="0%" stopColor="#38BDF8" stopOpacity={0.28 * glowBoost} />
                <stop offset="55%" stopColor="#EC4899" stopOpacity={0.14 * glowBoost} />
                <stop offset="100%" stopColor="#1E293B" stopOpacity="0" />
              </radialGradient>
            </defs>
            <rect width="1080" height="1920" fill="url(#bg-gs-wall)" />
            <rect width="1080" height="1920" fill="url(#bg-gs-neon)" />

            {/* 3/4 Corner Room Ceiling & Left-Right Wall Fold */}
            <polygon points="0,0 720,165 1080,75 1080,0" fill="#171E30" stroke={ink} strokeWidth={inkW} />
            <line x1="720" y1="165" x2="720" y2="1280" stroke={ink} strokeWidth={inkW} />

            {/* Perspective LED Cove Strip */}
            <polyline points="0,190 720,315 1080,245" fill="none" stroke="#38BDF8" strokeWidth="10" opacity={glowBoost} />

            {/* Glowing Hexagon Acoustic Tiles on Left Wall in Perspective */}
            {[
              { x: 185, y: 460, c: "#38BDF8" },
              { x: 285, y: 410, c: "#EC4899" },
              { x: 285, y: 525, c: "#A855F7" },
              { x: 385, y: 475, c: "#22D3EE" },
            ].map((h, i) => {
              const op = 0.6 + 0.3 * Math.sin(frame * 0.08 + i);
              return (
                <polygon
                  key={i}
                  points={`${h.x},${h.y - 46} ${h.x + 40},${h.y - 22} ${h.x + 40},${h.y + 24} ${h.x},${h.y + 46} ${h.x - 40},${h.y + 24} ${h.x - 40},${h.y - 22}`}
                  fill={h.c}
                  fillOpacity={op * 0.35}
                  stroke={h.c}
                  strokeWidth="5"
                />
              );
            })}

            {/* Right Wall Creator Plaque */}
            <polygon points="785,380 1020,335 1020,565 785,600" fill="#0F172A" stroke={ink} strokeWidth={inkW} />
            <polygon points="805,400 1000,362 1000,542 805,574" fill="#1E1B4B" stroke="#EC4899" strokeWidth="4" />

            {/* Perspective Monitors & Battlestation Desk */}
            <polygon points="100,850 470,895 470,1135 100,1110" fill="#0F172A" stroke={ink} strokeWidth={inkW} />
            <polygon points="118,868 452,910 452,1112 118,1090" fill="#1E1B4B" />
            {eqHeights.map((h, i) => {
              const barH = h + Math.sin(frame * 0.25 + i) * 20;
              return (
                <rect
                  key={i}
                  x={145 + i * 36}
                  y={1075 - barH}
                  width="22"
                  height={barH}
                  rx="4"
                  fill={i % 2 === 0 ? "#38BDF8" : "#FACC15"}
                />
              );
            })}

            <polygon points="510,895 940,860 940,1115 510,1135" fill="#0F172A" stroke={ink} strokeWidth={inkW} />
            <polygon points="528,912 922,882 922,1095 528,1114" fill="#2E1065" />
            <circle cx="725" cy="998" r="52" fill="none" stroke="#EC4899" strokeWidth="8" />

            {/* Angled RGB Desk Surface + Perspective Floor */}
            <polygon points="0,1190 720,1230 1080,1180 1080,1290 720,1340 0,1295" fill="#334155" stroke={ink} strokeWidth={inkW} />
            <polyline points="0,1295 720,1340 1080,1290" fill="none" stroke="#EC4899" strokeWidth="8" />
            <rect x="0" y="1310" width="1080" height="610" fill="#111827" stroke={ink} strokeWidth={inkW} />
          </g>
        );
      }

      case "podcast-desk": {
        return (
          <g>
            <defs>
              <linearGradient id="bg-pd-wall" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#3B241A" />
                <stop offset="70%" stopColor="#523222" />
                <stop offset="100%" stopColor="#2F1C14" />
              </linearGradient>
              <pattern id="bg-pd-slats" width="64" height="100" patternUnits="userSpaceOnUse">
                <rect width="64" height="100" fill="#2A1912" />
                <rect x="6" y="0" width="38" height="100" fill="#784228" stroke={ink} strokeWidth="2" />
              </pattern>
            </defs>
            <rect width="1080" height="1920" fill="url(#bg-pd-wall)" />

            {/* Angled Studio Back & Side Wall Perspective */}
            <polygon points="0,0 780,130 1080,60 1080,0" fill="#261710" stroke={ink} strokeWidth={inkW} />
            <polygon points="0,120 780,190 780,1240 0,1280" fill="url(#bg-pd-slats)" stroke={ink} strokeWidth={inkW} />
            <polygon points="780,190 1080,115 1080,1220 780,1240" fill="#3E2A22" stroke={ink} strokeWidth={inkW} />

            {/* Hanging Warm Studio Pendant Lamps */}
            {[290, 560].map((lx, idx) => (
              <g key={idx}>
                <line x1={lx} y1="0" x2={lx} y2="230" stroke={ink} strokeWidth="5" />
                <path d={`M ${lx - 52} 270 Q ${lx} 205 ${lx + 52} 270 Z`} fill="#18181B" stroke={ink} strokeWidth={inkW} />
                <ellipse cx={lx} cy="272" rx="34" ry="10" fill="#FDE68A" />
              </g>
            ))}

            {/* Crisp ON AIR Neon Sign */}
            <rect x="255" y="340" width="380" height="110" rx="18" fill="#181216" stroke="#EF4444" strokeWidth="6" />
            <text
              x="445"
              y="414"
              textAnchor="middle"
              fill="#FCA5A5"
              fontFamily="'Archivo Black', Impact, sans-serif"
              fontSize="54"
              letterSpacing="6"
            >
              ON AIR
            </text>

            {/* Perspective Oak Podcast Table + Articulated Boom Mics */}
            <polygon points="0,1200 780,1165 1080,1200 1080,1310 0,1340" fill="#92400E" stroke={ink} strokeWidth={inkW} />
            <rect x="0" y="1310" width="1080" height="610" fill="#3B2316" stroke={ink} strokeWidth={inkW} />
            <path d="M 40 1230 L 195 1045 L 285 1068" fill="none" stroke="#18181B" strokeWidth="14" strokeLinecap="round" />
            <rect x="275" y="1044" width="54" height="36" rx="12" fill="#52525B" stroke={ink} strokeWidth={inkW} />
            <path d="M 1040 1220 L 895 1040 L 810 1065" fill="none" stroke="#18181B" strokeWidth="14" strokeLinecap="round" />
            <rect x="758" y="1042" width="54" height="36" rx="12" fill="#52525B" stroke={ink} strokeWidth={inkW} />
          </g>
        );
      }

      case "city-street": {
        const cloudDrift = (frame * 0.4) % 1200;
        return (
          <g>
            <defs>
              <linearGradient id="bg-cs-sky" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#38BDF8" />
                <stop offset="55%" stopColor="#BAE6FD" />
                <stop offset="100%" stopColor="#FEF3C7" />
              </linearGradient>
            </defs>
            <rect width="1080" height="1920" fill="url(#bg-cs-sky)" />

            {/* Clean Daytime Clouds */}
            <g transform={`translate(${cloudDrift - 200}, 0)`}>
              <path d="M 90 280 Q 130 235 190 250 Q 245 210 310 250 Q 355 240 385 280 Z" fill="#FFFFFF" stroke={ink} strokeWidth={inkW} />
              <path d="M 650 210 Q 695 165 755 180 Q 810 145 875 185 Q 920 175 945 210 Z" fill="#FFFFFF" stroke={ink} strokeWidth={inkW} />
            </g>

            {/* Distant City Skyline */}
            <rect x="330" y="540" width="140" height="680" fill="#94A3B8" stroke={ink} strokeWidth={inkW} />
            <rect x="490" y="450" width="160" height="770" fill="#64748B" stroke={ink} strokeWidth={inkW} />
            <rect x="665" y="570" width="130" height="650" fill="#CBD5E1" stroke={ink} strokeWidth={inkW} />

            {/* Left & Right Perspective Street Buildings */}
            <polygon points="0,240 360,480 360,1260 0,1360" fill="#B45309" stroke={ink} strokeWidth={inkW} />
            <polygon points="1080,260 720,490 720,1260 1080,1360" fill="#334155" stroke={ink} strokeWidth={inkW} />

            {/* Storefront Awning on Left */}
            <polygon points="0,840 355,905 320,975 0,940" fill="#EF4444" stroke={ink} strokeWidth={inkW} />

            {/* Sidewalk & Perspective Road */}
            <polygon points="0,1350 360,1255 720,1255 1080,1350 1080,1920 0,1920" fill="#475569" stroke={ink} strokeWidth={inkW} />
            <polygon points="360,1255 720,1255 960,1920 120,1920" fill="#1E293B" stroke={ink} strokeWidth={inkW} />
            {/* Dashed Yellow Center Line */}
            <polygon points="534,1320 546,1320 554,1450 526,1450" fill="#FACC15" />
            <polygon points="522,1550 558,1550 572,1750 508,1750" fill="#FACC15" />
          </g>
        );
      }

      case "boxing-ring": {
        return (
          <g>
            <defs>
              <linearGradient id="bg-br-arena" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#1E293B" />
                <stop offset="65%" stopColor="#312E81" />
                <stop offset="100%" stopColor="#0F172A" />
              </linearGradient>
              <pattern id="bg-br-seats" width="48" height="52" patternUnits="userSpaceOnUse">
                <rect width="48" height="52" fill="#1E293B" />
                <rect x="4" y="6" width="40" height="34" rx="8" fill="#0F172A" stroke="#334155" strokeWidth="2" />
              </pattern>
            </defs>
            <rect width="1080" height="1920" fill="url(#bg-br-arena)" />

            {/* Sweeping Overhead Spotlights */}
            <polygon points="180,0 520,1280 40,1280" fill="#38BDF8" opacity={0.14 * glowBoost} />
            <polygon points="540,0 820,1280 260,1280" fill="#FACC15" opacity={0.16 * glowBoost} />
            <polygon points="900,0 1040,1280 560,1280" fill="#EF4444" opacity={0.14 * glowBoost} />

            {/* Arena Stands */}
            <rect x="0" y="340" width="1080" height="860" fill="url(#bg-br-seats)" stroke={ink} strokeWidth={inkW} />

            {/* Overhead Jumbo Scoreboard */}
            <rect x="300" y="75" width="480" height="140" rx="16" fill="#111827" stroke="#FACC15" strokeWidth="5" />
            <rect x="322" y="95" width="436" height="100" rx="8" fill="#1E293B" />

            {/* Ring Corner Posts & Ropes */}
            <rect x="26" y="620" width="60" height="630" rx="10" fill="#DC2626" stroke={ink} strokeWidth={inkW} />
            <rect x="994" y="620" width="60" height="630" rx="10" fill="#2563EB" stroke={ink} strokeWidth={inkW} />
            {[740, 880, 1020].map((ry, idx) => (
              <line
                key={idx}
                x1="86"
                y1={ry}
                x2="994"
                y2={ry}
                stroke={idx === 0 ? "#EF4444" : idx === 1 ? "#F8FAFC" : "#3B82F6"}
                strokeWidth="15"
              />
            ))}
            {[740, 880, 1020].map((ry, idx) => (
              <line key={`ink-${idx}`} x1="86" y1={ry - 7} x2="994" y2={ry - 7} stroke={ink} strokeWidth="2.5" />
            ))}

            {/* Ring Canvas */}
            <polygon points="0,1220 1080,1220 1080,1920 0,1920" fill="#2563EB" stroke={ink} strokeWidth={inkW} />
            <rect x="0" y="1295" width="1080" height="625" fill="#1E40AF" stroke={ink} strokeWidth={inkW} />
          </g>
        );
      }

      case "space-station": {
        return (
          <g>
            <defs>
              <linearGradient id="bg-sp-void" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#091026" />
                <stop offset="100%" stopColor="#1E1B4B" />
              </linearGradient>
              <radialGradient id="bg-sp-planet" cx="35%" cy="35%" r="65%">
                <stop offset="0%" stopColor="#38BDF8" />
                <stop offset="65%" stopColor="#2563EB" />
                <stop offset="100%" stopColor="#1E1B4B" />
              </radialGradient>
            </defs>
            <rect width="1080" height="1920" fill="url(#bg-sp-void)" />

            {Array.from({ length: 24 }, (_, i) => {
              const sx = (i * 193 + 70) % 1020 + 30;
              const sy = (i * 137 + 90) % 980 + 40;
              return (
                <circle
                  key={i}
                  cx={sx}
                  cy={sy}
                  r={2.5 + (i % 3) * 1.4}
                  fill="#F8FAFC"
                  opacity={0.45 + 0.5 * Math.abs(Math.sin(frame * 0.08 + i))}
                />
              );
            })}

            <circle cx="755" cy="450" r="185" fill="url(#bg-sp-planet)" stroke={ink} strokeWidth={inkW} />
            <ellipse
              cx="755"
              cy="460"
              rx="300"
              ry="56"
              fill="none"
              stroke="#FACC15"
              strokeWidth="16"
              transform="rotate(-18 755 460)"
            />
            <path
              d="M 0 0 L 1080 0 L 1080 1920 L 0 1920 Z M 75 160 L 1005 160 L 1035 1210 L 45 1210 Z"
              fill="#334155"
              fillRule="evenodd"
              stroke={ink}
              strokeWidth={inkW}
            />
            <rect x="0" y="1210" width="1080" height="710" fill="#1E293B" stroke={ink} strokeWidth={inkW} />
            <rect x="70" y="1255" width="380" height="110" rx="14" fill="#0F172A" stroke="#22D3EE" strokeWidth="4" />
            <rect x="630" y="1255" width="380" height="110" rx="14" fill="#0F172A" stroke="#EC4899" strokeWidth="4" />
          </g>
        );
      }

      case "living-room":
      default: {
        return (
          <g>
            <defs>
              <linearGradient id="bg-lr-wall" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor={wallHex} />
                <stop offset="65%" stopColor="#3B4973" />
                <stop offset="100%" stopColor="#283152" />
              </linearGradient>
              <linearGradient id="bg-lr-wood" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={floorHex} />
                <stop offset="100%" stopColor="#9C7144" />
              </linearGradient>
            </defs>

            {/* Perspective 3/4 Modern Creator Loft */}
            <rect width="1080" height="1920" fill="url(#bg-lr-wall)" />
            {/* Left Side Wall & Corner Line */}
            <polygon points="0,0 320,165 320,1265 0,1360" fill="#2A3559" stroke={ink} strokeWidth={inkW} />
            {/* Ceiling Angled Beams */}
            <polygon points="0,0 1080,0 1080,95 320,165" fill="#1F2845" stroke={ink} strokeWidth={inkW} />

            {/* Perspective Sunlit Window on Left Wall */}
            <polygon points="48,250 265,305 265,710 48,740" fill="#0F172A" stroke={ink} strokeWidth={inkW} />
            <polygon points="62,272 250,318 250,690 62,718" fill="#60A5FA" />
            <circle cx="195" cy="390" r="32" fill="#FDE047" />
            <polygon points="75,540 135,530 135,708 75,715" fill="#1E293B" />
            <polygon points="150,490 225,480 225,695 150,705" fill="#334155" />
            <line x1="156" y1="295" x2="156" y2="705" stroke={ink} strokeWidth="5" />
            <line x1="62" y1="495" x2="250" y2="495" stroke={ink} strokeWidth="5" />

            {/* Center Back Wall Creator Plaques */}
            {[410, 565].map((px, idx) => (
              <g key={idx}>
                <rect x={px} y="310" width="125" height="160" rx="10" fill="#111827" stroke={ink} strokeWidth={inkW} />
                <rect x={px + 12} y="324" width="101" height="132" rx="6" fill={idx === 0 ? accentHex : "#E2E8F0"} stroke={ink} strokeWidth="2" />
                <polygon points={`${px + 50},370 ${px + 84},390 ${px + 50},410`} fill="#111827" />
              </g>
            ))}

            {/* Right Wall Framed Poster */}
            <rect x="765" y="295" width="235" height="225" rx="14" fill="#171C33" stroke={ink} strokeWidth={inkW} />
            <rect x="783" y="313" width="199" height="189" rx="8" fill="#0F172A" stroke={accentHex} strokeWidth="4" />
            <polygon points="835,435 848,370 882,400 916,370 928,435" fill={accentHex} stroke={ink} strokeWidth={inkW} />

            {/* Cozy Lounge Sectional Couch in Perspective */}
            <path d="M 355 965 Q 360 915 415 915 L 995 915 Q 1045 915 1045 970 L 1045 1235 L 355 1235 Z" fill="#DC2626" stroke={ink} strokeWidth={inkW} />
            <rect x="330" y="1065" width="735" height="175" rx="24" fill="#EF4444" stroke={ink} strokeWidth={inkW} />
            <rect x="445" y="965" width="115" height="90" rx="16" fill={accentHex} stroke={ink} strokeWidth={inkW} />
            <rect x="820" y="965" width="115" height="90" rx="16" fill="#38BDF8" stroke={ink} strokeWidth={inkW} />

            {/* Perspective Trim Molding & Bright Hardwood Floor */}
            <polygon points="0,1360 320,1265 1080,1265 1080,1920 0,1920" fill="url(#bg-lr-wood)" stroke={ink} strokeWidth={inkW} />
            <line x1="320" y1="1265" x2="1080" y2="1265" stroke="#F8FAFC" strokeWidth="14" />
            <line x1="320" y1="1265" x2="1080" y2="1265" stroke={ink} strokeWidth={inkW} />
            {/* Floor Plank Lines */}
            <line x1="320" y1="1265" x2="120" y2="1920" stroke="#784C24" strokeWidth="2.5" opacity="0.55" />
            <line x1="640" y1="1265" x2="540" y2="1920" stroke="#784C24" strokeWidth="2.5" opacity="0.55" />
            <line x1="940" y1="1265" x2="980" y2="1920" stroke="#784C24" strokeWidth="2.5" opacity="0.55" />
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

      {normStyle === "comic-book" ? (
        <g opacity="0.14">
          <defs>
            <pattern id="comic-dots-bg" width="22" height="22" patternUnits="userSpaceOnUse">
              <circle cx="6" cy="6" r="2.8" fill="#000000" />
            </pattern>
          </defs>
          <rect width="1080" height="1920" fill="url(#comic-dots-bg)" />
        </g>
      ) : null}

      {normStyle === "anime-2d" ? (
        <>
          <defs>
            <radialGradient id="anime-rim-bg" cx="50%" cy="45%" r="60%">
              <stop offset="45%" stopColor="#FFFFFF" stopOpacity="0" />
              <stop offset="100%" stopColor="#090D16" stopOpacity="0.32" />
            </radialGradient>
          </defs>
          <rect width="1080" height="1920" fill="url(#anime-rim-bg)" />
        </>
      ) : null}
    </svg>
  );
};
