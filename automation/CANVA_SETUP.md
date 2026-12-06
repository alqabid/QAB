# Canva Connect Integration Setup (QAB Shorts)

QAB now supports live thumbnail generation via **Canva Connect REST API v1** (Asset Uploads + Brand Template Autofill + Exports) with automatic fallback to QAB's local `QabThumb` Remotion renderer whenever Canva isn't configured or returns an API error.

---

## 1. Edit & Publish Your QAB Template in Canva

A 1080×1920 (`9:16`) starter template has already been created inside your Canva account:

- **Folder:** `QAB Templates` — https://www.canva.com/folder/FAHc-NVBiF8
- **Design:** `QAB viral livestream Shorts thumbnail template` (`DAHc-LUgc1A`)
- **Edit URL:** https://www.canva.com/d/TfKpLWNGKiGy3sy

### Publish & Tag Autofill Data Fields *(Requires Canva Enterprise / Brand Template permissions)*

1. Open the template in Canva using the **Edit URL** above and customize colors, fonts, or layout if desired.
2. Select each dynamic element you want QAB to swap automatically per Short and attach an **Autofill data field** (under **More → Connect data** / Brand Template editor):
   - **`hero_image`** *(image)* — Center streamer reaction frame / photo placeholder
   - **`secondary_image`** *(image, optional for Comparisons)* — Right-side streamer photo
   - **`kicker`** *(text)* — Top badge (e.g. `KAI CENAT · LIVE`)
   - **`headline`** *(text)* — Bold lower-third headline (3–4 words)
   - **`pill`** *(text)* — Bottom pill badge (e.g. `@qabid1`)
3. Click **Publish as Brand Template** and copy the resulting **Brand Template ID** (note: publishing Brand Templates and calling `/rest/v1/autofills` requires a Canva Enterprise plan; attempting to auto-publish `DAHc-LUgc1A` with standard account permissions returned a permission error).

---

## 2. Create a Canva Connect Integration

1. Go to the **Canva Developer Portal**: https://www.canva.dev/portal/
2. Create a new **Integration** (Connect API).
3. Copy your **Client ID** and generate a **Client Secret**.
4. Under **Authentication → Authorized Redirect URLs**, add:
   ```text
   http://127.0.0.1:3850/oauth2callback
   ```
   *(Canva requires `127.0.0.1`, not `localhost`.)*
5. Enable the following scopes:
   - `asset:read`, `asset:write`
   - `brandtemplate:meta:read`, `brandtemplate:content:read`
   - `design:content:read`, `design:content:write`, `design:meta:read`

---

## 3. Authorize Locally (`npm run auth:canva`)

1. Add your Canva credentials to `automation/.env`:
   ```env
   CANVA_CLIENT_ID=your_client_id
   CANVA_CLIENT_SECRET=your_client_secret
   CANVA_BRAND_TEMPLATE_ID=your_published_brand_template_id
   ```
   *(Optional format-specific overrides: `CANVA_TEMPLATE_ID_CLIP`, `CANVA_TEMPLATE_ID_RANKING`, `CANVA_TEMPLATE_ID_COMPARISON`, `CANVA_TEMPLATE_ID_NEWS`.)*

2. From `automation/`, run the OAuth 2.0 PKCE browser flow:
   ```powershell
   npm run auth:canva
   ```
   Approve access in Canva. The token will be saved to `automation/secrets/canva-token.json` (gitignored).

3. Verify the connection and inspect detected template dataset fields:
   ```powershell
   npm run canva:check
   ```

---

## 4. Configure GitHub Actions Secrets & Variables

Add these in **GitHub → Settings → Secrets and variables → Actions**:

### Repository Secrets
| Secret Name | Value |
|---|---|
| `CANVA_CLIENT_ID` | Your Canva Connect integration Client ID |
| `CANVA_CLIENT_SECRET` | Your Canva Connect integration Client Secret |
| `CANVA_TOKEN_JSON` | Full JSON contents of `automation/secrets/canva-token.json` |
| `GH_SECRETS_TOKEN` | GitHub PAT with `secrets:write` (`repo` / fine-grained Actions secrets write) so CI automatically updates `CANVA_TOKEN_JSON` when Canva rotates your `refresh_token` |

> **Important:** Canva strictly rotates `refresh_token` on every token refresh. Without `GH_SECRETS_TOKEN`, the second GitHub Actions run after an access-token expiry will fail with `invalid_grant`.

### Repository Variables
| Variable Name | Value |
|---|---|
| `CANVA_BRAND_TEMPLATE_ID` | Default Brand Template ID for all Shorts |
| `CANVA_TEMPLATE_ID_CLIP` | *(Optional)* Brand Template ID for Clips |
| `CANVA_TEMPLATE_ID_RANKING` | *(Optional)* Brand Template ID for Rankings |
| `CANVA_TEMPLATE_ID_COMPARISON` | *(Optional)* Brand Template ID for Comparisons |
| `CANVA_TEMPLATE_ID_NEWS` | *(Optional)* Brand Template ID for News |

Once `CANVA_BRAND_TEMPLATE_ID` (or a format override) and credentials are set, [thumbnail.mjs](file:///c:/Users/DC/Downloads/YOUTUBE/automation/scripts/thumbnail.mjs) automatically uploads each clip's graded hero frame, autofills your Canva Brand Template, exports a `1080×1920` JPG, and falls back seamlessly to QAB's local Remotion renderer if Canva is unavailable.
