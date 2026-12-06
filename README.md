# QAB (`@qabid1`) — Automated YouTube Shorts & 2D Cartoon Studio

Channel: **QAB** · Handle: `@qabid1` · Channel ID: `UCWVxI-LIeNeIWPazXoRJYdA` · [youtube.com/@qabid1](https://www.youtube.com/@qabid1)

A zero-cost (`$0/month`), fully automated **YouTube Shorts** and **2D Cartoon Animation Studio** powered by Remotion, FFmpeg, Whisper.cpp, Kokoro-82M / Edge TTS, Rhubarb Lip Sync, and GitHub Actions (`ubuntu-latest`) — with a clean static web control panel in `docs/` (`QAB Shorts Studio`) and autonomous CI self-healing.

---

## What the System Offers

### 1. Live Shorts Formats (`Shorts`)
- **Auto Mix**: Automatically rotates through **Clip**, **Comparison**, **News**, and **Top-3 Ranking** formats.
- **Clip**: Single highlight extracted from a Twitch/YouTube streamer or pasted YouTube URL (`1 Best Clip` or `1 Link → Top 3 Viral Clips` via Most-Replayed heatmap + energy scoring), with MediaPipe/OpenCV auto face-tracking, Kokoro/Edge neural voiceover intro, dynamic captions, and comedy SFX.
- **Comparison**: Two creators head-to-head in a split layout with generated commentary and Cover A/B poster thumbnails.
- **News**: Breaking creator headlines over synced clip B-roll with neural voiceover.
- **Ranking**: Top-3 countdown (`#3 → #1`) curated around any chosen topic (`No Gaming` default, `Funny Moments`, `IRL & Collabs`, `Roasts & Drama`, etc.) or custom prompt.

### 2. 2D Cartoon Studio (`Cartoon`)
- Turns any funny YouTube link or scouted streamer clip into a **9:16 2D adult-animation TV caricature Short** using original clip audio:
  - **5 2D Styles**: `TV Caricature 2D ★` (`saturday-2d`), `Comic Halftone` (`comic-book`), `Anime 2D` (`anime-2d`), `Painted Anime Set` (`neural-anime` via local AnimeGANv3 ONNX), and `Cutout Comedy` (`south-park`).
  - **4 Character Cast Modes**: `Match People in Video ★` (Gemini Vision extracts skin tone, hair/hat/fade/braids, beard/stubble, glasses, outfit, jersey text/number, arm sleeve, and build), `Cartoon Animals`, `Cyber Crew`, or `Custom Cast`.
  - **9 Perspective Sets**: `Auto-Match Clip Scene ★`, `Basketball Arena ★` (`court-arena`), `Creator Loft` (`living-room`), `Gaming Studio` (`gaming-studio`), `Podcast Studio` (`podcast-desk`), `City Street` (`city-street`), `Boxing Arena` (`boxing-ring`), `Space Deck` (`space-station`), or `Custom Scene`.
  - **TV Shot Framing & Lip-Sync**: `wide-two-shot`, `closeup-a`/`closeup-b`, `over-shoulder-a`/`over-shoulder-b`, `foreground-reaction`, and `extreme-closeup`, driven by beat choreography and **9-phoneme Rhubarb Lip Sync** (`A`–`H`, `X`).

### 3. Open-Source Engine Capabilities (`$0` CPU Stack)
- **Auto Face-Tracking**: `automation/scripts/py/face_track.py` (MediaPipe + OpenCV Haar fallback) for smooth 9:16 camera centering.
- **Neural Voiceover**: `automation/scripts/py/kokoro_tts.py` (Kokoro-82M ONNX) with automatic Edge TTS fallback.
- **Background Cutout & Backdrop Stylization**: `rembg` (`u2net_human_seg`) for subject cutouts + AnimeGANv3 ONNX / Cloudflare FLUX (`CF_ACCOUNT_ID` + `CF_API_TOKEN`) support.
- **Seamless Loop & Soundboard SFX**: Optional tail-to-hook audio loop bridge (`SEAMLESS_LOOP`) and beat-synced comedy SFX (`whoosh`, `vine-boom`, `pop-ding`, `record-scratch`).
- **2-Attempt Self-Healing CI**: `.github/workflows/qab-autopilot.yml` automatically diagnoses and patches failures via `automation/scripts/self-heal.mjs` before retrying.

---

## Workspace Structure

```text
YOUTUBE/
├── docs/                     # Web Control Panel (Shorts, 2D Cartoon Studio, Queue, Status, History)
├── automation/
│   ├── src/
│   │   ├── cartoon/          # 3/4 adult 2D character rig + perspective cartoon sets
│   │   ├── QabShort.tsx      # Live Shorts composition (clip, comparison, news, ranking)
│   │   ├── QabCartoonShort.tsx # 2D Cartoon Short composition + dark-pill broadcast subtitles
│   │   ├── QabCartoonThumb.tsx # 1080x1920 2D Cartoon thumbnail poster
│   │   └── QabThumb.tsx      # 1080x1920 Live Shorts thumbnail poster
│   └── scripts/
│       ├── py/               # face_track.py, kokoro_tts.py, rembg_cutout.py, animegan_stylize.py
│       ├── lib/              # env, gemini, lipsync, tts, cutout, layout, comedy-fx, free-image
│       ├── scout.mjs         # Clip discovery + YouTube heatmap multi-clip extraction
│       ├── propose.mjs       # Queue proposal generator
│       ├── cartoon.mjs       # Vision character extraction + 2D storyboard builder
│       ├── autopilot.mjs     # End-to-end render & YouTube upload orchestrator
│       └── self-heal.mjs     # Deterministic + LLM CI failure repair & verifier
├── .github/workflows/
│   └── qab-autopilot.yml     # 6-hour scheduled + UI-dispatched cloud render pipeline
├── _brand/                   # Brand tokens, fonts, overlays, visual spec
├── _ops/                     # Streamer permissions, proposal queue & calendar state
└── shorts/                   # Generated local Short renders & exports
```

---

## Quick Start

### Cloud Studio (GitHub Actions — `$0/month`)
1. Open the hosted `docs/` web studio (**QAB Shorts Studio**), unlock with `QAB_ACCESS_KEY`, and use **Shorts** or **2D Cartoon Studio** to queue or publish directly.
2. GitHub Actions automatically scouts every 6 hours (`propose`), renders queued approvals (`publish-proposal`), and syncs status/history back to `_ops/`.

### Local CLI Verification & Demo Renders
From `automation/`:
```powershell
npm run autopilot:demo           # Render a sample Clip Short locally (no YouTube upload)
npm run autopilot:demo:cartoon   # Render a sample 2D Cartoon Short + thumbnail locally
npm run autopilot:dry            # Run full scout -> render pipeline without uploading
```
