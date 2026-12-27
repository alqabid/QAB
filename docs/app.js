const CONFIG = {
  owner: "alqabid",
  repo: "QAB",
  branch: "main",
  workflowFile: "qab-autopilot.yml",
  trackStorageKey: "qab_active_tracks_v2",
  themeStorageKey: "qab_theme_v1",
};

const VALID_PAGES = new Set(["home", "create", "cartoon", "storyboard", "documentary", "news", "wisdom", "editor", "approvals", "tracker", "published"]);

const DEFAULT_STREAMERS = [
  "Kai Cenat",
  "IShowSpeed",
  "Duke Dennis",
  "Ray",
  "Rakai",
  "Tota",
  "N3on (Nick)",
  "Tylil",
  "Shank Comics",
  "Adin Ross",
];

const CLIP_TOPICS = [
  { value: "No Gaming", label: "IRL & Funny (No Gaming) ★" },
  { value: "Funny Moments", label: "Funny Moments" },
  { value: "IRL & Collabs", label: "IRL & Collabs" },
  { value: "Awkward Moments", label: "Awkward Moments" },
  { value: "Roasts & Drama", label: "Roasts & Drama" },
  { value: "Girls & Rizz", label: "Girls & Rizz" },
  { value: "Fashion & Drip", label: "Fashion & Drip" },
  { value: "Sports & Challenges", label: "Sports & Challenges" },
  { value: "Music & Freestyles", label: "Music & Freestyles" },
  { value: "Movie Scenes", label: "🎬 Movie Scenes" },
  { value: "Gaming Moments", label: "Gaming Moments" },
  { value: "All Kinds", label: "All Kinds (Mixed)" },
];

const CARTOON_STYLES = [
  { id: "saturday-2d", label: "TV Caricature 2D ★", sub: "Adult animated show look, 3/4 cel-shading & lip-sync" },
  { id: "comic-book", label: "Comic Halftone", sub: "Heavy ink strokes & retro comic dot-screen texture" },
  { id: "anime-2d", label: "Anime 2D", sub: "Expressive anime eyes & dramatic rim contrast" },
  { id: "neural-anime", label: "Painted Anime Set", sub: "AnimeGANv3 painted backdrop from the real clip + 2D cast" },
  { id: "south-park", label: "Cutout Comedy", sub: "Snappy jaw-flap cutout timing & clean flat shapes" },
];

const CARTOON_CAST_MODES = [
  { id: "likeness", label: "Match People in Video ★", shortLabel: "Match People ★" },
  { id: "street-animals", label: "Cartoon Animals", shortLabel: "Animals" },
  { id: "cyber-heroes", label: "Cyber Crew", shortLabel: "Cyber Crew" },
  { id: "custom", label: "Custom Cast", shortLabel: "Custom" },
];

const CARTOON_BG_PRESETS = [
  { id: "match-video", label: "Auto-Match Clip Scene ★", shortLabel: "Auto-Match ★" },
  { id: "court-arena", label: "Basketball Arena ★", shortLabel: "Arena ★" },
  { id: "living-room", label: "Creator Loft", shortLabel: "Creator Loft" },
  { id: "gaming-studio", label: "Gaming Studio", shortLabel: "Gaming Studio" },
  { id: "podcast-desk", label: "Podcast Studio", shortLabel: "Podcast" },
  { id: "city-street", label: "City Street", shortLabel: "City Street" },
  { id: "boxing-ring", label: "Boxing Arena", shortLabel: "Boxing" },
  { id: "space-station", label: "Space Deck", shortLabel: "Space Deck" },
  { id: "custom", label: "Custom Scene", shortLabel: "Custom" },
];

function normalizeUiCartoonStyle(styleId) {
  switch (styleId) {
    case "spiderverse-3d":
    case "comic-book":
      return "comic-book";
    case "clay-3d":
    case "south-park":
      return "south-park";
    case "anime-3d":
    case "anime-2d":
      return "anime-2d";
    case "neural-anime":
      return "neural-anime";
    default:
      return "saturday-2d";
  }
}

const state = {
  currentPage: "home",
  selectedFormat: "auto",
  createSourceMode: "scout",
  cartoonSourceMode: "link",
  selectedRankingTopic: "No Gaming",
  customRankingTopic: "",
  selectedStreamers: [],
  customStreamer: "",
  youtubeUrl: "",
  cartoonStyle: "saturday-2d",
  cartoonCast: "likeness",
  cartoonBg: "match-video",
  cartoonCustomChar: "",
  cartoonCustomBg: "",
  cartoonYoutubeUrl: "",
  cartoonSelectedStreamer: "",
  cartoonCustomStreamer: "",
  cartoonTopic: "No Gaming",
  cartoonCustomTopic: "",
  createClipCount: "auto",
  cartoonClipCount: "1",
  youtubeInspectMeta: null,
  seamlessLoop: false,
  cartoonSeamlessLoop: false,
  proposalCartoonOverrides: {},
  proposalThumbOverrides: {},
  streamers: [...DEFAULT_STREAMERS],
  authenticated: false,
  serverConfigured: true,
  isLoadingData: false,
  proposals: [],
  calendarRows: [],
  newsStories: [],
  newsHistory: [],
  wisdomItems: [],
  wisdomPublishedUrls: [],
  wisdomQueuedIds: [],
  wisdomVibe: "all",
  wisdomSelectedIds: [],
  isScanningWisdom: false,
  processedClips: [],
  documentaries: [],
  trendingItems: [],
  trendingCategory: "all",
  trendingPublishedKeys: [],
  trendingSourcesChecked: [],
  isScanningTrending: false,
  checkpoints: { jobs: {} },
  activeDoc: null,
  docCreationMode: "ai-research",
  docVideoFormat: "documentary",
  docSubjectType: "auto",
  docDurationMinutes: 5,
  docIsResearching: false,
  newsStyle: "tabloid-brief",
  newsRegion: "global",
  newsCategory: "all",
  newsSearch: "",
  newsXOnly: false,
  newsPrivacy: "public",
  queuePrivacy: "public",
  historySearch: "",
  historyFormat: "all",
  historyLimit: 20,
  isScanningNews: false,
  draftingNewsIds: {},
  pendingDismissTimers: {},
  customCharacters: [],
  storyboards: [],
  storyboard: {
    id: "",
    title: "My Animated Story",
    style: "saturday-2d",
    useHfMotion: false,
    scenes: [],
  },
  chatMessages: [
    {
      role: "assistant",
      text: "Type any story idea or paste your full script below — I'll turn it into animated scenes ready to render.",
    },
  ],
  isGeneratingStoryboard: false,
  runs: [],
  activeRuns: [],
  runStepsById: {},
  engineStatus: null,
  insights: null,
  activeTracks: loadActiveTracks(),
  pollTimer: null,
  toastTimer: null,
};

function decodeBase64Utf8(b64) {
  const clean = b64.replace(/\s+/g, "");
  const bin = atob(clean);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return new TextDecoder("utf-8").decode(bytes);
}

function encodeBase64Utf8(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = "";
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

function loadActiveTracks() {
  try {
    const raw = localStorage.getItem(CONFIG.trackStorageKey);
    if (raw) {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.slice(0, 12) : [];
    }
    const legacyRaw = localStorage.getItem("qab_active_track_v1");
    if (legacyRaw) {
      localStorage.removeItem("qab_active_track_v1");
      const legacy = JSON.parse(legacyRaw);
      if (legacy && typeof legacy === "object") {
        const list = [legacy];
        localStorage.setItem(CONFIG.trackStorageKey, JSON.stringify(list));
        return list;
      }
    }
    return [];
  } catch {
    return [];
  }
}

function saveActiveTracks(tracks) {
  const cleaned = Array.isArray(tracks) ? tracks.slice(0, 12) : [];
  state.activeTracks = cleaned;
  if (cleaned.length > 0) {
    localStorage.setItem(CONFIG.trackStorageKey, JSON.stringify(cleaned));
  } else {
    localStorage.removeItem(CONFIG.trackStorageKey);
  }
}

function addActiveTrack(track) {
  if (!track) return;
  const existing = (state.activeTracks || []).filter((t) => {
    if (track.proposalId && t.proposalId === track.proposalId) {
      return false;
    }
    return t.id !== track.id;
  });
  saveActiveTracks([track, ...existing]);
}

function removeActiveTrack(trackId) {
  saveActiveTracks((state.activeTracks || []).filter((t) => t.id !== trackId));
}

function clearFinishedTracks() {
  saveActiveTracks(
    (state.activeTracks || []).filter(
      (t) => t.status !== "completed" && t.status !== "failed"
    )
  );
}

function isProposalProcessing(proposalId) {
  if (!proposalId) return false;
  const liveTrackHit = (state.activeTracks || []).some(
    (t) =>
      t.proposalId === proposalId &&
      t.status !== "completed" &&
      t.status !== "failed"
  );
  if (liveTrackHit) return true;
  return (state.activeRuns || []).some((r) =>
    String(r.display_title || "").includes(proposalId)
  );
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function showToast(msg, type = "info", opts = {}) {
  const el = document.getElementById("toast");
  if (!el) return;
  el.textContent = "";
  const msgSpan = document.createElement("span");
  msgSpan.textContent = String(msg || "");
  el.appendChild(msgSpan);

  if (opts?.actionLabel && typeof opts?.onAction === "function") {
    const actBtn = document.createElement("button");
    actBtn.type = "button";
    actBtn.className = "toast-action-btn";
    actBtn.textContent = String(opts.actionLabel);
    actBtn.addEventListener("click", () => {
      clearTimeout(state.toastTimer);
      el.className = "toast hidden";
      opts.onAction();
    });
    el.appendChild(actBtn);
  }

  el.className = `toast ${type}`;
  clearTimeout(state.toastTimer);
  const dur = Number(opts?.durationMs) > 0 ? Number(opts.durationMs) : 4000;
  state.toastTimer = setTimeout(() => {
    el.className = "toast hidden";
  }, dur);
}

function getPrimaryNavGroup(pageName) {
  if (
    pageName === "create" ||
    pageName === "news" ||
    pageName === "wisdom" ||
    pageName === "cartoon" ||
    pageName === "storyboard"
  ) {
    return "create";
  }
  if (pageName === "documentary") return "documentary";
  if (pageName === "approvals" || pageName === "tracker") return "approvals";
  return pageName;
}

function navigateTo(pageName) {
  const target = VALID_PAGES.has(pageName) ? pageName : "home";
  const primaryTarget = getPrimaryNavGroup(target);
  state.currentPage = target;

  document.querySelectorAll(".page").forEach((el) => {
    el.classList.toggle("active", el.id === `page-${target}`);
  });
  document.querySelectorAll("[data-nav]").forEach((btn) => {
    if (btn.classList.contains("nav-btn")) {
      btn.classList.toggle("active", btn.dataset.nav === primaryTarget);
    } else if (btn.classList.contains("subnav-pill")) {
      btn.classList.toggle("active", btn.dataset.nav === target);
    }
  });
  if (window.location.hash !== `#${target}`) {
    history.replaceState(null, "", `#${target}`);
  }
  if (target === "editor") {
    window.QabVideoEditor?.onEnterEditor?.();
  }
  window.scrollTo({ top: 0, behavior: "smooth" });
}

async function ghApi(apiPath, options = {}) {
  const headers = {
    ...(options.headers || {}),
  };
  const url = `/api/github?path=${encodeURIComponent(apiPath)}`;
  const res = await fetch(url, {
    ...options,
    headers,
    credentials: "same-origin",
    cache: "no-store",
  });
  if (res.status === 401) {
    state.authenticated = false;
    renderConnectionState();
    throw new Error("Locked — unlock with your access key.");
  }
  if (!res.ok) {
    let errText = `${res.status}`;
    try {
      const data = await res.json();
      errText = data.error || data.message || errText;
    } catch {
      // ignore json parse failure
    }
    throw new Error(errText);
  }
  if (res.status === 204) return null;
  return res.json();
}

async function readRepoFile(filePath) {
  const data = await ghApi(
    `/contents/${filePath}?ref=${encodeURIComponent(CONFIG.branch)}&t=${Date.now()}`
  );
  return { text: decodeBase64Utf8(data.content), sha: data.sha };
}

async function checkAuthSession() {
  try {
    const res = await fetch("/api/auth", {
      credentials: "same-origin",
      cache: "no-store",
    });
    if (res.ok) {
      const data = await res.json();
      state.authenticated = Boolean(data.authenticated);
      state.serverConfigured = data.configured !== false;
    } else {
      state.authenticated = false;
    }
  } catch {
    state.authenticated = false;
  }
  renderConnectionState();
}

function parseCsvLine(line) {
  const cells = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      cells.push(cur);
      cur = "";
    } else {
      cur += ch;
    }
  }
  cells.push(cur);
  return cells;
}

function parseCalendarCsv(csvText) {
  const lines = String(csvText || "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];
  const headers = parseCsvLine(lines[0]);
  return lines.slice(1).map((line) => {
    const vals = parseCsvLine(line);
    const obj = {};
    headers.forEach((h, idx) => {
      obj[h] = vals[idx] || "";
    });
    return obj;
  });
}

function formatRelativeTime(iso) {
  const ts = Date.parse(iso || "");
  if (Number.isNaN(ts)) return "";
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return `${Math.floor(diffSec / 86400)}d ago`;
}

function formatDuration(ms) {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function getExpectedStepDurations(action = "live", format = "clip") {
  if (action === "render-documentary" || format === "documentary") {
    return {
      queued: 8,
      setup: 40,
      engine: 420,
      sync: 15,
    };
  }
  const isPropose = action === "propose";
  const isMulti = format === "ranking" || format === "comparison" || format === "cartoon";
  const defaultBuildSec = isPropose
    ? isMulti
      ? 70
      : 45
    : format === "cartoon"
      ? 155
      : isMulti
        ? 145
        : 105;

  const minBound = isPropose ? 45 : 95;
  const maxBound = isPropose ? 240 : 600;
  const completedBuildEstimates = state.runs
    .filter((r) => {
      if (r.status !== "completed" || r.conclusion !== "success") return false;
      const title = String(r.display_title || "").toLowerCase();
      if (title.includes("qab ·")) {
        return isPropose ? title.includes("propose") : !title.includes("propose");
      }
      const s = Date.parse(r.run_started_at || r.created_at);
      const e = Date.parse(r.updated_at || r.created_at);
      const total = (e - s) / 1000;
      return total >= minBound && total <= maxBound;
    })
    .slice(0, 6)
    .map((r) => {
      const s = Date.parse(r.run_started_at || r.created_at);
      const e = Date.parse(r.updated_at || r.created_at);
      return Math.max(20, (e - s) / 1000 - 47);
    })
    .filter((sec) => sec >= 20 && sec <= 540);

  const avgBuildSec =
    completedBuildEstimates.length > 0
      ? Math.round(
          completedBuildEstimates.reduce((a, b) => a + b, 0) /
            completedBuildEstimates.length
        )
      : defaultBuildSec;

  return {
    queued: 8,
    setup: 35,
    engine: Math.round((avgBuildSec + defaultBuildSec) / 2),
    sync: 12,
  };
}

function matchTracksToRuns() {
  const byTrackId = {};
  const claimedRunIds = new Set();
  const tracks = state.activeTracks || [];
  let tracksMutated = false;

  for (const track of tracks) {
    if (!track.matchedRunId) continue;
    const found = state.runs.find((r) => r.id === track.matchedRunId);
    if (found && !claimedRunIds.has(found.id)) {
      claimedRunIds.add(found.id);
      byTrackId[track.id] = found;
    }
  }

  for (const track of tracks) {
    const matchKey = track.proposalId || track.newsId || track.storyboardId;
    if (byTrackId[track.id] || !matchKey) continue;
    const found = state.runs.find(
      (r) =>
        !claimedRunIds.has(r.id) &&
        String(r.display_title || "").includes(matchKey)
    );
    if (found) {
      claimedRunIds.add(found.id);
      track.matchedRunId = found.id;
      byTrackId[track.id] = found;
      tracksMutated = true;
    }
  }

  for (const track of tracks) {
    if (byTrackId[track.id]) continue;
    const threshold = (track.dispatchedAtMs || 0) - 20000;
    const candidates = state.runs
      .filter((r) => {
        if (claimedRunIds.has(r.id)) return false;
        const createdMs = Date.parse(r.created_at || "");
        return !Number.isNaN(createdMs) && createdMs >= threshold;
      })
      .sort((a, b) => {
        const aTitle = String(a.display_title || "").toLowerCase();
        const bTitle = String(b.display_title || "").toLowerCase();
        const act = String(track.action || "").toLowerCase();
        const aScore = act && aTitle.includes(act) ? 0 : 1;
        const bScore = act && bTitle.includes(act) ? 0 : 1;
        if (aScore !== bScore) return aScore - bScore;
        return (
          Math.abs(Date.parse(a.created_at) - (track.dispatchedAtMs || 0)) -
          Math.abs(Date.parse(b.created_at) - (track.dispatchedAtMs || 0))
        );
      });

    if (candidates[0]) {
      claimedRunIds.add(candidates[0].id);
      track.matchedRunId = candidates[0].id;
      byTrackId[track.id] = candidates[0];
      tracksMutated = true;
    }
  }

  if (tracksMutated) {
    saveActiveTracks(tracks);
  }

  const untrackedActiveRuns = (state.activeRuns || []).filter(
    (r) => !claimedRunIds.has(r.id)
  );
  return { byTrackId, untrackedActiveRuns };
}

function computeStepTimingMetrics(steps, run, dispatchedAtMs = Date.now()) {
  const defs = [
    {
      key: "queued",
      title: "1. Queue",
      desc: "Waiting for runner",
      match: () => false,
    },
    {
      key: "setup",
      title: "2. Setup",
      desc: "FFmpeg, Node & Whisper",
      match: (name) =>
        name.includes("checkout") ||
        name.includes("setup") ||
        name.includes("install") ||
        name.includes("cache"),
    },
    {
      key: "engine",
      title: "3. Build",
      desc: "Transcribe, render & upload",
      match: (name) => name.includes("run qab") || name.includes("resume qab"),
    },
    {
      key: "sync",
      title: "4. Publish",
      desc: "Save link to history",
      match: (name) => name.includes("commit") || name.includes("upload rendered"),
    },
  ];

  const runCreated = Date.parse(run?.created_at || "");
  const runStarted = Date.parse(run?.run_started_at || run?.created_at || "");
  const isQueued = run?.status === "queued";

  return defs.map((d) => {
    if (d.key === "queued") {
      if (!run) {
        return { ...d, status: "active", ms: Math.max(0, Date.now() - dispatchedAtMs) };
      }
      if (isQueued) {
        return { ...d, status: "active", ms: Math.max(0, Date.now() - runCreated) };
      }
      return { ...d, status: "done", ms: Math.max(1000, runStarted - runCreated) };
    }

    const matched = (steps || []).filter((s) => d.match(s.name.toLowerCase()));
    if (matched.length === 0) {
      return { ...d, status: "pending", ms: 0 };
    }
    const hasFailed = matched.some((s) => s.conclusion === "failure");
    const hasRunning = matched.some((s) => s.status === "in_progress");
    const allDone = matched.every((s) => s.status === "completed");

    const starts = matched
      .map((s) => Date.parse(s.started_at || ""))
      .filter((t) => !Number.isNaN(t));
    const ends = matched
      .map((s) => (s.completed_at ? Date.parse(s.completed_at) : Date.now()))
      .filter((t) => !Number.isNaN(t));

    const ms =
      starts.length > 0 && ends.length > 0
        ? Math.max(0, Math.max(...ends) - Math.min(...starts))
        : 0;

    if (hasFailed) return { ...d, status: "failed", ms };
    if (hasRunning) return { ...d, status: "active", ms };
    if (allDone) return { ...d, status: "done", ms };
    return { ...d, status: "pending", ms: 0 };
  });
}

function computeAccurateJobTiming(track, run, steps) {
  const action =
    track?.action ||
    (String(run?.display_title || "").toLowerCase().includes("propose") ? "propose" : "live");
  const format = track?.format || "clip";
  const budgets = getExpectedStepDurations(action, format);
  const stepMetrics = computeStepTimingMetrics(steps, run, track?.dispatchedAtMs || Date.now());

  const startMs = run
    ? Date.parse(run.created_at || "")
    : track?.dispatchedAtMs || Date.now();
  const isDone = run?.status === "completed";
  const endMs = isDone
    ? Date.parse(run.updated_at || "")
    : track?.completedAtMs || Date.now();
  const elapsedMs = Math.max(0, endMs - startMs);

  let expectedRemSec = 0;
  if (!isDone) {
    for (const st of stepMetrics) {
      const budget = budgets[st.key] || 15;
      if (st.status === "pending") {
        expectedRemSec += budget;
      } else if (st.status === "active") {
        const activeSec = Math.floor(st.ms / 1000);
        expectedRemSec += Math.max(8, budget - activeSec);
      }
    }
    if (expectedRemSec === 0) {
      expectedRemSec = 10;
    }
  }

  return {
    stepMetrics,
    startMs,
    endMs,
    elapsedMs,
    expectedRemMs: expectedRemSec * 1000,
    budgets,
  };
}

function updateLiveClocks() {
  const now = new Date();
  const next = new Date(
    Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate(),
      Math.floor(now.getUTCHours() / 4) * 4 + 4,
      0,
      0,
      0
    )
  );
  const diffMs = Math.max(0, next.getTime() - now.getTime());
  const h = Math.floor(diffMs / 3600000);
  const m = Math.floor((diffMs % 3600000) / 60000);
  const s = Math.floor((diffMs % 60000) / 1000);
  const clockStr = `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;

  document.getElementById("homeCountdown").textContent = clockStr;
  const localStr = next.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  document.getElementById("homeNextLocal").textContent = `At ${localStr} local`;

  const liveTracks = (state.activeTracks || []).filter((t) => {
    if (t.status === "completed" || t.status === "failed") return false;
    if (t.status === "dispatching" && !t.matchedRunId && Date.now() - (t.dispatchedAtMs || 0) > 60000) {
      return false;
    }
    return true;
  });

  const activeCount = Math.max(liveTracks.length, (state.activeRuns || []).length);
  const isGeneratingNow = activeCount > 0;

  const banner = document.getElementById("liveBanner");
  const navDot = document.getElementById("navLiveDot");
  const bannerTextEl = document.getElementById("liveBannerText");
  const bannerClock = document.getElementById("liveBannerClock");

  if (bannerTextEl) {
    if (state.engineStatus?.state === "healing") {
      bannerTextEl.textContent = "Issue found — auto-fixing backend, please wait…";
    } else if (state.engineStatus?.state === "healed_retrying") {
      bannerTextEl.textContent = "Backend fixed — resuming from where it left off…";
    } else if (activeCount > 1) {
      bannerTextEl.textContent = `${activeCount} videos processing…`;
    } else if (liveTracks[0]?.title) {
      bannerTextEl.textContent = `${liveTracks[0].title}…`;
    } else {
      bannerTextEl.textContent = "Video generating…";
    }
  }

  navDot.classList.toggle("active", Boolean(isGeneratingNow));
  if (isGeneratingNow && state.currentPage !== "tracker") {
    banner.classList.remove("hidden");
  } else {
    banner.classList.add("hidden");
  }

  if (isGeneratingNow && bannerClock) {
    const primaryRun = state.activeRuns?.[0] || null;
    const earliestMs = primaryRun
      ? Date.parse(primaryRun.created_at || "")
      : liveTracks[0]?.dispatchedAtMs || Date.now();
    bannerClock.textContent = formatDuration(Math.max(0, Date.now() - earliestMs));
  }

  const nowMs = Date.now();
  document.querySelectorAll("[data-clock-elapsed]").forEach((el) => {
    const isLive = el.dataset.isLive === "true";
    const startMs = Number(el.dataset.startMs || nowMs);
    if (isLive) {
      el.textContent = formatDuration(Math.max(0, nowMs - startMs));
    }
  });
  document.querySelectorAll("[data-clock-eta]").forEach((el) => {
    const isLive = el.dataset.isLive === "true";
    if (!isLive) return;
    const isQueued = el.dataset.isQueued === "true";
    const baseRemMs = Number(el.dataset.expectedRemMs || 0);
    const renderedAtMs = Number(el.dataset.renderedAtMs || nowMs);
    const remMs = Math.max(0, baseRemMs - (nowMs - renderedAtMs));
    if (isQueued) {
      el.textContent = remMs > 10000 ? `Queued · ~${formatDuration(remMs)}` : "Queued…";
    } else {
      el.textContent = remMs > 10000 ? `~${formatDuration(remMs)}` : "Almost done";
    }
  });
}

function renderConnectionState() {
  const btn = document.getElementById("connectBtn");
  if (state.authenticated) {
    btn.className = "pill-btn pill-connected";
    btn.innerHTML = `<span class="icon-dot"></span> Unlocked`;
  } else {
    btn.className = "pill-btn pill-outline";
    btn.textContent = "Unlock";
  }
  const heroWrap = document.getElementById("homeHeroWrap");
  if (heroWrap) heroWrap.classList.remove("hidden");
  const cmdCenter = document.getElementById("homeCommandCenter");
  if (cmdCenter) {
    cmdCenter.classList.toggle("hidden", !state.authenticated);
  }
}

function buildFormatBarsHtml(topFormats = []) {
  const list = Array.isArray(topFormats) ? topFormats : [];
  if (list.length === 0) return "";
  const maxAvg = Math.max(1, ...list.map((f) => Number(f.avgViews || 0)));
  return `<div class="insights-bar-grid">${list
    .map((f) => {
      const avg = Number(f.avgViews || 0);
      const pct = Math.max(8, Math.round((avg / maxAvg) * 100));
      const retPart =
        typeof f.avgViewPercentage === "number" ? ` · ${f.avgViewPercentage}% ret` : "";
      const likePart =
        typeof f.likeRatePct === "number" ? ` · ${f.likeRatePct}% likes` : "";
      return `
        <div class="insight-bar-row">
          <div class="insight-bar-head">
            <span>${escapeHtml(f.name)}</span>
            <span class="mono">${avg.toLocaleString()} avg</span>
          </div>
          <div class="insight-bar-track"><div class="insight-bar-fill" style="width:${pct}%"></div></div>
          <div class="insight-bar-sub">${Number(f.count || 0)} Shorts${escapeHtml(likePart)}${escapeHtml(retPart)}</div>
        </div>
      `;
    })
    .join("")}</div>`;
}

function countTodayNewsUploadsClient() {
  const today = new Date().toISOString().slice(0, 10);
  const seen = new Set();
  for (const r of state.calendarRows || []) {
    const pid = String(r?.Project_ID || "");
    const fmt = String(r?.Format || "").toLowerCase();
    if (!pid || pid.startsWith("EXAMPLE_") || !fmt.includes("news")) continue;
    if (String(r?.Publish_Date || "").trim() === today) {
      seen.add(r.YouTube_URL || pid);
    }
  }
  for (const h of state.newsHistory || []) {
    if (String(h?.status || "").toUpperCase() !== "PUBLISHED") continue;
    if (String(h?.finishedAt || "").slice(0, 10) === today) {
      seen.add(h.youtubeUrl || h.id || "");
    }
  }
  return seen.size;
}

function renderHomeStats() {
  const heroWrap = document.getElementById("homeHeroWrap");
  if (heroWrap) heroWrap.classList.remove("hidden");
  const cmdCenter = document.getElementById("homeCommandCenter");
  if (cmdCenter) {
    cmdCenter.classList.toggle("hidden", !state.authenticated);
  }

  const pendingCount = state.proposals.filter((p) => p.status === "PENDING").length;
  document.getElementById("navBadgeCount").textContent = String(pendingCount);
  document.getElementById("navBadgeCount").className =
    pendingCount > 0 ? "nav-badge-yellow" : "nav-badge-yellow empty";

  document.getElementById("homePendingVal").textContent = state.authenticated
    ? `${pendingCount} ready`
    : "Locked";

  const engineVal = document.getElementById("homeEngineVal");
  const engineSub = document.getElementById("homeEngineSub");
  const activeCount = state.activeRuns?.length || 0;
  if (!state.authenticated) {
    engineVal.textContent = "Locked";
    engineSub.textContent = "Unlock to view status";
  } else if (activeCount > 1) {
    engineVal.textContent = `${activeCount} Running`;
    engineSub.textContent = "Tap to view live queue";
  } else if (activeCount === 1) {
    engineVal.textContent = state.activeRuns[0].status === "queued" ? "Queued…" : "Building…";
    engineSub.textContent = "Tap to view timing";
  } else if (state.runs[0]) {
    engineVal.textContent = state.runs[0].conclusion === "success" ? "Ready" : "Check Logs";
    engineSub.textContent = `Last run ${formatRelativeTime(state.runs[0].updated_at)}`;
  } else {
    engineVal.textContent = "Ready";
    engineSub.textContent = "View live status";
  }

  const healthStrip = document.getElementById("homeHealthStrip");
  if (healthStrip && state.authenticated) {
    const todayNews = countTodayNewsUploadsClient();
    const dailyCap = 6;
    const pacingPct = Math.min(100, Math.round((todayNews / dailyCap) * 100));
    const pendingNews = (state.newsStories || []).filter((s) => !s.status || s.status === "PENDING").length;
    const es = state.engineStatus || {};
    const pausedCkpt = Object.values(state.checkpoints?.jobs || {}).find(
      (c) => c && c.status === "PAUSED"
    );
    const needsAttention =
      Boolean(pausedCkpt) ||
      es.state === "needs_user_action" ||
      es.state === "failed" ||
      es.state === "paused" ||
      (es.userActionRequired && String(es.userActionRequired).trim().length > 0);
    const statusTitle = pausedCkpt
      ? `Paused at ${pausedCkpt.pausedStage || "checkpoint"}`
      : needsAttention
        ? "Action Needed"
        : es.state === "healing"
          ? "Auto-Healing…"
          : es.category === "pacing_cap"
            ? "Pacing Guard Active"
            : "Healthy";
    const statusDetail =
      pausedCkpt?.pauseReason ||
      es.userActionRequired ||
      es.diagnosis ||
      (es.fixSummary ? `Last fix: ${es.fixSummary}` : "Pipeline & self-heal online");
    const pausedCardHtml = pausedCkpt
      ? `
      <div class="health-card warn">
        <div class="health-card-top">
          <span>Checkpoint Paused</span>
          <span class="mono">${escapeHtml((pausedCkpt.completedStages || []).length)}/6 done</span>
        </div>
        <div class="health-card-val">⏸ ${escapeHtml(pausedCkpt.title || pausedCkpt.jobId)}</div>
        <div class="health-card-sub">${buildCheckpointChipsHtml(pausedCkpt, pausedCkpt.pausedStage)}</div>
        <div style="margin-top:8px; display:flex; gap:8px; align-items:center">
          <button type="button" class="pill-btn pill-dark home-resume-ckpt-btn" data-docid="${escapeHtml(pausedCkpt.docId || pausedCkpt.jobId)}" style="padding:5px 12px; font-size:11.5px">▶ Refresh &amp; Resume</button>
        </div>
      </div>`
      : "";

    healthStrip.innerHTML = `
      <div class="health-card">
        <div class="health-card-top">
          <span>Daily News Pacing (UTC)</span>
          <span class="mono">${todayNews} / ${dailyCap}</span>
        </div>
        <div class="health-card-val">${todayNews >= dailyCap ? "Cap reached for today" : `${dailyCap - todayNews} slot${dailyCap - todayNews === 1 ? "" : "s"} open`}</div>
        <div class="pacing-bar"><div class="pacing-fill" style="width:${pacingPct}%"></div></div>
        <div class="health-card-sub">${pendingNews} breaking stories waiting in News &amp; X</div>
      </div>
      <div class="health-card${needsAttention ? " warn" : ""}">
        <div class="health-card-top">
          <span>Engine Health</span>
          <span class="mono">${es.runNumber ? `#${escapeHtml(String(es.runNumber))}` : "Live"}</span>
        </div>
        <div class="health-card-val">${escapeHtml(statusTitle)}</div>
        <div class="health-card-sub">${escapeHtml(String(statusDetail).slice(0, 140))}</div>
      </div>
      ${pausedCardHtml}
    `;
    healthStrip.querySelector(".home-resume-ckpt-btn")?.addEventListener("click", (ev) => {
      const id = ev.currentTarget?.dataset?.docid;
      if (id) handleResumeDocumentary(id);
    });
  } else if (healthStrip) {
    healthStrip.innerHTML = "";
  }

  const insightsStrip = document.getElementById("homeInsightsStrip");
  if (insightsStrip && state.authenticated && state.insights?.topFormats?.length) {
    insightsStrip.innerHTML = `
      <div class="health-card-top">
        <span>Channel Format Performance · ${Number(state.insights.totalViews || 0).toLocaleString()} total views</span>
        <button type="button" class="text-link-cta" style="font-size:12px" data-nav="published">Full Analytics →</button>
      </div>
      ${buildFormatBarsHtml(state.insights.topFormats)}
    `;
    insightsStrip.querySelector("[data-nav='published']")?.addEventListener("click", () => navigateTo("published"));
  } else if (insightsStrip) {
    insightsStrip.innerHTML = "";
  }

  if (typeof renderNewsBadgeAndAlert === "function") {
    renderNewsBadgeAndAlert();
  }
}

function getProposalCartoonConfig(p) {
  const override = p?.id ? state.proposalCartoonOverrides[p.id] : null;
  if (override) return override;
  const saved = p?.cartoonConfig || {};
  return {
    enabled: p?.format === "cartoon" || Boolean(saved.enabled),
    style: normalizeUiCartoonStyle(saved.style || "saturday-2d"),
    cast: saved.cast === "chibi-toys" ? "likeness" : saved.cast || "likeness",
    bg: saved.bg || "match-video",
    customCharacter: saved.customCharacter || "",
    customBg: saved.customBg || "",
  };
}

function renderProposals() {
  const container = document.getElementById("proposalsContainer");
  if (!state.authenticated) {
    container.innerHTML = `
      <div class="empty-box">
        <div><strong>Locked.</strong></div>
        <div>Enter your private access key to view queued Shorts.</div>
        <button type="button" class="pill-btn pill-dark" id="lockedQueueBtn">Unlock</button>
      </div>
    `;
    document.getElementById("lockedQueueBtn")?.addEventListener("click", openAuthModal);
    return;
  }

  if (state.isLoadingData && state.proposals.length === 0) {
    container.innerHTML = `
      <div class="skeleton-grid">
        <div class="skeleton-card"></div>
        <div class="skeleton-card"></div>
        <div class="skeleton-card"></div>
      </div>
    `;
    return;
  }

  const pending = state.proposals.filter((p) => p.status === "PENDING");

  if (pending.length === 0) {
    container.innerHTML = `
      <div class="empty-box">
        <div><strong>Queue is empty.</strong></div>
        <div>Scout new clips or news to review them here before publishing.</div>
        <button type="button" class="pill-btn pill-dark" id="emptyScoutBtn">Find Clips</button>
      </div>
    `;
    document.getElementById("emptyScoutBtn")?.addEventListener("click", () => navigateTo("create"));
    return;
  }

  const cards = pending
    .map((p) => {
      const fmt = p.format || "clip";
      const cCfg = getProposalCartoonConfig(p);
      const effectiveFmt = cCfg.enabled ? "cartoon" : fmt;
      const fmtLabel =
        effectiveFmt === "cartoon"
          ? "Cartoon"
          : fmt === "ranking"
            ? "Ranking"
            : fmt === "comparison"
              ? "Comparison"
              : fmt === "news"
                ? "News"
                : "Clip";
      const isSplit = fmt === "comparison" && p.previewImageUrl && p.secondaryPreviewImageUrl;

      let mediaHtml = `<div class="prop-fallback">${escapeHtml(p.streamerName || "qab")}</div>`;
      if (isSplit) {
        mediaHtml = `
          <img src="${escapeHtml(p.previewImageUrl)}" alt="${escapeHtml(p.streamerName)}" loading="lazy" />
          <img src="${escapeHtml(p.secondaryPreviewImageUrl)}" alt="${escapeHtml(p.secondaryStreamerName)}" loading="lazy" />
        `;
      } else if (p.previewImageUrl) {
        mediaHtml = `<img src="${escapeHtml(p.previewImageUrl)}" alt="${escapeHtml(p.streamerName)}" loading="lazy" />`;
      }

      const streamerTitle =
        fmt === "comparison" && p.secondaryStreamerName
          ? `${p.streamerName} vs ${p.secondaryStreamerName}`
          : p.streamerName || "Streamer";
      const voVal = fmt === "news" ? p.plan?.newsScript || "" : p.plan?.introVoText || "";
      const voLabel = fmt === "news" ? "Script" : "Voiceover";

      const links = [];
      if (p.sourceUrl) {
        links.push(
          `<a href="${escapeHtml(p.sourceUrl)}" target="_blank" rel="noopener noreferrer">${
            fmt === "news" ? "Source ↗" : "Watch Clip ↗"
          }</a>`
        );
      }
      if (p.secondarySourceUrl) {
        links.push(
          `<a href="${escapeHtml(p.secondarySourceUrl)}" target="_blank" rel="noopener noreferrer">${
            fmt === "news" ? "Background Clip ↗" : "Clip 2 ↗"
          }</a>`
        );
      }

      const footageList =
        Array.isArray(p.footageStreamers) && p.footageStreamers.length > 0
          ? p.footageStreamers.join(" & ")
          : streamerTitle;
      const rawViral = Number(p.plan?.viralScore || 0);
      const viralScore = rawViral
        ? rawViral > 10
          ? `Viral ${Math.round(rawViral)}/100`
          : `Score ${rawViral.toFixed(1)}/10`
        : "";
      const peakSecNum = p.plan?.heatmapPeakSec;
      const peakBadge =
        peakSecNum != null && Number.isFinite(Number(peakSecNum))
          ? `Peak ${Math.floor(Number(peakSecNum) / 60)}:${String(
              Math.round(Number(peakSecNum) % 60)
            ).padStart(2, "0")}`
          : "";
      const hookReason = p.plan?.hookReason || p.plan?.sliceReason || "";
      const partBadge =
        p.candidate?.partNumber && Number(p.candidate?.totalParts || 0) > 1
          ? `Part ${p.candidate.partNumber} of ${p.candidate.totalParts}`
          : "";
      const matchBadge = `<div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center">${
        partBadge
          ? `<span style="font-size:11.5px;font-weight:800;color:#fff;background:#dc2626;padding:5px 10px;border-radius:10px">${escapeHtml(
              partBadge
            )}</span>`
          : ""
      }<span style="font-size:11.5px;font-weight:700;color:var(--mint-ink);background:var(--mint-soft);padding:5px 10px;border-radius:10px;display:inline-flex;align-items:center;gap:6px">Video: ${escapeHtml(
        footageList
      )} · Voice: ${escapeHtml(streamerTitle)}</span>${
        viralScore
          ? `<span style="font-size:11.5px;font-weight:800;color:#78350f;background:#fef3c7;padding:5px 10px;border-radius:10px">${escapeHtml(
              viralScore
            )}</span>`
          : ""
      }${
        peakBadge
          ? `<span style="font-size:11.5px;font-weight:700;color:#1e3a8a;background:#dbeafe;padding:5px 10px;border-radius:10px">${escapeHtml(
              peakBadge
            )}</span>`
          : ""
      }</div>${
        hookReason
          ? `<div style="font-size:12px;color:var(--muted);line-height:1.35">${escapeHtml(hookReason)}</div>`
          : ""
      }`;

      const durationOpts =
        Array.isArray(p.plan?.durationOptions) && p.plan.durationOptions.length > 0
          ? p.plan.durationOptions
          : fmt === "ranking"
            ? [
                { id: "snappy", label: "22s · Snappy (~7s/clip)", totalSec: 22 },
                { id: "balanced", label: "32s · Balanced (~10s/clip)", totalSec: 32, recommended: true },
                { id: "extended", label: "44s · Extended (~14s/clip)", totalSec: 44 },
              ]
            : fmt === "comparison"
              ? [
                  { id: "snappy", label: "22s · Quick 1v1", totalSec: 22 },
                  { id: "balanced", label: "32s · Balanced 1v1", totalSec: 32, recommended: true },
                  { id: "extended", label: "44s · Full 1v1", totalSec: 44 },
                ]
              : fmt === "news"
                ? []
                : [
                    { id: "snappy", label: "18s · Snappy", totalSec: 18 },
                    { id: "balanced", label: "28s · Balanced", totalSec: 28, recommended: true },
                    { id: "extended", label: "45s · Full Moment", totalSec: 45 },
                  ];
      const defaultDur =
        p.plan?.selectedDurationSec ||
        durationOpts.find((o) => o.recommended)?.totalSec ||
        durationOpts[0]?.totalSec ||
        "";
      const durationHtml =
        durationOpts.length > 0
          ? `<div class="field-wrap">
              <label>Target Length (pick one)</label>
              <div class="streamer-chips prop-dur-chips" data-selected-dur="${escapeHtml(String(defaultDur))}">
                ${durationOpts
                  .map((o) => {
                    const isSel = Number(defaultDur) === Number(o.totalSec);
                    return `<button type="button" class="streamer-chip prop-dur-chip${isSel ? " selected" : ""}" data-dur="${escapeHtml(String(o.totalSec))}">${escapeHtml(o.label)}${o.recommended ? " ★" : ""}</button>`;
                  })
                  .join("")}
              </div>
            </div>`
          : "";

      const cartoonSwitchHtml = `
        <div class="cartoon-switch-box">
          <div class="cartoon-switch-head">
            <div>
              <strong style="font-size:12.5px">Cartoon Mode</strong>
              <div style="font-size:11.5px; color:var(--muted)">
                ${
                  cCfg.enabled
                    ? "Turns the real people in this clip into animated cartoon characters + illustrated set"
                    : "Switch this clipped video into animated cartoon characters & cartoon background"
                }
              </div>
            </div>
            <button
              type="button"
              class="pill-btn ${cCfg.enabled ? "pill-cartoon" : "pill-outline"} cartoon-switch-btn"
              data-id="${escapeHtml(p.id)}"
              ${isProposalProcessing(p.id) || fmt === "cartoon" ? "" : ""}
            >
              ${
                fmt === "cartoon"
                  ? "Cartoon ★"
                  : cCfg.enabled
                    ? "Cartoon On ✓"
                    : "Switch to Cartoon"
              }
            </button>
          </div>
          ${
            cCfg.enabled
              ? `<div class="cartoon-switch-controls">
                  <div>
                    <div class="cartoon-mini-label">Style</div>
                    <div class="streamer-chips">
                      ${CARTOON_STYLES.map(
                        (s) =>
                          `<button type="button" class="streamer-chip cartoon-mini-chip cartoon-prop-chip${
                            cCfg.style === s.id ? " selected" : ""
                          }" data-id="${escapeHtml(p.id)}" data-field="style" data-val="${escapeHtml(
                            s.id
                          )}">${escapeHtml(s.label)}</button>`
                      ).join("")}
                    </div>
                  </div>
                  <div>
                    <div class="cartoon-mini-label">Characters</div>
                    <div class="streamer-chips">
                      ${CARTOON_CAST_MODES.filter((m) => m.id !== "custom")
                        .map(
                          (m) =>
                            `<button type="button" class="streamer-chip cartoon-mini-chip cartoon-prop-chip${
                              cCfg.cast === m.id ? " selected" : ""
                            }" data-id="${escapeHtml(p.id)}" data-field="cast" data-val="${escapeHtml(
                              m.id
                            )}">${escapeHtml(m.shortLabel)}</button>`
                        )
                        .join("")}
                    </div>
                  </div>
                  <div>
                    <div class="cartoon-mini-label">Background</div>
                    <div class="streamer-chips">
                      ${CARTOON_BG_PRESETS.filter((b) => b.id !== "custom")
                        .map(
                          (b) =>
                            `<button type="button" class="streamer-chip cartoon-mini-chip cartoon-prop-chip${
                              cCfg.bg === b.id ? " selected" : ""
                            }" data-id="${escapeHtml(p.id)}" data-field="bg" data-val="${escapeHtml(
                              b.id
                            )}">${escapeHtml(b.shortLabel)}</button>`
                        )
                        .join("")}
                    </div>
                  </div>
                </div>`
              : ""
          }
        </div>
      `;

      const baseThumbVariants =
        Array.isArray(p.plan?.thumbVariants) && p.plan.thumbVariants.length > 0
          ? p.plan.thumbVariants
          : [
              { id: "sunset-3d-gold", label: "Cover A (Poster)" },
              { id: "blockbuster-impact", label: "Cover B (High Contrast)" },
            ];
      const thumbVariants = [
        { id: "video-frame", label: "Auto Video Frame (Default)" },
        ...baseThumbVariants.filter((v) => v && v.id !== "video-frame"),
      ];
      const selectedThumbStyle = state.proposalThumbOverrides[p.id] || "video-frame";
      const thumbPickerHtml = cCfg.enabled
        ? ""
        : `<div class="field-wrap">
        <label>Cover Style (A/B)</label>
        <div class="streamer-chips">
          ${thumbVariants
            .map((v) => {
              const isSel = selectedThumbStyle === v.id;
              return `<button type="button" class="streamer-chip prop-thumb-chip${isSel ? " selected" : ""}" data-id="${escapeHtml(p.id)}" data-style="${escapeHtml(v.id)}">${escapeHtml(v.label)}</button>`;
            })
            .join("")}
        </div>
      </div>`;

      const audioOrVoHtml = cCfg.enabled
        ? `<div class="cartoon-audio-note">Audio: Original clip audio + automatic Rhubarb lip-sync</div>`
        : `<div class="field-wrap">
              <label>${voLabel}</label>
              <textarea class="prop-vo">${escapeHtml(voVal)}</textarea>
            </div>`;

      return `
        <article class="prop-card${cCfg.enabled ? " cartoon-active" : ""}" data-prop-id="${escapeHtml(p.id)}">
          <div class="prop-media ${isSplit ? "split" : ""}">
            ${mediaHtml}
            <span class="tag-pill tag-${escapeHtml(effectiveFmt)}">${fmtLabel}</span>
          </div>
          <div class="prop-body">
            <div class="prop-head-row">
              <span class="prop-streamer">${escapeHtml(streamerTitle)}</span>
              <span class="prop-age mono">${escapeHtml(formatRelativeTime(p.createdAt))}</span>
            </div>
            ${matchBadge}
            <div style="display:flex; gap:12px; font-size:12px; flex-wrap:wrap">${links.join("")}</div>
            ${durationHtml}
            ${thumbPickerHtml}
            <div class="field-wrap">
              <label>Title</label>
              <input class="prop-title" type="text" maxlength="98" value="${escapeHtml(
                p.plan?.youtubeTitle || ""
              )}" />
            </div>
            <div class="field-wrap">
              <label>Cover Text</label>
              <input class="prop-thumb" type="text" maxlength="48" value="${escapeHtml(
                p.plan?.thumbHeadline || p.plan?.hookHeadline || ""
              )}" />
            </div>
            ${audioOrVoHtml}
            ${cartoonSwitchHtml}
            <div class="prop-actions">
              <button
                type="button"
                class="pill-btn ${cCfg.enabled ? "pill-cartoon" : "pill-dark"} approve-btn"
                data-id="${escapeHtml(p.id)}"
                ${isProposalProcessing(p.id) ? "disabled" : ""}
              >
                ${
                  isProposalProcessing(p.id)
                    ? "Publishing…"
                    : cCfg.enabled
                      ? "Publish as Cartoon →"
                      : "Publish →"
                }
              </button>
              <button type="button" class="pill-btn pill-soft prop-preview-btn" data-id="${escapeHtml(p.id)}" style="padding:9px 12px; font-size:12px">
                Preview 9:16
              </button>
              ${
                isProposalProcessing(p.id)
                  ? `<button type="button" class="pill-btn pill-soft view-status-btn">View Status</button>`
                  : `<button type="button" class="pill-btn pill-soft reject-btn" data-id="${escapeHtml(p.id)}">Skip</button>`
              }
            </div>
          </div>
        </article>
      `;
    })
    .join("");

  const readyToPublish = pending.filter((p) => !isProposalProcessing(p.id));
  const batchBarHtml =
    readyToPublish.length >= 2
      ? `<div class="queue-batch-bar">
          <div>
            <strong>${readyToPublish.length} queued Shorts ready</strong>
            <span style="font-size:12.5px; color:var(--muted); margin-left:8px">Run all concurrently or publish individually</span>
          </div>
          <button type="button" class="pill-btn pill-dark" id="publishAllQueuedBtn">
            Publish All Queued (${readyToPublish.length}) →
          </button>
        </div>`
      : "";

  container.innerHTML = `${batchBarHtml}<div class="proposals-grid">${cards}</div>`;
  document
    .getElementById("publishAllQueuedBtn")
    ?.addEventListener("click", handlePublishAllQueued);
  container.querySelectorAll(".view-status-btn").forEach((btn) =>
    btn.addEventListener("click", () => navigateTo("tracker"))
  );
  container.querySelectorAll(".prop-preview-btn").forEach((btn) =>
    btn.addEventListener("click", () => {
      const propId = btn.dataset.id;
      const prop = state.proposals.find((x) => x.id === propId);
      const card = btn.closest(".prop-card");
      if (!prop) return;
      const hookVal = card?.querySelector(".prop-thumb")?.value?.trim() || prop.plan?.thumbHeadline || prop.plan?.hookHeadline || prop.plan?.youtubeTitle || "";
      const voVal = card?.querySelector(".prop-vo")?.value?.trim() || prop.plan?.introVoText || prop.plan?.newsScript || "";
      openShortPreviewModal({
        tagLabel: (prop.format || "SHORT").toUpperCase(),
        headline: hookVal,
        heroImageUrl: prop.thumbnailUrl || prop.previewImageUrl || "",
        speakerName: prop.streamerName || "@qabid1",
        speakerRole: `${prop.platform || "QAB"} · ${(prop.format || "Clip").toUpperCase()}`,
        captionSample: voVal.split(/\s+/).slice(0, 4).join(" ") || "WATCH WHAT HAPPENS NEXT",
      });
    })
  );
  container.querySelectorAll(".prop-dur-chip").forEach((btn) =>
    btn.addEventListener("click", () => {
      const group = btn.closest(".prop-dur-chips");
      if (!group) return;
      group.dataset.selectedDur = btn.dataset.dur || "";
      group.querySelectorAll(".prop-dur-chip").forEach((b) => b.classList.remove("selected"));
      btn.classList.add("selected");
    })
  );
  container.querySelectorAll(".cartoon-switch-btn").forEach((btn) =>
    btn.addEventListener("click", () => {
      const propId = btn.dataset.id;
      const p = state.proposals.find((x) => x.id === propId);
      if (!p || p.format === "cartoon") return;
      const cur = getProposalCartoonConfig(p);
      state.proposalCartoonOverrides[propId] = {
        ...cur,
        enabled: !cur.enabled,
      };
      renderProposals();
    })
  );
  container.querySelectorAll(".cartoon-prop-chip").forEach((btn) =>
    btn.addEventListener("click", () => {
      const propId = btn.dataset.id;
      const field = btn.dataset.field;
      const val = btn.dataset.val;
      const p = state.proposals.find((x) => x.id === propId);
      if (!p || !field || !val) return;
      const cur = getProposalCartoonConfig(p);
      state.proposalCartoonOverrides[propId] = {
        ...cur,
        enabled: true,
        [field]: val,
      };
      renderProposals();
    })
  );
  container.querySelectorAll(".prop-thumb-chip").forEach((btn) =>
    btn.addEventListener("click", () => {
      const propId = btn.dataset.id;
      const styleId = btn.dataset.style || "";
      if (!propId) return;
      state.proposalThumbOverrides[propId] = styleId;
      renderProposals();
    })
  );
  container.querySelectorAll(".approve-btn").forEach((btn) =>
    btn.addEventListener("click", () => handleApproveProposal(btn.dataset.id))
  );
  container.querySelectorAll(".reject-btn").forEach((btn) =>
    btn.addEventListener("click", () => handleRejectProposal(btn.dataset.id))
  );
}

