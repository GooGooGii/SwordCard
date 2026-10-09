import { describe, expect, it } from "vitest";
import { beginChapter, completeStory, enterNode, newRun, nextAutoSpot, spotUnlocked, visitSpot, exploreOf } from "../../src/core/run";
import { GAME_DB as db } from "../../src/content";

describe("場景探索（序章餘杭客棧）", () => {
  const start = () => {
    let run = beginChapter(newRun(db, 7, "standard"));
    run = enterNode(db, run, "p_morning");
    expect(run.pending.kind).toBe("story"); // 開場劇本
    return completeStory(db, run, []);
  };

  it("開場劇本播完進入場景；主線出口要先看完必要的事", () => {
    let run = start();
    expect(run.pending.kind).toBe("explore");
    const def = exploreOf(db, "x_inn_morning");
    const main = def.spots.find((s) => s.kind === "main")!;
    expect(spotUnlocked(run, main)).toBe(false);
    expect(() => visitSpot(db, run, main.id)).toThrow();

    run = completeStory(db, visitSpot(db, run, "guests"), []);
    run = completeStory(db, visitSpot(db, run, "taoist"), [0]); // 倒酒給道士
    expect(run.flags.p_gave_wine).toBe(true);
    expect(run.pending.kind === "explore" && run.pending.done).toEqual(["guests", "taoist"]);
    expect(spotUnlocked(run, main)).toBe(true);
    expect(() => visitSpot(db, run, "guests")).toThrow(); // 看過的不能再點

    run = completeStory(db, visitSpot(db, run, main.id), []);
    expect(run.pending.kind).toBe("map");
    expect(run.visited).toContain("p_morning");
  });

  it("點的獎勵只拿一次；自動遊玩先點完支線再走主線", () => {
    let run = start();
    const coins = run.coins;
    run = completeStory(db, visitSpot(db, run, "counter"), []);
    expect(run.coins).toBe(coins + 15);
    const order: string[] = [];
    while (run.pending.kind === "explore") {
      const spot = nextAutoSpot(db, run)!;
      order.push(spot);
      run = completeStory(db, visitSpot(db, run, spot), []);
    }
    expect(order.at(-1)).toBe("night");
    expect(new Set(order).size).toBe(order.length);
    expect(run.coins).toBe(coins + 15);
  });
});
