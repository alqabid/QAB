# QAB (`@qabid1`) — Production & Compliance SOP

A repeatable 6-stage pipeline from finding viral livestream moments to publishing compliant, high-retention **YouTube Shorts (`9:16`, Primary)** and **Commentary Compilations (`16:9`, Secondary)**.

---

## Stage 1: Trend Scouting (Twitch, Kick, YouTube)
Look for clips with an **instant emotional spike or curiosity payoff in < 2 seconds**:
- Funny misunderstandings, unexpected reactions, chaotic IRL interactions, heated arguments, clutch/fail gaming moments, chat-bait moments.
- **Target Roster:** Kai Cenat, IShowSpeed, Duke Dennis, Ray, Rakai, Tota, N3on (Nick), Tylil, Shank, Adin Ross, and emerging viral streamers.
- **Clip Selection Filter:**
  - Does the payoff happen within **15–45 seconds** for a Short?
  - Is the streamer's facecam clear and unblocked for `9:16` cropping?
  - Does it avoid third-party copyrighted music blasting over the dialogue (or can CapCut vocal isolation / music replacement keep it clean)?

---

## Stage 2: Copyright & Permission Check (Hard Gate)
**Never download, edit, or publish a clip until its creator status is checked in [`streamer-permissions.csv`](./streamer-permissions.csv).**

1. Look up the streamer in [`streamer-permissions.csv`](./streamer-permissions.csv).
2. If `Policy_Status` is `NEEDS_VERIFICATION`, check the streamer's official clip policy:
   - Official Twitch/Kick/YouTube "About" panels, Discord clip channels, Twitter/X announcements, or creator clip-licensing programs.
   - Update `Policy_Status` to one of:
     - `OPEN_WITH_CREDIT` (publicly permitted with attribution)
     - `WRITTEN_PERMISSION` (DM/email/creator-program clearance saved)
     - `LICENSED_PROGRAM` (revenue-share or official clipping program)
     - `RESTRICTED` (strict conditions—read notes before touching)
     - `DO_NOT_CLIP` (DMCA risk—skip immediately)
   - Paste the `Permission_Proof_URL` and update `Last_Checked`.
3. **Zero-Guesswork Rule:** Never assume a streamer allows re-uploads just because other channels post them.

---

## Stage 3: Project Scaffolding
Run the workspace scaffolder from the root folder (`c:\Users\DC\Downloads\YOUTUBE`):

- **For a 9:16 Short:**
  ```powershell
  .\_scripts\new-project.ps1 -Type short -Streamer "kai-cenat" -Slug "chair-rage"
  ```
- **For a 16:9 Compilation:**
  ```powershell
  .\_scripts\new-project.ps1 -Type compilation -Slug "wildest-week-in-streaming"
  ```

Fill out the generated `clip-log.md` immediately (source VOD/clip URL, timestamps, permission proof, and planned hook).

---

## Stage 4: CapCut Edit Workflow

### A. YouTube Shorts (`1080 × 1920`, `9:16`)
1. Drop [`_brand/overlays/shorts-safe-zone-1080x1920.svg`](../_brand/overlays/shorts-safe-zone-1080x1920.svg) onto the **top video track** (disable/mute before export).
2. Choose **Template A (Gaming/Desktop Split: 42% cam / 58% action + Volt `#FFE600` divider)** or **Template B (IRL Full-Cam Dynamic)**.
3. **Build the First 1–2s Hook:** Cold-open peak tease or [`hook-banner-1080.svg`](../_brand/overlays/hook-banner-1080.svg) + immediate audio/zoom.
4. **Pacing & Cuts:** Trim dead air > `0.4s`; hit a visual beat change every `1.5–3.0s` (`115–130%` reaction zooms, subtle `4–8px` shake on screams/fails).
5. **Dynamic Captions:** `Montserrat Black 900`, ALL CAPS, **1–3 words/beat**, `#FFFFFF` base, `#FFE600` active word, `#FF2A54` punchline word, thick `#000000` stroke + shadow inside `Y: 1220–1380px`.
6. **Branding & Credit:** Add [`corner-watermark-bug.svg`](../_brand/overlays/corner-watermark-bug.svg) (`35%` opacity top-left) and [`streamer-credit-pill.svg`](../_brand/overlays/streamer-credit-pill.svg) (`@streamer · PLATFORM`).
7. **Transformative Layer:** Add context setup text, visual reaction callouts, SFX from `_assets/sfx/`, and (for drama/story/context clips) a quick `2–5s` original voiceover hook.
8. **Audio & Censoring:** Bleep heavy profanity/slurs; normalize master export to **`-14 LUFS` / `-1.0 dBTP`**.

### B. Long-Form Compilations (`1920 × 1080`, `16:9`)
1. Write a thematic intro, per-clip transition commentary, and outro inside `02_script-vo/` before assembling the full timeline.
2. **Mandatory Original Commentary:** Every compilation must feature original voiceover storytelling/analysis explaining context, stakes, and reactions—never a bare back-to-back clip dump.
3. Add chapter cards (`#0A0A0E` + `#FFE600` + `Archivo Black`), per-clip `@streamer · PLATFORM` credit pills, and `1280 × 720` thumbnail (1–2 rim-glow cutouts, max 3 words, clear of bottom-right `220 × 90px` duration pill).

---

## Stage 5: Pre-Publish Compliance Gate
Before uploading to `@qabid1`:
1. Complete every checkbox in the project folder's **`pre-publish-checklist.md`**.
2. Confirm the safe-zone guide track is **hidden/muted** in the final exported `.mp4`.
3. Double-check YouTube's **Reused Content** checklist:
   - Would a reviewer immediately see **original commentary, narrative framing, custom editing, and visual transformation**?
   - Are all creators visibly credited on-screen and in the video description?

---

## Stage 6: Publish & 24-Hour Review
1. Upload to YouTube (`@qabid1`), pick the peak-reaction Shorts cover frame (with Hook Banner visible), and add clear `@streamer` credits in the description.
2. Log the publish date, URL, and **24-hour performance** (`Viewed_Pct` / Swipe-vs-Stay for Shorts, `Avg_View_Duration`) inside [`content-calendar.csv`](./content-calendar.csv) so you double down on hooks and streamers that hold retention.
