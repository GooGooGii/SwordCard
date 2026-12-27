import type { CardTarget } from "../../core/types";

export type Point = { x: number; y: number };
export type DragDirection = "pending" | "scroll" | "aim";
export type TrialDrop = { kind: "play"; target: number | null } | { kind: "cancel" };

export function dragDirection(start: Point, now: Point, canScroll: boolean): DragDirection {
  const dx = Math.abs(now.x - start.x), dy = start.y - now.y;
  if (canScroll && dx >= 12 && dx > Math.abs(dy) * 1.35) return "scroll";
  if (dy >= 24 && (!canScroll || dy > dx * .55)) return "aim";
  return "pending";
}

export function trialDrop(target: CardTarget, foe: number | null, inArena: boolean, legal: boolean): TrialDrop {
  if (!legal) return { kind: "cancel" };
  if (target === "enemy") return foe !== null ? { kind: "play", target: foe } : { kind: "cancel" };
  if (!inArena) return { kind: "cancel" };
  return { kind: "play", target: target === "ally" ? 0 : null };
}
