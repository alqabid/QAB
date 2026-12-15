# QAB (`@qabid1`) - Automated YouTube & Shorts Studio

Channel: **QAB** · Handle: `@qabid1` · Channel ID: `UCWVxI-LIeNeIWPazXoRJYdA` · [youtube.com/@qabid1](https://www.youtube.com/@qabid1)

A `$0/month` automated **16:9 YouTube Videos Studio** (AI Documentaries, Video Essays & Script-to-Video) and **9:16 Shorts Studio** powered by Remotion, `@remotion/transitions`, Wan2.2 / Hugging Face FLUX, Whisper.cpp, Edge/Kokoro TTS, multi-engine + deep social research, and GitHub Actions.

---

## Core Studio Sections

### 1. YouTube Videos (16:9 Full-Length)
- **AI Documentary & Video Essays:** Enter any topic or person and choose a format (`Documentary`, `Video Essay`, `Deep Explainer`, `Breakdown`, `Biography`). Researches Wikipedia, Wikidata, Google Search/News, Bing News, DuckDuckGo, Hacker News, Reddit, **X (Twitter), Instagram Reels, TikTok, and YouTube**, cross-checks facts, extracts verified official socials, harvests real horizontal & portrait-safe social video clips + Wan2.2 AI shots, and renders cinema-grade 16:9 MP4s with `DM Serif Display` typography, cold opens, dual-layer cross-dissolves, color grading LUTs, and bibliography citations.
- **Script to Video (Paste Script):** Paste your own script + title + optional specific video/social links. Preserves your wording verbatim, splits it cleanly into chapters and ~12-26s beats, deep-searches social platforms & the open web for matching clips on every beat, and compiles a full 16:9 video up to 12 minutes.

### 2. Shorts Studio (9:16 Vertical)
- **Live Clips & Movies:** Streamer clip scouting or YouTube link highlight slicing (`1 Best Clip` or `Top 3 Viral Clips`), face-tracking (`MediaPipe` + `OpenCV`), neural voiceover, captions, and SFX.
- **2D Cartoon Studio:** Animated character & scene renders using FLUX.1-schnell, `rembg` cutouts, and Rhubarb lip-sync.
- **Script & Storyboard Chat:** Conversational script-to-storyboard designer with reusable custom character rosters.

### 3. World News Desk & X Importer
- Continuous breaking news scouting across World, Sports, Entertainment, Politics, Tech & Gen Z, plus 1-click free public **X (`x.com`) Post** import and rendering.

---

## Project Directory Map

```text
.
├── docs/                  # Web Studio frontend (Vercel root) & serverless API (/docs/api/*.js)
│   ├── api/               # Auth/session proxy, AI documentary, script-to-video, social & news APIs
│   ├── index.html         # Studio UI pages (Home, YouTube Videos 16:9, Shorts Studio, News, Queue, Analytics)
│   ├── app.js             # Studio state, workflow dispatcher, and tracker logic
│   └── styles.css         # Responsive UI styles (light/dark themes)
├── automation/            # Node + Python + Remotion video rendering & self-heal engine
│   ├── scripts/           # CLI entrypoints (documentary.mjs, world-news.mjs, autopilot.mjs, self-heal.mjs)
│   │   ├── lib/           # Shared domain libraries (social-researcher, script-planner, doc-researcher, tts, wan-video)
│   │   └── py/            # Python helpers (Wan2.2 Gradio, MediaPipe/OpenCV, Whisper/Edge TTS)
│   ├── src/               # Remotion 16:9 & 9:16 video/thumbnail compositions (.tsx)
│   └── tests/             # Node unit & parity tests (pipeline.test.mjs)
├── .github/workflows/     # CI leak guard + typecheck + test (ci.yml) & cloud render pipeline (qab-autopilot.yml)
├── _queue/                # JSON state queues (proposals, documentaries, news, storyboards, custom thumbs)
├── _ops/                  # Engine health status, content calendar CSV, processed clips, performance insights
├── _brand/                # Typography/color design tokens & SVG brand overlays
└── _assets/               # Bundled fonts, SFX, music beds & LUT references
```

---

## Local Verification Commands (from `automation/`)
```powershell
node scripts/check-secret-leaks.mjs  # Verify no credentials or cookies in tracked files
npm run typecheck                    # TypeScript verification across Remotion compositions
npm test                             # Run full parity & pipeline unit test suite
npm run documentary:demo             # Render sample 16:9 YouTube documentary locally
npm run autopilot:demo               # Render sample 9:16 Live Short locally
```
