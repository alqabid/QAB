# QAB (`@qabid1`) — 24/7 Cloud Setup on GitHub Actions (\$0/month)

Run your entire **Scout → Transcribe → Direct → Remotion Render → YouTube Upload** pipeline in the cloud on GitHub's Ubuntu runners every 6 hours—even when your Windows PC is turned off.

---

## Step 1: Create a Private GitHub Repository & Push

1. Go to **[github.com/new](https://github.com/new)** and create a **Private** repository (e.g. `qab-autopilot`).
   > **Keep it Private** so your `_ops/` logs, queue, and channel config stay private.
2. Push this workspace with one command from `c:\Users\DC\Downloads\YOUTUBE`:
   ```powershell
   .\_scripts\push-to-github.ps1 -RepoUrl "https://github.com/YOUR_USERNAME/qab-autopilot.git"
   ```
   *(The script automatically refuses to commit `automation/.env` or `automation/secrets/*.json`.)*

---

## Step 2: Authorize YouTube (`@qabid1`) Once Locally, Then Save to GitHub Secrets

GitHub cloud servers cannot click through a Google browser login popup—so you sign in **once** on your PC to generate the refresh token, then paste it into GitHub Secrets:

1. Download your Google Cloud **YouTube Data API v3** Desktop OAuth JSON (see [`SETUP_GUIDE.md`](./SETUP_GUIDE.md) Step 1) and save it as:
   `c:\Users\DC\Downloads\YOUTUBE\automation\secrets\client_secret.json`
2. Run once inside `automation\`:
   ```powershell
   npm run auth:youtube
   ```
   Sign in to **`@qabid1`**. This creates `automation\secrets\youtube-token.json`.
3. Open your GitHub repo → **Settings → Secrets and variables → Actions → New repository secret** and add:

| Secret Name | Value | Required? |
| :--- | :--- | :--- |
| `YOUTUBE_CLIENT_SECRET_JSON` | Full contents of `automation/secrets/client_secret.json` | Required for live upload |
| `YOUTUBE_TOKEN_JSON` | Full contents of `automation/secrets/youtube-token.json` | Required for live upload |
| `TWITCH_CLIENT_ID` | Twitch Developer App Client ID | Optional (for Twitch auto-scout) |
| `TWITCH_CLIENT_SECRET` | Twitch Developer App Client Secret | Optional (for Twitch auto-scout) |
| `GEMINI_API_KEY` | Gemini API key from aistudio.google.com | Optional (falls back to offline director) |

4. *(Optional)* Under **Settings → Secrets and variables → Actions → Variables tab**, you can set:
   - `YOUTUBE_PRIVACY_STATUS`: `private` *(default; switch to `public` once Google verifies your OAuth app)*
   - `MAX_POSTS_PER_RUN`: `1`
   - `ENABLE_INTRO_VO`: `true`

---

## Step 3: Approve Streamers in `_ops/streamer-permissions.csv`

Before live scouting picks up clips, open [`_ops/streamer-permissions.csv`](../_ops/streamer-permissions.csv), change verified creators from `NEEDS_VERIFICATION` to `OPEN_WITH_CREDIT` / `WRITTEN_PERMISSION` / `LICENSED_PROGRAM`, and push:

```powershell
.\_scripts\push-to-github.ps1 -RepoUrl "https://github.com/YOUR_USERNAME/qab-autopilot.git"
```

---

## Step 4: Test & Run in the Cloud

1. Open your GitHub repo → **Actions** tab → **QAB YouTube Shorts Autopilot**.
2. Click **Run workflow**:
   - Choose **`demo`** first to run a cloud smoke test (`1080×1920` Remotion + Whisper + Edge-TTS render on Ubuntu).
   - Once finished, scroll to **Artifacts** on that workflow run and download `qab-rendered-shorts-<number>` to preview the cloud-rendered `.mp4`!
   - Choose **`live`** (or let the built-in `0 */6 * * *` 6-hour schedule run automatically 24/7).

Every live post automatically commits updated `_ops/processed-clips.json` and `_ops/content-calendar.csv` back to your private repo so the cloud bot never posts the same clip twice.
