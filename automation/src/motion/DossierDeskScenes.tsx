// Automated, Topic-Aware Vintage Dossier PRO Scene Suite (16:9 Documentaries & 9:16 Shorts).
// Zero manual coding per video: extracts dates, real lon/lat hubs, metrics, and archival photos automatically.
import React from "react";
import {
  AbsoluteFill,
  Audio,
  Img,
  OffthreadVideo,
  Sequence,
  interpolate,
  staticFile,
  useVideoConfig,
} from "remotion";
import { DOSSIER_T, pickDossierTheme } from "./dossier/tokens";
import {
  Blinds,
  Cam3D,
  CoffeeCup,
  computeGreatCircleMiles,
  DepthOfField,
  DossierGlobe,
  DustBeam,
  Engrave,
  FilmLayer,
  FlapCell,
  flipSeq,
  geoDense,
  INK,
  LampPools,
  Leader,
  LightGrade,
  PaperCard,
  PenPath,
  Pin,
  ProDesk,
  PulsePro,
  Rain,
  RoutePro,
  ShipPro,
  SkyEngraved,
  Skyline,
  Stamp,
  StreetLamp,
  StringLine,
  SvgTape,
  ThemeGrade,
  useSec,
  VintageCar,
  WaveRow,
  wobblyEllipse,
  clamp,
  DOSSIER_EZ,
  type CK,
  type P2,
  type Shake,
} from "./dossier/primitives";
import { BurnFlashOverlay } from "./CinemaTransitions";
import { deriveSpeechVisualBeats } from "./wisdomBeats";
import type { CaptionPage, DocumentaryBeat, DocumentaryMotionData, WisdomVisualBeat } from "../types";

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const DIG = "0123456789".split("");
const DAYS = Array.from({ length: 31 }, (_, i) => String(i + 1).padStart(2, "0"));

function resolveAsset(src?: string): string {
  if (!src) return "";
  if (src.startsWith("data:") || src.startsWith("http")) return src;
  return staticFile(src);
}

function parseDossierDate(era = "", text = ""): { month: string; day: string; year: string } {
  const src = `${era} ${text}`;
  const mMatch = src.match(/\b(JAN(?:UARY)?|FEB(?:RUARY)?|MAR(?:CH)?|APR(?:IL)?|MAY|JUN(?:E)?|JUL(?:Y)?|AUG(?:UST)?|SEP(?:TEMBER)?|OCT(?:OBER)?|NOV(?:EMBER)?|DEC(?:EMBER)?)\s*(\d{1,2})?/i);
  const yMatch = src.match(/\b(1[89]\d{2}|20\d{2})\b/);
  const month = mMatch ? mMatch[1].slice(0, 3).toUpperCase() : "DEC";
  const day = mMatch && mMatch[2] ? String(Math.min(31, Math.max(1, Number(mMatch[2])))).padStart(2, "0") : "27";
  const year = yMatch ? yMatch[1] : "2026";
  return { month, day, year };
}

function getActiveCaptionPage(captions: CaptionPage[] = [], frame: number, fps: number) {
  const ms = (frame / Math.max(1, fps)) * 1000;
  const page = captions.find((p) => ms >= p.startMs && ms <= p.endMs + 180) || null;
  return { page, ms };
}

/**
 * 1. Split-Flap Mechanical Calendar Opener & Press Dossier (`motion-kinetic-headlines`)
 */
const DossierFlipCalendarScene: React.FC<{
  beat: DocumentaryBeat;
  topic: string;
}> = ({ beat, topic }) => {
  const { s } = useSec();
  const data: DocumentaryMotionData = beat.motionData || {};
  const dt = parseDossierDate(beat.chapterEra || "", `${beat.onScreenTitle || ""} ${beat.narration || ""}`);
  const headline = String(data.highlightPhrase || beat.onScreenTitle || beat.chapterTitle || "Classified File");
  const source = String(data.pressSource || beat.citationLabel || "ARCHIVAL RECORD").toUpperCase().slice(0, 34);
  const theme = pickDossierTheme(topic, beat.chapterTitle);

  const monthSeq = flipSeq("JAN", dt.month, 0.95, 5, 0.08, MONTHS, "m");
  const daySeq = flipSeq("01", dt.day, 1.1, 6, 0.07, DAYS, "d");
  const yearSeqs = dt.year.split("").map((ch, idx) =>
    flipSeq(String((Number(ch) + 7) % 10), ch, 1.18 + idx * 0.14, 5 + idx, 0.07, DIG, `y${idx}`)
  );
  const redDot = interpolate(s, [1.55, 1.72], [0, 1], clamp);

  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      <Audio src={staticFile("audio/dossier/flap.mp3")} volume={0.34} />
      <Sequence from={30} durationInFrames={45}>
        <Audio src={staticFile("audio/dossier/typewriter.mp3")} volume={0.22} />
      </Sequence>

      <Cam3D
        keys={[
          { t: 0, x: 0, y: 20, z: 1.0, tilt: 22, roll: -2.2 },
          { t: 3.5, x: 24, y: -6, z: 1.09, tilt: 14, roll: -0.6, e: "soft" },
        ]}
        shakes={[{ t: 1.62, amp: 6, dur: 0.25 }]}
      >
        <ProDesk x0={-1600} y0={-1200} w={3400} h={2400} />
        <LampPools pools={[{ x: -240, y: -180, r: 920, a: 0.28 }, { x: 420, y: 260, r: 720, a: 0.14 }]} />
        <CoffeeCup x={-640} y={-230} r={76} />

        {/* File header redaction tape */}
        <svg width={1000} height={80} style={{ position: "absolute", left: -460, top: -405, overflow: "visible" }}>
          <SvgTape x={0} y={36} text={`FILE ${dt.year}/04 · ${source}`} t={0.18} size={24} cps={36} />
        </svg>

        {/* Mechanical Split-Flap Calendar Hardware */}
        <div style={{ position: "absolute", left: -470, top: -325, width: 940, height: 610 }}>
          <div
            style={{
              position: "absolute",
              inset: 0,
              borderRadius: 34,
              background: "linear-gradient(160deg,#3a3129 0%,#1c1712 55%,#120e0b 100%)",
              boxShadow:
                "40px 60px 70px rgba(0,0,0,0.75), 8px 12px 18px rgba(0,0,0,0.6), inset 0 2px 0 rgba(255,235,200,0.18), inset 0 -4px 10px rgba(0,0,0,0.6)",
            }}
          />
          <div
            style={{
              position: "absolute",
              left: 22,
              top: 22,
              right: 22,
              bottom: 22,
              borderRadius: 22,
              background: "#0e0b09",
              boxShadow: "inset 0 6px 16px rgba(0,0,0,0.9)",
            }}
          />
          <div style={{ position: "absolute", left: 50, top: 48, display: "flex", gap: 22 }}>
            <FlapCell seq={monthSeq} w={470} h={240} size={162} />
            <FlapCell seq={daySeq} w={320} h={240} size={162} />
          </div>
          <div style={{ position: "absolute", left: 50, top: 320, display: "flex", gap: 14 }}>
            {yearSeqs.map((seq, idx) => (
              <FlapCell key={idx} seq={seq} w={186} h={240} size={162} />
            ))}
            <div style={{ width: 60, height: 240, position: "relative" }}>
              <div
                style={{
                  position: "absolute",
                  left: 10,
                  bottom: 24,
                  width: 34,
                  height: 34,
                  borderRadius: "50%",
                  background: DOSSIER_T.color.red,
                  transform: `scale(${redDot.toFixed(3)})`,
                  boxShadow: "0 0 20px rgba(184,38,43,0.7)",
                }}
              />
            </div>
          </div>
          <div
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              top: 0,
              height: 280,
              borderRadius: "34px 34px 0 0",
              background: "linear-gradient(180deg, rgba(255,240,210,0.08), rgba(0,0,0,0))",
              pointerEvents: "none",
            }}
          />
        </div>

        {/* Taped Press Memo Strip */}
        <PaperCard x={180} y={355} w={1120} h={148} rot={-1.8} t0={0.9} from={[80, 140, 4]}>
          <div
            style={{
              padding: "24px 38px",
              fontFamily: DOSSIER_T.font.serif,
              fontWeight: 700,
              fontSize: headline.length > 56 ? 28 : 34,
              lineHeight: 1.24,
              color: INK,
            }}
          >
            {headline}
          </div>
        </PaperCard>

        <Blinds op={0.22} />
      </Cam3D>

      <DepthOfField amt={3.2} />
      <DustBeam n={20} op={0.9} />
      <LightGrade v={0.76} />
      <ThemeGrade theme={theme} />
      <FilmLayer grainOpacity={0.14} />
    </AbsoluteFill>
  );
};

/**
 * 2. Real `d3-geo` Brass-Ringed Vintage Earth Globe (`motion-map-network`)
 */
