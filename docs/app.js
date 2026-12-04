const CONFIG = {
  owner: "alqabid",
  repo: "QAB",
  branch: "main",
  workflowFile: "qab-autopilot.yml",
  tokenStorageKey: "qab_gh_pat_v1",
};

const state = {
  selectedFormat: "auto",
  proposals: [],
  proposalsSha: null,
  calendarRows: [],
  runs: [],
  activeRun: null,
  activeJobSteps: [],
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
    return {
      text: decodeBase64Utf8(data.content),
      sha: data.sha,
    };
  } catch (err) {
    // Fallback to raw CDN if unauthenticated rate limit hits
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

function updateCountdownClock() {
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

  document.getElementById("countdownClock").textContent = `${String(h).padStart(
    2,
    "0"
  )}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;

  const localStr = next.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
  const utcStr = `${String(next.getUTCHours()).padStart(2, "0")}:00 UTC`;
  document.getElementById(
    "nextRunLocal"
  ).textContent = `Next scout at ${localStr} local (${utcStr})`;

  // Live elapsed timer if a workflow run is active
  if (state.activeRun) {
    const startTs = Date.parse(
      state.activeRun.run_started_at || state.activeRun.created_at
    );
    document.getElementById("elapsedTimer").textContent = formatDuration(
      Date.now() - startTs
    );
  }
}

function renderConnectionState() {
  const hasToken = Boolean(getToken());
  const pill = document.getElementById("connPill");
  const text = document.getElementById("connText");
  const btn = document.getElementById("connectBtn");
  if (hasToken) {
    pill.className = "status-pill connected";
    text.textContent = "Connected (Controls Active)";
    btn.textContent = "⚙️ Token Connected";
    btn.className = "btn";
  } else {
    pill.className = "status-pill readonly";
    text.textContent = "Read-Only (Add Token)";
    btn.textContent = "🔑 Connect GitHub";
    btn.className = "btn btn-primary";
  }
}

function mapStepsTo4Stages(steps) {
  const states = ["", "", "", ""];
  if (!steps || steps.length === 0) return states;

  const isDone = (matchers) =>
    steps.some(
      (s) =>
        matchers.some((m) => s.name.toLowerCase().includes(m)) &&
        s.conclusion === "success"
    );
  const isActive = (matchers) =>
    steps.some(
      (s) =>
        matchers.some((m) => s.name.toLowerCase().includes(m)) &&
        s.status === "in_progress"
    );
  const isFailed = (matchers) =>
    steps.some(
      (s) =>
        matchers.some((m) => s.name.toLowerCase().includes(m)) &&
        s.conclusion === "failure"
    );

  // Stage 0: Setup
  if (isFailed(["checkout", "setup", "install", "cache"])) states[0] = "failed";
  else if (isDone(["install node"])) states[0] = "done";
  else if (isActive(["checkout", "setup", "install", "cache"])) states[0] = "active";

  // Stage 1: Engine Running (Scout/Transcribe/Render)
  if (isFailed(["run qab"])) {
    states[1] = "failed";
    states[2] = "failed";
  } else if (isDone(["run qab"])) {
    states[1] = "done";
    states[2] = "done";
  } else if (isActive(["run qab"])) {
    const startTs = Date.parse(
      state.activeRun?.run_started_at || state.activeRun?.created_at || ""
    );
    const sec = Number.isNaN(startTs) ? 0 : (Date.now() - startTs) / 1000;
    if (sec < 70) {
      states[1] = "active";
    } else {
      states[1] = "done";
      states[2] = "active";
    }
  }

  // Stage 3: Commit / Artifacts
  if (isFailed(["commit", "upload rendered"])) states[3] = "failed";
  else if (isDone(["commit"])) states[3] = "done";
  else if (isActive(["commit", "upload rendered"])) states[3] = "active";

  return states;
}

function renderEngineMonitor() {
  const headline = document.getElementById("engineHeadline");
  const sub = document.getElementById("engineSub");
  const elapsed = document.getElementById("elapsedTimer");

  const run = state.activeRun || state.runs[0];
  if (state.activeRun) {
    const statusWord =
      state.activeRun.status === "queued" ? "Queued on runner" : "Processing video...";
    headline.textContent = statusWord;
    sub.innerHTML = `${escapeHtml(state.activeRun.display_title || "QAB Engine")} · <a href="${escapeHtml(
      state.activeRun.html_url
    )}" target="_blank" rel="noopener noreferrer">Open Live Logs ↗</a>`;
  } else if (run) {
    elapsed.textContent =
      run.conclusion === "success" ? "READY" : String(run.conclusion || "IDLE").toUpperCase();
    headline.textContent =
      run.conclusion === "success" ? "Idle (Last run passed)" : `Last run: ${run.conclusion}`;
    sub.innerHTML = `Last finished ${formatRelativeTime(run.updated_at)} · <a href="${escapeHtml(
      run.html_url
    )}" target="_blank" rel="noopener noreferrer">View Logs ↗</a>`;
  } else {
    elapsed.textContent = "IDLE";
    headline.textContent = "Idle & Ready";
    sub.textContent = "Pick a category below to scout or publish.";
  }

  const stageClasses = mapStepsTo4Stages(state.activeJobSteps);
  for (let i = 0; i < 4; i++) {
    const el = document.getElementById(`stage-${i}`);
    el.className = `stage-pill ${stageClasses[i]}`.trim();
  }
}

