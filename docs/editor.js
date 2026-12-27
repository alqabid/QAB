/* QAB Matte Studio Video Editor (docs/editor.js)
 * Warm charcoal studio NLE (#211F20 / #F05454 / #E3EC58), 60fps Canvas2D monitor,
 * rule-of-thirds grid, interactive zoom dial, local video/image playback,
 * filmstrip timeline, WebCodecs/MediaRecorder local WebM export, CMX3600 EDL export,
 * and full Backend Editor Hub integration (web search, URL import, open-source auto-edit).
 */
(function () {
  "use strict";

  const TRANSITION_CYCLE = [
    "whip-pan",
    "crash-zoom-burn",
    "rack-focus",
    "shutter-snap",
    "fade",
  ];

  const TRANSITION_LABELS = {
    "whip-pan": "Whip Pan",
    "crash-zoom-burn": "Crash Burn",
    "rack-focus": "Rack Focus",
    "shutter-snap": "Shutter",
    fade: "Fade",
  };

  const LAYOUT_LABELS = {
    "speaker-spotlight": "Speaker Hero",
    "number-impact": "Odometer KPI",
    "contrast-shift": "Contrast Split",
    "step-loop": "3-Step Loop",
    "quote-thread": "Chat Thread",
    "kinetic-statement": "Kinetic Ring",
    "vintage-dossier": "Desk Dossier",
    "cinematic-video": "Cinema B-Roll",
  };

  const ACCENT_BY_LAYOUT = {
    "speaker-spotlight": "#e3ec58",
    "number-impact": "#f05454",
    "contrast-shift": "#e3ec58",
    "step-loop": "#52c48c",
    "quote-thread": "#e5e0db",
    "kinetic-statement": "#f05454",
    "vintage-dossier": "#d6a461",
    "cinematic-video": "#e3ec58",
  };

  const GRADE_TINTS = {
    original: "",
    "teal-amber": "rgba(255, 165, 65, 0.14)",
    midnight: "rgba(35, 65, 165, 0.22)",
    dossier: "rgba(180, 128, 62, 0.22)",
    "editorial-light": "rgba(243, 242, 238, 0.12)",
  };

  const editorState = {
    sourceType: "blank",
    sourceId: "",
    sourcePayload: null,
    title: "Untitled Video",
    aspect: "16:9",
    editStyle: "animated-story",
    thumbMode: "video-frame",
    privacy: "public",
    showCaptions: true,
    captionStyle: "editorial",
    showGrid: true,
    clipZoom: 1.0,
    autoTrimSilence: true,
    smartSceneCuts: true,
    musicTrack: "doc-noir-piano.mp3",
    musicVolume: 0.06,
    voicePreview: false,
    loop: true,
    playing: false,
    currentTimeSec: 0,
    zoomPxPerSec: 38,
    selectedClipId: "",
    clips: [],
    assets: [],
    webResults: [],
    undoStack: [],
    redoStack: [],
    lastSpokenClipId: "",
  };

  let rafId = 0;
  let lastTickMs = 0;
  let bound = false;
  const imageCache = new Map();
  const videoCache = new Map();

  function uid(prefix = "clip") {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  }

  function bridge() {
    return window.__qabStudioBridge || null;
  }

  function toast(msg, kind = "info") {
    const b = bridge();
    if (b && typeof b.showToast === "function") b.showToast(msg, kind);
  }

  function esc(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function cloneStateSnapshot() {
    return JSON.stringify({
      title: editorState.title,
      aspect: editorState.aspect,
      editStyle: editorState.editStyle,
      thumbMode: editorState.thumbMode,
      showCaptions: editorState.showCaptions,
      captionStyle: editorState.captionStyle,
      showGrid: editorState.showGrid,
      clipZoom: editorState.clipZoom,
      musicTrack: editorState.musicTrack,
      musicVolume: editorState.musicVolume,
      clips: editorState.clips,
      selectedClipId: editorState.selectedClipId,
    });
  }

  function pushUndo() {
    editorState.undoStack.push(cloneStateSnapshot());
    if (editorState.undoStack.length > 30) editorState.undoStack.shift();
    editorState.redoStack = [];
  }

  function applySnapshot(jsonStr) {
    try {
      const snap = JSON.parse(jsonStr);
      Object.assign(editorState, {
        title: snap.title,
        aspect: snap.aspect,
        editStyle: snap.editStyle,
        thumbMode: snap.thumbMode,
        showCaptions: snap.showCaptions,
        captionStyle: snap.captionStyle,
        showGrid: snap.showGrid !== false,
        clipZoom: Number(snap.clipZoom) || 1,
        musicTrack: snap.musicTrack,
        musicVolume: snap.musicVolume,
        clips: Array.isArray(snap.clips) ? snap.clips : [],
        selectedClipId: snap.selectedClipId || snap.clips?.[0]?.id || "",
      });
      syncTopbarFromState();
      renderTimeline();
      syncInspectorFromSelected();
      renderCurrentFrame();
    } catch {}
  }

  function undo() {
    if (editorState.undoStack.length === 0) return;
    editorState.redoStack.push(cloneStateSnapshot());
    applySnapshot(editorState.undoStack.pop());
    toast("Undid last edit", "info");
  }

  function redo() {
    if (editorState.redoStack.length === 0) return;
    editorState.undoStack.push(cloneStateSnapshot());
    applySnapshot(editorState.redoStack.pop());
    toast("Redid edit", "info");
  }

  function totalDurationSec() {
    return Math.max(
      2,
      editorState.clips.reduce((acc, c) => acc + Math.max(2, Number(c.durationSec) || 4), 0)
    );
  }

  function getClipRanges() {
    const out = [];
    let t = 0;
    for (let i = 0; i < editorState.clips.length; i++) {
      const c = editorState.clips[i];
      const dur = Math.max(2, Number(c.durationSec) || 4);
      out.push({ clip: c, index: i, start: t, end: t + dur, dur });
      t += dur;
    }
    return out;
  }

  function getActiveRange(timeSec) {
    const ranges = getClipRanges();
    if (ranges.length === 0) return null;
    for (let i = 0; i < ranges.length; i++) {
      if (timeSec >= ranges[i].start && timeSec < ranges[i].end) return ranges[i];
    }
    return ranges[ranges.length - 1];
  }

  function getSelectedClip() {
    return (
      editorState.clips.find((c) => c.id === editorState.selectedClipId) ||
      editorState.clips[0] ||
      null
    );
  }

  function formatTimecode(sec, short = false) {
    const s = Math.max(0, Number(sec) || 0);
    const m = Math.floor(s / 60);
    const r = s - m * 60;
    if (short) {
      return `${String(m).padStart(2, "0")}:${String(Math.floor(r)).padStart(2, "0")}`;
    }
    return `${String(m).padStart(2, "0")}:${r < 10 ? "0" : ""}${r.toFixed(1)}`;
  }

  function mapDocLayoutToNle(layout) {
    const l = String(layout || "").toLowerCase();
    if (l.includes("chart") || l.includes("stat") || l.includes("number")) return "number-impact";
    if (l.includes("compare") || l.includes("contrast")) return "contrast-shift";
    if (l.includes("timeline") || l.includes("flow") || l.includes("step")) return "step-loop";
    if (l.includes("quote") || l.includes("social")) return "quote-thread";
    if (l.includes("dossier") || l.includes("paper") || l.includes("map")) return "vintage-dossier";
    if (l.includes("impact") || l.includes("headline")) return "kinetic-statement";
    if (l.includes("cinema") || l.includes("broll")) return "cinematic-video";
    return "speaker-spotlight";
  }

  function ensureDefaultClips() {
    if (editorState.clips.length > 0) return;
    editorState.clips = [
      {
        id: uid("c"),
        chapterIndex: 0,
        chapterTitle: "G12_cut shot collections",
        headline: "Never confuse motion with progress",
        narration: "Never confuse motion with progress. Quiet daily focus outperforms loud excuses.",
        highlightWord: "PROGRESS",
        layout: "speaker-spotlight",
        transitionIn: "rack-focus",
        durationSec: 4,
        accentColor: "#e3ec58",
        colorGrade: "teal-amber",
        mediaQuery: "focused speaker studio lighting",
        mediaUrl: "",
      },
      {
        id: uid("c"),
        chapterIndex: 0,
        chapterTitle: "Key Stat",
        headline: "Give 100% effort every morning",
        narration: "Give 100% effort every single morning before the world distracts you.",
        highlightWord: "100%",
        metricValue: "100%",
        layout: "number-impact",
        transitionIn: "crash-zoom-burn",
        durationSec: 4,
        accentColor: "#f05454",
        colorGrade: "midnight",
        mediaQuery: "minimal clock sunrise work ethic",
        mediaUrl: "",
      },
      {
        id: uid("c"),
        chapterIndex: 1,
        chapterTitle: "The Shift",
        headline: "Discipline beats raw talent",
        narration: "It is not talent, it is discipline that builds lasting results.",
        highlightWord: "DISCIPLINE",
        contrastLeft: "Talent",
        contrastRight: "Discipline",
        layout: "contrast-shift",
        transitionIn: "whip-pan",
        durationSec: 4,
        accentColor: "#e3ec58",
        colorGrade: "editorial-light",
        mediaQuery: "athlete training early morning",
        mediaUrl: "",
      },
      {
        id: uid("c"),
        chapterIndex: 1,
        chapterTitle: "Closing Loop",
        headline: "Protect peace, stay patient, build",
        narration: "First protect your peace, second stay patient, and third keep building every day.",
        highlightWord: "BUILDING",
        layout: "step-loop",
        transitionIn: "shutter-snap",
        durationSec: 4,
        accentColor: "#52c48c",
        colorGrade: "midnight",
        mediaQuery: "calm skyline dusk reflection",
        mediaUrl: "",
      },
    ];
    editorState.selectedClipId = editorState.clips[0].id;
  }

  function isVideoSource(url = "") {
    return /^blob:|^data:video\/|\.(mp4|webm|mov)(\?|$)/i.test(String(url || ""));
  }

  function loadImageCached(url) {
    if (!url || isVideoSource(url)) return null;
    if (!/^(https?:\/\/|data:image\/|blob:)/i.test(url)) return null;
    if (imageCache.has(url)) {
      const entry = imageCache.get(url);
      return entry.ok ? entry.img : null;
    }
    const img = new Image();
    img.crossOrigin = "anonymous";
    const entry = { img, ok: false };
    imageCache.set(url, entry);
    img.onload = () => {
      entry.ok = true;
      renderTimeline();
      renderCurrentFrame();
    };
    img.onerror = () => {
      entry.ok = false;
    };
    img.src = url;
    return null;
  }

  function loadVideoCached(url) {
    if (!url || !isVideoSource(url)) return null;
    if (videoCache.has(url)) {
      const entry = videoCache.get(url);
      return entry.ready ? entry.el : null;
    }
    const el = document.createElement("video");
    el.muted = true;
    el.playsInline = true;
    el.crossOrigin = "anonymous";
    el.preload = "auto";
    const entry = { el, ready: false };
    videoCache.set(url, entry);
    el.onloadeddata = () => {
      entry.ready = true;
      renderCurrentFrame();
    };
    el.src = url;
    return null;
  }

  // ===== Timeline Editing Actions =====
  function splitSelectedClipAtPlayhead() {
    const active = getActiveRange(editorState.currentTimeSec);
    if (!active) return;
    pushUndo();
    const { clip, index, start, dur } = active;
    const offset = editorState.currentTimeSec - start;
    let firstDur =
      offset > 0.8 && offset < dur - 0.8
        ? Math.round(offset * 2) / 2
        : Math.round((dur / 2) * 2) / 2;
    firstDur = Math.max(2, Math.min(dur - 2, firstDur));
    const secondDur = Math.max(2, Math.round((dur - firstDur) * 2) / 2);

    const words = String(clip.narration || "").trim().split(/\s+/).filter(Boolean);
    const splitAt = Math.max(1, Math.round((words.length * firstDur) / (firstDur + secondDur)));
    const partA = words.slice(0, splitAt).join(" ") || clip.narration;
    const partB = words.slice(splitAt).join(" ") || clip.narration;

    const rightClip = {
      ...clip,
      id: uid("c"),
      headline: partB.split(/\s+/).slice(0, 6).join(" ") || `${clip.headline} (Pt 2)`,
      narration: partB,
      durationSec: secondDur,
      transitionIn: "whip-pan",
    };
    clip.durationSec = firstDur;
    clip.narration = partA;

    editorState.clips.splice(index + 1, 0, rightClip);
    editorState.selectedClipId = rightClip.id;
    renderTimeline();
    syncInspectorFromSelected();
    renderCurrentFrame();
    toast("Split clip into 2 scenes", "success");
  }

  function trimClipDuration(clipId, newDurSec) {
    const clip = editorState.clips.find((c) => c.id === clipId);
    if (!clip) return;
    const clamped = Math.max(2, Math.min(25, Math.round(Number(newDurSec) * 2) / 2));
    clip.durationSec = clamped;
    renderTimeline();
    if (clip.id === editorState.selectedClipId) {
      const slider = document.getElementById("nleInspDuration");
      const lbl = document.getElementById("nleInspDurLabel");
      if (slider) slider.value = String(clamped);
      if (lbl) lbl.textContent = `${clamped.toFixed(1)}s`;
    }
    renderCurrentFrame();
  }

  function moveClip(clipId, dir) {
    const idx = editorState.clips.findIndex((c) => c.id === clipId);
    if (idx < 0) return;
    const nextIdx = idx + dir;
    if (nextIdx < 0 || nextIdx >= editorState.clips.length) return;
    pushUndo();
    const [item] = editorState.clips.splice(idx, 1);
    editorState.clips.splice(nextIdx, 0, item);
    renderTimeline();
    renderCurrentFrame();
  }

  function duplicateClip(clipId) {
    const idx = editorState.clips.findIndex((c) => c.id === clipId);
    if (idx < 0) return;
    pushUndo();
    const copy = {
      ...editorState.clips[idx],
      id: uid("c"),
      headline: `${editorState.clips[idx].headline} (Copy)`,
    };
    editorState.clips.splice(idx + 1, 0, copy);
    editorState.selectedClipId = copy.id;
    renderTimeline();
    syncInspectorFromSelected();
    renderCurrentFrame();
    toast("Duplicated scene", "info");
  }

  function deleteClip(clipId) {
    if (editorState.clips.length <= 1) {
      toast("Keep at least 1 scene on the timeline.", "error");
      return;
    }
    const idx = editorState.clips.findIndex((c) => c.id === clipId);
    if (idx < 0) return;
    pushUndo();
    editorState.clips.splice(idx, 1);
    editorState.selectedClipId = editorState.clips[Math.max(0, idx - 1)].id;
    editorState.currentTimeSec = Math.min(editorState.currentTimeSec, totalDurationSec() - 0.1);
    renderTimeline();
    syncInspectorFromSelected();
    renderCurrentFrame();
  }

  function addNewScene(customPatch = {}) {
    pushUndo();
    const afterIdx = editorState.clips.findIndex((c) => c.id === editorState.selectedClipId);
    const next = {
      id: uid("c"),
      chapterIndex: editorState.clips[Math.max(0, afterIdx)]?.chapterIndex || 0,
      chapterTitle: customPatch.chapterTitle || "New Scene",
      headline: customPatch.headline || "Add your next big insight",
      narration: customPatch.narration || "Write the exact line you want spoken and captioned for this scene.",
      highlightWord: customPatch.highlightWord || "INSIGHT",
      layout: customPatch.layout || (customPatch.mediaUrl ? "cinematic-video" : "kinetic-statement"),
      transitionIn: customPatch.transitionIn || "rack-focus",
      durationSec: Number(customPatch.durationSec) || 4,
      accentColor: customPatch.accentColor || "#e3ec58",
      colorGrade: customPatch.colorGrade || "original",
      mediaQuery: customPatch.mediaQuery || editorState.title || "cinematic footage",
      mediaUrl: customPatch.mediaUrl || "",
    };
    editorState.clips.splice(afterIdx >= 0 ? afterIdx + 1 : editorState.clips.length, 0, next);
    editorState.selectedClipId = next.id;
    renderTimeline();
    syncInspectorFromSelected();
    renderCurrentFrame();
    toast("Added new scene block", "success");
  }

  // ===== Studio Converters (Bind EVERYTHING in Web App) =====
  function openDocumentaryInEditor(doc) {
    if (!doc) return;
    pushUndo();
    editorState.sourceType = doc.creationMode === "script-to-video" ? "script-to-video" : "documentary";
    editorState.sourceId = doc.id || "";
    editorState.sourcePayload = doc;
    editorState.title = doc.youtubeTitle || doc.topic || "Untitled Documentary";
    editorState.aspect = "16:9";
    editorState.editStyle = doc.visualStyle && doc.visualStyle !== "auto" ? doc.visualStyle : "vintage-dossier";
    editorState.thumbMode = doc.thumbnail?.mode || "video-frame";
    editorState.showCaptions = doc.editorTimeline?.showCaptions !== false;
    editorState.musicTrack = doc.editorTimeline?.musicTrack || "doc-noir-piano.mp3";
    editorState.musicVolume = Number.isFinite(Number(doc.editorTimeline?.musicVolume))
      ? Number(doc.editorTimeline.musicVolume)
      : 0.08;
    editorState.autoTrimSilence = doc.editorTimeline?.autoTrimSilence !== false;
    editorState.smartSceneCuts = doc.editorTimeline?.smartSceneCuts !== false;
    editorState.clipZoom = Number(doc.editorTimeline?.zoomScale) || 1;

    const clips = [];
    (Array.isArray(doc.chapters) ? doc.chapters : []).forEach((ch, ci) => {
      (ch.beats || []).forEach((b, bi) => {
        const lay = mapDocLayoutToNle(b.layout);
        const words = String(b.narration || "").trim().split(/\s+/).filter(Boolean).length;
        const estDur = Math.max(3, Math.min(18, Number(b.durationSec) || Math.round(Math.max(4, words / 2.6) * 2) / 2));
        clips.push({
          id: b.id || uid(`db${ci}_${bi}`),
          chapterIndex: ci,
          chapterTitle: ch.title || `Chapter ${ci + 1}`,
          headline: b.onScreenTitle || ch.title || "Scene",
          narration: b.narration || "",
          highlightWord: (b.highlightWord || String(b.onScreenTitle || "").split(/\s+/)[0] || "TRUTH").toUpperCase(),
          layout: lay,
          transitionIn: b.transitionIn || TRANSITION_CYCLE[(ci + bi) % TRANSITION_CYCLE.length],
          durationSec: estDur,
          accentColor: b.accentColor || ACCENT_BY_LAYOUT[lay] || "#e3ec58",
          colorGrade: editorState.editStyle === "vintage-dossier" ? "dossier" : "teal-amber",
          mediaQuery: b.visualQuery || `${doc.canonicalTitle || doc.topic} ${ch.title || ""}`,
          mediaUrl: b.customMediaUrl || "",
        });
      });
    });

    const assets = [];
    for (const r of doc.thumbnail?.referenceImages || []) {
      if (r?.url) assets.push({ url: r.url, label: r.title || r.source || "Photo", kind: "image" });
    }
    if (doc.thumbnail?.approvedDataUrl) {
      assets.unshift({ url: doc.thumbnail.approvedDataUrl, label: "Thumb", kind: "image" });
    }
    editorState.assets = assets.slice(0, 14);
    editorState.clips = clips.length > 0 ? clips : [];
    ensureDefaultClips();
    editorState.selectedClipId = editorState.clips[0].id;
    editorState.currentTimeSec = 0;
    refreshAllEditorUi();
    bridge()?.navigateTo("editor");
  }

  function openWisdomInEditor(items, mode = "short") {
    const list = Array.isArray(items) ? items.filter(Boolean) : items ? [items] : [];
    if (list.length === 0) return;
    pushUndo();
    const lead = list[0];
    editorState.sourceType = "wisdom";
    editorState.sourceId = lead.id || "";
    editorState.sourcePayload = list;
    editorState.title = list.length > 1 ? `Wisdom Countdown (${list.length})` : lead.title || "Wisdom Speech";
    editorState.aspect = mode === "long" ? "16:9" : "9:16";
    editorState.editStyle = document.getElementById("wisdomEditStyleSelect")?.value || "animated-story";
    if (editorState.editStyle === "ask") editorState.editStyle = "animated-story";
    editorState.thumbMode = document.getElementById("wisdomThumbModeSelect")?.value || "video-frame";
    editorState.musicTrack = "doc-noir-piano.mp3";
    editorState.musicVolume = 0.02;

    const kinds = ["speaker-spotlight", "number-impact", "contrast-shift", "step-loop"];
    const clips =
      list.length > 1
        ? list.map((it, idx) => ({
            id: it.id || uid("w"),
            chapterIndex: idx,
            chapterTitle: it.speaker || `Clip ${idx + 1}`,
            headline: String(it.title || "Life Lesson").slice(0, 56),
            narration: String(it.title || "Spoken wisdom message"),
            highlightWord: String(it.speaker || "WISDOM").split(/\s+/)[0].toUpperCase(),
            layout: kinds[idx % kinds.length],
            transitionIn: TRANSITION_CYCLE[idx % TRANSITION_CYCLE.length],
            durationSec: mode === "long" ? 10 : 6,
            accentColor: ACCENT_BY_LAYOUT[kinds[idx % kinds.length]],
            colorGrade: "midnight",
            mediaQuery: it.title || "",
            mediaUrl: it.thumbnailUrl || "",
          }))
        : [
            {
              id: uid("w"),
              chapterIndex: 0,
              chapterTitle: lead.speaker || "Opening",
              headline: String(lead.title || "Powerful Life Lesson").slice(0, 56),
              narration: `Listen closely to ${lead.speaker || "this message"}: ${lead.title || ""}`,
              highlightWord: "WISDOM",
              layout: "speaker-spotlight",
              transitionIn: "rack-focus",
              durationSec: 4,
              accentColor: "#e3ec58",
              colorGrade: "teal-amber",
              mediaQuery: lead.title || "",
              mediaUrl: lead.thumbnailUrl || "",
            },
            {
              id: uid("w"),
              chapterIndex: 0,
              chapterTitle: "Core Shift",
              headline: "Consistency builds quiet power",
              narration: "It is not motivation, it is daily discipline that changes your life.",
              highlightWord: "DISCIPLINE",
              contrastLeft: "Excuses",
              contrastRight: "Daily Discipline",
              layout: "contrast-shift",
              transitionIn: "whip-pan",
              durationSec: 4,
              accentColor: "#f05454",
              colorGrade: "editorial-light",
              mediaQuery: "",
              mediaUrl: "",
            },
            {
              id: uid("w"),
              chapterIndex: 0,
              chapterTitle: "Takeaway",
              headline: "Apply this lesson today",
              narration: "First protect your focus, second stay humble, third keep showing up.",
              highlightWord: "FOCUS",
              layout: "step-loop",
              transitionIn: "shutter-snap",
              durationSec: 4,
              accentColor: "#52c48c",
              colorGrade: "midnight",
              mediaQuery: "",
              mediaUrl: "",
            },
          ];

    editorState.assets = list
      .filter((x) => x.thumbnailUrl)
      .map((x) => ({ url: x.thumbnailUrl, label: x.speaker || "Clip", kind: "image" }));
    editorState.clips = clips;
    editorState.selectedClipId = clips[0].id;
    editorState.currentTimeSec = 0;
    refreshAllEditorUi();
    bridge()?.navigateTo("editor");
  }

  function openShortInEditor(cfg = {}) {
    pushUndo();
    editorState.sourceType = "short";
    editorState.sourceId = cfg.youtubeUrl || cfg.streamer || "short";
    editorState.sourcePayload = cfg;
    editorState.title = cfg.title || cfg.streamer || "Live Short";
    editorState.aspect = "9:16";
    editorState.editStyle = cfg.editStyle && cfg.editStyle !== "ask" ? cfg.editStyle : "motion-graphics";
    editorState.thumbMode = cfg.thumbMode || "video-frame";
    editorState.clips = [
      {
        id: uid("s"),
        chapterIndex: 0,
        chapterTitle: "Hook (0-3s)",
        headline: cfg.title || "Wait for what happens next",
        narration: "You will not believe how fast this moment turns around.",
        highlightWord: "WAIT",
        layout: "speaker-spotlight",
        transitionIn: "crash-zoom-burn",
        durationSec: 3.5,
        accentColor: "#e3ec58",
        colorGrade: "teal-amber",
        mediaQuery: cfg.streamer || "",
        mediaUrl: cfg.thumbnailUrl || "",
      },
      {
        id: uid("s"),
        chapterIndex: 0,
        chapterTitle: "Peak Moment",
        headline: "The exact turning point",
        narration: "Right here is where the entire crowd loses it.",
        highlightWord: "TURNING",
        layout: "kinetic-statement",
        transitionIn: "whip-pan",
        durationSec: 5,
        accentColor: "#f05454",
        colorGrade: "midnight",
        mediaQuery: "",
        mediaUrl: "",
      },
      {
        id: uid("s"),
        chapterIndex: 0,
        chapterTitle: "Payoff",
        headline: "Loop back to the hook",
        narration: "Replay that moment again and follow for more daily cuts.",
        highlightWord: "REPLAY",
        layout: "cinematic-video",
        transitionIn: "shutter-snap",
        durationSec: 3.5,
        accentColor: "#e3ec58",
        colorGrade: "original",
        mediaQuery: "",
        mediaUrl: "",
      },
    ];
    editorState.assets = cfg.thumbnailUrl ? [{ url: cfg.thumbnailUrl, label: "Cover", kind: "image" }] : [];
    editorState.selectedClipId = editorState.clips[0].id;
    editorState.currentTimeSec = 0;
    refreshAllEditorUi();
    bridge()?.navigateTo("editor");
  }

  function openNewsInEditor(story) {
    if (!story) return;
    pushUndo();
    editorState.sourceType = "news";
    editorState.sourceId = story.id || "";
    editorState.sourcePayload = story;
    editorState.title = story.headline || "Breaking News Short";
    editorState.aspect = "9:16";
    editorState.editStyle = "editorial-explainer";
    editorState.thumbMode = "video-frame";
    editorState.clips = [
      {
        id: uid("n"),
        chapterIndex: 0,
        chapterTitle: "Breaking Lead",
        headline: String(story.headline || "Breaking Update").slice(0, 62),
        narration: String(story.summary || story.headline || "Breaking news update developing now."),
        highlightWord: "BREAKING",
        layout: "kinetic-statement",
        transitionIn: "crash-zoom-burn",
        durationSec: 4,
        accentColor: "#f05454",
        colorGrade: "midnight",
        mediaQuery: story.headline || "",
        mediaUrl: story.imageUrl || "",
      },
      {
        id: uid("n"),
        chapterIndex: 0,
        chapterTitle: "What Happened",
        headline: "Key verified details",
        narration: String(story.summary || "Multiple sources confirm the latest developments.").slice(0, 180),
        highlightWord: "VERIFIED",
        layout: "quote-thread",
        transitionIn: "whip-pan",
        durationSec: 5,
        accentColor: "#e3ec58",
        colorGrade: "midnight",
        mediaQuery: "",
        mediaUrl: "",
      },
      {
        id: uid("n"),
        chapterIndex: 0,
        chapterTitle: "Why It Matters",
        headline: "What to watch next",
        narration: "Here is why this story matters going forward.",
        highlightWord: "NEXT",
        layout: "contrast-shift",
        transitionIn: "shutter-snap",
        durationSec: 4,
        accentColor: "#e3ec58",
        colorGrade: "editorial-light",
        mediaQuery: "",
        mediaUrl: "",
      },
    ];
    editorState.assets = story.imageUrl ? [{ url: story.imageUrl, label: "News", kind: "image" }] : [];
    editorState.selectedClipId = editorState.clips[0].id;
    editorState.currentTimeSec = 0;
    refreshAllEditorUi();
    bridge()?.navigateTo("editor");
  }

  function openTrendingInEditor(item) {
    if (!item) return;
    openDocumentaryInEditor({
      id: `doc_tr_${Date.now().toString(36)}`,
      topic: item.topic || item.title,
      canonicalTitle: item.title,
      youtubeTitle: item.title,
      logline: item.angle || item.title,
      durationMinutes: Number(item.durationMinutes) || 4,
      visualStyle: item.visualStyle || "editorial-explainer",
      thumbnail: { mode: "video-frame" },
      chapters: [
        {
          title: "Opening Hook",
          beats: [
            {
              onScreenTitle: item.title,
              narration: item.angle || `${item.title} explained clearly.`,
              layout: "cinema-broll",
              visualQuery: item.title,
            },
            {
              onScreenTitle: "Why It Matters Now",
              narration: "Here is the breakdown behind why this story is trending everywhere right now.",
              layout: "narrative-flow",
              visualQuery: `${item.title} analysis`,
            },
          ],
        },
      ],
    });
  }

  function openStoryboardInEditor(sb) {
    if (!sb) return;
    pushUndo();
    editorState.sourceType = "storyboard";
    editorState.sourceId = sb.id || "sb";
    editorState.sourcePayload = sb;
    editorState.title = sb.title || "Storyboard Cut";
    editorState.aspect = "9:16";
    editorState.editStyle = "animated-story";
    editorState.thumbMode = "video-frame";
    editorState.clips = (sb.scenes || []).map((sc, i) => ({
      id: sc.id || uid("sb"),
      chapterIndex: 0,
      chapterTitle: sc.speakerName || `Scene ${i + 1}`,
      headline: String(sc.dialogue || "Scene").slice(0, 52),
      narration: sc.dialogue || "",
      highlightWord: String(sc.emotion || "SCENE").toUpperCase(),
      layout: "speaker-spotlight",
      transitionIn: sc.transition === "wipe" ? "whip-pan" : "rack-focus",
      durationSec: 4,
      accentColor: "#e3ec58",
      colorGrade: "teal-amber",
      mediaQuery: sc.visualPrompt || "",
      mediaUrl: "",
    }));
    ensureDefaultClips();
    editorState.selectedClipId = editorState.clips[0].id;
    editorState.currentTimeSec = 0;
    refreshAllEditorUi();
    bridge()?.navigateTo("editor");
  }

  // ===== Backend Editor Hub Calls =====
  async function searchWebAssets(queryOverride = "") {
    const inp = document.getElementById("nleWebSearchInput");
    const box = document.getElementById("nleWebSearchResults");
    const query = (queryOverride || inp?.value || editorState.title || "").trim();
    if (!query) {
      toast("Type a topic to search web photos & video clips.", "error");
      return;
    }
    if (inp && !inp.value) inp.value = query;
    if (box) box.innerHTML = `<div class="nle-muted">Searching Wikimedia, Bing, YouTube, Pinterest &amp; Dailymotion...</div>`;
    try {
      const res = await fetch("/api/editor-hub", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ action: "search-web", query, kind: "all", limit: 10 }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) throw new Error(data?.error || `HTTP ${res.status}`);
      editorState.webResults = Array.isArray(data.results) ? data.results : [];
      renderWebSearchResults();
    } catch (err) {
      if (box) box.innerHTML = `<div class="nle-muted">Search failed: ${esc(err.message)}</div>`;
    }
  }

  async function importAnyWebUrl(asNewScene = false) {
    const inp = document.getElementById("nleQuickMediaUrl");
    const status = document.getElementById("nleImportStatus");
    const url = inp?.value?.trim() || "";
    if (!/^https?:\/\//i.test(url)) {
      toast("Enter a valid https:// URL.", "error");
      return;
    }
    if (status) status.textContent = "Fetching metadata & media...";
    try {
      const res = await fetch("/api/editor-hub", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ action: "import-url", url }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok || !data.asset) throw new Error(data?.error || `HTTP ${res.status}`);
      const a = data.asset;
      const thumb = a.thumbUrl || (a.kind === "image" ? a.url : "");
      editorState.assets.unshift({
        url: isVideoSource(a.url) ? a.url : thumb || a.url,
        thumbUrl: thumb,
        label: a.title || a.source || "Imported",
        kind: a.kind,
      });
      renderAssetsGrid();

      if (asNewScene) {
        addNewScene({
          headline: a.title || "Imported Scene",
          narration: a.summary || a.title || "",
          mediaUrl: isVideoSource(a.url) ? a.url : thumb || a.url,
          durationSec: a.durationSec || 5,
        });
      } else {
        const clip = getSelectedClip();
        if (clip) {
          pushUndo();
          clip.mediaUrl = isVideoSource(a.url) ? a.url : thumb || a.url;
          if (a.title && clip.headline === "Add your next big insight") clip.headline = a.title.slice(0, 56);
          renderTimeline();
          syncInspectorFromSelected();
          renderCurrentFrame();
        }
      }
      if (status) status.textContent = `Imported: ${a.title} (${a.source})`;
      toast(`Imported from ${a.source}`, "success");
    } catch (err) {
      if (status) status.textContent = `Import failed: ${err.message}`;
      toast(`Import failed: ${err.message}`, "error");
    }
  }

  async function runAutoEditEngine() {
    const btn = document.getElementById("nleAutoEditBtn");
    if (btn) btn.disabled = true;
    toast("Running open-source auto-edit + web B-roll matcher...", "info");
    try {
      const res = await fetch("/api/editor-hub", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          action: "auto-edit",
          title: editorState.title,
          aspect: editorState.aspect,
          editStyle: editorState.editStyle,
          clips: editorState.clips,
          autoAttachMedia: true,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) throw new Error(data?.error || `HTTP ${res.status}`);
      if (Array.isArray(data.clips) && data.clips.length > 0) {
        pushUndo();
        editorState.clips = data.clips;
        editorState.selectedClipId = data.clips[0].id;
      }
      if (Array.isArray(data.assets) && data.assets.length > 0) {
        editorState.assets = [...data.assets, ...editorState.assets].slice(0, 16);
      }
      refreshAllEditorUi();
      toast(`Auto-edited ${editorState.clips.length} scenes with B-roll & transitions!`, "success");
    } catch (err) {
      toast(`Auto-Edit failed: ${err.message}`, "error");
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  async function exportLocalPreviewWebM() {
    const canvas = document.getElementById("nlePreviewCanvas");
    if (!canvas || typeof canvas.captureStream !== "function" || typeof MediaRecorder === "undefined") {
      toast("Local WebM export is not supported in this browser.", "error");
      return;
    }
    toast("Recording local WebM preview...", "info");
    stopPlayback();
    const stream = canvas.captureStream(30);
    const mime = MediaRecorder.isTypeSupported("video/webm;codecs=vp9")
      ? "video/webm;codecs=vp9"
      : "video/webm";
    const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 3_500_000 });
    const chunks = [];
    rec.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) chunks.push(e.data);
    };
    rec.onstop = () => {
      const blob = new Blob(chunks, { type: "video/webm" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${String(editorState.title || "qab-edit").replace(/[^a-z0-9_-]+/gi, "_")}.webm`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      toast("Downloaded local WebM preview!", "success");
    };

    const total = totalDurationSec();
    const fps = 30;
    const totalFrames = Math.min(30 * 30, Math.max(30, Math.round(total * fps)));
    rec.start();
    for (let f = 0; f < totalFrames; f++) {
      renderNleFrame(canvas, f / fps);
      await new Promise((r) => setTimeout(r, 1000 / fps));
    }
    rec.stop();
  }

  function downloadEdl() {
    const fps = 30;
    const toTc = (sec) => {
      const tf = Math.max(0, Math.round(sec * fps));
      const f = tf % fps;
      const s = Math.floor(tf / fps) % 60;
      const m = Math.floor(tf / (fps * 60)) % 60;
      const h = Math.floor(tf / (fps * 3600));
      return [h, m, s, f].map((n) => String(n).padStart(2, "0")).join(":");
    };
    const lines = [`TITLE: ${(editorState.title || "QAB PROJECT").toUpperCase()}`, "FCM: NON-DROP FRAME", ""];
    let cur = 0;
    editorState.clips.forEach((c, idx) => {
      const dur = Math.max(2, Number(c.durationSec) || 4);
      const n = String(idx + 1).padStart(3, "0");
      lines.push(`${n}  AX       V     C        ${toTc(0)} ${toTc(dur)} ${toTc(cur)} ${toTc(cur + dur)}`);
      lines.push(`* FROM CLIP NAME: ${String(c.headline || `SCENE_${n}`).replace(/\s+/g, "_").slice(0, 32)}`);
      if (c.narration) lines.push(`* COMMENT: ${String(c.narration).slice(0, 90)}`);
      lines.push("");
      cur += dur;
    });
    const blob = new Blob([lines.join("\n")], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${String(editorState.title || "qab-timeline").replace(/[^a-z0-9_-]+/gi, "_")}.edl`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    toast("Downloaded CMX3600 .EDL file!", "success");
  }

  // ===== Live 60fps Matte Canvas2D Renderer =====
  function wrapText(ctx, text, maxW, maxLines = 3) {
    const words = String(text || "").trim().split(/\s+/).filter(Boolean);
    const lines = [];
    let cur = "";
    for (const w of words) {
      const test = cur ? `${cur} ${w}` : w;
      if (ctx.measureText(test).width > maxW && cur) {
        lines.push(cur);
        cur = w;
        if (lines.length >= maxLines - 1) break;
      } else {
        cur = test;
      }
    }
    if (cur && lines.length < maxLines) lines.push(cur);
    return lines;
  }

  function drawSceneBackdrop(ctx, w, h, clip, localT, img, vid) {
    const accent = clip.accentColor || "#e3ec58";
    const layout = clip.layout || "speaker-spotlight";

    if (vid && vid.readyState >= 2) {
      const targetT = Math.min(Math.max(0.05, vid.duration ? localT % vid.duration : localT), Math.max(0.1, (vid.duration || 10) - 0.1));
      if (Math.abs(vid.currentTime - targetT) > 0.25 && !editorState.playing) {
        try {
          vid.currentTime = targetT;
        } catch {}
      }
      const vw = vid.videoWidth || w;
      const vh = vid.videoHeight || h;
      const sc = Math.max(w / vw, h / vh) * editorState.clipZoom;
      const dw = vw * sc;
      const dh = vh * sc;
      ctx.drawImage(vid, (w - dw) / 2, (h - dh) / 2, dw, dh);
      return;
    }

    if (layout === "contrast-shift") {
      ctx.fillStyle = "#ece9e2";
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "rgba(25,23,24,0.08)";
      ctx.lineWidth = 1;
      for (let x = 40; x < w; x += 64) {
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
      }
      for (let y = 40; y < h; y += 64) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
      }
      return;
    }

    if (layout === "vintage-dossier") {
      const dg = ctx.createRadialGradient(w * 0.45, h * 0.35, 30, w * 0.5, h * 0.5, w * 0.85);
      dg.addColorStop(0, "#4a3321");
      dg.addColorStop(0.6, "#281b12");
      dg.addColorStop(1, "#14100d");
      ctx.fillStyle = dg;
      ctx.fillRect(0, 0, w, h);
      return;
    }

    const bg = ctx.createRadialGradient(w * 0.5, h * 0.38, 20, w * 0.5, h * 0.5, Math.max(w, h) * 0.82);
    bg.addColorStop(0, `${accent}26`);
    bg.addColorStop(0.5, "#1f1c1d");
    bg.addColorStop(1, "#141213");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    if (img) {
      const zoom = (1.0 + Math.min(0.08, localT * 0.015)) * editorState.clipZoom;
      const iw = img.naturalWidth || w;
      const ih = img.naturalHeight || h;
      const sc = Math.max(w / iw, h / ih) * zoom;
      const dw = iw * sc;
      const dh = ih * sc;
      ctx.save();
      ctx.globalAlpha = layout === "cinematic-video" ? 0.92 : 0.46;
      ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
      ctx.restore();
      const scrim = ctx.createLinearGradient(0, 0, 0, h);
      scrim.addColorStop(0, "rgba(20,18,19,0.35)");
      scrim.addColorStop(0.55, "rgba(20,18,19,0.18)");
      scrim.addColorStop(1, "rgba(20,18,19,0.82)");
      ctx.fillStyle = scrim;
      ctx.fillRect(0, 0, w, h);
    }
  }

  function renderNleFrame(canvas, timeSec) {
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const isVert = editorState.aspect === "9:16";
    const targetW = isVert ? 432 : 960;
    const targetH = isVert ? 768 : 540;
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    const w = canvas.width;
    const h = canvas.height;
    const active = getActiveRange(timeSec);
    if (!active) return;

    const { clip, index, start, dur } = active;
    const localT = Math.max(0, timeSec - start);
    const accent = clip.accentColor || "#e3ec58";
    const layout = clip.layout || "speaker-spotlight";
    const img = loadImageCached(clip.mediaUrl || "");
    const vid = loadVideoCached(clip.mediaUrl || "");

    const transDur = 0.42;
    const tp = Math.min(1, localT / transDur);
    const ease = 1 - Math.pow(1 - tp, 3);

    ctx.save();
    if (index > 0 && tp < 1) {
      if (clip.transitionIn === "whip-pan") {
        ctx.translate((1 - ease) * w * 0.22, 0);
      } else if (clip.transitionIn === "rack-focus") {
        const sc = 1.07 - ease * 0.07;
        ctx.translate(w / 2, h / 2);
        ctx.scale(sc, sc);
        ctx.translate(-w / 2, -h / 2);
      }
    }

    drawSceneBackdrop(ctx, w, h, clip, localT, img, vid);

    const padX = isVert ? 34 : 76;
    if (layout === "number-impact") {
      const mMatch = String(clip.metricValue || clip.narration || clip.headline).match(/[$€£]?\d[\d.,]*%?/);
      const numStr = mMatch ? mMatch[0] : "100%";
      const cw = w - padX * 2;
      const ch = isVert ? 290 : 240;
      const cx = (w - cw) / 2;
      const cy = (h - ch) / 2 - 20;
      ctx.fillStyle = "rgba(33,31,32,0.88)";
      ctx.strokeStyle = `${accent}aa`;
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.roundRect(cx, cy, cw, ch, 14); ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#ffffff";
      ctx.font = `900 ${Math.round(Math.min(w, h) * 0.16)}px 'Plus Jakarta Sans', Inter, sans-serif`;
      ctx.textAlign = "left";
      ctx.fillText(numStr, cx + 32, cy + ch * 0.48);
      ctx.fillStyle = accent;
      ctx.font = `800 ${Math.round(Math.min(w, h) * 0.05)}px 'Plus Jakarta Sans', Inter, sans-serif`;
      wrapText(ctx, clip.headline, cw - 64, 2).forEach((ln, i) => ctx.fillText(ln, cx + 32, cy + ch * 0.72 + i * 32));
    } else if (layout === "contrast-shift") {
      const left = clip.contrastLeft || "Old Mindset";
      const right = clip.contrastRight || clip.headline || "Discipline";
      ctx.textAlign = "left";
      ctx.fillStyle = "#625c58";
      ctx.font = `700 ${Math.round(Math.min(w, h) * 0.068)}px 'Plus Jakarta Sans', Inter, sans-serif`;
      ctx.fillText(left.toUpperCase(), padX, h * 0.34);
      const lw = ctx.measureText(left.toUpperCase()).width;
      const strikeW = Math.min(1, localT / 0.85) * (lw + 18);
      ctx.strokeStyle = "#f05454";
      ctx.lineWidth = 6;
      ctx.beginPath(); ctx.moveTo(padX - 6, h * 0.325); ctx.lineTo(padX - 6 + strikeW, h * 0.312); ctx.stroke();
      ctx.fillStyle = "#181617";
      ctx.font = `900 ${Math.round(Math.min(w, h) * 0.088)}px 'Plus Jakarta Sans', Inter, sans-serif`;
      wrapText(ctx, right, w - padX * 2, 2).forEach((ln, i) => ctx.fillText(ln, padX, h * 0.49 + i * (Math.min(w, h) * 0.1)));
    } else if (layout === "vintage-dossier") {
      const cw = w - padX * 1.8;
      const ch = isVert ? 330 : 280;
      const cx = (w - cw) / 2;
      const cy = (h - ch) / 2 - 20;
      ctx.save();
      ctx.translate(w / 2, cy + ch / 2);
      ctx.rotate(-0.025);
      ctx.fillStyle = "#efe4cb";
      ctx.shadowColor = "rgba(0,0,0,0.6)";
      ctx.shadowBlur = 24;
      ctx.fillRect(-cw / 2, -ch / 2, cw, ch);
      ctx.shadowBlur = 0;
      ctx.fillStyle = "#b8262b";
      ctx.font = "700 13px 'JetBrains Mono', monospace";
      ctx.textAlign = "left";
      ctx.fillText("FIELD DOSSIER // SCENE NOTE", -cw / 2 + 28, -ch / 2 + 38);
      ctx.fillStyle = "#1c1917";
      ctx.font = `700 ${Math.round(Math.min(w, h) * 0.06)}px Georgia, serif`;
      wrapText(ctx, clip.headline, cw - 56, 3).forEach((ln, i) => ctx.fillText(ln, -cw / 2 + 28, -ch / 2 + 96 + i * 38));
      ctx.save();
      ctx.translate(cw / 2 - 96, ch / 2 - 52);
      ctx.rotate(-0.18);
      ctx.strokeStyle = "#b8262b";
      ctx.lineWidth = 3;
      ctx.strokeRect(-68, -20, 136, 40);
      ctx.fillStyle = "#b8262b";
      ctx.font = "800 16px 'JetBrains Mono', monospace";
      ctx.textAlign = "center";
      ctx.fillText((clip.highlightWord || "TRUTH").slice(0, 10).toUpperCase(), 0, 6);
      ctx.restore();
      ctx.restore();
    } else if (layout === "step-loop") {
      ctx.fillStyle = "#ffffff";
      ctx.font = `800 ${Math.round(Math.min(w, h) * 0.056)}px 'Plus Jakarta Sans', Inter, sans-serif`;
      ctx.textAlign = "center";
      ctx.fillText(clip.headline.slice(0, 40), w / 2, h * 0.22);
      const steps = ["01 · Protect peace", "02 · Stay patient", "03 · Keep building"];
      const activeIdx = Math.floor((localT / dur) * 3) % 3;
      steps.forEach((st, i) => {
        const bx = isVert ? w * 0.14 : w * 0.12 + i * (w * 0.26);
        const by = isVert ? h * 0.30 + i * 92 : h * 0.40;
        const bw = isVert ? w * 0.72 : w * 0.23;
        const bh = isVert ? 68 : 96;
        ctx.fillStyle = i === activeIdx ? "rgba(82,196,140,0.2)" : "rgba(38,35,36,0.9)";
        ctx.strokeStyle = i === activeIdx ? "#52c48c" : "rgba(255,255,255,0.16)";
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, 12); ctx.fill(); ctx.stroke();
        ctx.fillStyle = "#ffffff";
        ctx.font = `700 ${isVert ? 18 : 16}px 'Plus Jakarta Sans', Inter, sans-serif`;
        ctx.textAlign = "left";
        ctx.fillText(st, bx + 18, by + bh / 2 + 6);
      });
    } else if (layout === "quote-thread") {
      const bw = Math.min(w * 0.78, 560);
      const x1 = (w - bw) / 2;
      ctx.fillStyle = "#2b2727";
      ctx.beginPath(); ctx.roundRect(x1, h * 0.28, bw * 0.78, 66, 14); ctx.fill();
      ctx.fillStyle = "#e5e0db";
      ctx.font = "600 18px 'Plus Jakarta Sans', Inter, sans-serif";
      ctx.textAlign = "left";
      ctx.fillText((clip.headline || "Key insight").slice(0, 42), x1 + 20, h * 0.28 + 38);
      ctx.fillStyle = accent;
      ctx.beginPath(); ctx.roundRect(x1 + bw * 0.14, h * 0.46, bw * 0.86, 78, 14); ctx.fill();
      ctx.fillStyle = "#191718";
      ctx.font = "800 18px 'Plus Jakarta Sans', Inter, sans-serif";
      ctx.fillText((clip.narration || "").slice(0, 44), x1 + bw * 0.14 + 20, h * 0.46 + 44);
    } else if (!vid || layout !== "cinematic-video") {
      if (layout === "kinetic-statement") {
        ctx.save();
        ctx.strokeStyle = accent;
        ctx.lineWidth = 3;
        ctx.globalAlpha = 0.45;
        ctx.beginPath();
        ctx.ellipse(w / 2, h * 0.42, Math.min(w, h) * 0.28, Math.min(w, h) * 0.16, localT * 0.4, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      ctx.fillStyle = accent;
      ctx.font = "700 12px 'JetBrains Mono', monospace";
      ctx.textAlign = "center";
      ctx.fillText((clip.chapterTitle || "SCENE").toUpperCase(), w / 2, h * 0.30);
      ctx.fillStyle = "#ffffff";
      ctx.font = `900 ${Math.round(Math.min(w, h) * 0.07)}px 'Plus Jakarta Sans', Inter, sans-serif`;
      const hLines = wrapText(ctx, clip.headline, w - padX * 2, 3);
      hLines.forEach((ln, i) => ctx.fillText(ln, w / 2, h * 0.42 + i * (Math.min(w, h) * 0.088)));
      if (clip.highlightWord) {
        ctx.fillStyle = accent;
        ctx.font = `700 ${Math.round(Math.min(w, h) * 0.04)}px Georgia, serif`;
        ctx.fillText(clip.highlightWord.toUpperCase(), w / 2, h * 0.42 + hLines.length * (Math.min(w, h) * 0.088) + 8);
      }
    }

    const tint = GRADE_TINTS[clip.colorGrade || "original"];
    if (tint) {
      ctx.fillStyle = tint;
      ctx.fillRect(0, 0, w, h);
    }

    if (index > 0 && tp < 1 && (clip.transitionIn === "crash-zoom-burn" || clip.transitionIn === "shutter-snap")) {
      const alpha = (1 - tp) * (clip.transitionIn === "shutter-snap" ? 0.65 : 0.48);
      ctx.fillStyle =
        clip.transitionIn === "shutter-snap"
          ? `rgba(255,255,255,${alpha.toFixed(3)})`
          : `rgba(255,190,110,${alpha.toFixed(3)})`;
      ctx.fillRect(0, 0, w, h);
    }

    // Acid-Yellow Rule-of-Thirds Composition Grid (matching reference!)
    if (editorState.showGrid) {
      ctx.save();
      ctx.strokeStyle = "rgba(227, 236, 88, 0.58)";
      ctx.lineWidth = 1;
      for (const frac of [1 / 3, 2 / 3]) {
        ctx.beginPath();
        ctx.moveTo(Math.round(w * frac) + 0.5, 0);
        ctx.lineTo(Math.round(w * frac) + 0.5, h);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, Math.round(h * frac) + 0.5);
        ctx.lineTo(w, Math.round(h * frac) + 0.5);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Synced word-by-word captions
    if (editorState.showCaptions && clip.narration) {
      const words = String(clip.narration).trim().split(/\s+/).filter(Boolean);
      const activeWordIdx = Math.min(words.length - 1, Math.floor((localT / dur) * words.length));
      const chunkStart = Math.floor(activeWordIdx / 6) * 6;
      const chunk = words.slice(chunkStart, chunkStart + 6);
      const capY = isVert ? h - 102 : h - 52;
      const fontPx = isVert ? 20 : 21;
      ctx.font = `800 ${fontPx}px 'Plus Jakarta Sans', Inter, sans-serif`;
      const fullStr = chunk.join(" ");
      const tw = ctx.measureText(fullStr).width;
      if (editorState.captionStyle === "dossier") {
        ctx.fillStyle = "rgba(25,21,18,0.88)";
        ctx.fillRect((w - tw) / 2 - 14, capY - fontPx - 6, tw + 28, fontPx + 18);
      } else if (editorState.captionStyle !== "minimal") {
        ctx.fillStyle = "rgba(20,18,19,0.58)";
        ctx.beginPath();
        ctx.roundRect((w - tw) / 2 - 16, capY - fontPx - 6, tw + 32, fontPx + 18, 999);
        ctx.fill();
      }
      let curX = (w - tw) / 2;
      ctx.textAlign = "left";
      chunk.forEach((word, wi) => {
        const isAct = chunkStart + wi === activeWordIdx;
        ctx.fillStyle = isAct ? (editorState.captionStyle === "dossier" ? "#f05454" : "#e3ec58") : "#ffffff";
        ctx.fillText(word, curX, capY);
        curX += ctx.measureText(word + " ").width;
      });
    }

    ctx.restore();

    const badge = document.getElementById("nleStageSceneBadge");
    const aspectBadge = document.getElementById("nleStageAspectBadge");
    const tc = document.getElementById("nleTimecode");
    const pill = document.getElementById("nleStageTimePill");
    const php = document.getElementById("nlePlayheadPill");
    if (badge) badge.textContent = `SCENE ${String(index + 1).padStart(2, "0")} · ${(LAYOUT_LABELS[layout] || layout).toUpperCase()}`;
    if (aspectBadge) aspectBadge.textContent = editorState.aspect;
    if (tc) tc.textContent = `${formatTimecode(timeSec)} / ${formatTimecode(totalDurationSec())}`;
    if (pill) pill.textContent = formatTimecode(timeSec, true);
    if (php) php.textContent = formatTimecode(timeSec, true);
  }

  function renderCurrentFrame() {
    const canvas = document.getElementById("nlePreviewCanvas");
    if (canvas) renderNleFrame(canvas, editorState.currentTimeSec);
    positionPlayhead();
  }

  function speakActiveClipIfEnabled(active) {
    if (!editorState.voicePreview || !active || !("speechSynthesis" in window)) return;
    if (editorState.lastSpokenClipId === active.clip.id) return;
    editorState.lastSpokenClipId = active.clip.id;
    try {
      window.speechSynthesis.cancel();
      const utt = new SpeechSynthesisUtterance(active.clip.narration || active.clip.headline);
      utt.rate = 1.02;
      window.speechSynthesis.speak(utt);
    } catch {}
  }

  function startPlayback() {
    editorState.playing = true;
    editorState.lastSpokenClipId = "";
    lastTickMs = performance.now();
    const btn = document.getElementById("nlePlayBtn");
    if (btn) btn.textContent = "❚❚";
    const step = (now) => {
      if (!editorState.playing) return;
      const dt = Math.min(0.1, Math.max(0, (now - lastTickMs) / 1000));
      lastTickMs = now;
      editorState.currentTimeSec += dt;
      const total = totalDurationSec();
      if (editorState.currentTimeSec >= total) {
        if (editorState.loop) {
          editorState.currentTimeSec = 0;
          editorState.lastSpokenClipId = "";
        } else {
          editorState.currentTimeSec = total;
          stopPlayback();
          return;
        }
      }
      const act = getActiveRange(editorState.currentTimeSec);
      if (act) speakActiveClipIfEnabled(act);
      renderCurrentFrame();
      rafId = requestAnimationFrame(step);
    };
    rafId = requestAnimationFrame(step);
  }

  function stopPlayback() {
    editorState.playing = false;
    if (rafId) cancelAnimationFrame(rafId);
    rafId = 0;
    try {
      window.speechSynthesis?.cancel();
    } catch {}
    const btn = document.getElementById("nlePlayBtn");
    if (btn) btn.textContent = "▶";
  }

  // ===== Timeline Rendering & Pointer Dragging =====
  function positionPlayhead() {
    const ph = document.getElementById("nlePlayhead");
    if (!ph) return;
    ph.style.left = `${Math.max(0, Math.round(editorState.currentTimeSec * editorState.zoomPxPerSec))}px`;
  }

  function renderTimeline() {
    const inner = document.getElementById("nleTimelineInner");
    const ruler = document.getElementById("nleTimeRuler");
    const v1 = document.getElementById("nleTrackVideo");
    const fx = document.getElementById("nleTrackFx");
    const tx = document.getElementById("nleTrackCaptions");
    const a1 = document.getElementById("nleTrackAudio");
    const meta = document.getElementById("nleTimelineMeta");
    if (!inner || !ruler || !v1 || !fx || !tx || !a1) return;

    const pxPerSec = editorState.zoomPxPerSec;
    const totalSec = totalDurationSec();
    const totalPx = Math.max(720, Math.ceil(totalSec * pxPerSec) + 90);
    inner.style.width = `${totalPx}px`;

    let rulerHtml = "";
    for (let s = 0; s <= Math.ceil(totalSec) + 2; s += 2) {
      rulerHtml += `<div class="nle-ruler-tick" style="left:${s * pxPerSec}px">${formatTimecode(s, true)}</div>`;
    }
    ruler.innerHTML = rulerHtml;

    const ranges = getClipRanges();
    fx.innerHTML = ranges
      .map(({ clip, dur }) => {
        const w = Math.max(64, Math.round(dur * pxPerSec));
        return `<div class="nle-clip-fx" data-clip-id="${esc(clip.id)}" style="width:${w}px"><span>${esc(LAYOUT_LABELS[clip.layout] || clip.layout)}</span> · <span>${esc(clip.chapterTitle || "Scene")}</span></div>`;
      })
      .join("");

    v1.innerHTML = ranges
      .map(({ clip, index, dur }) => {
        const w = Math.max(64, Math.round(dur * pxPerSec));
        const sel = clip.id === editorState.selectedClipId ? " selected" : "";
        const bgUrl = !isVideoSource(clip.mediaUrl || "") && /^(https?:\/\/|data:image\/|blob:)/i.test(clip.mediaUrl || "")
          ? clip.mediaUrl
          : "";
        const bgStyle = bgUrl
          ? `background-image:url('${esc(bgUrl)}');`
          : `background:linear-gradient(135deg, ${esc(clip.accentColor || "#e3ec58")}33, #2b2727 72%);`;
        const transDot =
          index > 0
            ? `<button type="button" class="nle-trans-diamond" data-trans-clip="${esc(clip.id)}" title="Transition: ${esc(TRANSITION_LABELS[clip.transitionIn] || clip.transitionIn)} (click to cycle)"></button>`
            : "";
        return `
          <div class="nle-clip-v1${sel}" data-clip-id="${esc(clip.id)}" style="width:${w}px; ${bgStyle}">
            ${transDot}
            <div class="nle-clip-title">${esc(clip.headline || clip.chapterTitle)}</div>
            <div class="nle-clip-meta">${dur.toFixed(1)}s · ${esc(TRANSITION_LABELS[clip.transitionIn] || "Fade")}</div>
            <div class="nle-clip-resize" data-resize-clip="${esc(clip.id)}" title="Drag to trim/extend"></div>
          </div>
        `;
      })
      .join("");

    tx.innerHTML = ranges
      .map(({ clip, dur }) => {
        const w = Math.max(64, Math.round(dur * pxPerSec));
        return `<div class="nle-clip-t" data-clip-id="${esc(clip.id)}" style="width:${w}px">${esc(clip.narration || clip.headline)}</div>`;
      })
      .join("");

    const audioW = Math.max(140, Math.round(totalSec * pxPerSec));
    const trackLabel = editorState.musicTrack === "none" ? "Muted" : editorState.musicTrack.replace(".mp3", "");
    a1.innerHTML = `<div class="nle-audio-strip" style="width:${audioW}px" title="${esc(trackLabel)}"><span>♪</span><div class="nle-audio-line"><span class="nle-audio-node"></span></div><span class="mono" style="font-size:10px">${Math.round((Number(editorState.musicVolume) || 0) * 100)}%</span></div>`;

    if (meta) meta.textContent = `${editorState.clips.length} · ${totalSec.toFixed(1)}s`;

    inner.querySelectorAll("[data-clip-id]").forEach((el) => {
      el.addEventListener("click", (e) => {
        if (e.target.dataset.transClip || e.target.dataset.resizeClip) return;
        const cid = el.dataset.clipId;
        editorState.selectedClipId = cid;
        const r = ranges.find((x) => x.clip.id === cid);
        if (r) editorState.currentTimeSec = r.start + 0.15;
        renderTimeline();
        syncInspectorFromSelected();
        renderCurrentFrame();
      });
    });

    inner.querySelectorAll("[data-trans-clip]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const cid = btn.dataset.transClip;
        const clip = editorState.clips.find((c) => c.id === cid);
        if (!clip) return;
        pushUndo();
        const nextIdx = (TRANSITION_CYCLE.indexOf(clip.transitionIn) + 1) % TRANSITION_CYCLE.length;
        clip.transitionIn = TRANSITION_CYCLE[nextIdx];
        editorState.selectedClipId = cid;
        renderTimeline();
        syncInspectorFromSelected();
        renderCurrentFrame();
        toast(`Transition: ${TRANSITION_LABELS[clip.transitionIn]}`, "info");
      });
    });

    inner.querySelectorAll("[data-resize-clip]").forEach((handle) => {
      handle.addEventListener("pointerdown", (e) => {
        e.stopPropagation();
        const cid = handle.dataset.resizeClip;
        const clip = editorState.clips.find((c) => c.id === cid);
        if (!clip) return;
        pushUndo();
        const startX = e.clientX;
        const origDur = Number(clip.durationSec) || 4;
        const onMove = (mv) => {
          const deltaSec = (mv.clientX - startX) / editorState.zoomPxPerSec;
          trimClipDuration(cid, origDur + deltaSec);
        };
        const onUp = () => {
          window.removeEventListener("pointermove", onMove);
          window.removeEventListener("pointerup", onUp);
        };
        window.addEventListener("pointermove", onMove);
        window.addEventListener("pointerup", onUp);
      });
    });

    positionPlayhead();
  }

  function syncTopbarFromState() {
    const titleIn = document.getElementById("nleTitleInput");
    const styleSel = document.getElementById("nleStyleSelect");
    const thumbSel = document.getElementById("nleThumbModeSelect");
    const btn169 = document.getElementById("nleAspect169");
    const btn916 = document.getElementById("nleAspect916");
    const stage = document.getElementById("nleCanvasWrap");
    const gridBtn = document.getElementById("nleGridToggleBtn");
    const capChk = document.getElementById("nleShowCaptionsChk");
    const capSel = document.getElementById("nleCaptionStyleSelect");
    const musSel = document.getElementById("nleMusicTrackSelect");
    const musRng = document.getElementById("nleMusicVolRange");
    const musLbl = document.getElementById("nleMusicVolLabel");
    const trimChk = document.getElementById("nleAutoTrimSilenceChk");
    const cutsChk = document.getElementById("nleSmartShotCutsChk");

    if (titleIn) titleIn.value = editorState.title;
    if (styleSel) styleSel.value = editorState.editStyle;
    if (thumbSel) thumbSel.value = editorState.thumbMode;
    const isVert = editorState.aspect === "9:16";
    btn169?.classList.toggle("active", !isVert);
    btn916?.classList.toggle("active", isVert);
    stage?.classList.toggle("is-vertical", isVert);
    gridBtn?.classList.toggle("active", Boolean(editorState.showGrid));
    if (capChk) capChk.checked = Boolean(editorState.showCaptions);
    if (capSel) capSel.value = editorState.captionStyle;
    if (musSel) musSel.value = editorState.musicTrack;
    const pct = Math.round((Number(editorState.musicVolume) || 0) * 100);
    if (musRng) musRng.value = String(pct);
    if (musLbl) musLbl.textContent = `${pct}%`;
    if (trimChk) trimChk.checked = Boolean(editorState.autoTrimSilence);
    if (cutsChk) cutsChk.checked = Boolean(editorState.smartSceneCuts);
  }

  function syncInspectorFromSelected() {
    const clip = getSelectedClip();
    if (!clip) return;
    const idx = editorState.clips.indexOf(clip);
    const set = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.value = val;
    };
    const badge = document.getElementById("nleInspClipBadge");
    if (badge) badge.textContent = `Clip ${String(idx + 1).padStart(2, "0")}`;
    set("nleInspHeadline", clip.headline || "");
    set("nleInspNarration", clip.narration || "");
    set("nleInspHighlight", clip.highlightWord || "");
    set("nleInspLayout", clip.layout || "speaker-spotlight");
    set("nleInspTransition", clip.transitionIn || "fade");
    set("nleInspDuration", String(Number(clip.durationSec) || 4));
    const dlbl = document.getElementById("nleInspDurLabel");
    if (dlbl) dlbl.textContent = `${(Number(clip.durationSec) || 4).toFixed(1)}s`;
    set("nleInspGrade", clip.colorGrade || "original");
    set("nleInspAccent", clip.accentColor || "#e3ec58");
    set("nleInspMedia", clip.mediaUrl || clip.mediaQuery || "");

    document.querySelectorAll("#nleFxGrid .nle-fx-card").forEach((c) => {
      c.classList.toggle("active", c.dataset.nleFx === clip.layout);
    });
  }

  function renderWebSearchResults() {
    const box = document.getElementById("nleWebSearchResults");
    if (!box) return;
    if (!editorState.webResults || editorState.webResults.length === 0) {
      box.innerHTML = `<div class="nle-muted">No web results found. Try another keyword.</div>`;
      return;
    }
    box.innerHTML = editorState.webResults
      .map(
        (r, i) => `
        <button type="button" class="nle-asset-chip" data-nle-web="${i}" title="Click to apply to selected scene">
          ${r.thumbUrl ? `<img src="${esc(r.thumbUrl)}" alt="" loading="lazy" />` : `<div style="padding:12px; font-size:10px; color:#9a938d">${esc(r.source)}</div>`}
          <span>${esc(r.source)} · ${esc(r.title)}</span>
        </button>
      `
      )
      .join("");
    box.querySelectorAll("[data-nle-web]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const item = editorState.webResults[Number(btn.dataset.nleWeb)];
        const clip = getSelectedClip();
        if (!item || !clip) return;
        pushUndo();
        clip.mediaUrl = item.thumbUrl || item.url;
        if (!editorState.assets.some((a) => a.url === clip.mediaUrl)) {
          editorState.assets.unshift({ url: clip.mediaUrl, label: item.title.slice(0, 20), kind: item.kind });
        }
        renderAssetsGrid();
        renderTimeline();
        syncInspectorFromSelected();
        renderCurrentFrame();
        toast(`Applied "${item.title.slice(0, 28)}"`, "success");
      });
    });
  }

  function renderAssetsGrid() {
    const grid = document.getElementById("nleAssetGrid");
    if (!grid) return;
    if (!editorState.assets || editorState.assets.length === 0) {
      grid.innerHTML = `<div class="nle-muted">Search web media, import any URL, or upload local files.</div>`;
      return;
    }
    grid.innerHTML = editorState.assets
      .map(
        (a, i) => `
        <button type="button" class="nle-asset-chip" data-nle-asset="${i}" title="Apply to selected scene">
          ${a.thumbUrl || !isVideoSource(a.url) ? `<img src="${esc(a.thumbUrl || a.url)}" alt="${esc(a.label)}" loading="lazy" />` : `<div style="padding:16px 8px; font-size:10px; color:#e3ec58">VIDEO</div>`}
          <span>${esc(a.label || "Asset")}</span>
        </button>
      `
      )
      .join("");
    grid.querySelectorAll("[data-nle-asset]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const asset = editorState.assets[Number(btn.dataset.nleAsset)];
        const clip = getSelectedClip();
        if (!asset || !clip) return;
        pushUndo();
        clip.mediaUrl = asset.url;
        if (isVideoSource(asset.url)) clip.layout = "cinematic-video";
        renderTimeline();
        syncInspectorFromSelected();
        renderCurrentFrame();
        toast(`Applied "${asset.label}"`, "success");
      });
    });
  }

  function renderStudioProjectsList() {
    const box = document.getElementById("nleStudioProjectsList");
    const st = bridge()?.getState?.();
    if (!box || !st) return;
    const cards = [];
    (st.documentaries || []).slice(0, 5).forEach((d) => {
      cards.push({ kind: "doc", id: d.id, label: `Video · ${d.youtubeTitle || d.topic}`, sub: `${d.durationMinutes || 5}m 16:9` });
    });
    (st.trendingItems || []).slice(0, 4).forEach((t) => {
      cards.push({ kind: "trend", id: t.id, label: `Trending · ${t.title}`, sub: t.category || "3-5m" });
    });
    (st.wisdomItems || []).slice(0, 5).forEach((w) => {
      cards.push({ kind: "wis", id: w.id, label: `Wisdom · ${w.title || w.speaker}`, sub: w.speaker || "Speech" });
    });
    (st.newsStories || []).slice(0, 4).forEach((n) => {
      cards.push({ kind: "news", id: n.id, label: `News · ${n.headline}`, sub: n.category || "Breaking" });
    });
    (st.storyboards || []).slice(0, 3).forEach((s) => {
      cards.push({ kind: "sb", id: s.id, label: `Storyboard · ${s.title}`, sub: `${(s.scenes || []).length} scenes` });
    });
    if (cards.length === 0) {
      box.innerHTML = `<div class="nle-muted">No Studio projects loaded yet.</div>`;
      return;
    }
    box.innerHTML = cards
      .map(
        (c) => `
        <div class="nle-live-card" data-qab-open="${esc(c.kind)}:${esc(c.id)}">
          <strong>${esc(c.label.slice(0, 46))}</strong>
          <span class="nle-muted">${esc(c.sub)}</span>
        </div>
      `
      )
      .join("");
    box.querySelectorAll("[data-qab-open]").forEach((el) => {
      el.addEventListener("click", () => {
        const [kind, id] = el.dataset.qabOpen.split(":");
        if (kind === "doc") {
          const d = (st.documentaries || []).find((x) => x.id === id);
          if (d) openDocumentaryInEditor(d);
        } else if (kind === "trend") {
          const t = (st.trendingItems || []).find((x) => x.id === id);
          if (t) openTrendingInEditor(t);
        } else if (kind === "wis") {
          const w = (st.wisdomItems || []).find((x) => x.id === id);
          if (w) openWisdomInEditor(w, Number(w.durationSec || 0) > 62 ? "long" : "short");
        } else if (kind === "news") {
          const n = (st.newsStories || []).find((x) => x.id === id);
          if (n) openNewsInEditor(n);
        } else if (kind === "sb") {
          const s = (st.storyboards || []).find((x) => x.id === id);
          if (s) openStoryboardInEditor(s);
        }
      });
    });
  }

  function refreshProjectDropdown() {
    const sel = document.getElementById("nleProjectSelect");
    const st = bridge()?.getState?.();
    if (!sel || !st) return;
    const opts = [`<option value="blank">+ New Project</option>`];
    if (st.activeDoc) {
      opts.push(`<option value="doc:active">Active: ${esc(String(st.activeDoc.youtubeTitle || st.activeDoc.topic).slice(0, 34))}</option>`);
    }
    (st.documentaries || []).slice(0, 8).forEach((d) => {
      opts.push(`<option value="doc:${esc(d.id)}">Video: ${esc(String(d.youtubeTitle || d.topic).slice(0, 34))}</option>`);
    });
    (st.wisdomItems || []).slice(0, 8).forEach((w) => {
      opts.push(`<option value="wis:${esc(w.id)}">Wisdom: ${esc(String(w.title || w.speaker).slice(0, 34))}</option>`);
    });
    (st.newsStories || []).slice(0, 5).forEach((n) => {
      opts.push(`<option value="news:${esc(n.id)}">News: ${esc(String(n.headline || "Story").slice(0, 34))}</option>`);
    });
    sel.innerHTML = opts.join("");
  }

  function renderLiveRenderPanel() {
    const el = document.getElementById("nleLiveRenderList");
    const st = bridge()?.getState?.();
    if (!el || !st) return;
    const tracks = Array.isArray(st.activeTracks) ? st.activeTracks : [];
    if (tracks.length === 0) {
      el.innerHTML = `<div class="nle-muted">No active cloud renders. Edit any scene and click Publish to watch live progress here.</div>`;
      return;
    }
    el.innerHTML = tracks
      .slice(0, 5)
      .map(
        (t) => `
        <div class="nle-live-card">
          <div style="display:flex; justify-content:space-between; gap:6px">
            <strong>${esc(t.title || t.action)}</strong>
            <span class="mono" style="color:#e3ec58">${esc(t.status || "running")}</span>
          </div>
          <span class="nle-muted">${esc(t.action || "")} · Alter clips &amp; re-publish anytime.</span>
        </div>
      `
      )
      .join("");
  }

  function openAssetsDrawer(tab = "web") {
    const drawer = document.getElementById("nleAssetsDrawer");
    drawer?.classList.remove("hidden");
    document.querySelectorAll("[data-nle-assettab]").forEach((t) => t.classList.toggle("active", t.dataset.nleAssettab === tab));
    ["Web", "Url", "Upload", "Studio", "Live"].forEach((name) => {
      document.getElementById(`nleAtab${name}`)?.classList.toggle("hidden", name.toLowerCase() !== tab);
    });
    if (tab === "studio") renderStudioProjectsList();
    if (tab === "live") renderLiveRenderPanel();
  }

  function openInspectorDrawer(tab = "clip") {
    const drawer = document.getElementById("nleInspectorDrawer");
    drawer?.classList.remove("hidden");
    document.querySelectorAll("[data-nle-itab]").forEach((t) => t.classList.toggle("active", t.dataset.nleItab === tab));
    ["Clip", "Fx", "Text", "Audio"].forEach((name) => {
      document.getElementById(`nleItab${name}`)?.classList.toggle("hidden", name.toLowerCase() !== tab);
    });
  }

  function buildUpdatedDocFromEditor() {
    const st = bridge()?.getState?.();
    const base =
      editorState.sourcePayload && editorState.sourceType === "documentary"
        ? editorState.sourcePayload
        : st?.activeDoc || {
            id: `doc_ed_${Date.now().toString(36)}`,
            topic: editorState.title,
            canonicalTitle: editorState.title,
            youtubeTitle: editorState.title,
            logline: editorState.clips[0]?.narration || editorState.title,
            durationMinutes: Math.max(3, Math.ceil(totalDurationSec() / 60)),
            subjectType: "topic",
            tone: "investigative",
            chapters: [],
            thumbnail: { mode: editorState.thumbMode },
          };

    const chaptersMap = new Map();
    editorState.clips.forEach((c, idx) => {
      const ci = Number.isFinite(Number(c.chapterIndex)) ? Number(c.chapterIndex) : 0;
      if (!chaptersMap.has(ci)) {
        chaptersMap.set(ci, { title: c.chapterTitle || `Chapter ${ci + 1}`, eraLabel: "", beats: [] });
      }
      chaptersMap.get(ci).beats.push({
        id: c.id || `ed-b-${idx + 1}`,
        layout: c.layout || "cinema-broll",
        onScreenTitle: c.headline,
        narration: c.narration,
        highlightWord: c.highlightWord,
        accentColor: c.accentColor,
        transitionIn: c.transitionIn,
        durationSec: Number(c.durationSec) || 4,
        visualQuery: c.mediaQuery || c.headline,
        customMediaUrl: /^https?:\/\//i.test(c.mediaUrl || "") ? c.mediaUrl : "",
      });
    });

    base.youtubeTitle = editorState.title;
    base.visualStyle = editorState.editStyle;
    base.chapters = Array.from(chaptersMap.values());
    base.thumbnail = base.thumbnail || {};
    base.thumbnail.mode = editorState.thumbMode || "video-frame";
    base.editorTimeline = {
      musicTrack: editorState.musicTrack,
      musicVolume: editorState.musicVolume,
      showCaptions: editorState.showCaptions,
      captionStyle: editorState.captionStyle,
      colorGrade: getSelectedClip()?.colorGrade || "original",
      autoTrimSilence: editorState.autoTrimSilence,
      smartSceneCuts: editorState.smartSceneCuts,
      zoomScale: editorState.clipZoom,
      updatedAt: new Date().toISOString(),
    };
    return base;
  }

  async function saveCurrentProject() {
    const b = bridge();
    if (!b) return;
    if (["documentary", "script-to-video", "blank"].includes(editorState.sourceType)) {
      await b.saveDocumentaryFromEditor(buildUpdatedDocFromEditor());
    } else {
      toast("Edits ready — click Publish to render on cloud!", "success");
    }
  }

  async function publishCurrentProject() {
    const b = bridge();
    if (!b) return;
    if (editorState.sourceType === "wisdom") {
      await b.publishWisdomFromEditor({
        items: editorState.sourcePayload,
        title: editorState.title,
        aspect: editorState.aspect,
        editStyle: editorState.editStyle,
        thumbMode: editorState.thumbMode,
        musicTrack: editorState.musicTrack,
        musicVolume: editorState.musicVolume,
        autoTrimSilence: editorState.autoTrimSilence,
        colorGrade: getSelectedClip()?.colorGrade || "original",
        editorBeats: editorState.clips.map((c) => ({
          sceneKind: c.layout,
          eyebrow: c.chapterTitle,
          headline: c.headline,
          highlightWord: c.highlightWord,
          contrastLeft: c.contrastLeft,
          contrastRight: c.contrastRight,
          accentColor: c.accentColor,
        })),
      });
      return;
    }
    if (editorState.sourceType === "short") {
      await b.publishShortFromEditor({
        ...(editorState.sourcePayload || {}),
        editStyle: editorState.editStyle,
        thumbMode: editorState.thumbMode,
      });
      return;
    }
    if (editorState.sourceType === "news") {
      await b.publishNewsFromEditor({
        story: editorState.sourcePayload,
        headline: editorState.title,
        editStyle: editorState.editStyle,
      });
      return;
    }
    await b.publishDocumentaryFromEditor(buildUpdatedDocFromEditor());
  }

  function refreshAllEditorUi() {
    ensureDefaultClips();
    refreshProjectDropdown();
    syncTopbarFromState();
    renderAssetsGrid();
    renderStudioProjectsList();
    renderTimeline();
    syncInspectorFromSelected();
    renderLiveRenderPanel();
    renderCurrentFrame();
  }

  function bindEvents() {
    if (bound) return;
    bound = true;

    document.getElementById("nleMoreBtn")?.addEventListener("click", (e) => {
      e.stopPropagation();
      document.getElementById("nleMoreMenu")?.classList.toggle("hidden");
    });
    document.addEventListener("click", () => {
      document.getElementById("nleMoreMenu")?.classList.add("hidden");
    });
    document.getElementById("nleSaveBtn")?.addEventListener("click", saveCurrentProject);
    document.getElementById("nleExportWebmBtn")?.addEventListener("click", exportLocalPreviewWebM);
    document.getElementById("nleExportEdlBtn")?.addEventListener("click", downloadEdl);
    document.getElementById("nleExportEdlQuickBtn")?.addEventListener("click", downloadEdl);
    document.getElementById("nleOpenLiveFromMenuBtn")?.addEventListener("click", () => openAssetsDrawer("live"));

    document.getElementById("nleNewProjectBtn")?.addEventListener("click", () => {
      editorState.sourceType = "blank";
      editorState.sourceId = "";
      editorState.sourcePayload = null;
      editorState.title = "New Video Project";
      editorState.clips = [];
      ensureDefaultClips();
      refreshAllEditorUi();
    });

    document.getElementById("nleProjectSelect")?.addEventListener("change", (e) => {
      const val = e.target.value;
      const st = bridge()?.getState?.();
      if (val === "blank") {
        document.getElementById("nleNewProjectBtn")?.click();
      } else if (val === "doc:active" && st?.activeDoc) {
        openDocumentaryInEditor(st.activeDoc);
      } else if (val.startsWith("doc:")) {
        const d = (st?.documentaries || []).find((x) => x.id === val.slice(4));
        if (d) openDocumentaryInEditor(d);
      } else if (val.startsWith("wis:")) {
        const w = (st?.wisdomItems || []).find((x) => x.id === val.slice(4));
        if (w) openWisdomInEditor(w, Number(w.durationSec || 0) > 62 ? "long" : "short");
      } else if (val.startsWith("news:")) {
        const n = (st?.newsStories || []).find((x) => x.id === val.slice(5));
        if (n) openNewsInEditor(n);
      }
    });

    document.getElementById("nleTitleInput")?.addEventListener("input", (e) => {
      editorState.title = e.target.value;
    });
    document.getElementById("nleUndoBtn")?.addEventListener("click", undo);
    document.getElementById("nleRedoBtn")?.addEventListener("click", redo);
    document.getElementById("nleTopPlayBtn")?.addEventListener("click", () => {
      if (editorState.playing) stopPlayback();
      else startPlayback();
    });
    document.getElementById("nlePublishBtn")?.addEventListener("click", publishCurrentProject);

    document.getElementById("nleOpenAssetsBtn")?.addEventListener("click", () => {
      const d = document.getElementById("nleAssetsDrawer");
      if (d?.classList.contains("hidden")) openAssetsDrawer("web");
      else d?.classList.add("hidden");
    });
    document.getElementById("nleOpenLayersBtn")?.addEventListener("click", () => {
      const d = document.getElementById("nleInspectorDrawer");
      if (d?.classList.contains("hidden")) openInspectorDrawer("clip");
      else d?.classList.add("hidden");
    });
    document.getElementById("nleToggleInspectorBtn")?.addEventListener("click", () => {
      const d = document.getElementById("nleInspectorDrawer");
      if (d?.classList.contains("hidden")) openInspectorDrawer("clip");
      else d?.classList.add("hidden");
    });
    document.getElementById("nleCloseAssetsBtn")?.addEventListener("click", () => {
      document.getElementById("nleAssetsDrawer")?.classList.add("hidden");
    });
    document.getElementById("nleCloseInspectorBtn")?.addEventListener("click", () => {
      document.getElementById("nleInspectorDrawer")?.classList.add("hidden");
    });
    document.getElementById("nleGridToggleBtn")?.addEventListener("click", () => {
      editorState.showGrid = !editorState.showGrid;
      syncTopbarFromState();
      renderCurrentFrame();
    });
    document.getElementById("nleToolMotion")?.addEventListener("click", () => openInspectorDrawer("fx"));
    document.getElementById("nleToolText")?.addEventListener("click", () => openInspectorDrawer("text"));
    document.getElementById("nleToolColor")?.addEventListener("click", () => openInspectorDrawer("clip"));
    document.getElementById("nleAutoEditBtn")?.addEventListener("click", runAutoEditEngine);

    document.getElementById("nleStyleSelect")?.addEventListener("change", (e) => {
      editorState.editStyle = e.target.value;
      renderCurrentFrame();
    });
    document.getElementById("nleThumbModeSelect")?.addEventListener("change", (e) => {
      editorState.thumbMode = e.target.value;
    });

    document.querySelectorAll("[data-nle-assettab]").forEach((b) => {
      b.addEventListener("click", () => openAssetsDrawer(b.dataset.nleAssettab));
    });
    document.querySelectorAll("[data-nle-itab]").forEach((b) => {
      b.addEventListener("click", () => openInspectorDrawer(b.dataset.nleItab));
    });

    document.getElementById("nleWebSearchBtn")?.addEventListener("click", () => searchWebAssets());
    document.getElementById("nleWebSearchInput")?.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        searchWebAssets();
      }
    });
    document.getElementById("nleApplyMediaUrlBtn")?.addEventListener("click", () => importAnyWebUrl(false));
    document.getElementById("nleImportNewSceneBtn")?.addEventListener("click", () => importAnyWebUrl(true));
    document.getElementById("nleQuickAddSceneBtn")?.addEventListener("click", () => addNewScene());
    document.getElementById("nleLocalFileInput")?.addEventListener("change", (e) => {
      const files = Array.from(e.target?.files || []);
      for (const f of files) {
        const url = URL.createObjectURL(f);
        const kind = f.type.startsWith("video/") ? "video" : f.type.startsWith("audio/") ? "audio" : "image";
        editorState.assets.unshift({ url, thumbUrl: kind === "image" ? url : "", label: f.name.slice(0, 24), kind });
        if (kind !== "audio") {
          addNewScene({ headline: f.name.replace(/\.[^.]+$/, "").slice(0, 40), mediaUrl: url });
        }
      }
      renderAssetsGrid();
    });

    const dial = document.getElementById("nleZoomDial");
    if (dial) {
      dial.addEventListener("wheel", (e) => {
        e.preventDefault();
        editorState.clipZoom = Math.max(0.8, Math.min(1.45, editorState.clipZoom - e.deltaY * 0.001));
        renderCurrentFrame();
      });
      dial.addEventListener("pointerdown", (e) => {
        const sy = e.clientY;
        const orig = editorState.clipZoom;
        const mv = (ev) => {
          editorState.clipZoom = Math.max(0.8, Math.min(1.45, orig + (sy - ev.clientY) * 0.004));
          renderCurrentFrame();
        };
        const up = () => {
          window.removeEventListener("pointermove", mv);
          window.removeEventListener("pointerup", up);
        };
        window.addEventListener("pointermove", mv);
        window.addEventListener("pointerup", up);
      });
    }

    document.querySelectorAll("#nleFxGrid [data-nle-fx]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const clip = getSelectedClip();
        if (!clip) return;
        pushUndo();
        clip.layout = btn.dataset.nleFx;
        clip.accentColor = ACCENT_BY_LAYOUT[clip.layout] || clip.accentColor;
        renderTimeline();
        syncInspectorFromSelected();
        renderCurrentFrame();
      });
    });
    document.getElementById("nleShowCaptionsChk")?.addEventListener("change", (e) => {
      editorState.showCaptions = Boolean(e.target.checked);
      renderCurrentFrame();
    });
    document.getElementById("nleCaptionStyleSelect")?.addEventListener("change", (e) => {
      editorState.captionStyle = e.target.value;
      renderCurrentFrame();
    });
    document.getElementById("nleMusicTrackSelect")?.addEventListener("change", (e) => {
      editorState.musicTrack = e.target.value;
      renderTimeline();
    });
    document.getElementById("nleMusicVolRange")?.addEventListener("input", (e) => {
      const pct = Number(e.target.value) || 0;
      editorState.musicVolume = pct / 100;
      const lbl = document.getElementById("nleMusicVolLabel");
      if (lbl) lbl.textContent = `${pct}%`;
      renderTimeline();
    });
    document.getElementById("nleVoicePreviewChk")?.addEventListener("change", (e) => {
      editorState.voicePreview = Boolean(e.target.checked);
      if (!editorState.voicePreview) window.speechSynthesis?.cancel();
    });
    document.getElementById("nleAutoTrimSilenceChk")?.addEventListener("change", (e) => {
      editorState.autoTrimSilence = Boolean(e.target.checked);
    });
    document.getElementById("nleSmartShotCutsChk")?.addEventListener("change", (e) => {
      editorState.smartSceneCuts = Boolean(e.target.checked);
    });

    document.getElementById("nleCanvasWrap")?.addEventListener("click", () => {
      if (editorState.playing) stopPlayback();
      else startPlayback();
    });
    document.getElementById("nlePlayBtn")?.addEventListener("click", () => {
      if (editorState.playing) stopPlayback();
      else startPlayback();
    });
    document.getElementById("nleJumpStartBtn")?.addEventListener("click", () => {
      editorState.currentTimeSec = 0;
      renderCurrentFrame();
    });
    document.getElementById("nleStepBackBtn")?.addEventListener("click", () => {
      editorState.currentTimeSec = Math.max(0, editorState.currentTimeSec - 1);
      renderCurrentFrame();
    });
    document.getElementById("nleStepFwdBtn")?.addEventListener("click", () => {
      editorState.currentTimeSec = Math.min(totalDurationSec(), editorState.currentTimeSec + 1);
      renderCurrentFrame();
    });
    document.getElementById("nleLoopBtn")?.addEventListener("click", (e) => {
      editorState.loop = !editorState.loop;
      e.currentTarget.classList.toggle("active", editorState.loop);
    });
    document.getElementById("nleAspect169")?.addEventListener("click", () => {
      editorState.aspect = "16:9";
      syncTopbarFromState();
      renderCurrentFrame();
    });
    document.getElementById("nleAspect916")?.addEventListener("click", () => {
      editorState.aspect = "9:16";
      syncTopbarFromState();
      renderCurrentFrame();
    });
    document.getElementById("nleZoomRange")?.addEventListener("input", (e) => {
      editorState.zoomPxPerSec = Number(e.target.value) || 38;
      renderTimeline();
    });

    const bindClipField = (id, field, transform) => {
      const el = document.getElementById(id);
      if (!el) return;
      const evt = el.tagName === "SELECT" || el.type === "color" ? "change" : "input";
      el.addEventListener(evt, () => {
        const clip = getSelectedClip();
        if (!clip) return;
        clip[field] = transform ? transform(el.value) : el.value;
        if (field === "durationSec") {
          const dl = document.getElementById("nleInspDurLabel");
          if (dl) dl.textContent = `${Number(clip.durationSec).toFixed(1)}s`;
        }
        renderTimeline();
        renderCurrentFrame();
      });
    };
    bindClipField("nleInspHeadline", "headline");
    bindClipField("nleInspNarration", "narration");
    bindClipField("nleInspHighlight", "highlightWord");
    bindClipField("nleInspLayout", "layout");
    bindClipField("nleInspTransition", "transitionIn");
    bindClipField("nleInspDuration", "durationSec", (v) => Math.max(2, Math.min(25, Number(v) || 4)));
    bindClipField("nleInspGrade", "colorGrade");
    bindClipField("nleInspAccent", "accentColor");
    document.getElementById("nleInspMedia")?.addEventListener("input", (e) => {
      const clip = getSelectedClip();
      if (!clip) return;
      const val = e.target.value.trim();
      if (/^https?:\/\//i.test(val)) clip.mediaUrl = val;
      else clip.mediaQuery = val;
      renderTimeline();
      renderCurrentFrame();
    });
    document.querySelectorAll("[data-nle-swatch]").forEach((sw) => {
      sw.addEventListener("click", () => {
        const clip = getSelectedClip();
        if (!clip) return;
        clip.accentColor = sw.dataset.nleSwatch;
        syncInspectorFromSelected();
        renderTimeline();
        renderCurrentFrame();
      });
    });

    document.getElementById("nleSplitBtn")?.addEventListener("click", splitSelectedClipAtPlayhead);
    document.getElementById("nleInspSplitBtn")?.addEventListener("click", splitSelectedClipAtPlayhead);
    document.getElementById("nleAddSceneBtn")?.addEventListener("click", () => addNewScene());
    document.getElementById("nleDupBtn")?.addEventListener("click", () => duplicateClip(editorState.selectedClipId));
    document.getElementById("nleInspDupBtn")?.addEventListener("click", () => duplicateClip(editorState.selectedClipId));
    document.getElementById("nleMoveLeftBtn")?.addEventListener("click", () => moveClip(editorState.selectedClipId, -1));
    document.getElementById("nleMoveRightBtn")?.addEventListener("click", () => moveClip(editorState.selectedClipId, 1));
    document.getElementById("nleDeleteBtn")?.addEventListener("click", () => deleteClip(editorState.selectedClipId));
    document.getElementById("nleInspDelBtn")?.addEventListener("click", () => deleteClip(editorState.selectedClipId));

    const ruler = document.getElementById("nleTimeRuler");
    if (ruler) {
      const scrubTo = (clientX) => {
        const rect = ruler.getBoundingClientRect();
        const x = Math.max(0, clientX - rect.left);
        editorState.currentTimeSec = Math.min(totalDurationSec(), x / editorState.zoomPxPerSec);
        const act = getActiveRange(editorState.currentTimeSec);
        if (act) editorState.selectedClipId = act.clip.id;
        syncInspectorFromSelected();
        renderCurrentFrame();
      };
      ruler.addEventListener("pointerdown", (e) => {
        scrubTo(e.clientX);
        const onMove = (mv) => scrubTo(mv.clientX);
        const onUp = () => {
          window.removeEventListener("pointermove", onMove);
          window.removeEventListener("pointerup", onUp);
        };
        window.addEventListener("pointermove", onMove);
        window.addEventListener("pointerup", onUp);
      });
    }

    window.addEventListener("keydown", (e) => {
      const page = document.getElementById("page-editor");
      if (!page || !page.classList.contains("active")) return;
      const tag = (e.target?.tagName || "").toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select") return;
      if (e.code === "Space") {
        e.preventDefault();
        if (editorState.playing) stopPlayback();
        else startPlayback();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        editorState.currentTimeSec = Math.max(0, editorState.currentTimeSec - 0.5);
        renderCurrentFrame();
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        editorState.currentTimeSec = Math.min(totalDurationSec(), editorState.currentTimeSec + 0.5);
        renderCurrentFrame();
      } else if (e.key.toLowerCase() === "s" && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        splitSelectedClipAtPlayhead();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        undo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        redo();
      }
    });
  }

  function onEnterEditor() {
    bindEvents();
    refreshAllEditorUi();
  }

  window.QabVideoEditor = {
    onEnterEditor,
    openDocumentaryInEditor,
    openWisdomInEditor,
    openShortInEditor,
    openNewsInEditor,
    openTrendingInEditor,
    openStoryboardInEditor,
    splitSelectedClipAtPlayhead,
    trimClipDuration,
    renderNleFrame,
    renderLiveRenderPanel,
    refreshProjectDropdown,
    searchWebAssets,
    importAnyWebUrl,
    runAutoEditEngine,
    exportLocalPreviewWebM,
    downloadEdl,
    getState: () => editorState,
  };
})();
