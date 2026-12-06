const CONFIG = {
  owner: "alqabid",
  repo: "QAB",
  branch: "main",
  workflowFile: "qab-autopilot.yml",
  trackStorageKey: "qab_active_track_v1",
  themeStorageKey: "qab_theme_v1",
};

const VALID_PAGES = new Set(["home", "create", "approvals", "tracker", "published"]);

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

const RANKING_TOPICS = [
  "",
  "Funny Moments",
  "Awkward Moments",
  "Fashion & Drip",
  "Gaming Moments",
  "Girls & Rizz",
  "Sports & Clutches",
];

const state = {
  currentPage: "home",
  selectedFormat: "auto",
  selectedRankingTopic: "",
  customRankingTopic: "",
  selectedStreamers: [],
  customStreamer: "",
  youtubeUrl: "",
  streamers: [...DEFAULT_STREAMERS],
  authenticated: false,
  serverConfigured: true,
  proposals: [],
  calendarRows: [],
  runs: [],
  activeRun: null,
  activeJobSteps: [],
  engineStatus: null,
  insights: null,
  activeTrack: loadActiveTrack(),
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

function loadActiveTrack() {
  try {
    const raw = localStorage.getItem(CONFIG.trackStorageKey);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function saveActiveTrack(track) {
  state.activeTrack = track;
  if (track) {
    localStorage.setItem(CONFIG.trackStorageKey, JSON.stringify(track));
  } else {
    localStorage.removeItem(CONFIG.trackStorageKey);
  }
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function showToast(msg, type = "info") {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.className = `toast ${type}`;
  clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => {
    el.className = "toast hidden";
  }, 4000);
}

function navigateTo(pageName) {
  const target = VALID_PAGES.has(pageName) ? pageName : "home";
  state.currentPage = target;

  document.querySelectorAll(".page").forEach((el) => {
    el.classList.toggle("active", el.id === `page-${target}`);
  });
  document.querySelectorAll("[data-nav]").forEach((btn) => {
    if (btn.classList.contains("nav-btn")) {
      btn.classList.toggle("active", btn.dataset.nav === target);
    }
  });
  if (window.location.hash !== `#${target}`) {
    history.replaceState(null, "", `#${target}`);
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

function getExpectedTotalSec(action) {
  if (action === "propose") return 75;
  const completedDurations = state.runs
    .filter((r) => r.status === "completed" && r.conclusion === "success")
    .map((r) => {
      const s = Date.parse(r.run_started_at || r.created_at);
      const e = Date.parse(r.updated_at || r.created_at);
      return (e - s) / 1000;
    })
    .filter((sec) => sec >= 120 && sec <= 900);
  if (completedDurations.length > 0) {
    const sum = completedDurations.reduce((a, b) => a + b, 0);
    return Math.round(sum / completedDurations.length);
  }
  return 260;
}

function getMatchedTrackRun() {
  if (!state.activeTrack) return null;
  if (state.activeTrack.matchedRunId) {
    const byId = state.runs.find((r) => r.id === state.activeTrack.matchedRunId);
    if (byId) return byId;
  }
  const threshold = (state.activeTrack.dispatchedAtMs || 0) - 25000;
  const match = state.runs.find((r) => {
    const createdMs = Date.parse(r.created_at || "");
    return !Number.isNaN(createdMs) && createdMs >= threshold;
  });
  if (match && state.activeTrack) {
    state.activeTrack.matchedRunId = match.id;
    saveActiveTrack(state.activeTrack);
    return match;
  }
  return null;
}

function computeStepTimingMetrics(steps, run) {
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
      if (!run) return { ...d, status: "active", ms: Date.now() - (state.activeTrack?.dispatchedAtMs || Date.now()) };
      if (isQueued) return { ...d, status: "active", ms: Math.max(0, Date.now() - runCreated) };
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

function updateLiveClocks() {
  const now = new Date();
  const next = new Date(
    Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate(),
      Math.floor(now.getUTCHours() / 6) * 6 + 6,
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

  const run = getMatchedTrackRun() || state.activeRun;
  const isTracking = Boolean(state.activeTrack || state.activeRun);
  const banner = document.getElementById("liveBanner");
  const navDot = document.getElementById("navLiveDot");

  const isDispatchingFresh =
    state.activeTrack &&
    state.activeTrack.status === "dispatching" &&
    Date.now() - (state.activeTrack.dispatchedAtMs || 0) <= 45000;
  const isGeneratingNow =
    Boolean(state.activeRun) ||
    isDispatchingFresh ||
    (state.activeTrack &&
      state.activeTrack.status !== "dispatching" &&
      state.activeTrack.status !== "completed" &&
      state.activeTrack.status !== "failed");

  const bannerTextEl = document.getElementById("liveBannerText");
  if (bannerTextEl) {
    if (state.engineStatus?.state === "healing") {
      bannerTextEl.textContent = "Issue found — auto-fixing backend, please wait…";
    } else if (state.engineStatus?.state === "healed_retrying") {
      bannerTextEl.textContent = "Backend fixed — resuming from where it left off…";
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

  if (!isTracking) return;

  const startMs = run
    ? Date.parse(run.created_at || "")
    : state.activeTrack?.dispatchedAtMs || Date.now();
  const endMs =
    run && run.status === "completed"
      ? Date.parse(run.updated_at || "")
      : state.activeTrack?.completedAtMs || Date.now();
  const elapsedMs = Math.max(0, endMs - startMs);
  const formattedElapsed = formatDuration(elapsedMs);

  const bannerClock = document.getElementById("liveBannerClock");
  if (bannerClock) bannerClock.textContent = formattedElapsed;

  const liveElapsedEl = document.getElementById("trackerElapsed");
  if (liveElapsedEl) liveElapsedEl.textContent = formattedElapsed;

  const liveEtaEl = document.getElementById("trackerEta");
  if (liveEtaEl && isGeneratingNow) {
    const expectedSec = getExpectedTotalSec(state.activeTrack?.action || "live");
    const elapsedSec = Math.floor(elapsedMs / 1000);
    const remSec = expectedSec - elapsedSec;
    liveEtaEl.textContent = remSec > 10 ? `~${formatDuration(remSec * 1000)}` : "Almost done";
  }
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
}

function renderHomeStats() {
  const pendingCount = state.proposals.filter((p) => p.status === "PENDING").length;
  document.getElementById("navBadgeCount").textContent = String(pendingCount);
  document.getElementById("navBadgeCount").className =
    pendingCount > 0 ? "nav-badge-yellow" : "nav-badge-yellow empty";

  document.getElementById("homePendingVal").textContent = state.authenticated
    ? `${pendingCount} ready`
    : "Locked";

  const engineVal = document.getElementById("homeEngineVal");
  const engineSub = document.getElementById("homeEngineSub");
  if (!state.authenticated) {
    engineVal.textContent = "Locked";
    engineSub.textContent = "Unlock to view status";
  } else if (state.activeRun) {
    engineVal.textContent = state.activeRun.status === "queued" ? "Queued…" : "Building…";
    engineSub.textContent = "Tap to view timing";
  } else if (state.runs[0]) {
    engineVal.textContent = state.runs[0].conclusion === "success" ? "Ready" : "Check Logs";
    engineSub.textContent = `Last run ${formatRelativeTime(state.runs[0].updated_at)}`;
  } else {
    engineVal.textContent = "Ready";
    engineSub.textContent = "View live status";
  }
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
      const fmtLabel =
        fmt === "ranking"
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
      const viralScore = p.plan?.viralScore ? `Score ${Number(p.plan.viralScore).toFixed(1)}/10` : "";
      const hookReason = p.plan?.hookReason || "";
      const matchBadge = `<div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center"><span style="font-size:11.5px;font-weight:700;color:var(--mint-ink);background:var(--mint-soft);padding:5px 10px;border-radius:10px;display:inline-flex;align-items:center;gap:6px">Video: ${escapeHtml(
        footageList
      )} · Voice: ${escapeHtml(streamerTitle)}</span>${
        viralScore
          ? `<span style="font-size:11.5px;font-weight:800;color:#78350f;background:#fef3c7;padding:5px 10px;border-radius:10px">${escapeHtml(
              viralScore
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

      return `
        <article class="prop-card" data-prop-id="${escapeHtml(p.id)}">
          <div class="prop-media ${isSplit ? "split" : ""}">
            ${mediaHtml}
            <span class="tag-pill tag-${escapeHtml(fmt)}">${fmtLabel}</span>
          </div>
          <div class="prop-body">
            <div class="prop-head-row">
              <span class="prop-streamer">${escapeHtml(streamerTitle)}</span>
              <span class="prop-age mono">${escapeHtml(formatRelativeTime(p.createdAt))}</span>
            </div>
            ${matchBadge}
            <div style="display:flex; gap:12px; font-size:12px; flex-wrap:wrap">${links.join("")}</div>
            ${durationHtml}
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
            <div class="field-wrap">
              <label>${voLabel}</label>
              <textarea class="prop-vo">${escapeHtml(voVal)}</textarea>
            </div>
            <div class="prop-actions">
              <button type="button" class="pill-btn pill-dark approve-btn" data-id="${escapeHtml(p.id)}">
                Publish →
              </button>
              <button type="button" class="pill-btn pill-soft reject-btn" data-id="${escapeHtml(p.id)}">
                Skip
              </button>
            </div>
          </div>
        </article>
      `;
    })
    .join("");

  container.innerHTML = `<div class="proposals-grid">${cards}</div>`;
  container.querySelectorAll(".prop-dur-chip").forEach((btn) =>
    btn.addEventListener("click", () => {
      const group = btn.closest(".prop-dur-chips");
      if (!group) return;
      group.dataset.selectedDur = btn.dataset.dur || "";
      group.querySelectorAll(".prop-dur-chip").forEach((b) => b.classList.remove("selected"));
      btn.classList.add("selected");
    })
  );
  container.querySelectorAll(".approve-btn").forEach((btn) =>
    btn.addEventListener("click", () => handleApproveProposal(btn.dataset.id))
  );
  container.querySelectorAll(".reject-btn").forEach((btn) =>
    btn.addEventListener("click", () => handleRejectProposal(btn.dataset.id))
  );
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

  const track = state.activeTrack;
  const matchedRun = getMatchedTrackRun();
  const displayRun = matchedRun || state.activeRun;

  if (!track && !displayRun) {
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

  const startMs = displayRun
    ? Date.parse(displayRun.created_at || "")
    : track?.dispatchedAtMs || Date.now();
  const isDone = displayRun?.status === "completed";
  const isSuccess = isDone && displayRun?.conclusion === "success";
  const isFailed = isDone && !isSuccess;
  const endMs = isDone ? Date.parse(displayRun.updated_at || "") : Date.now();
  const elapsedMs = Math.max(0, endMs - startMs);
  const expectedSec = getExpectedTotalSec(track?.action || "live");
  const elapsedSec = Math.floor(elapsedMs / 1000);

  let pct = 8;
  let statusBadgeHtml = `<span class="tag-pill" style="background:var(--yt-red-soft);color:var(--yt-red)">Starting…</span>`;
  let phaseHint = "Starting runner…";

  const healStep = (state.activeJobSteps || []).find((s) =>
    s.name.toLowerCase().includes("self-heal")
  );
  const resumeStep = (state.activeJobSteps || []).find((s) =>
    s.name.toLowerCase().includes("resume qab engine")
  );
  const es = state.engineStatus;
  const isHealingNow =
    !isDone && (healStep?.status === "in_progress" || es?.state === "healing");
  const isResumingAfterHeal =
    !isDone && (resumeStep?.status === "in_progress" || es?.state === "healed_retrying");
  const needsUserAction = isFailed && es?.state === "needs_user_action";

  if (isSuccess) {
    pct = 100;
    statusBadgeHtml = `<span class="tag-pill" style="background:var(--mint-soft);color:var(--mint-ink)">Done</span>`;
    phaseHint = `Finished in ${formatDuration(elapsedMs)}`;
  } else if (isHealingNow) {
    pct = 68;
    statusBadgeHtml = `<span class="tag-pill" style="background:var(--amber-soft, #fef3c7);color:var(--amber-ink, #92400e)">Auto-Healing…</span>`;
    phaseHint = "Issue detected — fixing backend automatically, please wait…";
  } else if (isResumingAfterHeal) {
    pct = 78;
    statusBadgeHtml = `<span class="tag-pill" style="background:var(--mint-soft);color:var(--mint-ink)">Resuming…</span>`;
    phaseHint = "Backend fixed — continuing from where it left off…";
  } else if (isFailed) {
    pct = 100;
    statusBadgeHtml = `<span class="tag-pill" style="background:var(--crimson-soft);color:var(--crimson-ink)">Failed (${escapeHtml(
      displayRun.conclusion
    )})</span>`;
    phaseHint = needsUserAction
      ? es.userActionRequired || es.errorSummary || "Action required."
      : es?.errorSummary || "Check GitHub logs for details.";
  } else if (displayRun?.status === "queued") {
    pct = 12;
    statusBadgeHtml = `<span class="tag-pill" style="background:var(--soft-2);color:var(--ink)">Queued</span>`;
    phaseHint = "Waiting for runner…";
  } else if (displayRun?.status === "in_progress") {
    const metrics = computeStepTimingMetrics(state.activeJobSteps, displayRun);
    if (metrics[1].status === "active") {
      pct = 28;
      phaseHint = "Setting up runner…";
    } else if (metrics[2].status === "active") {
      const ratio = Math.min(0.92, 0.35 + (metrics[2].ms / 1000 / Math.max(45, expectedSec - 25)) * 0.55);
      pct = Math.round(ratio * 100);
      if (track?.action === "propose") {
        phaseHint = "Scouting clips and transcribing…";
      } else if (pct < 60) {
        phaseHint = "Downloading clip and captions…";
      } else if (pct < 86) {
        phaseHint = "Rendering 1080×1920 video…";
      } else {
        phaseHint = "Uploading to YouTube Shorts…";
      }
    } else if (metrics[3].status === "active") {
      pct = 94;
      phaseHint = "Saving YouTube link…";
    } else {
      pct = 22;
      phaseHint = "Running…";
    }
    statusBadgeHtml = `<span class="tag-pill" style="background:var(--yt-red-soft);color:var(--yt-red)">Running</span>`;
  }

  const stepMetrics = computeStepTimingMetrics(state.activeJobSteps, displayRun);
  const titleText = track?.title || displayRun?.display_title || "QAB Short";
  const subTitleText = track
    ? `${(track.format || "auto").toUpperCase()} · ${track.streamerName || "@qabid1"}`
    : `Run #${displayRun?.run_number || ""}`;

  const startedClock = new Date(startMs).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });

  let publishedUrl = track?.youtubeUrl || "";
  if (isSuccess && !publishedUrl && track?.action !== "propose") {
    const matchedProp = track?.proposalId
      ? state.proposals.find((p) => p.id === track.proposalId)
      : null;
    if (matchedProp?.youtubeUrl) {
      publishedUrl = matchedProp.youtubeUrl;
    } else {
      const latestReal = state.calendarRows
        .filter((r) => r.Project_ID && !r.Project_ID.startsWith("EXAMPLE_") && r.YouTube_URL)
        .slice(-1)[0];
      if (latestReal && Date.parse(displayRun.updated_at) >= startMs) {
        publishedUrl = latestReal.YouTube_URL;
      }
    }
  }

  const etaStr = isDone
    ? isSuccess
      ? "Done"
      : "Stopped"
    : expectedSec - elapsedSec > 10
      ? `~${formatDuration((expectedSec - elapsedSec) * 1000)}`
      : "Almost done";

  const showCongrats = isSuccess;
  const isProposeTrack = track?.action === "propose";

  let healAlertHtml = "";
  if (isHealingNow) {
    healAlertHtml = `
      <div class="heal-alert heal-alert-warn">
        <div class="heal-alert-title">Backend issue detected — auto-fixing, please wait…</div>
        ${es?.errorSummary ? `<div class="heal-alert-code">${escapeHtml(es.errorSummary)}</div>` : ""}
        <div class="heal-alert-sub">The AI backend doctor is diagnosing and patching the code. Once verified, this run will automatically continue from where it left off.</div>
      </div>
    `;
  } else if (isResumingAfterHeal) {
    healAlertHtml = `
      <div class="heal-alert heal-alert-ok">
        <div class="heal-alert-title">Backend fixed — resuming from where it left off</div>
        ${es?.fixSummary ? `<div class="heal-alert-sub"><strong>Fix applied:</strong> ${escapeHtml(es.fixSummary)}</div>` : ""}
        ${es?.errorSummary ? `<div class="heal-alert-code">${escapeHtml(es.errorSummary)}</div>` : ""}
      </div>
    `;
  } else if (isFailed && (es?.errorSummary || es?.userActionRequired || es?.diagnosis)) {
    healAlertHtml = `
      <div class="heal-alert heal-alert-err">
        <div class="heal-alert-title">${needsUserAction ? "Action required" : "Backend error"}</div>
        ${es?.errorSummary ? `<div class="heal-alert-code">${escapeHtml(es.errorSummary)}</div>` : ""}
        ${es?.diagnosis && es.diagnosis !== es.errorSummary ? `<div class="heal-alert-sub"><strong>Diagnosis:</strong> ${escapeHtml(es.diagnosis)}</div>` : ""}
        ${es?.userActionRequired ? `<div class="heal-alert-sub">${escapeHtml(es.userActionRequired)}</div>` : ""}
      </div>
    `;
  } else if (isSuccess && es?.fixSummary) {
    healAlertHtml = `
      <div class="heal-alert heal-alert-ok">
        <div class="heal-alert-title">Auto-healed &amp; completed</div>
        <div class="heal-alert-sub">${escapeHtml(es.fixSummary)}</div>
      </div>
    `;
  }

  body.innerHTML = `
    <div class="tracker-hero-card">
      <div class="tracker-top">
        <div>
          ${statusBadgeHtml}
          <h3 class="tracker-video-title">${escapeHtml(titleText)}</h3>
          <div style="font-size:12.5px; color:var(--muted)">
            ${escapeHtml(subTitleText)} · Started ${escapeHtml(startedClock)}
            ${
              displayRun?.html_url
                ? ` · <a href="${escapeHtml(displayRun.html_url)}" target="_blank" rel="noopener noreferrer">Logs ↗</a>`
                : ""
            }
          </div>
        </div>

        <div class="tracker-clocks">
          <div class="clock-box">
            <div class="clock-label">Elapsed</div>
            <div id="trackerElapsed" class="clock-value mono">${formatDuration(elapsedMs)}</div>
          </div>
          <div class="clock-box">
            <div class="clock-label">Est. Left</div>
            <div id="trackerEta" class="clock-value mono" style="color:var(--yt-red)">${etaStr}</div>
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

      <div class="published-celebration ${showCongrats ? "" : "hidden"}">
        <div>
          <div style="font-size:15px; font-weight:800">
            ${isProposeTrack ? "Queued for review" : "Published to @qabid1"}
          </div>
          <div style="font-size:12.5px; color:var(--muted); margin-top:2px">
            Total time: <span class="mono">${formatDuration(elapsedMs)}</span>
          </div>
        </div>
        <div style="display:flex; gap:10px; flex-wrap:wrap">
          ${
            isProposeTrack
              ? `<button type="button" class="pill-btn pill-dark" id="goApprovalsBtn">Open Queue →</button>`
              : publishedUrl
                ? `<a class="pill-btn pill-dark" href="${escapeHtml(
                    publishedUrl
                  )}" target="_blank" rel="noopener noreferrer">Watch Short ↗</a>`
                : `<a class="pill-btn pill-dark" href="https://www.youtube.com/@qabid1/shorts" target="_blank" rel="noopener noreferrer">Open @qabid1 ↗</a>`
          }
          <button type="button" class="pill-btn pill-soft" id="trackerNextBtn">Create Next →</button>
          <button type="button" class="pill-btn pill-soft" id="trackerDismissBtn">Done</button>
        </div>
      </div>
      ${
        isFailed
          ? `<div style="margin-top:12px; display:flex; gap:10px; justify-content:flex-end; flex-wrap:wrap">
              <button type="button" class="pill-btn pill-soft" id="trackerNextBtn">Try Another →</button>
              <button type="button" class="pill-btn pill-dark" id="trackerDismissBtn">Dismiss</button>
            </div>`
          : ""
      }
    </div>
  `;

  document.getElementById("goApprovalsBtn")?.addEventListener("click", () => {
    saveActiveTrack(null);
    navigateTo("approvals");
    renderTracker();
  });
  document.getElementById("trackerNextBtn")?.addEventListener("click", () => {
    saveActiveTrack(null);
    navigateTo("create");
    renderTracker();
  });
  document.getElementById("trackerDismissBtn")?.addEventListener("click", () => {
    saveActiveTrack(null);
    updateLiveClocks();
    renderTracker();
    navigateTo("home");
  });
}

function renderPublishedHistory() {
  const pubEl = document.getElementById("publishedList");
  if (!state.authenticated) {
    pubEl.innerHTML = `<div class="empty-box">Unlock to view uploaded Shorts.</div>`;
    document.getElementById("runsList").innerHTML = `<div class="empty-box">Unlock to view run logs.</div>`;
    return;
  }

  const realRows = state.calendarRows
    .filter((r) => r.Project_ID && !r.Project_ID.startsWith("EXAMPLE_") && r.YouTube_URL)
    .reverse()
    .slice(0, 6);

  const ins = state.insights;
  const insightStripHtml =
    ins && ins.totalVideos > 0
      ? `<div class="row-item" style="background:var(--soft-2);margin-bottom:8px">
          <div class="row-main">
            <div class="row-title">Channel Pulse · ${Number(ins.totalViews || 0).toLocaleString()} views across ${ins.totalVideos} Short(s)</div>
            <div class="row-sub">${escapeHtml(ins.guidanceSummary || `Avg ${ins.avgViews || 0} views/Short`)}</div>
          </div>
        </div>`
      : "";

  if (realRows.length === 0) {
    pubEl.innerHTML = `${insightStripHtml}<div class="empty-box">No uploaded Shorts yet.</div>`;
  } else {
    pubEl.innerHTML =
      insightStripHtml +
      realRows
        .map(
        (r) => `
        <div class="row-item">
          <div class="row-main">
            <div class="row-title">${escapeHtml(r.Streamer)} — ${escapeHtml(r.Title_Hook)}</div>
            <div class="row-sub mono">${escapeHtml(r.Format)} · ${escapeHtml(r.Publish_Date || "")}</div>
          </div>
          <a class="pill-btn pill-soft" style="padding:6px 12px;font-size:12px" href="${escapeHtml(
            r.YouTube_URL
          )}" target="_blank" rel="noopener noreferrer">Watch ↗</a>
        </div>
      `
      )
      .join("");
  }

  const runsEl = document.getElementById("runsList");
  if (state.runs.length === 0) {
    runsEl.innerHTML = `<div class="empty-box">No recent runs yet.</div>`;
  } else {
    runsEl.innerHTML = state.runs
      .slice(0, 6)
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
    state.proposals = [];
    state.calendarRows = [];
    state.runs = [];
    state.activeRun = null;
    state.activeJobSteps = [];
    state.engineStatus = null;
    state.insights = null;
    renderHomeStats();
    renderStreamerPicker();
    renderProposals();
    renderTracker();
    renderPublishedHistory();
    updateLiveClocks();
    clearTimeout(state.pollTimer);
    return;
  }

  try {
    const [proposalsFile, calendarFile, permissionsFile, engineStatusFile, insightsFile, runsRes] = await Promise.all([
      readRepoFile("_queue/proposals.json").catch(() => ({ text: "[]", sha: null })),
      readRepoFile("_ops/content-calendar.csv").catch(() => ({ text: "", sha: null })),
      readRepoFile("_ops/streamer-permissions.csv").catch(() => ({ text: "", sha: null })),
      readRepoFile("_ops/engine-status.json").catch(() => ({ text: "null", sha: null })),
      readRepoFile("_ops/performance-insights.json").catch(() => ({ text: "null", sha: null })),
      ghApi(`/actions/workflows/${CONFIG.workflowFile}/runs?per_page=10`).catch(() => ({
        workflow_runs: [],
      })),
    ]);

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

    state.calendarRows = parseCalendarCsv(calendarFile.text);
    state.runs = runsRes.workflow_runs || [];
    state.activeRun =
      state.runs.find((r) => r.status === "in_progress" || r.status === "queued") || null;

    const matchedRun = getMatchedTrackRun();
    const targetRunForSteps = matchedRun || state.activeRun || state.runs[0];
    if (targetRunForSteps) {
      try {
        const jobsData = await ghApi(`/actions/runs/${targetRunForSteps.id}/jobs`);
        state.activeJobSteps = jobsData.jobs?.[0]?.steps || [];
      } catch {
        state.activeJobSteps = [];
      }
    } else {
      state.activeJobSteps = [];
    }

    if (state.activeTrack && matchedRun && matchedRun.status === "completed") {
      if (state.activeTrack.status !== "completed" && state.activeTrack.status !== "failed") {
        state.activeTrack.status =
          matchedRun.conclusion === "success" ? "completed" : "failed";
        state.activeTrack.completedAtMs = Date.parse(matchedRun.updated_at || "") || Date.now();
        saveActiveTrack(state.activeTrack);
        showToast(
          matchedRun.conclusion === "success"
            ? state.activeTrack.action === "propose"
              ? "Ready in Queue."
              : "Published to @qabid1."
            : "Run stopped with an error.",
          matchedRun.conclusion === "success" ? "success" : "error"
        );
      }
    } else if (
      state.activeTrack &&
      !state.activeRun &&
      state.activeTrack.status === "dispatching" &&
      Date.now() - (state.activeTrack.dispatchedAtMs || 0) > 45000
    ) {
      // Prevent stale dispatching track from keeping the live banner active
      const latestCompleted = state.runs.find((r) => r.status === "completed");
      if (latestCompleted && Date.parse(latestCompleted.updated_at || "") >= (state.activeTrack.dispatchedAtMs || 0) - 30000) {
        state.activeTrack.matchedRunId = latestCompleted.id;
        state.activeTrack.status = latestCompleted.conclusion === "success" ? "completed" : "failed";
        state.activeTrack.completedAtMs = Date.parse(latestCompleted.updated_at || "") || Date.now();
        saveActiveTrack(state.activeTrack);
      } else {
        saveActiveTrack(null);
      }
    }

    if (
      state.activeTrack &&
      (state.activeTrack.status === "completed" || state.activeTrack.status === "failed") &&
      state.activeTrack.completedAtMs &&
      Date.now() - state.activeTrack.completedAtMs > 10 * 60 * 1000
    ) {
      saveActiveTrack(null);
    }

    renderHomeStats();
    renderStreamerPicker();
    renderProposals();
    renderTracker();
    renderPublishedHistory();
    updateLiveClocks();
    scheduleNextPoll();
  } catch (err) {
    showToast(`Sync notice: ${err.message}`, "error");
  }
}

function scheduleNextPoll() {
  clearTimeout(state.pollTimer);
  const trackingActive =
    Boolean(state.activeRun) ||
    (state.activeTrack &&
      state.activeTrack.status !== "completed" &&
      state.activeTrack.status !== "failed");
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

async function handleApproveProposal(proposalId) {
  if (!requireAuth()) return;
  const prop = state.proposals.find((p) => p.id === proposalId);
  const card = document.querySelector(`.prop-card[data-prop-id="${CSS.escape(proposalId)}"]`);
  const titleVal = card?.querySelector(".prop-title")?.value?.trim() || prop?.plan?.youtubeTitle || "";
  const thumbVal = card?.querySelector(".prop-thumb")?.value?.trim() || prop?.plan?.thumbHeadline || "";
  const voVal = card?.querySelector(".prop-vo")?.value?.trim() || "";

  const btn = card?.querySelector(".approve-btn");
  if (btn) {
    btn.disabled = true;
    btn.textContent = "Starting…";
  }

  const durVal = card?.querySelector(".prop-dur-chips")?.dataset?.selectedDur || "";

  try {
    await triggerWorkflow({
      action: "publish-proposal",
      format: prop?.format || "auto",
      max_posts: "1",
      proposal_id: proposalId,
      override_title: titleVal.slice(0, 98),
      override_thumb_headline: thumbVal.slice(0, 48),
      override_vo: voVal.slice(0, 400),
      ...(durVal ? { override_duration: String(durVal) } : {}),
    });

    saveActiveTrack({
      id: `trk_${Date.now()}`,
      action: "publish-proposal",
      format: prop?.format || "clip",
      title: titleVal || prop?.plan?.youtubeTitle || "Approved Short",
      streamerName: prop?.streamerName || "@qabid1",
      proposalId,
      dispatchedAtMs: Date.now(),
      matchedRunId: null,
      status: "dispatching",
      youtubeUrl: "",
      completedAtMs: null,
    });

    navigateTo("tracker");
    renderTracker();
    showToast("Publishing started — tracking live.", "success");
    setTimeout(refreshAll, 2500);
  } catch (err) {
    showToast(`Failed: ${err.message}`, "error");
    if (btn) {
      btn.disabled = false;
      btn.textContent = "Publish →";
    }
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
  return (state.customRankingTopic || state.selectedRankingTopic || "").trim();
}

function renderRankingTopicPicker() {
  const wrap = document.getElementById("rankingTopicWrap");
  const chipsEl = document.getElementById("rankingTopicChips");
  if (!wrap || !chipsEl) return;

  wrap.classList.toggle("hidden", state.selectedFormat !== "ranking");
  const customActive = Boolean(state.customRankingTopic.trim());
  chipsEl.innerHTML = RANKING_TOPICS.map((topic) => {
    const label = topic || "Auto Pick";
    const active = !customActive && state.selectedRankingTopic === topic;
    return `<button type="button" class="streamer-chip${active ? " selected" : ""}" data-topic="${escapeHtml(topic)}">${escapeHtml(label)}</button>`;
  }).join("");

  chipsEl.querySelectorAll(".streamer-chip").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.selectedRankingTopic = btn.dataset.topic || "";
      state.customRankingTopic = "";
      const inputEl = document.getElementById("customRankingTopicInput");
      if (inputEl) inputEl.value = "";
      renderRankingTopicPicker();
    });
  });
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

let ytPreviewToken = 0;

async function loadYouTubeUrlPreview(rawUrl) {
  const card = document.getElementById("youtubePreviewCard");
  if (!card) return;
  const trimmed = String(rawUrl || "").trim();
  if (!trimmed) {
    card.classList.add("hidden");
    card.innerHTML = "";
    return;
  }

  const videoId = extractYouTubeVideoId(trimmed);
  if (!videoId) {
    card.classList.remove("hidden");
    card.innerHTML = `<div class="yt-preview-meta"><div class="yt-preview-sub">Paste a valid YouTube video, Shorts, or live link (youtube.com or youtu.be)</div></div>`;
    return;
  }

  const token = ++ytPreviewToken;
  const watchUrl = `https://www.youtube.com/watch?v=${videoId}`;
  const thumbUrl = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

  card.classList.remove("hidden");
  card.innerHTML = `
    <img class="yt-preview-thumb" src="${thumbUrl}" alt="" />
    <div class="yt-preview-meta">
      <div class="yt-preview-title">Loading video info…</div>
      <div class="yt-preview-sub">
        <span class="yt-preview-badge">Checking</span>
        <a href="${watchUrl}" target="_blank" rel="noopener noreferrer">Open ↗</a>
      </div>
    </div>
  `;

  try {
    const res = await fetch(
      `https://www.youtube.com/oembed?url=${encodeURIComponent(watchUrl)}&format=json`
    );
    if (token !== ytPreviewToken) return;
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (token !== ytPreviewToken) return;
    card.innerHTML = `
      <img class="yt-preview-thumb" src="${escapeHtml(data.thumbnail_url || thumbUrl)}" alt="" />
      <div class="yt-preview-meta">
        <div class="yt-preview-title">${escapeHtml(data.title || "YouTube Video")}</div>
        <div class="yt-preview-sub">
          <span class="yt-preview-badge">Ready to clip</span>
          <span>${escapeHtml(data.author_name || "YouTube")}</span>
          <a href="${watchUrl}" target="_blank" rel="noopener noreferrer">Watch ↗</a>
        </div>
      </div>
    `;
  } catch {
    if (token !== ytPreviewToken) return;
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
      previewDebounce = setTimeout(() => loadYouTubeUrlPreview(state.youtubeUrl), delayMs);
    };
    youtubeUrlInput.addEventListener("input", () => schedulePreview(220));
    youtubeUrlInput.addEventListener("paste", () => schedulePreview(20));
  }

  document.getElementById("scoutProposeBtn").addEventListener("click", async () => {
    const btn = document.getElementById("scoutProposeBtn");
    btn.disabled = true;
    const streamerInput = getSelectedStreamerInput();
    const youtubeUrl = state.youtubeUrl.trim();
    const rankingTopic = getSelectedRankingTopic();
    try {
      const ok = await triggerWorkflow({
        action: "propose",
        format: youtubeUrl && state.selectedFormat !== "ranking" ? "clip" : state.selectedFormat,
        max_posts: "1",
        streamer: youtubeUrl ? "" : streamerInput,
        youtube_url: youtubeUrl,
        ranking_topic: state.selectedFormat === "ranking" ? rankingTopic : "",
      });
      if (ok) {
        saveActiveTrack({
          id: `trk_${Date.now()}`,
          action: "propose",
          format: youtubeUrl && state.selectedFormat !== "ranking" ? "clip" : state.selectedFormat,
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
        showToast("Scouting started.", "success");
        setTimeout(refreshAll, 2500);
      }
    } catch (err) {
      showToast(`Failed: ${err.message}`, "error");
    } finally {
      btn.disabled = false;
    }
  });

  document.getElementById("quickPublishBtn").addEventListener("click", async () => {
    const btn = document.getElementById("quickPublishBtn");
    btn.disabled = true;
    const streamerInput = getSelectedStreamerInput();
    const youtubeUrl = state.youtubeUrl.trim();
    const rankingTopic = getSelectedRankingTopic();
    try {
      const ok = await triggerWorkflow({
        action: "live",
        format: youtubeUrl && state.selectedFormat !== "ranking" ? "clip" : state.selectedFormat,
        max_posts: "1",
        streamer: youtubeUrl ? "" : streamerInput,
        youtube_url: youtubeUrl,
        ranking_topic: state.selectedFormat === "ranking" ? rankingTopic : "",
      });
      if (ok) {
        saveActiveTrack({
          id: `trk_${Date.now()}`,
          action: "live",
          format: youtubeUrl && state.selectedFormat !== "ranking" ? "clip" : state.selectedFormat,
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
        showToast("Publish started.", "success");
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
    saveActiveTrack(null);
    state.selectedFormat = "auto";
    state.selectedRankingTopic = "";
    state.customRankingTopic = "";
    state.selectedStreamers = [];
    state.customStreamer = "";
    state.youtubeUrl = "";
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

  document.getElementById("clearTrackerBtn").addEventListener("click", (e) => {
    handleFullReset(e.currentTarget);
  });

  document.getElementById("clearQueueBtn")?.addEventListener("click", (e) => {
    handleFullReset(e.currentTarget);
  });
}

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
