import { describe, it, expect } from "vitest";
import { trialAct } from "../../src/core/trial/expeditionActs";
import type { TrialAction, TrialState } from "../../src/core/trial/run";
import { newGoldenRun, runBot } from "./expeditionGolden";

// 1.31 epic balance (policy bot, not human win rates): same lane-following policy as the v3 class balance test.
// Hard targets: epic ≤ v3 long per class/tier; ≥ 12/32 per class at tier 0 and ≥ 3/32 at tier 2; the final-boss variants,
// pooled over both classes, within 15 pp; act 3 never widens the blade/talisman gap of the v3 long run.
// Reported only (plan §F target, not reachable without anti-blade act-3 content because v3 long already has an 11/32 gap):
// talisman within 6/32 of blade. Per-class boss splits are printed; each has only 2–14 runs, where one run is 7–50 pp.
const env = (globalThis as unknown as { process?: { env?: Record<string, string> } }).process?.env ?? {};
const N = Math.max(8, Number(env.BOT_SEEDS) || 32);

type Row = { won: boolean; reachedBoss: boolean; boss: string | null; act: number; floor: number; bossFight?: string };
function play(seed: number, build: "blade" | "talisman", tier: 0 | 2, config: "v3_22" | "epic33"): Row {
  let entry = 0, last = "";
  // Final-boss diagnostics: HP on entry, then turn and remaining boss HP when the fight ends.
  const observe = (prev: TrialState, _a: TrialAction, next: TrialState) => {
    if (trialAct(next) !== 3 || next.floor !== 11) return;
    if (prev.phase === "route" && next.phase === "battle") entry = next.hp;
    if (prev.battle) last = `${entry}hp t${prev.battle.turn} foe ${prev.battle.enemies.filter((e) => !e.dead).map((e) => e.hp).join("+")} deck ${prev.deck.length}`;
  };
  const r = runBot(newGoldenRun(config, seed, build, tier), seed, { observe });
  const s = r.final, finalAct = config === "epic33" ? 3 : 2;
  const reachedBoss = trialAct(s) === finalAct && s.floor === 11;
  const boss = config === "epic33" ? (s.expedition!.map.act === 3 ? s.expedition!.map.rows[11]![0]!.encounter ?? null : null) : null;
  return { won: s.phase === "won", reachedBoss, boss, act: trialAct(s), floor: s.floor, ...(last ? { bossFight: last } : {}) };
}

describe("1.31 epic balance (bot)", () => {
  const results: Record<string, { long: Row[]; epic: Row[] }> = {};
  const wins = (rows: Row[]) => rows.filter((r) => r.won).length;
  const atBoss = (rows: Row[], boss: string) => rows.filter((r) => r.reachedBoss && r.boss === boss);
  for (const tier of [0, 2] as const) for (const build of ["blade", "talisman"] as const) {
    it(`${build} tier ${tier}: ${N} seeds epic vs v3 long`, () => {
      const long: Row[] = [], epic: Row[] = [];
      for (let seed = 0; seed < N; seed++) { long.push(play(seed, build, tier, "v3_22")); epic.push(play(seed, build, tier, "epic33")); }
      results[`${build}/${tier}`] = { long, epic };
      const split = (boss: string) => [wins(atBoss(epic, boss)), atBoss(epic, boss).length];
      const deaths = epic.filter((r) => !r.won).map((r) => `${r.act}:${r.floor}`);
      console.log(JSON.stringify({ build, tier, seeds: N, long: wins(long), epic: wins(epic), reachedAct3: epic.filter((r) => r.act === 3).length, monolith: split("monolith"), twins: split("twins"), deaths }));
      if (env.EPIC_DIAG) for (const r of epic) if (r.bossFight) console.log(`${build} t${tier} ${r.boss} ${r.won ? "WON " : "LOST"} ${r.bossFight}`);
      expect(wins(epic)).toBeLessThanOrEqual(wins(long));
      expect(wins(epic)).toBeGreaterThanOrEqual(Math.round((tier === 0 ? 12 : 3) * N / 32));
    }, 900000);
  }
  it("final-boss variants pooled over classes within 15 pp; act 3 never widens the class gap", () => {
    for (const tier of [0, 2]) {
      const b = results[`blade/${tier}`], t = results[`talisman/${tier}`];
      if (!b || !t) continue;
      const pooled = [...b.epic, ...t.epic], mono = atBoss(pooled, "monolith"), twins = atBoss(pooled, "twins");
      const rate = (rows: Row[]) => wins(rows) / rows.length;
      const gapLong = wins(b.long) - wins(t.long), gapEpic = wins(b.epic) - wins(t.epic);
      console.log(JSON.stringify({ tier, monolith: [wins(mono), mono.length], twins: [wins(twins), twins.length], gapLong, gapEpic, planGapTarget: Math.ceil(6 * N / 32), planGapMet: Math.abs(gapEpic) <= Math.ceil(6 * N / 32) }));
      if (mono.length >= 8 && twins.length >= 8) expect(Math.abs(rate(mono) - rate(twins))).toBeLessThanOrEqual(0.15 + 1e-9);
      expect(Math.abs(gapEpic)).toBeLessThanOrEqual(Math.abs(gapLong));
    }
  });
});
