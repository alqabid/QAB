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
  type P2,
} from "./dossier/primitives";
import type { CaptionPage, DocumentaryBeat, DocumentaryMotionData } from "../types";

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
 * Vertical 9:16 & 16:9 Vintage Dossier PRO Stage for Shorts / Wisdom (`editStyle === "vintage-dossier"`).
 * Cycles across 4 tactile archival desk beats every 3.5s (105 frames) with synced studio foley!
 */
export const DossierVerticalShortStage: React.FC<{
  aspect: "9:16" | "16:9";
  videoSrc: string;
  faceImageSrc?: string;
  speakerCutoutSrc?: string;
  startFromFrame?: number;
  captions: CaptionPage[];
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
  title,
  speaker,
  brandHandle,
}) => {
  const { f, fps, durationInFrames } = {
    ...useSec(),
    durationInFrames: useVideoConfig().durationInFrames,
  };
  const isVertical = aspect === "9:16";
  const BEAT_LEN = 105;
  const beatIndex = Math.floor(f / BEAT_LEN) % 4;
  const localFrame = f % BEAT_LEN;
  const ls = localFrame / fps;
  const safeStart = Math.max(0, Number(startFromFrame) || 0);
  const portraitSrc = speakerCutoutSrc || faceImageSrc || "";
  const dt = parseDossierDate("", title);
  const theme = pickDossierTheme(title, speaker);

  const monthSeq = flipSeq("JAN", dt.month, 0.72, 4, 0.08, MONTHS, "sm");
  const daySeq = flipSeq("01", dt.day, 0.86, 5, 0.07, DAYS, "sd");
  const yearSeqs = dt.year.split("").map((ch, idx) =>
    flipSeq(String((Number(ch) + 6) % 10), ch, 0.92 + idx * 0.1, 4, 0.07, DIG, `sy${idx}`)
  );

  const { page, ms } = getActiveCaptionPage(captions, f, fps);
  const totalBeats = Math.max(1, Math.ceil(durationInFrames / BEAT_LEN));
  const sfxAudio = Array.from({ length: Math.min(8, totalBeats) }).map((_, bi) => {
    const file =
      bi % 4 === 0
        ? "audio/dossier/flap.mp3"
        : bi % 4 === 1
          ? "audio/paper-flip.mp3"
          : bi % 4 === 2
            ? "audio/whoosh.mp3"
            : "audio/dossier/stamp.mp3";
    return (
      <Sequence key={bi} from={bi * BEAT_LEN} durationInFrames={42}>
        <Audio src={staticFile(file)} volume={0.28} />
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
        {(speaker || "CASE FILE").toUpperCase().slice(0, 22)}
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

  let body: React.ReactNode;
  if (beatIndex === 0) {
    body = (
      <Cam3D
        keys={[
          { t: 0, x: 0, y: 20, z: isVertical ? 0.92 : 0.98, tilt: 18, roll: -1.8 },
          { t: 10, x: 10, y: -12, z: isVertical ? 0.98 : 1.04, tilt: 12, roll: 0, e: "soft" },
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
  } else if (beatIndex === 1) {
    body = (
      <Cam3D
        keys={[
          { t: 0, x: 0, y: 12, z: isVertical ? 0.96 : 0.98, tilt: 12, roll: -1.5 },
          { t: 10, x: 10, y: -12, z: isVertical ? 1.04 : 1.05, tilt: 7, roll: 0, e: "soft" },
        ]}
      >
        <ProDesk x0={-1600} y0={-1600} w={3200} h={3200} />
        <LampPools pools={[{ x: -120, y: -160, r: 900, a: 0.28 }]} />
        <PaperCard x={0} y={-20} w={isVertical ? 820 : 980} h={isVertical ? 860 : 620} rot={-2.5} t0={0} pin tape={false}>
          {videoSrc ? (
            <OffthreadVideo
              src={videoSrc}
              startFrom={safeStart}
              muted
              style={{
                width: "calc(100% - 56px)",
                height: "calc(100% - 140px)",
                margin: "34px 28px 0",
                objectFit: "cover",
                filter: "sepia(0.24) contrast(1.06) saturate(0.9)",
              }}
            />
          ) : portraitSrc ? (
            <Img
              src={portraitSrc}
              style={{
                width: "calc(100% - 56px)",
                height: "calc(100% - 140px)",
                margin: "34px 28px 0",
                objectFit: "cover",
                filter: "sepia(0.24) contrast(1.08) saturate(0.9)",
              }}
            />
          ) : null}
          <div style={{ padding: "20px 32px", fontFamily: DOSSIER_T.font.serif, fontWeight: 700, fontSize: 32, color: INK, textAlign: "center" }}>
            {title.slice(0, 48)}
          </div>
          <Pin x={isVertical ? 410 : 490} y={20} />
        </PaperCard>
        <Blinds op={0.2} />
      </Cam3D>
    );
  } else if (beatIndex === 2) {
    const rotLon = -25 + ls * 10;
    body = (
      <Cam3D
        keys={[
          { t: 0, x: 0, y: 12, z: isVertical ? 0.94 : 0.98, tilt: 12, roll: 0 },
          { t: 10, x: 0, y: 0, z: isVertical ? 1.02 : 1.04, tilt: 8, roll: 0, e: "soft" },
        ]}
      >
        <ProDesk x0={-1600} y0={-1600} w={3200} h={3200} />
        <LampPools pools={[{ x: -120, y: -120, r: 900, a: 0.28 }]} />
        <DossierGlobe cx={0} cy={-30} R={isVertical ? 365 : 390} lon={rotLon} lat={18} id="shglb">
          {(g) => {
            const pA = g.vis([-74, 40.7]) ? g.P([-74, 40.7]) : null;
            const pB = g.vis([-0.1, 51.5]) ? g.P([-0.1, 51.5]) : null;
            return (
              <g>
                {pA && <PulsePro x={pA[0]} y={pA[1]} t={0.1} r={10} />}
                {pB && <PulsePro x={pB[0]} y={pB[1]} t={0.4} r={10} />}
              </g>
            );
          }}
        </DossierGlobe>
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
        <PaperCard x={0} y={-20} w={isVertical ? 840 : 1080} h={isVertical ? 560 : 460} rot={-2} t0={0}>
          <div style={{ padding: "80px 56px", fontFamily: DOSSIER_T.font.serif, fontWeight: 700, fontSize: isVertical ? 50 : 48, lineHeight: 1.24, color: INK, textAlign: "center" }}>
            “{title}”
          </div>
          <Stamp text="VERIFIED" t={0} x={isVertical ? 600 : 820} y={isVertical ? 450 : 350} rot={-12} size={50} />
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
