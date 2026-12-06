import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { PATHS, parseJsonSecret } from "./env.mjs";

const __filename = fileURLToPath(import.meta.url);
const CANVA_API_BASE = "https://api.canva.com/rest/v1";

const FORMAT_TEMPLATE_ENV_MAP = {
  clip: "CANVA_TEMPLATE_ID_CLIP",
  ranking: "CANVA_TEMPLATE_ID_RANKING",
  comparison: "CANVA_TEMPLATE_ID_COMPARISON",
  news: "CANVA_TEMPLATE_ID_NEWS",
};

let cachedToken = null;
let refreshInFlight = null;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function loadRawCanvaToken() {
  const secret = parseJsonSecret("CANVA_TOKEN_JSON", PATHS.canvaTokenJson);
  if (secret?.data && typeof secret.data === "object") {
    return { ...secret.data };
  }
  const accessToken = process.env.CANVA_ACCESS_TOKEN?.trim() || "";
  const refreshToken = process.env.CANVA_REFRESH_TOKEN?.trim() || "";
  if (accessToken || refreshToken) {
    return {
      access_token: accessToken,
      refresh_token: refreshToken,
    };
  }
  return null;
}

function persistCanvaToken(tokenObj) {
  cachedToken = { ...tokenObj };

  if (process.env.GITHUB_ACTIONS !== "true" || fs.existsSync(PATHS.secretsDir)) {
    try {
      fs.mkdirSync(PATHS.secretsDir, { recursive: true });
      fs.writeFileSync(PATHS.canvaTokenJson, JSON.stringify(tokenObj, null, 2), "utf8");
    } catch (err) {
      console.warn("[CANVA] Failed writing local token cache:", err?.message || err);
    }
  }

  if (process.env.GITHUB_ACTIONS === "true") {
    const ghToken = process.env.GH_SECRETS_TOKEN?.trim();
    const repo = process.env.GITHUB_REPOSITORY?.trim();
    if (ghToken && repo) {
      const res = spawnSync("gh", ["secret", "set", "CANVA_TOKEN_JSON", "--repo", repo], {
        input: JSON.stringify(tokenObj),
        env: { ...process.env, GH_TOKEN: ghToken },
        encoding: "utf8",
        windowsHide: true,
      });
      if (res.status === 0) {
        console.log("[CANVA] Updated rotated CANVA_TOKEN_JSON secret in GitHub Actions.");
      } else {
        console.warn(
          `[CANVA] Could not update CANVA_TOKEN_JSON secret via gh CLI (status ${res.status}): ${(res.stderr || "").trim()}`
        );
      }
    } else {
      console.warn(
        "[CANVA] GH_SECRETS_TOKEN is not configured; Canva's rotated refresh_token will not persist after this CI run."
      );
    }
  }
}

export function resolveCanvaTemplateId(format = "clip") {
  const key = String(format || "clip").trim().toLowerCase();
  const specificVar = FORMAT_TEMPLATE_ENV_MAP[key];
  if (specificVar && process.env[specificVar]?.trim()) {
    return process.env[specificVar].trim();
  }
  return process.env.CANVA_BRAND_TEMPLATE_ID?.trim() || "";
}

export function isCanvaConfigured(format = "clip") {
  if (!resolveCanvaTemplateId(format)) {
    return false;
  }
  const directAccess = process.env.CANVA_ACCESS_TOKEN?.trim();
  if (directAccess) {
    return true;
  }
  const tokenData = cachedToken || loadRawCanvaToken();
  if (!tokenData) {
    return false;
  }
  if (
    tokenData.access_token &&
    (!tokenData.expires_at || Number(tokenData.expires_at) > Date.now() + 60_000)
  ) {
    return true;
  }
  const clientId = process.env.CANVA_CLIENT_ID?.trim();
  const clientSecret = process.env.CANVA_CLIENT_SECRET?.trim();
  return Boolean(clientId && clientSecret && tokenData.refresh_token);
}