function renderProposals() {
  const container = document.getElementById("proposalsContainer");
  const pending = state.proposals.filter((p) => p.status === "PENDING");
  document.getElementById("pendingCount").textContent = String(pending.length);

  if (pending.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <strong>No pending proposals right now.</strong><br/>
        Click <strong>Scout &amp; Send Proposal for Confirmation</strong> above, or wait for the next 6-hour scheduled scout.
      </div>
    `;
    return;
  }

  const html = pending
    .map((p) => {
      const fmt = p.format || "clip";
      const fmtLabel =
        fmt === "comparison"
          ? "VS COMPARISON"
          : fmt === "news"
            ? "BREAKING NEWS"
            : "VIRAL CLIP";

      const isSplitPreview =
        fmt === "comparison" && p.previewImageUrl && p.secondaryPreviewImageUrl;

      let previewHtml = `<div class="preview-fallback">${escapeHtml(
        p.streamerName || "QAB"
      )} · ${fmtLabel}</div>`;
      if (isSplitPreview) {
        previewHtml = `
          <img src="${escapeHtml(p.previewImageUrl)}" alt="${escapeHtml(p.streamerName)}" loading="lazy" />
          <img src="${escapeHtml(p.secondaryPreviewImageUrl)}" alt="${escapeHtml(p.secondaryStreamerName)}" loading="lazy" />
        `;
      } else if (p.previewImageUrl) {
        previewHtml = `<img src="${escapeHtml(p.previewImageUrl)}" alt="${escapeHtml(
          p.streamerName
        )}" loading="lazy" />`;
      }

      const streamerHeader =
        fmt === "comparison" && p.secondaryStreamerName
          ? `${p.streamerName} vs ${p.secondaryStreamerName}`
          : p.streamerName || "Streamer";

      const voLabel =
        fmt === "news" ? "News Anchor Voiceover Script" : "Intro Voiceover Hook";
      const voVal = fmt === "news" ? p.plan?.newsScript || "" : p.plan?.introVoText || "";

      const links = [];
      if (p.sourceUrl) {
        links.push(
          `<a href="${escapeHtml(p.sourceUrl)}" target="_blank" rel="noopener noreferrer">${
            fmt === "news" ? "Read News Source ↗" : "Watch Clip Source ↗"
          }</a>`
        );
      }
      if (p.secondarySourceUrl) {
        links.push(
          `<a href="${escapeHtml(
            p.secondarySourceUrl
          )}" target="_blank" rel="noopener noreferrer">${
            fmt === "news" ? "Watch B-Roll Clip ↗" : "Watch Clip 2 Source ↗"
          }</a>`
        );
      }

      return `
        <article class="proposal-card" data-prop-id="${escapeHtml(p.id)}">
          <div class="proposal-preview ${isSplitPreview ? "split-preview" : ""}">
            ${previewHtml}
            <span class="format-badge ${escapeHtml(fmt)}">${fmtLabel}</span>
          </div>
          <div class="proposal-body">
            <div class="proposal-meta">
              <span class="streamer-title">${escapeHtml(streamerHeader)}</span>
              <span class="mono">${escapeHtml(formatRelativeTime(p.createdAt))}</span>
            </div>

            <div class="proposal-links">${links.join("")}</div>

            <div class="field-group">
              <label>YouTube Title</label>
              <input class="prop-title" type="text" maxlength="98" value="${escapeHtml(
                p.plan?.youtubeTitle || ""
              )}" />
            </div>

            <div class="field-group">
              <label>Thumbnail Poster Headline</label>
              <input class="prop-thumb" type="text" maxlength="48" value="${escapeHtml(
                p.plan?.thumbHeadline || p.plan?.hookHeadline || ""
              )}" />
            </div>

            <div class="field-group">
              <label>${voLabel}</label>
              <textarea class="prop-vo">${escapeHtml(voVal)}</textarea>
            </div>

            <div class="proposal-actions">
              <button type="button" class="btn btn-primary approve-btn" data-id="${escapeHtml(
                p.id
              )}">
                ✅ Approve &amp; Publish Live
              </button>
              <button type="button" class="btn btn-danger reject-btn" data-id="${escapeHtml(
                p.id
              )}">
                Skip
              </button>
            </div>
          </div>
        </article>
      `;
    })
    .join("");

  container.innerHTML = `<div class="proposals-list">${html}</div>`;

  container.querySelectorAll(".approve-btn").forEach((btn) => {
    btn.addEventListener("click", () => handleApproveProposal(btn.dataset.id));
  });
  container.querySelectorAll(".reject-btn").forEach((btn) => {
    btn.addEventListener("click", () => handleRejectProposal(btn.dataset.id));
  });
}

