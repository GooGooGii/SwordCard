import type { GameDb } from "./db";
import type { ExploreDef, ExploreProgress, ExploreSpot, RunState } from "./types";

/**
 * 場景探索（2026-10-09）：玩家在一個地點自己點人物、物件，看完必要的事後再走主線出口。
 * 每個點只播一次（看過就記在 done）；點的劇本用一般 StoryDef，獎勵、旗標、選項都照劇本規則。
 */

export function exploreOf(db: GameDb, id: string): ExploreDef {
  const def = db.explores?.[id];
  if (!def) throw new Error(`no explore ${id}`);
  return def;
}

export function spotUnlocked(run: RunState, spot: ExploreSpot): boolean {
  return (spot.requires ?? []).every((f) => run.flags[f]);
}

/** 進入探索節點：有開場劇本先播，否則直接進場景 */
export function startExplore(db: GameDb, run: RunState, nodeId: string, exploreId: string): void {
  const def = exploreOf(db, exploreId);
  const progress: ExploreProgress = { exploreId, done: [] };
  run.pending = def.intro
    ? { kind: "story", nodeId, storyId: def.intro, then: "explore", explore: progress }
    : { kind: "explore", nodeId, ...progress };
}

/** 點一個地方：播它的劇本，播完回到場景（主線出口則完成這個節點） */
export function visitSpot(db: GameDb, run: RunState, spotId: string): RunState {
  if (run.pending.kind !== "explore") throw new Error("visitSpot: not exploring");
  const { nodeId, exploreId, done } = run.pending;
  const spot = exploreOf(db, exploreId).spots.find((s) => s.id === spotId);
  if (!spot) throw new Error(`no spot ${spotId}`);
  if (done.includes(spotId)) throw new Error(`spot ${spotId} already visited`);
  if (!spotUnlocked(run, spot)) throw new Error(`spot ${spotId} locked`);
  const next = structuredClone(run);
  next.pending = { kind: "story", nodeId, storyId: spot.story, then: "explore", explore: { exploreId, done, spot: spotId } };
  return next;
}

/** 點的劇本播完：主線出口 → true（呼叫端完成節點）；其他回到場景 */
export function returnToExplore(db: GameDb, run: RunState, nodeId: string, progress: ExploreProgress): boolean {
  const spot = progress.spot ? exploreOf(db, progress.exploreId).spots.find((s) => s.id === progress.spot) : undefined;
  if (spot?.kind === "main") return true;
  const done = spot ? [...progress.done, spot.id] : progress.done;
  run.pending = { kind: "explore", nodeId, exploreId: progress.exploreId, done };
  return false;
}

/** 自動遊玩（bot、開發跳關）：先把能點的都點完，最後走主線出口 */
export function nextAutoSpot(db: GameDb, run: RunState): string | null {
  if (run.pending.kind !== "explore") return null;
  const { exploreId, done } = run.pending;
  const open = exploreOf(db, exploreId).spots.filter((s) => !done.includes(s.id) && spotUnlocked(run, s));
  return (open.find((s) => s.kind !== "main") ?? open.find((s) => s.kind === "main"))?.id ?? null;
}
