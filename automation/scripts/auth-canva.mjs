import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import { spawn } from "node:child_process";
import { PATHS } from "./lib/env.mjs";

const REDIRECT_URI = "http://127.0.0.1:3850/oauth2callback";
const SCOPES = [
  "asset:read",
  "asset:write",
  "brandtemplate:meta:read",
  "brandtemplate:content:read",
  "design:content:read",
  "design:content:write",
  "design:meta:read",
].join(" ");

function openBrowser(url) {
  if (process.platform === "win32") {
    spawn("cmd", ["/c", "start", "", url], { detached: true, stdio: "ignore" }).unref();
  }
}

const clientId = process.env.CANVA_CLIENT_ID?.trim();
const clientSecret = process.env.CANVA_CLIENT_SECRET?.trim();

if (!clientId || !clientSecret) {
  console.error("");
  console.error("[CANVA AUTH] Missing CANVA_CLIENT_ID or CANVA_CLIENT_SECRET.");
  console.error("Add both to automation/.env and configure redirect URI:");
  console.error(`  ${REDIRECT_URI}`);
  console.error("See automation/CANVA_SETUP.md for details.");
  process.exit(1);
}

const codeVerifier = crypto.randomBytes(96).toString("base64url");
const codeChallenge = crypto.createHash("sha256").update(codeVerifier).digest("base64url");
const expectedState = crypto.randomBytes(24).toString("base64url");

const authUrlObj = new URL("https://www.canva.com/api/oauth/authorize");
authUrlObj.searchParams.set("code_challenge", codeChallenge);
authUrlObj.searchParams.set("code_challenge_method", "S256");
authUrlObj.searchParams.set("scope", SCOPES);
authUrlObj.searchParams.set("response_type", "code");
authUrlObj.searchParams.set("client_id", clientId);
authUrlObj.searchParams.set("state", expectedState);
authUrlObj.searchParams.set("redirect_uri", REDIRECT_URI);
const authUrl = authUrlObj.toString();

const server = http.createServer(async (req, res) => {
  try {
    if (!req.url?.startsWith("/oauth2callback")) {
      res.writeHead(404);
      res.end("Not found");
      return;
    }

    const urlObj = new URL(req.url, "http://127.0.0.1:3850");
    const code = urlObj.searchParams.get("code");
    const state = urlObj.searchParams.get("state");
    const errParam = urlObj.searchParams.get("error");

    if (errParam) {
      const errDesc = urlObj.searchParams.get("error_description") || errParam;
      res.writeHead(400, { "Content-Type": "text/plain" });
      res.end(`Canva authorization failed: ${errDesc}`);
      server.close();
      process.exit(1);
    }

    if (!code || state !== expectedState) {
      res.writeHead(400, { "Content-Type": "text/plain" });
      res.end("Invalid OAuth state or missing authorization code.");
      server.close();
      process.exit(1);
    }

    const basic = Buffer.from(`${clientId}:${clientSecret}`).toString("base64");
    const tokenRes = await fetch("https://api.canva.com/rest/v1/oauth/token", {
      method: "POST",
      headers: {
        Authorization: `Basic ${basic}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code_verifier: codeVerifier,
        code,
        redirect_uri: REDIRECT_URI,
      }),
    });

    const tokenJson = await tokenRes.json().catch(() => ({}));
    if (!tokenRes.ok || !tokenJson.access_token) {
      throw new Error(
        `Token exchange failed (${tokenRes.status}): ${tokenJson.error_description || tokenJson.error || "unknown error"}`
      );
    }

    const stored = {
      access_token: tokenJson.access_token,
      refresh_token: tokenJson.refresh_token,
      token_type: tokenJson.token_type || "Bearer",
      scope: tokenJson.scope || SCOPES,
      expires_in: tokenJson.expires_in,
      expires_at: Date.now() + Number(tokenJson.expires_in || 14400) * 1000,
      updated_at: new Date().toISOString(),
    };

    fs.mkdirSync(PATHS.secretsDir, { recursive: true });
    fs.writeFileSync(PATHS.canvaTokenJson, JSON.stringify(stored, null, 2), "utf8");

    let templatesSummary = [];
    try {
      const btRes = await fetch("https://api.canva.com/rest/v1/brand-templates?limit=10", {
        headers: { Authorization: `Bearer ${stored.access_token}` },
      });
      if (btRes.ok) {
        const btJson = await btRes.json();
        templatesSummary = btJson?.items || [];
      }
    } catch {
      // Non-fatal; Enterprise/Brand Template scope may not be active yet
    }

    res.writeHead(200, { "Content-Type": "text/html" });
    res.end(
      `<h2>Canva Connected for QAB!</h2><p>Saved OAuth token locally. Accessible Brand Templates: ${templatesSummary.length}. You can close this tab.</p>`
    );

    console.log("");
    console.log(`[CANVA AUTH] Saved Canva OAuth token to ${PATHS.canvaTokenJson}`);
    console.log(`[CANVA AUTH] Accessible Brand Templates: ${templatesSummary.length}`);
    for (const item of templatesSummary) {
      console.log(`  - ${item.id} | ${item.title || "Untitled"}`);
    }

    server.close();
    process.exit(0);
  } catch (err) {
    console.error("[CANVA AUTH] Error exchanging OAuth code:", err?.message || err);
    res.writeHead(500);
    res.end("Canva OAuth error");
    server.close();
    process.exit(1);
  }
});

server.listen(3850, "127.0.0.1", () => {
  console.log("");
  console.log("[CANVA AUTH] Opening browser to authorize QAB Canva Connect integration...");
  console.log(`[CANVA AUTH] If browser does not open, visit:\n${authUrl}`);
  openBrowser(authUrl);
});
