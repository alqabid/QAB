# QAB (`@qabid1`) — Open-Source Shorts & AI Storyboard Studio

Channel: **QAB** · Handle: `@qabid1` · Channel ID: `UCWVxI-LIeNeIWPazXoRJYdA` · [youtube.com/@qabid1](https://www.youtube.com/@qabid1)

A `$0/month` automated **YouTube Shorts**, **2D Cartoon Studio**, and **Script-to-Storyboard AI Studio** built on Remotion, `@remotion/transitions`, Hugging Face FLUX / EchoMimic, Whisper.cpp, Kokoro-82M / Edge TTS, `rembg`, Rhubarb Lip Sync, and GitHub Actions.

---

## Core Modes

### 1. Live Shorts (`Shorts`)
- **Auto Mix**, **Clip**, **Comparison**, **News**, and **Ranking** (`#3 → #1`) from either **Scout a Streamer** or **Paste YouTube Link** (`1 Best Clip` or `1 Link → Top 3 Viral Clips` via Most-Replayed heatmap + energy scoring).
- Auto face-tracking (`MediaPipe` + `OpenCV`), Kokoro-82M / Edge neural voiceover intro, dynamic captions, seamless loop option, and beat-synced comedy SFX.

### 2. 2D Cartoon Studio (`Cartoon`)
- Turns any YouTube link or streamer clip into a **9:16 2D cartoon Short** using original clip audio + 9-phoneme Rhubarb lip-sync.
- Generates **real illustrated cartoon backgrounds and transparent character cutouts at `$0` cost** via a multi-provider Hugging Face FLUX.1-schnell + Cloudflare FLUX + `rembg` pipeline (with clean animated 2D vector rigs as instant fallback and AnimeGANv3 ONNX painted backdrops).
- Supports recurring **Custom Characters** saved in `_queue/characters.json`.

### 3. Script & Storyboard Studio (`Storyboard`)
- Interactive **AI Script & Storyboard Chat** (`POST /api/storyboard`) powered by free LLMs (`HF_TOKEN` Qwen 2.5 / Llama 3.3, `GROQ_API_KEY`, `OPENROUTER_API_KEY`, `GEMINI_API_KEY`, or built-in script parser).
- Manage **My Characters** (name, visual AI prompt, neural voice, optional reference image URL).
- Edit every scene's speaker, dialogue, visual prompt, emotion, camera motion (`zoom-in`, `zoom-out`, `pan-left`, `pan-right`, `dramatic-push`, `bounce-talk`), `@remotion/transitions` cut (`slide`, `wipe`, `clock-wipe`, `fade`, `flip`), and SFX, then render & publish via GitHub Actions (`render-storyboard`).

---

## Optional Free API Keys (GitHub Secrets & Vercel Env)
- `HF_TOKEN`: Free Hugging Face token for FLUX.1-schnell image generation, Qwen 2.5 72B / Llama 3.3 script chat, and EchoMimic Gradio portrait animation.
- `GROQ_API_KEY` / `OPENROUTER_API_KEY` / `GEMINI_API_KEY`: Free-tier text/storyboard generation.
- `CF_ACCOUNT_ID` + `CF_API_TOKEN`: Optional Cloudflare Workers AI FLUX.1-schnell (`10,000` free neurons/day).

---

## Local Verification Commands (from `automation/`)
```powershell
npm run autopilot:demo           # Render sample Live Short locally
npm run autopilot:demo:cartoon   # Render sample 2D Cartoon Short locally
npm run storyboard:demo          # Render multi-scene @remotion/transitions Storyboard Short
```