function buildTrackerCardHtml({ track, run, isUntracked = false }) {
  const cardId = track?.id || `run_${run?.id || "unknown"}`;
  const steps = run?.id ? state.runStepsById[run.id] || [] : [];
  const timing = computeAccurateJobTiming(track, run, steps);
  const { stepMetrics, startMs, elapsedMs, expectedRemMs } = timing;

  const isDone = run?.status === "completed";
  const isSuccess = isDone && run?.conclusion === "success";
  const isFailed = isDone && !isSuccess;
  const isQueued =
    run?.status === "queued" ||
    run?.status === "pending" ||
    run?.status === "waiting" ||
    (!run && track?.status === "dispatching");
  const isLive = !isDone;

  let pct = 8;
  let statusBadgeHtml = `<span class="tag-pill" style="background:var(--yt-red-soft);color:var(--yt-red)">Starting…</span>`;
  let phaseHint = "Starting runner…";

  const isHealStepRunning = steps.some((s) => s.name.toLowerCase().includes("self-heal") && s.status === "in_progress");
  const isResumeStepRunning = steps.some((s) => s.name.toLowerCase().includes("resume qab engine") && s.status === "in_progress");
  const es = state.engineStatus;
  const esMatchesJob =
    Boolean(es) &&
    ((run?.id && es.runId === run.id) ||
      (track?.proposalId && es.proposalId === track.proposalId));

  const isHealingNow =
    !isDone && (isHealStepRunning || (esMatchesJob && es?.state === "healing"));
  const isResumingAfterHeal =
    !isDone && (isResumeStepRunning || (esMatchesJob && es?.state === "healed_retrying"));
  const healAttemptNum = esMatchesJob && Number(es?.attempt) > 1 ? Number(es.attempt) : 1;
  const healMaxAttempts = esMatchesJob && Number(es?.maxAttempts) > 1 ? Number(es.maxAttempts) : 2;
  const needsUserAction = isFailed && esMatchesJob && es?.state === "needs_user_action";

  if (isSuccess) {
    pct = 100;
    statusBadgeHtml = `<span class="tag-pill" style="background:var(--mint-soft);color:var(--mint-ink)">Done</span>`;
    phaseHint = `Finished in ${formatDuration(elapsedMs)}`;
  } else if (isHealingNow) {
    pct = 68;
    const attemptBadge = healAttemptNum > 1 ? ` (${healAttemptNum}/${healMaxAttempts})` : "";
    statusBadgeHtml = `<span class="tag-pill" style="background:var(--amber-soft, #fef3c7);color:var(--amber-ink, #92400e)">Auto-Healing${attemptBadge}…</span>`;
    phaseHint =
      healAttemptNum > 1
        ? `Fixing remaining issue (Attempt ${healAttemptNum}/${healMaxAttempts}) — please wait…`
        : "Issue detected — fixing backend automatically, please wait…";
  } else if (isResumingAfterHeal) {
    pct = 78;
    statusBadgeHtml = `<span class="tag-pill" style="background:var(--mint-soft);color:var(--mint-ink)">Resuming…</span>`;
    phaseHint = "Backend fixed — continuing from where it left off…";
  } else if (isFailed) {
    pct = 100;
    statusBadgeHtml = `<span class="tag-pill" style="background:var(--crimson-soft);color:var(--crimson-ink)">Failed (${escapeHtml(
      run.conclusion
    )})</span>`;
    phaseHint = needsUserAction
      ? es.userActionRequired || es.errorSummary || "Action required."
      : (esMatchesJob && es?.errorSummary) || "Check GitHub logs for details.";
  } else if (run?.status === "queued" || run?.status === "pending" || run?.status === "waiting") {
    pct = 12;
    statusBadgeHtml = `<span class="tag-pill" style="background:var(--soft-2);color:var(--ink)">Queued</span>`;
    phaseHint = "Waiting for runner…";
  } else if (run?.status === "in_progress") {
    const setupBudget = timing.budgets.setup || 35;
    const buildBudget = timing.budgets.engine || 105;
    if (stepMetrics[1].status === "active") {
      const setupRatio = Math.min(0.28, 0.14 + (stepMetrics[1].ms / 1000 / Math.max(10, setupBudget)) * 0.14);
      pct = Math.round(setupRatio * 100);
      phaseHint = "Setting up runner…";
    } else if (stepMetrics[2].status === "active") {
      const ratio = Math.min(0.92, 0.30 + (stepMetrics[2].ms / 1000 / Math.max(25, buildBudget)) * 0.62);
      pct = Math.round(ratio * 100);
      const act = track?.action || (String(run?.display_title || "").toLowerCase().includes("propose") ? "propose" : "live");
      if (act === "propose") {
        phaseHint = "Scouting clips and transcribing…";
      } else if (pct < 55) {
        phaseHint = "Downloading clip and captions…";
      } else if (pct < 85) {
        phaseHint = "Rendering 1080×1920 video…";
      } else {
        phaseHint = "Uploading to YouTube Shorts…";
      }
    } else if (stepMetrics[3].status === "active") {
      pct = 95;
      phaseHint = "Saving YouTube link…";
    } else {
      pct = 20;
      phaseHint = "Running…";
    }
    statusBadgeHtml = `<span class="tag-pill" style="background:var(--yt-red-soft);color:var(--yt-red)">Running</span>`;
  }

  const titleText = track?.title || run?.display_title || "QAB Short";
  const subTitleText = track
    ? `${(track.format || "auto").toUpperCase()} · ${track.streamerName || "@qabid1"}`
    : `Run #${run?.run_number || ""}`;

  const startedClock = new Date(startMs).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });

  const actionType =
    track?.action ||
    (String(run?.display_title || "").toLowerCase().includes("propose") ? "propose" : "live");
  const isProposeTrack = actionType === "propose";
  const isScoutNewsTrack = actionType === "scout-news";
  const isNonPublishTrack = isProposeTrack || isScoutNewsTrack;

  let publishedUrl = track?.youtubeUrl || "";
  let skippedNoVideo = false;
  if (isSuccess && !publishedUrl && !isNonPublishTrack) {
    if (actionType === "publish-news" && track?.newsId) {
      const matchedNews = (state.newsHistory || []).find((h) => h?.id === track.newsId);
      if (matchedNews?.status === "PUBLISHED" && matchedNews.youtubeUrl) {
        publishedUrl = matchedNews.youtubeUrl;
      } else if (matchedNews?.status === "SKIPPED_NO_VIDEO" || matchedNews?.status === "SKIPPED_NO_MEDIA") {
        skippedNoVideo = true;
        publishedUrl = "";
      }
    } else if (actionType === "autopilot-news") {
      const matchedAp = (state.newsHistory || []).find(
        (h) => h?.status === "PUBLISHED" && h.youtubeUrl && Date.parse(h.finishedAt || "") >= startMs - 15000
      );
      if (matchedAp?.youtubeUrl) {
        publishedUrl = matchedAp.youtubeUrl;
      } else if (
        (state.newsHistory || []).some(
          (h) =>
            (h?.status === "SKIPPED_NO_VIDEO" || h?.status === "SKIPPED_NO_MEDIA") &&
            Date.parse(h.finishedAt || "") >= startMs - 15000
        )
      ) {
        skippedNoVideo = true;
      }
    } else {
      const matchedProp = track?.proposalId
        ? state.proposals.find((p) => p.id === track.proposalId)
        : null;
      if (matchedProp?.youtubeUrl) {
        publishedUrl = matchedProp.youtubeUrl;
      } else {
        const recentProcessed = (state.processedClips || [])
          .slice()
          .reverse()
          .find((pc) => pc?.youtubeUrl && Date.parse(pc.processedAt || "") >= startMs - 15000);
        if (recentProcessed?.youtubeUrl) {
          publishedUrl = recentProcessed.youtubeUrl;
        }
      }
    }
  }

  const etaStr = isDone
    ? isSuccess
      ? "Done"
      : "Stopped"
    : isQueued
      ? expectedRemMs > 10000
        ? `Queued · ~${formatDuration(expectedRemMs)}`
        : "Queued…"
      : expectedRemMs > 10000
        ? `~${formatDuration(expectedRemMs)}`
        : "Almost done";

  let healAlertHtml = "";
  if (isHealingNow) {
    const attemptLabel =
      healAttemptNum > 1 ? ` (Attempt ${healAttemptNum}/${healMaxAttempts})` : "";
    healAlertHtml = `
      <div class="heal-alert heal-alert-warn">
        <div class="heal-alert-title">Backend issue detected${attemptLabel} — auto-fixing, please wait…</div>
        ${esMatchesJob && es?.errorSummary ? `<div class="heal-alert-code">${escapeHtml(es.errorSummary)}</div>` : ""}
        <div class="heal-alert-sub">The AI backend doctor is diagnosing and patching the code. Once verified, this run will automatically continue from where it left off.</div>
      </div>
    `;
  } else if (isResumingAfterHeal) {
    healAlertHtml = `
      <div class="heal-alert heal-alert-ok">
        <div class="heal-alert-title">Backend fixed — resuming from where it left off</div>
        ${esMatchesJob && es?.fixSummary ? `<div class="heal-alert-sub"><strong>Fix applied:</strong> ${escapeHtml(es.fixSummary)}</div>` : ""}
        ${esMatchesJob && es?.errorSummary ? `<div class="heal-alert-code">${escapeHtml(es.errorSummary)}</div>` : ""}
      </div>
    `;
  } else if (isFailed && esMatchesJob && (es?.errorSummary || es?.userActionRequired || es?.diagnosis)) {
    healAlertHtml = `
      <div class="heal-alert heal-alert-err">
        <div class="heal-alert-title">${needsUserAction ? "Action required" : "Backend error"}</div>
        ${es?.errorSummary ? `<div class="heal-alert-code">${escapeHtml(es.errorSummary)}</div>` : ""}
        ${es?.diagnosis && es.diagnosis !== es.errorSummary ? `<div class="heal-alert-sub"><strong>Diagnosis:</strong> ${escapeHtml(es.diagnosis)}</div>` : ""}
        ${es?.userActionRequired ? `<div class="heal-alert-sub">${escapeHtml(es.userActionRequired)}</div>` : ""}
      </div>
    `;
  } else if (isSuccess && esMatchesJob && es?.fixSummary) {
    healAlertHtml = `
      <div class="heal-alert heal-alert-ok">
        <div class="heal-alert-title">Auto-healed &amp; completed</div>
        <div class="heal-alert-sub">${escapeHtml(es.fixSummary)}</div>
      </div>
    `;
  }

  const nowRenderMs = Date.now();
  return `
    <div class="tracker-hero-card" data-track-card="${escapeHtml(cardId)}">
      <div class="tracker-top">
        <div>
          ${statusBadgeHtml}
          <h3 class="tracker-video-title">${escapeHtml(titleText)}</h3>
          <div style="font-size:12.5px; color:var(--muted)">
            ${escapeHtml(subTitleText)} · Started ${escapeHtml(startedClock)}
            ${
              run?.html_url
                ? ` · <a href="${escapeHtml(run.html_url)}" target="_blank" rel="noopener noreferrer">Logs ↗</a>`
                : ""
            }
          </div>
        </div>

        <div class="tracker-clocks">
          <div class="clock-box">
            <div class="clock-label">Elapsed</div>
            <div
              class="clock-value mono"
              data-clock-elapsed="${escapeHtml(cardId)}"
              data-start-ms="${startMs}"
              data-is-live="${isLive ? "true" : "false"}"
            >${formatDuration(elapsedMs)}</div>
          </div>
          <div class="clock-box">
            <div class="clock-label">Est. Left</div>
            <div
              class="clock-value mono"
              style="color:var(--yt-red)"
              data-clock-eta="${escapeHtml(cardId)}"
              data-expected-rem-ms="${expectedRemMs}"
              data-rendered-at-ms="${nowRenderMs}"
              data-is-queued="${isQueued ? "true" : "false"}"
              data-is-live="${isLive ? "true" : "false"}"
            >${etaStr}</div>
          </div>
        </div>
      </div>

      <div class="progress-track">
        <div class="progress-fill" style="width:${pct}%"></div>
      </div>
      <div class="progress-meta">
        <span>${escapeHtml(phaseHint)}</span>
        <span class="mono">${pct}%</span>
      </div>

      ${healAlertHtml}

      <div class="timeline-list">
        ${stepMetrics
          .map((st) => {
            const sym =
              st.status === "done"
                ? "✓"
                : st.status === "failed"
                  ? "!"
                  : st.status === "active"
                    ? "•"
                    : "·";
            const timeLabel = st.ms > 0 ? formatDuration(st.ms) : "--:--";
            return `
              <div class="step-card ${st.status}">
                <div class="step-head">
                  <span class="step-icon">${sym}</span>
                  <span class="step-time mono">${timeLabel}</span>
                </div>
                <div class="step-name">${escapeHtml(st.title)}</div>
                <div class="step-detail">${escapeHtml(st.desc)}</div>
              </div>
            `;
          })
          .join("")}
      </div>

      <div class="published-celebration ${isSuccess ? "" : "hidden"}">
        <div>
          <div style="font-size:15px; font-weight:800">
            ${
              isProposeTrack
                ? "Queued for review"
                : isScoutNewsTrack
                  ? "Fresh news scouted"
                  : skippedNoVideo
                    ? "Skipped — No verified video footage found"
                    : publishedUrl
                      ? "Published to @qabid1"
                      : "Completed (no new Short uploaded)"
            }
          </div>
          ${
            skippedNoVideo
              ? `<div style="font-size:12px; color:var(--muted); margin-top:2px">Paste a YouTube clip URL on the News card or pick another story with live video coverage.</div>`
              : `<div style="font-size:12.5px; color:var(--muted); margin-top:2px">
            Total time: <span class="mono">${formatDuration(elapsedMs)}</span>
          </div>`
          }
        </div>
        <div style="display:flex; gap:10px; flex-wrap:wrap">
          ${
            isProposeTrack
              ? `<button type="button" class="pill-btn pill-dark tracker-go-queue-btn" data-dismiss-track="${escapeHtml(
                  track?.id || ""
                )}">Open Queue →</button>`
              : isScoutNewsTrack
                ? `<button type="button" class="pill-btn pill-dark tracker-go-news-btn" data-dismiss-track="${escapeHtml(
                    track?.id || ""
                  )}">Open News →</button>`
                : skippedNoVideo
                  ? `<button type="button" class="pill-btn pill-dark tracker-go-news-btn" data-dismiss-track="${escapeHtml(
                      track?.id || ""
                    )}">Pick Another Story →</button>`
                  : publishedUrl
                    ? `<a class="pill-btn pill-dark" href="${escapeHtml(
                        publishedUrl
                      )}" target="_blank" rel="noopener noreferrer">Watch Short ↗</a>`
                    : String(actionType || "").includes("news")
                      ? `<button type="button" class="pill-btn pill-soft tracker-go-news-btn" data-dismiss-track="${escapeHtml(
                          track?.id || ""
                        )}">Back to News →</button>`
                      : `<button type="button" class="pill-btn pill-soft tracker-next-btn" data-dismiss-track="${escapeHtml(
                          track?.id || ""
                        )}">Back to Create →</button>`
          }
          <button type="button" class="pill-btn pill-soft tracker-next-btn" data-dismiss-track="${escapeHtml(
            track?.id || ""
          )}">Create Next →</button>
          ${
            !isUntracked && track?.id
              ? `<button type="button" class="pill-btn pill-soft tracker-dismiss-btn" data-dismiss-track="${escapeHtml(
                  track.id
                )}">Done</button>`
              : ""
          }
        </div>
      </div>
      ${
        isFailed && !isUntracked && track?.id
          ? `<div style="margin-top:12px; display:flex; gap:10px; justify-content:flex-end; flex-wrap:wrap">
              <button type="button" class="pill-btn pill-soft tracker-next-btn" data-dismiss-track="${escapeHtml(
                track.id
              )}">Try Another →</button>
              <button type="button" class="pill-btn pill-dark tracker-dismiss-btn" data-dismiss-track="${escapeHtml(
                track.id
              )}">Dismiss</button>
            </div>`
          : ""
      }
    </div>
  `;
}

function renderTracker() {
  const body = document.getElementById("trackerBody");
  if (!state.authenticated) {
    body.innerHTML = `
      <div class="empty-box">
        <div><strong>Locked.</strong></div>
        <div>Unlock with your access key to track live generation timing.</div>
        <button type="button" class="pill-btn pill-dark" id="trackerUnlockBtn">Unlock</button>
      </div>
    `;
    document.getElementById("trackerUnlockBtn")?.addEventListener("click", openAuthModal);
    return;
  }

  const { byTrackId, untrackedActiveRuns } = matchTracksToRuns();
  const tracks = state.activeTracks || [];
  const cards = [
    ...tracks.map((track) => ({ track, run: byTrackId[track.id] || null, isUntracked: false })),
    ...untrackedActiveRuns.map((run) => ({ track: null, run, isUntracked: true })),
  ];

  if (cards.length === 0) {
    body.innerHTML = `
      <div class="empty-box">
        <div><strong>No active build right now.</strong></div>
        <div>Publish a queued Short or start a new one to watch timing live.</div>
        <button type="button" class="pill-btn pill-dark" id="trackerGoCreateBtn">Create Short</button>
      </div>
    `;
    document.getElementById("trackerGoCreateBtn")?.addEventListener("click", () => navigateTo("create"));
    return;
  }

  const processingCount = cards.filter(
    ({ track, run }) => (run ? run.status !== "completed" : track?.status !== "completed" && track?.status !== "failed")
  ).length;
  const finishedTracksCount = tracks.filter(
    (t) => t.status === "completed" || t.status === "failed"
  ).length;
  const pendingQueueCount = state.proposals.filter((p) => p.status === "PENDING").length;

  const toolbarHtml = `
    <div class="tracker-toolbar">
      <div class="tracker-toolbar-summary">
        <strong>${processingCount > 0 ? `${processingCount} video${processingCount === 1 ? "" : "s"} processing` : `${cards.length} finished`}</strong>
        ${finishedTracksCount > 0 && processingCount > 0 ? ` · ${finishedTracksCount} done` : ""}
      </div>
      <div style="display:flex; gap:8px; flex-wrap:wrap">
        <button type="button" class="pill-btn pill-dark" id="trackerAddAnotherBtn">+ Add Another Video</button>
        ${
          pendingQueueCount > 0
            ? `<button type="button" class="pill-btn pill-soft" id="trackerToolbarQueueBtn">Queue (${pendingQueueCount})</button>`
            : ""
        }
        ${
          finishedTracksCount > 0
            ? `<button type="button" class="pill-btn pill-soft" id="trackerClearFinishedBtn">Clear Finished</button>`
            : ""
        }
      </div>
    </div>
  `;

  body.innerHTML = `${toolbarHtml}<div class="tracker-stack">${cards.map(buildTrackerCardHtml).join("")}</div>`;

  document.getElementById("trackerAddAnotherBtn")?.addEventListener("click", () => navigateTo("create"));
  document.getElementById("trackerToolbarQueueBtn")?.addEventListener("click", () => navigateTo("approvals"));
  document.getElementById("trackerClearFinishedBtn")?.addEventListener("click", () => {
    clearFinishedTracks();
    updateLiveClocks();
    renderTracker();
  });

  body.querySelectorAll(".tracker-go-queue-btn").forEach((btn) =>
    btn.addEventListener("click", () => {
      if (btn.dataset.dismissTrack) removeActiveTrack(btn.dataset.dismissTrack);
      updateLiveClocks();
      renderTracker();
      navigateTo("approvals");
    })
  );
  body.querySelectorAll(".tracker-go-news-btn").forEach((btn) =>
    btn.addEventListener("click", () => {
      if (btn.dataset.dismissTrack) removeActiveTrack(btn.dataset.dismissTrack);
      updateLiveClocks();
      renderTracker();
      navigateTo("news");
    })
  );
  body.querySelectorAll(".tracker-next-btn").forEach((btn) =>
    btn.addEventListener("click", () => {
      if (btn.dataset.dismissTrack) removeActiveTrack(btn.dataset.dismissTrack);
      updateLiveClocks();
      renderTracker();
      navigateTo("create");
    })
  );
  body.querySelectorAll(".tracker-dismiss-btn").forEach((btn) =>
    btn.addEventListener("click", () => {
      const id = btn.dataset.dismissTrack;
      if (id) removeActiveTrack(id);
      updateLiveClocks();
      renderTracker();
      if ((state.activeTracks || []).length === 0 && (state.activeRuns || []).length === 0) {
        navigateTo("home");
      }
    })
  );
  window.QabVideoEditor?.renderLiveRenderPanel?.();
}

function renderPublishedHistory() {
  const pubEl = document.getElementById("publishedList");
  const overviewEl = document.getElementById("analyticsOverviewBox");
  const loadMoreBtn = document.getElementById("historyLoadMoreBtn");
  if (!state.authenticated) {
    if (overviewEl) overviewEl.innerHTML = "";
    if (loadMoreBtn) loadMoreBtn.classList.add("hidden");
    pubEl.innerHTML = `<div class="empty-box">Unlock to view uploaded Shorts.</div>`;
    document.getElementById("runsList").innerHTML = `<div class="empty-box">Unlock to view run logs.</div>`;
    return;
  }

  if (state.isLoadingData && state.calendarRows.length === 0) {
    pubEl.innerHTML = `<div class="skeleton-card" style="height:140px"></div>`;
    document.getElementById("runsList").innerHTML = `<div class="skeleton-card" style="height:140px"></div>`;
    return;
  }

  const ins = state.insights;
  if (overviewEl) {
    if (ins && ins.totalVideos > 0) {
      overviewEl.innerHTML = `
        <div class="health-card-top">
          <strong>Channel Analytics · ${Number(ins.totalViews || 0).toLocaleString()} views across ${ins.totalVideos} Short(s) (avg ${Number(ins.avgViews || 0).toLocaleString()}/Short)</strong>
          <span class="mono">${ins.updatedAt ? escapeHtml(formatRelativeTime(ins.updatedAt)) : ""}</span>
        </div>
        <div class="health-card-sub" style="margin-top:4px">${escapeHtml(ins.guidanceSummary || "")}</div>
        ${buildFormatBarsHtml(ins.topFormats)}
      `;
    } else {
      overviewEl.innerHTML = "";
    }
  }

  const videoStatsByUrl = new Map();
  for (const tv of ins?.topVideos || []) {
    if (tv?.url) videoStatsByUrl.set(tv.url, tv);
  }

  const allRealRows = state.calendarRows
    .filter((r) => r.Project_ID && !r.Project_ID.startsWith("EXAMPLE_") && r.YouTube_URL)
    .reverse();

  const hFmt = String(state.historyFormat || "all").toLowerCase();
  const hQ = String(state.historySearch || "").trim().toLowerCase();
  const filteredRows = allRealRows.filter((r) => {
    const fmt = String(r.Format || "").toLowerCase();
    if (hFmt !== "all" && !fmt.includes(hFmt)) return false;
    if (hQ) {
      const hay = `${r.Streamer || ""} ${r.Title_Hook || ""} ${r.Format || ""} ${r.Notes || ""}`.toLowerCase();
      if (!hay.includes(hQ)) return false;
    }
    return true;
  });

  const visibleLimit = Math.max(10, Number(state.historyLimit || 20));
  const visibleRows = filteredRows.slice(0, visibleLimit);

  if (visibleRows.length === 0) {
    if (loadMoreBtn) loadMoreBtn.classList.add("hidden");
    pubEl.innerHTML = `<div class="empty-box">${
      allRealRows.length === 0 ? "No uploaded Shorts yet." : "No Shorts match your search or format filter."
    }</div>`;
  } else {
    pubEl.innerHTML = visibleRows
      .map((r) => {
        const stat = videoStatsByUrl.get(r.YouTube_URL);
        const metricBits = [r.Format, r.Publish_Date || ""];
        if (stat?.views) metricBits.push(`${Number(stat.views).toLocaleString()} views`);
        if (r.Viewed_Pct) metricBits.push(`${r.Viewed_Pct} retained`);
        return `
        <div class="row-item">
          <div class="row-main">
            <div class="row-title">${escapeHtml(r.Streamer)} — ${escapeHtml(r.Title_Hook)}</div>
            <div class="row-sub mono">${escapeHtml(metricBits.filter(Boolean).join(" · "))}</div>
          </div>
          <a class="pill-btn pill-soft" style="padding:6px 12px;font-size:12px" href="${escapeHtml(
            r.YouTube_URL
          )}" target="_blank" rel="noopener noreferrer">Watch ↗</a>
        </div>
      `;
      })
      .join("");
    if (loadMoreBtn) {
      const hasMore = filteredRows.length > visibleRows.length;
      loadMoreBtn.classList.toggle("hidden", !hasMore);
      if (hasMore) {
        loadMoreBtn.textContent = `Load More Shorts (${filteredRows.length - visibleRows.length} remaining)`;
      }
    }
  }

  const runsEl = document.getElementById("runsList");
  if (state.runs.length === 0) {
    runsEl.innerHTML = `<div class="empty-box">No recent runs yet.</div>`;
  } else {
    runsEl.innerHTML = state.runs
      .slice(0, 15)
      .map((r) => {
        const startTs = Date.parse(r.run_started_at || r.created_at);
        const endTs = Date.parse(r.updated_at || r.created_at);
        const dur =
          r.status === "completed" ? formatDuration(Math.max(0, endTs - startTs)) : "LIVE";
        const color =
          r.status !== "completed"
            ? "var(--yt-red)"
            : r.conclusion === "success"
              ? "var(--mint)"
              : "var(--crimson)";
        return `
          <div class="row-item">
            <div class="row-main">
              <div class="row-title">
                <span style="color:${color}">•</span> ${escapeHtml(r.display_title || r.name)}
              </div>
              <div class="row-sub mono">#${r.run_number} · ${dur} · ${escapeHtml(
          formatRelativeTime(r.created_at)
        )}</div>
            </div>
            <a class="pill-btn pill-soft" style="padding:6px 12px;font-size:12px" href="${escapeHtml(
              r.html_url
            )}" target="_blank" rel="noopener noreferrer">Logs ↗</a>
          </div>
        `;
      })
      .join("");
  }
}

async function refreshAll() {
  if (!state.authenticated) {
    state.isLoadingData = false;
    state.proposals = [];
    state.calendarRows = [];
    state.newsStories = [];
    state.newsHistory = [];
    state.wisdomItems = [];
    state.wisdomPublishedUrls = [];
    state.wisdomQueuedIds = [];
    state.documentaries = [];
    state.runs = [];
    state.activeRuns = [];
    state.runStepsById = {};
    state.engineStatus = null;
    state.insights = null;
    renderHomeStats();
    renderStreamerPicker();
    renderRankingTopicPicker();
    renderCartoonStudio();
    renderStoryboardPage();
    renderSavedDocumentaries();
    renderNewsFeed();
    renderWisdomFeed();
    renderProposals();
    renderTracker();
    renderWisdomQueueAlert();
    renderPublishedHistory();
    updateLiveClocks();
    clearTimeout(state.pollTimer);
    return;
  }

  if (state.proposals.length === 0 && state.calendarRows.length === 0) {
    state.isLoadingData = true;
    renderProposals();
    renderPublishedHistory();
  }

  try {
    const [
      proposalsFile,
      calendarFile,
      permissionsFile,
      engineStatusFile,
      insightsFile,
      charsFile,
      storyboardsFile,
      newsFile,
      wisdomFile,
      documentariesFile,
      trendingFile,
      processedClipsFile,
      checkpointsFile,
      runsRes,
    ] = await Promise.all([
      readRepoFile("_queue/proposals.json").catch(() => ({ text: "[]", sha: null })),
      readRepoFile("_ops/content-calendar.csv").catch(() => ({ text: "", sha: null })),
      readRepoFile("_ops/streamer-permissions.csv").catch(() => ({ text: "", sha: null })),
      readRepoFile("_ops/engine-status.json").catch(() => ({ text: "null", sha: null })),
      readRepoFile("_ops/performance-insights.json").catch(() => ({ text: "null", sha: null })),
      readRepoFile("_queue/characters.json").catch(() => ({ text: "{\"characters\":[]}", sha: null })),
      readRepoFile("_queue/storyboards.json").catch(() => ({ text: "{\"storyboards\":[]}", sha: null })),
      readRepoFile("_queue/news.json").catch(() => ({ text: "{\"stories\":[]}", sha: null })),
      readRepoFile("_queue/wisdom.json").catch(() => ({ text: "{\"items\":[]}", sha: null })),
      readRepoFile("_queue/documentaries.json").catch(() => ({ text: "{\"items\":[]}", sha: null })),
      readRepoFile("_queue/trending-longform.json").catch(() => ({ text: "{\"items\":[]}", sha: null })),
      readRepoFile("_ops/processed-clips.json").catch(() => ({ text: "[]", sha: null })),
      readRepoFile("_ops/checkpoints.json").catch(() => ({ text: "{\"jobs\":{}}", sha: null })),
      ghApi(`/actions/workflows/${CONFIG.workflowFile}/runs?per_page=15`).catch(() => ({
        workflow_runs: [],
      })),
    ]);
    state.isLoadingData = false;

    try {
      const nParsed = JSON.parse(newsFile.text || "{}");
      const rawRepoStories = Array.isArray(nParsed?.stories) ? nParsed.stories : [];
      const repoHistory = Array.isArray(nParsed?.history) ? nParsed.history : [];
      const historyMap = new Map(repoHistory.filter((h) => h?.id).map((h) => [h.id, h]));
      const processedList = JSON.parse(processedClipsFile?.text || "[]");
      state.processedClips = Array.isArray(processedList) ? processedList : [];
      if (Array.isArray(processedList)) {
        for (const pc of processedList) {
          const cid = String(pc?.clipId || "");
          if (!cid.startsWith("worldnews:")) continue;
          const wnId = cid.slice("worldnews:".length);
          if (wnId && !historyMap.has(wnId)) {
            historyMap.set(wnId, {
              id: wnId,
              headline: pc.title || "",
              category: "world",
              status: "PUBLISHED",
              youtubeUrl: pc.youtubeUrl || "",
              finishedAt: pc.processedAt || new Date().toISOString(),
            });
          }
        }
      }

      const activeCandidates = [];
      const nowMs = Date.now();
      for (const s of rawRepoStories) {
        if (!s?.id) continue;
        const stUpper = String(s.status || "PENDING").toUpperCase();
        const approvedTs = Date.parse(s.updatedAt || s.createdAt || "");
        const isStaleApproved =
          stUpper === "APPROVED" &&
          !Number.isNaN(approvedTs) &&
          nowMs - approvedTs > STALE_APPROVED_NEWS_MS;
        const pubTs = Date.parse(s.pubDate || s.createdAt || "");
        const isExpiredPending =
          stUpper === "PENDING" &&
          !Number.isNaN(pubTs) &&
          nowMs - pubTs > STALE_PENDING_NEWS_MS;
        if (isExpiredPending) continue;
        if (ARCHIVED_NEWS_STATUSES.has(stUpper) || isStaleApproved) {
          if (!historyMap.has(s.id)) {
            historyMap.set(s.id, {
              id: s.id,
              headline: s.headline,
              category: s.category || "world",
              status: isStaleApproved ? "CLEARED" : stUpper,
              youtubeUrl: s.youtubeUrl || "",
              finishedAt: s.updatedAt || new Date().toISOString(),
            });
          }
        } else if (!historyMap.has(s.id)) {
          activeCandidates.push(s);
        }
      }
      const historyHeadlines = Array.from(historyMap.values())
        .map((h) => h?.headline)
        .filter(Boolean);
      const activeRepoStories = activeCandidates.filter(
        (s) => !historyHeadlines.some((hh) => isSimilarNewsHeadline(hh, s.headline))
      );
      const repoMap = new Map(activeRepoStories.map((s) => [s.id, s]));
      const mergedNews = [...activeRepoStories];
      for (const mem of state.newsStories || []) {
        const memUpper = String(mem?.status || "PENDING").toUpperCase();
        if (
          mem?.id &&
          !repoMap.has(mem.id) &&
          !historyMap.has(mem.id) &&
          !ARCHIVED_NEWS_STATUSES.has(memUpper) &&
          memUpper !== "APPROVED" &&
          !historyHeadlines.some((hh) => isSimilarNewsHeadline(hh, mem.headline))
        ) {
          mergedNews.push(mem);
        }
      }
      state.newsStories = mergedNews;
      state.newsHistory = Array.from(historyMap.values()).slice(0, 500);
    } catch {
      // keep existing memory stories
    }

    try {
      const cParsed = JSON.parse(charsFile.text || "{}");
      state.customCharacters = Array.isArray(cParsed?.characters) ? cParsed.characters : [];
    } catch {
      state.customCharacters = [];
    }
    try {
      const sbParsed = JSON.parse(storyboardsFile.text || "{}");
      state.storyboards = Array.isArray(sbParsed?.storyboards) ? sbParsed.storyboards : [];
    } catch {
      state.storyboards = [];
    }

    try {
      state.engineStatus = JSON.parse(engineStatusFile.text || "null");
    } catch {
      state.engineStatus = null;
    }

    try {
      state.insights = JSON.parse(insightsFile.text || "null");
    } catch {
      state.insights = null;
    }

    const permRows = parseCalendarCsv(permissionsFile.text || "");
    const clearedNames = permRows
      .filter((r) => String(r.Policy_Status || "").toUpperCase().startsWith("OPEN"))
      .map((r) => String(r.Streamer_Name || "").trim())
      .filter(Boolean);
    if (clearedNames.length > 0) {
      state.streamers = clearedNames;
    }

    try {
      const parsed = JSON.parse(proposalsFile.text || "[]");
      state.proposals = Array.isArray(parsed) ? parsed : [];
    } catch {
      state.proposals = [];
    }

    try {
      const parsedDocs = JSON.parse(documentariesFile?.text || "{}");
      state.documentaries = Array.isArray(parsedDocs?.items) ? parsedDocs.items : [];
    } catch {
      state.documentaries = [];
    }
    try {
      const parsedWis = JSON.parse(wisdomFile?.text || "{}");
      state.wisdomItems = Array.isArray(parsedWis?.items) ? parsedWis.items : [];
      state.wisdomPublishedUrls = Array.isArray(parsedWis?.publishedUrls) ? parsedWis.publishedUrls : [];
      const doneIds = new Set(
        state.wisdomItems
          .filter((x) => String(x?.status || "").toUpperCase() === "PUBLISHED" || Boolean(x?.youtubeUrl))
          .map((x) => x.id)
      );
      state.wisdomQueuedIds = (state.wisdomQueuedIds || []).filter((id) => !doneIds.has(id));
    } catch {
      state.wisdomItems = [];
      state.wisdomPublishedUrls = [];
    }
    renderWisdomFeed();
    try {
      const trParsed = JSON.parse(trendingFile?.text || "{}");
      if (Array.isArray(trParsed?.items) && trParsed.items.length > 0) {
        state.trendingItems = trParsed.items;
      }
      state.trendingPublishedKeys = Array.isArray(trParsed?.publishedKeys) ? trParsed.publishedKeys : [];
      state.trendingSourcesChecked = Array.isArray(trParsed?.sourcesChecked) ? trParsed.sourcesChecked : [];
    } catch {
      // keep existing live-scanned items
    }
    renderTrendingLongFormList();
    try {
      const parsedCkpt = JSON.parse(checkpointsFile?.text || "{}");
      state.checkpoints =
        parsedCkpt && typeof parsedCkpt.jobs === "object" ? parsedCkpt : { jobs: {} };
    } catch {
      state.checkpoints = { jobs: {} };
    }
    renderSavedDocumentaries();

    state.calendarRows = parseCalendarCsv(calendarFile.text);
    state.runs = runsRes.workflow_runs || [];
    state.activeRuns = state.runs.filter(
      (r) => r.status === "in_progress" || r.status === "queued"
    );

    const { byTrackId, untrackedActiveRuns } = matchTracksToRuns();
    const runIdsToFetch = Array.from(
      new Set([
        ...state.activeRuns.map((r) => r.id),
        ...Object.values(byTrackId).map((r) => r.id),
        ...untrackedActiveRuns.map((r) => r.id),
      ].filter(Boolean))
    ).slice(0, 6);

    if (runIdsToFetch.length > 0) {
      const jobsEntries = await Promise.all(
        runIdsToFetch.map(async (runId) => {
          try {
            const jobsData = await ghApi(`/actions/runs/${runId}/jobs`);
            return [runId, jobsData.jobs?.[0]?.steps || []];
          } catch {
            return [runId, state.runStepsById[runId] || []];
          }
        })
      );
      for (const [rid, steps] of jobsEntries) {
        state.runStepsById[rid] = steps;
      }
    }

    const nowMs = Date.now();
    let tracksChanged = false;
    const nextTracks = [];
    for (const track of state.activeTracks || []) {
      const matchedRun = byTrackId[track.id] || null;
      if (matchedRun) {
        if (matchedRun.status === "completed") {
          if (track.status !== "completed" && track.status !== "failed") {
            track.status = matchedRun.conclusion === "success" ? "completed" : "failed";
            track.completedAtMs = Date.parse(matchedRun.updated_at || "") || nowMs;
            tracksChanged = true;
            showToast(
              matchedRun.conclusion === "success"
                ? track.action === "propose"
                  ? `Ready in Queue: ${track.title}`
                  : `Published to @qabid1: ${track.title}`
                : `Run stopped with an error: ${track.title}`,
              matchedRun.conclusion === "success" ? "success" : "error"
            );
          }
        } else if (track.status === "dispatching") {
          track.status = matchedRun.status === "queued" ? "queued" : "running";
          tracksChanged = true;
        }
      } else if (
        track.status === "dispatching" &&
        nowMs - (track.dispatchedAtMs || 0) > 60000 &&
        state.activeRuns.length === 0
      ) {
        tracksChanged = true;
        continue;
      }

      if (
        (track.status === "completed" || track.status === "failed") &&
        track.completedAtMs &&
        nowMs - track.completedAtMs > 15 * 60 * 1000
      ) {
        tracksChanged = true;
        continue;
      }

      nextTracks.push(track);
    }
    if (tracksChanged) {
      saveActiveTracks(nextTracks);
    }

    renderHomeStats();
    renderStreamerPicker();
    renderCartoonStudio();
    renderSbCharacters();
    renderNewsFeed();
    renderProposals();
    renderTracker();
    renderWisdomQueueAlert();
    renderPublishedHistory();
    updateLiveClocks();
    scheduleNextPoll();
  } catch (err) {
    showToast(`Sync notice: ${err.message}`, "error");
  }
}

function scheduleNextPoll() {
  clearTimeout(state.pollTimer);
  const hasLiveTrack = (state.activeTracks || []).some(
    (t) => t.status !== "completed" && t.status !== "failed"
  );
  const trackingActive = state.activeRuns.length > 0 || hasLiveTrack;
  const delayMs = trackingActive ? 5000 : 35000;
  state.pollTimer = setTimeout(refreshAll, delayMs);
}

function requireAuth() {
  if (!state.authenticated) {
    openAuthModal();
    showToast("Enter your access key to unlock.", "error");
    return false;
  }
  return true;
}

async function triggerWorkflow(inputs) {
  if (!requireAuth()) return false;
  await ghApi(`/actions/workflows/${CONFIG.workflowFile}/dispatches`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ref: CONFIG.branch, inputs }),
  });
  return true;
}

async function dispatchProposalJob(proposalId) {
  const prop = state.proposals.find((p) => p.id === proposalId);
  const card = document.querySelector(`.prop-card[data-prop-id="${CSS.escape(proposalId)}"]`);
  const titleVal = card?.querySelector(".prop-title")?.value?.trim() || prop?.plan?.youtubeTitle || "";
  const thumbVal = card?.querySelector(".prop-thumb")?.value?.trim() || prop?.plan?.thumbHeadline || "";
  const voVal = card?.querySelector(".prop-vo")?.value?.trim() || "";
  const durVal = card?.querySelector(".prop-dur-chips")?.dataset?.selectedDur || "";
  const cCfg = prop ? getProposalCartoonConfig(prop) : null;
  const isCartoon = Boolean(cCfg?.enabled);
  const selectedThumbStyle = state.proposalThumbOverrides[proposalId] || "";
  const loopEnabled = Boolean(state.seamlessLoop || state.cartoonSeamlessLoop);
  const privacyChoice = String(state.queuePrivacy || "").trim();

  await triggerWorkflow({
    action: "publish-proposal",
    format: isCartoon ? "cartoon" : prop?.format || "auto",
    max_posts: "1",
    proposal_id: proposalId,
    override_title: titleVal.slice(0, 98),
    override_thumb_headline: thumbVal.slice(0, 48),
    override_vo: voVal.slice(0, 400),
    ...(privacyChoice === "unlisted" || privacyChoice === "public" ? { privacy_status: privacyChoice } : {}),
    ...(selectedThumbStyle ? { override_thumb_style: selectedThumbStyle } : {}),
    ...(loopEnabled ? { seamless_loop: "true" } : {}),
    ...(durVal ? { override_duration: String(durVal) } : {}),
    ...(isCartoon
      ? {
          cartoon_config: JSON.stringify({
            enabled: true,
            style: cCfg.style,
            bg: cCfg.bg,
            cast: cCfg.cast,
            customCharacter: cCfg.customCharacter || "",
            customBg: cCfg.customBg || "",
          }),
        }
      : {}),
  });

  addActiveTrack({
    id: `trk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    action: "publish-proposal",
    format: isCartoon ? "cartoon" : prop?.format || "clip",
    title: titleVal || prop?.plan?.youtubeTitle || "Approved Short",
    streamerName: prop?.streamerName || "@qabid1",
    proposalId,
    dispatchedAtMs: Date.now(),
    matchedRunId: null,
    status: "dispatching",
    youtubeUrl: "",
    completedAtMs: null,
  });
}