const DossierBrassGlobeScene: React.FC<{
  beat: DocumentaryBeat;
  topic: string;
}> = ({ beat, topic }) => {
  const { s } = useSec();
  const data: DocumentaryMotionData = beat.motionData || {};
  const nodes = (Array.isArray(data.mapNodes) ? data.mapNodes : []).filter(
    (n) => typeof n.lon === "number" && typeof n.lat === "number"
  );
  const hubs: Array<{ name: string; ll: P2 }> =
    nodes.length >= 2
      ? nodes.slice(0, 4).map((n) => ({ name: n.name.toUpperCase(), ll: [n.lon as number, n.lat as number] }))
      : [
          { name: "LONDON", ll: [-0.1, 51.5] },
          { name: "NEW YORK", ll: [-74.0, 40.7] },
        ];

  const a = hubs[0].ll;
  const b = hubs[1].ll;
  const midLon = (a[0] + b[0]) / 2;
  const midLat = (a[1] + b[1]) / 2;
  const miles = computeGreatCircleMiles(a, b);
  const routeGeo = geoDense([a, b], 0.025);
  const routeU = interpolate(s, [0.5, 2.3], [0, 1], { ...clamp, easing: DOSSIER_EZ.io });
  const rotLon = interpolate(s, [0, 4], [midLon - 18, midLon + 6], { ...clamp, easing: DOSSIER_EZ.soft });
  const rotLat = interpolate(s, [0, 4], [midLat * 0.6 + 8, midLat * 0.65], { ...clamp, easing: DOSSIER_EZ.soft });
  const theme = pickDossierTheme(topic, beat.chapterTitle);

  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      <Audio src={staticFile("audio/whoosh.mp3")} volume={0.18} />
      <Sequence from={36} durationInFrames={45}>
        <Audio src={staticFile("audio/dossier/typewriter.mp3")} volume={0.2} />
      </Sequence>

      <Cam3D
        keys={[
          { t: 0, x: 0, y: 12, z: 0.94, tilt: 14, roll: -1 },
          { t: 4, x: 18, y: -6, z: 1.04, tilt: 8, roll: 0, e: "soft" },
        ]}
      >
        <ProDesk x0={-1600} y0={-1200} w={3400} h={2400} />
        <LampPools pools={[{ x: -160, y: -140, r: 980, a: 0.28 }]} />

        {/* Real d3-geo Brass Engraved Globe */}
        <DossierGlobe cx={-20} cy={18} R={415} lon={rotLon} lat={rotLat} id="docglb">
          {(g) => {
            const projPts = routeGeo.filter((ll) => g.vis(ll)).map((ll) => g.P(ll)).filter((p): p is P2 => Boolean(p));
            const pa = g.vis(a) ? g.P(a) : null;
            const pb = g.vis(b) ? g.P(b) : null;
            const midPt = projPts[Math.floor(projPts.length / 2)] || null;
            return (
              <g>
                <RoutePro pts={projPts} u={routeU} width={5.5} dash="14 8" />
                {pa && (
                  <>
                    <PulsePro x={pa[0]} y={pa[1]} t={0.2} r={11} />
                    <Leader a={pa} b={[pa[0] - 90, pa[1] - 60]} t={0.35} text={hubs[0].name} size={22} anchor="end" />
                  </>
                )}
                {pb && (
                  <>
                    <PulsePro x={pb[0]} y={pb[1]} t={1.1} r={11} />
                    <Leader a={pb} b={[pb[0] + 68, pb[1] - 34]} t={1.25} text={hubs[1].name} size={22} red anchor="start" />
                  </>
                )}
                {midPt && routeU > 0.45 && (
                  <SvgTape x={midPt[0] + 24} y={midPt[1] - 12} text={`${miles.toLocaleString()} MILES`} t={1.4} size={24} />
                )}
              </g>
            );
          }}
        </DossierGlobe>

        {/* Left corner dossier label */}
        <svg width={800} height={140} style={{ position: "absolute", left: -880, top: -430, overflow: "visible" }}>
          <SvgTape x={0} y={32} text={beat.chapterEra ? `${beat.chapterEra} · GLOBAL ROUTE` : "GLOBAL COORDINATES"} t={0.1} size={22} />
          <Engrave x={240} y={96} text={String(beat.onScreenTitle || beat.chapterTitle).toUpperCase().slice(0, 26)} t={0.4} size={26} op={0.0} />
        </svg>
        <div
          style={{
            position: "absolute",
            left: -880,
            top: -365,
            maxWidth: 420,
            fontFamily: DOSSIER_T.font.serif,
            fontWeight: 700,
            fontSize: 42,
            lineHeight: 1.12,
            color: DOSSIER_T.color.title,
            textShadow: "0 6px 24px rgba(0,0,0,0.8)",
          }}
        >
          {beat.onScreenTitle || beat.chapterTitle}
        </div>

        <Blinds op={0.18} />
      </Cam3D>

      <DustBeam n={18} op={0.85} />
      <LightGrade v={0.78} />
      <ThemeGrade theme={theme} />
      <FilmLayer grainOpacity={0.15} />
    </AbsoluteFill>
  );
};

/**
 * 3. Investigation Desk & Red-String Archival Collage (`motion-collage`)
 */
const DossierCollageScene: React.FC<{
  beat: DocumentaryBeat;
  topic: string;
}> = ({ beat, topic }) => {
  const data: DocumentaryMotionData = beat.motionData || {};
  const photos = (data.collagePhotos || []).filter(Boolean);
  const p1 = photos[0] || beat.bgImageSrc || "";
  const p2 = photos[1] || p1;
  const theme = pickDossierTheme(topic, beat.chapterTitle);
  const stampText = (beat.chapterEra || "VERIFIED").toUpperCase().slice(0, 12);

  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      <Sequence from={4} durationInFrames={36}>
        <Audio src={staticFile("audio/paper-flip.mp3")} volume={0.28} />
      </Sequence>
      <Sequence from={44} durationInFrames={36}>
        <Audio src={staticFile("audio/dossier/stamp.mp3")} volume={0.34} />
      </Sequence>

      <Cam3D
        keys={[
          { t: 0, x: 0, y: 10, z: 0.96, tilt: 13, roll: -1.4 },
          { t: 4, x: 14, y: -8, z: 1.05, tilt: 9, roll: 0, e: "soft" },
        ]}
        shakes={[{ t: 1.5, amp: 12, dur: 0.35 }]}
      >
        <ProDesk x0={-1600} y0={-1200} w={3400} h={2400} />
        <LampPools pools={[{ x: -180, y: -120, r: 960, a: 0.28 }]} />

        {/* Print 1 (Left pinned evidence photo) */}
        <PaperCard x={-370} y={-20} w={610} h={460} rot={-5} t0={0.08} from={[-180, -120, -10]} pin tape={false}>
          {p1 ? (
            <Img
              src={resolveAsset(p1)}
              style={{
                width: "calc(100% - 44px)",
                height: "calc(100% - 86px)",
                margin: "22px 22px 0",
                objectFit: "cover",
                filter: "sepia(0.28) contrast(1.08) saturate(0.84)",
              }}
            />
          ) : null}
          <div style={{ padding: "12px 26px", fontFamily: DOSSIER_T.font.mono, fontWeight: 700, fontSize: 18, color: INK, letterSpacing: "0.08em" }}>
            EXHIBIT A · {(beat.chapterTitle || "ARCHIVE").toUpperCase().slice(0, 26)}
          </div>
        </PaperCard>

        {/* Print 2 (Right pinned evidence photo) */}
        <PaperCard x={390} y={40} w={570} h={430} rot={4.5} t0={0.34} from={[190, -110, 11]} pin tape={false}>
          {p2 ? (
            <Img
              src={resolveAsset(p2)}
              style={{
                width: "calc(100% - 44px)",
                height: "calc(100% - 84px)",
                margin: "22px 22px 0",
                objectFit: "cover",
                filter: "sepia(0.32) contrast(1.06) saturate(0.8)",
              }}
            />
          ) : null}
          <div style={{ padding: "12px 26px", fontFamily: DOSSIER_T.font.mono, fontWeight: 700, fontSize: 18, color: INK, letterSpacing: "0.08em" }}>
            EXHIBIT B · {(beat.chapterEra || "RECORD").toUpperCase().slice(0, 26)}
          </div>
        </PaperCard>

        {/* Red detective string connecting the two thumbtacks + red pen circle + stamp */}
        <svg width={2000} height={1100} viewBox="-1000 -550 2000 1100" style={{ position: "absolute", left: -1000, top: -550, pointerEvents: "none" }}>
          <StringLine a={[-352, -230]} b={[406, -155]} t={0.62} dur={0.65} sag={66} />
          <PenPath d={wobblyEllipse(-370, -30, 220, 165, 3)} t={1.1} dur={0.65} width={6} />
          <SvgTape x={-80} y={335} text={String(beat.onScreenTitle || beat.chapterTitle).toUpperCase().slice(0, 38)} t={0.78} size={26} anchor="middle" />
        </svg>

        <Stamp text={stampText} t={1.48} x={415} y={295} rot={-9} size={42} />
        <Blinds op={0.2} />
      </Cam3D>

      <DustBeam n={18} op={0.85} />
      <LightGrade v={0.76} />
      <ThemeGrade theme={theme} />
      <FilmLayer grainOpacity={0.14} />
    </AbsoluteFill>
  );
};

/**
 * 4. Archival Icon-Array & Metric Dossier Sheet (`motion-chart`)
 */
