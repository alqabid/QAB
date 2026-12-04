# QAB (`@qabid1`) — Brand Design System & Production Bible

> **Channel:** `QAB` (`@qabid1`) · **Channel ID:** `UCWVxI-LIeNeIWPazXoRJYdA` · [youtube.com/@qabid1](https://www.youtube.com/@qabid1)
> **Primary Format:** YouTube Shorts (`9:16`) · **Secondary Format:** Long-Form Commentary Compilations (`16:9`)
> **Primary Editor:** CapCut · **Visual Preview:** [`brand-preview.html`](./brand-preview.html)

---

## 1. Channel Identity & Positioning

- **What this brand is:** A faceless, high-voltage streamer entertainment media brand capturing the funniest, wildest, and most unexpected moments across **Twitch, Kick, and YouTube** (covering creators like Kai Cenat, IShowSpeed, Duke Dennis, Ray, Rakai, Tota, N3on, Tylil, Shank, Adin Ross, and rising viral streamers).
- **Brand Personality:** Fast, sharp, street-broadcast energy. Never cluttered meme-slop, never sterile corporate tech. Every frame looks curated like a real digital entertainment network.
- **Platform Neutrality Rule:** Because we cover Twitch (purple), Kick (green), and YouTube (red), the channel's own identity does **not** belong to any single platform color. Platform colors appear *only* as tiny indicator dots inside `@streamer · PLATFORM` credit pills.
- **Rebranding / Placeholder Architecture:** Currently configured as **`QAB`** (`@qabid1`). If you rename the channel later, update `brand.displayName` in [`tokens.json`](./tokens.json), `--brand-name` in [`tokens.css`](./tokens.css), and the text node inside the 3 branded SVG overlays in [`_brand/overlays/`](./overlays/README.md).

---

## 2. Color System & Usage Ratios

| Role | Name | Hex | Usage Rule |
| :--- | :--- | :--- | :--- |
| **Canvas / Shadows** | Obsidian | `#0A0A0E` | Primary dark background, card fills, vignette backdrops |
| **Elevated Cards** | Charcoal | `#14141C` | Hook banner body, credit pills, thumbnail backing |
| **Surface / Borders** | Elevated / Border | `#1D1D29` / `#2B2B3D` | Subtle strokes, panel dividers, UI containers |
| **Primary Pop** | **Hyper Volt Yellow** | `#FFE600` | Active caption word, split-screen divider, primary thumbnail rim-glow, hook accent stripe |
| **Alert / Reaction** | **Hot Crimson** | `#FF2A54` | Punchline / yelling caption words, shock/fail badges, secondary thumbnail rim-glow |
| **Core Text** | Pure White | `#FFFFFF` | Unhighlighted caption words, main headlines |
| **Metadata** | Muted Gray | `#A1A1B5` | Secondary subtitles, timestamps, subtle labels |

### Color Balance Rule (70 / 20 / 10)
- **70% Dark & Clip Footage:** Keep graphics grounded in `#0A0A0E` / `#14141C` so the streamer's facecam and action stay the hero.
- **20% Crisp White:** High-legibility `Archivo Black` and `Montserrat Black` typography.
- **10% High-Voltage Accents:** Reserve `#FFE600` (Volt) and `#FF2A54` (Crimson) strictly for focal emphasis—if everything glows yellow/red, nothing pops.

### Attribution-Only Platform Dots
- **Twitch:** `#9146FF` · **Kick:** `#53FC18` · **YouTube:** `#FF0033` (used exclusively as an `8–12px` status dot next to `@streamer · PLATFORM`).

---

## 3. Typography & Exact CapCut Caption Spec

All three fonts are free, commercial-safe Google Fonts that install directly on Windows for CapCut:

| Role | Font & Weight | Case | Usage |
| :--- | :--- | :--- | :--- |
| **Display / Hooks / Thumbnails** | `Archivo Black` (Regular 400 — heavy display) | `ALL CAPS` | 1–2s Hook Banners, `16:9` Thumbnail titles (max 3 words), chapter cards |
| **Dynamic Shorts Captions** | `Montserrat` (**Black 900**) | `ALL CAPS` | Spoken dialogue captions on every Short |
| **Metadata / Credit Pills** | `JetBrains Mono` (**Bold 700**) | `ALL CAPS` | `@streamer · PLATFORM` badges, `CLIP` / `LIVE` tags, timestamps |

### CapCut Shorts Caption Formula
- **Chunk Size:** **1–3 words per beat** (fast, punchy, syncs to cadence—never full multi-line paragraphs).
- **Color Coding:**
  - Normal spoken words: `#FFFFFF` (Pure White)
  - Active / emphasized word: `#FFE600` (Hyper Volt Yellow)
  - Punchline, scream, rage, or fail word: `#FF2A54` (Hot Crimson)
- **Readability Armor (Mandatory):**
  - **Stroke:** `#000000` (Pure Black), thick (`~12–16%` in CapCut / `8px` at `1080p` scale)
  - **Shadow:** `#000000` at `90%` opacity, tight downward offset (`0, 6px`), low blur (`0–4px`) so letters stay razor-sharp over bright gameplay or white shirts.
- **Position:** Centered horizontally inside the lower-middle safe band (`Y: 1220–1380px` on a `1080×1920` canvas). Never drop captions below `Y: 1440px` where YouTube's title and description sit.

---

## 4. Framing & Safe Zones (`9:16` & `16:9`)

### YouTube Shorts (`1080 × 1920`, `9:16`)
Always drop [`shorts-safe-zone-1080x1920.svg`](./overlays/shorts-safe-zone-1080x1920.svg) onto your top CapCut track while framing, then **mute/hide the guide track before exporting**.
- **Top Danger Zone (`0–180px`):** Avoid placing text (covered by search/status UI).
- **Bottom Danger Zone (`1440–1920px`):** Avoid placing captions/credits (covered by channel handle, video title, audio pill).
- **Right Rail Danger Zone (`910–1080px`):** Avoid placing corner bugs or badges (covered by Like, Dislike, Comment, Share, Remix buttons).
- **Hook Banner Zone (`Y: 220–380px`):** Upper-center focal pocket for your 1–2s hook card.
- **Caption Safe Band (`Y: 1220–1380px`):** Above the bottom UI, below the subject's chin/face.

#### Adaptive 2-Template Framing System
1. **Template A — Gaming / Desktop Split (`1080×1920`)**:
   - **Top (`42%`, `Y: 0–806px`):** Cropped close on the streamer's facecam (faces and eyes large and readable).
   - **Divider (`8px` at `Y: 806px`):** [`split-screen-divider-1080.svg`](./overlays/split-screen-divider-1080.svg) in Volt Yellow `#FFE600`.
   - **Bottom (`58%`, `Y: 814–1920px`):** Gameplay, chat, or desktop screen action centered cleanly.
2. **Template B — IRL / Full-Cam Dynamic (`1080×1920`)**:
   - Full-bleed `9:16` crop tracking the speaker/action with dynamic keyframe panning and reaction zooms.
   - Pair with a `1.0–2.0s` top Hook Banner (`Y: 220–380px`) and `Y: 1220–1380px` captions.

### Long-Form Compilations (`1920 × 1080`, `16:9`)
- Preserve native `16:9` aspect ratio whenever clips are widescreen; if inserting a vertical/IRL phone clip, center it over a `25px`-blurred, `40%`-darkened copy of the clip rather than harsh black bars.
- Place your original commentary chapter cards (`#0A0A0E` + `#FFE600` accent bar + `Archivo Black` title) cleanly between segments.

---

## 5. Hook Formulas & Controlled High-Energy Editing

### The First 1–2 Seconds (Non-Negotiable Hook)
Viewers decide in **< 1.5 seconds**. Never start a Short with silent setup or slow walking:
1. **Cold-Open Reaction Tease:** Start on the loudest 0.8s peak reaction, cut with a whoosh/impact, then rewind/setup the context.
2. **Curiosity Gap Hook Banner (`1.0–2.0s`):** Bold `Archivo Black` top pill (`"HE REGRETTED THIS INSTANTLY"`, `"NOBODY EXPECTED THIS CALL"`).
3. **Instant Audio + Zoom:** Immediate first-frame dialogue or SFX + `115%` pop-in so the feed scroll stops dead.

### Controlled High-Energy Viral Pacing
- **Visual Beat Cadence:** Something visually changes every **1.5–3.0 seconds** (angle punch-in, split-screen swap, caption color flip, reaction cutout, or camera cut).
- **Dead-Air Removal:** Trim breaths, loading screens, and pauses > `0.4s` unless a brief `0.5–0.8s` deadpan silence *is* the comedic beat.
- **Punch-In Zooms:** `115%–130%` snap-zoom (or fast `0.15s` ease-out) on punchlines and shock faces.
- **Impact Shake:** Subtle `4–8px` camera shake (`0.2–0.35s`) reserved strictly for screams, desk slams, or sudden fails—never nonstop.
- **Curated SFX Restraint:** Use our 20-sound core pack (see [`_assets/sfx/README.md`](../_assets/sfx/README.md)) selectively on transitions and punchlines. Do not stack 4 meme sounds per sentence.

---

## 6. Audio Mixing & Censor Standards

- **Export Loudness Target:** **`-14 LUFS`** integrated, **`-1.0 dBTP`** max true peak (prevents YouTube normalization clipping and loud jump-scares).
- **Track Balance:**
  - **Streamer Dialogue / Original VO:** `-6 dB to -12 dB` (always loudest & clearest)
  - **SFX Hits / Whooshes:** `-8 dB to -14 dB` (crisp, never masks speech)
  - **Music Bed (Optional):** `-24 dB to -30 dB` (subtle tension/energy; duck under speech; cut completely right before a comedic deadpan line)
- **Profanity & Monetization Safety:** Keep a clean **1kHz Censor Bleep** (or comedic SFX replacement) ready in `_assets/sfx/` to mask heavy slurs or early-30s profanity in Shorts/compilations so ads stay green.

---

## 7. Thumbnail & Cover Frame Standards

### `16:9` Compilation Thumbnails (`1280 × 720`)
1. **Backdrop:** Darkened, slightly blurred (`40–60%` brightness) peak moment from the stream.
2. **Subjects:** **1–2 oversized expressive cutouts** (wide eyes, shock, yelling, laughing) filling `45–60%` of frame height.
3. **Rim-Glow:** Crisp `6–10px` outer/edge glow in **Hyper Volt Yellow (`#FFE600`)** on the hero subject and **Hot Crimson (`#FF2A54`)** on a rival/second subject.
4. **Text:** **Max 2–3 words** in `Archivo Black` ALL CAPS, `#FFFFFF` or `#FFE600`, thick black stroke + hard drop shadow. Never repeat the video title verbatim—complement it.
5. **Corner Safety:** Place the `QAB` corner badge top-left or top-right. **Never** place text or logos in the bottom-right `220 × 90px` YouTube duration pill zone.

### `9:16` Shorts Cover Frames (`1080 × 1920`)
- When selecting the Short's cover frame on upload, pick the **peak expressive facial frame** while the **Hook Banner** is visible in the upper-center safe pocket (`Y: 220–380px`).

---

## 8. On-Video Brand Footprint (Clean Media Network Rule)

Keep every video unmistakably **QAB** without looking spammy or obstructing the clip:
1. **Corner Watermark Bug (`35%` opacity):** Place [`corner-watermark-bug.svg`](./overlays/corner-watermark-bug.svg) top-left (`X: 60px, Y: 190px` in Shorts; `40px` margin in `16:9`). Never center-watermark or use high-opacity logos.
2. **Branded Hook Banner (`1.0–2.0s`):** Consistent Charcoal `#14141C` + Volt `#FFE600` left-bar headline pill for context hooks.
3. **Streamer Credit Badge (`@streamer · PLATFORM`):** Place [`streamer-credit-pill.svg`](./overlays/streamer-credit-pill.svg) in the top-left below the watermark or bottom-left just above the caption safe zone (`Y: 1140px`). Always credit the original creator visibly.

---

## 9. Transformative Value & Reused-Content Compliance

YouTube's reused-content policy requires meaningful creative transformation—never raw re-uploads:

| Requirement | Shorts (`9:16`) | Compilations (`16:9`) |
| :--- | :--- | :--- |
| **Permission Logged** | **Mandatory** in [`_ops/streamer-permissions.csv`](../_ops/streamer-permissions.csv) | **Mandatory** for *every* clip in the timeline |
| **Editorial Transformation** | **Mandatory:** 1–2s hook banner, dead-air pacing cuts, 9:16 reframing/split-screen, custom animated captions, reaction zooms & SFX | **Mandatory:** Multi-clip thematic narrative, paced cuts, chapter graphics, visual callouts & SFX |
| **Original Voiceover** | **Recommended** for drama/story/context hooks; optional when raw comedic timing hits harder | **MANDATORY:** Original intro, bridging commentary explaining context/reactions between clips, and outro |
| **Attribution** | Visible `@streamer · PLATFORM` pill + description link/credit | Visible per-clip credit pill + timestamped credits in description |