async function handleApproveProposal(proposalId) {
  if (!requireAuth()) return;
  if (isProposalProcessing(proposalId)) return;

  const card = document.querySelector(`.prop-card[data-prop-id="${CSS.escape(proposalId)}"]`);
  const btn = card?.querySelector(".approve-btn");
  if (btn) {
    btn.disabled = true;
    btn.textContent = "Starting…";
  }

  try {
    await dispatchProposalJob(proposalId);
    const remainingPending = state.proposals.filter(
      (p) => p.status === "PENDING" && !isProposalProcessing(p.id)
    ).length;

    renderProposals();
    renderTracker();
    updateLiveClocks();

    const processingCount = (state.activeTracks || []).filter(
      (t) => t.status !== "completed" && t.status !== "failed"
    ).length;
    showToast(
      remainingPending === 0
        ? "Publishing started — tracking live at the top."
        : `Publishing started (${processingCount} active) — review remaining items below.`,
      "success",
      { actionLabel: "View Status", onAction: () => navigateTo("tracker"), durationMs: 5000 }
    );
    setTimeout(refreshAll, 2500);
  } catch (err) {
    showToast(`Failed: ${err.message}`, "error");
    if (btn) {
      btn.disabled = false;
      btn.textContent = "Publish →";
    }
  }
}

async function handlePublishAllQueued() {
  if (!requireAuth()) return;
  const targets = state.proposals.filter(
    (p) => p.status === "PENDING" && !isProposalProcessing(p.id)
  );
  if (targets.length === 0) return;

  const batchBtn = document.getElementById("publishAllQueuedBtn");
  if (batchBtn) {
    batchBtn.disabled = true;
    batchBtn.textContent = `Starting ${targets.length}…`;
  }

  let launched = 0;
  try {
    for (const p of targets) {
      if (isProposalProcessing(p.id)) continue;
      await dispatchProposalJob(p.id);
      launched++;
      if (launched < targets.length) {
        await new Promise((r) => setTimeout(r, 350));
      }
    }
    renderProposals();
    renderTracker();
    updateLiveClocks();
    navigateTo("tracker");
    showToast(`Started ${launched} video${launched === 1 ? "" : "s"} in parallel!`, "success");
    setTimeout(refreshAll, 2500);
  } catch (err) {
    showToast(`Batch publish notice (${launched} started): ${err.message}`, "error");
    renderProposals();
    renderTracker();
  }
}

async function handleRejectProposal(proposalId) {
  if (!requireAuth()) return;
  const card = document.querySelector(`.prop-card[data-prop-id="${CSS.escape(proposalId)}"]`);
  const rejectBtn = card?.querySelector(".reject-btn");
  if (rejectBtn) {
    rejectBtn.disabled = true;
    rejectBtn.textContent = "Skipping…";
  }

  try {
    const latest = await readRepoFile("_queue/proposals.json");
    const list = JSON.parse(latest.text || "[]");
    const updated = list.map((p) =>
      p.id === proposalId ? { ...p, status: "REJECTED", rejectedAt: new Date().toISOString() } : p
    );
    await ghApi(`/contents/_queue/proposals.json`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        message: `chore(dashboard): skip proposal ${proposalId} [skip ci]`,
        content: encodeBase64Utf8(JSON.stringify(updated, null, 2)),
        sha: latest.sha,
        branch: CONFIG.branch,
      }),
    });
    showToast("Skipped.", "success");
    await refreshAll();
  } catch (err) {
    showToast(`Skip failed: ${err.message}`, "error");
    if (rejectBtn) {
      rejectBtn.disabled = false;
      rejectBtn.textContent = "Skip";
    }
  }
}

function openAuthModal() {
  const errEl = document.getElementById("authError");
  const hintEl = document.getElementById("authSetupHint");
  const keyInput = document.getElementById("accessKeyInput");

  errEl.textContent = "";
  errEl.classList.add("hidden");
  hintEl?.classList.toggle("hidden", state.serverConfigured);

  document.getElementById("authUnlockedView").classList.toggle("hidden", !state.authenticated);
  document.getElementById("authLockedView").classList.toggle("hidden", state.authenticated);
  if (keyInput) keyInput.value = "";
  document.getElementById("authModal").classList.remove("hidden");

  if (!state.authenticated && keyInput) {
    setTimeout(() => keyInput.focus(), 50);
  }
}

function closeAuthModal() {
  document.getElementById("authModal").classList.add("hidden");
}

async function handleUnlockSubmit(event) {
  event.preventDefault();
  const keyInput = document.getElementById("accessKeyInput");
  const errEl = document.getElementById("authError");
  const btn = document.getElementById("unlockSubmitBtn");
  const key = (keyInput?.value || "").trim();

  errEl.textContent = "";
  errEl.classList.add("hidden");

  if (!key) {
    errEl.textContent = "Enter your access key or PIN.";
    errEl.classList.remove("hidden");
    return;
  }

  btn.disabled = true;
  btn.textContent = "Checking…";
  try {
    const res = await fetch("/api/auth", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({ key }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || "Invalid access key.");
    }
    state.authenticated = true;
    state.serverConfigured = true;
    renderConnectionState();
    closeAuthModal();
    await refreshAll();
    showToast("Unlocked.", "success");
  } catch (err) {
    errEl.textContent = err.message || "Invalid access key.";
    errEl.classList.remove("hidden");
  } finally {
    btn.disabled = false;
    btn.textContent = "Unlock";
  }
}

async function handleSignOut() {
  try {
    await fetch("/api/auth", {
      method: "DELETE",
      credentials: "same-origin",
    });
  } catch {
    // ignore network failure on sign out
  }
  state.authenticated = false;
  renderConnectionState();
  closeAuthModal();
  await refreshAll();
  showToast("Locked.", "info");
}

function getCurrentTheme() {
  const active = document.documentElement.dataset.theme;
  if (active === "dark" || active === "light") return active;
  try {
    const saved = localStorage.getItem(CONFIG.themeStorageKey);
    if (saved === "dark" || saved === "light") return saved;
  } catch {
    // ignore storage access issues
  }
  return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

function applyTheme(theme, persist = false) {
  const next = theme === "dark" ? "dark" : "light";
  document.documentElement.dataset.theme = next;
  if (persist) {
    try {
      localStorage.setItem(CONFIG.themeStorageKey, next);
    } catch {
      // ignore storage access issues
    }
  }
  const moon = document.getElementById("themeIconMoon");
  const sun = document.getElementById("themeIconSun");
  const btn = document.getElementById("themeToggleBtn");
  const isDark = next === "dark";
  moon?.classList.toggle("hidden", isDark);
  sun?.classList.toggle("hidden", !isDark);
  if (btn) {
    const label = isDark ? "Switch to light mode" : "Switch to dark mode";
    btn.title = label;
    btn.setAttribute("aria-label", label);
  }
}

function getSelectedStreamerInput() {
  const custom = state.customStreamer.trim();
  if (custom) return custom;
  return state.selectedStreamers.join(", ");
}

function renderStreamerPicker() {
  const wrap = document.getElementById("streamerChips");
  const hint = document.getElementById("streamerPickerHint");
  if (!wrap) return;

  if (hint) {
    hint.textContent =
      state.selectedFormat === "comparison"
        ? "Random Mix, or tap 2 people for 1v1 (e.g. Ray & Tota)"
        : state.selectedFormat === "ranking"
          ? "Random Mix (auto-picks 3), or tap 2–3 people to rank"
          : "Any cleared streamer, or pick who to clip";
  }

  const allSelected = state.selectedStreamers.length === 0 && !state.customStreamer.trim();
  const allLabel =
    state.selectedFormat === "ranking" || state.selectedFormat === "comparison"
      ? "Random Mix (All)"
      : "All Streamers";
  const chips = [
    `<button type="button" class="streamer-chip${allSelected ? " selected" : ""}" data-streamer="">${allLabel}</button>`,
    ...state.streamers.map((name) => {
      const active = state.selectedStreamers.includes(name) && !state.customStreamer.trim();
      return `<button type="button" class="streamer-chip${active ? " selected" : ""}" data-streamer="${escapeHtml(name)}">${escapeHtml(name)}</button>`;
    }),
  ];
  wrap.innerHTML = chips.join("");

  wrap.querySelectorAll(".streamer-chip").forEach((btn) => {
    btn.addEventListener("click", () => {
      const val = btn.dataset.streamer || "";
      const inputEl = document.getElementById("customStreamerInput");
      if (inputEl && val !== undefined) {
        inputEl.value = "";
        state.customStreamer = "";
      }
      if (!val) {
        state.selectedStreamers = [];
      } else if (state.selectedFormat === "comparison") {
        if (state.selectedStreamers.includes(val)) {
          state.selectedStreamers = state.selectedStreamers.filter((s) => s !== val);
        } else {
          state.selectedStreamers = [...state.selectedStreamers.slice(-1), val];
        }
      } else if (state.selectedFormat === "ranking") {
        if (state.selectedStreamers.includes(val)) {
          state.selectedStreamers = state.selectedStreamers.filter((s) => s !== val);
        } else {
          state.selectedStreamers = [...state.selectedStreamers.slice(-2), val];
        }
      } else {
        state.selectedStreamers = state.selectedStreamers[0] === val ? [] : [val];
      }
      renderStreamerPicker();
      renderRankingTopicPicker();
    });
  });

  const customRankingInput = document.getElementById("customRankingTopicInput");
  if (customRankingInput) {
    customRankingInput.addEventListener("input", () => {
      state.customRankingTopic = customRankingInput.value;
      renderRankingTopicPicker();
    });
  }
}

function getSelectedRankingTopic() {
  return (state.customRankingTopic || state.selectedRankingTopic || "No Gaming").trim();
}

function getSelectedCartoonTopic() {
  return (state.cartoonCustomTopic || state.cartoonTopic || "No Gaming").trim();
}

function renderRankingTopicPicker() {
  const wrap = document.getElementById("rankingTopicWrap");
  const chipsEl = document.getElementById("rankingTopicChips");
  const hintEl = document.getElementById("topicPickerHint");
  if (!wrap || !chipsEl) return;

  wrap.classList.remove("hidden");
  if (hintEl) {
    hintEl.textContent =
      state.selectedFormat === "ranking"
        ? "Pick what kind of clips to rank #3 → #1 (gaming skipped unless selected)"
        : "Pick the kind of streamer clips to scout — gaming is skipped unless selected";
  }

  const customActive = Boolean(state.customRankingTopic.trim());
  chipsEl.innerHTML = CLIP_TOPICS.map((t) => {
    const active = !customActive && state.selectedRankingTopic === t.value;
    return `<button type="button" class="streamer-chip${active ? " selected" : ""}" data-topic="${escapeHtml(t.value)}">${escapeHtml(t.label)}</button>`;
  }).join("");

  chipsEl.querySelectorAll(".streamer-chip").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.selectedRankingTopic = btn.dataset.topic || "No Gaming";
      state.customRankingTopic = "";
      const inputEl = document.getElementById("customRankingTopicInput");
      if (inputEl) inputEl.value = "";
      renderRankingTopicPicker();
    });
  });
}

function getCartoonConfigPayload() {
  return {
    enabled: true,
    style: state.cartoonStyle || "saturday-2d",
    cast: state.cartoonCast || "likeness",
    bg: state.cartoonBg || "match-video",
    customCharacter:
      state.cartoonCast === "custom" ? state.cartoonCustomChar.trim() : "",
    customBg:
      state.cartoonBg === "custom" ? state.cartoonCustomBg.trim() : "",
  };
}

function getCartoonStreamerInput() {
  const custom = state.cartoonCustomStreamer.trim();
  if (custom) return custom;
  return state.cartoonSelectedStreamer || "";
}

function renderCartoonStudio() {
  const streamerWrap = document.getElementById("cartoonStreamerChips");
  if (streamerWrap) {
    const allSel = !state.cartoonSelectedStreamer && !state.cartoonCustomStreamer.trim();
    const chips = [
      `<button type="button" class="streamer-chip${allSel ? " selected" : ""}" data-cstreamer="">Auto Pick Funny Clip</button>`,
      ...state.streamers.map((name) => {
        const active =
          state.cartoonSelectedStreamer === name && !state.cartoonCustomStreamer.trim();
        return `<button type="button" class="streamer-chip${active ? " selected" : ""}" data-cstreamer="${escapeHtml(name)}">${escapeHtml(name)}</button>`;
      }),
    ];
    streamerWrap.innerHTML = chips.join("");
    streamerWrap.querySelectorAll(".streamer-chip").forEach((btn) => {
      btn.addEventListener("click", () => {
        const val = btn.dataset.cstreamer || "";
        state.cartoonSelectedStreamer = state.cartoonSelectedStreamer === val ? "" : val;
        state.cartoonCustomStreamer = "";
        const inp = document.getElementById("cartoonCustomStreamerInput");
        if (inp) inp.value = "";
        renderCartoonStudio();
      });
    });
  }

  const cTopicWrap = document.getElementById("cartoonTopicChips");
  if (cTopicWrap) {
    const customActive = Boolean(state.cartoonCustomTopic.trim());
    cTopicWrap.innerHTML = CLIP_TOPICS.map((t) => {
      const active = !customActive && state.cartoonTopic === t.value;
      return `<button type="button" class="streamer-chip${active ? " selected" : ""}" data-ctopic="${escapeHtml(t.value)}">${escapeHtml(t.label)}</button>`;
    }).join("");
    cTopicWrap.querySelectorAll(".streamer-chip").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.cartoonTopic = btn.dataset.ctopic || "No Gaming";
        state.cartoonCustomTopic = "";
        const inp = document.getElementById("cartoonCustomTopicInput");
        if (inp) inp.value = "";
        renderCartoonStudio();
      });
    });
  }

  const styleGrid = document.getElementById("cartoonStyleGrid");
  if (styleGrid) {
    styleGrid.innerHTML = CARTOON_STYLES.map((s) => {
      const active = state.cartoonStyle === s.id;
      return `
        <button type="button" class="cartoon-style-card${active ? " selected" : ""}" data-cstyle="${escapeHtml(s.id)}">
          <div class="cartoon-style-title">${escapeHtml(s.label)}</div>
          <div class="cartoon-style-sub">${escapeHtml(s.sub)}</div>
        </button>
      `;
    }).join("");
    styleGrid.querySelectorAll(".cartoon-style-card").forEach((card) => {
      card.addEventListener("click", () => {
        state.cartoonStyle = card.dataset.cstyle || "saturday-2d";
        renderCartoonStudio();
      });
    });
  }

  const castChips = document.getElementById("cartoonCastChips");
  const customCharInput = document.getElementById("cartoonCustomCharInput");
  if (castChips) {
    castChips.innerHTML = CARTOON_CAST_MODES.map((m) => {
      const active = state.cartoonCast === m.id;
      return `<button type="button" class="streamer-chip${active ? " selected" : ""}" data-ccast="${escapeHtml(m.id)}">${escapeHtml(m.label)}</button>`;
    }).join("");
    castChips.querySelectorAll(".streamer-chip").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.cartoonCast = btn.dataset.ccast || "likeness";
        renderCartoonStudio();
      });
    });
  }
  if (customCharInput) {
    customCharInput.classList.toggle("hidden", state.cartoonCast !== "custom");
  }

  const bgChips = document.getElementById("cartoonBgChips");
  const customBgInput = document.getElementById("cartoonCustomBgInput");
  if (bgChips) {
    bgChips.innerHTML = CARTOON_BG_PRESETS.map((b) => {
      const active = state.cartoonBg === b.id;
      return `<button type="button" class="streamer-chip${active ? " selected" : ""}" data-cbg="${escapeHtml(b.id)}">${escapeHtml(b.label)}</button>`;
    }).join("");
    bgChips.querySelectorAll(".streamer-chip").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.cartoonBg = btn.dataset.cbg || "match-video";
        renderCartoonStudio();
      });
    });
  }
  if (customBgInput) {
    customBgInput.classList.toggle("hidden", state.cartoonBg !== "custom");
  }
}

function renderSbCharacters() {
  const el = document.getElementById("sbCharList");
  const chars = state.customCharacters || [];
  const countBadge = document.getElementById("sbCharCountBadge");
  if (countBadge) countBadge.textContent = String(chars.length);
  if (!el) return;
  if (chars.length === 0) {
    el.innerHTML = `<div style="font-size:12px; color:var(--muted)">No custom characters yet — click <strong>+ Add Character</strong> to save your own recurring cast!</div>`;
    return;
  }
  el.innerHTML = chars
    .map(
      (c, idx) => `
      <div class="sb-char-card">
        ${
          c.imageUrl
            ? `<img class="sb-char-avatar" src="${escapeHtml(c.imageUrl)}" alt="" />`
            : `<span class="sb-char-avatar">${escapeHtml((c.name || "?").slice(0, 1).toUpperCase())}</span>`
        }
        <span>${escapeHtml(c.name || "Character")}</span>
        <button type="button" class="sb-char-del" data-delchar="${idx}" title="Remove">×</button>
      </div>`
    )
    .join("");

  el.querySelectorAll("[data-delchar]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const idx = Number(btn.dataset.delchar);
      const next = chars.filter((_, i) => i !== idx);
      await saveCustomCharactersToRepo(next);
    });
  });
}

function renderSbChat() {
  const log = document.getElementById("sbChatLog");
  if (log) {
    log.innerHTML = (state.chatMessages || [])
      .map((m) => {
        const preview = m.scenesPreview?.scenes?.length
          ? `<div class="sb-msg-card">
              <div class="sb-msg-card-title">${escapeHtml(m.scenesPreview.title || "Storyboard")} (${m.scenesPreview.scenes.length} scenes)</div>
              ${m.scenesPreview.scenes
                .slice(0, 6)
                .map(
                  (s, i) =>
                    `<div class="sb-msg-card-row"><strong>${i + 1}. ${escapeHtml(
                      s.speakerName || "Narrator"
                    )}:</strong> ${escapeHtml(s.dialogue || "")}</div>`
                )
                .join("")}
              ${
                m.scenesPreview.scenes.length > 6
                  ? `<div class="sb-msg-card-row" style="color:var(--muted)">+${
                      m.scenesPreview.scenes.length - 6
                    } more scenes</div>`
                  : ""
              }
              <div class="sb-msg-card-actions">
                <button type="button" class="pill-btn pill-soft sb-inline-edit" style="padding:5px 11px; font-size:11.5px">Edit Scenes</button>
                <button type="button" class="pill-btn pill-cartoon sb-inline-render" style="padding:5px 12px; font-size:11.5px">Render Video →</button>
              </div>
            </div>`
          : "";
        return `<div class="sb-msg ${m.role === "user" ? "user" : "assistant"}">${escapeHtml(
          m.text || ""
        )}${preview}</div>`;
      })
      .join("");
    log.querySelectorAll(".sb-inline-edit").forEach((btn) =>
      btn.addEventListener("click", () => openSbDrawer("scenes"))
    );
    log.querySelectorAll(".sb-inline-render").forEach((btn) =>
      btn.addEventListener("click", () => document.getElementById("sbRenderVideoBtn")?.click())
    );
  }
  const chips = document.getElementById("sbChatPromptChips");
  if (chips) {
    const hasUserMsg = (state.chatMessages || []).some((m) => m.role === "user");
    chips.classList.toggle("hidden", hasUserMsg);
  }
  const loader = document.getElementById("sbChatLoader");
  if (loader) {
    loader.classList.toggle("hidden", !state.isGeneratingStoryboard);
  }
  const body = document.getElementById("sbChatBody");
  if (body) body.scrollTop = body.scrollHeight;
  else if (log) log.scrollTop = log.scrollHeight;
}

function openSbDrawer(which) {
  const charsDrawer = document.getElementById("sbCharsDrawer");
  const scenesDrawer = document.getElementById("sbScenesDrawer");
  const charsBtn = document.getElementById("sbToggleCharsDrawerBtn");
  const scenesBtn = document.getElementById("sbToggleScenesDrawerBtn");
  const showChars = which === "chars" && charsDrawer?.classList.contains("hidden");
  const showScenes = which === "scenes" && (scenesDrawer?.classList.contains("hidden") || which === "scenes");
  if (charsDrawer) charsDrawer.classList.toggle("hidden", which !== "chars" ? true : !showChars);
  if (scenesDrawer) scenesDrawer.classList.toggle("hidden", which !== "scenes" ? true : !showScenes);
  if (charsBtn) charsBtn.classList.toggle("active", Boolean(charsDrawer && !charsDrawer.classList.contains("hidden")));
  if (scenesBtn) scenesBtn.classList.toggle("active", Boolean(scenesDrawer && !scenesDrawer.classList.contains("hidden")));
}

