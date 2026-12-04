# Pre-Publish Compliance & Quality Gate — `{{PROJECT_ID}}`

Do **not** upload to **QAB (`@qabid1`)** until every box below is checked.

## 1. Copyright & Permission Gate
- [ ] Streamer checked in `../../_ops/streamer-permissions.csv` and status is **not** `NEEDS_VERIFICATION` or `DO_NOT_CLIP`.
- [ ] Source URL, timestamps, and permission reference logged in [`clip-log.md`](./clip-log.md).
- [ ] Visible `@streamer · PLATFORM` credit pill placed inside the safe zone + creator credited in YouTube description.
- [ ] No uncleared third-party copyrighted music in clip audio (isolated/muted or replaced with royalty-free track).

## 2. Reused-Content & Transformative Value Gate
- [ ] **First 1–2s Hook:** Immediate cold-open reaction or branded Hook Banner stops the scroll.
- [ ] **Editorial Transformation:** Dead air trimmed (`> 0.4s`), visual beat change every `1.5–3.0s`, reaction punch-in zooms (`115–130%`), and intentional SFX hits applied.
- [ ] **Context Framing:** Viewer understands *what* is happening without needing the full stream (context banner / reaction callout / optional `2–5s` VO hook for drama/story clips).

## 3. Brand, Typography & Safe-Zone Gate
- [ ] Dynamic captions use `Montserrat Black (900)` ALL CAPS, `1–3` words/beat, White `#FFFFFF` + Volt `#FFE600` active + Crimson `#FF2A54` punchline, thick black stroke + shadow.
- [ ] Captions sit inside `Y: 1220–1380px` (clear of bottom `480px` and right `170px` UI danger zones).
- [ ] `QAB` corner watermark bug sits top-left at `35%` opacity.
- [ ] **`shorts-safe-zone-1080x1920.svg` guide track is MUTED / HIDDEN before final export!**

## 4. Audio & Upload Check
- [ ] Heavy profanity/slurs censored with clean bleep or SFX (`_assets/sfx/05_censor-compliance/`).
- [ ] Export normalized around `-14 LUFS` / `-1.0 dBTP` (`1080 × 1920`, `60fps` or source fps, `.mp4`).
- [ ] Peak-reaction frame with Hook Banner selected as Shorts cover on upload.
- [ ] Logged in `../../_ops/content-calendar.csv`.