const DossierIconArrayScene: React.FC<{
  beat: DocumentaryBeat;
  topic: string;
}> = ({ beat, topic }) => {
  const { s } = useSec();
  const data: DocumentaryMotionData = beat.motionData || {};
  const points =
    Array.isArray(data.chartPoints) && data.chartPoints.length >= 2
      ? data.chartPoints.slice(0, 4)
      : [
          { label: "STAGE 1", value: 25, display: "25%" },
          { label: "STAGE 2", value: 75, display: "75%" },
        ];
  const heroVal = String(beat.statValue || points[points.length - 1]?.display || "100");
  const totalDots = 240;
  const maxV = Math.max(1, ...points.map((p) => Number(p.value) || 0));
  const fillProg = interpolate(s, [0.3, 2.2], [0, 1], { ...clamp, easing: DOSSIER_EZ.io });
  const redCut = Math.round(totalDots * (Number(points[points.length - 1]?.value || 1) / (maxV * 1.35)));
  const visibleDots = Math.round(totalDots * fillProg);
  const theme = pickDossierTheme(topic, beat.chapterTitle);

  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      <Audio src={staticFile("audio/dossier/typewriter.mp3")} volume={0.2} />

      <Cam3D
        keys={[
          { t: 0, x: 0, y: 14, z: 0.96, tilt: 12, roll: -1 },
          { t: 4, x: 16, y: -8, z: 1.04, tilt: 7, roll: 0, e: "soft" },
        ]}
      >
        <ProDesk x0={-1600} y0={-1200} w={3400} h={2400} />
        <LampPools pools={[{ x: -120, y: -120, r: 940, a: 0.28 }]} />

        <PaperCard x={0} y={0} w={1320} h={740} rot={-1.8} t0={0.05} from={[0, -90, 5]}>
          <svg width={1320} height={740} style={{ position: "absolute", inset: 0 }}>
            <SvgTape x={58} y={62} text={`${(beat.chapterTitle || "REPORT").toUpperCase().slice(0, 24)} · ${beat.chapterEra || "DATA"}`} t={0.1} size={22} />
            <PenPath d="M62,330 Q260,322 440,328" t={0.9} dur={0.45} width={6} />
          </svg>

          {/* Left massive serif figure & legend bars */}
          <div style={{ position: "absolute", left: 62, top: 140, width: 410 }}>
            <div style={{ fontFamily: DOSSIER_T.font.serif, fontWeight: 700, fontSize: heroVal.length > 5 ? 92 : 128, lineHeight: 0.95, color: INK }}>
              {heroVal}
            </div>
            <div style={{ fontFamily: DOSSIER_T.font.mono, fontWeight: 700, fontSize: 18, letterSpacing: "0.22em", color: INK, marginTop: 18, textTransform: "uppercase" }}>
              {data.chartUnit || beat.onScreenTitle || "KEY FIGURE"}
            </div>

            <div style={{ marginTop: 58, display: "flex", flexDirection: "column", gap: 18 }}>
              {points.map((pt, idx) => (
                <div key={`${pt.label}-${idx}`} style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  <div
                    style={{
                      width: 22,
                      height: 22,
                      backgroundColor: idx === points.length - 1 ? DOSSIER_T.color.red : "#355d94",
                    }}
                  />
                  <div
                    style={{
                      backgroundColor: DOSSIER_T.color.tape,
                      color: DOSSIER_T.color.tapeText,
                      fontFamily: DOSSIER_T.font.mono,
                      fontWeight: 700,
                      fontSize: 17,
                      letterSpacing: "0.08em",
                      padding: "4px 12px",
                    }}
                  >
                    {pt.label}: {pt.display || pt.value}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Right 20x12 animated dot-matrix icon array (casualty/unit tally chart) */}
          <div
            style={{
              position: "absolute",
              left: 525,
              top: 126,
              width: 720,
              height: 500,
              display: "grid",
              gridTemplateColumns: "repeat(20, 1fr)",
              gap: 10,
              alignContent: "start",
            }}
          >
            {Array.from({ length: totalDots }, (_, i) => {
              const filled = i < visibleDots;
              const isRed = i < redCut;
              return (
                <div
                  key={i}
                  style={{
                    width: 24,
                    height: 30,
                    borderRadius: 2,
                    backgroundColor: filled
                      ? isRed
                        ? DOSSIER_T.color.red
                        : "#355d94"
                      : "rgba(42,33,24,0.12)",
                    opacity: filled ? 0.92 : 0.6,
                  }}
                />
              );
            })}
          </div>
        </PaperCard>

        <Blinds op={0.2} />
      </Cam3D>

      <DustBeam n={16} op={0.8} />
      <LightGrade v={0.76} />
      <ThemeGrade theme={theme} />
      <FilmLayer grainOpacity={0.14} />
    </AbsoluteFill>
  );
};

/**
 * 5. Living Engraved Diorama & Blueprint Plate (`motion-split-compare`)
 */
const DossierDioramaCompareScene: React.FC<{
  beat: DocumentaryBeat;
  topic: string;
}> = ({ beat, topic }) => {
  const { s } = useSec();
  const data: DocumentaryMotionData = beat.motionData || {};
  const left = data.compareLeft || { label: "BEFORE", value: "28%", percent: 0.28 };
  const right = data.compareRight || { label: "AFTER", value: "72%", percent: 0.72 };
  const isNaval = /\b(sea|ocean|ship|navy|fleet|island|port|boat|water|trade|canal)\b/i.test(`${topic} ${beat.narration}`);
  const theme = pickDossierTheme(topic, beat.chapterTitle);

  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      <Audio src={staticFile("audio/paper-flip.mp3")} volume={0.24} />
      <Sequence from={42} durationInFrames={36}>
        <Audio src={staticFile("audio/dossier/stamp.mp3")} volume={0.28} />
      </Sequence>

      <Cam3D
        keys={[
          { t: 0, x: 0, y: 12, z: 0.96, tilt: 11, roll: 0.8 },
          { t: 4, x: -12, y: -6, z: 1.04, tilt: 6, roll: 0, e: "soft" },
        ]}
      >
        <ProDesk x0={-1600} y0={-1200} w={3400} h={2400} />
        <LampPools pools={[{ x: -140, y: -120, r: 940, a: 0.26 }]} />

        <PaperCard x={0} y={0} w={1380} h={720} rot={1.2} t0={0.05} from={[-70, -80, -4]}>
          {/* Top-left living engraved diorama plate */}
          <div style={{ position: "absolute", left: 52, top: 82, width: 650, height: 560, border: `2px solid ${INK}`, overflow: "hidden" }}>
            <svg width={650} height={560} viewBox="0 0 650 560">
              {isNaval ? (
                <>
                  <SkyEngraved w={650} hz={340} />
                  <WaveRow y={365} x0={0} x1={650} amp={10} wl={90} speed={42} op={0.55} />
                  <ShipPro x={315 + Math.sin(s * 0.4) * 26} y={385} size={230} />
                  <WaveRow y={415} x0={0} x1={650} amp={14} wl={110} speed={68} width={2.4} op={0.7} />
                  <WaveRow y={472} x0={0} x1={650} amp={16} wl={130} speed={90} width={2.6} op={0.45} />
                </>
              ) : (
                <>
                  <SkyEngraved w={650} hz={390} night />
                  <Skyline w={650} hz={430} s={s} speed={14} scale={0.95} />
                  <rect x={0} y={430} width={650} height={130} fill="#251d16" />
                  <StreetLamp x={140} y={445} s={s} h={210} />
                  <VintageCar x={260 + ((s * 95) % 480) - 180} y={462} s={s} sc={0.78} speed={160} />
                  <Rain w={650} h={560} s={s} n={64} op={0.52} />
                </>
              )}
            </svg>
          </div>

          <svg width={1380} height={720} style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
            <SvgTape x={52} y={46} text={`PLATE 02 · ${(beat.onScreenTitle || beat.chapterTitle).toUpperCase().slice(0, 28)}`} t={0.1} size={20} />
            {/* Strike out left old value & circle right new value */}
            <PenPath d="M800,320 L1085,225" t={0.85} dur={0.45} width={7} />
            <PenPath d={wobblyEllipse(1030, 505, 195, 78, 5)} t={1.25} dur={0.6} width={6} />
          </svg>

          {/* Right comparison table */}
          <div style={{ position: "absolute", left: 760, top: 140, width: 550 }}>
            <div style={{ fontFamily: DOSSIER_T.font.mono, fontWeight: 700, fontSize: 18, letterSpacing: "0.2em", color: DOSSIER_T.color.inkSoft }}>
              {left.label}
            </div>
            <div style={{ fontFamily: DOSSIER_T.font.serif, fontWeight: 700, fontSize: 98, color: "rgba(29,25,20,0.48)", marginTop: 6 }}>
              {left.value}
            </div>

            <div style={{ height: 2, background: "rgba(29,25,20,0.2)", margin: "28px 0" }} />

            <div style={{ fontFamily: DOSSIER_T.font.mono, fontWeight: 700, fontSize: 18, letterSpacing: "0.2em", color: DOSSIER_T.color.red }}>
              {right.label}
            </div>
            <div style={{ fontFamily: DOSSIER_T.font.serif, fontWeight: 700, fontSize: 112, color: INK, marginTop: 6 }}>
              {right.value}
            </div>
          </div>

          <Stamp text="SHIFT" t={1.45} x={1185} y={180} rot={-11} size={46} />
        </PaperCard>

        <Blinds op={0.18} />
      </Cam3D>

      <DustBeam n={16} op={0.8} />
      <LightGrade v={0.76} />
      <ThemeGrade theme={theme} />
      <FilmLayer grainOpacity={0.14} />
    </AbsoluteFill>
  );
};

/**
 * 6. Whole-Desk Continuous 3D Camera Glide (`motion-process-flow`)
 */
const DossierProcessDeskScene: React.FC<{
  beat: DocumentaryBeat;
  topic: string;
}> = ({ beat, topic }) => {
  const { durationInFrames, fps } = useVideoConfig();
  const durSec = Math.max(3, durationInFrames / fps);
  const data: DocumentaryMotionData = beat.motionData || {};
  const steps =
    Array.isArray(data.flowSteps) && data.flowSteps.length >= 2
      ? data.flowSteps.slice(0, 3)
      : [
          { step: "01", title: "Origin", detail: "The catalyst that began the investigation." },
          { step: "02", title: "Turning Point", detail: "Evidence shifted the entire timeline." },
          { step: "03", title: "Outcome", detail: "A lasting change recorded in history." },
        ];
  const theme = pickDossierTheme(topic, beat.chapterTitle);
  const coords: Array<{ x: number; y: number; rot: number }> = [
    { x: -560, y: 20, rot: -4 },
    { x: 0, y: -50, rot: 2 },
    { x: 560, y: 30, rot: -3 },
  ];

  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      <Audio src={staticFile("audio/whoosh.mp3")} volume={0.18} />

      <Cam3D
        keys={[
          { t: 0, x: -420, y: 10, z: 0.94, tilt: 16, roll: -1.5 },
          { t: durSec * 0.5, x: 0, y: -25, z: 0.92, tilt: 12, roll: 0.4, e: "io" },
          { t: durSec, x: 380, y: 12, z: 0.9, tilt: 11, roll: 1, e: "soft" },
        ]}
      >
        <ProDesk x0={-1800} y0={-1200} w={3600} h={2400} />
        <LampPools pools={[{ x: -480, y: -120, r: 780, a: 0.24 }, { x: 460, y: -80, r: 780, a: 0.22 }]} />

        {steps.map((st, idx) => {
          const c = coords[idx] || coords[0];
          return (
            <PaperCard key={idx} x={c.x} y={c.y} w={460} h={420} rot={c.rot} t0={idx * 0.35} pin tape={false}>
              <div style={{ padding: "58px 36px 32px" }}>
                <div style={{ fontFamily: DOSSIER_T.font.mono, fontWeight: 700, fontSize: 18, letterSpacing: "0.22em", color: DOSSIER_T.color.red, marginBottom: 14 }}>
                  DOSSIER {st.step}
                </div>
                <div style={{ fontFamily: DOSSIER_T.font.serif, fontWeight: 700, fontSize: 32, lineHeight: 1.18, color: INK, marginBottom: 16 }}>
                  {st.title}
                </div>
                <div style={{ fontFamily: DOSSIER_T.font.mono, fontSize: 20, lineHeight: 1.48, color: DOSSIER_T.color.inkSoft }}>
                  {st.detail}
                </div>
              </div>
            </PaperCard>
          );
        })}

        <svg width={2000} height={1100} viewBox="-1000 -550 2000 1100" style={{ position: "absolute", left: -1000, top: -550, pointerEvents: "none" }}>
          <StringLine a={[-542, -170]} b={[18, -240]} t={0.5} dur={0.6} sag={52} />
          <StringLine a={[18, -240]} b={[578, -160]} t={1.0} dur={0.6} sag={58} />
        </svg>

        <Blinds op={0.18} />
      </Cam3D>

      <DepthOfField amt={2.8} />
      <DustBeam n={18} op={0.8} />
      <LightGrade v={0.76} />
      <ThemeGrade theme={theme} />
      <FilmLayer grainOpacity={0.14} />
    </AbsoluteFill>
  );
};

export const DossierMotionBeatView: React.FC<{
  beat: DocumentaryBeat;
  topic?: string;
}> = ({ beat, topic = "" }) => {
  const layout = String(beat.layout || "motion-collage");
  switch (layout) {
    case "motion-kinetic-headlines":
      return <DossierFlipCalendarScene beat={beat} topic={topic} />;
    case "motion-map-network":
      return <DossierBrassGlobeScene beat={beat} topic={topic} />;
    case "motion-chart":
      return <DossierIconArrayScene beat={beat} topic={topic} />;
    case "motion-split-compare":
      return <DossierDioramaCompareScene beat={beat} topic={topic} />;
    case "motion-process-flow":
      return <DossierProcessDeskScene beat={beat} topic={topic} />;
    case "motion-collage":
    default:
      return <DossierCollageScene beat={beat} topic={topic} />;
  }
};

/**
 * Speech-driven Vertical 9:16 & 16:9 Vintage Dossier PRO Stage for Shorts / Wisdom.
 * Reacts strictly to what the speaker is ACTUALLY saying:
 *  - Shows Split-Flap Calendar ONLY when the speaker genuinely mentions a real year
 *  - Shows Brass d3-geo Globe ONLY when the speaker genuinely mentions a real city/country
 *  - Otherwise rotates archival speaker video, ledger metrics, red-pen contrast memos,
 *    typewritten field notes, and quote cards matched to the active spoken beat!
 */