function syncStoryboardHeaderControls() {
  const titleIn = document.getElementById("sbTitleInput");
  const styleSel = document.getElementById("sbStyleSelect");
  const motionChk = document.getElementById("sbHfMotionChk");
  const badge = document.getElementById("sbRuntimeBadge");
  const sceneCountBadge = document.getElementById("sbSceneCountBadge");
  const renderBtn = document.getElementById("sbRenderVideoBtn");
  const sb = state.storyboard || { scenes: [] };
  if (titleIn && document.activeElement !== titleIn) titleIn.value = sb.title || "";
  if (styleSel && sb.style) styleSel.value = sb.style;
  if (motionChk) motionChk.checked = Boolean(sb.useHfMotion);
  const scenes = sb.scenes || [];
  if (sceneCountBadge) sceneCountBadge.textContent = String(scenes.length);
  if (renderBtn) renderBtn.classList.toggle("hidden", scenes.length === 0);
  if (badge) {
    if (scenes.length === 0) {
      badge.textContent = "0 scenes";
    } else {
      const estSec = Math.round(
        scenes.reduce(
          (acc, s) => acc + Math.max(2.2, (String(s.dialogue || "").split(/\s+/).length || 5) / 2.5 + 0.5),
          0
        )
      );
      badge.textContent = `${scenes.length} scene${scenes.length === 1 ? "" : "s"} · ~${estSec}s`;
    }
  }
}

function renderSbScenes() {
  const list = document.getElementById("sbSceneList");
  if (!list) return;
  const scenes = state.storyboard?.scenes || [];
  syncStoryboardHeaderControls();

  if (scenes.length === 0) {
    list.innerHTML = `<div class="empty-box">Use the AI chat or click <strong>+ Add Scene</strong> to start building your animated Short.</div>`;
    return;
  }

  list.innerHTML = scenes
    .map(
      (sc, idx) => `
      <div class="sb-scene-card" data-sb-idx="${idx}">
        <div class="sb-scene-head">
          <span class="sb-scene-badge">Scene ${idx + 1}</span>
          <div class="sb-toolbar">
            <button type="button" class="sb-icon-btn sb-up-btn" data-idx="${idx}" ${idx === 0 ? "disabled" : ""}>↑</button>
            <button type="button" class="sb-icon-btn sb-down-btn" data-idx="${idx}" ${idx === scenes.length - 1 ? "disabled" : ""}>↓</button>
            <button type="button" class="sb-icon-btn sb-del-btn" data-idx="${idx}">Delete</button>
          </div>
        </div>
        <div class="sb-scene-grid">
          <input type="text" class="sb-mini-input sb-speaker" value="${escapeHtml(sc.speakerName || "")}" placeholder="Speaker name" />
          <select class="sb-mini-input sb-emotion">
            ${["talking", "shocked", "laughing", "smug", "angry", "screaming", "deadpan"]
              .map(
                (em) =>
                  `<option value="${em}"${(sc.emotion || "talking") === em ? " selected" : ""}>Emotion: ${em}</option>`
              )
              .join("")}
          </select>
        </div>
        <textarea class="sb-mini-input sb-dialogue" rows="2" placeholder="Spoken line...">${escapeHtml(
          sc.dialogue || ""
        )}</textarea>
        <input type="text" class="sb-mini-input sb-visual" value="${escapeHtml(
          sc.visualPrompt || ""
        )}" placeholder="Visual scenery prompt for Hugging Face FLUX art..." />
        <div class="sb-scene-grid">
          <select class="sb-mini-input sb-motion">
            ${[
              ["zoom-in", "Camera: Zoom In"],
              ["zoom-out", "Camera: Zoom Out"],
              ["pan-left", "Camera: Pan Left"],
              ["pan-right", "Camera: Pan Right"],
              ["dramatic-push", "Camera: Dramatic Push"],
              ["bounce-talk", "Camera: Bounce Talk"],
            ]
              .map(
                ([val, lbl]) =>
                  `<option value="${val}"${(sc.motion || "zoom-in") === val ? " selected" : ""}>${lbl}</option>`
              )
              .join("")}
          </select>
          <select class="sb-mini-input sb-transition">
            ${[
              ["slide", "Next Cut: Slide"],
              ["wipe", "Next Cut: Wipe"],
              ["clock-wipe", "Next Cut: Clock Wipe"],
              ["fade", "Next Cut: Crossfade"],
              ["flip", "Next Cut: 3D Flip"],
              ["none", "Next Cut: Hard Cut"],
            ]
              .map(
                ([val, lbl]) =>
                  `<option value="${val}"${(sc.transition || "slide") === val ? " selected" : ""}>${lbl}</option>`
              )
              .join("")}
          </select>
        </div>
      </div>`
    )
    .join("");

  list.querySelectorAll(".sb-scene-card").forEach((card) => {
    const idx = Number(card.dataset.sbIdx);
    const syncField = (sel, key) => {
      const el = card.querySelector(sel);
      if (!el) return;
      el.addEventListener("input", () => {
        if (state.storyboard.scenes[idx]) {
          state.storyboard.scenes[idx][key] = el.value;
          syncStoryboardHeaderControls();
        }
      });
      el.addEventListener("change", () => {
        if (state.storyboard.scenes[idx]) {
          state.storyboard.scenes[idx][key] = el.value;
          syncStoryboardHeaderControls();
        }
      });
    };
    syncField(".sb-speaker", "speakerName");
    syncField(".sb-emotion", "emotion");
    syncField(".sb-dialogue", "dialogue");
    syncField(".sb-visual", "visualPrompt");
    syncField(".sb-motion", "motion");
    syncField(".sb-transition", "transition");
  });

  list.querySelectorAll(".sb-up-btn").forEach((b) =>
    b.addEventListener("click", () => {
      const i = Number(b.dataset.idx);
      if (i <= 0) return;
      const arr = state.storyboard.scenes;
      [arr[i - 1], arr[i]] = [arr[i], arr[i - 1]];
      renderSbScenes();
    })
  );
  list.querySelectorAll(".sb-down-btn").forEach((b) =>
    b.addEventListener("click", () => {
      const i = Number(b.dataset.idx);
      const arr = state.storyboard.scenes;
      if (i >= arr.length - 1) return;
      [arr[i], arr[i + 1]] = [arr[i + 1], arr[i]];
      renderSbScenes();
    })
  );
  list.querySelectorAll(".sb-del-btn").forEach((b) =>
    b.addEventListener("click", () => {
      const i = Number(b.dataset.idx);
      state.storyboard.scenes = state.storyboard.scenes.filter((_, idx) => idx !== i);
      renderSbScenes();
    })
  );
}

function renderStoryboardPage() {
  renderSbCharacters();
  renderSbChat();
  renderSbScenes();
}

async function saveCustomCharactersToRepo(nextChars) {
  if (!requireAuth()) return;
  try {
    const latest = await readRepoFile("_queue/characters.json").catch(() => ({ text: "{\"characters\":[]}", sha: null }));
    const payload = { characters: nextChars };
    await ghApi(`/contents/_queue/characters.json`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        message: "chore(studio): update custom characters [skip ci]",
        content: encodeBase64Utf8(JSON.stringify(payload, null, 2)),
        ...(latest.sha ? { sha: latest.sha } : {}),
        branch: CONFIG.branch,
      }),
    });
    state.customCharacters = nextChars;
    renderSbCharacters();
    showToast("Characters saved.", "success");
  } catch (err) {
    showToast(`Failed to save character: ${err.message}`, "error");
  }
}

