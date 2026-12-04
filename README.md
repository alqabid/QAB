# QAB (`@qabid1`) — Streamer Entertainment Production Hub

Channel: **QAB** · Handle: `@qabid1` · Channel ID: `UCWVxI-LIeNeIWPazXoRJYdA` · [youtube.com/@qabid1](https://www.youtube.com/@qabid1)

A faceless, Shorts-first (9:16) streamer entertainment and viral clip media hub covering Twitch, Kick, and YouTube creators, with long-form commentary compilations (16:9) as a secondary format. Built around CapCut workflows, copyright permission tracking, and YouTube reused-content compliance.

---

## Workspace Structure

```text
YOUTUBE/
├── _brand/                 # Brand bible, design tokens, live preview, CapCut overlays
│   ├── BRAND_SYSTEM.md     # Complete visual, typography, pacing, audio & compliance spec
│   ├── tokens.json         # Machine-readable brand tokens (single source for rebrands)
│   ├── tokens.css          # CSS variables + Google Fonts imports
│   ├── brand-preview.html  # Interactive styleguide (open in browser)
│   └── overlays/           # 9:16 safe-zone guide, corner bug, hook banner, credit pill, divider
├── _assets/                # Shared CapCut-ready assets
│   ├── fonts/              # Install guide for Archivo Black, Montserrat Black, JetBrains Mono
│   ├── sfx/                # Curated 20-SFX library checklist & volume levels
│   ├── music/              # Background bed guidelines & ducking targets
│   ├── overlays/           # Custom exported PNG overlays
│   └── luts/               # Optional color-grade presets
├── _ops/                   # Production SOPs & compliance trackers
│   ├── WORKFLOW_SOP.md     # 6-stage clip sourcing -> permission -> edit -> publish workflow
│   ├── streamer-permissions.csv  # Master creator clip-policy & attribution tracker
│   └── content-calendar.csv      # Production queue & 24h retention log
├── _templates/             # Starter project skeletons
│   ├── short-template/     # 9:16 Short folder structure + clip-log + pre-publish checklist
│   └── compilation-template/ # 16:9 Compilation structure + commentary script + checklist
├── .github/workflows/      # 24/7 Cloud Autopilot (GitHub Actions)
│   └── qab-autopilot.yml
├── _scripts/               # Automation utilities
│   ├── new-project.ps1     # Manual CapCut project scaffolder
│   ├── run-autopilot.ps1   # Local render & YouTube publish runner
│   ├── install-autopilot-schedule.ps1 # Windows Task Scheduler setup
│   └── push-to-github.ps1  # Safe push helper for Cloud Autopilot
├── _queue/                 # Optional drop-in URL/file queue for Autopilot
│   ├── jobs.json
│   └── inbox/
├── automation/             # Hands-off Remotion + Whisper + YouTube API engine
│   ├── CLOUD_GITHUB_SETUP.md # 24/7 Cloud setup on GitHub Actions ($0/month)
│   ├── SETUP_GUIDE.md      # Local YouTube OAuth & Autopilot quickstart
│   ├── src/                # React/Remotion 9:16 video templates & typography
│   └── scripts/            # Scout, transcribe, direct, render, auth & upload
├── shorts/                 # Active & archived 9:16 Shorts projects
└── compilations/           # Active & archived 16:9 Compilation projects
```

---

## Quick Start

### Option A: 24/7 Cloud Autopilot on GitHub Actions (Recommended, \$0/month)
Follow [`automation/CLOUD_GITHUB_SETUP.md`](automation/CLOUD_GITHUB_SETUP.md) to push to a private GitHub repo and connect `@qabid1` once—then GitHub Actions scouts, renders, and posts automatically every 6 hours even with your PC turned off.

### Option B: Local Zero-Touch Autopilot
Follow [`automation/SETUP_GUIDE.md`](automation/SETUP_GUIDE.md) to connect `@qabid1` once, then run:
```powershell
.\_scripts\run-autopilot.ps1 -Demo     # Smoke-test Remotion + Whisper + FFmpeg locally
.\_scripts\run-autopilot.ps1           # Scout -> Transcribe -> Direct -> Render -> Upload
.\_scripts\install-autopilot-schedule.ps1 -IntervalHours 6   # Fully automatic every 6h
```

### Option C: Manual CapCut Workflow

1. **Inspect your Brand Design System**:
   Open `_brand/brand-preview.html` in any browser to test colors, typography, 1–3 word dynamic captions, 9:16 safe zones, 16:9 thumbnail layout, and live brand-name rebrand previews.
2. **Install the 3 Brand Fonts**:
   Follow `_assets/fonts/README.md` so `Archivo Black`, `Montserrat` (Black 900), and `JetBrains Mono` (Bold 700) appear inside CapCut.
3. **Verify Streamer Clip Permissions First**:
   Before downloading or editing any clip, check `_ops/streamer-permissions.csv` and read `_ops/WORKFLOW_SOP.md`.
4. **Scaffold a New Project**:
   - **New 9:16 Short**:
     ```powershell
     .\_scripts\new-project.ps1 -Type short -Streamer "kai-cenat" -Slug "chair-rage"
     ```
   - **New 16:9 Compilation**:
     ```powershell
     .\_scripts\new-project.ps1 -Type compilation -Slug "wildest-week-in-streaming"
     ```
5. **Rebranding Later**:
   Currently configured with `QAB` (`@qabid1`). When finalizing a new brand name or rebranding, update `_brand/tokens.json` (`brand.displayName` / `brand.placeholderName`) and regenerate or edit your overlays in `_brand/overlays/`.

---

## Core Documents

- **Brand Bible**: [`_brand/BRAND_SYSTEM.md`](_brand/BRAND_SYSTEM.md)
- **Visual Styleguide**: [`_brand/brand-preview.html`](_brand/brand-preview.html)
- **Production SOP**: [`_ops/WORKFLOW_SOP.md`](_ops/WORKFLOW_SOP.md)
- **Permissions Tracker**: [`_ops/streamer-permissions.csv`](_ops/streamer-permissions.csv)
- **Content Calendar**: [`_ops/content-calendar.csv`](_ops/content-calendar.csv)
