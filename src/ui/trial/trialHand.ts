import type { CardInstance } from "../../core/types";

export function layoutTrialHand(count: number, viewportWidth: number, fitWidth=168,wideChoices=false) {
  const dense=wideChoices&&count>=6;
  const minStep=dense?64:49;
  const padding = 22; // side clearance for rotated outer card corners
  const preferred = Math.min(168, fitWidth, viewportWidth * .275);
  const fitting = viewportWidth - 2 * padding - Math.max(0, count - 1) * minStep;
  const cardWidth = Math.max(Math.min(92,fitWidth), Math.min(preferred, fitting));
  const desiredStep = count > 1 ? (viewportWidth - cardWidth - 2 * padding) / (count - 1) : 0;
  const step = count > 1 ? (dense?cardWidth+5:Math.max(minStep, Math.min(cardWidth*.86,desiredStep))) : 0;
  const width = count ? cardWidth + step * (count - 1) : 0;
  const inner = Math.max(width + 2 * padding, viewportWidth);
  const offset = (inner - width) / 2;
  return {
    cardWidth, step, inner, scroll: inner > viewportWidth + 1,
    slots: Array.from({ length: count }, (_, i) => {
      const center = (count - 1) / 2;
      const t = center ? (i - center) / Math.max(center, 2) : 0;
      return { left: offset + i * step, angle: dense?0:t*8, y: dense?0:t*t*13, z: i + 1 };
    }),
  };
}

/** Stable order with copies collapsed, never exposes the next card. */
export function groupTrialPile(cards: readonly CardInstance[]) {
  const groups = new Map<string, { card: CardInstance; count: number; key: string }>();
  for (const card of cards) {
    const key = card.defId + (card.upgraded ? ":plus" : ":base");
    const prev = groups.get(key);
    if (prev) prev.count++;
    else groups.set(key, { card: { defId: card.defId, upgraded: card.upgraded, uid: 0 }, count: 1, key });
  }
  return [...groups.values()].sort((a, b) => a.key.localeCompare(b.key));
}