async function saveStoryboardToRepo(statusVal = "draft") {
  if (!requireAuth()) return null;
  const sb = state.storyboard || {};
  const id = sb.id || `sb_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const entry = {
    ...sb,
    id,
    title: document.getElementById("sbTitleInput")?.value?.trim() || sb.title || "My Animated Story",
    style: document.getElementById("sbStyleSelect")?.value || sb.style || "saturday-2d",
    useHfMotion: Boolean(document.getElementById("sbHfMotionChk")?.checked),
    characters:
      state.customCharacters?.length > 0
        ? state.customCharacters
        : sb.characters || [],
    status: statusVal,
    updatedAt: new Date().toISOString(),
  };
  state.storyboard = entry;

  const latest = await readRepoFile("_queue/storyboards.json").catch(() => ({
    text: "{\"storyboards\":[]}",
    sha: null,
  }));
  let db = { storyboards: [] };
  try {
    db = JSON.parse(latest.text || "{}");
  } catch {}
  const list = Array.isArray(db.storyboards) ? db.storyboards.filter((x) => x.id !== id) : [];
  list.unshift(entry);

  await ghApi(`/contents/_queue/storyboards.json`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      message: `chore(studio): save storyboard ${id} [skip ci]`,
      content: encodeBase64Utf8(JSON.stringify({ storyboards: list.slice(0, 30) }, null, 2)),
      ...(latest.sha ? { sha: latest.sha } : {}),
      branch: CONFIG.branch,
    }),
  });
  return entry;
}

async function sendStoryboardChat(promptText) {
  if (!requireAuth()) return;
  const clean = String(promptText || "").trim();
  if (!clean) return;
  state.chatMessages.push({ role: "user", text: clean });
  state.isGeneratingStoryboard = true;
  renderSbChat();

  try {
    const res = await fetch("/api/storyboard", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({
        prompt: clean,
        existingStoryboard: state.storyboard,
        characters: state.customCharacters,
        style: document.getElementById("sbStyleSelect")?.value || "saturday-2d",
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
    let previewSnapshot = null;
    if (data.storyboard?.scenes?.length) {
      state.storyboard = {
        ...state.storyboard,
        ...data.storyboard,
        id: state.storyboard.id || "",
      };
      renderSbScenes();
      previewSnapshot = {
        title: state.storyboard.title || "Storyboard",
        scenes: state.storyboard.scenes.map((s) => ({
          speakerName: s.speakerName,
          dialogue: s.dialogue,
        })),
      };
    }
    state.chatMessages.push({
      role: "assistant",
      text: `${data.assistantMessage || "Updated storyboard."}${data.provider ? ` (${data.provider})` : ""}`,
      scenesPreview: previewSnapshot,
    });
  } catch (err) {
    state.chatMessages.push({ role: "assistant", text: `Error: ${err.message}` });
  } finally {
    state.isGeneratingStoryboard = false;
    renderSbChat();
  }
}

const ARCHIVED_NEWS_STATUSES = new Set([
  "PUBLISHED",
  "DISMISSED",
  "RENDERED",
  "SKIPPED_NO_VIDEO",
  "SKIPPED_NO_MEDIA",
  "FAILED",
  "CLEARED",
]);
const STALE_APPROVED_NEWS_MS = 30 * 60 * 1000;
const STALE_PENDING_NEWS_MS = 36 * 3600 * 1000;

function renderNewsBadgeAndAlert() {
  const pending = (state.newsStories || []).filter((s) => !s.status || s.status === "PENDING");
  const badge = document.getElementById("navNewsBadge");
  if (badge) {
    badge.textContent = String(pending.length);
    badge.classList.toggle("empty", pending.length === 0);
  }
  const alertEl = document.getElementById("homeNewsAlert");
  const alertText = document.getElementById("homeNewsAlertText");
  if (alertEl) {
    const show = state.authenticated && pending.length > 0;
    alertEl.classList.toggle("hidden", !show);
    if (show && alertText) {
      alertText.textContent =
        pending.length === 1
          ? `Breaking News: "${pending[0].headline.slice(0, 68)}" awaiting your approval`
          : `Breaking News: ${pending.length} trending stories ready for your approval`;
    }
  }
}

const NEWS_TOPIC_STOPWORDS = new Set([
  "says", "said", "after", "over", "with", "from", "into", "that", "this", "will", "have",
  "been", "amid", "news", "report", "reports", "update", "live", "watch", "breaking",
  "could", "would", "should", "about", "their", "there", "they", "what", "when", "where",
  "which", "while", "more", "than", "then", "also", "just", "most", "some", "against",
  "during", "first", "latest", "story", "video",
]);

function extractNewsTopicTokens(headline = "") {
  return String(headline || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/['’]s\b/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !NEWS_TOPIC_STOPWORDS.has(w));
}

function isSimilarNewsHeadline(a = "", b = "") {
  const normA = String(a || "").toLowerCase().trim();
  const normB = String(b || "").toLowerCase().trim();
  if (!normA || !normB) return false;
  if (normA === normB) return true;
  const setA = new Set(extractNewsTopicTokens(normA));
  const setB = new Set(extractNewsTopicTokens(normB));
  if (setA.size === 0 || setB.size === 0) return false;
  let shared = 0;
  for (const tok of setA) if (setB.has(tok)) shared++;
  const jaccard = shared / Math.max(1, setA.size + setB.size - shared);
  const minSize = Math.min(setA.size, setB.size);
  return jaccard >= 0.5 || shared >= 4 || (minSize <= 5 && shared >= 3);
}

async function saveNewsDbToRepo(
  nextStories,
  commitMsg = "chore(news): update world news queue [skip ci]",
  nextHistory = null
) {
  const nowMs = Date.now();
  for (let attempt = 0; attempt < 2; attempt++) {
    const latest = await readRepoFile("_queue/news.json").catch(() => ({
      text: '{"stories":[],"history":[]}',
      sha: null,
    }));
    let latestStories = [];
    let latestHistory = [];
    try {
      const parsed = JSON.parse(latest.text || "{}");
      latestStories = Array.isArray(parsed?.stories) ? parsed.stories : [];
      latestHistory = Array.isArray(parsed?.history) ? parsed.history : [];
    } catch {}
    const histMap = new Map();
    for (const h of [...(nextHistory || state.newsHistory || []), ...latestHistory]) {
      if (h?.id && !histMap.has(h.id)) histMap.set(h.id, h);
    }
    const activeMap = new Map();
    for (const s of nextStories || []) {
      const stUpper = String(s?.status || "PENDING").toUpperCase();
      if (!s?.id || ARCHIVED_NEWS_STATUSES.has(stUpper) || histMap.has(s.id)) continue;
      activeMap.set(s.id, s);
    }
    // Preserve concurrent in-flight APPROVED stories saved by earlier approvals on GitHub
    for (const rem of latestStories) {
      if (!rem?.id || activeMap.has(rem.id) || histMap.has(rem.id)) continue;
      const remUpper = String(rem.status || "").toUpperCase();
      if (remUpper !== "APPROVED") continue;
      const appTs = Date.parse(rem.updatedAt || rem.createdAt || "");
      const stale = !Number.isNaN(appTs) && nowMs - appTs > STALE_APPROVED_NEWS_MS;
      if (!stale) activeMap.set(rem.id, rem);
    }
    const activeOnly = Array.from(activeMap.values()).sort((a, b) => {
      const aApp = String(a?.status || "").toUpperCase() === "APPROVED" ? 1 : 0;
      const bApp = String(b?.status || "").toUpperCase() === "APPROVED" ? 1 : 0;
      if (bApp !== aApp) return bApp - aApp;
      const aTr = a?.isTrending ? 1 : 0;
      const bTr = b?.isTrending ? 1 : 0;
      if (bTr !== aTr) return bTr - aTr;
      return (Date.parse(b?.pubDate || b?.createdAt || "") || 0) - (Date.parse(a?.pubDate || a?.createdAt || "") || 0);
    });
    const payload = {
      updatedAt: new Date().toISOString(),
      stories: activeOnly.slice(0, 80),
      history: Array.from(histMap.values()).slice(0, 500),
    };
    try {
      await ghApi(`/contents/_queue/news.json`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: commitMsg,
          content: encodeBase64Utf8(`${JSON.stringify(payload, null, 2)}\n`),
          ...(latest.sha ? { sha: latest.sha } : {}),
          branch: CONFIG.branch,
        }),
      });
      return;
    } catch (err) {
      if (attempt === 0 && /409|does not match|expected/i.test(err?.message || "")) {
        continue;
      }
      throw err;
    }
  }
}

function closeShortPreviewModal() {
  const modal = document.getElementById("shortPreviewModal");
  if (modal) modal.classList.add("hidden");
}

function openShortPreviewModal({
  tagLabel = "NEWS",
  headline = "",
  heroImageUrl = "",
  speakerName = "",
  speakerRole = "",
  captionSample = "",
} = {}) {
  const modal = document.getElementById("shortPreviewModal");
  const canvas = document.getElementById("previewPhoneCanvas");
  if (!modal || !canvas) return;
  const captionWords = String(captionSample || "BREAKING UPDATE RIGHT NOW")
    .trim()
    .split(/\s+/)
    .slice(0, 4)
    .join(" ");

  canvas.innerHTML = `
    ${
      heroImageUrl
        ? `<img class="preview-phone-bg" src="${escapeHtml(heroImageUrl)}" alt="" />`
        : ""
    }
    <div class="preview-phone-scrim"></div>
    <div class="preview-phone-bug">
      <span>QAB</span>
      <span class="preview-phone-bug-tag">${escapeHtml(tagLabel)}</span>
    </div>
    <div class="preview-phone-headline">${escapeHtml(headline || "Breaking QAB Short")}</div>
    ${
      speakerName
        ? `<div class="preview-phone-lower">
            <div style="font-size:12px;font-weight:900">${escapeHtml(speakerName)}</div>
            ${speakerRole ? `<div style="font-size:10px;opacity:0.85">${escapeHtml(speakerRole)}</div>` : ""}
          </div>`
        : ""
    }
    <div class="preview-phone-caption"><span>${escapeHtml(captionWords)}</span></div>
  `;
  modal.classList.remove("hidden");
}

async function handleHomeQuickPaste() {
  if (!requireAuth()) return;
  const input = document.getElementById("homeQuickUrlInput");
  const hint = document.getElementById("homeQuickUrlHint");
  const raw = String(input?.value || "").trim();
  if (!raw) {
    showToast("Paste any YouTube or X post URL first.", "error");
    return;
  }
  const isXUrl = /^https?:\/\/(?:www\.|mobile\.)?(?:x\.com|twitter\.com|fxtwitter\.com|vxtwitter\.com)\/[A-Za-z0-9_]+\/status\/\d+/i.test(
    raw
  );
  const isYtUrl = /(?:youtube\.com|youtu\.be)\//i.test(raw);

  if (isXUrl) {
    if (input) input.value = "";
    if (hint) hint.textContent = "";
    navigateTo("news");
    const xInput = document.getElementById("xPostUrlInput");
    if (xInput) xInput.value = raw;
    await handleImportXPost();
    return;
  }

  if (isYtUrl) {
    if (input) input.value = "";
    if (hint) hint.textContent = "";
    navigateTo("create");
    state.createSourceMode = "link";
    document.querySelectorAll("#createSourceTabs .source-tab").forEach((b) => {
      b.classList.toggle("selected", b.dataset.src === "link");
    });
    const createScoutPane = document.getElementById("createScoutPane");
    const createLinkPane = document.getElementById("createLinkPane");
    if (createScoutPane && createLinkPane) {
      createScoutPane.classList.add("hidden");
      createLinkPane.classList.remove("hidden");
    }
    const ytInput = document.getElementById("youtubeUrlInput");
    if (ytInput) {
      ytInput.value = raw;
      state.youtubeUrl = raw;
    }
    await loadYouTubeUrlPreview(raw, "youtubePreviewCard");
    showToast("YouTube link loaded — pick clip count and click Publish!", "success");
    return;
  }

  if (hint) hint.textContent = "Unrecognized link. Paste a valid YouTube video/Shorts URL or public x.com status URL.";
  showToast("Paste a YouTube or X (x.com) URL.", "error");
}

function getFilteredPendingNews() {
  const historyIds = new Set((state.newsHistory || []).map((h) => h?.id).filter(Boolean));
  const historyHeadlines = (state.newsHistory || []).map((h) => h?.headline).filter(Boolean);
  const nowMs = Date.now();
  const pending = (state.newsStories || [])
    .filter((s) => {
      const stUpper = String(s?.status || "PENDING").toUpperCase();
      if (stUpper !== "PENDING") return false;
      const pubTs = Date.parse(s?.pubDate || s?.createdAt || "");
      if (!Number.isNaN(pubTs) && nowMs - pubTs > STALE_PENDING_NEWS_MS) return false;
      if (historyIds.has(s?.id)) return false;
      if (historyHeadlines.some((hh) => isSimilarNewsHeadline(hh, s?.headline))) return false;
      return true;
    })
    .sort((a, b) => {
      const xDiff = (b?.isXTrend ? 1 : 0) - (a?.isXTrend ? 1 : 0);
      if (xDiff !== 0) return xDiff;
      const trDiff = (b?.isTrending ? 1 : 0) - (a?.isTrending ? 1 : 0);
      if (trDiff !== 0) return trDiff;
      const tb = Date.parse(b?.pubDate || b?.createdAt || "") || 0;
      const ta = Date.parse(a?.pubDate || a?.createdAt || "") || 0;
      return tb - ta;
    });
  const filteredByCat =
    state.newsCategory === "all"
      ? pending
      : pending.filter((s) => (s.category || "world") === state.newsCategory);
  const filteredByReg =
    !state.newsRegion || state.newsRegion === "global"
      ? filteredByCat
      : filteredByCat.filter((s) => (s.region || "global") === state.newsRegion);
  const q = String(state.newsSearch || "").trim().toLowerCase();
  return filteredByReg.filter((s) => {
    if (state.newsXOnly && !s.isXTrend && !s.xPostUrl) return false;
    if (q) {
      const subjNames = (s.subjects || []).map((p) => p?.name || "").join(" ");
      const hay = `${s.headline || ""} ${s.summary || ""} ${s.sourceName || ""} ${subjNames}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

function renderNewsFeed() {
  renderNewsBadgeAndAlert();
  const container = document.getElementById("newsFeedContainer");
  if (!container) return;

  if (!state.authenticated) {
    container.innerHTML = `
      <div class="empty-box">
        <div><strong>World News Desk is locked.</strong></div>
        <div>Unlock to scan live breaking World, Sports, Entertainment &amp; Politics news and approve Shorts.</div>
        <button type="button" class="pill-btn pill-dark" id="newsUnlockBtn">Unlock</button>
      </div>
    `;
    document.getElementById("newsUnlockBtn")?.addEventListener("click", openAuthModal);
    return;
  }

  if (state.isScanningNews) {
    container.innerHTML = `
      <div class="skeleton-grid">
        <div class="skeleton-card"></div>
        <div class="skeleton-card"></div>
        <div class="skeleton-card"></div>
        <div class="skeleton-card"></div>
      </div>
    `;
    return;
  }

  const filtered = getFilteredPendingNews();

  if (filtered.length === 0) {
    container.innerHTML = `
      <div class="empty-box">
        <div><strong>No trending stories loaded yet for this filter.</strong></div>
        <div>Click <strong>Scan Live News</strong> to pull fresh World, Gen Z, Campus &amp; Regional stories (&lt;36h).</div>
        <button type="button" class="pill-btn pill-dark" id="newsEmptyScanBtn">Scan Live News Now</button>
      </div>
    `;
    document.getElementById("newsEmptyScanBtn")?.addEventListener("click", handleScanLiveNews);
    return;
  }

  const catLabels = {
    world: "World",
    sports: "Sports",
    entertainment: "Entertainment",
    politics: "Politics",
    tech: "Tech & Viral",
    genz: "Gen Z & Hip-Hop",
    campus: "Schools & Campus",
  };
  const regionLabels = {
    global: "",
    us: "USA",
    uk: "UK",
    europe: "Europe",
    africa: "Africa",
    "middle-east": "Middle East",
  };

  container.innerHTML = `<div class="news-grid">${filtered
    .map((s) => {
      const cat = s.category || "world";
      const isPublished = s.status === "PUBLISHED";
      const isApproved = s.status === "APPROVED";
      const isDrafting = Boolean(state.draftingNewsIds[s.id]);
      const hasXVideo = Array.isArray(s.xMediaVideos) && s.xMediaVideos.length > 0;
      const hasVideoRef = Boolean(s.videoRefUrl && String(s.videoRefUrl).trim());
      const hasPhoto = Boolean(s.heroImageUrl || (Array.isArray(s.xMediaPhotos) && s.xMediaPhotos.length > 0) || (Array.isArray(s.subjects) && s.subjects.some((p) => p?.imageUrl)));
      const mediaPillHtml =
        hasXVideo || hasVideoRef
          ? `<span class="news-media-pill ready-video">${hasXVideo ? "🎬 Native X Video" : "🎬 Video Ready"}</span>`
          : hasPhoto
            ? `<span class="news-media-pill ready-photo">🖼️ Photo Ready</span>`
            : `<span class="news-media-pill auto-search">🔍 Auto-Find Video</span>`;

      const subjectsHtml =
        Array.isArray(s.subjects) && s.subjects.length > 0
          ? `<div class="news-people-row">${s.subjects
              .map(
                (p) => `
              <span class="news-person-chip" title="${escapeHtml(p.role || p.name)}">
                ${
                  p.imageUrl
                    ? `<img class="news-person-avatar" src="${escapeHtml(p.imageUrl)}" alt="" />`
                    : `<span class="news-person-avatar">${escapeHtml((p.name || "?").slice(0, 1).toUpperCase())}</span>`
                }
                <span>${escapeHtml(p.name)}</span>
              </span>`
              )
              .join("")}</div>`
          : "";
      const hashHtml =
        Array.isArray(s.hashtags) && s.hashtags.length > 0
          ? `<div class="news-hashtags-row">${s.hashtags
              .slice(0, 8)
              .map((h) => `<span class="news-hash-pill">${escapeHtml(h)}</span>`)
              .join("")}</div>`
          : "";
      const scriptText = (s.beats || []).map((b) => b.text).join("\n");

      return `
      <article class="news-card" data-news-id="${escapeHtml(s.id)}">
        <div class="news-hero-media">
          ${
            s.heroImageUrl
              ? `<img src="${escapeHtml(s.heroImageUrl)}" alt="" loading="lazy" />`
              : `<div class="prop-fallback">${escapeHtml(catLabels[cat] || "BREAKING")}</div>`
          }
          <span class="news-cat-badge news-cat-${escapeHtml(cat)}">${escapeHtml(
            catLabels[cat] || "WORLD"
          )}</span>
        </div>
        <div class="news-body">
          <div class="news-meta-line">
            <span>${
              s.isXTrend
                ? `<strong class="x-trend-badge">𝕏 TRENDING${s.xTrendTopic && s.xTrendTopic !== "Viral on X" ? ` · ${escapeHtml(s.xTrendTopic)}` : ""}</strong>`
                : s.isTrending
                  ? `<strong style="color:#E11D2E; margin-right:6px">TRENDING</strong>`
                  : ""
            }${escapeHtml(
              s.sourceName || "Global News"
            )}${regionLabels[s.region] ? ` · ${escapeHtml(regionLabels[s.region])}` : ""}</span>
            <span>${escapeHtml(
              s.pubDate ? formatRelativeTime(new Date(s.pubDate).toISOString()) : "Breaking"
            )}</span>
          </div>
          ${mediaPillHtml}
          <h3 class="news-headline">${escapeHtml(s.headline)}</h3>
          <p class="news-summary">${escapeHtml(s.summary || "")}</p>
          ${subjectsHtml}
          ${hashHtml}

          <details class="news-edit-details">
            <summary>Edit Viral Title, Script &amp; Hashtags (${(s.beats || []).length} beats)</summary>
            <div class="news-edit-inner">
              <div class="field-wrap">
                <label>Viral Short Title</label>
                <input type="text" class="news-title-in" value="${escapeHtml(s.viralTitle || s.headline)}" />
              </div>
              <div class="field-wrap">
                <label>Addictive Narration Script (one beat per line)</label>
                <textarea class="news-script-in" rows="4">${escapeHtml(scriptText)}</textarea>
              </div>
              <div class="field-wrap">
                <label>Video Reference URL (optional — auto-finds news clip if blank)</label>
                <input type="url" class="news-video-in" value="${escapeHtml(s.videoRefUrl || "")}" placeholder="https://www.youtube.com/watch?v=... or https://x.com/.../status/... (optional)" />
              </div>
              <div class="field-wrap">
                <label>Trending Hashtags</label>
                <input type="text" class="news-tags-in" value="${escapeHtml((s.hashtags || []).join(" "))}" />
              </div>
              <button type="button" class="pill-btn pill-soft news-ai-draft-btn" style="padding:7px 12px; font-size:12px" ${
                isDrafting ? "disabled" : ""
              }>
                ${isDrafting ? "Writing Viral Script…" : "Write Viral Script"}
              </button>
            </div>
          </details>

          <div class="news-actions">
            ${
              isPublished && s.youtubeUrl
                ? `<a class="pill-btn pill-connected" href="${escapeHtml(
                    s.youtubeUrl
                  )}" target="_blank" rel="noopener noreferrer" style="flex:1">Live on YouTube ↗</a>`
                : `<button type="button" class="pill-btn pill-dark news-approve-btn" style="flex:1" ${
                    isApproved ? "disabled" : ""
                  }>${isApproved ? "Publishing…" : "Approve & Publish →"}</button>`
            }
            <button type="button" class="pill-btn pill-soft news-preview-btn" style="padding:9px 11px; font-size:12px">
              Preview
            </button>
            <button type="button" class="pill-btn pill-soft news-dismiss-btn" style="padding:9px 11px; font-size:12px">
              Dismiss
            </button>
          </div>
        </div>
      </article>`;
    })
    .join("")}</div>`;

  container.querySelectorAll(".news-card").forEach((card) => {
    const id = card.dataset.newsId;
    card.querySelector(".news-ai-draft-btn")?.addEventListener("click", () => handleDraftNewsWithAi(id, card));
    card.querySelector(".news-approve-btn")?.addEventListener("click", () => handleApproveNewsStory(id, card));
    card.querySelector(".news-preview-btn")?.addEventListener("click", () => {
      const st = (state.newsStories || []).find((x) => x.id === id);
      if (!st) return;
      const hookText = card.querySelector(".news-title-in")?.value?.trim() || st.hookHeadline || st.headline;
      const scriptLine = card.querySelector(".news-script-in")?.value?.split(/\r?\n/)[0] || st.beats?.[0]?.text || st.summary;
      openShortPreviewModal({
        tagLabel: (catLabels[st.category] || "NEWS").toUpperCase(),
        headline: hookText,
        heroImageUrl: st.heroImageUrl || st.subjects?.[0]?.imageUrl || "",
        speakerName: st.subjects?.[0]?.name || "",
        speakerRole: st.subjects?.[0]?.role || st.sourceName || "",
        captionSample: scriptLine,
      });
    });
    card.querySelector(".news-dismiss-btn")?.addEventListener("click", () => handleDismissNewsStory(id));
  });
}

async function handleImportXPost() {
  if (!requireAuth()) return;
  const input = document.getElementById("xPostUrlInput");
  const btn = document.getElementById("xPostImportBtn");
  const hint = document.getElementById("xPostImportHint");
  const rawUrl = String(input?.value || "").trim();
  if (!rawUrl) {
    showToast("Paste a public X (x.com / twitter.com) status URL first.", "error");
    return;
  }
  if (!/^https?:\/\/(?:www\.|mobile\.)?(?:x\.com|twitter\.com|fxtwitter\.com|vxtwitter\.com)\/[A-Za-z0-9_]+\/status\/\d+/i.test(rawUrl)) {
    showToast("Invalid X post URL. Expected https://x.com/<user>/status/<id>", "error");
    return;
  }

  if (btn) btn.disabled = true;
  if (hint) hint.textContent = "Importing X post, text & media…";
  try {
    const res = await fetch(
      `/api/x-inspect?url=${encodeURIComponent(rawUrl)}&region=${encodeURIComponent(
        state.newsRegion || "global"
      )}&style=${encodeURIComponent(state.newsStyle || "tabloid-brief")}`,
      { credentials: "same-origin" }
    );
    const data = await res.json();
    if (!res.ok || !data?.story) {
      throw new Error(data?.error || `HTTP ${res.status}`);
    }

    const st = data.story;
    state.newsStories = [st, ...(state.newsStories || []).filter((s) => s.id !== st.id)];
    state.newsHistory = (state.newsHistory || []).filter((h) => h?.id !== st.id);

    // Ensure card is immediately visible regardless of previous category chip filter
    if (state.newsCategory && state.newsCategory !== "all" && state.newsCategory !== st.category) {
      state.newsCategory = "all";
      document
        .querySelectorAll("#newsCategoryChips [data-newscat]")
        .forEach((chip) => chip.classList.toggle("selected", chip.dataset.newscat === "all"));
    }

    await saveNewsDbToRepo(state.newsStories, `chore(news): import X post @${data.post?.screenName || "x"} [skip ci]`);
    renderNewsFeed();

    if (input) input.value = "";
    const mediaNote =
      data.post?.videoCount > 0
        ? `${data.post.videoCount} video + ${data.post.photoCount || 0} photo(s)`
        : data.post?.photoCount > 0
          ? `${data.post.photoCount} photo(s)`
          : "text/portrait ready";
    if (hint) hint.textContent = `Imported @${data.post?.screenName || "x"} (${mediaNote}) via ${data.post?.provider || "public X"}.`;
    showToast(`Imported @${data.post?.screenName || "X"}'s post (${mediaNote}) — ready to Approve & Publish!`, "success");
  } catch (err) {
    if (hint) hint.textContent = err?.message || "Could not import X post.";
    showToast(`X import failed: ${err?.message || "Error"}`, "error");
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function handleScanLiveNews() {
  if (!requireAuth()) return;
  state.isScanningNews = true;
  renderNewsFeed();
  try {
    const res = await fetch(
      `/api/news?category=${encodeURIComponent(state.newsCategory || "all")}&region=${encodeURIComponent(
        state.newsRegion || "global"
      )}&style=${encodeURIComponent(state.newsStyle || "tabloid-brief")}`,
      {
        credentials: "same-origin",
      }
    );
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
    const incoming = Array.isArray(data.stories) ? data.stories : [];
    const byId = new Map((state.newsStories || []).map((s) => [s.id, s]));
    const historyIds = new Set((state.newsHistory || []).map((h) => h.id));
    const knownHeadlines = [
      ...(state.newsStories || []).map((s) => s.headline),
      ...(state.newsHistory || []).map((h) => h.headline),
    ].filter(Boolean);
    let addedCount = 0;
    let updatedCount = 0;
    for (const st of incoming) {
      if (!st?.id || historyIds.has(st.id)) continue;
      const existing = byId.get(st.id);
      if (existing) {
        if (String(existing.status || "PENDING").toUpperCase() === "PENDING") {
          const changed =
            (st.category && st.category !== existing.category) ||
            (st.region && st.region !== existing.region) ||
            Boolean(st.isTrending) !== Boolean(existing.isTrending) ||
            Boolean(st.isXTrend) !== Boolean(existing.isXTrend) ||
            (st.pubDate && st.pubDate !== existing.pubDate);
          if (changed) {
            byId.set(st.id, {
              ...existing,
              category: st.category || existing.category,
              region: st.region || existing.region,
              isTrending: Boolean(st.isTrending),
              isXTrend: Boolean(st.isXTrend),
              xTrendTopic: st.xTrendTopic || existing.xTrendTopic || "",
              pubDate: st.pubDate || existing.pubDate,
            });
            updatedCount++;
          }
        }
        continue;
      }
      if (knownHeadlines.some((prev) => isSimilarNewsHeadline(prev, st.headline))) continue;
      byId.set(st.id, st);
      knownHeadlines.push(st.headline);
      addedCount++;
    }
    state.newsStories = Array.from(byId.values());
    if (addedCount > 0 || updatedCount > 0) {
      await saveNewsDbToRepo(
        state.newsStories,
        `chore(news): add ${addedCount} & refresh ${updatedCount} verified stories [skip ci]`
      ).catch(() => {});
    }
    const regionLabelMap = {
      global: "Worldwide",
      us: "USA",
      uk: "UK",
      europe: "Europe",
      africa: "Africa",
      "middle-east": "Middle East",
    };
    const catLabelMap = {
      all: "All Breaking",
      world: "World",
      sports: "Sports",
      entertainment: "Entertainment",
      politics: "Politics",
      tech: "Tech & Viral",
      genz: "Gen Z & Hip-Hop",
      campus: "Schools & Campus",
    };
    const regName = regionLabelMap[state.newsRegion || "global"] || "Worldwide";
    const catName = catLabelMap[state.newsCategory || "all"] || "Breaking";
    showToast(
      incoming.length > 0
        ? `Loaded ${incoming.length} verified ${regName} • ${catName} stories (${addedCount} new).`
        : `No new verified ${regName} • ${catName} headlines right now.`,
      "success"
    );
  } catch (err) {
    showToast(`News scan failed: ${err.message}`, "error");
  } finally {
    state.isScanningNews = false;
    renderNewsFeed();
  }
}

async function handleDraftNewsWithAi(storyId, card) {
  if (!requireAuth()) return;
  const idx = (state.newsStories || []).findIndex((s) => s.id === storyId);
  if (idx < 0) return;
  state.draftingNewsIds[storyId] = true;
  renderNewsFeed();
  try {
    const res = await fetch("/api/news", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({
        story: state.newsStories[idx],
        newsStyle: state.newsStyle || "tabloid-brief",
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
    if (data.story) {
      state.newsStories[idx] = { ...state.newsStories[idx], ...data.story };
      showToast(`AI rewrote viral script (${data.story.provider || "ready"})!`, "success");
    }
  } catch (err) {
    showToast(`AI script error: ${err.message}`, "error");
  } finally {
    delete state.draftingNewsIds[storyId];
    renderNewsFeed();
  }
}

async function handleApproveNewsStory(storyId, card) {
  if (!requireAuth()) return;
  const idx = (state.newsStories || []).findIndex((s) => s.id === storyId);
  if (idx < 0) return;
  const btn = card?.querySelector(".news-approve-btn");
  if (btn) btn.disabled = true;

  let removedStory = null;
  try {
    const current = { ...state.newsStories[idx] };
    const editedTitle = card?.querySelector(".news-title-in")?.value?.trim();
    const editedScript = card?.querySelector(".news-script-in")?.value?.trim();
    const editedVideoRef = card?.querySelector(".news-video-in")?.value?.trim();
    const editedTagsRaw = card?.querySelector(".news-tags-in")?.value?.trim();

    if (editedTitle) current.viralTitle = editedTitle;
    if (editedVideoRef !== undefined) current.videoRefUrl = editedVideoRef;
    if (editedTagsRaw) {
      current.hashtags = editedTagsRaw
        .split(/\s+/)
        .map((t) => (t.startsWith("#") ? t : `#${t}`))
        .filter((t) => t.length > 1)
        .slice(0, 14);
      current.youtubeTags = current.hashtags.map((h) => h.replace(/^#/, ""));
      current.youtubeDescription = `${current.headline}\n\n${current.summary || ""}\n\n${current.hashtags.join(" ")}`;
    }
    if (editedScript) {
      const lines = editedScript.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      if (lines.length > 0) {
        current.beats = lines.map((line, bIdx) => ({
          ...(current.beats?.[bIdx] || {}),
          id: `beat-${bIdx + 1}`,
          text: line,
          subjects:
            current.beats?.[bIdx]?.subjects ||
            (current.subjects?.length ? [current.subjects[bIdx % current.subjects.length]] : []),
          motion: current.beats?.[bIdx]?.motion || "zoom-in",
          transition: bIdx === lines.length - 1 ? "none" : current.beats?.[bIdx]?.transition || "slide",
          sfx: current.beats?.[bIdx]?.sfx || (bIdx === 0 ? "boom" : "whoosh"),
        }));
      }
    }

    current.status = "APPROVED";
    current.updatedAt = new Date().toISOString();
    removedStory = current;
    const repoStoriesPayload = (state.newsStories || []).map((s) => (s.id === storyId ? current : s));
    state.newsStories = (state.newsStories || []).filter((s) => s.id !== storyId);
    renderNewsFeed();

    await saveNewsDbToRepo(repoStoriesPayload, `chore(news): approve ${current.id} [skip ci]`);
    const privacyChoice = String(state.newsPrivacy || "").trim();
    const ok = await triggerWorkflow({
      action: "publish-news",
      news_id: current.id,
      news_category: current.category || "world",
      news_region: current.region || state.newsRegion || "global",
      news_style: state.newsStyle || "tabloid-brief",
      ...(privacyChoice === "unlisted" || privacyChoice === "public" ? { privacy_status: privacyChoice } : {}),
    });

    if (!ok) {
      current.status = "PENDING";
      state.newsStories = [current, ...(state.newsStories || []).filter((s) => s.id !== current.id)];
      renderNewsFeed();
      if (btn) btn.disabled = false;
      return;
    }

    if (ok) {
      addActiveTrack({
        id: `trk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        action: "publish-news",
        newsId: current.id,
        format: "news",
        title: `News · ${current.headline.slice(0, 52)}`,
        streamerName: current.sourceName || "World News",
        proposalId: "",
        dispatchedAtMs: Date.now(),
        matchedRunId: null,
        status: "dispatching",
        youtubeUrl: "",
        completedAtMs: null,
      });
      renderTracker();
      updateLiveClocks();
      showToast(
        `Producing "${current.headline.slice(0, 42)}…" — keep reviewing below!`,
        "success",
        { actionLabel: "View Status", onAction: () => navigateTo("tracker"), durationMs: 5000 }
      );
      setTimeout(refreshAll, 2500);
    }
  } catch (err) {
    if (removedStory) {
      removedStory.status = "PENDING";
      state.newsStories = [
        removedStory,
        ...(state.newsStories || []).filter((s) => s.id !== removedStory.id),
      ];
      renderNewsFeed();
    }
    showToast(`Failed to publish news: ${err.message}`, "error");
    if (btn) btn.disabled = false;
  }
}

async function handleDismissNewsStory(storyId) {
  if (!requireAuth()) return;
  const target = (state.newsStories || []).find((s) => s.id === storyId);
  if (!target) return;
  const origIdx = (state.newsStories || []).findIndex((s) => s.id === storyId);
  if (state.pendingDismissTimers[storyId]) {
    clearTimeout(state.pendingDismissTimers[storyId]);
    delete state.pendingDismissTimers[storyId];
  }

  state.newsStories = (state.newsStories || []).filter((s) => s.id !== storyId);
  const histEntry = {
    id: target.id,
    headline: target.headline,
    category: target.category || "world",
    status: "DISMISSED",
    youtubeUrl: "",
    finishedAt: new Date().toISOString(),
  };
  state.newsHistory = [
    histEntry,
    ...(state.newsHistory || []).filter((h) => h?.id && h.id !== storyId),
  ].slice(0, 500);
  renderNewsFeed();

  const timer = setTimeout(async () => {
    delete state.pendingDismissTimers[storyId];
    try {
      await saveNewsDbToRepo(
        state.newsStories,
        `chore(news): dismiss ${storyId} [skip ci]`,
        state.newsHistory
      );
    } catch (err) {
      showToast(`Dismiss sync notice: ${err.message}`, "error");
    }
  }, 5000);
  state.pendingDismissTimers[storyId] = timer;

  showToast("Story dismissed.", "info", {
    durationMs: 5000,
    actionLabel: "Undo",
    onAction: () => {
      clearTimeout(state.pendingDismissTimers[storyId]);
      delete state.pendingDismissTimers[storyId];
      state.newsHistory = (state.newsHistory || []).filter((h) => h?.id !== storyId);
      const restored = [...(state.newsStories || []).filter((s) => s.id !== storyId)];
      restored.splice(Math.max(0, origIdx), 0, target);
      state.newsStories = restored;
      renderNewsFeed();
      showToast("Story restored.", "success", { durationMs: 2200 });
    },
  });
}

async function handleRunNewsAutopilot(e) {
  if (!requireAuth()) return;
  const btn = e?.currentTarget;
  if (btn) btn.disabled = true;
  try {
    const selectedStyle = state.newsStyle || "tabloid-brief";
    const ok = await triggerWorkflow({
      action: "autopilot-news",
      news_category: state.newsCategory || "all",
      news_region: state.newsRegion || "global",
      news_style: selectedStyle,
    });
    if (ok) {
      addActiveTrack({
        id: `trk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        action: "autopilot-news",
        format: "news",
        title: `News Autopilot (${selectedStyle})`,
        streamerName: (state.newsCategory || "all").toUpperCase(),
        proposalId: "",
        dispatchedAtMs: Date.now(),
        matchedRunId: null,
        status: "dispatching",
        youtubeUrl: "",
        completedAtMs: null,
      });
      navigateTo("tracker");
      renderTracker();
      updateLiveClocks();
      showToast("Hands-free News Autopilot dispatched!", "success");
      setTimeout(refreshAll, 2500);
    }
  } catch (err) {
    showToast(`Autopilot launch failed: ${err.message}`, "error");
  } finally {
    if (btn) btn.disabled = false;
  }
}

function bindEvents() {
  document.getElementById("themeToggleBtn")?.addEventListener("click", () => {
    applyTheme(getCurrentTheme() === "dark" ? "light" : "dark", true);
  });

  document.querySelectorAll("[data-nav]").forEach((el) => {
    el.addEventListener("click", () => navigateTo(el.dataset.nav));
  });

  document.getElementById("connectBtn").addEventListener("click", openAuthModal);
  document.getElementById("closeAuthLockedBtn").addEventListener("click", closeAuthModal);
  document.getElementById("closeAuthUnlockedBtn").addEventListener("click", closeAuthModal);
  document.getElementById("unlockForm").addEventListener("submit", handleUnlockSubmit);
  document.getElementById("signOutBtn").addEventListener("click", handleSignOut);

  document.getElementById("refreshBtn").addEventListener("click", () => {
    refreshAll();
    showToast("Refreshed.", "info");
  });

  document.querySelectorAll(".cat-card").forEach((card) => {
    card.addEventListener("click", () => {
      document.querySelectorAll(".cat-card").forEach((c) => c.classList.remove("selected"));
      card.classList.add("selected");
      state.selectedFormat = card.dataset.format || "auto";
      if (state.selectedFormat !== "comparison" && state.selectedStreamers.length > 1) {
        state.selectedStreamers = state.selectedStreamers.slice(0, 1);
      }
      renderStreamerPicker();
      renderRankingTopicPicker();
    });
  });

  const customRankingInput = document.getElementById("customRankingTopicInput");
  if (customRankingInput) {
    customRankingInput.addEventListener("input", () => {
      state.customRankingTopic = customRankingInput.value;
      renderRankingTopicPicker();
    });
  }

  const customStreamerInput = document.getElementById("customStreamerInput");
  if (customStreamerInput) {
    customStreamerInput.addEventListener("input", () => {
      state.customStreamer = customStreamerInput.value;
      if (state.customStreamer.trim()) {
        state.selectedStreamers = [];
      }
      renderStreamerPicker();
    });
  }

function extractYouTubeVideoId(rawUrl) {
  const s = String(rawUrl || "").trim();
  if (!s) return "";
  try {
    const u = new URL(s.startsWith("http") ? s : `https://${s}`);
    const host = u.hostname.replace(/^www\./, "").toLowerCase();
    if (host === "youtu.be") {
      const seg = u.pathname.split("/").filter(Boolean)[0] || "";
      return /^[a-zA-Z0-9_-]{11}$/.test(seg) ? seg : "";
    }
    if (host.endsWith("youtube.com")) {
      const v = u.searchParams.get("v");
      if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return v;
      const parts = u.pathname.split("/").filter(Boolean);
      if (["shorts", "live", "embed", "v"].includes(parts[0]) && /^[a-zA-Z0-9_-]{11}$/.test(parts[1] || "")) {
        return parts[1];
      }
    }
  } catch {
    return "";
  }
  return "";
}

const ytPreviewTokens = {};

function resolveCreateClipCount() {
  const raw = String(state.createClipCount || "auto").trim().toLowerCase();
  if (raw === "auto") {
    const rec = Number(state.youtubeInspectMeta?.recommendedParts || 0);
    return rec >= 1 && rec <= 6 ? String(rec) : "auto";
  }
  const n = Math.max(1, Math.min(6, Math.round(Number(raw) || 1)));
  return String(n);
}

function updateAutoClipCountChipLabel(recommendedParts = 0) {
  const chip = document.getElementById("autoClipCountChip");
  if (!chip) return;
  const n = Number(recommendedParts || 0);
  chip.textContent =
    n >= 1 && n <= 6 ? `Auto · ${n} Part${n > 1 ? "s" : ""}` : "Auto · AI Pick";
}

async function loadYouTubeUrlPreview(rawUrl, cardId = "youtubePreviewCard") {
  const card = document.getElementById(cardId);
  if (!card) return;
  const trimmed = String(rawUrl || "").trim();
  if (!trimmed) {
    card.classList.add("hidden");
    card.innerHTML = "";
    if (cardId === "youtubePreviewCard") {
      state.youtubeInspectMeta = null;
      updateAutoClipCountChipLabel(0);
    }
    return;
  }

  const videoId = extractYouTubeVideoId(trimmed);
  if (!videoId) {
    card.classList.remove("hidden");
    card.innerHTML = `<div class="yt-preview-meta"><div class="yt-preview-sub">Paste a valid YouTube video, movie, Shorts, or live link (youtube.com or youtu.be)</div></div>`;
    if (cardId === "youtubePreviewCard") {
      state.youtubeInspectMeta = null;
      updateAutoClipCountChipLabel(0);
    }
    return;
  }

  const token = (ytPreviewTokens[cardId] = (ytPreviewTokens[cardId] || 0) + 1);
  const watchUrl = `https://www.youtube.com/watch?v=${videoId}`;
  const thumbUrl = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

  card.classList.remove("hidden");
  card.innerHTML = `
    <img class="yt-preview-thumb" src="${thumbUrl}" alt="" />
    <div class="yt-preview-meta">
      <div class="yt-preview-title">
        Scanning video &amp; runtime… <span class="typing-dots" style="margin-left:6px"><span></span><span></span><span></span></span>
      </div>
      <div class="yt-preview-sub">
        <span class="yt-preview-badge">Inspecting</span>
        <a href="${watchUrl}" target="_blank" rel="noopener noreferrer">Open ↗</a>
      </div>
    </div>
  `;

  try {
    let inspectData = null;
    if (cardId === "youtubePreviewCard" && state.authenticated) {
      try {
        const apiRes = await fetch(
          `/api/youtube-inspect?url=${encodeURIComponent(watchUrl)}`,
          { credentials: "same-origin", cache: "no-store" }
        );
        if (apiRes.ok) {
          inspectData = await apiRes.json();
        }
      } catch {
        // Fallback to oembed below
      }
    }

    if (token !== ytPreviewTokens[cardId]) return;

    if (!inspectData) {
      const res = await fetch(
        `https://www.youtube.com/oembed?url=${encodeURIComponent(watchUrl)}&format=json`
      );
      if (token !== ytPreviewTokens[cardId]) return;
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const oe = await res.json();
      if (token !== ytPreviewTokens[cardId]) return;
      const isMovieTitle =
        /\b(full\s+movie|nollywood|african\s+movie|yoruba\s+movie|ghana(?:ian)?\s+movie|cinema|feature\s+film|documentary|full\s+film)\b/i.test(
          String(oe.title || "")
        );
      inspectData = {
        videoId,
        watchUrl,
        title: oe.title || "YouTube Video",
        channelName: oe.author_name || "YouTube",
        thumbnailUrl: oe.thumbnail_url || thumbUrl,
        durationSec: 0,
        durationLabel: "",
        isMovieOrLongForm: isMovieTitle,
        recommendedParts: isMovieTitle ? 5 : 3,
        recommendationText: isMovieTitle
          ? "🎬 Full Movie detected · AI recommends clipping into 5 interesting parts with Watch Full Movie popup"
          : "✨ AI can find and clip multiple interesting moments with source credit popup",
      };
    }

    if (token !== ytPreviewTokens[cardId]) return;

    if (cardId === "youtubePreviewCard") {
      state.youtubeInspectMeta = inspectData;
      updateAutoClipCountChipLabel(inspectData.recommendedParts);
      if (
        inspectData.isMovieOrLongForm &&
        !state.customRankingTopic.trim() &&
        state.selectedRankingTopic === "No Gaming"
      ) {
        state.selectedRankingTopic = "Movie Scenes";
        renderRankingTopicPicker();
      }
    }

    const authorLine = inspectData.durationLabel
      ? `${inspectData.channelName || "YouTube"} · ${inspectData.durationLabel}`
      : inspectData.channelName || "YouTube";

    card.innerHTML = `
      <img class="yt-preview-thumb" src="${escapeHtml(inspectData.thumbnailUrl || thumbUrl)}" alt="" />
      <div class="yt-preview-meta">
        <div class="yt-preview-title" id="ytPreviewTitle">${escapeHtml(inspectData.title || "YouTube Video")}</div>
        <div class="yt-preview-sub" id="ytPreviewAuthor">
          <span class="yt-preview-badge">${cardId === "cartoonYoutubePreviewCard" ? "Ready for Cartoon" : "Ready to clip"}</span>
          <span>${escapeHtml(authorLine)}</span>
          <a href="${watchUrl}" target="_blank" rel="noopener noreferrer">Watch ↗</a>
        </div>
        ${
          cardId === "youtubePreviewCard" && inspectData.recommendationText
            ? `<div id="ytInspectRecommendation" class="yt-preview-rec">${escapeHtml(inspectData.recommendationText)}</div>`
            : ""
        }
      </div>
    `;
  } catch {
    if (token !== ytPreviewTokens[cardId]) return;
    card.innerHTML = `
      <img class="yt-preview-thumb" src="${thumbUrl}" alt="" />
      <div class="yt-preview-meta">
        <div class="yt-preview-title">YouTube Video (${escapeHtml(videoId)})</div>
        <div class="yt-preview-sub">
          <span class="yt-preview-badge">Link loaded</span>
          <a href="${watchUrl}" target="_blank" rel="noopener noreferrer">Watch ↗</a>
        </div>
      </div>
    `;
  }
}

  const youtubeUrlInput = document.getElementById("youtubeUrlInput");
  if (youtubeUrlInput) {
    let previewDebounce = null;
    const schedulePreview = (delayMs) => {
      state.youtubeUrl = youtubeUrlInput.value;
      clearTimeout(previewDebounce);
      previewDebounce = setTimeout(
        () => loadYouTubeUrlPreview(state.youtubeUrl, "youtubePreviewCard"),
        delayMs
      );
    };
    youtubeUrlInput.addEventListener("input", () => schedulePreview(220));
    youtubeUrlInput.addEventListener("paste", () => schedulePreview(20));
  }

  const cartoonYtInput = document.getElementById("cartoonYoutubeUrlInput");
  if (cartoonYtInput) {
    let cartoonPreviewDebounce = null;
    const scheduleCartoonPreview = (delayMs) => {
      state.cartoonYoutubeUrl = cartoonYtInput.value;
      clearTimeout(cartoonPreviewDebounce);
      cartoonPreviewDebounce = setTimeout(
        () => loadYouTubeUrlPreview(state.cartoonYoutubeUrl, "cartoonYoutubePreviewCard"),
        delayMs
      );
    };
    cartoonYtInput.addEventListener("input", () => scheduleCartoonPreview(220));
    cartoonYtInput.addEventListener("paste", () => scheduleCartoonPreview(20));
  }

  document.getElementById("cartoonCustomStreamerInput")?.addEventListener("input", (e) => {
    state.cartoonCustomStreamer = e.target.value;
    if (state.cartoonCustomStreamer.trim()) state.cartoonSelectedStreamer = "";
    renderCartoonStudio();
  });

  document.getElementById("cartoonCustomTopicInput")?.addEventListener("input", (e) => {
    state.cartoonCustomTopic = e.target.value;
    renderCartoonStudio();
  });

  document.getElementById("cartoonCustomCharInput")?.addEventListener("input", (e) => {
    state.cartoonCustomChar = e.target.value;
  });

  document.getElementById("cartoonCustomBgInput")?.addEventListener("input", (e) => {
    state.cartoonCustomBg = e.target.value;
  });

  document.querySelectorAll("#createClipCountChips .streamer-chip").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("#createClipCountChips .streamer-chip").forEach((b) => b.classList.remove("selected"));
      btn.classList.add("selected");
      state.createClipCount = btn.dataset.clipcount || "1";
    });
  });

  document.querySelectorAll("#cartoonClipCountChips .streamer-chip").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("#cartoonClipCountChips .streamer-chip").forEach((b) => b.classList.remove("selected"));
      btn.classList.add("selected");
      state.cartoonClipCount = btn.dataset.cclipcount || "1";
    });
  });

  function applySourceTabVisibility() {
    const createScoutPane = document.getElementById("createScoutPane");
    const createLinkPane = document.getElementById("createLinkPane");
    if (createScoutPane && createLinkPane) {
      createScoutPane.classList.toggle("hidden", state.createSourceMode !== "scout");
      createLinkPane.classList.toggle("hidden", state.createSourceMode !== "link");
    }
    const cartoonLinkPane = document.getElementById("cartoonLinkPane");
    const cartoonScoutPane = document.getElementById("cartoonScoutPane");
    if (cartoonLinkPane && cartoonScoutPane) {
      cartoonLinkPane.classList.toggle("hidden", state.cartoonSourceMode !== "link");
      cartoonScoutPane.classList.toggle("hidden", state.cartoonSourceMode !== "scout");
    }
  }

  document.querySelectorAll("#createSourceTabs .source-tab").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("#createSourceTabs .source-tab").forEach((b) => b.classList.remove("selected"));
      btn.classList.add("selected");
      state.createSourceMode = btn.dataset.src === "link" ? "link" : "scout";
      applySourceTabVisibility();
    });
  });

  document.querySelectorAll("#cartoonSourceTabs .source-tab").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("#cartoonSourceTabs .source-tab").forEach((b) => b.classList.remove("selected"));
      btn.classList.add("selected");
      state.cartoonSourceMode = btn.dataset.csrc === "scout" ? "scout" : "link";
      applySourceTabVisibility();
    });
  });
  applySourceTabVisibility();

  document.getElementById("createSeamlessLoopChk")?.addEventListener("change", (e) => {
    state.seamlessLoop = Boolean(e.target.checked);
  });

  document.getElementById("cartoonSeamlessLoopChk")?.addEventListener("change", (e) => {
    state.cartoonSeamlessLoop = Boolean(e.target.checked);
  });

  async function launchCartoonWorkflow(actionType, triggerBtn) {
    const isLinkMode = state.cartoonSourceMode === "link";
    const youtubeUrl = isLinkMode ? state.cartoonYoutubeUrl.trim() : "";
    const streamerInput = isLinkMode ? "" : getCartoonStreamerInput();
    if (isLinkMode && !youtubeUrl) {
      showToast("Paste a YouTube video or Shorts URL first (or switch to Scout a Streamer).", "error");
      return;
    }

    if (triggerBtn) triggerBtn.disabled = true;
    const cartoonCfg = getCartoonConfigPayload();
    const cartoonTopic = getSelectedCartoonTopic();
    const styleMeta = CARTOON_STYLES.find((s) => s.id === cartoonCfg.style);
    const parsedCartoonCount = Math.max(1, Math.min(6, Math.round(Number(state.cartoonClipCount) || 1)));
    const clipCount = isLinkMode ? String(parsedCartoonCount) : "1";

    try {
      const ok = await triggerWorkflow({
        action: actionType,
        format: "cartoon",
        max_posts: clipCount,
        streamer: streamerInput,
        youtube_url: youtubeUrl,
        ranking_topic: cartoonTopic,
        seamless_loop: state.cartoonSeamlessLoop ? "true" : "false",
        cartoon_config: JSON.stringify(cartoonCfg),
      });
      if (ok) {
        addActiveTrack({
          id: `trk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          action: actionType,
          format: "cartoon",
          title: youtubeUrl
            ? `2D Cartoon (${styleMeta?.label || "TV Caricature"}) · YouTube Link`
            : `2D Cartoon (${styleMeta?.label || "TV Caricature"})`,
          streamerName: youtubeUrl ? "YouTube Link" : streamerInput || "Streamer Clip",
          proposalId: "",
          dispatchedAtMs: Date.now(),
          matchedRunId: null,
          status: "dispatching",
          youtubeUrl: "",
          completedAtMs: null,
        });
        navigateTo("tracker");
        renderTracker();
        updateLiveClocks();
        showToast(
          actionType === "propose"
            ? "Finding funniest moment & queuing 2D Cartoon…"
            : "Creating & publishing 2D Cartoon Short…",
          "success"
        );
        setTimeout(refreshAll, 2500);
      }
    } catch (err) {
      showToast(`Failed: ${err.message}`, "error");
    } finally {
      if (triggerBtn) triggerBtn.disabled = false;
    }
  }

  document.getElementById("cartoonQueueBtn")?.addEventListener("click", (e) => {
    launchCartoonWorkflow("propose", e.currentTarget);
  });

  document.getElementById("cartoonPublishBtn")?.addEventListener("click", (e) => {
    launchCartoonWorkflow("live", e.currentTarget);
  });

  document.getElementById("scoutProposeBtn").addEventListener("click", async () => {
    const isLinkMode = state.createSourceMode === "link";
    const youtubeUrl = isLinkMode ? state.youtubeUrl.trim() : "";
    const streamerInput = isLinkMode ? "" : getSelectedStreamerInput();
    if (isLinkMode && !youtubeUrl) {
      showToast("Paste a YouTube video or Shorts URL first (or switch to Scout a Streamer).", "error");
      return;
    }

    const btn = document.getElementById("scoutProposeBtn");
    btn.disabled = true;
    const rankingTopic = getSelectedRankingTopic();
    const clipCount = isLinkMode ? resolveCreateClipCount() : "1";
    const resolvedFmt = youtubeUrl && state.selectedFormat !== "ranking" ? "clip" : state.selectedFormat;
    try {
      const ok = await triggerWorkflow({
        action: "propose",
        format: resolvedFmt,
        max_posts: clipCount,
        streamer: streamerInput,
        youtube_url: youtubeUrl,
        ranking_topic: rankingTopic,
        seamless_loop: state.seamlessLoop ? "true" : "false",
      });
      if (ok) {
        addActiveTrack({
          id: `trk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          action: "propose",
          format: resolvedFmt,
          title:
            state.selectedFormat === "ranking"
              ? `Building Top 3 Ranking${rankingTopic ? ` (${rankingTopic})` : ""}`
              : youtubeUrl
                ? "Clipping YouTube Video"
                : `Finding ${state.selectedFormat.toUpperCase()} Clips`,
          streamerName: youtubeUrl ? "YouTube Link" : streamerInput || "Twitch & News",
          proposalId: "",
          dispatchedAtMs: Date.now(),
          matchedRunId: null,
          status: "dispatching",
          youtubeUrl: "",
          completedAtMs: null,
        });
        navigateTo("tracker");
        renderTracker();
        updateLiveClocks();
        showToast("Scouting started — you can queue more videos anytime.", "success");
        setTimeout(refreshAll, 2500);
      }
    } catch (err) {
      showToast(`Failed: ${err.message}`, "error");
    } finally {
      btn.disabled = false;
    }
  });

  document.getElementById("quickPublishBtn").addEventListener("click", async () => {
    const isLinkMode = state.createSourceMode === "link";
    const youtubeUrl = isLinkMode ? state.youtubeUrl.trim() : "";
    const streamerInput = isLinkMode ? "" : getSelectedStreamerInput();
    if (isLinkMode && !youtubeUrl) {
      showToast("Paste a YouTube video or Shorts URL first (or switch to Scout a Streamer).", "error");
      return;
    }

    const btn = document.getElementById("quickPublishBtn");
    const rankingTopic = getSelectedRankingTopic();
    const clipCount = isLinkMode ? resolveCreateClipCount() : "1";
    const resolvedFmt = youtubeUrl && state.selectedFormat !== "ranking" ? "clip" : state.selectedFormat;
    let editStyle = document.getElementById("createEditStyleSelect")?.value || "ask";
    if (resolvedFmt !== "cartoon" && editStyle === "ask") {
      const picked = await promptEditStyleModal({
        title: youtubeUrl ? "YouTube Link Short" : streamerInput || "Live Short",
        selectId: "createEditStyleSelect",
      });
      if (!picked) return;
      editStyle = picked;
    }
    const thumbMode = document.getElementById("createThumbModeSelect")?.value || "video-frame";
    btn.disabled = true;
    try {
      const ok = await triggerWorkflow({
        action: "live",
        format: resolvedFmt,
        max_posts: clipCount,
        streamer: streamerInput,
        youtube_url: youtubeUrl,
        ranking_topic: rankingTopic,
        seamless_loop: state.seamlessLoop ? "true" : "false",
        override_thumb_style: thumbMode === "generated" ? "generated" : "video-frame",
        ...(resolvedFmt !== "cartoon" && editStyle !== "original"
          ? { cartoon_config: JSON.stringify({ editStyle }) }
          : {}),
      });
      if (ok) {
        addActiveTrack({
          id: `trk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          action: "live",
          format: resolvedFmt,
          title:
            state.selectedFormat === "ranking"
              ? `Direct Publish Ranking${rankingTopic ? ` (${rankingTopic})` : ""}`
              : youtubeUrl
                ? "Direct Publish (YouTube Link)"
                : `Direct Publish (${state.selectedFormat.toUpperCase()})`,
          streamerName: youtubeUrl ? "YouTube Link" : streamerInput || "@qabid1",
          proposalId: "",
          dispatchedAtMs: Date.now(),
          matchedRunId: null,
          status: "dispatching",
          youtubeUrl: "",
          completedAtMs: null,
        });
        navigateTo("tracker");
        renderTracker();
        updateLiveClocks();
        showToast("Publish started — you can start another video anytime.", "success");
        setTimeout(refreshAll, 2500);
      }
    } catch (err) {
      showToast(`Failed: ${err.message}`, "error");
    } finally {
      btn.disabled = false;
    }
  });

async function handleFullReset(triggerBtn) {
  const originalLabel = triggerBtn ? triggerBtn.textContent : "";
  if (triggerBtn) {
    triggerBtn.disabled = true;
    triggerBtn.textContent = "Resetting…";
  }

  try {
    saveActiveTracks([]);
    state.selectedFormat = "auto";
    state.selectedRankingTopic = "No Gaming";
    state.customRankingTopic = "";
    state.selectedStreamers = [];
    state.customStreamer = "";
    state.youtubeUrl = "";
    state.youtubeInspectMeta = null;
    state.createClipCount = "auto";
    updateAutoClipCountChipLabel(0);
    document.querySelectorAll("#createClipCountChips .streamer-chip").forEach((b) => {
      b.classList.toggle("selected", b.dataset.clipcount === "auto");
    });
    state.cartoonYoutubeUrl = "";
    state.cartoonSelectedStreamer = "";
    state.cartoonCustomStreamer = "";
    state.cartoonTopic = "No Gaming";
    state.cartoonCustomTopic = "";
    state.proposalCartoonOverrides = {};
    const customRankInput = document.getElementById("customRankingTopicInput");
    if (customRankInput) customRankInput.value = "";
    const customInput = document.getElementById("customStreamerInput");
    if (customInput) customInput.value = "";
    const ytInput = document.getElementById("youtubeUrlInput");
    if (ytInput) ytInput.value = "";
    const ytPreview = document.getElementById("youtubePreviewCard");
    if (ytPreview) {
      ytPreview.classList.add("hidden");
      ytPreview.innerHTML = "";
    }
    const cYtInput = document.getElementById("cartoonYoutubeUrlInput");
    if (cYtInput) cYtInput.value = "";
    const cYtPreview = document.getElementById("cartoonYoutubePreviewCard");
    if (cYtPreview) {
      cYtPreview.classList.add("hidden");
      cYtPreview.innerHTML = "";
    }
    const cCustomStr = document.getElementById("cartoonCustomStreamerInput");
    if (cCustomStr) cCustomStr.value = "";
    const cCustomTopic = document.getElementById("cartoonCustomTopicInput");
    if (cCustomTopic) cCustomTopic.value = "";
    document.querySelectorAll(".cat-card").forEach((c) => {
      c.classList.toggle("selected", c.dataset.format === "auto");
    });

    if (state.authenticated) {
      const [latestProposals, latestProcessed] = await Promise.all([
        readRepoFile("_queue/proposals.json").catch(() => null),
        readRepoFile("_ops/processed-clips.json").catch(() => null),
      ]);

      if (latestProposals?.sha) {
        await ghApi(`/contents/_queue/proposals.json`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            message: "chore(dashboard): reset queue [skip ci]",
            content: encodeBase64Utf8("[]\n"),
            sha: latestProposals.sha,
            branch: CONFIG.branch,
          }),
        });
      }

      if (latestProcessed?.sha) {
        await ghApi(`/contents/_ops/processed-clips.json`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            message: "chore(dashboard): reset clip memory [skip ci]",
            content: encodeBase64Utf8("[]\n"),
            sha: latestProcessed.sha,
            branch: CONFIG.branch,
          }),
        });
      }
      state.proposals = [];
    }

    renderStreamerPicker();
    renderRankingTopicPicker();
    renderCartoonStudio();
    renderHomeStats();
    renderProposals();
    renderTracker();
    updateLiveClocks();
    showToast(
      state.authenticated
        ? "Everything reset — queue and memory cleared."
        : "Local tracker and selection reset.",
      "success"
    );
  } catch (err) {
    showToast(`Reset failed: ${err.message}`, "error");
  } finally {
    if (triggerBtn) {
      triggerBtn.disabled = false;
      triggerBtn.textContent = originalLabel || "Reset";
    }
  }
}

  const clearTrackerBtn = document.getElementById("clearTrackerBtn");
  if (clearTrackerBtn) {
    clearTrackerBtn.addEventListener("click", (e) => {
      handleFullReset(e.currentTarget);
    });
  }

  document.getElementById("sbToggleCharsDrawerBtn")?.addEventListener("click", () => {
    const charsDrawer = document.getElementById("sbCharsDrawer");
    const scenesDrawer = document.getElementById("sbScenesDrawer");
    const willOpen = charsDrawer?.classList.contains("hidden");
    charsDrawer?.classList.toggle("hidden", !willOpen);
    scenesDrawer?.classList.add("hidden");
    document.getElementById("sbToggleCharsDrawerBtn")?.classList.toggle("active", Boolean(willOpen));
    document.getElementById("sbToggleScenesDrawerBtn")?.classList.remove("active");
  });

  document.getElementById("sbToggleScenesDrawerBtn")?.addEventListener("click", () => {
    const charsDrawer = document.getElementById("sbCharsDrawer");
    const scenesDrawer = document.getElementById("sbScenesDrawer");
    const willOpen = scenesDrawer?.classList.contains("hidden");
    scenesDrawer?.classList.toggle("hidden", !willOpen);
    charsDrawer?.classList.add("hidden");
    document.getElementById("sbToggleScenesDrawerBtn")?.classList.toggle("active", Boolean(willOpen));
    document.getElementById("sbToggleCharsDrawerBtn")?.classList.remove("active");
  });

  document.getElementById("sbToggleCharFormBtn")?.addEventListener("click", () => {
    document.getElementById("sbCharForm")?.classList.toggle("hidden");
  });
  document.getElementById("sbCancelCharBtn")?.addEventListener("click", () => {
    document.getElementById("sbCharForm")?.classList.add("hidden");
  });
  document.getElementById("sbSaveCharBtn")?.addEventListener("click", async () => {
    const name = document.getElementById("sbCharNameInput")?.value?.trim() || "";
    const visualPrompt = document.getElementById("sbCharDescInput")?.value?.trim() || "";
    const voice = document.getElementById("sbCharVoiceSelect")?.value || "am_michael";
    const imageUrl = document.getElementById("sbCharImgInput")?.value?.trim() || "";
    if (!name || !visualPrompt) {
      showToast("Enter a character name and visual description.", "error");
      return;
    }
    const next = [
      ...(state.customCharacters || []),
      {
        id: `char_${Date.now()}`,
        name,
        visualPrompt,
        voice,
        imageUrl,
        accentColor: "#FACC15",
      },
    ];
    await saveCustomCharactersToRepo(next);
    document.getElementById("sbCharNameInput").value = "";
    document.getElementById("sbCharDescInput").value = "";
    document.getElementById("sbCharImgInput").value = "";
    document.getElementById("sbCharForm")?.classList.add("hidden");
  });

  document.querySelectorAll("#sbChatPromptChips .streamer-chip").forEach((btn) => {
    btn.addEventListener("click", () => {
      const inp = document.getElementById("sbChatInput");
      if (inp) inp.value = btn.dataset.sbprompt || "";
      sendStoryboardChat(btn.dataset.sbprompt || "");
    });
  });

  const sbChatInput = document.getElementById("sbChatInput");
  if (sbChatInput) {
    sbChatInput.addEventListener("input", () => {
      sbChatInput.style.height = "auto";
      sbChatInput.style.height = `${Math.min(sbChatInput.scrollHeight, 220)}px`;
    });
    sbChatInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        const val = sbChatInput.value.trim();
        if (!val) return;
        sbChatInput.value = "";
        sbChatInput.style.height = "auto";
        sendStoryboardChat(val);
      }
    });
  }

  document.getElementById("sbSendChatBtn")?.addEventListener("click", () => {
    const inp = document.getElementById("sbChatInput");
    const val = inp?.value?.trim() || "";
    if (!val) return;
    if (inp) {
      inp.value = "";
      inp.style.height = "auto";
    }
    sendStoryboardChat(val);
  });

  document.getElementById("sbAddSceneBtn")?.addEventListener("click", () => {
    const scenes = state.storyboard.scenes || [];
    scenes.push({
      id: `scene-${scenes.length + 1}`,
      speakerName: state.customCharacters?.[0]?.name || "Alex",
      dialogue: "New animated line goes here!",
      visualPrompt: "bright illustrated 2D studio background",
      emotion: "talking",
      gesture: "point",
      motion: "zoom-in",
      transition: "slide",
      sfx: "whoosh",
    });
    state.storyboard.scenes = scenes;
    renderSbScenes();
  });

  document.getElementById("sbSaveDraftBtn")?.addEventListener("click", async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    try {
      await saveStoryboardToRepo("draft");
      showToast("Storyboard draft saved!", "success");
    } catch (err) {
      showToast(`Save failed: ${err.message}`, "error");
    } finally {
      btn.disabled = false;
    }
  });

  document.getElementById("sbRenderVideoBtn")?.addEventListener("click", async (e) => {
    if (!requireAuth()) return;
    if (!state.storyboard?.scenes?.length) {
      showToast("Add at least one scene before rendering.", "error");
      return;
    }
    const btn = e.currentTarget;
    btn.disabled = true;
    try {
      const saved = await saveStoryboardToRepo("queued");
      if (!saved) return;
      const ok = await triggerWorkflow({
        action: "render-storyboard",
        storyboard_id: saved.id,
      });
      if (ok) {
        addActiveTrack({
          id: `trk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          action: "render-storyboard",
          format: "cartoon",
          title: `Storyboard · ${saved.title}`,
          streamerName: `${saved.scenes.length} Scenes`,
          proposalId: "",
          dispatchedAtMs: Date.now(),
          matchedRunId: null,
          status: "dispatching",
          youtubeUrl: "",
          completedAtMs: null,
        });
        navigateTo("tracker");
        renderTracker();
        updateLiveClocks();
        showToast("Storyboard sent to cloud renderer!", "success");
        setTimeout(refreshAll, 2500);
      }
    } catch (err) {
      showToast(`Render launch failed: ${err.message}`, "error");
    } finally {
      btn.disabled = false;
    }
  });

  const newsStyleEl = document.getElementById("newsStyleSelect");
  if (newsStyleEl) {
    newsStyleEl.value = state.newsStyle || "tabloid-brief";
    newsStyleEl.addEventListener("change", () => {
      state.newsStyle = newsStyleEl.value || "tabloid-brief";
    });
  }

  const newsRegionEl = document.getElementById("newsRegionSelect");
  if (newsRegionEl) {
    newsRegionEl.value = state.newsRegion || "global";
    newsRegionEl.addEventListener("change", () => {
      state.newsRegion = newsRegionEl.value || "global";
      renderNewsFeed();
      if (state.authenticated && !state.isScanningNews && getFilteredPendingNews().length === 0) {
        handleScanLiveNews();
      }
    });
  }

  document.getElementById("newsSearchInput")?.addEventListener("input", (e) => {
    state.newsSearch = e.target.value || "";
    renderNewsFeed();
  });

  document.getElementById("newsXOnlyBtn")?.addEventListener("click", (e) => {
    state.newsXOnly = !state.newsXOnly;
    e.currentTarget.classList.toggle("selected", state.newsXOnly);
    renderNewsFeed();
  });

  document.getElementById("newsPrivacySelect")?.addEventListener("change", (e) => {
    state.newsPrivacy = e.target.value || "public";
  });

  document.getElementById("queuePrivacySelect")?.addEventListener("change", (e) => {
    state.queuePrivacy = e.target.value || "public";
  });

  document.getElementById("homeQuickUrlBtn")?.addEventListener("click", handleHomeQuickPaste);
  document.getElementById("homeQuickUrlInput")?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      handleHomeQuickPaste();
    }
  });

  document.getElementById("closePreviewModalBtn")?.addEventListener("click", closeShortPreviewModal);
  document.getElementById("shortPreviewModal")?.addEventListener("click", (e) => {
    if (e.target.id === "shortPreviewModal") closeShortPreviewModal();
  });

  document.getElementById("historySearchInput")?.addEventListener("input", (e) => {
    state.historySearch = e.target.value || "";
    state.historyLimit = 20;
    renderPublishedHistory();
  });

  document.querySelectorAll("#historyFormatChips .streamer-chip").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.historyFormat = btn.dataset.hfmt || "all";
      state.historyLimit = 20;
      document.querySelectorAll("#historyFormatChips .streamer-chip").forEach((b) => {
        b.classList.toggle("selected", b === btn);
      });
      renderPublishedHistory();
    });
  });

  document.getElementById("historyLoadMoreBtn")?.addEventListener("click", () => {
    state.historyLimit = (Number(state.historyLimit) || 20) + 20;
    renderPublishedHistory();
  });

  document.getElementById("newsAutopilotBtn")?.addEventListener("click", handleRunNewsAutopilot);

  document.getElementById("newsScanLiveBtn")?.addEventListener("click", handleScanLiveNews);

  document.getElementById("xPostImportBtn")?.addEventListener("click", handleImportXPost);
  document.getElementById("xPostUrlInput")?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      handleImportXPost();
    }
  });

  document.getElementById("newsCloudScoutBtn")?.addEventListener("click", async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    try {
      const ok = await triggerWorkflow({
        action: "scout-news",
        news_category: state.newsCategory || "all",
        news_region: state.newsRegion || "global",
        news_style: state.newsStyle || "tabloid-brief",
      });
      if (ok) {
        addActiveTrack({
          id: `trk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          action: "scout-news",
          format: "news",
          title: `Cloud News Scout (${(state.newsCategory || "all").toUpperCase()})`,
          streamerName: "Worldwide RSS + AI",
          proposalId: "",
          dispatchedAtMs: Date.now(),
          matchedRunId: null,
          status: "dispatching",
          youtubeUrl: "",
          completedAtMs: null,
        });
        navigateTo("tracker");
        renderTracker();
        updateLiveClocks();
        showToast("Cloud news scout started!", "success");
        setTimeout(refreshAll, 2500);
      }
    } catch (err) {
      showToast(`Cloud scout failed: ${err.message}`, "error");
    } finally {
      btn.disabled = false;
    }
  });

  document.querySelectorAll("#newsCategoryChips .streamer-chip").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.newsCategory = btn.dataset.newscat || "all";
      document.querySelectorAll("#newsCategoryChips .streamer-chip").forEach((b) => {
        b.classList.toggle("selected", b === btn);
      });
      renderNewsFeed();
      if (state.authenticated && !state.isScanningNews && getFilteredPendingNews().length === 0) {
        handleScanLiveNews();
      }
    });
  });

  document.getElementById("clearQueueBtn")?.addEventListener("click", (e) => {
    handleFullReset(e.currentTarget);
  });

  bindDocumentaryEvents();
  bindWisdomEvents();
}

function setDocThumbMode(mode, { triggerDesign = false } = {}) {
  const nextMode =
    mode === "custom" ? "custom" : mode === "generated" ? "generated" : "video-frame";
  if (state.activeDoc) {
    state.activeDoc.thumbnail = state.activeDoc.thumbnail || {};
    state.activeDoc.thumbnail.mode = nextMode;
  }
  document.getElementById("docThumbModeGen")?.classList.toggle("active", nextMode === "generated");
  document.getElementById("docThumbModeCustom")?.classList.toggle("active", nextMode === "custom");
  document.getElementById("docThumbModeFrame")?.classList.toggle("active", nextMode === "video-frame");
  document.getElementById("docThumbGenPanel")?.classList.toggle("hidden", nextMode !== "generated");
  document.getElementById("docThumbCustomPanel")?.classList.toggle("hidden", nextMode !== "custom");
  document.getElementById("docThumbFramePanel")?.classList.toggle("hidden", nextMode !== "video-frame");
  if (nextMode === "generated") {
    updateDocThumbPreview();
    if (triggerDesign && state.activeDoc && !state.activeDoc.thumbnail?.approvedDataUrl) {
      handleDesignProThumbnail();
    }
  }
}

function renderCustomThumbPreview() {
  const thumb = state.activeDoc?.thumbnail || {};
  const customImgEl = document.getElementById("docCustomThumbImg");
  const placeholderEl = document.getElementById("docThumbDropPlaceholder");
  const metaEl = document.getElementById("docCustomThumbMeta");
  const clearBtn = document.getElementById("docCustomThumbClearBtn");
  const srcUrl =
    thumb.customThumbDataUrl ||
    (thumb.customThumbRepoPath
      ? `https://raw.githubusercontent.com/${CONFIG.owner}/${CONFIG.repo}/${CONFIG.branch}/${thumb.customThumbRepoPath}`
      : "");

  if (customImgEl && placeholderEl) {
    if (srcUrl) {
      customImgEl.src = srcUrl;
      customImgEl.classList.remove("hidden");
      placeholderEl.classList.add("hidden");
      if (clearBtn) clearBtn.classList.remove("hidden");
      if (metaEl) metaEl.textContent = "Custom 1280×720 thumbnail ready for YouTube";
    } else {
      customImgEl.classList.add("hidden");
      placeholderEl.classList.remove("hidden");
      if (clearBtn) clearBtn.classList.add("hidden");
      if (metaEl) metaEl.textContent = "No custom image uploaded yet";
    }
  }
}

function handleCustomThumbFile(file) {
  if (!file || !file.type.startsWith("image/")) {
    showToast("Please select a valid PNG, JPG, or WebP image.", "error");
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = 1280;
      canvas.height = 720;
      const ctx = canvas.getContext("2d");
      const scale = Math.max(1280 / img.width, 720 / img.height);
      const drawW = img.width * scale;
      const drawH = img.height * scale;
      ctx.drawImage(img, (1280 - drawW) / 2, (720 - drawH) / 2, drawW, drawH);
      const dataUrl = canvas.toDataURL("image/jpeg", 0.9);
      if (state.activeDoc) {
        state.activeDoc.thumbnail = state.activeDoc.thumbnail || {};
        state.activeDoc.thumbnail.mode = "custom";
        state.activeDoc.thumbnail.customThumbDataUrl = dataUrl;
      }
      renderCustomThumbPreview();
      showToast("Custom 1280×720 thumbnail attached!", "success");
    };
    img.src = String(reader.result || "");
  };
  reader.readAsDataURL(file);
}

function loadImgElement(src) {
  return new Promise((resolve, reject) => {
    const im = new Image();
    im.crossOrigin = "anonymous";
    im.onload = () => resolve(im);
    im.onerror = reject;
    im.src = src;
  });
}

async function composeProThumbnailOnCanvas({ bgDataUrl = "", headlineLines = [], designSpec = {} } = {}) {
  const W = 1280;
  const H = 720;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");

  const accent = designSpec.accentColor || "#38BDF8";
  const primary = designSpec.primaryTextColor || "#FFFFFF";
  const highlight = designSpec.highlightTextColor || "#FACC15";
  const placement = designSpec.placement || "bottom-left";
  const scrimStyle = designSpec.scrimStyle || "bottom-fade";

  // 1. Background (real searched photo or FLUX artwork; clean cinematic gradient only if zero network)
  if (bgDataUrl) {
    try {
      const img = await loadImgElement(bgDataUrl);
      const iw = img.naturalWidth || img.width || W;
      const ih = img.naturalHeight || img.height || H;
      const scale = Math.max(W / iw, H / ih);
      const dw = iw * scale;
      const dh = ih * scale;
      const dx = (W - dw) / 2;
      const dy = Math.min(0, Math.max(H - dh, (H - dh) * 0.25));
      ctx.filter = "contrast(1.09) saturate(1.12)";
      ctx.drawImage(img, dx, dy, dw, dh);
      ctx.filter = "none";
    } catch {
      const bgGrad = ctx.createRadialGradient(W * 0.7, H * 0.35, 80, W * 0.5, H * 0.5, W * 0.85);
      bgGrad.addColorStop(0, `${accent}55`);
      bgGrad.addColorStop(0.55, "#0f172a");
      bgGrad.addColorStop(1, "#05070c");
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, W, H);
    }
  } else {
    const bgGrad = ctx.createRadialGradient(W * 0.7, H * 0.35, 80, W * 0.5, H * 0.5, W * 0.85);
    bgGrad.addColorStop(0, `${accent}55`);
    bgGrad.addColorStop(0.55, "#0f172a");
    bgGrad.addColorStop(1, "#05070c");
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);
  }

  // 2. Directional cinema scrim so text pops effortlessly with zero boxes or plaques
  let scrim;
  if (scrimStyle === "left-fade") {
    scrim = ctx.createLinearGradient(0, 0, W * 0.78, 0);
    scrim.addColorStop(0, "rgba(4, 6, 12, 0.9)");
    scrim.addColorStop(0.55, "rgba(4, 6, 12, 0.48)");
    scrim.addColorStop(1, "rgba(4, 6, 12, 0.04)");
  } else if (scrimStyle === "right-fade") {
    scrim = ctx.createLinearGradient(W, 0, W * 0.22, 0);
    scrim.addColorStop(0, "rgba(4, 6, 12, 0.9)");
    scrim.addColorStop(0.55, "rgba(4, 6, 12, 0.48)");
    scrim.addColorStop(1, "rgba(4, 6, 12, 0.04)");
  } else if (scrimStyle === "top-fade") {
    scrim = ctx.createLinearGradient(0, 0, 0, H * 0.78);
    scrim.addColorStop(0, "rgba(4, 6, 12, 0.88)");
    scrim.addColorStop(0.55, "rgba(4, 6, 12, 0.44)");
    scrim.addColorStop(1, "rgba(4, 6, 12, 0.06)");
  } else {
    scrim = ctx.createLinearGradient(0, H, 0, H * 0.16);
    scrim.addColorStop(0, "rgba(4, 6, 12, 0.92)");
    scrim.addColorStop(0.52, "rgba(4, 6, 12, 0.5)");
    scrim.addColorStop(1, "rgba(4, 6, 12, 0.05)");
  }
  ctx.fillStyle = scrim;
  ctx.fillRect(0, 0, W, H);

  // 3. Topic-communicating bold typography
  const lines = Array.isArray(headlineLines) && headlineLines.length
    ? headlineLines.slice(0, 3)
    : [{ text: "FEATURED STORY", highlight: true }];
  const longest = lines.reduce((m, l) => Math.max(m, String(l.text || "").length), 4);
  const fontSize =
    lines.length >= 3
      ? longest <= 12 ? 96 : longest <= 18 ? 78 : 64
      : longest <= 10 ? 124 : longest <= 16 ? 98 : longest <= 22 ? 80 : 66;
  const lineH = Math.round(fontSize * 0.97);
  const family =
    designSpec.typography === "editorial-serif"
      ? "Georgia, 'DM Serif Display', serif"
      : designSpec.typography === "brutalist-impact"
        ? "Impact, 'Arial Black', Inter, sans-serif"
        : "Inter, -apple-system, BlinkMacSystemFont, sans-serif";
  const weight = designSpec.typography === "editorial-serif" ? "700" : "900";
  ctx.font = `${weight} ${fontSize}px ${family}`;
  ctx.textBaseline = "top";

  const totalTextH = lines.length * lineH;
  let x = 68;
  let y = H - totalTextH - 60;
  let align = "left";
  if (placement === "top-left") {
    x = 68;
    y = 62;
    align = "left";
  } else if (placement === "right-stack") {
    x = W - 68;
    y = Math.round((H - totalTextH) / 2);
    align = "right";
  } else if (placement === "top-center") {
    x = Math.round(W / 2);
    y = 58;
    align = "center";
  } else if (placement === "center-bottom") {
    x = Math.round(W / 2);
    y = H - totalTextH - 56;
    align = "center";
  }
  ctx.textAlign = align;
  ctx.shadowColor = "rgba(0, 0, 0, 0.92)";
  ctx.shadowBlur = 28;
  ctx.shadowOffsetY = 8;

  lines.forEach((line, idx) => {
    ctx.fillStyle = line.highlight ? highlight : primary;
    ctx.fillText(String(line.text || ""), x, y + idx * lineH, W - 136);
  });

  return canvas.toDataURL("image/jpeg", 0.9);
}

