# CapCut Starter Overlays (`_brand/overlays/`)

These SVG files match the exact dimensions and colors defined in [`../tokens.json`](../tokens.json) and [`../BRAND_SYSTEM.md`](../BRAND_SYSTEM.md).

## Included Files

1. **`shorts-safe-zone-1080x1920.svg`** — `9:16` safe-zone guide showing top/bottom/right YouTube UI danger zones, the Hook Banner pocket (`Y: 220–380`), the Template A `42% / 58%` split line (`Y: 806`), and the Caption safe band (`Y: 1220–1380`).
   - **Important:** Drop this on your **top CapCut track** while framing, then **mute/hide the track before exporting**.
2. **`corner-watermark-bug.svg`** — Subtle `35%` opacity **QAB** (`@qabid1`) corner bug. Place at top-left (`X: 60, Y: 190` in Shorts; `40px` margin in `16:9`).
3. **`hook-banner-1080.svg`** — `1.0–2.0s` Charcoal + Volt `#FFE600` hook card. Edit the headline `<text>` before exporting per clip (or recreate natively in CapCut Text).
4. **`streamer-credit-pill.svg`** — `@KAICENAT · TWITCH` attribution capsule. Change the `<circle fill="...">` (`#9146FF` Twitch, `#53FC18` Kick, `#FF0033` YouTube) and handle text per clip.
5. **`split-screen-divider-1080.svg`** — `8px` Hyper Volt Yellow bar with center `QAB` notch for Template A (`42% / 58%` gaming/desktop splits).

## Importing into CapCut

- If your version of CapCut desktop prefers raster overlays with alpha transparency, open the edited `.svg` in a browser or Inkscape/Figma and export as **transparent `.png`** into `_assets/overlays/`.
- When you finalize or change your channel name from **QAB**, update the `<text>` nodes in `corner-watermark-bug.svg`, `hook-banner-1080.svg`, and `split-screen-divider-1080.svg`.