export const DossierVerticalShortStage: React.FC<{
  aspect: "9:16" | "16:9";
  videoSrc: string;
  faceImageSrc?: string;
  speakerCutoutSrc?: string;
  startFromFrame?: number;
  captions: CaptionPage[];
  visualBeats?: WisdomVisualBeat[];
  title: string;
  speaker: string;
  brandHandle: string;
}> = ({
  aspect,
  videoSrc,
  faceImageSrc,
  speakerCutoutSrc,
  startFromFrame = 0,
  captions,
  visualBeats,
  title,
  speaker,
  brandHandle,
}) => {
  const { f, fps, durationInFrames } = {
    ...useSec(),
    durationInFrames: useVideoConfig().durationInFrames,
  };
  const isVertical = aspect === "9:16";
  const safeStart = Math.max(0, Number(startFromFrame) || 0);
  const portraitSrc = speakerCutoutSrc || faceImageSrc || "";
  const theme = pickDossierTheme(title, speaker);

  const beats =
    Array.isArray(visualBeats) && visualBeats.length > 0
      ? visualBeats
      : deriveSpeechVisualBeats(captions, durationInFrames, fps, speaker, title);
  let activeIdx = beats.findIndex((b) => f >= b.startFrame && f < b.endFrame);
  if (activeIdx < 0) {
    for (let i = beats.length - 1; i >= 0; i--) {
      if (f >= beats[i].startFrame) {
        activeIdx = i;
        break;
      }
    }
    if (activeIdx < 0) activeIdx = 0;
  }
  const activeBeat = beats[activeIdx] || beats[beats.length - 1];
  const localFrame = Math.max(0, f - (activeBeat?.startFrame || 0));
  const ls = localFrame / Math.max(1, fps);

  const { page, ms } = getActiveCaptionPage(captions, f, fps);
  const sfxAudio = beats.slice(0, 8).map((b, bi) => {
    const file = b.mentionedYear
      ? "audio/dossier/flap.mp3"
      : b.sceneKind === "contrast-shift" || b.sceneKind === "step-loop"
        ? "audio/paper-flip.mp3"
        : b.sceneKind === "number-impact"
          ? "audio/dossier/stamp.mp3"
          : bi % 2 === 0
            ? "audio/whoosh.mp3"
            : "audio/dossier/stamp.mp3";
    return (
      <Sequence key={b.id || bi} from={Math.max(0, b.startFrame)} durationInFrames={42}>
        <Audio src={staticFile(file)} volume={0.26} />
      </Sequence>
    );
  });

  const deskHeader = (
    <div
      style={{
        position: "absolute",
        top: isVertical ? 76 : 42,
        left: isVertical ? 54 : 74,
        right: isVertical ? 54 : 74,
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        zIndex: 40,
      }}
    >
      <div
        style={{
          backgroundColor: DOSSIER_T.color.tape,
          color: DOSSIER_T.color.tapeText,
          padding: "6px 16px",
          fontFamily: DOSSIER_T.font.mono,
          fontWeight: 700,
          fontSize: isVertical ? 18 : 14,
          letterSpacing: "0.14em",
        }}
      >
        {(activeBeat?.eyebrow || speaker || "WISDOM FILE").toUpperCase().slice(0, 24)}
      </div>
      <div
        style={{
          fontFamily: DOSSIER_T.font.mono,
          fontSize: isVertical ? 16 : 13,
          color: "rgba(239,230,210,0.7)",
        }}
      >
        {brandHandle || "@qabid1"}
      </div>
    </div>
  );

  const captionBar = page ? (
    <div
      style={{
        position: "absolute",
        left: isVertical ? 56 : 160,
        right: isVertical ? 56 : 160,
        bottom: isVertical ? 188 : 76,
        display: "flex",
        flexWrap: "wrap",
        justifyContent: "center",
        gap: "8px 12px",
        zIndex: 42,
        pointerEvents: "none",
      }}
    >
      {page.words.map((w, idx) => {
        const active = ms >= w.startMs && ms <= w.endMs + 110;
        return (
          <span
            key={`${w.startMs}-${idx}`}
            style={{
              backgroundColor: active ? DOSSIER_T.color.red : DOSSIER_T.color.tape,
              color: "#efe6d2",
              fontFamily: DOSSIER_T.font.mono,
              fontWeight: 700,
              fontSize: isVertical ? 38 : 34,
              letterSpacing: "0.06em",
              padding: "4px 12px",
              boxShadow: "0 4px 14px rgba(0,0,0,0.65)",
            }}
          >
            {w.text.toUpperCase()}
          </span>
        );
      })}
    </div>
  ) : null;

  const beatStamp = (activeBeat?.highlightWord || "TRUTH").toUpperCase().slice(0, 12);
  let body: React.ReactNode;

  if (activeBeat?.mentionedYear) {
    // REAL spoken year only! Never render a hardcoded fallback date.
    const spokenDt = parseDossierDate(activeBeat.mentionedYear, activeBeat.spokenExcerpt);
    const monthSeq = flipSeq("JAN", spokenDt.month, 0.45, 4, 0.08, MONTHS, `sm-${activeIdx}`);
    const daySeq = flipSeq("01", spokenDt.day, 0.58, 4, 0.07, DAYS, `sd-${activeIdx}`);
    const yearSeqs = activeBeat.mentionedYear
      .slice(0, 4)
      .split("")
      .map((ch, idx) =>
        flipSeq(String((Number(ch) + 6) % 10), ch, 0.65 + idx * 0.09, 4, 0.07, DIG, `sy-${activeIdx}-${idx}`)
      );

    body = (
      <Cam3D
        keys={[
          { t: 0, x: 0, y: 20, z: isVertical ? 0.92 : 0.98, tilt: 16, roll: -1.5 },
          { t: 10, x: 10, y: -12, z: isVertical ? 0.98 : 1.04, tilt: 10, roll: 0, e: "soft" },
        ]}
      >
        <ProDesk x0={-1600} y0={-1600} w={3200} h={3200} />
        <LampPools pools={[{ x: -120, y: -180, r: 900, a: 0.28 }]} />
        <CoffeeCup x={isVertical ? -290 : -620} y={isVertical ? -470 : -220} r={66} />
        <div style={{ position: "absolute", left: -410, top: -250, width: 820, height: 500 }}>
          <div
            style={{
              position: "absolute",
              inset: 0,
              borderRadius: 28,
              background: "linear-gradient(160deg,#3a3129 0%,#1c1712 55%,#120e0b 100%)",
              boxShadow: "28px 46px 60px rgba(0,0,0,0.75)",
            }}
          />
          <div style={{ position: "absolute", left: 40, top: 42, display: "flex", gap: 18 }}>
            <FlapCell seq={monthSeq} w={410} h={200} size={132} />
            <FlapCell seq={daySeq} w={310} h={200} size={132} />
          </div>
          <div style={{ position: "absolute", left: 40, top: 266, display: "flex", gap: 12 }}>
            {yearSeqs.map((seq, idx) => (
              <FlapCell key={idx} seq={seq} w={176} h={195} size={132} />
            ))}
          </div>
        </div>
        <Blinds op={0.2} />
      </Cam3D>
    );
  } else if (activeBeat?.mentionedLocation) {
    // REAL spoken city/country only! Centered directly on that location's coordinates.
    const loc = activeBeat.mentionedLocation;
    const rotLon = loc.lon + (ls * 6 - 10);
    body = (
      <Cam3D
        keys={[
          { t: 0, x: 0, y: 12, z: isVertical ? 0.94 : 0.98, tilt: 12, roll: 0 },
          { t: 10, x: 0, y: 0, z: isVertical ? 1.02 : 1.04, tilt: 8, roll: 0, e: "soft" },
        ]}
      >
        <ProDesk x0={-1600} y0={-1600} w={3200} h={3200} />
        <LampPools pools={[{ x: -120, y: -120, r: 900, a: 0.28 }]} />
        <DossierGlobe cx={0} cy={-30} R={isVertical ? 365 : 390} lon={rotLon} lat={Math.max(-35, Math.min(45, loc.lat))} id={`shglb-${activeIdx}`}>
          {(g) => {
            const pLoc = g.vis([loc.lon, loc.lat]) ? g.P([loc.lon, loc.lat]) : null;
            return <g>{pLoc && <PulsePro x={pLoc[0]} y={pLoc[1]} t={0.1} r={12} />}</g>;
          }}
        </DossierGlobe>
        <div
          style={{
            position: "absolute",
            left: isVertical ? -360 : -460,
            top: isVertical ? 380 : 310,
            width: isVertical ? 720 : 920,
            textAlign: "center",
            fontFamily: DOSSIER_T.font.mono,
            fontWeight: 700,
            fontSize: 28,
            letterSpacing: "0.14em",
            color: "#efe6d2",
            textShadow: "0 4px 16px rgba(0,0,0,0.8)",
          }}
        >
          {loc.label.toUpperCase()} · {activeBeat.headline.toUpperCase()}
        </div>
        <Blinds op={0.18} />
      </Cam3D>
    );
  } else if (activeBeat?.sceneKind === "speaker-spotlight") {
    body = (
      <Cam3D
        keys={[
          { t: 0, x: 0, y: 12, z: isVertical ? 0.96 : 0.98, tilt: 12, roll: -1.5 },
          { t: 10, x: 10, y: -12, z: isVertical ? 1.04 : 1.05, tilt: 7, roll: 0, e: "soft" },
        ]}
      >
        <ProDesk x0={-1600} y0={-1600} w={3200} h={3200} />
        <LampPools pools={[{ x: -120, y: -160, r: 900, a: 0.28 }]} />
        <CoffeeCup x={isVertical ? -310 : -640} y={isVertical ? -520 : -240} r={62} />
        <PaperCard x={0} y={-20} w={isVertical ? 820 : 980} h={isVertical ? 880 : 620} rot={-2.2} t0={0} pin tape={false}>
          {videoSrc ? (
            <OffthreadVideo
              src={videoSrc}
              startFrom={safeStart}
              muted
              style={{
                width: "calc(100% - 56px)",
                height: "calc(100% - 160px)",
                margin: "34px 28px 0",
                objectFit: "cover",
                filter: "sepia(0.18) contrast(1.06) saturate(0.94)",
              }}
            />
          ) : portraitSrc ? (
            <Img
              src={portraitSrc}
              style={{
                width: "calc(100% - 56px)",
                height: "calc(100% - 160px)",
                margin: "34px 28px 0",
                objectFit: "cover",
                filter: "sepia(0.18) contrast(1.08) saturate(0.94)",
              }}
            />
          ) : null}
          <div style={{ padding: "22px 32px", fontFamily: DOSSIER_T.font.serif, fontWeight: 700, fontSize: 34, color: INK, textAlign: "center" }}>
            {activeBeat.headline}
          </div>
          <Pin x={isVertical ? 410 : 490} y={20} />
        </PaperCard>
        <Blinds op={0.2} />
      </Cam3D>
    );
  } else if (activeBeat?.sceneKind === "number-impact" && activeBeat.metricValue) {
    body = (
      <Cam3D
        keys={[
          { t: 0, x: 0, y: 14, z: isVertical ? 0.94 : 0.98, tilt: 12, roll: 1.2 },
          { t: 10, x: -6, y: -8, z: isVertical ? 1.02 : 1.04, tilt: 8, roll: 0, e: "soft" },
        ]}
      >
        <ProDesk x0={-1600} y0={-1600} w={3200} h={3200} />
        <LampPools pools={[{ x: -120, y: -140, r: 900, a: 0.28 }]} />
        <PaperCard x={0} y={-20} w={isVertical ? 840 : 1060} h={isVertical ? 680 : 500} rot={1.8} t0={0} pin>
          <div style={{ padding: "64px 52px", textAlign: "center" }}>
            <div style={{ fontFamily: DOSSIER_T.font.mono, fontWeight: 700, fontSize: 22, letterSpacing: "0.2em", color: DOSSIER_T.color.red, marginBottom: 16 }}>
              {activeBeat.eyebrow}
            </div>
            <div style={{ fontFamily: DOSSIER_T.font.serif, fontWeight: 700, fontSize: isVertical ? 148 : 132, lineHeight: 0.95, color: INK, marginBottom: 20 }}>
              {activeBeat.metricValue}
            </div>
            <div style={{ fontFamily: DOSSIER_T.font.serif, fontStyle: "italic", fontSize: 40, color: "#3b3228", lineHeight: 1.2 }}>
              {activeBeat.metricLabel || activeBeat.headline}
            </div>
          </div>
          <Stamp text={beatStamp} t={0} x={isVertical ? 610 : 810} y={isVertical ? 550 : 390} rot={-10} size={46} />
          <Pin x={isVertical ? 420 : 530} y={18} />
        </PaperCard>
        <Blinds op={0.18} />
      </Cam3D>
    );
  } else if (activeBeat?.sceneKind === "contrast-shift") {
    const leftTxt = activeBeat.contrastLeft || "Old Mindset";
    const rightTxt = activeBeat.contrastRight || activeBeat.headline;
    body = (
      <Cam3D
        keys={[
          { t: 0, x: 0, y: 12, z: isVertical ? 0.95 : 0.98, tilt: 12, roll: -1.2 },
          { t: 10, x: 6, y: -8, z: isVertical ? 1.02 : 1.04, tilt: 7, roll: 0, e: "soft" },
        ]}
      >
        <ProDesk x0={-1600} y0={-1600} w={3200} h={3200} />
        <LampPools pools={[{ x: -120, y: -120, r: 900, a: 0.28 }]} />
        <PaperCard x={0} y={-20} w={isVertical ? 840 : 1080} h={isVertical ? 720 : 500} rot={-1.8} t0={0} pin>
          <div style={{ padding: "70px 56px", textAlign: "left" }}>
            <div style={{ fontFamily: DOSSIER_T.font.mono, fontSize: 20, letterSpacing: "0.2em", color: "#5e5042", marginBottom: 22 }}>
              MINDSET SHIFT // MEMO
            </div>
            <div style={{ position: "relative", display: "inline-block", fontFamily: DOSSIER_T.font.serif, fontSize: isVertical ? 48 : 44, color: "#6b5d4e", marginBottom: 28, textDecoration: "line-through", textDecorationColor: DOSSIER_T.color.red, textDecorationThickness: "5px" }}>
              {leftTxt}
            </div>
            <div style={{ borderTop: `2px solid rgba(35,28,22,0.2)`, paddingTop: 26 }}>
              <div style={{ fontFamily: DOSSIER_T.font.mono, fontSize: 18, letterSpacing: "0.16em", color: DOSSIER_T.color.red, marginBottom: 10 }}>
                INSTEAD:
              </div>
              <div style={{ fontFamily: DOSSIER_T.font.serif, fontWeight: 700, fontSize: isVertical ? 60 : 56, lineHeight: 1.12, color: INK }}>
                {rightTxt}
              </div>
            </div>
            <div style={{ marginTop: 28, fontFamily: DOSSIER_T.font.mono, fontSize: 22, color: "#4a3f34", lineHeight: 1.38 }}>
              “{activeBeat.spokenExcerpt.slice(0, 92)}”
            </div>
          </div>
          <Pin x={isVertical ? 420 : 540} y={18} />
        </PaperCard>
        <Blinds op={0.18} />
      </Cam3D>
    );
  } else if (activeBeat?.sceneKind === "step-loop" || activeBeat?.sceneKind === "quote-thread") {
    const noteItems =
      activeBeat.loopSteps && activeBeat.loopSteps.length > 0
        ? activeBeat.loopSteps.map((st) => ({ k: st.step, t: st.detail || st.title }))
        : (activeBeat.threadLines || []).map((ln, idx) => ({ k: `0${idx + 1}`, t: ln.text }));
    const safeNotes =
      noteItems.length > 0 ? noteItems : [{ k: "01", t: activeBeat.spokenExcerpt || activeBeat.headline }];
    body = (
      <Cam3D
        keys={[
          { t: 0, x: 0, y: 12, z: isVertical ? 0.95 : 0.98, tilt: 12, roll: 1.1 },
          { t: 10, x: 0, y: -6, z: isVertical ? 1.02 : 1.04, tilt: 8, roll: 0, e: "soft" },
        ]}
      >
        <ProDesk x0={-1600} y0={-1600} w={3200} h={3200} />
        <LampPools pools={[{ x: -120, y: -120, r: 900, a: 0.28 }]} />
        <PaperCard x={0} y={-20} w={isVertical ? 840 : 1080} h={isVertical ? 760 : 520} rot={1.4} t0={0} pin>
          <div style={{ padding: "64px 54px" }}>
            <div style={{ fontFamily: DOSSIER_T.font.mono, fontSize: 20, letterSpacing: "0.2em", color: DOSSIER_T.color.red, marginBottom: 14 }}>
              {activeBeat.eyebrow}
            </div>
            <div style={{ fontFamily: DOSSIER_T.font.serif, fontWeight: 700, fontSize: isVertical ? 46 : 44, lineHeight: 1.15, color: INK, marginBottom: 28 }}>
              {activeBeat.headline}
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
              {safeNotes.slice(0, 3).map((item, idx) => (
                <div key={idx} style={{ display: "flex", alignItems: "flex-start", gap: 18, borderBottom: "1px dashed rgba(35,28,22,0.22)", paddingBottom: 16 }}>
                  <span style={{ fontFamily: DOSSIER_T.font.mono, fontWeight: 700, fontSize: 26, color: DOSSIER_T.color.red }}>
                    {item.k}
                  </span>
                  <span style={{ fontFamily: DOSSIER_T.font.serif, fontSize: isVertical ? 32 : 28, lineHeight: 1.25, color: INK }}>
                    {item.t}
                  </span>
                </div>
              ))}
            </div>
          </div>
          <Pin x={isVertical ? 420 : 540} y={18} />
        </PaperCard>
        <Blinds op={0.18} />
      </Cam3D>
    );
  } else {
    body = (
      <Cam3D
        keys={[
          { t: 0, x: 0, y: 12, z: isVertical ? 0.95 : 0.98, tilt: 12, roll: 1 },
          { t: 10, x: 0, y: 0, z: isVertical ? 1.02 : 1.04, tilt: 8, roll: 0, e: "soft" },
        ]}
      >
        <ProDesk x0={-1600} y0={-1600} w={3200} h={3200} />
        <LampPools pools={[{ x: -120, y: -120, r: 900, a: 0.28 }]} />
        <PaperCard x={0} y={-20} w={isVertical ? 840 : 1080} h={isVertical ? 600 : 480} rot={-2} t0={0}>
          <div style={{ padding: "78px 56px", textAlign: "center" }}>
            <div style={{ fontFamily: DOSSIER_T.font.mono, fontSize: 20, letterSpacing: "0.2em", color: DOSSIER_T.color.red, marginBottom: 18 }}>
              {activeBeat?.eyebrow || "SPOKEN TRUTH"}
            </div>
            <div style={{ fontFamily: DOSSIER_T.font.serif, fontWeight: 700, fontSize: isVertical ? 54 : 50, lineHeight: 1.22, color: INK }}>
              “{activeBeat?.headline || title}”
            </div>
            {activeBeat?.spokenExcerpt ? (
              <div style={{ marginTop: 22, fontFamily: DOSSIER_T.font.mono, fontSize: 22, color: "#4b4036", lineHeight: 1.38 }}>
                {activeBeat.spokenExcerpt.slice(0, 88)}
              </div>
            ) : null}
          </div>
          <Stamp text={beatStamp} t={0} x={isVertical ? 600 : 820} y={isVertical ? 485 : 375} rot={-12} size={46} />
        </PaperCard>
        <Blinds op={0.18} />
      </Cam3D>
    );
  }

  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      {sfxAudio}
      {body}
      <DustBeam n={16} op={0.85} />
      <LightGrade v={0.78} />
      <ThemeGrade theme={theme} />
      <FilmLayer grainOpacity={0.14} />
      {deskHeader}
      {captionBar}
    </AbsoluteFill>
  );
};