function renderPublishedHistory() {
  const el = document.getElementById("publishedList");
  const realRows = state.calendarRows
    .filter((r) => r.Project_ID && !r.Project_ID.startsWith("EXAMPLE_") && r.YouTube_URL)
    .reverse()
    .slice(0, 6);

  document.getElementById("publishedSummary").textContent = `${realRows.length} recent upload(s) tracked · Auto-publish locked until approval.`;

  if (realRows.length === 0) {
    el.innerHTML = `<div class="empty-state">No published Shorts logged yet.</div>`;
    return;
  }

  el.innerHTML = realRows
    .map(
      (r) => `
      <div class="list-item">
        <div class="list-item-main">
          <div class="list-item-title">${escapeHtml(r.Streamer)} — ${escapeHtml(r.Title_Hook)}</div>
          <div class="list-item-sub mono">${escapeHtml(r.Format)} · ${escapeHtml(
        r.Publish_Date || ""
      )} · ${escapeHtml(r.Status)}</div>
        </div>
        <a class="btn" href="${escapeHtml(
          r.YouTube_URL
        )}" target="_blank" rel="noopener noreferrer">Watch ↗</a>
      </div>
    `
    )
    .join("");
}

function renderRunsHistory() {
  const el = document.getElementById("runsList");
  if (!state.runs || state.runs.length === 0) {
    el.innerHTML = `<div class="empty-state">No workflow runs fetched yet.</div>`;
    return;
  }

  el.innerHTML = state.runs
    .slice(0, 6)
    .map((r) => {
      const startTs = Date.parse(r.run_started_at || r.created_at);
      const endTs = Date.parse(r.updated_at || r.created_at);
      const dur =
        r.status === "completed" ? formatDuration(Math.max(0, endTs - startTs)) : "LIVE";
      const badgeColor =
        r.status !== "completed"
          ? "var(--volt)"
          : r.conclusion === "success"
            ? "var(--green)"
            : "var(--crimson)";
      return `
        <div class="list-item">
          <div class="list-item-main">
            <div class="list-item-title">
              <span style="color: ${badgeColor}">●</span>
              ${escapeHtml(r.display_title || r.name)}
            </div>
            <div class="list-item-sub mono">
              #${r.run_number} · ${escapeHtml(r.event)} · ${dur} · ${escapeHtml(
        formatRelativeTime(r.created_at)
      )}
            </div>
          </div>
          <a class="btn" href="${escapeHtml(
            r.html_url
          )}" target="_blank" rel="noopener noreferrer">Logs ↗</a>
        </div>
      `;
    })
    .join("");
}

async function refreshAll() {
  try {
    const [proposalsFile, calendarFile, runsRes] = await Promise.all([
      readRepoFile("_queue/proposals.json").catch(() => ({ text: "[]", sha: null })),
      readRepoFile("_ops/content-calendar.csv").catch(() => ({ text: "", sha: null })),
      ghApi(`/actions/runs?per_page=8`).catch(() => ({ workflow_runs: [] })),
    ]);

    try {
      const parsed = JSON.parse(proposalsFile.text || "[]");
      state.proposals = Array.isArray(parsed) ? parsed : [];
      state.proposalsSha = proposalsFile.sha;
    } catch {
      state.proposals = [];
    }

    state.calendarRows = parseCalendarCsv(calendarFile.text);
    state.runs = runsRes.workflow_runs || [];
    state.activeRun =
      state.runs.find((r) => r.status === "in_progress" || r.status === "queued") || null;

    const targetRunForSteps = state.activeRun || state.runs[0];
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

    renderEngineMonitor();
    renderProposals();
    renderPublishedHistory();
    renderRunsHistory();
    scheduleNextPoll();
  } catch (err) {
    showToast(`Refresh warning: ${err.message}`, "error");
  }
}

