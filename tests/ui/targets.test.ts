import { describe, expect, it } from "vitest";
import { effectiveCard, startBattle } from "../../src/core/battle";
import { hasPlayableCard, previewOutcomeOnEnemy, snapToTarget, soleTarget } from "../../src/ui/battle/targets";
import { db, setup } from "../core/fixtures";

describe("唯一合法目標快出與出牌輔助", () => {
  it("只有一隻敵人時回傳它", () => {
    const state = startBattle(db, setup({ enemies: ["biter"], deckIds: Array(10).fill("strike") })).state;
    expect(soleTarget(db, state, state.hand[0]!.uid, "enemy")).toBe(0);
  });

  it("兩隻敵人要自己選；倒下一隻後就只剩另一隻", () => {
    const state = startBattle(db, setup({ enemies: ["biter", "biter"], deckIds: Array(10).fill("strike") })).state;
    const uid = state.hand[0]!.uid;
    expect(soleTarget(db, state, uid, "enemy")).toBeNull();
    state.enemies[0]!.dead = true;
    expect(soleTarget(db, state, uid, "enemy")).toBe(1);
  });

  it("不用選目標的牌回傳 null", () => {
    const state = startBattle(db, setup({ enemies: ["biter"], deckIds: Array(10).fill("strike") })).state;
    expect(soleTarget(db, state, state.hand[0]!.uid, null)).toBeNull();
  });

  it("hasPlayableCard 能正確偵測手上是否還有可打出的牌", () => {
    const state = startBattle(db, setup({ enemies: ["biter"], deckIds: Array(10).fill("strike") })).state;
    expect(hasPlayableCard(db, state)).toBe(true);
    state.qi = 0;
    expect(hasPlayableCard(db, state)).toBe(false);
  });

  it("snapToTarget 在容錯半徑內吸附最近的合法目標，超出半徑回傳 null", () => {
    const boxes = [
      { target: { side: "enemy" as const, index: 0 }, left: 100, top: 100, right: 200, bottom: 200 },
      { target: { side: "enemy" as const, index: 1 }, left: 300, top: 100, right: 400, bottom: 200 },
    ];
    expect(snapToTarget(225, 150, boxes, "enemy", 44)).toEqual({ side: "enemy", index: 0 });
    expect(snapToTarget(280, 150, boxes, "enemy", 44)).toEqual({ side: "enemy", index: 1 });
    expect(snapToTarget(500, 500, boxes, "enemy", 44)).toBeNull();
    expect(snapToTarget(150, 150, boxes, "party", 44)).toBeNull();
  });

  it("previewOutcomeOnEnemy 能計算扣血與可擊殺提示", () => {
    const state = startBattle(db, setup({ enemies: ["biter"], deckIds: Array(10).fill("strike") })).state;
    const def = effectiveCard(db, state, state.hand[0]!);
    const nonKill = previewOutcomeOnEnemy(db, state, def, 0, 20, 0);
    expect(nonKill?.kill).toBe(false);
    expect(nonKill?.totalDamage).toBeGreaterThan(0);
    const kill = previewOutcomeOnEnemy(db, state, def, 0, 4, 0);
    expect(kill?.kill).toBe(true);
  });
});
