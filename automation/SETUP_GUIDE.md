# QAB (`@qabid1`) — 3-Step Zero-Touch Autopilot Setup Guide

Everything inside `automation/` is already built and ready to render branded `1080×1920` Shorts using your extracted fonts in `_assets/fonts/`. Complete these **3 one-time steps** so the bot can scout clips and post directly to your YouTube channel (`UCWVxI-LIeNeIWPazXoRJYdA`).

---

## Step 1: Connect Your YouTube Channel (`@qabid1`) — 5 Minutes

YouTube only lets automated tools upload videos via an official **Google Cloud OAuth 2.0** key. You only set this up **once**:

1. Go to **[Google Cloud Console](https://console.cloud.google.com/)** and create (or select) a project, e.g., `QAB-Autopilot`.
2. Open **APIs & Services → Library**, search for **YouTube Data API v3**, and click **Enable**.
3. Open **APIs & Services → OAuth consent screen**:
   - Choose **External** → click **Create**.
   - App name: `QAB Autopilot` · add your email as support/developer contact.
   - Under **Test users**, add the Google account that owns **`@qabid1`**.
4. Open **APIs & Services → Credentials → Create Credentials → OAuth client ID**:
   - Application type: **Desktop app** (name: `QAB Desktop Uploader`).
   - Click **Download JSON** and save it as:
     `c:\Users\DC\Downloads\YOUTUBE\automation\secrets\client_secret.json`
5. Run the one-time login command inside `automation/`:
   ```powershell
   cd c:\Users\DC\Downloads\YOUTUBE\automation
   npm run auth:youtube
   ```
   Sign in to your **`@qabid1`** YouTube account in the browser window that opens. It saves a refresh token automatically at `automation\secrets\youtube-token.json`.

> **Important Google Rule (`private` vs `public`):**
> Google restricts newly created *unverified* YouTube Data API projects to uploading videos as **`private`**.
> `automation\.env` defaults to `YOUTUBE_PRIVACY_STATUS=private` so your uploads succeed immediately without errors. Once you complete Google's free OAuth App Verification (or test in private), change `YOUTUBE_PRIVACY_STATUS=public` in `automation\.env`.

---

## Step 2: Optional API Keys (`automation\.env`)

Open `c:\Users\DC\Downloads\YOUTUBE\automation\.env`:

- **Twitch Auto-Scouting (Optional, Free):**
  If you want the scout to automatically grab top 48h Twitch clips for Kai Cenat, Duke Dennis, Ray, Rakai, etc.:
  1. Create an app at **[dev.twitch.tv/console](https://dev.twitch.tv/console)** (Redirect URL: `http://localhost`).
  2. Paste `TWITCH_CLIENT_ID` and `TWITCH_CLIENT_SECRET` into `automation\.env`.
  *(YouTube Shorts scouting via `yt-dlp` works with **zero** extra keys!)*
- **Gemini AI Hook & Title Writer (Optional):**
  Add `GEMINI_API_KEY` from **[aistudio.google.com](https://aistudio.google.com/)** if you want AI-written hooks, titles, and punchline highlights. If left blank, the offline local director handles it automatically.

---

## Step 3: Approve Streamers & Turn On Autopilot

1. **Clear Streamer Permissions (`_ops/streamer-permissions.csv`):**
   Every streamer starts as `NEEDS_VERIFICATION` for copyright safety.
   For any streamer whose clip policy you've confirmed, change `Policy_Status` to:
   - `OPEN_WITH_CREDIT` (or `WRITTEN_PERMISSION` / `LICENSED_PROGRAM`)
   - Add the policy link in `Permission_Proof_URL`.

2. **Test Safely First (No Upload):**
   ```powershell
   .\_scripts\run-autopilot.ps1 -Demo      # Synthesizes & renders a branded test Short
   .\_scripts\run-autopilot.ps1 -DryRun    # Scouts & renders a real Short without uploading
   ```

3. **Run Live or Turn On Full Auto-Schedule:**
   ```powershell
   .\_scripts\run-autopilot.ps1            # Runs 1 full scout -> render -> upload cycle
   .\_scripts\install-autopilot-schedule.ps1 -IntervalHours 6   # Runs automatically every 6h
   ```

*(You can also drop any clip URL into `_queue/jobs.json` or drop `.mp4` files named `<streamer>__<slug>.mp4` into `_queue/inbox/`.)*