function scheduleNextPoll() {
  clearTimeout(state.pollTimer);
  const delayMs = state.activeRun ? 8000 : 45000;
  state.pollTimer = setTimeout(refreshAll, delayMs);
}

function requireToken() {
  const token = getToken();
  if (!token) {
    openTokenModal();
    showToast("Connect your GitHub token first to trigger or approve videos.", "error");
    return false;
  }
  return true;
}

async function triggerWorkflow(inputs) {
  if (!requireToken()) return false;
  await ghApi(`/actions/workflows/${CONFIG.workflowFile}/dispatches`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      ref: CONFIG.branch,
      inputs,
    }),
  });
  return true;
}

async function handleApproveProposal(proposalId) {
  if (!requireToken()) return;
  const card = document.querySelector(`.proposal-card[data-prop-id="${CSS.escape(proposalId)}"]`);
  const approveBtn = card?.querySelector(".approve-btn");
  const rejectBtn = card?.querySelector(".reject-btn");
  const titleVal = card?.querySelector(".prop-title")?.value?.trim() || "";
  const thumbVal = card?.querySelector(".prop-thumb")?.value?.trim() || "";
  const voVal = card?.querySelector(".prop-vo")?.value?.trim() || "";

  if (approveBtn) {
    approveBtn.disabled = true;
    approveBtn.textContent = "⏳ Dispatching Publish...";
  }
  if (rejectBtn) rejectBtn.disabled = true;

  try {
    await triggerWorkflow({
      action: "publish-proposal",
      format: "auto",
      max_posts: "1",
      proposal_id: proposalId,
      override_title: titleVal.slice(0, 98),
      override_thumb_headline: thumbVal.slice(0, 48),
      override_vo: voVal.slice(0, 400),
    });
    showToast("Approved! Rendering & publishing live to @qabid1...", "success");
    if (approveBtn) approveBtn.textContent = "🚀 Publishing Queued";
    setTimeout(refreshAll, 3000);
  } catch (err) {
    showToast(`Failed to dispatch approval: ${err.message}`, "error");
    if (approveBtn) {
      approveBtn.disabled = false;
      approveBtn.textContent = "✅ Approve & Publish Live";
    }
    if (rejectBtn) rejectBtn.disabled = false;
  }
}

async function handleRejectProposal(proposalId) {
  if (!requireToken()) return;
  const card = document.querySelector(`.proposal-card[data-prop-id="${CSS.escape(proposalId)}"]`);
  const rejectBtn = card?.querySelector(".reject-btn");
  if (rejectBtn) {
    rejectBtn.disabled = true;
    rejectBtn.textContent = "Skipping...";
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
    showToast("Proposal skipped and removed from pending queue.", "success");
    await refreshAll();
  } catch (err) {
    showToast(`Could not skip proposal: ${err.message}`, "error");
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
  document.getElementById("connectBtn").addEventListener("click", openTokenModal);
  document.getElementById("closeModalBtn").addEventListener("click", closeTokenModal);
  document.getElementById("refreshBtn").addEventListener("click", () => {
    refreshAll();
    showToast("Refreshing status & proposals...", "info");
  });

  document.getElementById("saveTokenBtn").addEventListener("click", async () => {
    const val = document.getElementById("tokenInput").value;
    setToken(val);
    renderConnectionState();
    closeTokenModal();
    await refreshAll();
    showToast("GitHub token saved in this browser!", "success");
  });

  document.getElementById("disconnectTokenBtn").addEventListener("click", () => {
    setToken("");
    renderConnectionState();
    closeTokenModal();
    showToast("Disconnected token from this browser.", "info");
  });

  document.querySelectorAll(".cat-tile").forEach((tile) => {
    tile.addEventListener("click", () => {
      document.querySelectorAll(".cat-tile").forEach((t) => t.classList.remove("selected"));
      tile.classList.add("selected");
      state.selectedFormat = tile.dataset.format || "auto";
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
        showToast(
          `Scouting "${state.selectedFormat.toUpperCase()}" proposals now (~45s)!`,
          "success"
        );
        setTimeout(refreshAll, 3000);
      }
    } catch (err) {
      showToast(`Trigger failed: ${err.message}`, "error");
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
        showToast(
          `Quick Auto-Publish started for "${state.selectedFormat.toUpperCase()}"!`,
          "success"
        );
        setTimeout(refreshAll, 3000);
      }
    } catch (err) {
      showToast(`Quick Publish failed: ${err.message}`, "error");
    } finally {
      btn.disabled = false;
    }
  });
}

function init() {
  renderConnectionState();
  bindEvents();
  updateCountdownClock();
  setInterval(updateCountdownClock, 1000);
  refreshAll();
}

init();
