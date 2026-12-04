# Pre-Publish Compliance & Quality Gate — `{{PROJECT_ID}}`

Do **not** upload to **QAB (`@qabid1`)** until every box below is checked.

## 1. All-Clips Copyright & Permission Gate
- [ ] **Every single clip** in [`clip-log.md`](./clip-log.md) is verified in `../../_ops/streamer-permissions.csv` (none left as `NEEDS_VERIFICATION` or `DO_NOT_CLIP`).
- [ ] Visible `@streamer · PLATFORM` credit pill appears on every segment.
- [ ] Timestamped creator credits & source links included in the YouTube description.
- [ ] All background music and SFX are Content ID safe; copyrighted stream music isolated/removed where needed.

## 2. Mandatory Original Commentary & Transformation Gate
- [ ] **Original Intro, Bridging Commentary & Outro VO** recorded in `02_script-vo/` and mixed cleanly over the timeline.
- [ ] Branded chapter title cards (`#0A0A0E` + `#FFE600` + `Archivo Black`) separate segments cleanly.
- [ ] Dead air trimmed; vertical clips centered over a `25px`-blurred, `40%`-darkened backdrop (no raw black pillarbox bars).
- [ ] `QAB` corner watermark bug sits at `35%` opacity (`40px` top-left margin).

## 3. `1280 × 720` Thumbnail Gate
- [ ] `1–2` oversized expressive cutouts with `#FFE600` / `#FF2A54` rim-glow.
- [ ] Max `2–3` bold words in `Archivo Black` with thick black stroke + shadow (does not copy video title verbatim).
- [ ] Bottom-right duration pill zone (`220 × 90px`) is completely clear of text and logos.

## 4. Audio & Upload Check
- [ ] Early-30s profanity and heavy slurs censored (`_assets/sfx/05_censor-compliance/`).
- [ ] VO at `-6 to -12 dB`, music ducked to `-24 to -30 dB`, master export normalized to `-14 LUFS` / `-1.0 dBTP`.
- [ ] Chapters (`00:00 ...`) added to description and project logged in `../../_ops/content-calendar.csv`.