function renderThumbRefStrip(refs = [], selectedUrl = "") {
  const strip = document.getElementById("docThumbRefStrip");
  if (!strip) return;
  if (!Array.isArray(refs) || refs.length === 0) {
    strip.innerHTML = "";
    strip.classList.add("hidden");
    return;
  }
  strip.classList.remove("hidden");
  strip.innerHTML = refs
    .slice(0, 6)
    .map((r) => {
      const active = r.url === selectedUrl ? "active" : "";
      const title = escapeHtml(r.title || r.source || "Reference");
      return `
        <button type="button" class="doc-thumb-ref-item ${active}" data-ref-url="${escapeHtml(r.url)}" title="Use photo from ${title}">
          <img src="${escapeHtml(r.url)}" alt="${title}" loading="lazy" />
        </button>
      `;
    })
    .join("");
  strip.querySelectorAll("[data-ref-url]").forEach((btn) => {
    btn.addEventListener("click", () => {
      handleDesignProThumbnail({ preferredImageUrl: btn.dataset.refUrl || "" });
    });
  });
}

function updateDocThumbPreview() {
  const doc = state.activeDoc;
  const liveImg = document.getElementById("docThumbLiveImg");
  const placeholder = document.getElementById("docThumbPlaceholder");
  const pill = document.getElementById("docThumbProviderPill");
  const summaryEl = document.getElementById("docThumbConceptSummary");

  const approvedUrl = doc?.thumbnail?.approvedDataUrl || "";
  if (liveImg && placeholder) {
    if (approvedUrl) {
      liveImg.src = approvedUrl;
      liveImg.classList.remove("hidden");
      placeholder.classList.add("hidden");
    } else {
      liveImg.classList.add("hidden");
      placeholder.classList.remove("hidden");
    }
  }
  if (pill) {
    const prov = doc?.thumbnail?.provider || "";
    if (prov) {
      pill.textContent = prov;
      pill.classList.remove("hidden");
    } else {
      pill.classList.add("hidden");
    }
  }
  if (summaryEl) {
    summaryEl.textContent =
      doc?.thumbnail?.conceptSummary ||
      "Searches real photos of the exact topic or person and uses Gemini Image, Qwen-Image, HiDream-I1, FLUX, BiRefNet & IC-Light to design a unique 16:9 thumbnail.";
  }
  renderThumbRefStrip(doc?.thumbnail?.referenceImages || [], doc?.thumbnail?.selectedReferenceUrl || "");
  renderCustomThumbPreview();
}

async function handleDesignProThumbnail({ preferredImageUrl = "", forceNewSeed = false } = {}) {
  const doc = state.activeDoc;
  if (!doc || !requireAuth()) return;
  const loadingEl = document.getElementById("docThumbLoadingOverlay");
  const loadingTxt = document.getElementById("docThumbLoadingText");
  const btn = document.getElementById("docRedesignThumbBtn");
  if (loadingEl) loadingEl.classList.remove("hidden");
  if (loadingTxt) {
    loadingTxt.textContent = preferredImageUrl
      ? "Redesigning thumbnail with selected real photo..."
      : "Searching real topic photos & designing pro thumbnail...";
  }
  if (btn) btn.disabled = true;

  try {
    const headlineOverride = document.getElementById("docThumbWordInput")?.value?.trim() || "";
    const customDirection = document.getElementById("docThumbPromptInput")?.value?.trim() || "";
    const res = await fetch("/api/thumbnail-design", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({
        topic: doc.canonicalTitle || doc.topic,
        title: document.getElementById("docTitleInput")?.value?.trim() || doc.youtubeTitle || doc.topic,
        logline: document.getElementById("docLoglineInput")?.value?.trim() || doc.logline || "",
        subjectType: doc.subjectType || "topic",
        customDirection,
        preferredImageUrl,
        headlineOverride: forceNewSeed ? "" : headlineOverride,
        seed: Math.floor(Math.random() * 99999),
      }),
    });
    const data = await res.json();
    if (!res.ok || !data?.ok) throw new Error(data?.error || `HTTP ${res.status}`);

    let finalDataUrl = "";
    if (data.isFullAiDesign && data.imageDataUrl) {
      finalDataUrl = data.imageDataUrl;
    } else {
      finalDataUrl = await composeProThumbnailOnCanvas({
        bgDataUrl: data.artworkDataUrl || data.referenceDataUrl || "",
        headlineLines: data.headlineLines || [],
        designSpec: data.designSpec || {},
      });
    }

    doc.thumbnail = doc.thumbnail || {};
    doc.thumbnail.approvedDataUrl = finalDataUrl;
    doc.thumbnail.provider = data.provider || "ai-design";
    doc.thumbnail.conceptSummary = data.conceptSummary || doc.thumbnail.conceptSummary;
    doc.thumbnail.referenceImages = Array.isArray(data.referenceImages) ? data.referenceImages : [];
    doc.thumbnail.selectedReferenceUrl = data.selectedReferenceUrl || preferredImageUrl || "";
    if (Array.isArray(data.headlineLines) && data.headlineLines.length && !headlineOverride) {
      const hookStr = data.headlineLines.map((l) => l.text).join(" ").slice(0, 48);
      doc.thumbnail.displayWord = hookStr;
      const wordIn = document.getElementById("docThumbWordInput");
      if (wordIn) wordIn.value = hookStr;
    }
    updateDocThumbPreview();
  } catch (err) {
    showToast(`Thumbnail design failed: ${err.message}`, "error");
  } finally {
    if (loadingEl) loadingEl.classList.add("hidden");
    if (btn) btn.disabled = false;
  }
}

function renderDocumentaryDossier() {
  const wrap = document.getElementById("docDossierWrap");
  const doc = state.activeDoc;
  if (!wrap) return;
  if (!doc) {
    wrap.classList.add("hidden");
    return;
  }
  wrap.classList.remove("hidden");

  const titleEl = document.getElementById("docTitleInput");
  const logEl = document.getElementById("docLoglineInput");
  const provEl = document.getElementById("docProviderBadge");
  const wordIn = document.getElementById("docThumbWordInput");
  const promptIn = document.getElementById("docThumbPromptInput");
  const summaryEl = document.getElementById("docThumbConceptSummary");
  const metaEl = document.getElementById("docChapterMeta");

  if (titleEl) titleEl.value = doc.youtubeTitle || "";
  if (logEl) logEl.value = doc.logline || "";
  if (provEl) provEl.textContent = `${doc.durationMinutes || 5}m · ${doc.llmProvider || "Verified"}`;
  if (wordIn) {
    wordIn.value =
      doc.thumbnail?.displayWord ||
      String(doc.youtubeTitle || doc.topic || "").split(/\s+/).slice(0, 5).join(" ").toUpperCase();
  }
  if (promptIn) promptIn.value = doc.thumbnail?.scenePrompt || doc.thumbnail?.portraitPrompt || "";
  if (summaryEl) {
    summaryEl.textContent =
      doc.thumbnail?.conceptSummary ||
      "AI Art Director will design a unique thumbnail directly from your video's exact topic and story angle. No fixed template is used.";
  }
  if (metaEl) {
    const chCount = (doc.chapters || []).length;
    metaEl.textContent = `${chCount} chapters · max ${doc.durationMinutes || 5} min`;
  }

  const eng = doc.engineConfig || {};
  const aiVidSel = document.getElementById("docAiVideoEngineSelect");
  const musSel = document.getElementById("docMusicEngineSelect");
  const cutSel = document.getElementById("docCutoutModelSelect");
  const sttSel = document.getElementById("docSttEngineSelect");
  const smartChk = document.getElementById("docSmartEditChk");
  if (aiVidSel) aiVidSel.value = eng.aiVideoEngine || "auto";
  if (musSel) musSel.value = eng.musicEngine || "curated";
  if (cutSel) cutSel.value = eng.cutoutModel || "birefnet-general-lite";
  if (sttSel) sttSel.value = eng.sttEngine || "auto";
  if (smartChk) smartChk.checked = eng.smartEditing !== false;

  setDocThumbMode(
    doc.thumbnail?.mode === "custom"
      ? "custom"
      : doc.thumbnail?.mode === "generated"
        ? "generated"
        : "video-frame"
  );

  const socialsEl = document.getElementById("docSocialsList");
  const socials = doc.research?.verifiedSocials || [];
  if (socialsEl) {
    if (socials.length === 0) {
      socialsEl.innerHTML = `<span class="doc-social-meta">No Wikidata official social handles found for this subject yet.</span>`;
    } else {
      socialsEl.innerHTML = socials
        .map(
          (s) => `
          <a class="doc-social-chip" href="${escapeHtml(s.url)}" target="_blank" rel="noopener noreferrer">
            <span>${escapeHtml(s.label)}</span>
            <strong>${escapeHtml(s.handle)}</strong>
            ${s.followers ? `<span class="doc-social-meta">(${escapeHtml(s.followers)})</span>` : ""}
          </a>
        `
        )
        .join("");
    }
  }

  const sfListEl = document.getElementById("docSocialFindingsList");
  const sfCountEl = document.getElementById("docSocialFindingsCount");
  const socialPosts = doc.research?.socialPosts || [];
  if (sfCountEl) {
    const cnt = doc.research?.socialPlatformCounts || {};
    const vidCnt = (doc.research?.socialVideoUrls || []).length;
    sfCountEl.textContent = `${socialPosts.length} posts · ${vidCnt} clips (X:${cnt.x || 0} IG:${cnt.instagram || 0} TT:${cnt.tiktok || 0} YT:${cnt.youtube || 0})`;
  }
  if (sfListEl) {
    if (socialPosts.length === 0) {
      sfListEl.innerHTML = `<span class="doc-social-meta">Social video search ran — real YouTube, TikTok, IG, or X clips will still be gathered at render time.</span>`;
    } else {
      sfListEl.innerHTML = socialPosts
        .slice(0, 10)
        .map((sp) => {
          const plat = String(sp.platform || "web").toLowerCase();
          return `
          <a class="social-finding-card" href="${escapeHtml(sp.url)}" target="_blank" rel="noopener noreferrer">
            <div class="social-finding-top">
              <span class="plat-badge plat-${escapeHtml(plat)}">${escapeHtml(sp.creditLabel || plat.toUpperCase())}</span>
              ${sp.isVideoCandidate ? `<span class="doc-mini-badge">Video Clip</span>` : ""}
            </div>
            <div class="social-finding-title">${escapeHtml(sp.title || sp.url)}</div>
            ${sp.snippet ? `<div class="social-finding-snip">${escapeHtml(sp.snippet)}</div>` : ""}
          </a>
        `;
        })
        .join("");
    }
  }

  const chListEl = document.getElementById("docChaptersList");
  if (chListEl) {
    chListEl.innerHTML = (doc.chapters || [])
      .map(
        (ch, cIdx) => `
        <div class="doc-chapter-card">
          <div class="doc-chapter-top">
            <span class="doc-chapter-badge">CHAPTER ${String(cIdx + 1).padStart(2, "0")} · ${escapeHtml(ch.eraLabel || "")}</span>
            <input type="text" class="field-input doc-ch-title-input" data-cidx="${cIdx}" value="${escapeHtml(ch.title || "")}" style="flex:1; padding:6px 10px; font-size:13px" />
          </div>
          ${(ch.beats || [])
            .map(
              (b, bIdx) => `
              <div class="doc-beat-item">
                <span class="doc-beat-layout-pill">${escapeHtml(b.layout || "cinematic-video")} · ${escapeHtml(b.onScreenTitle || "")}</span>
                <textarea class="field-input doc-beat-narration" data-cidx="${cIdx}" data-bidx="${bIdx}" rows="2" style="font-size:12.5px">${escapeHtml(b.narration || "")}</textarea>
                <input type="text" class="field-input doc-beat-vquery" data-cidx="${cIdx}" data-bidx="${bIdx}" value="${escapeHtml(b.visualQuery || "")}" placeholder="Search footage query..." style="font-size:11.5px; padding:4px 8px; color:var(--muted)" />
              </div>
            `
            )
            .join("")}
        </div>
      `
      )
      .join("");

    chListEl.querySelectorAll(".doc-ch-title-input").forEach((inp) => {
      inp.addEventListener("input", () => {
        const ci = Number(inp.dataset.cidx);
        if (state.activeDoc?.chapters?.[ci]) state.activeDoc.chapters[ci].title = inp.value;
      });
    });
    chListEl.querySelectorAll(".doc-beat-narration").forEach((ta) => {
      ta.addEventListener("input", () => {
        const ci = Number(ta.dataset.cidx);
        const bi = Number(ta.dataset.bidx);
        if (state.activeDoc?.chapters?.[ci]?.beats?.[bi]) {
          state.activeDoc.chapters[ci].beats[bi].narration = ta.value;
        }
      });
    });
    chListEl.querySelectorAll(".doc-beat-vquery").forEach((inp) => {
      inp.addEventListener("input", () => {
        const ci = Number(inp.dataset.cidx);
        const bi = Number(inp.dataset.bidx);
        if (state.activeDoc?.chapters?.[ci]?.beats?.[bi]) {
          state.activeDoc.chapters[ci].beats[bi].visualQuery = inp.value;
        }
      });
    });
  }

  const bibEl = document.getElementById("docBibliographyList");
  const bib = doc.research?.bibliography || [];
  if (bibEl) {
    bibEl.innerHTML = bib
      .map((src) => {
        const badges = [];
        if (src.legitimacyTier === "tier-1-verified") badges.push(`<span class="doc-mini-badge">✓ Tier-1</span>`);
        if (Number(src.corroborationCount || 1) >= 2) badges.push(`<span class="doc-mini-badge">${Number(src.corroborationCount)}x cross-checked</span>`);
        return `
        <div class="doc-bib-item">
          <strong>[${Number(src.id)}] ${escapeHtml(src.publisher)}</strong>${src.date ? ` (${escapeHtml(src.date)})` : ""}:
          <a href="${escapeHtml(src.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(src.title)} ↗</a>
          ${badges.join(" ")}
        </div>
      `;
      })
      .join("");
  }
}

function syncActiveDocEditsFromDom() {
  if (!state.activeDoc) return null;
  const d = state.activeDoc;
  d.youtubeTitle = document.getElementById("docTitleInput")?.value?.trim() || d.youtubeTitle;
  d.logline = document.getElementById("docLoglineInput")?.value?.trim() || d.logline;
  d.thumbnail = d.thumbnail || {};
  d.thumbnail.mode =
    d.thumbnail.mode === "custom"
      ? "custom"
      : d.thumbnail.mode === "generated"
        ? "generated"
        : "video-frame";
  d.thumbnail.documentaryTitle = d.youtubeTitle || d.thumbnail.documentaryTitle;
  d.thumbnail.displayWord =
    document.getElementById("docThumbWordInput")?.value?.trim().toUpperCase() || d.thumbnail.displayWord;
  const customIdeaVal = document.getElementById("docThumbPromptInput")?.value?.trim() || "";
  if (customIdeaVal) {
    d.thumbnail.scenePrompt = customIdeaVal;
    d.thumbnail.portraitPrompt = customIdeaVal;
  }
  d.thumbMood = "auto";
  d.thumbnail.mood = "auto";
  d.tone =
    d.creationMode === "script-to-video"
      ? document.getElementById("scriptToneSelect")?.value || d.tone
      : document.getElementById("docToneSelect")?.value || d.tone;
  d.visualStyle = document.getElementById("docVisualStyleSelect")?.value || d.visualStyle || "auto";
  d.videoFormat =
    d.creationMode === "script-to-video"
      ? document.getElementById("scriptFormatSelect")?.value || d.videoFormat || "video-essay"
      : document.getElementById("docFormatSelect")?.value || d.videoFormat || "documentary";
  d.engineConfig = {
    aiVideoEngine: document.getElementById("docAiVideoEngineSelect")?.value || d.engineConfig?.aiVideoEngine || "auto",
    musicEngine: document.getElementById("docMusicEngineSelect")?.value || d.engineConfig?.musicEngine || "curated",
    cutoutModel: document.getElementById("docCutoutModelSelect")?.value || d.engineConfig?.cutoutModel || "birefnet-general-lite",
    sttEngine: document.getElementById("docSttEngineSelect")?.value || d.engineConfig?.sttEngine || "auto",
    smartEditing: document.getElementById("docSmartEditChk") ? Boolean(document.getElementById("docSmartEditChk").checked) : true,
  };
  d.updatedAt = new Date().toISOString();
  return d;
}

async function saveDocumentaryToRepo(statusVal = "DRAFT") {
  if (!requireAuth()) return null;
  const doc = syncActiveDocEditsFromDom();
  if (!doc) return null;
  doc.status = statusVal;

  // Upload custom or approved live-designed 1280x720 thumbnail asset so YouTube matches Studio preview
  if (doc.thumbnail?.mode === "video-frame") {
    delete doc.thumbnail.customThumbDataUrl;
    delete doc.thumbnail.approvedDataUrl;
    delete doc.thumbnail.customThumbRepoPath;
  }
  const uploadDataUrl =
    doc.thumbnail?.mode === "video-frame"
      ? ""
      : doc.thumbnail?.mode === "custom"
        ? doc.thumbnail.customThumbDataUrl
        : doc.thumbnail?.approvedDataUrl || "";
  if (typeof uploadDataUrl === "string" && uploadDataUrl.startsWith("data:image/")) {
    const m = uploadDataUrl.match(/^data:image\/[^;]+;base64,(.+)$/);
    if (m) {
      const safeId = String(doc.id || "doc").toLowerCase().replace(/[^a-z0-9_-]/g, "");
      const thumbPath = `_queue/doc-thumbs/${safeId}.jpg`;
      let existingSha = null;
      try {
        const cur = await ghApi(`/contents/${thumbPath}?ref=${CONFIG.branch}`);
        existingSha = cur?.sha || null;
      } catch {}
      await ghApi(`/contents/${thumbPath}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: `chore(studio): upload documentary thumbnail for ${safeId} [skip ci]`,
          content: m[1],
          ...(existingSha ? { sha: existingSha } : {}),
          branch: CONFIG.branch,
        }),
      });
      doc.thumbnail.mode = "custom";
      doc.thumbnail.customThumbRepoPath = thumbPath;
      delete doc.thumbnail.customThumbDataUrl;
      delete doc.thumbnail.approvedDataUrl;
    }
  }

  const latest = await readRepoFile("_queue/documentaries.json").catch(() => ({
    text: "{\"items\":[]}",
    sha: null,
  }));
  let db = { items: [] };
  try {
    db = JSON.parse(latest.text || "{}");
  } catch {}
  const list = Array.isArray(db.items) ? db.items.filter((x) => x.id !== doc.id) : [];
  list.unshift(doc);

  await ghApi(`/contents/_queue/documentaries.json`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      message: `chore(studio): save documentary ${doc.id} [skip ci]`,
      content: encodeBase64Utf8(JSON.stringify({ updatedAt: new Date().toISOString(), items: list.slice(0, 40) }, null, 2)),
      ...(latest.sha ? { sha: latest.sha } : {}),
      branch: CONFIG.branch,
    }),
  });
  state.documentaries = list.slice(0, 40);
  renderSavedDocumentaries();
  return doc;
}

function closeDocDisambigModal() {
  document.getElementById("docDisambigModal")?.classList.add("hidden");
}

function openDocDisambigModal(searchData) {
  const modal = document.getElementById("docDisambigModal");
  const candEl = document.getElementById("docCandidatesList");
  const webEl = document.getElementById("docWebResultsList");
  const subEl = document.getElementById("docDisambigSub");
  if (!modal || !candEl || !webEl) return;

  const engines = (searchData?.enginesQueried || []).join(", ") || "Wikipedia, Wikidata, DuckDuckGo, Bing/Google News";
  if (subEl) subEl.textContent = `Findings for "${searchData?.query || ""}" across: ${engines}`;

  const cands = Array.isArray(searchData?.candidates) ? searchData.candidates : [];
  candEl.innerHTML =
    cands.length > 0
      ? cands
          .map(
            (c, idx) => `
          <button type="button" class="doc-cand-card" data-cand-idx="${idx}">
            ${c.imageUrl ? `<img src="${escapeHtml(c.imageUrl)}" class="doc-cand-thumb" alt="" />` : `<div class="doc-cand-thumb" style="display:flex;align-items:center;justify-content:center;font-weight:800;font-size:13px;color:var(--muted)">SRC</div>`}
            <div style="min-width:0; flex:1">
              <div class="doc-cand-title">${escapeHtml(c.title)}</div>
              <div class="doc-cand-desc">${escapeHtml(c.description || c.snippet || "Topic match")}</div>
              <div class="doc-engine-row">
                ${(c.engines || []).map((e) => `<span class="doc-engine-tag">${escapeHtml(e)}</span>`).join("")}
                ${c.qid ? `<span class="doc-engine-tag">${escapeHtml(c.qid)}</span>` : ""}
              </div>
            </div>
          </button>
        `
          )
          .join("")
      : `<div class="empty-msg">No direct encyclopedia matches — click "Use Exact Typed Topic" below to draft from web search results.</div>`;

  candEl.querySelectorAll(".doc-cand-card").forEach((btn) => {
    btn.addEventListener("click", () => {
      const picked = cands[Number(btn.dataset.candIdx)];
      closeDocDisambigModal();
      if (picked) {
        const topicInput = document.getElementById("docTopicInput");
        const typedWords = String(topicInput?.value || "").trim().split(/\s+/).filter(Boolean);
        if (topicInput && picked.title && typedWords.length < 3) {
          topicInput.value = picked.title;
        }
        handleResearchDocumentary({
          selectedCandidate: picked,
        });
      }
    });
  });

  const webList = Array.isArray(searchData?.webResults) ? searchData.webResults : [];
  webEl.innerHTML =
    webList.length > 0
      ? webList
          .map(
            (w) => `
          <div class="doc-web-row">
            <span class="doc-engine-tag" style="margin-right:6px">${escapeHtml(w.engine || "Web")}</span>
            <a href="${escapeHtml(w.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(w.title)} ↗</a>
            ${w.snippet ? `<div style="color:var(--muted); margin-top:2px; font-size:11.5px">${escapeHtml(w.snippet)}</div>` : ""}
          </div>
        `
          )
          .join("")
      : `<div class="empty-msg">No extra web articles returned.</div>`;

  modal.classList.remove("hidden");
}

async function handleResearchDocumentary(opts = {}) {
  if (!requireAuth()) return;
  const topic = document.getElementById("docTopicInput")?.value?.trim() || "";
  if (!topic) {
    showToast("Enter a person or topic to research.", "error");
    return;
  }

  const btn = document.getElementById("docResearchBtn");
  const browseBtn = document.getElementById("docBrowseSearchBtn");
  const statusEl = document.getElementById("docStatusMsg");
  if (btn) btn.disabled = true;
  if (browseBtn) browseBtn.disabled = true;

  const isBrowseOnly = Boolean(opts?.forcePopup);
  const selected = opts?.selectedCandidate || null;
  const autoPick = Boolean(opts?.forceAutoPick) || Boolean(document.getElementById("docAutoPickChk")?.checked);

  if (statusEl) {
    statusEl.textContent = isBrowseOnly
      ? "Searching Wikipedia, Wikidata, DuckDuckGo, Google News, Bing News & Reddit…"
      : "Researching multi-engine sources, verified socials & drafting documentary…";
  }

  try {
    const res = await fetch("/api/documentary", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({
        action: isBrowseOnly ? "search" : "research",
        topic,
        selectedTitle: selected?.wikipediaTitle || selected?.title || "",
        selectedQid: selected?.qid || "",
        autoPick,
        subjectType: state.docSubjectType || "auto",
        videoFormat: document.getElementById("docFormatSelect")?.value || "documentary",
        durationMinutes: state.docDurationMinutes || 5,
        tone: document.getElementById("docToneSelect")?.value || "investigative",
        thumbMood: "auto",
        customNotes: document.getElementById("docNotesInput")?.value?.trim() || "",
      }),
    });
    const data = await res.json();
    if (!res.ok || !data?.ok) {
      throw new Error(data?.error || `HTTP ${res.status}`);
    }

    if (data.mode === "candidates") {
      if (statusEl) {
        statusEl.textContent = `Found ${(data.candidates || []).length} matches & ${(data.webResults || []).length} web results — choose one to continue.`;
      }
      openDocDisambigModal(data);
      return;
    }

    if (!data?.doc) throw new Error("No documentary draft returned.");
    state.activeDoc = data.doc;
    renderDocumentaryDossier();
    if (statusEl) {
      const sCount = (data.doc.research?.verifiedSocials || []).length;
      const bCount = (data.doc.research?.bibliography || []).length;
      const eCount = (data.doc.research?.enginesQueried || []).length || 6;
      const cInfo = data.doc.research?.consensus;
      if (cInfo && Number.isFinite(Number(cInfo.verifiedSourceCount))) {
        statusEl.textContent = `Ready (${eCount} engines · ${cInfo.verifiedSourceCount} legit sources · ${cInfo.corroboratedCount || 0} cross-checked) · ${sCount} socials, ${bCount} bibliography sources.`;
      } else {
        statusEl.textContent = `Ready (${eCount} search engines) · ${sCount} verified socials, ${bCount} bibliography sources.`;
      }
    }
    showToast("Documentary dossier & script drafted!", "success");
  } catch (err) {
    if (statusEl) statusEl.textContent = `Research failed: ${err.message}`;
    showToast(`Research failed: ${err.message}`, "error");
  } finally {
    if (btn) btn.disabled = false;
    if (browseBtn) browseBtn.disabled = false;
  }
}

async function handlePublishDocumentary() {
  if (!requireAuth()) return;
  const btn = document.getElementById("docPublishBtn");
  if (btn) btn.disabled = true;
  try {
    const saved = await saveDocumentaryToRepo("QUEUED");
    if (!saved) return;
    const privacy = document.getElementById("docPrivacySelect")?.value || "public";
    const ok = await triggerWorkflow({
      action: "render-documentary",
      doc_config: JSON.stringify({
        doc_id: saved.id,
        topic: saved.topic,
        duration: saved.durationMinutes || 5,
        tone: saved.tone || "investigative",
        visual_style: saved.visualStyle || "auto",
        thumb_mood: saved.thumbMood || "auto",
        thumb_mode: saved.thumbnail?.mode || "video-frame",
      }),
      privacy_status: privacy,
    });
    if (ok) {
      addActiveTrack({
        id: `trk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        action: "render-documentary",
        format: "documentary",
        title: saved.youtubeTitle || saved.topic,
        streamerName: saved.canonicalTitle || saved.topic,
        proposalId: saved.id,
        dispatchedAtMs: Date.now(),
        matchedRunId: null,
        status: "dispatching",
        youtubeUrl: "",
        completedAtMs: null,
      });
      navigateTo("tracker");
      renderTracker();
      updateLiveClocks();
      showToast("Documentary render & publish workflow started!", "success");
      setTimeout(refreshAll, 2500);
    }
  } catch (err) {
    showToast(`Documentary publish failed: ${err.message}`, "error");
  } finally {
    if (btn) btn.disabled = false;
  }
}