/**
 * Spatial 3x2 investigation desk layout coordinates for `ContinuousDossierWorld`.
 * All artifacts coexist physically on ONE 6800x4400 walnut desk so whip-pans,
 * crash-zoom light burns, and the signature `z = 0.34` whole-desk reveal feel
 * like a single uncut documentary camera take.
 */
const WORLD_ZONES: Array<{ x: number; y: number; rot: number; z: number; tilt: number; roll: number }> = [
  { x: -1180, y: -640, rot: -1.5, z: 0.96, tilt: 15, roll: -1.2 }, // Zone 0: Split-Flap Calendar & Coffee
  { x: 80, y: -680, rot: 0, z: 0.94, tilt: 10, roll: 0.4 },       // Zone 1: Brass d3-geo Globe
  { x: 1360, y: -600, rot: 2.0, z: 0.94, tilt: 11, roll: 1.0 },   // Zone 2: Evidence Photos & Red String
  { x: -1100, y: 640, rot: -1.8, z: 0.95, tilt: 10, roll: -0.9 }, // Zone 3: Icon-Array Tally Sheet
  { x: 140, y: 660, rot: 1.2, z: 0.95, tilt: 9, roll: 0.6 },      // Zone 4: Living Engraved Diorama & Compare
  { x: 1380, y: 620, rot: -2.0, z: 0.96, tilt: 12, roll: -0.8 },  // Zone 5: Verdict Dossier & Stamp
];

