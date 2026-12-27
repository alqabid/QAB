// Vintage Dossier PRO design tokens & 8 thematic color grades.
// Fonts are bundled offline via @fontsource (zero network/Google Fonts dependency on CI).
import "@fontsource/courier-prime/400.css";
import "@fontsource/courier-prime/700.css";
import "@fontsource/libre-baskerville/400.css";
import "@fontsource/libre-baskerville/700.css";

export const DOSSIER_T = {
  color: {
    desk: "#15120f",
    paper: "#e6dcc6",
    paperEdge: "#f1e9d6",
    ink: "#1d1914",
    inkSoft: "rgba(40,31,22,0.78)",
    tape: "#0e0c0a",
    tapeText: "#efe6d2",
    red: "#b8262b",
    title: "#efe6d2",
    brass: "#c9a35a",
    ocean: "#a89676",
    land: "#f0e7d1",
    landDark: "#d9cba7",
  },
  font: {
    mono: "'Courier Prime', 'Courier New', monospace",
    serif: "'Libre Baskerville', Georgia, serif",
  },
  shape: {
    printBorder: 0.045,
    shadow: "0 18px 40px rgba(0,0,0,0.55), 0 3px 8px rgba(0,0,0,0.5)",
    pin: 9,
  },
  motion: {
    printIn: { damping: 15, stiffness: 140, mass: 0.9 },
    snappy: { damping: 20, stiffness: 260, mass: 0.6 },
    push: 0.045,
  },
};

export type DossierTheme = {
  id: string;
  name: string;
  deskDark: string;
  deskLight: string;
  grade: string;
  gradeMode: "soft-light" | "multiply" | "color";
  gradeOp: number;
  accent: string;
  mood: string;
};

export const DOSSIER_THEMES: Record<string, DossierTheme> = {
  classicSepia: {
    id: "classicSepia",
    name: "Classic Sepia",
    deskDark: "14,11,9",
    deskLight: "58,45,34",
    grade: "#c89a5a",
    gradeMode: "soft-light",
    gradeOp: 0.18,
    accent: "#b8262b",
    mood: "archive, history, biography",
  },
  noirSteel: {
    id: "noirSteel",
    name: "Noir Steel",
    deskDark: "10,12,15",
    deskLight: "44,50,58",
    grade: "#5a7898",
    gradeMode: "soft-light",
    gradeOp: 0.28,
    accent: "#c23a32",
    mood: "crime, night, rain, interrogation",
  },
  rajTeak: {
    id: "rajTeak",
    name: "Raj Teak",
    deskDark: "22,12,6",
    deskLight: "92,58,30",
    grade: "#d9a44e",
    gradeMode: "soft-light",
    gradeOp: 0.26,
    accent: "#9c2a1c",
    mood: "colonial, trade, heat, empire",
  },
  coldWarGrey: {
    id: "coldWarGrey",
    name: "Cold War Grey",
    deskDark: "16,17,16",
    deskLight: "60,64,58",
    grade: "#8a9a86",
    gradeMode: "color",
    gradeOp: 0.14,
    accent: "#b03030",
    mood: "spies, intelligence, geopolitics",
  },
  navalNavy: {
    id: "navalNavy",
    name: "Naval Navy",
    deskDark: "8,12,20",
    deskLight: "34,46,66",
    grade: "#4c6c9a",
    gradeMode: "soft-light",
    gradeOp: 0.24,
    accent: "#c8402c",
    mood: "sea battles, ships, submarines, global trade",
  },
  desertKhaki: {
    id: "desertKhaki",
    name: "Desert Khaki",
    deskDark: "26,20,12",
    deskLight: "104,86,58",
    grade: "#d6b27a",
    gradeMode: "soft-light",
    gradeOp: 0.24,
    accent: "#a8321e",
    mood: "desert wars, oil, Middle East, Africa",
  },
  bloodLeather: {
    id: "bloodLeather",
    name: "Blood Leather",
    deskDark: "20,8,8",
    deskLight: "70,30,26",
    grade: "#9a3a30",
    gradeMode: "soft-light",
    gradeOp: 0.2,
    accent: "#d9b36a",
    mood: "assassinations, coups, scandal, downfall",
  },
  ashDisaster: {
    id: "ashDisaster",
    name: "Ash",
    deskDark: "14,14,14",
    deskLight: "52,52,50",
    grade: "#9a9a92",
    gradeMode: "color",
    gradeOp: 0.3,
    accent: "#c8622a",
    mood: "disasters, crashes, fire, industrial failure",
  },
};

export function pickDossierTheme(topic = "", tone = ""): DossierTheme {
  const hay = `${topic} ${tone}`.toLowerCase();
  if (/\b(murder|crime|heist|mafia|arrest|fraud|trial|mystery|detective)\b/.test(hay)) {
    return DOSSIER_THEMES.noirSteel;
  }
  if (/\b(navy|sea|ocean|ship|submarine|fleet|island|falklands|atlantic|pirate|port)\b/.test(hay)) {
    return DOSSIER_THEMES.navalNavy;
  }
  if (/\b(spy|spies|cia|kgb|cold war|nuclear|soviet|espionage|classified|berlin)\b/.test(hay)) {
    return DOSSIER_THEMES.coldWarGrey;
  }
  if (/\b(oil|desert|egypt|dubai|arab|africa|sahara|middle east|gold)\b/.test(hay)) {
    return DOSSIER_THEMES.desertKhaki;
  }
  if (/\b(assassination|coup|downfall|scandal|blood|betrayal|fall of)\b/.test(hay)) {
    return DOSSIER_THEMES.bloodLeather;
  }
  if (/\b(crash|fire|explosion|disaster|collapse|chernobyl|crisis|bankrupt)\b/.test(hay)) {
    return DOSSIER_THEMES.ashDisaster;
  }
  if (/\b(empire|british|india|colonial|king|dynasty|crown)\b/.test(hay)) {
    return DOSSIER_THEMES.rajTeak;
  }
  return DOSSIER_THEMES.classicSepia;
}