function showDocQueueAlert(message = "") {
  const banner = document.getElementById("docQueueAlert");
  const textEl = document.getElementById("docQueueAlertText");
  if (!banner || !textEl) return;
  textEl.textContent = message;
  banner.classList.remove("hidden");
}

function switchYouTubeVideoMode(mode) {
  const resolved = mode === "script" || mode === "script-to-video"
    ? "script"
    : mode === "trending"
      ? "trending"
      : "ai";
  state.docCreationMode =
    resolved === "script" ? "script-to-video" : resolved === "trending" ? "trending" : "ai-research";

  const aiBtn = document.getElementById("ytModeAiBtn");
  const trendBtn = document.getElementById("ytModeTrendingBtn");
  const scriptBtn = document.getElementById("ytModeScriptBtn");

  aiBtn?.classList.toggle("active", resolved === "ai");
  aiBtn?.setAttribute("aria-selected", String(resolved === "ai"));
  trendBtn?.classList.toggle("active", resolved === "trending");
  trendBtn?.setAttribute("aria-selected", String(resolved === "trending"));
  scriptBtn?.classList.toggle("active", resolved === "script");
  scriptBtn?.setAttribute("aria-selected", String(resolved === "script"));

  document.getElementById("ytAiSetupPanel")?.classList.toggle("hidden", resolved !== "ai");
  document.getElementById("ytTrendingPanel")?.classList.toggle("hidden", resolved !== "trending");
  document.getElementById("ytScriptSetupPanel")?.classList.toggle("hidden", resolved !== "script");

  if (resolved === "trending" && (!state.trendingItems || state.trendingItems.length === 0)) {
    renderTrendingLongFormList();
  }
}

const TRENDING_STYLE_OPTIONS = [
  { id: "auto", label: "Auto Style" },
  { id: "motion-graphics", label: "Motion Pro" },
  { id: "cinematic-hybrid", label: "Hybrid" },
  { id: "animated-explainer", label: "Animated" },
  { id: "kinetic-editorial", label: "Editorial" },
  { id: "tech-blueprint", label: "Blueprint" },
  { id: "noir-chronicle", label: "Noir" },
  { id: "stylized-cartoon", label: "Pop Motion" },
];

function renderTrendingLongFormList() {
  const container = document.getElementById("trendingLongFormList");
  if (!container) return;

  const cat = state.trendingCategory || "all";
  const list = (state.trendingItems || []).filter((it) => {
    if (!it || it.status === "DISMISSED") return false;
    if (cat !== "all" && it.category && it.category !== cat) return false;
    return true;
  });

  if (list.length === 0) {
    container.innerHTML = `
      <div class="trend-empty">
        ${
          state.isScanningTrending
            ? "Scanning Google News, Wikipedia Most-Read &amp; Reddit for trending 3–5 minute video ideas..."
            : "Click <strong>Scan Trending</strong> to fetch live 3–5 minute video topics with zero API keys."
        }
      </div>
    `;
    return;
  }

  container.innerHTML = list
    .map((item) => {
      const styleVal = item.visualStyle || "cinematic-hybrid";
      const isPublished = item.status === "PUBLISHED";
      const dur = Number(item.durationMinutes) || 4;
      const optionsHtml = TRENDING_STYLE_OPTIONS.map(
        (opt) => `<option value="${opt.id}" ${opt.id === styleVal ? "selected" : ""}>${opt.label}</option>`
      ).join("");
      return `
        <article class="trend-card" data-trend-id="${escapeHtml(item.id)}">
          <div class="trend-card-top">
            <span class="trend-score-pill">SCORE ${escapeHtml(String(item.score || 70))}</span>
            <span class="trend-mode-pill">${escapeHtml(item.modeBadge || (dur + "m 16:9"))} · ${dur}m</span>
          </div>
          <h4 class="trend-card-title">${escapeHtml(item.title || item.topic)}</h4>
          <div class="trend-card-meta">
            <strong>${escapeHtml(item.source || "Trending")}</strong> · ${escapeHtml((item.summary || "").slice(0, 120))}
          </div>
          <div class="trend-card-controls">
            ${
              isPublished && item.youtubeUrl
                ? `<a href="${escapeHtml(item.youtubeUrl)}" target="_blank" rel="noopener noreferrer" class="pill-btn pill-soft" style="padding:6px 11px; font-size:11.5px;">Published ↗</a>`
                : `
                  <select class="sb-pill-select trend-style-select" data-trend-style="${escapeHtml(item.id)}" style="font-size:11.5px; padding:5px 9px;">
                    ${optionsHtml}
                  </select>
                  <button type="button" class="pill-btn pill-dark" style="padding:6px 12px; font-size:11.5px;" data-trend-publish="${escapeHtml(item.id)}">
                    Publish ${dur}m
                  </button>
                  <button type="button" class="pill-btn pill-outline" style="padding:6px 10px; font-size:11.5px;" data-trend-draft="${escapeHtml(item.id)}">
                    Edit
                  </button>
                  <button type="button" class="pill-btn pill-soft" style="padding:6px 9px; font-size:11.5px;" data-trend-dismiss="${escapeHtml(item.id)}" title="Dismiss">
                    ×
                  </button>
                `
            }
          </div>
        </article>
      `;
    })
    .join("");

  container.querySelectorAll("[data-trend-style]").forEach((sel) => {
    sel.addEventListener("change", () => {
      const id = sel.dataset.trendStyle;
      const found = (state.trendingItems || []).find((x) => x.id === id);
      if (found) found.visualStyle = sel.value;
    });
  });
  container.querySelectorAll("[data-trend-publish]").forEach((btn) => {
    btn.addEventListener("click", () => handlePublishTrendingItem(btn.dataset.trendPublish));
  });
  container.querySelectorAll("[data-trend-draft]").forEach((btn) => {
    btn.addEventListener("click", () => handleOpenTrendInEditor(btn.dataset.trendDraft));
  });
  container.querySelectorAll("[data-trend-dismiss]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.dataset.trendDismiss;
      state.trendingItems = (state.trendingItems || []).map((x) =>
        x.id === id ? { ...x, status: "DISMISSED" } : x
      );
      renderTrendingLongFormList();
    });
  });
}

async function handleScanTrendingTopics() {
  if (!requireAuth()) return;
  const statusEl = document.getElementById("trendStatusMsg");
  const btn = document.getElementById("trendScanBtn");
  state.isScanningTrending = true;
  if (btn) btn.disabled = true;
  if (statusEl) statusEl.textContent = "Scanning live trending sources...";
  renderTrendingLongFormList();

  try {
    const res = await fetch("/api/trending-longform", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({
        action: "scan",
        category: state.trendingCategory || "all",
        limit: 12,
        excludeKeys: state.trendingPublishedKeys || [],
      }),
    });
    const data = await res.json();
    if (!res.ok || !data?.ok) throw new Error(data?.error || `HTTP ${res.status}`);

    state.trendingItems = Array.isArray(data.items) ? data.items : [];
    state.trendingSourcesChecked = Array.isArray(data.sourcesChecked) ? data.sourcesChecked : [];
    if (statusEl) {
      statusEl.textContent = `Found ${state.trendingItems.length} topics (${state.trendingSourcesChecked.join(", ") || "live feeds"}).`;
    }
    showToast(`Found ${state.trendingItems.length} trending 3–5 min topics!`, "success");
  } catch (err) {
    if (statusEl) statusEl.textContent = `Scan failed: ${err.message}`;
    showToast(`Trending scan failed: ${err.message}`, "error");
  } finally {
    state.isScanningTrending = false;
    if (btn) btn.disabled = false;
    renderTrendingLongFormList();
  }
}

async function handleCloudScoutTrending() {
  if (!requireAuth()) return;
  const ok = await triggerWorkflow({
    action: "scout-trending-video",
    news_category: state.trendingCategory || "all",
  });
  if (ok) {
    showDocQueueAlert("Cloud scout dispatched for trending 3–5 min topics.");
    showToast("Cloud trending scout started in background.", "success");
  }
}

async function handlePublishTrendingItem(trendId) {
  if (!requireAuth()) return;
  const item = (state.trendingItems || []).find((x) => x.id === trendId);
  if (!item) return;

  const visualStyle = item.visualStyle || "auto";
  const duration = Number(item.durationMinutes) || 4;
  const privacy = document.getElementById("docPrivacySelect")?.value || "public";
  const ok = await triggerWorkflow({
    action: "render-documentary",
    doc_config: JSON.stringify({
      topic: item.topic || item.title,
      duration,
      tone: item.tone || "prestige",
      visual_style: visualStyle,
      thumb_mood: "auto",
    }),
    privacy_status: privacy,
  });

  if (ok) {
    addActiveTrack({
      id: `trk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      action: "render-documentary",
      format: "documentary",
      title: item.title || item.topic,
      streamerName: item.source || "Trending 3–5m",
      proposalId: item.id,
      dispatchedAtMs: Date.now(),
      matchedRunId: null,
      status: "dispatching",
      youtubeUrl: "",
      completedAtMs: null,
    });
    showDocQueueAlert(`Queued ${duration}m video in background: "${(item.title || item.topic).slice(0, 62)}"`);
    showToast(`Queued "${(item.topic || item.title).slice(0, 40)}" in background!`, "success");
  }
}

async function handleAutoPublishTopTrend() {
  if (!requireAuth()) return;
  const privacy = document.getElementById("docPrivacySelect")?.value || "public";
  const ok = await triggerWorkflow({
    action: "autopilot-trending-video",
    news_category: state.trendingCategory || "all",
    privacy_status: privacy,
  });
  if (ok) {
    showDocQueueAlert("Auto-publishing top trending 3–5 min video in background.");
    showToast("Trending 3–5m autopilot dispatched!", "success");
  }
}

function handleOpenTrendInEditor(trendId) {
  const item = (state.trendingItems || []).find((x) => x.id === trendId);
  if (!item) return;
  switchYouTubeVideoMode("ai");
  const topicInput = document.getElementById("docTopicInput");
  if (topicInput) topicInput.value = item.topic || item.title || "";
  const styleSelect = document.getElementById("docVisualStyleSelect");
  if (styleSelect && item.visualStyle) styleSelect.value = item.visualStyle;
  const toneSelect = document.getElementById("docToneSelect");
  if (toneSelect && item.tone) toneSelect.value = item.tone;
  state.docDurationMinutes = Number(item.durationMinutes) || 4;
  document.querySelectorAll("#docDurationChips .streamer-chip").forEach((b) => {
    b.classList.toggle("selected", Number(b.dataset.docdur) === state.docDurationMinutes);
  });
  showToast("Loaded into Research & Draft editor.", "info");
}

function updateScriptWordCounter() {
  const txt = document.getElementById("scriptBodyInput")?.value || "";
  const words = txt.trim() ? txt.trim().split(/\s+/).length : 0;
  const mins = (words / 145).toFixed(1);
  const metaEl = document.getElementById("scriptWordMeta");
  if (metaEl) metaEl.textContent = `${words} words · ~${mins} min`;
}

async function handleBuildScriptToVideo() {
  if (!requireAuth()) return;
  const topic = document.getElementById("scriptTitleInput")?.value?.trim() || "";
  const scriptText = document.getElementById("scriptBodyInput")?.value?.trim() || "";
  const customMediaUrls = document.getElementById("scriptMediaUrlsInput")?.value?.trim() || "";
  if (!topic) {
    showToast("Enter a YouTube video title first.", "error");
    return;
  }
  const wordCount = scriptText ? scriptText.split(/\s+/).length : 0;
  if (wordCount < 20) {
    showToast("Paste a longer script (at least 20 words) to compile video findings.", "error");
    return;
  }

  const btn = document.getElementById("scriptBuildBtn");
  const statusEl = document.getElementById("scriptStatusMsg");
  if (btn) btn.disabled = true;
  if (statusEl) {
    statusEl.textContent = "Splitting script & deep-searching Google, X, Instagram, TikTok & YouTube for matching videos…";
  }

  try {
    const res = await fetch("/api/documentary", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({
        action: "script-to-video",
        topic,
        scriptText,
        customMediaUrls,
        videoFormat: document.getElementById("scriptFormatSelect")?.value || "video-essay",
        tone: document.getElementById("scriptToneSelect")?.value || "investigative",
        thumbMood: "auto",
      }),
    });
    const data = await res.json();
    if (!res.ok || !data?.ok || !data?.doc) {
      throw new Error(data?.error || `HTTP ${res.status}`);
    }
    state.activeDoc = data.doc;
    renderDocumentaryDossier();
    handleDesignProThumbnail();
    const sPosts = (data.doc.research?.socialPosts || []).length;
    const sVids = (data.doc.research?.socialVideoUrls || []).length;
    const chLen = (data.doc.chapters || []).length;
    if (statusEl) {
      statusEl.textContent = `Compiled ${chLen} chapters · ${sPosts} social findings · ${sVids} video clips queued across X, IG, TikTok & YouTube.`;
    }
    showToast("Script compiled with deep social & video findings!", "success");
  } catch (err) {
    if (statusEl) statusEl.textContent = `Compile failed: ${err.message}`;
    showToast(`Compile failed: ${err.message}`, "error");
  } finally {
    if (btn) btn.disabled = false;
  }
}

const CHECKPOINT_STAGE_LIST = ["research", "thumbnail", "media", "voiceover", "render", "upload"];

function buildCheckpointChipsHtml(ckpt, pausedStage = "") {
  const doneSet = new Set(Array.isArray(ckpt?.completedStages) ? ckpt.completedStages : []);
  const activePaused = pausedStage || ckpt?.pausedStage || "";
  return `<div class="ckpt-stage-strip">${CHECKPOINT_STAGE_LIST.map((st) => {
    if (doneSet.has(st)) {
      return `<span class="ckpt-pill done">✓ ${escapeHtml(st)}</span>`;
    }
    if (st === activePaused) {
      return `<span class="ckpt-pill paused">⏸ ${escapeHtml(st)}</span>`;
    }
    return `<span class="ckpt-pill pending">${escapeHtml(st)}</span>`;
  }).join("")}</div>`;
}

async function handleResumeDocumentary(docId) {
  if (!requireAuth()) return;
  showToast("Refreshing latest fixes & checkpoints…", "info");
  try {
    await refreshAll();
  } catch {}

  const doc = (state.documentaries || []).find((x) => x.id === docId) || state.activeDoc;
  if (!doc) {
    showToast("Could not find paused video record after refresh.", "error");
    return;
  }
  const ckpt = state.checkpoints?.jobs?.[docId] || null;
  const resumeStage =
    ckpt?.pausedStage ||
    doc.pausedStage ||
    CHECKPOINT_STAGE_LIST.find((s) => !(ckpt?.completedStages || []).includes(s)) ||
    "checkpoint";
  const privacy = document.getElementById("docPrivacySelect")?.value || "public";

  try {
    const ok = await triggerWorkflow({
      action: "render-documentary",
      doc_config: JSON.stringify({
        doc_id: doc.id,
        topic: doc.topic,
        duration: doc.durationMinutes || 5,
        tone: doc.tone || "investigative",
        thumb_mood: doc.thumbMood || "auto",
        resume: true,
      }),
      privacy_status: privacy,
    });
    if (ok) {
      addActiveTrack({
        id: `trk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        action: "render-documentary",
        format: "documentary",
        title: `${doc.youtubeTitle || doc.topic} (Resuming)`,
        streamerName: doc.canonicalTitle || doc.topic,
        proposalId: doc.id,
        dispatchedAtMs: Date.now(),
        matchedRunId: null,
        status: "dispatching",
        youtubeUrl: "",
        completedAtMs: null,
      });
      navigateTo("tracker");
      renderTracker();
      updateLiveClocks();
      showToast(`Resuming "${doc.youtubeTitle || doc.topic}" from ${resumeStage}…`, "success");
      setTimeout(refreshAll, 2500);
    }
  } catch (err) {
    showToast(`Resume failed: ${err.message}`, "error");
  }
}

function renderSavedDocumentaries() {
  const container = document.getElementById("docSavedList");
  if (!container) return;
  const list = Array.isArray(state.documentaries) ? state.documentaries : [];
  if (list.length === 0) {
    container.innerHTML = `<div class="empty-msg">No saved YouTube videos yet. Enter a topic or paste a script above to build your first 16:9 video.</div>`;
    return;
  }
  container.innerHTML = list
    .slice(0, 12)
    .map((d) => {
      const modeTag =
        d.creationMode === "script-to-video"
          ? "SCRIPT-TO-VIDEO"
          : String(d.videoFormat || "DOCUMENTARY").toUpperCase().replace(/-/g, " ");
      const ckpt = state.checkpoints?.jobs?.[d.id] || null;
      const isPaused = d.status === "PAUSED" || ckpt?.status === "PAUSED";
      const pausedStage = d.pausedStage || ckpt?.pausedStage || "";
      const pauseReason = d.pauseReason || ckpt?.pauseReason || "";
      const progressHtml =
        ckpt || isPaused
          ? `${buildCheckpointChipsHtml(ckpt, isPaused ? pausedStage : "")}${
              isPaused && pauseReason
                ? `<div class="ckpt-pause-reason">Paused: ${escapeHtml(pauseReason)}</div>`
                : ""
            }`
          : "";
      return `
      <div class="history-row" style="align-items:center">
        <div>
          <strong>${escapeHtml(d.youtubeTitle || d.topic)}</strong>
          <div class="mono" style="font-size:11.5px; color:var(--muted)">
            ${escapeHtml(d.status || "DRAFT")} · ${escapeHtml(modeTag)} · ${Number(d.durationMinutes || 5)}m 16:9
          </div>
          ${progressHtml}
        </div>
        <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap">
          ${
            isPaused
              ? `<button type="button" class="pill-btn pill-dark doc-resume-btn" data-docid="${escapeHtml(d.id)}" style="padding:6px 12px; font-size:12px">▶ Refresh &amp; Resume</button>`
              : ""
          }
          <button type="button" class="pill-btn pill-soft doc-load-btn" data-docid="${escapeHtml(d.id)}" style="padding:6px 12px; font-size:12px">Load</button>
          <button type="button" class="pill-btn pill-soft doc-edit-btn" data-docedit="${escapeHtml(d.id)}" style="padding:6px 12px; font-size:12px">Edit</button>
          ${
            d.youtubeUrl
              ? `<a href="${escapeHtml(d.youtubeUrl)}" target="_blank" rel="noopener noreferrer" class="pill-btn pill-dark" style="padding:6px 12px; font-size:12px">Watch ↗</a>`
              : ""
          }
        </div>
      </div>
    `;
    })
    .join("");

  container.querySelectorAll(".doc-resume-btn").forEach((btn) => {
    btn.addEventListener("click", () => handleResumeDocumentary(btn.dataset.docid));
  });

  container.querySelectorAll(".doc-edit-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const found = (state.documentaries || []).find((x) => x.id === btn.dataset.docedit);
      if (found) window.QabVideoEditor?.openDocumentaryInEditor?.(JSON.parse(JSON.stringify(found)));
    });
  });

  container.querySelectorAll(".doc-load-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const found = (state.documentaries || []).find((x) => x.id === btn.dataset.docid);
      if (found) {
        state.activeDoc = JSON.parse(JSON.stringify(found));
        renderDocumentaryDossier();
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    });
  });
}

function openStudioSettings() {
  const modal = document.getElementById("studioSettingsModal");
  if (!modal) return;
  modal.classList.remove("hidden");
  modal.setAttribute("aria-hidden", "false");
}

function closeStudioSettings() {
  const modal = document.getElementById("studioSettingsModal");
  if (!modal) return;
  modal.classList.add("hidden");
  modal.setAttribute("aria-hidden", "true");
}

function bindDocumentaryEvents() {
  document.querySelectorAll("#docTypeChips .streamer-chip").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.docSubjectType = btn.dataset.doctype || "auto";
      document.querySelectorAll("#docTypeChips .streamer-chip").forEach((b) => {
        b.classList.toggle("selected", b === btn);
      });
    });
  });

  document.querySelectorAll("#docDurationChips .streamer-chip").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.docDurationMinutes = Number(btn.dataset.docdur) || 5;
      document.querySelectorAll("#docDurationChips .streamer-chip").forEach((b) => {
        b.classList.toggle("selected", b === btn);
      });
    });
  });

  document.getElementById("ytModeAiBtn")?.addEventListener("click", () => switchYouTubeVideoMode("ai"));
  document.getElementById("ytModeTrendingBtn")?.addEventListener("click", () => switchYouTubeVideoMode("trending"));
  document.getElementById("ytModeScriptBtn")?.addEventListener("click", () => switchYouTubeVideoMode("script"));
  document.getElementById("trendScanBtn")?.addEventListener("click", handleScanTrendingTopics);
  document.getElementById("trendCloudScoutBtn")?.addEventListener("click", handleCloudScoutTrending);
  document.getElementById("trendAutoPublishBtn")?.addEventListener("click", handleAutoPublishTopTrend);
  document.querySelectorAll("#trendingCategoryChips .streamer-chip").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.trendingCategory = btn.dataset.trendcat || "all";
      document.querySelectorAll("#trendingCategoryChips .streamer-chip").forEach((b) => {
        b.classList.toggle("selected", b === btn);
      });
      renderTrendingLongFormList();
    });
  });
  document.getElementById("scriptBodyInput")?.addEventListener("input", updateScriptWordCounter);
  document.getElementById("scriptBuildBtn")?.addEventListener("click", handleBuildScriptToVideo);
  document.getElementById("docResearchBtn")?.addEventListener("click", () => handleResearchDocumentary());
  document.getElementById("docBrowseSearchBtn")?.addEventListener("click", () => handleResearchDocumentary({ forcePopup: true }));
  document.getElementById("closeDocDisambigBtn")?.addEventListener("click", closeDocDisambigModal);
  document.getElementById("docCancelDisambigBtn")?.addEventListener("click", closeDocDisambigModal);
  document.getElementById("docUseExactQueryBtn")?.addEventListener("click", () => {
    closeDocDisambigModal();
    handleResearchDocumentary({ forceAutoPick: true });
  });
  document.getElementById("docDisambigModal")?.addEventListener("click", (e) => {
    if (e.target?.id === "docDisambigModal") closeDocDisambigModal();
  });
  document.getElementById("docTopicInput")?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      handleResearchDocumentary();
    }
  });
  document.getElementById("docTitleInput")?.addEventListener("input", updateDocThumbPreview);
  document.getElementById("docThumbWordInput")?.addEventListener("input", updateDocThumbPreview);
  document.getElementById("docRedesignThumbBtn")?.addEventListener("click", () => handleDesignProThumbnail({ forceNewSeed: true }));
  document.getElementById("docThumbModeGen")?.addEventListener("click", () => setDocThumbMode("generated", { triggerDesign: true }));
  document.getElementById("docThumbModeCustom")?.addEventListener("click", () => setDocThumbMode("custom"));
  document.getElementById("docThumbModeFrame")?.addEventListener("click", () => setDocThumbMode("video-frame"));
  const fileIn = document.getElementById("docCustomThumbFile");
  const dropzone = document.getElementById("docThumbDropzone");
  document.getElementById("docCustomThumbBrowseBtn")?.addEventListener("click", () => fileIn?.click());
  dropzone?.addEventListener("click", () => fileIn?.click());
  fileIn?.addEventListener("change", (e) => {
    const f = e.target?.files?.[0];
    if (f) handleCustomThumbFile(f);
  });
  dropzone?.addEventListener("dragover", (e) => {
    e.preventDefault();
    dropzone.classList.add("drag-over");
  });
  dropzone?.addEventListener("dragleave", () => dropzone.classList.remove("drag-over"));
  dropzone?.addEventListener("drop", (e) => {
    e.preventDefault();
    dropzone.classList.remove("drag-over");
    const f = e.dataTransfer?.files?.[0];
    if (f) handleCustomThumbFile(f);
  });
  document.getElementById("docCustomThumbClearBtn")?.addEventListener("click", () => {
    if (state.activeDoc?.thumbnail) {
      delete state.activeDoc.thumbnail.customThumbDataUrl;
      delete state.activeDoc.thumbnail.customThumbRepoPath;
    }
    if (fileIn) fileIn.value = "";
    renderCustomThumbPreview();
  });
  document.getElementById("docSaveDraftBtn")?.addEventListener("click", async () => {
    try {
      await saveDocumentaryToRepo("DRAFT");
      showToast("Documentary draft saved!", "success");
    } catch (err) {
      showToast(`Save failed: ${err.message}`, "error");
    }
  });
  document.getElementById("docPublishBtn")?.addEventListener("click", handlePublishDocumentary);

  document.getElementById("studioSettingsBtn")?.addEventListener("click", openStudioSettings);
  document.getElementById("closeStudioSettingsBtn")?.addEventListener("click", closeStudioSettings);
  document.getElementById("studioSettingsModal")?.addEventListener("click", (e) => {
    if (e.target?.id === "studioSettingsModal") closeStudioSettings();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeStudioSettings();
  });
}

function normalizeWisdomUrlKey(rawUrl = "") {
  const s = String(rawUrl || "").trim();
  if (!s) return "";
  try {
    const u = new URL(s);
    const host = u.hostname.toLowerCase().replace(/^www\./, "");
    if (host === "youtu.be") {
      const id = u.pathname.replace(/^\/+|\/+$/g, "").split("/")[0];
      if (id) return `https://www.youtube.com/watch?v=${id.toLowerCase()}`;
    }
    if (host.endsWith("youtube.com")) {
      const shortsM = u.pathname.match(/^\/shorts\/([A-Za-z0-9_-]+)/i);
      if (shortsM) return `https://www.youtube.com/watch?v=${shortsM[1].toLowerCase()}`;
      const v = u.searchParams.get("v");
      if (v) return `https://www.youtube.com/watch?v=${v.toLowerCase()}`;
    }
    if (host.includes("pinterest.")) {
      const pinM = u.pathname.match(/\/pin\/(\d+)/i);
      if (pinM) return `https://www.pinterest.com/pin/${pinM[1]}`;
    }
    u.hash = "";
    return `${u.protocol}//${host}${u.pathname.replace(/\/+$/, "")}${u.search}`.toLowerCase();
  } catch {
    return s.toLowerCase().replace(/#.*$/, "").replace(/\/+$/, "");
  }
}

function getWisdomPublishedUrlSet() {
  const set = new Set();
  for (const u of state.wisdomPublishedUrls || []) {
    const k = normalizeWisdomUrlKey(u);
    if (k) set.add(k);
  }
  for (const x of state.wisdomItems || []) {
    if (String(x?.status || "").toUpperCase() === "PUBLISHED" || Boolean(x?.youtubeUrl)) {
      const k = normalizeWisdomUrlKey(x?.sourceUrl || "");
      if (k) set.add(k);
    }
  }
  return set;
}

function renderWisdomQueueAlert() {
  const banner = document.getElementById("wisdomQueueAlert");
  const textEl = document.getElementById("wisdomQueueAlertText");
  if (!banner || !textEl) return;

  const activeWisdomTracks = (state.activeTracks || []).filter(
    (t) =>
      t?.action === "publish-wisdom" &&
      t?.status !== "completed" &&
      t?.status !== "failed"
  );
  const matchedRunIds = new Set(activeWisdomTracks.map((t) => t.matchedRunId).filter(Boolean));
  const extraRuns = (state.activeRuns || []).filter(
    (r) =>
      !matchedRunIds.has(r.id) &&
      /wisdom/i.test(String(r.display_title || r.name || ""))
  );
  const totalActive = activeWisdomTracks.length + extraRuns.length;

  if (totalActive === 0) {
    banner.classList.add("hidden");
    return;
  }

  const latestTitle =
    activeWisdomTracks[0]?.title ||
    extraRuns[0]?.display_title ||
    "Wisdom video";
  banner.classList.remove("hidden");
  textEl.textContent = `In Queue (${totalActive} posting in background): ${latestTitle} — stay here and keep working.`;
}

async function saveWisdomQueueToRepo(nextItems, extraPublishedUrls = []) {
  const latest = await readRepoFile("_queue/wisdom.json").catch(() => ({
    text: "{\"items\":[],\"publishedUrls\":[]}",
    sha: null,
  }));
  let latestParsed = {};
  try {
    latestParsed = JSON.parse(latest.text || "{}");
  } catch {}
  const pubSet = new Set();
  for (const u of [
    ...(Array.isArray(latestParsed?.publishedUrls) ? latestParsed.publishedUrls : []),
    ...(state.wisdomPublishedUrls || []),
    ...(Array.isArray(extraPublishedUrls) ? extraPublishedUrls : []),
  ]) {
    const k = normalizeWisdomUrlKey(u);
    if (k) pubSet.add(k);
  }
  const cleaned = (Array.isArray(nextItems) ? nextItems : []).slice(0, 40);
  for (const row of cleaned) {
    if (String(row?.status || "").toUpperCase() === "PUBLISHED" || Boolean(row?.youtubeUrl)) {
      const k = normalizeWisdomUrlKey(row?.sourceUrl || "");
      if (k) pubSet.add(k);
    }
  }
  const publishedUrls = Array.from(pubSet).slice(0, 500);
  await ghApi(`/contents/_queue/wisdom.json`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      message: `chore(studio): update wisdom queue (${cleaned.length} items) [skip ci]`,
      content: encodeBase64Utf8(
        JSON.stringify({ updatedAt: new Date().toISOString(), items: cleaned, publishedUrls }, null, 2)
      ),
      ...(latest.sha ? { sha: latest.sha } : {}),
      branch: CONFIG.branch,
    }),
  });
  state.wisdomItems = cleaned;
  state.wisdomPublishedUrls = publishedUrls;
  renderWisdomFeed();
}

function updateWisdomCompileBar() {
  const bar = document.getElementById("wisdomCompileBar");
  const meta = document.getElementById("wisdomCompileMeta");
  if (!bar) return;
  const selIds = Array.isArray(state.wisdomSelectedIds) ? state.wisdomSelectedIds : [];
  if (selIds.length < 2) {
    bar.classList.add("hidden");
    return;
  }
  bar.classList.remove("hidden");
  const chosen = selIds
    .map((id) => (state.wisdomItems || []).find((x) => x.id === id))
    .filter(Boolean);
  const estSec = chosen.reduce((sum, x) => sum + (Number(x.durationSec) || 28), 0);
  const fmtSel = document.getElementById("wisdomCompileFormatSelect");
  if (fmtSel && estSec > 58 && fmtSel.value === "short") {
    fmtSel.value = "long";
  }
  if (meta) {
    meta.textContent = `${chosen.length} clips selected · ~${Math.max(1, Math.round(estSec))}s total${estSec > 58 ? " (Long Video recommended)" : ""}`;
  }
}

function renderWisdomFeed() {
  const container = document.getElementById("wisdomFeedContainer");
  if (!container) return;

  renderWisdomQueueAlert();

  if (!state.authenticated) {
    updateWisdomCompileBar();
    container.innerHTML = `
      <div class="empty-card">
        <div class="empty-title">Unlock Studio to scan Pinterest, Instagram, Facebook &amp; YouTube</div>
        <p class="empty-desc">Your inspirational speeches and life lessons stay in crisp original color with synced captions and portrait thumbnails.</p>
        <button type="button" class="pill-btn pill-dark" onclick="openAuthModal()">Unlock Studio</button>
      </div>
    `;
    return;
  }

  const publishedSet = getWisdomPublishedUrlSet();
  const queuedIdSet = new Set(state.wisdomQueuedIds || []);
  const allItems = (Array.isArray(state.wisdomItems) ? state.wisdomItems : []).filter((x) => {
    const st = String(x?.status || "").toUpperCase();
    if (st === "PUBLISHED" || st === "QUEUED" || Boolean(x?.youtubeUrl)) return false;
    if (queuedIdSet.has(x?.id)) return false;
    const urlKey = normalizeWisdomUrlKey(x?.sourceUrl || "");
    if (urlKey && publishedSet.has(urlKey)) return false;
    return true;
  });

  const visibleIdSet = new Set(allItems.map((x) => x.id));
  state.wisdomSelectedIds = (state.wisdomSelectedIds || []).filter((id) => visibleIdSet.has(id));
  updateWisdomCompileBar();

  const filtered =
    state.wisdomVibe === "all"
      ? allItems
      : allItems.filter((x) => !x.vibe || x.vibe === "all" || x.vibe === state.wisdomVibe);

  if (filtered.length === 0) {
    container.innerHTML = `
      <div class="empty-card">
        <div class="empty-title">No unposted wisdom clips in queue</div>
        <p class="empty-desc">Already-posted clips are hidden automatically. Click Scan Clips for fresh speeches &amp; life lessons, or paste a pin.it / Instagram / YouTube link above.</p>
      </div>
    `;
    return;
  }

  const selSet = new Set(state.wisdomSelectedIds || []);
  container.innerHTML = `<div class="wisdom-grid">${filtered
    .map((item) => {
      const selected = selSet.has(item.id);
      const sec = Number(item.durationSec || 0);
      const advice = item.formatAdvice || {};
      const durBadge = sec > 0 ? `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}` : "Native";
      const showLongBtn = sec > 62;
      return `
      <article class="wisdom-card ${selected ? "selected" : ""}">
        <div class="wisdom-thumb-wrap">
          ${
            item.thumbnailUrl
              ? `<img src="${escapeHtml(item.thumbnailUrl)}" alt="" loading="lazy" />`
              : `<div class="wisdom-thumb-fallback">${escapeHtml(item.speaker || "WISDOM")}</div>`
          }
          <span class="wisdom-plat-tag">${escapeHtml(String(item.platform || "web").toUpperCase())}</span>
          <span class="wisdom-duration-pill mono">${escapeHtml(durBadge)}</span>
          <button type="button" class="wisdom-select-btn ${selected ? "active" : ""}" data-widselect="${escapeHtml(item.id)}" title="Include in Countdown Compilation">
            ${selected ? "Selected" : "+ Countdown"}
          </button>
        </div>
        <div class="wisdom-card-body">
          <div class="wisdom-speaker-row">
            <strong>${escapeHtml(item.speaker || "Reflection")}</strong>
            <span class="doc-mini-badge">${escapeHtml(advice.badge || "Ready")}</span>
          </div>
          <h3 class="wisdom-card-title">${escapeHtml(item.title || "Wisdom Speech Clip")}</h3>
          ${advice.detail ? `<p class="wisdom-advice-text">${escapeHtml(advice.detail)}</p>` : ""}
          <div class="wisdom-card-actions">
            <button type="button" class="pill-btn pill-dark wisdom-pub-short" data-widpub="${escapeHtml(item.id)}" style="padding:7px 13px; font-size:12px">
              ${showLongBtn ? "Short Cut" : "Post HD Short"}
            </button>
            <button type="button" class="pill-btn pill-soft wisdom-edit-btn" data-widedit="${escapeHtml(item.id)}" style="padding:7px 11px; font-size:12px">Edit</button>
            ${
              showLongBtn
                ? `<button type="button" class="pill-btn pill-outline wisdom-pub-long" data-widlong="${escapeHtml(item.id)}" style="padding:7px 12px; font-size:12px">Long 16:9</button>`
                : ""
            }
            ${
              item.youtubeUrl
                ? `<a href="${escapeHtml(item.youtubeUrl)}" target="_blank" rel="noopener noreferrer" class="pill-btn pill-soft" style="padding:7px 11px; font-size:12px">Watch ↗</a>`
                : `<a href="${escapeHtml(item.sourceUrl)}" target="_blank" rel="noopener noreferrer" class="pill-btn pill-soft" style="padding:7px 11px; font-size:12px">Source ↗</a>`
            }
            <button type="button" class="pill-btn pill-soft wisdom-del-btn" data-widdel="${escapeHtml(item.id)}" style="padding:7px 10px; font-size:12px" title="Remove">×</button>
          </div>
        </div>
      </article>
    `;
    })
    .join("")}</div>`;

  container.querySelectorAll("[data-widedit]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const found = (state.wisdomItems || []).find((x) => x.id === btn.dataset.widedit);
      if (found) window.QabVideoEditor?.openWisdomInEditor?.(found, Number(found.durationSec || 0) > 62 ? "long" : "short");
    });
  });
  container.querySelectorAll("[data-widselect]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.dataset.widselect;
      const cur = new Set(state.wisdomSelectedIds || []);
      if (cur.has(id)) cur.delete(id);
      else if (cur.size < 8) cur.add(id);
      else showToast("Max 8 clips per countdown compilation (7 min cap).", "error");
      state.wisdomSelectedIds = Array.from(cur);
      renderWisdomFeed();
    });
  });

  container.querySelectorAll("[data-widpub]").forEach((btn) => {
    btn.addEventListener("click", () => handlePublishWisdomSingle(btn.dataset.widpub, "short"));
  });

  container.querySelectorAll("[data-widlong]").forEach((btn) => {
    btn.addEventListener("click", () => handlePublishWisdomSingle(btn.dataset.widlong, "long"));
  });

  container.querySelectorAll("[data-widdel]").forEach((btn) => {
    btn.addEventListener("click", () => handleRemoveWisdomItem(btn.dataset.widdel));
  });
}

