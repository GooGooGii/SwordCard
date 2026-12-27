import { describe, expect, it } from "vitest";
import type { BattleEvent, Ref } from "../../src/core/types";
import { appendBattleReport, REPORT_LIMIT } from "../../src/ui/battle/reportEntries";

const ally: Ref = { side: "party", index: 0 };
const enemy: Ref = { side: "enemy", index: 0 };
const name = (ref: Ref) => ref.side === "party" ? "李逍遙" : "草妖";

describe("battle report", () => {
  it("uses the resolved damage and puts enemy damage before the next turn", () => {
    const entries = appendBattleReport([], 2, [
      { type: "damage", target: ally, source: enemy, amount: 3, blocked: 6, effective: "normal" },
      { type: "turn_start", turn: 3 },
      { type: "heal", target: ally, amount: 4 },
      { type: "break", target: enemy, result: "cancelled" },
    ], name);
    expect(entries.map(({ turn, text }) => [turn, text])).toEqual([
      [2, "李逍遙 受到 3 點傷害（護體抵擋 6）"],
      [3, "李逍遙 回復 4 點生命"],
      [3, "草妖 破勢：意圖取消"],
    ]);
  });

  it("labels a full block without calling it damage and ignores a zero heal", () => {
    expect(appendBattleReport([], 1, [
      { type: "damage", target: ally, source: enemy, amount: 0, blocked: 5, effective: "normal" },
      { type: "heal", target: ally, amount: 0 },
    ], name).map((entry) => entry.text)).toEqual(["李逍遙 用護體完全擋下 5 點傷害"]);
  });

  it("caps history and keeps stable unique IDs after pruning", () => {
    const event: BattleEvent = { type: "block", target: ally, amount: 1 };
    const first = appendBattleReport([], 1, Array<BattleEvent>(REPORT_LIMIT + 3).fill(event), name);
    const next = appendBattleReport(first, 2, [event], name);
    expect(next).toHaveLength(REPORT_LIMIT);
    expect(next[0]?.id).toBe(5);
    expect(next.at(-1)).toMatchObject({ id: REPORT_LIMIT + 4, turn: 2 });
    expect(new Set(next.map((entry) => entry.id)).size).toBe(REPORT_LIMIT);
  });
});