export const ContinuousDossierWorld: React.FC<{
  beats: DocumentaryBeat[];
  topic: string;
  showCaptions?: boolean;
  revealWholeDesk?: boolean;
  chapterAudioDelayFrames?: number;
}> = ({
  beats,
  topic,
  showCaptions = true,
  revealWholeDesk = true,
  chapterAudioDelayFrames = 0,
}) => {
  const { f, s, fps } = useSec();
  const compDurationFrames = useVideoConfig().durationInFrames;
  const safeBeats = beats.length > 0 ? beats : [];
  const theme = pickDossierTheme(topic, safeBeats[0]?.chapterTitle || "");

  // Compute non-overlapping beat windows inside the continuous single-take desk world,
  // smoothly scaled to match the host Sequence duration so Zone 5 is never clipped.
  const rawTotalFrames = Math.max(
    90,
    safeBeats.reduce((acc, b) => acc + Math.max(45, Number(b.durationInFrames) || 120), 0)
  );
  const scaleFactor =
    compDurationFrames > 0 && compDurationFrames < rawTotalFrames
      ? compDurationFrames / rawTotalFrames
      : 1;
  const totalDurFrames = Math.max(90, Math.round(rawTotalFrames * scaleFactor));
  let cursorFrame = 0;
  const spans = safeBeats.map((b, idx) => {
    const durFrames = Math.max(45, Math.round((Number(b.durationInFrames) || 120) * scaleFactor));
    const startFrame = cursorFrame;
    const endFrame = startFrame + durFrames;
    cursorFrame = endFrame;
    const zoneIdx = idx % WORLD_ZONES.length;
    const zBase = WORLD_ZONES[zoneIdx];
    const lapOffset = Math.floor(idx / WORLD_ZONES.length) * 80;
    return {
      beat: b,
      idx,
      zoneIdx,
      startFrame,
      endFrame,
      durFrames,
      startSec: startFrame / fps,
      endSec: endFrame / fps,
      x: zBase.x + lapOffset,
      y: zBase.y + lapOffset * 0.4,
      z: zBase.z,
      tilt: zBase.tilt,
      roll: zBase.roll,
    };
  });

  // Build one continuous CK[] camera track with whip-pans, crash-zoom light burns, and mid-film z=0.34 whole-desk reveal
  const keys: CK[] = [];
  const burnPeaks: number[] = [];
  const shakes: Shake[] = [];
  const midRevealAfterIdx = revealWholeDesk && spans.length >= 4 ? Math.floor(spans.length / 2) - 1 : -1;

  spans.forEach((sp, i) => {
    const dur = Math.max(1.2, sp.endSec - sp.startSec);
    if (i === 0) {
      keys.push({ t: 0, x: sp.x - 18, y: sp.y + 38, z: sp.z * 0.94, tilt: 25, roll: sp.roll - 1.4 });
      keys.push({ t: Math.min(dur * 0.35, 1.15), x: sp.x, y: sp.y, z: sp.z, tilt: 15, roll: sp.roll, e: "out" });
      keys.push({ t: Math.max(sp.startSec + 0.6, sp.endSec - 0.35), x: sp.x + 18, y: sp.y - 10, z: sp.z * 1.06, tilt: 13, roll: sp.roll * 0.5, e: "soft" });
      shakes.push({ t: sp.startSec + 1.55, amp: 5, dur: 0.24 });
      return;
    }

    const prev = spans[i - 1];
    const transitionStart = Math.max(prev.startSec + 0.5, sp.startSec - 0.22);

    if (i - 1 === midRevealAfterIdx) {
      // Signature whole-desk pull-back reveal (z = 0.34) showing all cards, globe & red strings together
      const revealPeak = sp.startSec + 0.55;
      const revealHold = Math.min(sp.endSec - 0.55, sp.startSec + 1.55);
      keys.push({ t: transitionStart, x: 120, y: 0, z: 0.34, tilt: 4, roll: 1.5, e: "io" });
      keys.push({ t: Math.max(revealPeak, revealHold - 0.1), x: 120, y: 0, z: 0.35, tilt: 4.5, roll: 1.1, e: "soft" });
      keys.push({ t: Math.min(sp.endSec - 0.2, revealHold + 0.65), x: sp.x, y: sp.y, z: sp.z, tilt: sp.tilt, roll: sp.roll, e: "crash" });
      keys.push({ t: sp.endSec - 0.15, x: sp.x + 12, y: sp.y - 8, z: sp.z * 1.05, tilt: sp.tilt - 2, roll: 0, e: "soft" });
      return;
    }

    const useCrashBurn = sp.beat.transitionIn === "crash-zoom-burn" || (!sp.beat.transitionIn && i % 2 === 0);
    if (useCrashBurn) {
      // Crash-zoom into warm amber screen-blend light burn -> crane reveal down onto next artifact
      const burnT = sp.startSec + 0.04;
      burnPeaks.push(burnT);
      shakes.push({ t: burnT + 0.12, amp: 10, dur: 0.32 });
      keys.push({ t: burnT - 0.02, x: prev.x + 28, y: prev.y - 16, z: prev.z * 1.62, tilt: 28, roll: -2.0, e: "crash" });
      keys.push({ t: burnT + 0.06, x: sp.x, y: sp.y + 42, z: sp.z * 1.24, tilt: 28, roll: 1.2, e: "lin" });
      keys.push({ t: Math.min(sp.endSec - 0.35, burnT + 0.78), x: sp.x, y: sp.y, z: sp.z, tilt: 11, roll: sp.roll, e: "out" });
      keys.push({ t: Math.max(sp.startSec + 0.8, sp.endSec - 0.28), x: sp.x + 14, y: sp.y - 8, z: sp.z * 1.05, tilt: 10, roll: 0, e: "soft" });
    } else {
      // Fast physical whip-pan across the walnut desk with z pullback & roll lean
      const midT = (transitionStart + sp.startSec + 0.16) * 0.5;
      const rollDir = sp.x >= prev.x ? 1.8 : -1.8;
      keys.push({ t: transitionStart, x: prev.x, y: prev.y, z: prev.z * 1.02, tilt: prev.tilt, roll: 0, e: "soft" });
      keys.push({ t: midT, x: (prev.x + sp.x) * 0.5, y: (prev.y + sp.y) * 0.5, z: 0.72, tilt: 12, roll: rollDir, e: "io" });
      keys.push({ t: sp.startSec + 0.18, x: sp.x, y: sp.y, z: sp.z, tilt: sp.tilt, roll: 0, e: "out" });
      keys.push({ t: Math.max(sp.startSec + 0.65, sp.endSec - 0.26), x: sp.x + 16, y: sp.y - 8, z: sp.z * 1.05, tilt: Math.max(6, sp.tilt - 2), roll: 0, e: "soft" });
    }
  });

  // Rack-focus open blur (9 -> 0 over first 0.55s)
  const openBlur = interpolate(s, [0, 0.55], [9, 0], { ...clamp, easing: DOSSIER_EZ.out });

  // Active beat lookup for narration captions & subtle chapter badge
  const activeSpan = spans.find((sp) => f >= sp.startFrame && f < sp.endFrame) || spans[0];
  const activeLocalFrame = activeSpan ? Math.max(0, f - activeSpan.startFrame) : 0;
  const { page, ms } = activeSpan
    ? getActiveCaptionPage(activeSpan.beat.captions || [], activeLocalFrame, fps)
    : { page: null, ms: 0 };

  // Extract data for each physical station from the beat assigned to that zone (with graceful fallback)
  const beatForZone = (zIdx: number): DocumentaryBeat => {
    const match = spans.find((sp) => sp.zoneIdx === zIdx)?.beat;
    return (
      match ||
      safeBeats[zIdx % Math.max(1, safeBeats.length)] || {
        id: `fallback-${zIdx}`,
        chapterIndex: zIdx,
        chapterTitle: topic || "Investigation",
        layout: "motion-collage",
        narration: "",
        durationInFrames: 120,
      }
    );
  };

  const b0 = beatForZone(0);
  const b1 = beatForZone(1);
  const b2 = beatForZone(2);
  const b3 = beatForZone(3);
  const b4 = beatForZone(4);
  const b5 = beatForZone(5);

  const z0Start = spans.find((sp) => sp.zoneIdx === 0)?.startSec ?? 0;
  const z1Start = spans.find((sp) => sp.zoneIdx === 1)?.startSec ?? 3.5;
  const z2Start = spans.find((sp) => sp.zoneIdx === 2)?.startSec ?? 7.0;
  const z3Start = spans.find((sp) => sp.zoneIdx === 3)?.startSec ?? 10.5;
  const z4Start = spans.find((sp) => sp.zoneIdx === 4)?.startSec ?? 14.0;
  const z5Start = spans.find((sp) => sp.zoneIdx === 5)?.startSec ?? 17.5;

  // Zone 0: Split-Flap Calendar
  const dt0 = parseDossierDate(b0.chapterEra || "", `${b0.onScreenTitle || ""} ${b0.narration || ""}`);
  const monthSeq = flipSeq("JAN", dt0.month, z0Start + 0.65, 5, 0.08, MONTHS, "wm");
  const daySeq = flipSeq("01", dt0.day, z0Start + 0.8, 6, 0.07, DAYS, "wd");
  const yearSeqs = dt0.year.split("").map((ch, idx) =>
    flipSeq(String((Number(ch) + 7) % 10), ch, z0Start + 0.9 + idx * 0.12, 5 + idx, 0.07, DIG, `wy${idx}`)
  );
  const redDot = interpolate(s, [z0Start + 1.35, z0Start + 1.55], [0, 1], clamp);
  const memoHeadline = String(b0.motionData?.highlightPhrase || b0.onScreenTitle || b0.chapterTitle || topic).slice(0, 82);

  // Zone 1: Brass d3-geo Globe
  const mapNodes = (Array.isArray(b1.motionData?.mapNodes) ? b1.motionData?.mapNodes : []).filter(
    (n) => typeof n.lon === "number" && typeof n.lat === "number"
  );
  const hubs: Array<{ name: string; ll: P2 }> =
    mapNodes.length >= 2
      ? mapNodes.slice(0, 3).map((n) => ({ name: n.name.toUpperCase(), ll: [n.lon as number, n.lat as number] }))
      : [
          { name: "LONDON", ll: [-0.1, 51.5] },
          { name: "NEW YORK", ll: [-74.0, 40.7] },
        ];
  const gA = hubs[0].ll;
  const gB = hubs[1].ll;
  const midLon = (gA[0] + gB[0]) / 2;
  const midLat = (gA[1] + gB[1]) / 2;
  const routeMiles = computeGreatCircleMiles(gA, gB);
  const routeGeo = geoDense([gA, gB], 0.03);
  const routeU = interpolate(s, [z1Start + 0.25, z1Start + 2.0], [0, 1], { ...clamp, easing: DOSSIER_EZ.io });
  const rotLon = interpolate(s, [0, totalDurFrames / fps], [midLon - 18, midLon + 14], clamp);
  const rotLat = Math.max(-35, Math.min(45, midLat * 0.55 + 10));

  // Zone 2: Evidence Photos + Red String
  const cPhotos = (b2.motionData?.collagePhotos || []).filter(Boolean);
  const p1 = cPhotos[0] || b2.bgImageSrc || b0.bgImageSrc || "";
  const p2 = cPhotos[1] || p1;

  // Zone 3: Icon-Array Tally Sheet
  const chartPts =
    Array.isArray(b3.motionData?.chartPoints) && b3.motionData.chartPoints.length >= 2
      ? b3.motionData.chartPoints.slice(0, 4)
      : [
          { label: "EARLY", value: 25, display: "25%" },
          { label: "PEAK", value: 78, display: "78%" },
        ];
  const heroVal = String(b3.statValue || chartPts[chartPts.length - 1]?.display || "78%");
  const totalDots = 160; // 20x8 fast crisp tally grid
  const maxVal = Math.max(1, ...chartPts.map((pt) => Number(pt.value) || 0));
  const tallyProg = interpolate(s, [0.2, Math.max(1.2, z3Start + 1.2)], [0.68, 1], { ...clamp, easing: DOSSIER_EZ.io });
  const redCut = Math.round(totalDots * (Number(chartPts[chartPts.length - 1]?.value || 1) / (maxVal * 1.25)));
  const visibleDots = Math.round(totalDots * tallyProg);

  // Zone 4: Living Engraved Diorama Compare
  const leftCmp = b4.motionData?.compareLeft || { label: "BEFORE", value: "28%", percent: 0.28 };
  const rightCmp = b4.motionData?.compareRight || { label: "AFTER", value: "72%", percent: 0.72 };
  const isNaval = /\b(sea|ocean|ship|navy|naval|fleet|island|port|boat|water|falklands?|malvinas|atlantic|maritime|canal)\b/i.test(`${topic} ${b4.narration || ""}`);

  // Zone 5: Verdict Dossier Card
  const verdictText = String(b5.onScreenTitle || b5.quoteText || b5.chapterTitle || topic).slice(0, 92);
  const verdictStamp = String(b5.chapterEra || "CLOSED").toUpperCase().slice(0, 12);

  return (
    <AbsoluteFill style={{ overflow: "hidden", backgroundColor: "#0c0a08" }}>
      {/* Synced narration, music snippets & J-cut foley SFX (-6 frames lead) */}
      {spans.map((sp) => {
        const audioDelay = sp.beat.isChapterOpener ? chapterAudioDelayFrames : 0;
        const jCutStart = Math.max(0, sp.startFrame - 6);
        const foleyFile =
          sp.idx % 4 === 0
            ? "audio/dossier/flap.mp3"
            : sp.idx % 4 === 1
              ? "audio/whoosh.mp3"
              : sp.idx % 4 === 2
                ? "audio/paper-flip.mp3"
                : "audio/dossier/stamp.mp3";
        return (
          <React.Fragment key={`aud-${sp.beat.id || sp.idx}`}>
            {sp.beat.audioSrc && (
              <Sequence from={sp.startFrame + audioDelay} durationInFrames={Math.max(30, sp.durFrames - audioDelay)}>
                <Audio src={resolveAsset(sp.beat.audioSrc)} volume={1.0} />
              </Sequence>
            )}
            {sp.beat.musicSnippet?.audioSrc && (
              <Sequence from={sp.startFrame + audioDelay} durationInFrames={Math.max(30, sp.durFrames - audioDelay)}>
                <Audio src={resolveAsset(sp.beat.musicSnippet.audioSrc)} volume={0.34} />
              </Sequence>
            )}
            <Sequence from={jCutStart} durationInFrames={42}>
              <Audio src={staticFile(foleyFile)} volume={0.26} />
            </Sequence>
            {sp.idx === 0 && (
              <Sequence from={28} durationInFrames={45}>
                <Audio src={staticFile("audio/dossier/typewriter.mp3")} volume={0.18} />
              </Sequence>
            )}
          </React.Fragment>
        );
      })}

      <AbsoluteFill style={{ filter: openBlur > 0.35 ? `blur(${openBlur.toFixed(1)}px)` : undefined }}>
        <Cam3D keys={keys} shakes={shakes} maxBlur={0} hand={0.6}>
          {/* ONE giant continuous mahogany walnut desk */}
          <ProDesk x0={-3400} y0={-2200} w={6800} h={4400} />
          <LampPools
            pools={[
              { x: -1180, y: -640, r: 980, a: 0.28 },
              { x: 80, y: -680, r: 960, a: 0.26 },
              { x: 1360, y: -600, r: 920, a: 0.24 },
              { x: -1100, y: 640, r: 920, a: 0.22 },
              { x: 140, y: 660, r: 920, a: 0.24 },
              { x: 1380, y: 620, r: 920, a: 0.24 },
            ]}
          />

          {/* Red investigative strings linking EVERY station edge-to-edge on the physical desk */}
          <svg
            width={5600}
            height={3200}
            viewBox="-2800 -1600 5600 3200"
            style={{ position: "absolute", left: -2800, top: -1600, pointerEvents: "none", zIndex: 2 }}
          >
            <StringLine a={[-740, -640]} b={[-310, -680]} t={0.2} dur={0.6} sag={56} />
            <StringLine a={[490, -680]} b={[980, -640]} t={0.5} dur={0.6} sag={64} />
            <StringLine a={[-1180, -222]} b={[-1100, 342]} t={0.8} dur={0.6} sag={46} />
            <StringLine a={[-540, 640]} b={[-420, 660]} t={1.1} dur={0.6} sag={34} />
            <StringLine a={[700, 660]} b={[892, 620]} t={1.4} dur={0.6} sag={38} />
            <StringLine a={[80, -268]} b={[140, 354]} t={1.7} dur={0.7} sag={44} />
            <StringLine a={[1360, -390]} b={[1380, 356]} t={2.0} dur={0.7} sag={46} />
          </svg>

          {/* ZONE 0: Split-Flap Mechanical Calendar + Coffee Cup + Press Memo */}
          <div style={{ position: "absolute", left: WORLD_ZONES[0].x, top: WORLD_ZONES[0].y }}>
            <CoffeeCup x={-620} y={-230} r={74} />
            <svg width={960} height={74} style={{ position: "absolute", left: -455, top: -392, overflow: "visible" }}>
              <SvgTape x={0} y={32} text={`FILE ${dt0.year} · ${String(topic || "DOSSIER").toUpperCase().slice(0, 28)}`} t={0.12} size={22} cps={38} />
            </svg>
            <div style={{ position: "absolute", left: -460, top: -315, width: 920, height: 590 }}>
              <div
                style={{
                  position: "absolute",
                  inset: 0,
                  borderRadius: 32,
                  background: "linear-gradient(160deg,#3a3129 0%,#1c1712 55%,#120e0b 100%)",
                  boxShadow: "36px 56px 66px rgba(0,0,0,0.75), inset 0 2px 0 rgba(255,235,200,0.18)",
                }}
              />
              <div style={{ position: "absolute", left: 22, top: 22, right: 22, bottom: 22, borderRadius: 20, background: "#0e0b09" }} />
              <div style={{ position: "absolute", left: 48, top: 46, display: "flex", gap: 22 }}>
                <FlapCell seq={monthSeq} w={460} h={235} size={156} />
                <FlapCell seq={daySeq} w={310} h={235} size={156} />
              </div>
              <div style={{ position: "absolute", left: 48, top: 312, display: "flex", gap: 14 }}>
                {yearSeqs.map((seq, idx) => (
                  <FlapCell key={idx} seq={seq} w={182} h={232} size={156} />
                ))}
                <div style={{ width: 56, height: 232, position: "relative" }}>
                  <div
                    style={{
                      position: "absolute",
                      left: 10,
                      bottom: 24,
                      width: 32,
                      height: 32,
                      borderRadius: "50%",
                      background: DOSSIER_T.color.red,
                      transform: `scale(${redDot.toFixed(3)})`,
                      boxShadow: "0 0 18px rgba(184,38,43,0.7)",
                    }}
                  />
                </div>
              </div>
            </div>
            <PaperCard x={165} y={350} w={1040} h={138} rot={-1.8} t0={0.35} from={[60, 100, 3]}>
              <div
                style={{
                  padding: "22px 34px",
                  fontFamily: DOSSIER_T.font.serif,
                  fontWeight: 700,
                  fontSize: memoHeadline.length > 52 ? 26 : 32,
                  lineHeight: 1.24,
                  color: INK,
                }}
              >
                {memoHeadline}
              </div>
            </PaperCard>
          </div>

          {/* ZONE 1: Real d3-geo Brass-Ringed Globe */}
          <div style={{ position: "absolute", left: WORLD_ZONES[1].x, top: WORLD_ZONES[1].y }}>
            <DossierGlobe cx={0} cy={12} R={388} lon={rotLon} lat={rotLat} id="wldglb">
              {(g) => {
                const projPts = routeGeo.filter((ll) => g.vis(ll)).map((ll) => g.P(ll)).filter((p): p is P2 => Boolean(p));
                const pa = g.vis(gA) ? g.P(gA) : null;
                const pb = g.vis(gB) ? g.P(gB) : null;
                const midPt = projPts[Math.floor(projPts.length / 2)] || null;
                return (
                  <g>
                    <RoutePro pts={projPts} u={routeU} width={5.5} dash="14 8" />
                    {pa && (
                      <>
                        <PulsePro x={pa[0]} y={pa[1]} t={z1Start} r={10} />
                        <Leader a={pa} b={[pa[0] - 84, pa[1] - 54]} t={z1Start + 0.15} text={hubs[0].name} size={20} anchor="end" />
                      </>
                    )}
                    {pb && (
                      <>
                        <PulsePro x={pb[0]} y={pb[1]} t={z1Start + 0.7} r={10} />
                        <Leader a={pb} b={[pb[0] + 64, pb[1] - 32]} t={z1Start + 0.85} text={hubs[1].name} size={20} red anchor="start" />
                      </>
                    )}
                    {midPt && routeU > 0.35 && (
                      <SvgTape x={midPt[0] + 20} y={midPt[1] - 10} text={`${routeMiles.toLocaleString()} MI`} t={z1Start + 0.9} size={22} />
                    )}
                  </g>
                );
              }}
            </DossierGlobe>
            <svg width={560} height={80} style={{ position: "absolute", left: -450, top: -435, overflow: "visible" }}>
              <SvgTape x={0} y={32} text={(b1.chapterTitle || "GLOBAL ROUTE").toUpperCase().slice(0, 24)} t={0.3} size={22} />
            </svg>
          </div>

          {/* ZONE 2: Pinned Archival Evidence Photos & Stamp */}
          <div style={{ position: "absolute", left: WORLD_ZONES[2].x, top: WORLD_ZONES[2].y }}>
            <PaperCard x={-230} y={-20} w={490} h={390} rot={-5} t0={0.1} pin tape={false}>
              {p1 ? (
                <Img
                  src={resolveAsset(p1)}
                  style={{
                    width: "calc(100% - 36px)",
                    height: "calc(100% - 76px)",
                    margin: "18px 18px 0",
                    objectFit: "cover",
                    filter: "sepia(0.28) contrast(1.08) saturate(0.84)",
                  }}
                />
              ) : (
                <div style={{ height: "calc(100% - 76px)", margin: "18px 18px 0", background: "#231c15" }} />
              )}
              <div style={{ padding: "10px 22px", fontFamily: DOSSIER_T.font.mono, fontWeight: 700, fontSize: 16, color: INK }}>
                EXHIBIT A · {(b2.chapterTitle || "EVIDENCE").toUpperCase().slice(0, 18)}
              </div>
            </PaperCard>
            <PaperCard x={240} y={40} w={460} h={370} rot={4.5} t0={0.25} pin tape={false}>
              {p2 ? (
                <Img
                  src={resolveAsset(p2)}
                  style={{
                    width: "calc(100% - 36px)",
                    height: "calc(100% - 76px)",
                    margin: "18px 18px 0",
                    objectFit: "cover",
                    filter: "sepia(0.32) contrast(1.06) saturate(0.8)",
                  }}
                />
              ) : (
                <div style={{ height: "calc(100% - 76px)", margin: "18px 18px 0", background: "#2b2118" }} />
              )}
              <div style={{ padding: "10px 22px", fontFamily: DOSSIER_T.font.mono, fontWeight: 700, fontSize: 16, color: INK }}>
                EXHIBIT B · {(b2.chapterEra || "ARCHIVE").toUpperCase().slice(0, 18)}
              </div>
            </PaperCard>
            <svg width={1200} height={800} viewBox="-600 -400 1200 800" style={{ position: "absolute", left: -600, top: -400, pointerEvents: "none" }}>
              <StringLine a={[-220, -195]} b={[248, -125]} t={z2Start} dur={0.5} sag={52} />
              <PenPath d={wobblyEllipse(-230, -24, 175, 130, 3)} t={z2Start + 0.5} dur={0.55} width={5} />
            </svg>
            <Stamp text={String(b2.chapterEra || "VERIFIED").toUpperCase().slice(0, 10)} t={z2Start + 0.9} x={305} y={135} rot={-11} size={34} />
          </div>

          {/* ZONE 3: Archival Icon-Array Tally Sheet */}
          <div style={{ position: "absolute", left: WORLD_ZONES[3].x, top: WORLD_ZONES[3].y }}>
            <PaperCard x={0} y={0} w={1120} h={620} rot={-1.8} t0={0.15}>
              <svg width={1120} height={620} style={{ position: "absolute", inset: 0 }}>
                <SvgTape x={48} y={54} text={`${(b3.chapterTitle || "REPORT").toUpperCase().slice(0, 22)} · DATA`} t={0.1} size={20} />
                <PenPath d="M52,290 Q220,282 370,288" t={z3Start + 0.4} dur={0.45} width={5} />
              </svg>
              <div style={{ position: "absolute", left: 52, top: 120, width: 350 }}>
                <div style={{ fontFamily: DOSSIER_T.font.serif, fontWeight: 700, fontSize: heroVal.length > 5 ? 78 : 108, lineHeight: 0.95, color: INK }}>
                  {heroVal}
                </div>
                <div style={{ fontFamily: DOSSIER_T.font.mono, fontWeight: 700, fontSize: 16, letterSpacing: "0.2em", color: INK, marginTop: 14 }}>
                  {String(b3.motionData?.chartUnit || b3.onScreenTitle || "KEY METRIC").toUpperCase().slice(0, 26)}
                </div>
                <div style={{ marginTop: 42, display: "flex", flexDirection: "column", gap: 12 }}>
                  {chartPts.map((pt, idx) => (
                    <div key={`${pt.label}-${idx}`} style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      <div style={{ width: 18, height: 18, backgroundColor: idx === chartPts.length - 1 ? DOSSIER_T.color.red : "#355d94" }} />
                      <div style={{ backgroundColor: DOSSIER_T.color.tape, color: DOSSIER_T.color.tapeText, fontFamily: DOSSIER_T.font.mono, fontWeight: 700, fontSize: 15, padding: "3px 10px" }}>
                        {pt.label}: {pt.display || pt.value}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              <div
                style={{
                  position: "absolute",
                  left: 440,
                  top: 112,
                  width: 620,
                  height: 410,
                  display: "grid",
                  gridTemplateColumns: "repeat(20, 1fr)",
                  gap: 8,
                  alignContent: "start",
                }}
              >
                {Array.from({ length: totalDots }, (_, i) => {
                  const filled = i < visibleDots;
                  const isRed = i < redCut;
                  return (
                    <div
                      key={i}
                      style={{
                        width: 20,
                        height: 36,
                        borderRadius: 2,
                        backgroundColor: filled ? (isRed ? DOSSIER_T.color.red : "#355d94") : "rgba(42,33,24,0.12)",
                        opacity: filled ? 0.92 : 0.6,
                      }}
                    />
                  );
                })}
              </div>
            </PaperCard>
          </div>

          {/* ZONE 4: Living Engraved Diorama & Strikethrough Compare */}
          <div style={{ position: "absolute", left: WORLD_ZONES[4].x, top: WORLD_ZONES[4].y }}>
            <PaperCard x={0} y={0} w={1120} h={620} rot={1.2} t0={0.2}>
              <div style={{ position: "absolute", left: 42, top: 72, width: 540, height: 480, border: `2px solid ${INK}`, overflow: "hidden" }}>
                <svg width={540} height={480} viewBox="0 0 650 560">
                  {isNaval ? (
                    <>
                      <SkyEngraved w={650} hz={340} />
                      <WaveRow y={365} x0={0} x1={650} amp={10} wl={90} speed={42} op={0.55} />
                      <ShipPro x={315 + Math.sin(s * 0.45) * 26} y={385} size={230} />
                      <WaveRow y={415} x0={0} x1={650} amp={14} wl={110} speed={68} width={2.4} op={0.7} />
                    </>
                  ) : (
                    <>
                      <SkyEngraved w={650} hz={390} night />
                      <Skyline w={650} hz={430} s={s} speed={14} scale={0.95} />
                      <rect x={0} y={430} width={650} height={130} fill="#251d16" />
                      <StreetLamp x={140} y={445} s={s} h={210} />
                      <VintageCar x={260 + ((s * 95) % 480) - 180} y={462} s={s} sc={0.78} speed={160} />
                      <Rain w={650} h={560} s={s} n={56} op={0.48} />
                    </>
                  )}
                </svg>
              </div>
              <svg width={1120} height={620} style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
                <SvgTape x={42} y={42} text={`PLATE 02 · ${(b4.onScreenTitle || b4.chapterTitle).toUpperCase().slice(0, 22)}`} t={0.15} size={18} />
                <PenPath d="M645,270 L895,195" t={z4Start + 0.45} dur={0.45} width={6} />
                <PenPath d={wobblyEllipse(835, 428, 165, 64, 5)} t={z4Start + 0.85} dur={0.55} width={5} />
              </svg>
              <div style={{ position: "absolute", left: 625, top: 120, width: 450 }}>
                <div style={{ fontFamily: DOSSIER_T.font.mono, fontWeight: 700, fontSize: 16, letterSpacing: "0.2em", color: DOSSIER_T.color.inkSoft }}>
                  {leftCmp.label}
                </div>
                <div style={{ fontFamily: DOSSIER_T.font.serif, fontWeight: 700, fontSize: 84, color: "rgba(29,25,20,0.48)", marginTop: 4 }}>
                  {leftCmp.value}
                </div>
                <div style={{ height: 2, background: "rgba(29,25,20,0.2)", margin: "22px 0" }} />
                <div style={{ fontFamily: DOSSIER_T.font.mono, fontWeight: 700, fontSize: 16, letterSpacing: "0.2em", color: DOSSIER_T.color.red }}>
                  {rightCmp.label}
                </div>
                <div style={{ fontFamily: DOSSIER_T.font.serif, fontWeight: 700, fontSize: 96, color: INK, marginTop: 4 }}>
                  {rightCmp.value}
                </div>
              </div>
            </PaperCard>
          </div>

          {/* ZONE 5: Final Verdict Dossier & Red Stamp */}
          <div style={{ position: "absolute", left: WORLD_ZONES[5].x, top: WORLD_ZONES[5].y }}>
            <PaperCard x={0} y={0} w={980} h={560} rot={-2.0} t0={0.25} pin tape={false}>
              <div style={{ padding: "88px 66px 40px" }}>
                <div style={{ fontFamily: DOSSIER_T.font.mono, fontWeight: 700, fontSize: 18, letterSpacing: "0.24em", color: DOSSIER_T.color.red, marginBottom: 22 }}>
                  CONCLUSION · CASE FILE
                </div>
                <div style={{ fontFamily: DOSSIER_T.font.serif, fontWeight: 700, fontSize: 50, lineHeight: 1.2, color: INK }}>
                  {verdictText}
                </div>
                <div style={{ fontFamily: DOSSIER_T.font.mono, fontSize: 20, lineHeight: 1.5, color: DOSSIER_T.color.inkSoft, marginTop: 26 }}>
                  {String(b5.narration || "").slice(0, 128)}
                </div>
              </div>
              <Stamp text={verdictStamp} t={z5Start + 0.55} x={755} y={448} rot={-11} size={48} />
            </PaperCard>
          </div>

          {/* Lightweight viewport-sized Venetian blinds shadow rendered over desk */}
        </Cam3D>
      </AbsoluteFill>

      {/* Crisp lightweight Venetian blind light bands in viewport space (40x faster than 13600px multiply layer) */}
      <AbsoluteFill style={{ overflow: "hidden", pointerEvents: "none", opacity: 0.2 }}>
        <div
          style={{
            position: "absolute",
            left: "-50%",
            top: "-50%",
            width: "200%",
            height: "200%",
            transform: `rotate(-24deg) translateY(${(s * 6).toFixed(1)}px)`,
            background:
              "repeating-linear-gradient(0deg, rgba(0,0,0,0) 0px, rgba(0,0,0,0) 72px, rgba(10,6,3,0.68) 104px, rgba(10,6,3,0.72) 124px, rgba(0,0,0,0) 152px)",
          }}
        />
      </AbsoluteFill>

      {/* Warm light-burn flashes synced to crash-zoom timestamps */}
      <BurnFlashOverlay peaks={burnPeaks} dur={0.52} intensity={0.82} />

      <DustBeam n={14} op={0.78} />
      <LightGrade v={0.76} />
      <ThemeGrade theme={theme} />
      <FilmLayer grainOpacity={0.14} />

      {/* Minimal chapter header tag */}
      {activeSpan && (
        <div
          style={{
            position: "absolute",
            top: 38,
            left: 56,
            display: "flex",
            alignItems: "center",
            gap: 12,
            zIndex: 42,
            pointerEvents: "none",
          }}
        >
          <div
            style={{
              backgroundColor: DOSSIER_T.color.tape,
              color: DOSSIER_T.color.tapeText,
              padding: "6px 14px",
              fontFamily: DOSSIER_T.font.mono,
              fontWeight: 700,
              fontSize: 13,
              letterSpacing: "0.14em",
            }}
          >
            {`CH 0${activeSpan.idx + 1} · ${(activeSpan.beat.chapterTitle || topic).toUpperCase().slice(0, 26)}`}
          </div>
        </div>
      )}

      {/* Subtle archival captions strip */}
      {showCaptions && page && (
        <div
          style={{
            position: "absolute",
            left: 160,
            right: 160,
            bottom: 48,
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "center",
            gap: "6px 10px",
            zIndex: 42,
            pointerEvents: "none",
          }}
        >
          {page.words.map((w, idx) => {
            const active = ms >= w.startMs && ms <= w.endMs + 110;
            return (
              <span
                key={`${w.startMs}-${idx}`}
                style={{
                  backgroundColor: active ? DOSSIER_T.color.red : DOSSIER_T.color.tape,
                  color: "#efe6d2",
                  fontFamily: DOSSIER_T.font.mono,
                  fontWeight: 700,
                  fontSize: 28,
                  letterSpacing: "0.05em",
                  padding: "3px 10px",
                  boxShadow: "0 4px 12px rgba(0,0,0,0.6)",
                }}
              >
                {w.text.toUpperCase()}
              </span>
            );
          })}
        </div>
      )}
    </AbsoluteFill>
  );
};