export async function getValidCanvaAccessToken() {
  const directAccess = process.env.CANVA_ACCESS_TOKEN?.trim();
  if (directAccess) {
    return directAccess;
  }

  const tokenData = cachedToken || loadRawCanvaToken();
  if (!tokenData) {
    throw new Error(
      "Canva OAuth token is not configured. Run `npm run auth:canva` or set CANVA_TOKEN_JSON / CANVA_ACCESS_TOKEN."
    );
  }

  if (
    tokenData.access_token &&
    (!tokenData.expires_at || Number(tokenData.expires_at) > Date.now() + 60_000)
  ) {
    cachedToken = tokenData;
    return tokenData.access_token;
  }

  if (!tokenData.refresh_token) {
    throw new Error(
      "Canva access token expired and no refresh_token is available. Re-run `npm run auth:canva`."
    );
  }

  if (refreshInFlight) {
    return refreshInFlight;
  }

  refreshInFlight = (async () => {
    const clientId = process.env.CANVA_CLIENT_ID?.trim();
    const clientSecret = process.env.CANVA_CLIENT_SECRET?.trim();
    if (!clientId || !clientSecret) {
      throw new Error(
        "CANVA_CLIENT_ID and CANVA_CLIENT_SECRET are required to refresh the Canva access token."
      );
    }

    const basic = Buffer.from(`${clientId}:${clientSecret}`).toString("base64");
    const res = await fetch(`${CANVA_API_BASE}/oauth/token`, {
      method: "POST",
      headers: {
        Authorization: `Basic ${basic}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        grant_type: "refresh_token",
        refresh_token: tokenData.refresh_token,
      }),
    });

    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.access_token) {
      throw new Error(
        `Canva token refresh failed (${res.status}): ${json.error_description || json.error || json.message || "unknown error"}`
      );
    }

    const nextToken = {
      ...tokenData,
      ...json,
      refresh_token: json.refresh_token || tokenData.refresh_token,
      expires_at: Date.now() + Number(json.expires_in || 14400) * 1000,
      updated_at: new Date().toISOString(),
    };
    persistCanvaToken(nextToken);
    return nextToken.access_token;
  })();

  try {
    return await refreshInFlight;
  } finally {
    refreshInFlight = null;
  }
}

async function canvaFetchJson(url, options = {}) {
  const token = options.token || (await getValidCanvaAccessToken());
  const headers = {
    Authorization: `Bearer ${token}`,
    ...(options.headers || {}),
  };
  const res = await fetch(url, {
    ...options,
    headers,
  });
  const text = await res.text();
  let json = {};
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    json = { raw: text };
  }
  if (!res.ok) {
    const code = json?.code || json?.error || `HTTP_${res.status}`;
    const msg = json?.message || json?.error_description || text.slice(0, 240);
    throw new Error(`Canva API error [${code}] (${res.status}): ${msg}`);
  }
  return json;
}

export async function pollCanvaJob(url, token, label = "job", maxWaitMs = 90_000) {
  const delays = [1000, 1500, 2500, 4000, 5000];
  const startedAt = Date.now();
  let attempt = 0;

  while (Date.now() - startedAt < maxWaitMs) {
    const waitMs = delays[Math.min(attempt, delays.length - 1)];
    await sleep(waitMs);
    attempt += 1;

    const data = await canvaFetchJson(url, { method: "GET", token });
    const job = data?.job;
    if (!job) {
      throw new Error(`Canva ${label} polling response missing job payload.`);
    }
    if (job.status === "success") {
      return job;
    }
    if (job.status === "failed") {
      const code = job.error?.code || "JOB_FAILED";
      const message = job.error?.message || "Unknown Canva async job failure";
      throw new Error(`Canva ${label} failed [${code}]: ${message}`);
    }
  }

  throw new Error(`Canva ${label} timed out after ${Math.round(maxWaitMs / 1000)}s.`);
}

export async function uploadCanvaAsset(localFilePath, assetName) {
  if (!localFilePath || !fs.existsSync(localFilePath)) {
    throw new Error(`Cannot upload missing image to Canva: ${localFilePath}`);
  }
  const token = await getValidCanvaAccessToken();
  const safeName = String(assetName || path.basename(localFilePath)).slice(0, 50);
  const bytes = fs.readFileSync(localFilePath);

  const started = await canvaFetchJson(`${CANVA_API_BASE}/asset-uploads`, {
    method: "POST",
    token,
    headers: {
      "Content-Type": "application/octet-stream",
      "Asset-Upload-Metadata": JSON.stringify({
        name_base64: Buffer.from(safeName, "utf8").toString("base64"),
      }),
    },
    body: bytes,
  });

  const jobId = started?.job?.id;
  if (!jobId) {
    throw new Error("Canva asset upload did not return a job ID.");
  }
  if (started.job.status === "success" && started.job.asset?.id) {
    return started.job.asset.id;
  }

  const done = await pollCanvaJob(`${CANVA_API_BASE}/asset-uploads/${jobId}`, token, "asset-upload");
  const assetId = done?.asset?.id;
  if (!assetId) {
    throw new Error("Canva asset upload completed without returning asset.id.");
  }
  return assetId;
}

export async function getBrandTemplateDataset(brandTemplateId) {
  const data = await canvaFetchJson(
    `${CANVA_API_BASE}/brand-templates/${encodeURIComponent(brandTemplateId)}/dataset`,
    { method: "GET" }
  );
  return data?.dataset || {};
}

export function mapQabFieldsToCanvaDataset(
  dataset,
  { primaryAssetId, secondaryAssetId, design, direction, candidate, secondaryCandidate }
) {
  const mapped = {};
  if (!dataset || typeof dataset !== "object") {
    return mapped;
  }

  const kickerVal = String(
    design?.topLine || direction?.thumbKicker || candidate?.streamerName || "LIVE"
  ).trim();
  const pillVal = String(design?.bottomLine || direction?.thumbPill || "@qabid1").trim();
  const fighterAVal = String(design?.fighterA || candidate?.streamerName || "").trim();
  const fighterBVal = String(
    design?.fighterB || secondaryCandidate?.streamerName || ""
  ).trim();
  const headlineVal = String(
    design?.mainTitle || direction?.thumbHeadlineText || direction?.hookHeadline || ""
  ).trim();

  for (const [fieldName, spec] of Object.entries(dataset)) {
    const type = String(spec?.type || "").toLowerCase();
    if (type === "image") {
      if (
        /second|right|b$|fighter_?b|vs_?b|image_?2/i.test(fieldName) &&
        secondaryAssetId
      ) {
        mapped[fieldName] = { type: "image", asset_id: secondaryAssetId };
      } else if (primaryAssetId) {
        mapped[fieldName] = { type: "image", asset_id: primaryAssetId };
      }
      continue;
    }

    if (type === "text") {
      let val = "";
      if (/fighter_?a|left_?name|streamer_?a/i.test(fieldName)) {
        val = fighterAVal;
      } else if (/fighter_?b|right_?name|streamer_?b/i.test(fieldName)) {
        val = fighterBVal;
      } else if (/kicker|top|streamer|tag|badge|live/i.test(fieldName)) {
        val = kickerVal;
      } else if (/pill|bottom|footer|sub|handle|cta/i.test(fieldName)) {
        val = pillVal;
      } else if (/brand|channel/i.test(fieldName)) {
        val = "QAB";
      } else {
        val = headlineVal;
      }

      if (val) {
        mapped[fieldName] = { type: "text", text: val };
      }
    }
  }

  return mapped;
}

export async function autofillCanvaTemplate({ brandTemplateId, title, data }) {
  const token = await getValidCanvaAccessToken();
  const started = await canvaFetchJson(`${CANVA_API_BASE}/autofills`, {
    method: "POST",
    token,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      brand_template_id: brandTemplateId,
      title: String(title || "QAB Thumbnail").slice(0, 250),
      data,
    }),
  });

  const jobId = started?.job?.id;
  if (!jobId) {
    throw new Error("Canva autofill request did not return a job ID.");
  }
  const done =
    started.job.status === "success"
      ? started.job
      : await pollCanvaJob(`${CANVA_API_BASE}/autofills/${jobId}`, token, "autofill");

  const design = done?.result?.design;
  if (!design?.id) {
    throw new Error("Canva autofill completed without returning result.design.");
  }
  return design;
}

export async function exportCanvaDesignToFile({
  designId,
  outputPath,
  format = "jpg",
  width = 1080,
  height = 1920,
  quality = 90,
}) {
  const token = await getValidCanvaAccessToken();
  const started = await canvaFetchJson(`${CANVA_API_BASE}/exports`, {
    method: "POST",
    token,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      design_id: designId,
      format: {
        type: format,
        quality,
        width,
        height,
      },
    }),
  });

  const jobId = started?.job?.id;
  if (!jobId) {
    throw new Error("Canva export request did not return a job ID.");
  }
  const done =
    started.job.status === "success"
      ? started.job
      : await pollCanvaJob(`${CANVA_API_BASE}/exports/${jobId}`, token, "export");

  const downloadUrl = done?.urls?.[0];
  if (!downloadUrl) {
    throw new Error("Canva export completed without returning download URLs.");
  }

  const dlRes = await fetch(downloadUrl);
  if (!dlRes.ok) {
    throw new Error(`Failed downloading exported Canva image (${dlRes.status}).`);
  }
  const buf = Buffer.from(await dlRes.arrayBuffer());
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, buf);
  return outputPath;
}

export async function renderThumbnailWithCanva({
  format = "clip",
  projectId,
  primaryImagePath,
  secondaryImagePath = null,
  design,
  direction,
  candidate,
  secondaryCandidate = null,
  outputPath,
}) {
  if (!isCanvaConfigured(format)) {
    return { used: false, reason: "not_configured" };
  }

  const brandTemplateId = resolveCanvaTemplateId(format);
  const dataset = await getBrandTemplateDataset(brandTemplateId);
  const fieldNames = Object.keys(dataset);
  if (fieldNames.length === 0) {
    throw new Error(
      `Canva Brand Template "${brandTemplateId}" has no autofill data fields. Tag elements (e.g. hero_image, kicker, headline, pill) and republish the Brand Template.`
    );
  }

  const primaryAssetId = await uploadCanvaAsset(
    primaryImagePath,
    `${projectId || "qab"}_primary.jpg`
  );
  let secondaryAssetId = null;
  if (secondaryImagePath && fs.existsSync(secondaryImagePath)) {
    secondaryAssetId = await uploadCanvaAsset(
      secondaryImagePath,
      `${projectId || "qab"}_secondary.jpg`
    );
  }

  const data = mapQabFieldsToCanvaDataset(dataset, {
    primaryAssetId,
    secondaryAssetId,
    design,
    direction,
    candidate,
    secondaryCandidate,
  });

  const populated = await autofillCanvaTemplate({
    brandTemplateId,
    title: `${projectId || "QAB"} - ${design?.mainTitle || "Short"}`,
    data,
  });

  await exportCanvaDesignToFile({
    designId: populated.id,
    outputPath,
    format: "jpg",
    width: 1080,
    height: 1920,
    quality: 90,
  });

  return {
    used: true,
    designId: populated.id,
    editUrl: populated.urls?.edit_url || "",
    outputPath,
  };
}

async function runCliCheck() {
  const tokenData = loadRawCanvaToken();
  const directAccess = process.env.CANVA_ACCESS_TOKEN?.trim();
  const templateId = resolveCanvaTemplateId("clip");

  if (!directAccess && !tokenData) {
    console.log("[CANVA] Not connected yet.");
    console.log("Follow automation/CANVA_SETUP.md:");
    console.log("  1. Set CANVA_CLIENT_ID and CANVA_CLIENT_SECRET in automation/.env");
    console.log("  2. Run: npm run auth:canva");
    console.log("  3. Set CANVA_BRAND_TEMPLATE_ID to your published Canva Brand Template ID");
    return;
  }

  const token = await getValidCanvaAccessToken();
  const list = await canvaFetchJson(`${CANVA_API_BASE}/brand-templates?limit=10`, {
    method: "GET",
    token,
  });
  const items = list?.items || [];
  console.log(`[CANVA] Auth OK. Accessible Brand Templates: ${items.length}`);
  for (const item of items) {
    console.log(`  - ${item.id} | ${item.title || "Untitled"}`);
  }

  if (templateId) {
    const ds = await getBrandTemplateDataset(templateId);
    console.log(`[CANVA] Active template (${templateId}) dataset fields:`, Object.keys(ds));
  } else {
    console.log("[CANVA] Tip: Set CANVA_BRAND_TEMPLATE_ID to enable live Canva thumbnail rendering.");
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename && process.argv.includes("--check")) {
  runCliCheck().catch((err) => {
    console.error("[CANVA] Check failed:", err?.message || err);
    process.exit(1);
  });
}
