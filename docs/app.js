const CONFIG = {
  owner: "alqabid",
  repo: "QAB",
  branch: "main",
  workflowFile: "qab-autopilot.yml",
  tokenStorageKey: "qab_gh_pat_v1",
  trackStorageKey: "qab_active_track_v1",
};

const VALID_PAGES = new Set(["home", "create", "approvals", "tracker", "published"]);

const state = {
  currentPage: "home",
  selectedFormat: "auto",
  proposals: [],
  calendarRows: [],
  runs: [],
  activeRun: null,
  activeJobSteps: [],
  activeTrack: loadActiveTrack(),
  pollTimer: null,
  toastTimer: null,
};

// UTF-8 safe base64 helpers for GitHub Contents API (supports emojis)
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

function getToken() {
  return (localStorage.getItem(CONFIG.tokenStorageKey) || "").trim();
}

function setToken(token) {
  const clean = (token || "").trim();
  if (clean) {
    localStorage.setItem(CONFIG.tokenStorageKey, clean);
  } else {
    localStorage.removeItem(CONFIG.tokenStorageKey);
  }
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
  }, 4500);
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
  const token = getToken();
  const headers = {
    Accept: "application/vnd.github+json",
    ...(options.headers || {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const url = `https://api.github.com/repos/${CONFIG.owner}/${CONFIG.repo}${apiPath}`;
  const res = await fetch(url, { ...options, headers, cache: "no-store" });
  if (!res.ok) {
    let errText = `${res.status}`;
    try {
      const data = await res.json();
      errText = data.message || errText;
    } catch {
      // ignore json parse failure
    }
    throw new Error(`GitHub API (${res.status}): ${errText}`);
  }
  if (res.status === 204) return null;
  return res.json();
}

async function readRepoFile(filePath) {
  try {
    const data = await ghApi(
      `/contents/${filePath}?ref=${encodeURIComponent(CONFIG.branch)}&t=${Date.now()}`
    );
    return { text: decodeBase64Utf8(data.content), sha: data.sha };
  } catch (err) {
    const rawUrl = `https://raw.githubusercontent.com/${CONFIG.owner}/${CONFIG.repo}/${CONFIG.branch}/${filePath}?t=${Date.now()}`;
    const res = await fetch(rawUrl, { cache: "no-store" });
    if (!res.ok) throw err;
    return { text: await res.text(), sha: null };
  }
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
      title: "1. Runner Queue",
      desc: "Waiting for Ubuntu cloud runner slot",
      match: () => false,
    },
    {
      key: "setup",
      title: "2. Environment & AI Models",
      desc: "Node, Python, Chromium & Whisper cache",
      match: (name) =>
        name.includes("checkout") ||
        name.includes("setup") ||
        name.includes("install") ||
        name.includes("cache"),
    },
    {
      key: "engine",
      title: "3. Generate Video & Upload",
      desc: "Clip download, Whisper subtitles, 1080×1920 render & upload",
      match: (name) => name.includes("run qab"),
    },
    {
      key: "sync",
      title: "4. Sync Queue & Calendar",
      desc: "Save YouTube Shorts link & update dashboard",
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
  // 1. 6h UTC countdown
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
  document.getElementById("homeNextLocal").textContent = `Next scout ${localStr} local · Tap to scout`;

  // 2. Active tracker clock ticks
  const run = getMatchedTrackRun() || state.activeRun;
  const isTracking = Boolean(state.activeTrack || state.activeRun);
  const banner = document.getElementById("liveBanner");
  const navDot = document.getElementById("navLiveDot");

  const isGeneratingNow =
    Boolean(state.activeRun) ||
    (state.activeTrack &&
      state.activeTrack.status !== "completed" &&
      state.activeTrack.status !== "failed");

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
  const hasToken = Boolean(getToken());
  const btn = document.getElementById("connectBtn");
  if (hasToken) {
    btn.className = "pill-btn pill-connected";
    btn.innerHTML = `<span class="icon-dot"></span> Connected`;
  } else {
    btn.className = "pill-btn pill-outline";
    btn.textContent = "Connect";
  }
}

function renderHomeStats() {
  const pendingCount = state.proposals.filter((p) => p.status === "PENDING").length;
  document.getElementById("navBadgeCount").textContent = String(pendingCount);
  document.getElementById("navBadgeCount").className =
    pendingCount > 0 ? "nav-badge-yellow" : "nav-badge-yellow empty";

  document.getElementById("homePendingVal").textContent = `${pendingCount} video${
    pendingCount === 1 ? "" : "s"
  }`;

  const engineVal = document.getElementById("homeEngineVal");
  const engineSub = document.getElementById("homeEngineSub");
  if (state.activeRun) {
    engineVal.textContent = state.activeRun.status === "queued" ? "Queued…" : "Generating…";
    engineSub.textContent = "Tap to watch live timing";
  } else if (state.runs[0]) {
    engineVal.textContent = state.runs[0].conclusion === "success" ? "Ready" : "Check Logs";
    engineSub.textContent = `Last run ${formatRelativeTime(state.runs[0].updated_at)}`;
  } else {
    engineVal.textContent = "Ready";
    engineSub.textContent = "Tap to view live tracker";
  }
}

function renderProposals() {
  const container = document.getElementById("proposalsContainer");
  const pending = state.proposals.filter((p) => p.status === "PENDING");

  if (pending.length === 0) {
    container.innerHTML = `
      <div class="empty-box">
        <div><strong>No pending AI video proposals right now.</strong></div>
        <div>Scout Twitch clips &amp; streamer news so you can preview and approve one.</div>
        <button type="button" class="pill-btn pill-dark" id="emptyScoutBtn">✨ Pick Category &amp; Scout</button>
      </div>
    `;
    document.getElementById("emptyScoutBtn")?.addEventListener("click", () => navigateTo("create"));
    return;
  }

  const cards = pending
    .map((p) => {
      const fmt = p.format || "clip";
      const fmtLabel =
        fmt === "comparison" ? "VS Comparison" : fmt === "news" ? "Streamer News" : "Viral Clip";
      const isSplit = fmt === "comparison" && p.previewImageUrl && p.secondaryPreviewImageUrl;

      let mediaHtml = `<div class="prop-fallback">${escapeHtml(p.streamerName || "QAB")}</div>`;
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
      const voLabel = fmt === "news" ? "News Anchor Voiceover Script" : "Intro Voiceover Hook";

      const links = [];
      if (p.sourceUrl) {
        links.push(
          `<a href="${escapeHtml(p.sourceUrl)}" target="_blank" rel="noopener noreferrer">${
            fmt === "news" ? "Read Source Article ↗" : "Watch Source Clip ↗"
          }</a>`
        );
      }
      if (p.secondarySourceUrl) {
        links.push(
          `<a href="${escapeHtml(p.secondarySourceUrl)}" target="_blank" rel="noopener noreferrer">${
            fmt === "news" ? "Watch B-Roll ↗" : "Watch Clip 2 ↗"
          }</a>`
        );
      }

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
            <div style="display:flex; gap:12px; font-size:12px; flex-wrap:wrap">${links.join("")}</div>
            <div class="field-wrap">
              <label>YouTube Title</label>
              <input class="prop-title" type="text" maxlength="98" value="${escapeHtml(
                p.plan?.youtubeTitle || ""
              )}" />
            </div>
            <div class="field-wrap">
              <label>Thumbnail Poster Headline</label>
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
                Approve &amp; Publish →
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
  container.querySelectorAll(".approve-btn").forEach((btn) =>
    btn.addEventListener("click", () => handleApproveProposal(btn.dataset.id))
  );
  container.querySelectorAll(".reject-btn").forEach((btn) =>
    btn.addEventListener("click", () => handleRejectProposal(btn.dataset.id))
  );
}

function renderTracker() {
  const body = document.getElementById("trackerBody");
  const track = state.activeTrack;
  const matchedRun = getMatchedTrackRun();
  const displayRun = matchedRun || state.activeRun || (!track ? state.runs[0] : null);

  if (!track && !displayRun) {
    body.innerHTML = `
      <div class="empty-box">
        <div><strong>No video is being tracked right now.</strong></div>
        <div>Approve a proposal or start scouting a category to track timing live step-by-step.</div>
        <button type="button" class="pill-btn pill-dark" id="trackerGoCreateBtn">Create or Scout Now</button>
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
  let statusBadgeHtml = `<span class="tag-pill" style="background:var(--blue-soft);color:var(--blue)">Starting…</span>`;
  let phaseHint = "Dispatching cloud runner…";

  if (isSuccess) {
    pct = 100;
    statusBadgeHtml = `<span class="tag-pill" style="background:var(--mint-soft);color:#166534">Published / Complete ✓</span>`;
    phaseHint = `Finished in ${formatDuration(elapsedMs)}`;
  } else if (isFailed) {
    pct = 100;
    statusBadgeHtml = `<span class="tag-pill" style="background:var(--crimson-soft);color:#b91c1c">Failed (${escapeHtml(
      displayRun.conclusion
    )})</span>`;
    phaseHint = "Check GitHub Actions log for error details.";
  } else if (displayRun?.status === "queued") {
    pct = 12;
    statusBadgeHtml = `<span class="tag-pill" style="background:var(--yellow-soft);color:#854d0e">Queued…</span>`;
    phaseHint = "Waiting for GitHub Actions runner to boot…";
  } else if (displayRun?.status === "in_progress") {
    const metrics = computeStepTimingMetrics(state.activeJobSteps, displayRun);
    if (metrics[1].status === "active") {
      pct = 28;
      phaseHint = "Preparing FFmpeg, Python & Whisper dependencies…";
    } else if (metrics[2].status === "active") {
      const ratio = Math.min(0.92, 0.35 + (metrics[2].ms / 1000 / Math.max(45, expectedSec - 25)) * 0.55);
      pct = Math.round(ratio * 100);
      if (track?.action === "propose") {
        phaseHint = "Scouting Twitch/News & running Whisper transcription…";
      } else if (pct < 60) {
        phaseHint = "Downloading clip, running Whisper & generating Edge-TTS VO…";
      } else if (pct < 86) {
        phaseHint = "Rendering 1080×1920 Remotion video & custom thumbnail…";
      } else {
        phaseHint = "Normalizing loudness (-14 LUFS) & uploading to YouTube Shorts…";
      }
    } else if (metrics[3].status === "active") {
      pct = 94;
      phaseHint = "Committing updated YouTube link & calendar…";
    } else {
      pct = 22;
      phaseHint = "Running workflow step…";
    }
    statusBadgeHtml = `<span class="tag-pill" style="background:var(--blue-soft);color:var(--blue)">Generating Live ●</span>`;
  }

  const stepMetrics = computeStepTimingMetrics(state.activeJobSteps, displayRun);
  const titleText =
    track?.title || displayRun?.display_title || "QAB Automated Short";
  const subTitleText = track
    ? `${(track.format || "auto").toUpperCase()} · ${track.streamerName || "@qabid1"}`
    : `Run #${displayRun?.run_number || ""}`;

  const startedClock = new Date(startMs).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });

  // Check if we resolved a published YouTube link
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
      ? "Done ✓"
      : "Stopped"
    : expectedSec - elapsedSec > 10
      ? `~${formatDuration((expectedSec - elapsedSec) * 1000)}`
      : "Almost done";

  const showCongrats = isSuccess;
  const isProposeTrack = track?.action === "propose";

  body.innerHTML = `
    <div class="tracker-hero-card">
      <div class="tracker-top">
        <div>
          ${statusBadgeHtml}
          <h3 class="tracker-video-title">${escapeHtml(titleText)}</h3>
          <div style="font-size:13px; color:var(--muted)">
            ${escapeHtml(subTitleText)} · Started at ${escapeHtml(startedClock)}
            ${
              displayRun?.html_url
                ? ` · <a href="${escapeHtml(displayRun.html_url)}" target="_blank" rel="noopener noreferrer">View Live Logs ↗</a>`
                : ""
            }
          </div>
        </div>

        <div class="tracker-clocks">
          <div class="clock-box">
            <div class="clock-label">Elapsed Time</div>
            <div id="trackerElapsed" class="clock-value mono">${formatDuration(elapsedMs)}</div>
          </div>
          <div class="clock-box">
            <div class="clock-label">Est. Remaining</div>
            <div id="trackerEta" class="clock-value mono" style="color:var(--blue)">${etaStr}</div>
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

      <div class="timeline-list">
        ${stepMetrics
          .map((st) => {
            const sym =
              st.status === "done"
                ? "✓"
                : st.status === "failed"
                  ? "!"
                  : st.status === "active"
                    ? "●"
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
          <div style="font-size:16px; font-weight:800">
            ${isProposeTrack ? "🎉 Proposal Ready for Your Review!" : "🎉 Video Published to @qabid1!"}
          </div>
          <div style="font-size:13px; color:var(--muted); margin-top:4px">
            Total cloud time: <span class="mono">${formatDuration(elapsedMs)}</span>
          </div>
        </div>
        <div style="display:flex; gap:10px; flex-wrap:wrap">
          ${
            isProposeTrack
              ? `<button type="button" class="pill-btn pill-dark" id="goApprovalsBtn">Review &amp; Approve →</button>`
              : publishedUrl
                ? `<a class="pill-btn pill-dark" href="${escapeHtml(
                    publishedUrl
                  )}" target="_blank" rel="noopener noreferrer">Watch on YouTube Shorts ↗</a>`
                : `<a class="pill-btn pill-dark" href="https://www.youtube.com/@qabid1/shorts" target="_blank" rel="noopener noreferrer">Open @qabid1 Shorts ↗</a>`
          }
        </div>
      </div>
    </div>
  `;

  document.getElementById("goApprovalsBtn")?.addEventListener("click", () => navigateTo("approvals"));
}

function renderPublishedHistory() {
  const pubEl = document.getElementById("publishedList");
  const realRows = state.calendarRows
    .filter((r) => r.Project_ID && !r.Project_ID.startsWith("EXAMPLE_") && r.YouTube_URL)
    .reverse()
    .slice(0, 8);

  if (realRows.length === 0) {
    pubEl.innerHTML = `<div class="empty-box">No published Shorts yet.</div>`;
  } else {
    pubEl.innerHTML = realRows
      .map(
        (r) => `
        <div class="row-item">
          <div class="row-main">
            <div class="row-title">${escapeHtml(r.Streamer)} — ${escapeHtml(r.Title_Hook)}</div>
            <div class="row-sub mono">${escapeHtml(r.Format)} · ${escapeHtml(r.Publish_Date || "")}</div>
          </div>
          <a class="pill-btn pill-soft" style="padding:7px 12px;font-size:12px" href="${escapeHtml(
            r.YouTube_URL
          )}" target="_blank" rel="noopener noreferrer">Watch ↗</a>
        </div>
      `
      )
      .join("");
  }

  const runsEl = document.getElementById("runsList");
  if (state.runs.length === 0) {
    runsEl.innerHTML = `<div class="empty-box">No cloud runs yet.</div>`;
  } else {
    runsEl.innerHTML = state.runs
      .slice(0, 8)
      .map((r) => {
        const startTs = Date.parse(r.run_started_at || r.created_at);
        const endTs = Date.parse(r.updated_at || r.created_at);
        const dur =
          r.status === "completed" ? formatDuration(Math.max(0, endTs - startTs)) : "LIVE";
        const color =
          r.status !== "completed"
            ? "var(--blue)"
            : r.conclusion === "success"
              ? "var(--mint)"
              : "var(--crimson)";
        return `
          <div class="row-item">
            <div class="row-main">
              <div class="row-title">
                <span style="color:${color}">●</span> ${escapeHtml(r.display_title || r.name)}
              </div>
              <div class="row-sub mono">#${r.run_number} · ${dur} · ${escapeHtml(
          formatRelativeTime(r.created_at)
        )}</div>
            </div>
            <a class="pill-btn pill-soft" style="padding:7px 12px;font-size:12px" href="${escapeHtml(
              r.html_url
            )}" target="_blank" rel="noopener noreferrer">Logs ↗</a>
          </div>
        `;
      })
      .join("");
  }
}

async function refreshAll() {
  try {
    const [proposalsFile, calendarFile, runsRes] = await Promise.all([
      readRepoFile("_queue/proposals.json").catch(() => ({ text: "[]", sha: null })),
      readRepoFile("_ops/content-calendar.csv").catch(() => ({ text: "", sha: null })),
      ghApi(`/actions/runs?per_page=10`).catch(() => ({ workflow_runs: [] })),
    ]);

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

    // Update persistent tracker status if its matched run just finished
    if (state.activeTrack && matchedRun && matchedRun.status === "completed") {
      if (state.activeTrack.status !== "completed" && state.activeTrack.status !== "failed") {
        state.activeTrack.status =
          matchedRun.conclusion === "success" ? "completed" : "failed";
        state.activeTrack.completedAtMs = Date.parse(matchedRun.updated_at || "") || Date.now();
        saveActiveTrack(state.activeTrack);
        showToast(
          matchedRun.conclusion === "success"
            ? state.activeTrack.action === "propose"
              ? "Proposal is ready for your approval!"
              : "Video published live to @qabid1!"
            : "Cloud run ended with an error. Check logs.",
          matchedRun.conclusion === "success" ? "success" : "error"
        );
      }
    }

    renderHomeStats();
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

function requireToken() {
  if (!getToken()) {
    openTokenModal();
    showToast("Connect your GitHub token first.", "error");
    return false;
  }
  return true;
}

async function triggerWorkflow(inputs) {
  if (!requireToken()) return false;
  await ghApi(`/actions/workflows/${CONFIG.workflowFile}/dispatches`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ref: CONFIG.branch, inputs }),
  });
  return true;
}

async function handleApproveProposal(proposalId) {
  if (!requireToken()) return;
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

  try {
    await triggerWorkflow({
      action: "publish-proposal",
      format: prop?.format || "auto",
      max_posts: "1",
      proposal_id: proposalId,
      override_title: titleVal.slice(0, 98),
      override_thumb_headline: thumbVal.slice(0, 48),
      override_vo: voVal.slice(0, 400),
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
    showToast("Approved! Tracking live until published on YouTube.", "success");
    setTimeout(refreshAll, 2500);
  } catch (err) {
    showToast(`Failed to approve: ${err.message}`, "error");
    if (btn) {
      btn.disabled = false;
      btn.textContent = "Approve & Publish →";
    }
  }
}

async function handleRejectProposal(proposalId) {
  if (!requireToken()) return;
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
    showToast("Skipped proposal.", "success");
    await refreshAll();
  } catch (err) {
    showToast(`Skip failed: ${err.message}`, "error");
    if (rejectBtn) {
      rejectBtn.disabled = false;
      rejectBtn.textContent = "Skip";
    }
  }
}

function openTokenModal() {
  document.getElementById("tokenInput").value = getToken();
  document.getElementById("tokenModal").classList.remove("hidden");
}

function closeTokenModal() {
  document.getElementById("tokenModal").classList.add("hidden");
}

function bindEvents() {
  document.querySelectorAll("[data-nav]").forEach((el) => {
    el.addEventListener("click", () => navigateTo(el.dataset.nav));
  });

  document.getElementById("connectBtn").addEventListener("click", openTokenModal);
  document.getElementById("closeModalBtn").addEventListener("click", closeTokenModal);
  document.getElementById("refreshBtn").addEventListener("click", () => {
    refreshAll();
    showToast("Synced with GitHub.", "info");
  });

  document.getElementById("saveTokenBtn").addEventListener("click", async () => {
    setToken(document.getElementById("tokenInput").value);
    renderConnectionState();
    closeTokenModal();
    await refreshAll();
    showToast("Connected!", "success");
  });

  document.getElementById("disconnectTokenBtn").addEventListener("click", () => {
    setToken("");
    renderConnectionState();
    closeTokenModal();
    showToast("Token removed from this browser.", "info");
  });

  document.querySelectorAll(".cat-card").forEach((card) => {
    card.addEventListener("click", () => {
      document.querySelectorAll(".cat-card").forEach((c) => c.classList.remove("selected"));
      card.classList.add("selected");
      state.selectedFormat = card.dataset.format || "auto";
    });
  });

  document.getElementById("scoutProposeBtn").addEventListener("click", async () => {
    const btn = document.getElementById("scoutProposeBtn");
    btn.disabled = true;
    try {
      const ok = await triggerWorkflow({
        action: "propose",
        format: state.selectedFormat,
        max_posts: "1",
      });
      if (ok) {
        saveActiveTrack({
          id: `trk_${Date.now()}`,
          action: "propose",
          format: state.selectedFormat,
          title: `Scouting ${state.selectedFormat.toUpperCase()} Proposals`,
          streamerName: "Twitch Clips & News",
          proposalId: "",
          dispatchedAtMs: Date.now(),
          matchedRunId: null,
          status: "dispatching",
          youtubeUrl: "",
          completedAtMs: null,
        });
        navigateTo("tracker");
        renderTracker();
        showToast("Scouting started — tracking live!", "success");
        setTimeout(refreshAll, 2500);
      }
    } catch (err) {
      showToast(`Scout failed: ${err.message}`, "error");
    } finally {
      btn.disabled = false;
    }
  });

  document.getElementById("quickPublishBtn").addEventListener("click", async () => {
    const btn = document.getElementById("quickPublishBtn");
    btn.disabled = true;
    try {
      const ok = await triggerWorkflow({
        action: "live",
        format: state.selectedFormat,
        max_posts: "1",
      });
      if (ok) {
        saveActiveTrack({
          id: `trk_${Date.now()}`,
          action: "live",
          format: state.selectedFormat,
          title: `Quick Auto-Publish (${state.selectedFormat.toUpperCase()})`,
          streamerName: "@qabid1",
          proposalId: "",
          dispatchedAtMs: Date.now(),
          matchedRunId: null,
          status: "dispatching",
          youtubeUrl: "",
          completedAtMs: null,
        });
        navigateTo("tracker");
        renderTracker();
        showToast("Quick Publish started — tracking live!", "success");
        setTimeout(refreshAll, 2500);
      }
    } catch (err) {
      showToast(`Quick Publish failed: ${err.message}`, "error");
    } finally {
      btn.disabled = false;
    }
  });

  document.getElementById("clearTrackerBtn").addEventListener("click", () => {
    saveActiveTrack(null);
    renderTracker();
    updateLiveClocks();
    showToast("Tracker cleared.", "info");
  });
}

function init() {
  renderConnectionState();
  bindEvents();

  const initialHash = window.location.hash.replace("#", "").trim().toLowerCase();
  if (VALID_PAGES.has(initialHash)) {
    navigateTo(initialHash);
  }

  updateLiveClocks();
  setInterval(updateLiveClocks, 1000);
  refreshAll();
}

init();