async function handleScanWisdom() {
  if (!requireAuth() || state.isScanningWisdom) return;
  state.isScanningWisdom = true;
  const btn = document.getElementById("wisdomScanBtn");
  const statusEl = document.getElementById("wisdomStatusMsg");
  if (btn) btn.disabled = true;
  if (statusEl) statusEl.textContent = "Scanning Pinterest, Dailymotion, YouTube & social reels...";

  try {
    const res = await fetch("/api/wisdom", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({ action: "scan", vibe: state.wisdomVibe || "all", limit: 10 }),
    });
    const data = await res.json();
    if (!res.ok || !data?.ok) throw new Error(data?.error || `HTTP ${res.status}`);

    const existing = Array.isArray(state.wisdomItems) ? [...state.wisdomItems] : [];
    const seen = new Set([
      ...existing.map((x) => normalizeWisdomUrlKey(x?.sourceUrl || "")),
      ...getWisdomPublishedUrlSet(),
    ]);
    seen.delete("");
    let added = 0;
    for (const item of data.items || []) {
      const key = normalizeWisdomUrlKey(item?.sourceUrl || "");
      if (key && !seen.has(key)) {
        seen.add(key);
        existing.unshift(item);
        added++;
      }
    }
    await saveWisdomQueueToRepo(existing);
    if (statusEl) statusEl.textContent = `Found ${(data.items || []).length} clips (${added} added to Studio).`;
    showToast(`Added ${added} wisdom speech clips.`, "success");
  } catch (err) {
    if (statusEl) statusEl.textContent = `Scan failed: ${err.message}`;
    showToast(`Scan failed: ${err.message}`, "error");
  } finally {
    state.isScanningWisdom = false;
    if (btn) btn.disabled = false;
  }
}

async function handleImportWisdomUrl() {
  if (!requireAuth()) return;
  const inp = document.getElementById("wisdomUrlInput");
  const statusEl = document.getElementById("wisdomStatusMsg");
  const url = inp?.value?.trim() || "";
  if (!url) {
    showToast("Paste a Pinterest (pin.it), Instagram, Facebook, or YouTube URL.", "error");
    return;
  }
  const btn = document.getElementById("wisdomImportBtn");
  if (btn) btn.disabled = true;
  if (statusEl) statusEl.textContent = "Inspecting link & extracting video metadata...";

  try {
    const res = await fetch("/api/wisdom", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({ action: "import", url, vibe: state.wisdomVibe || "real-talk" }),
    });
    const data = await res.json();
    if (!res.ok || !data?.ok || !data.item) throw new Error(data?.error || `HTTP ${res.status}`);

    const itemUrlKey = normalizeWisdomUrlKey(data.item.sourceUrl || "");
    if (itemUrlKey && getWisdomPublishedUrlSet().has(itemUrlKey)) {
      if (inp) inp.value = "";
      if (statusEl) statusEl.textContent = "This video has already been posted and was skipped.";
      showToast("This video was already posted — skipped so it won't show again.", "info");
      return;
    }

    const next = [data.item, ...(state.wisdomItems || []).filter((x) => normalizeWisdomUrlKey(x.sourceUrl) !== itemUrlKey)];
    await saveWisdomQueueToRepo(next);
    if (inp) inp.value = "";
    if (statusEl) statusEl.textContent = data.item.formatAdvice?.detail || "Clip added.";
    showToast("Clip added to Wisdom Studio.", "success");
  } catch (err) {
    if (statusEl) statusEl.textContent = `Import failed: ${err.message}`;
    showToast(`Import failed: ${err.message}`, "error");
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function handleRemoveWisdomItem(id) {
  if (!requireAuth() || !id) return;
  try {
    state.wisdomSelectedIds = (state.wisdomSelectedIds || []).filter((x) => x !== id);
    await saveWisdomQueueToRepo((state.wisdomItems || []).filter((x) => x.id !== id));
  } catch (err) {
    showToast(`Remove failed: ${err.message}`, "error");
  }
}

const MOTION_PREVIEW_META = {
  "original": { badge: "HD", caption: "Clean full-color footage with synced word-by-word captions" },
  "motion-graphics": { badge: "3D HUD", caption: "Shotcraft ticker wall + rotating 3D ring + odometer KPI + blur-in text" },
  "animated-story": { badge: "3D PRO", caption: "Amber volumetric light pillars + lagged ClipHeroCard + flash-cut bloom" },
  "kinetic-minimal": { badge: "3D STOIC", caption: "Faceted rotating dimensional ring + crisp editorial blur-in quotes" },
  "vintage-dossier": { badge: "DOSSIER", caption: "Walnut desk + split-flap calendar + brass d3-geo globe + red string" },
  "editorial-explainer": { badge: "EXPLAINER", caption: "Radial anomaly grid + typing chat thread + 3-node causal loop + chapter bar" },
};

let motionPreviewRafId = 0;
let motionPreviewState = { style: "motion-graphics", aspect: "9:16", startedAt: 0 };

function stopMotionStylePreview() {
  if (motionPreviewRafId) {
    cancelAnimationFrame(motionPreviewRafId);
    motionPreviewRafId = 0;
  }
}

function drawMotionPreviewFrame(ctx, w, h, styleId, tSec) {
  ctx.clearRect(0, 0, w, h);

  if (styleId === "vintage-dossier") {
    // Mahogany desk + split-flap calendar + brass globe + red detective string
    const g = ctx.createRadialGradient(w * 0.42, h * 0.4, 12, w * 0.5, h * 0.5, Math.max(w, h) * 0.72);
    g.addColorStop(0, "#3a281c");
    g.addColorStop(1, "#120c08");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // Split-flap card
    const cx = w * 0.34, cy = h * 0.48;
    const cw = Math.min(w * 0.42, 165), ch = cw * 0.64;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-0.04 + Math.sin(tSec * 1.1) * 0.015);
    ctx.fillStyle = "rgba(0,0,0,0.45)";
    ctx.fillRect(-cw / 2 + 6, -ch / 2 + 8, cw, ch);
    ctx.fillStyle = "#1b1612";
    ctx.strokeStyle = "rgba(239,230,210,0.22)";
    ctx.lineWidth = 1.5;
    ctx.fillRect(-cw / 2, -ch / 2, cw, ch);
    ctx.strokeRect(-cw / 2, -ch / 2, cw, ch);
    const months = ["JAN", "FEB", "MAR", "APR"];
    const mIdx = Math.floor(tSec * 0.9) % months.length;
    ctx.fillStyle = "#efe6d2";
    ctx.font = `700 ${Math.round(ch * 0.34)}px Georgia, serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(months[mIdx] + " 02", 0, -ch * 0.14);
    ctx.fillText("1982", 0, ch * 0.24);
    ctx.fillStyle = "#0e0b09";
    ctx.fillRect(-cw / 2 + 6, -1, cw - 12, 2);
    ctx.restore();

    // Brass wireframe globe
    const gx = w * 0.72, gy = h * 0.46, gr = Math.min(w, h) * 0.19;
    ctx.save();
    ctx.beginPath();
    ctx.arc(gx, gy, gr, 0, Math.PI * 2);
    ctx.fillStyle = "#d9cfba";
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = "#b8903e";
    ctx.stroke();
    ctx.clip();
    ctx.strokeStyle = "rgba(42,33,24,0.28)";
    ctx.lineWidth = 1;
    for (let i = -2; i <= 2; i++) {
      ctx.beginPath();
      const offset = ((tSec * 0.4 + i * 0.22) % 1 - 0.5) * gr * 2.2;
      ctx.ellipse(gx + offset * 0.45, gy, Math.abs(gr * 0.36) + 4, gr, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(gx - gr * 0.25, gy - gr * 0.55);
    ctx.quadraticCurveTo(gx + gr * 0.18, gy, gx - gr * 0.15, gy + gr * 0.65);
    ctx.setLineDash([4, 3]);
    ctx.strokeStyle = "#b8262b";
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    // Red sagging string connecting calendar to globe
    ctx.beginPath();
    ctx.moveTo(cx + cw * 0.48, cy);
    ctx.quadraticCurveTo((cx + gx) * 0.5, Math.max(cy, gy) + 28, gx - gr, gy);
    ctx.strokeStyle = "#c1292e";
    ctx.lineWidth = 2.2;
    ctx.stroke();
    return;
  }

  if (styleId === "editorial-explainer") {
    const phase = Math.floor(tSec / 2.2) % 3;
    if (phase === 0) {
      // Off-white radial expanding grid with crimson anomaly flags
      ctx.fillStyle = "#f3f2ee";
      ctx.fillRect(0, 0, w, h);
      const cols = w > h ? 6 : 4;
      const rows = w > h ? 4 : 6;
      const gx = 18, gy = 22, gap = 8;
      const cw = (w - gx * 2 - (cols - 1) * gap) / cols;
      const ch = (h - gy * 2 - (rows - 1) * gap) / rows;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const isHole = r >= Math.floor(rows / 2) - 1 && r <= Math.floor(rows / 2) && c >= Math.floor(cols / 2) - 1 && c <= Math.floor(cols / 2);
          if (isHole) continue;
          const flagged = (r * 3 + c * 5) % 4 === 0 && (tSec % 2.2) > 0.45;
          ctx.fillStyle = flagged ? "#fdecec" : "#ffffff";
          ctx.strokeStyle = flagged ? "#e11d48" : "rgba(17,17,19,0.12)";
          ctx.lineWidth = 1.4;
          ctx.fillRect(gx + c * (cw + gap), gy + r * (ch + gap), cw, ch);
          ctx.strokeRect(gx + c * (cw + gap), gy + r * (ch + gap), cw, ch);
          ctx.fillStyle = flagged ? "#e11d48" : "#cbd5e1";
          ctx.beginPath();
          ctx.arc(gx + c * (cw + gap) + cw - 10, gy + r * (ch + gap) + ch / 2, 4, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.fillStyle = "#111113";
      ctx.font = `900 ${Math.max(18, Math.round(Math.min(w, h) * 0.11))}px Inter, sans-serif`;
      ctx.textAlign = "center";
      ctx.fillText("72%", w * 0.5, h * 0.52);
      return;
    }
    if (phase === 1) {
      // Dark obsidian typing chat thread
      ctx.fillStyle = "#060a18";
      ctx.fillRect(0, 0, w, h);
      const bw = Math.min(w * 0.72, 260);
      ctx.fillStyle = "#1e294b";
      ctx.fillRect(w * 0.12, h * 0.28, bw * 0.78, 42);
      ctx.fillStyle = "#e2e8f0";
      ctx.font = `600 12px Inter, sans-serif`;
      ctx.textAlign = "left";
      ctx.fillText("Why did it shift?", w * 0.16, h * 0.28 + 25);
      ctx.fillStyle = "#6e6bf5";
      ctx.fillRect(w - w * 0.12 - bw * 0.8, h * 0.5, bw * 0.8, 46);
      ctx.fillStyle = "#ffffff";
      ctx.fillText("Daily systems compound.", w - w * 0.12 - bw * 0.74, h * 0.5 + 27);
      // Typing dots pill
      ctx.fillStyle = "#1e294b";
      ctx.fillRect(w * 0.12, h * 0.7, 56, 26);
      for (let d = 0; d < 3; d++) {
        ctx.fillStyle = "#94a3b8";
        ctx.beginPath();
        ctx.arc(w * 0.12 + 16 + d * 12, h * 0.7 + 13 + Math.sin(tSec * 9 - d) * 3, 3.5, 0, Math.PI * 2);
        ctx.fill();
      }
      return;
    }
    // 3-node causal cycle loop
    ctx.fillStyle = "#060a18";
    ctx.fillRect(0, 0, w, h);
    const pts = [
      { x: w * 0.5, y: h * 0.26, lbl: "01" },
      { x: w * 0.26, y: h * 0.68, lbl: "02" },
      { x: w * 0.74, y: h * 0.68, lbl: "03" },
    ];
    ctx.strokeStyle = "rgba(110,107,245,0.65)";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    ctx.lineTo(pts[1].x, pts[1].y);
    ctx.lineTo(pts[2].x, pts[2].y);
    ctx.closePath();
    ctx.stroke();
    const lit = Math.floor(tSec * 2) % 3;
    pts.forEach((p, idx) => {
      ctx.fillStyle = idx === lit ? "#f59e0b" : "#152042";
      ctx.strokeStyle = idx === lit ? "#fde68a" : "#6e6bf5";
      ctx.beginPath();
      ctx.arc(p.x, p.y, 24, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = idx === lit ? "#090a10" : "#ffffff";
      ctx.font = "800 13px JetBrains Mono, monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(p.lbl, p.x, p.y);
    });
    return;
  }

  if (styleId === "original") {
    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, "#10203a");
    bg.addColorStop(0.5, "#1f3a5c");
    bg.addColorStop(1, "#0b1424");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    // Clean focal portrait silhouette + vivid rim
    ctx.fillStyle = "rgba(255,255,255,0.08)";
    ctx.beginPath();
    ctx.arc(w * 0.5, h * 0.38, Math.min(w, h) * 0.16, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(w * 0.5, h * 0.62, Math.min(w, h) * 0.22, Math.min(w, h) * 0.18, 0, Math.PI, Math.PI * 2);
    ctx.fill();
    // Active word highlight caption bar
    const capWords = ["STAY", "FOCUSED", "EVERY", "DAY"];
    const active = Math.floor(tSec * 2.2) % capWords.length;
    ctx.font = `900 ${Math.max(14, Math.round(w * 0.068))}px Inter, sans-serif`;
    ctx.textAlign = "center";
    const gap = w * 0.025;
    const totalY = h * 0.78;
    const wordStr = capWords[active];
    ctx.fillStyle = "#040814";
    ctx.fillRect(w * 0.16, totalY - 22, w * 0.68, 42);
    ctx.fillStyle = "#facc15";
    ctx.fillText(wordStr, w * 0.5, totalY + 6 + Math.sin(tSec * 8) * gap * 0.08);
    return;
  }

  // Dark cinema background for motion-graphics / animated-story / kinetic-minimal
  const bg = ctx.createRadialGradient(w * 0.5, h * 0.42, 10, w * 0.5, h * 0.5, Math.max(w, h) * 0.8);
  if (styleId === "animated-story") {
    bg.addColorStop(0, "#2b1c0b");
    bg.addColorStop(1, "#07060a");
  } else {
    bg.addColorStop(0, "#0f1c45");
    bg.addColorStop(1, "#040814");
  }
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Subtle 3D tilted ticker strips for motion-graphics
  if (styleId === "motion-graphics") {
    ctx.save();
    ctx.globalAlpha = 0.24;
    const cols = 3;
    const colW = w / 3.4;
    for (let c = 0; c < cols; c++) {
      const dir = c % 2 === 0 ? -1 : 1;
      const x = w * 0.5 + (c - 1) * (colW + 10) - colW * 0.5;
      for (let r = -1; r < 6; r++) {
        const y = ((r * 68 + dir * tSec * 38) % (h + 140)) - 70;
        ctx.fillStyle = "#172554";
        ctx.strokeStyle = "rgba(110,107,245,0.4)";
        ctx.fillRect(x, y, colW, 48);
        ctx.strokeRect(x, y, colW, 48);
      }
    }
    ctx.restore();
  }

  // Volumetric amber pillars for animated-story
  if (styleId === "animated-story") {
    for (let i = 0; i < 4; i++) {
      const px = w * (0.18 + i * 0.21) + Math.sin(tSec * 0.9 + i) * 14;
      const pg = ctx.createLinearGradient(px - 22, 0, px + 22, 0);
      pg.addColorStop(0, "rgba(245,158,11,0)");
      pg.addColorStop(0.5, "rgba(245,158,11,0.34)");
      pg.addColorStop(1, "rgba(245,158,11,0)");
      ctx.fillStyle = pg;
      ctx.fillRect(px - 26, 0, 52, h);
    }
  }

  // Rotating faceted dimensional torus ring (Remocn-inspired Cinema 4D look)
  if (styleId === "motion-graphics" || styleId === "kinetic-minimal") {
    const cx = w * (styleId === "motion-graphics" && w > h ? 0.72 : 0.5);
    const cy = h * (styleId === "kinetic-minimal" ? 0.43 : 0.48);
    const R = Math.min(w, h) * 0.24;
    const r = R * 0.29;
    const accent = styleId === "kinetic-minimal" ? [245, 158, 11] : [110, 107, 245];
    const segU = 22;
    const rx = 0.65 + Math.sin(tSec * 0.9) * 0.25;
    const ry = tSec * 1.1;
    const faces = [];
    for (let i = 0; i < segU; i++) {
      const u = (i / segU) * Math.PI * 2;
      const x = (R + r * Math.cos(u * 2)) * Math.cos(u);
      const y = (R + r * Math.cos(u * 2)) * Math.sin(u);
      const z = r * Math.sin(u * 2);
      const y1 = y * Math.cos(rx) - z * Math.sin(rx);
      const z1 = y * Math.sin(rx) + z * Math.cos(rx);
      const x2 = x * Math.cos(ry) + z1 * Math.sin(ry);
      const z2 = -x * Math.sin(ry) + z1 * Math.cos(ry);
      faces.push({ x: cx + x2, y: cy + y1, z: z2, u });
    }
    faces.sort((a, b) => a.z - b.z);
    for (const f of faces) {
      const shade = Math.max(0.25, Math.min(1, (f.z + R) / (R * 2)));
      ctx.beginPath();
      ctx.arc(f.x, f.y, r * (0.72 + shade * 0.4), 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${Math.round(accent[0] * shade + 30)},${Math.round(accent[1] * shade + 24)},${Math.round(accent[2] * shade + 50)},0.88)`;
      ctx.fill();
    }
  }

  // Lagged hero card bezel for animated-story
  if (styleId === "animated-story") {
    const bob = Math.sin(tSec * 2.2) * 5;
    const cw = Math.min(w * 0.68, 260);
    const ch = cw * 0.6;
    const x0 = w * 0.5 - cw * 0.5;
    const y0 = h * 0.45 - ch * 0.5 + bob;
    ctx.strokeStyle = "rgba(245,158,11,0.45)";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x0 - 8, y0 + 8, cw, ch);
    ctx.fillStyle = "rgba(10,12,24,0.86)";
    ctx.strokeStyle = "rgba(255,255,255,0.28)";
    ctx.fillRect(x0, y0, cw, ch);
    ctx.strokeRect(x0, y0, cw, ch);
    ctx.fillStyle = "#f59e0b";
    ctx.font = `700 ${Math.max(11, Math.round(cw * 0.065))}px JetBrains Mono, monospace`;
    ctx.textAlign = "center";
    ctx.fillText("CLIP HERO CARD", w * 0.5, y0 + ch * 0.5 + 4);
  }

  // Odometer rolling counter or blur-in kinetic word
  ctx.textAlign = "center";
  const textY = styleId === "kinetic-minimal" ? h * 0.72 : h * 0.78;
  if (styleId === "motion-graphics") {
    const numVal = 100 + (Math.floor(tSec * 12) % 21);
    ctx.fillStyle = "#ffffff";
    ctx.font = `900 ${Math.max(22, Math.round(Math.min(w, h) * 0.14))}px Inter, sans-serif`;
    ctx.shadowColor = "rgba(110,107,245,0.7)";
    ctx.shadowBlur = 16;
    ctx.fillText(`$${numVal}B`, w * 0.5, textY);
    ctx.shadowBlur = 0;
  } else {
    ctx.fillStyle = "#ffffff";
    ctx.font = `800 ${Math.max(16, Math.round(Math.min(w, h) * 0.095))}px Georgia, serif`;
    ctx.fillText("DISCIPLINE", w * 0.5, textY);
  }

  // Subtle flash-cut bloom pulse every 2.8s
  const beatPos = tSec % 2.8;
  if (beatPos < 0.35) {
    const a = (1 - beatPos / 0.35) * 0.38;
    const fg = ctx.createRadialGradient(w * 0.5, h * 0.45, 0, w * 0.5, h * 0.45, Math.max(w, h) * 0.65);
    fg.addColorStop(0, `rgba(255,248,230,${a.toFixed(3)})`);
    fg.addColorStop(1, "rgba(255,210,140,0)");
    ctx.fillStyle = fg;
    ctx.fillRect(0, 0, w, h);
  }

  // Crisp hairline progress bar
  const prog = (tSec % 4.0) / 4.0;
  ctx.fillStyle = "rgba(255,255,255,0.16)";
  ctx.fillRect(20, h - 18, w - 40, 3);
  ctx.fillStyle = styleId === "kinetic-minimal" || styleId === "animated-story" ? "#f59e0b" : "#6e6bf5";
  ctx.fillRect(20, h - 18, (w - 40) * prog, 3);
}

function startMotionStylePreview(styleId = "motion-graphics", aspect = "9:16") {
  const canvas = document.getElementById("motionPreviewCanvas");
  const stage = document.getElementById("motionPreviewStage");
  const badge = document.getElementById("motionPreviewBadge");
  const caption = document.getElementById("motionPreviewCaption");
  const btn916 = document.getElementById("motionPreviewAspect916");
  const btn169 = document.getElementById("motionPreviewAspect169");
  if (!canvas) return;

  motionPreviewState.style = styleId || "motion-graphics";
  motionPreviewState.aspect = aspect === "16:9" ? "16:9" : "9:16";
  if (!motionPreviewState.startedAt) motionPreviewState.startedAt = performance.now();

  const isVert = motionPreviewState.aspect === "9:16";
  canvas.width = isVert ? 360 : 640;
  canvas.height = isVert ? 640 : 360;
  stage?.classList.toggle("is-vertical", isVert);
  btn916?.classList.toggle("active", isVert);
  btn169?.classList.toggle("active", !isVert);

  const meta = MOTION_PREVIEW_META[motionPreviewState.style] || MOTION_PREVIEW_META["motion-graphics"];
  if (badge) badge.textContent = meta.badge;
  if (caption) caption.textContent = meta.caption;

  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  if (motionPreviewRafId) cancelAnimationFrame(motionPreviewRafId);
  const tick = (now) => {
    const tSec = Math.max(0, (now - motionPreviewState.startedAt) / 1000);
    drawMotionPreviewFrame(ctx, canvas.width, canvas.height, motionPreviewState.style, tSec);
    motionPreviewRafId = requestAnimationFrame(tick);
  };
  motionPreviewRafId = requestAnimationFrame(tick);
}

function promptEditStyleModal({ title = "", selectId = "", aspect = "9:16", initialStyle = "" } = {}) {
  const modal = document.getElementById("editStyleModal");
  const sub = document.getElementById("editStyleModalSub");
  const rememberChk = document.getElementById("editStyleRememberChk");
  const closeBtn = document.getElementById("closeEditStyleModalBtn");
  const confirmBtn = document.getElementById("confirmEditStyleBtn");
  const btn916 = document.getElementById("motionPreviewAspect916");
  const btn169 = document.getElementById("motionPreviewAspect169");
  if (!modal) return Promise.resolve("original");

  if (sub) {
    sub.textContent = title
      ? `Preview live & pick editing style for "${String(title).slice(0, 56)}"`
      : "Hover or click any style to preview live motion graphics before publishing";
  }
  if (rememberChk) rememberChk.checked = false;

  let activeStyle = initialStyle || "motion-graphics";
  if (activeStyle === "ask" || activeStyle === "auto") activeStyle = "motion-graphics";
  let activeAspect = aspect === "16:9" ? "16:9" : "9:16";

  const cards = modal.querySelectorAll("[data-pick-edit-style]");
  const highlightCard = (val) => {
    activeStyle = val;
    cards.forEach((c) => c.classList.toggle("selected", c.dataset.pickEditStyle === val));
    startMotionStylePreview(activeStyle, activeAspect);
  };

  modal.classList.remove("hidden");
  highlightCard(activeStyle);

  return new Promise((resolve) => {
    const cleanup = (value) => {
      stopMotionStylePreview();
      modal.classList.add("hidden");
      closeBtn?.removeEventListener("click", onCancel);
      confirmBtn?.removeEventListener("click", onConfirm);
      btn916?.removeEventListener("click", on916);
      btn169?.removeEventListener("click", on169);
      modal.removeEventListener("click", onBackdrop);
      cards.forEach((c) => {
        c.removeEventListener("click", onCardClick);
        c.removeEventListener("dblclick", onCardDblClick);
        c.removeEventListener("mouseenter", onCardHover);
      });
      if (value && rememberChk?.checked && selectId) {
        const sel = document.getElementById(selectId);
        if (sel) sel.value = value;
      }
      resolve(value);
    };
    const onCancel = () => cleanup(null);
    const onConfirm = () => cleanup(activeStyle);
    const on916 = () => {
      activeAspect = "9:16";
      startMotionStylePreview(activeStyle, activeAspect);
    };
    const on169 = () => {
      activeAspect = "16:9";
      startMotionStylePreview(activeStyle, activeAspect);
    };
    const onBackdrop = (e) => {
      if (e.target === modal) cleanup(null);
    };
    const onCardClick = (e) => {
      const val = e.currentTarget?.dataset?.pickEditStyle || "original";
      highlightCard(val);
    };
    const onCardDblClick = (e) => {
      const val = e.currentTarget?.dataset?.pickEditStyle || "original";
      cleanup(val);
    };
    const onCardHover = (e) => {
      const val = e.currentTarget?.dataset?.pickEditStyle;
      if (val) startMotionStylePreview(val, activeAspect);
    };
    closeBtn?.addEventListener("click", onCancel);
    confirmBtn?.addEventListener("click", onConfirm);
    btn916?.addEventListener("click", on916);
    btn169?.addEventListener("click", on169);
    modal.addEventListener("click", onBackdrop);
    cards.forEach((c) => {
      c.addEventListener("click", onCardClick);
      c.addEventListener("dblclick", onCardDblClick);
      c.addEventListener("mouseenter", onCardHover);
    });
  });
}

async function handlePublishWisdomSingle(id, mode = "short") {
  if (!requireAuth()) return;
  const item = (state.wisdomItems || []).find((x) => x.id === id);
  if (!item) return;
  let editStyle = document.getElementById("wisdomEditStyleSelect")?.value || "ask";
  if (editStyle === "ask") {
    const picked = await promptEditStyleModal({
      title: item.title || item.speaker || "Wisdom Clip",
      selectId: "wisdomEditStyleSelect",
    });
    if (!picked) return;
    editStyle = picked;
  }
  const aspect = mode === "long" ? "16:9" : "9:16";
  const privacy = document.getElementById("wisdomPrivacySelect")?.value || "public";
  const thumbMode = document.getElementById("wisdomThumbModeSelect")?.value || "video-frame";
  const ok = await triggerWorkflow({
    action: "publish-wisdom",
    wisdom_config: JSON.stringify({ id: item.id, mode, aspect, editStyle, thumbMode }),
    privacy_status: privacy,
  });
  if (ok) {
    state.wisdomQueuedIds = Array.from(new Set([...(state.wisdomQueuedIds || []), item.id]));
    state.wisdomSelectedIds = (state.wisdomSelectedIds || []).filter((x) => x !== item.id);
    state.wisdomItems = (state.wisdomItems || []).map((row) =>
      row.id === item.id ? { ...row, status: "QUEUED", queuedAt: new Date().toISOString() } : row
    );
    addActiveTrack({
      id: `trk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      action: "publish-wisdom",
      format: mode === "long" ? "documentary" : "clip",
      title: `Wisdom: ${item.title}`,
      streamerName: item.speaker || "Wisdom",
      proposalId: item.id,
      dispatchedAtMs: Date.now(),
      matchedRunId: null,
      status: "dispatching",
      youtubeUrl: "",
      completedAtMs: null,
    });
    renderWisdomFeed();
    renderTracker();
    updateLiveClocks();
    saveWisdomQueueToRepo(state.wisdomItems).catch(() => {});
    showToast("Queued for posting in the background — you can keep browsing Wisdom.", "success", {
      actionLabel: "Open Queue",
      onAction: () => navigateTo("tracker"),
      durationMs: 6000,
    });
    setTimeout(refreshAll, 2500);
  }
}

async function handleCompileWisdomCountdown() {
  if (!requireAuth()) return;
  const ids = Array.isArray(state.wisdomSelectedIds) ? state.wisdomSelectedIds : [];
  if (ids.length < 2) {
    showToast("Select at least 2 clips for a Countdown Compilation.", "error");
    return;
  }
  const mode = document.getElementById("wisdomCompileFormatSelect")?.value || "short";
  const aspect = mode === "long" ? "16:9" : "9:16";
  const customTitle = document.getElementById("wisdomCompileTitleInput")?.value?.trim() || "";
  let editStyle = document.getElementById("wisdomEditStyleSelect")?.value || "ask";
  if (editStyle === "ask") {
    const picked = await promptEditStyleModal({
      title: customTitle || `Wisdom Countdown (${ids.length} Clips)`,
      selectId: "wisdomEditStyleSelect",
    });
    if (!picked) return;
    editStyle = picked;
  }
  const privacy = document.getElementById("wisdomPrivacySelect")?.value || "public";
  const thumbMode = document.getElementById("wisdomThumbModeSelect")?.value || "video-frame";
  const ok = await triggerWorkflow({
    action: "publish-wisdom",
    wisdom_config: JSON.stringify({ ids, mode, aspect, isCountdown: true, customTitle, editStyle, thumbMode }),
    privacy_status: privacy,
  });
  if (ok) {
    const idSet = new Set(ids);
    state.wisdomQueuedIds = Array.from(new Set([...(state.wisdomQueuedIds || []), ...ids]));
    state.wisdomSelectedIds = [];
    state.wisdomItems = (state.wisdomItems || []).map((row) =>
      idSet.has(row.id) ? { ...row, status: "QUEUED", queuedAt: new Date().toISOString() } : row
    );
    addActiveTrack({
      id: `trk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      action: "publish-wisdom",
      format: mode === "long" ? "documentary" : "ranking",
      title: customTitle || `Wisdom Countdown (${ids.length} Clips)`,
      streamerName: "Countdown",
      proposalId: ids[0],
      dispatchedAtMs: Date.now(),
      matchedRunId: null,
      status: "dispatching",
      youtubeUrl: "",
      completedAtMs: null,
    });
    renderWisdomFeed();
    renderTracker();
    updateLiveClocks();
    saveWisdomQueueToRepo(state.wisdomItems).catch(() => {});
    showToast(`Queued ${ids.length}-clip Wisdom Countdown in the background — stay here to keep browsing.`, "success", {
      actionLabel: "Open Queue",
      onAction: () => navigateTo("tracker"),
      durationMs: 6000,
    });
    setTimeout(refreshAll, 2500);
  }
}

async function handleCloudScoutWisdom() {
  if (!requireAuth()) return;
  const ok = await triggerWorkflow({
    action: "scout-wisdom",
    wisdom_config: JSON.stringify({ scout: true, vibe: state.wisdomVibe || "all" }),
  });
  if (ok) {
    showToast("Auto-scout workflow triggered on GitHub Actions.", "success");
    setTimeout(refreshAll, 3000);
  }
}

function bindWisdomEvents() {
  document.getElementById("wisdomScanBtn")?.addEventListener("click", handleScanWisdom);
  document.getElementById("createPreviewStylesBtn")?.addEventListener("click", async () => {
    const cur = document.getElementById("createEditStyleSelect")?.value || "motion-graphics";
    const picked = await promptEditStyleModal({ title: "Shorts Style Preview", selectId: "createEditStyleSelect", aspect: "9:16", initialStyle: cur });
    if (picked) {
      const sel = document.getElementById("createEditStyleSelect");
      if (sel) sel.value = picked;
    }
  });
  document.getElementById("wisdomPreviewStylesBtn")?.addEventListener("click", async () => {
    const cur = document.getElementById("wisdomEditStyleSelect")?.value || "motion-graphics";
    const picked = await promptEditStyleModal({ title: "Wisdom Style Preview", selectId: "wisdomEditStyleSelect", aspect: "9:16", initialStyle: cur });
    if (picked) {
      const sel = document.getElementById("wisdomEditStyleSelect");
      if (sel) sel.value = picked;
    }
  });
  document.getElementById("docPreviewStylesBtn")?.addEventListener("click", async () => {
    const cur = document.getElementById("docVisualStyleSelect")?.value || "vintage-dossier";
    const picked = await promptEditStyleModal({ title: "Documentary Style Preview", selectId: "docVisualStyleSelect", aspect: "16:9", initialStyle: cur });
    if (picked) {
      const sel = document.getElementById("docVisualStyleSelect");
      if (sel) sel.value = picked;
    }
  });
  document.getElementById("wisdomCloudScoutBtn")?.addEventListener("click", handleCloudScoutWisdom);
  document.getElementById("wisdomImportBtn")?.addEventListener("click", handleImportWisdomUrl);
  document.getElementById("wisdomUrlInput")?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      handleImportWisdomUrl();
    }
  });
  document.querySelectorAll("#wisdomVibeChips .streamer-chip").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.wisdomVibe = btn.dataset.wisdomvibe || "all";
      document.querySelectorAll("#wisdomVibeChips .streamer-chip").forEach((b) => {
        b.classList.toggle("selected", b === btn);
      });
      renderWisdomFeed();
    });
  });
  document.getElementById("wisdomClearSelectBtn")?.addEventListener("click", () => {
    state.wisdomSelectedIds = [];
    renderWisdomFeed();
  });
  document.getElementById("wisdomCompileBtn")?.addEventListener("click", handleCompileWisdomCountdown);
  document.getElementById("wisdomOpenEditorBtn")?.addEventListener("click", () => {
    const ids = state.wisdomSelectedIds || [];
    const picked = (state.wisdomItems || []).filter((x) => ids.includes(x.id));
    const mode = document.getElementById("wisdomCompileFormatSelect")?.value || "short";
    if (picked.length > 0) window.QabVideoEditor?.openWisdomInEditor?.(picked, mode);
    else navigateTo("editor");
  });
  document.getElementById("docOpenEditorBtn")?.addEventListener("click", () => {
    if (state.activeDoc) {
      syncActiveDocEditsFromDom();
      window.QabVideoEditor?.openDocumentaryInEditor?.(state.activeDoc);
    } else {
      navigateTo("editor");
    }
  });
  document.getElementById("createOpenEditorBtn")?.addEventListener("click", () => {
    const streamer = document.getElementById("streamerInput")?.value?.trim() || state.selectedStreamer || "";
    const youtubeUrl = document.getElementById("youtubeUrlInput")?.value?.trim() || "";
    const editStyle = document.getElementById("createEditStyleSelect")?.value || "motion-graphics";
    const thumbMode = document.getElementById("createThumbModeSelect")?.value || "video-frame";
    window.QabVideoEditor?.openShortInEditor?.({
      title: youtubeUrl ? "YouTube Link Short" : streamer || "Live Short",
      streamer,
      youtubeUrl,
      format: state.selectedFormat || "clip",
      editStyle,
      thumbMode,
    });
  });
}

window.__qabStudioBridge = {
  getState: () => state,
  navigateTo,
  showToast,
  requireAuth,
  async saveDocumentaryFromEditor(doc) {
    if (!requireAuth()) return;
    state.activeDoc = doc;
    renderDocumentaryDossier();
    await saveDocumentaryToRepo("DRAFT");
    showToast("Saved Video Editor timeline edits!", "success");
  },
  async publishDocumentaryFromEditor(doc) {
    if (!requireAuth()) return;
    state.activeDoc = doc;
    renderDocumentaryDossier();
    await handlePublishDocumentary();
  },
  async publishWisdomFromEditor({
    items,
    title,
    aspect,
    editStyle,
    thumbMode,
    musicTrack,
    musicVolume,
    autoTrimSilence,
    colorGrade,
    editorBeats,
  }) {
    if (!requireAuth()) return;
    const list = Array.isArray(items) ? items : items ? [items] : [];
    const ids = list.map((x) => x.id).filter(Boolean);
    if (ids.length === 0) {
      showToast("Load a Wisdom clip into the editor first to publish.", "error");
      return;
    }
    const privacy = document.getElementById("wisdomPrivacySelect")?.value || "public";
    const ok = await triggerWorkflow({
      action: "publish-wisdom",
      wisdom_config: JSON.stringify({
        ids,
        id: ids.length === 1 ? ids[0] : undefined,
        isCountdown: ids.length > 1,
        mode: aspect === "16:9" ? "long" : "short",
        aspect,
        customTitle: title,
        editStyle,
        thumbMode,
        musicTrack,
        musicVolume,
        autoTrimSilence,
        colorGrade,
        editorBeats,
      }),
      privacy_status: privacy,
    });
    if (ok) {
      showToast("Queued edited Wisdom video for YouTube!", "success", {
        actionLabel: "Open Queue",
        onAction: () => navigateTo("tracker"),
      });
      setTimeout(refreshAll, 2500);
    }
  },
  async publishShortFromEditor(cfg = {}) {
    if (!requireAuth()) return;
    const ok = await triggerWorkflow({
      action: "live",
      format: cfg.format || "clip",
      max_posts: "1",
      streamer: cfg.streamer || "",
      youtube_url: cfg.youtubeUrl || "",
      override_thumb_style: cfg.thumbMode === "generated" ? "generated" : "video-frame",
      cartoon_config: JSON.stringify({ editStyle: cfg.editStyle || "motion-graphics" }),
    });
    if (ok) {
      showToast("Queued edited Short for rendering & upload!", "success", {
        actionLabel: "Open Queue",
        onAction: () => navigateTo("tracker"),
      });
      setTimeout(refreshAll, 2500);
    }
  },
  async publishNewsFromEditor({ story, headline, editStyle }) {
    if (!requireAuth()) return;
    if (!story?.id) {
      showToast("Load a News story into the editor first to publish.", "error");
      return;
    }
    const ok = await triggerWorkflow({
      action: "publish-news",
      news_id: story.id,
      news_category: story.category || "world",
      news_region: story.region || state.newsRegion || "global",
      news_style: editStyle || state.newsStyle || "editorial-explainer",
    });
    if (ok) {
      showToast("Queued edited News Short!", "success", {
        actionLabel: "Open Queue",
        onAction: () => navigateTo("tracker"),
      });
      setTimeout(refreshAll, 2500);
    }
  },
};

async function init() {
  try {
    localStorage.removeItem("qab_gh_pat_v1");
  } catch {
    // ignore storage access issues
  }

  applyTheme(getCurrentTheme(), false);
  renderConnectionState();
  renderStreamerPicker();
  renderRankingTopicPicker();
  renderCartoonStudio();
  renderStoryboardPage();
  renderNewsFeed();
  renderWisdomFeed();
  renderTrendingLongFormList();
  bindEvents();

  const rawHash = window.location.hash || "";
  const initialHash = rawHash.replace("#", "").trim().toLowerCase();
  if (VALID_PAGES.has(initialHash)) {
    navigateTo(initialHash);
  }

  updateLiveClocks();
  setInterval(updateLiveClocks, 1000);
  await checkAuthSession();
  await refreshAll();
}

init();
