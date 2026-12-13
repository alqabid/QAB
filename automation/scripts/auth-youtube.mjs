import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { spawn } from "node:child_process";
import { google } from "googleapis";
import { PATHS, tokens } from "./lib/env.mjs";
import { updateGithubActionsSecret } from "./lib/github-secrets.mjs";

const isBackup = process.argv.includes("--backup");
const targetSecretName = isBackup ? "YOUTUBE_TOKEN_JSON_BACKUP" : "YOUTUBE_TOKEN_JSON";
const targetTokenPath = isBackup
  ? path.join(PATHS.secretsDir, "youtube-token-backup.json")
  : PATHS.youtubeTokenJson;

const REDIRECT_URI = "http://localhost:3849/oauth2callback";
const SCOPES = [
  "https://www.googleapis.com/auth/youtube.upload",
  "https://www.googleapis.com/auth/youtube.readonly",
  "https://www.googleapis.com/auth/youtube.force-ssl",
  "https://www.googleapis.com/auth/yt-analytics.readonly",
];

function openBrowser(url) {
  if (process.platform === "win32") {
    const safeUrl = String(url || "").replace(/'/g, "''");
    spawn(
      "powershell.exe",
      ["-NoProfile", "-Command", `Start-Process '${safeUrl}'`],
      { detached: true, stdio: "ignore", windowsHide: true }
    ).unref();
  }
}

if (!fs.existsSync(PATHS.clientSecretJson)) {
  console.error("");
  console.error("[AUTH] Missing Google OAuth file:");
  console.error(`       ${PATHS.clientSecretJson}`);
  console.error("");
  console.error("Follow automation/SETUP_GUIDE.md Step 1 to download your OAuth Desktop/Web client JSON");
  console.error("and save it as automation/secrets/client_secret.json, then run: npm run auth:youtube");
  process.exit(1);
}

const raw = JSON.parse(fs.readFileSync(PATHS.clientSecretJson, "utf8"));
const creds = raw.installed || raw.web;
if (!creds?.client_id || !creds?.client_secret) {
  throw new Error("Invalid client_secret.json format (expected .installed or .web credentials).");
}

const oauth2Client = new google.auth.OAuth2(
  creds.client_id,
  creds.client_secret,
  REDIRECT_URI
);

const authUrl = oauth2Client.generateAuthUrl({
  access_type: "offline",
  prompt: "consent",
  scope: SCOPES,
});

const server = http.createServer(async (req, res) => {
  try {
    if (!req.url?.startsWith("/oauth2callback")) {
      res.writeHead(404);
      res.end("Not found");
      return;
    }
    const urlObj = new URL(req.url, "http://localhost:3849");
    const code = urlObj.searchParams.get("code");
    const errParam = urlObj.searchParams.get("error");
    if (errParam) {
      res.writeHead(400, { "Content-Type": "text/plain" });
      res.end(`Authorization failed: ${errParam}`);
      return;
    }
    if (!code) {
      res.writeHead(400, { "Content-Type": "text/html" });
      res.end(
        `<h2>Waiting for Google Authorization</h2><p>Missing <code>?code=...</code> parameter. Please complete sign-in via the terminal authorization URL.</p>`
      );
      return;
    }

    const { tokens: oauthTokens } = await oauth2Client.getToken(code);
    oauth2Client.setCredentials(oauthTokens);
    fs.mkdirSync(path.dirname(targetTokenPath), { recursive: true });
    fs.writeFileSync(targetTokenPath, JSON.stringify(oauthTokens, null, 2), "utf8");

    const yt = google.youtube({ version: "v3", auth: oauth2Client });
    const me = await yt.channels.list({ part: ["snippet"], mine: true });
    const ch = me.data.items?.[0];

    res.writeHead(200, { "Content-Type": "text/html" });
    res.end(
      `<h2>YouTube Connected for ${ch?.snippet?.title || "Channel"}!</h2><p>You can close this tab and return to your terminal.</p>`
    );

    console.log("");
    console.log(`[AUTH] Saved YouTube OAuth token to ${targetTokenPath}`);
    if (ch) {
      console.log(`[AUTH] Signed in as: ${ch.snippet?.title} (${ch.id})`);
      if (ch.id !== tokens.channel.channelId) {
        console.warn(
          `[AUTH] WARNING: Signed-in channel (${ch.id}) differs from configured QAB channel (${tokens.channel.channelId}).`
        );
      }
    }
    const syncRes = updateGithubActionsSecret(targetSecretName, JSON.stringify(oauthTokens), {
      allowLocalGhAuth: true,
    });
    if (syncRes.ok) {
      console.log(`[AUTH] Auto-synced ${targetSecretName} to GitHub Actions Secrets (${syncRes.method}).`);
    } else {
      console.log(`[AUTH] Local token saved. GitHub Secret ${targetSecretName} not auto-synced: ${syncRes.reason}`);
    }
    server.close();
    process.exit(0);
  } catch (err) {
    console.error("[AUTH] Error exchanging OAuth code:", err);
    res.writeHead(500);
    res.end("OAuth error");
    server.close();
    process.exit(1);
  }
});

server.listen(3849, () => {
  console.log("");
  console.log(
    `[AUTH] Opening browser to authorize ${isBackup ? "backup token for " : ""}QAB (@qabid1) YouTube uploads...`
  );
  console.log(`[AUTH] If browser does not open, visit:\n${authUrl}`);
  openBrowser(authUrl);
});
