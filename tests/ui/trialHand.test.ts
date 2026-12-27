import { describe, expect, it } from "vitest";
import { groupTrialPile, layoutTrialHand } from "../../src/ui/trial/trialHand";

describe("trial battle layout", () => {
  it("centers a five-card fan with symmetrical angles and leaves 49px per overlapping card", () => {
    const l = layoutTrialHand(5, 506);
    expect(l.scroll).toBe(false);
    expect(l.slots[0]?.angle).toBe(-8);
    expect(l.slots[2]?.angle).toBe(0);
    expect(l.slots[4]?.angle).toBe(8);
    expect(l.step).toBeGreaterThanOrEqual(49);
    expect((l.slots[0]!.left + l.slots[4]!.left + l.cardWidth) / 2).toBeCloseTo(253);
  });
  it("scrolls a narrow nine-card hand rather than shrinking below the input width", () => {
    const l = layoutTrialHand(9, 320);
    expect(l.scroll).toBe(true);
    expect(l.slots).toHaveLength(9);
    expect(l.step).toBeGreaterThanOrEqual(49);
    expect(l.inner).toBeGreaterThan(320);
  });
  it("does not reveal order or instance IDs and distinguishes upgrades", () => {
    const cards = [
      { uid: 17, defId: "tr_strike", upgraded: false },
      { uid: 3, defId: "tr_guard", upgraded: true },
      { uid: 4, defId: "tr_strike", upgraded: false },
    ];
    const groups = groupTrialPile(cards);
    expect(groupTrialPile([...cards].reverse())).toEqual(groups);
    expect(groups.map(x => [x.key, x.count, x.card.uid])).toEqual([["tr_guard:plus", 1, 0], ["tr_strike:base", 2, 0]]);
  });
});

it("new mechanist large hands leave a near-flat 64px exposed stride and scroll instead of blocking card centers",()=>{
 const l=layoutTrialHand(8,420,104,true);expect(l.scroll).toBe(true);expect(l.step).toBeGreaterThanOrEqual(64);expect(l.step).toBeGreaterThan(l.cardWidth);expect(l.slots.every(s=>Math.abs(s.angle)<=2)).toBe(true);
 expect(layoutTrialHand(5,506,168,true)).toEqual(layoutTrialHand(5,506,168));
});