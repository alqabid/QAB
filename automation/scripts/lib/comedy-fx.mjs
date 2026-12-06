const KEYWORD_STICKER_RULES = [
  { pattern: /\b(cooked|fire|lit|insane|crazy)\b/i, emoji: "🔥", label: "COOKED" },
  { pattern: /\b(police|cops|arrested|jail|fbi|911)\b/i, emoji: "🚨", label: "POLICE?!" },
  { pattern: /\b(money|million|rich|cash|bands|dollar)\b/i, emoji: "💸", label: "BREAD" },
  { pattern: /\b(cap|lying|lie|fake|caught)\b/i, emoji: "🧢", label: "CAP?!" },
  { pattern: /\b(dead|dying|lmao|crying|rip)\b/i, emoji: "💀", label: "DEAD" },
  { pattern: /\b(goat|king|champ|win|winner)\b/i, emoji: "👑", label: "GOAT" },
  { pattern: /\b(what|wait|bro|bruh|no way)\b/i, emoji: "🤯", label: "WHAT?!" },
];

export function detectComedySfxAndStickers({
  captions = [],
  zoomPulses = [],
  beats = [],
  durationFrames = 300,
  fps = 30,
}) {
  const stickerCues = [];
  const sfxCues = [];

  // 1. Keyword-triggered cartoon sticker popups + pop-ding SFX (max 4, spaced >= 3.2s apart)
  let lastStickerFrame = -100;
  for (const page of captions || []) {
    for (const w of page.words || []) {
      const text = String(w.text || "");
      const startFrame = Math.max(4, Math.round(((Number(w.startMs) || 0) / 1000) * fps));
      if (startFrame > durationFrames - 20) continue;
      if (startFrame - lastStickerFrame < Math.round(3.2 * fps)) continue;

      for (const rule of KEYWORD_STICKER_RULES) {
        if (rule.pattern.test(text)) {
          stickerCues.push({
            frame: startFrame,
            durationFrames: Math.round(1.15 * fps),
            emoji: rule.emoji,
            label: rule.label,
          });
          sfxCues.push({
            frame: Math.max(0, startFrame - 1),
            sfx: "pop",
            volume: 0.22,
          });
          lastStickerFrame = startFrame;
          break;
        }
      }
      if (stickerCues.length >= 4) break;
    }
    if (stickerCues.length >= 4) break;
  }

  // 2. Top 2 audio/zoom punchlines -> subtle vine-boom impact
  const topPulses = [...(zoomPulses || [])]
    .filter((p) => p.startFrame >= 12 && p.startFrame <= durationFrames - 18)
    .sort((a, b) => (b.scale || 1) - (a.scale || 1));

  const pickedBooms = [];
  for (const p of topPulses) {
    if (pickedBooms.some((bf) => Math.abs(bf - p.startFrame) < Math.round(4.5 * fps))) continue;
    pickedBooms.push(p.startFrame);
    sfxCues.push({
      frame: Math.max(0, p.startFrame - 2),
      sfx: "boom",
      volume: 0.24,
    });
    if (pickedBooms.length >= 2) break;
  }

  // 3. One crisp record-scratch on a "WAIT WHAT" / "CAUGHT" beat when available
  const scratchBeat = (beats || []).find(
    (b) => b.startFrame > 18 && /WAIT|WHAT|CAUGHT|STOP/i.test(b.reactionTag || "")
  );
  if (scratchBeat) {
    sfxCues.push({
      frame: Math.max(0, scratchBeat.startFrame - 2),
      sfx: "scratch",
      volume: 0.2,
    });
  }

  sfxCues.sort((a, b) => a.frame - b.frame);
  return { stickerCues, sfxCues };
}
