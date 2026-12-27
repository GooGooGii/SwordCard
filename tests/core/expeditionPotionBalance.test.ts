import { describe, expect, it } from "vitest";
import { GAME_DB } from "../../src/content";
import { canPlay, effectiveCard, endTurn, usePotion } from "../../src/core/battle";
import type { ExpeditionChallengeLevel } from "../../src/core/trial/expeditionChallenge";
import { expeditionChoices } from "../../src/core/trial/expeditionMap";
import { TRIAL_POTION_IDS, trialPotionUseError, type TrialPotionId } from "../../src/core/trial/expeditionPotions";
import { availableRelics, createTrial, trialAction, trialDb, type TrialAction, type TrialBuild, type TrialState } from "../../src/core/trial/run";
import type { BattleState } from "../../src/core/types";

/**
 * Potion balance audit for the expedition. Two agents walk the same seed, route, relic, reward, shop and camp
 * policy; the only difference is the potion policy:
 *   skip - declines every potion offered as loot
 *   use  - takes potions while a slot is free and spends them conservatively (see potionPlan)
 * "legacy" is a third control with no potion inventory at all (the pre-potion save shape); it must be
 * indistinguishable from "skip", which pins the normal baseline without storing magic numbers.
 * Nothing here asserts that either agent wins: outcomes are measured and reported, never assumed.
 */
type Mode = "legacy" | "skip" | "use";
const db = trialDb(GAME_DB, true);
const choices = (s: TrialState) => expeditionChoices(s.expedition!.map, s.expedition!.path.at(-1) ?? "0:1");
const SEEDS = Array.from({ length: 16 }, (_, i) => i);
const BUILDS: TrialBuild[] = ["blade", "talisman"];

// Potion policy knobs. Heal needs 6 missing HP (its full value); the rest must prevent real damage in a lookahead.
const HEAL_MISSING = 6, HEAL_HP_FRAC = 0.5, DANGER_FRAC = 0.35;
const GUARD_MIN_SAVE = 6, WEAK_MIN_SAVE = 5, STRONG_HIT = 10, CLEANSE_MIN_POISON = 2, QI_MIN_SCORE = 12;

type Forecast = { attackLoss: number; poisonLoss: number; strongest: { index: number; raw: number } | null; lethal: boolean };
/** What really happens if the turn ended now: the production endTurn run on a clone of the battle. */
function forecast(b: BattleState): Forecast {
  const step = endTurn(db, structuredClone(b));
  let attackLoss = 0, poisonLoss = 0;
  let strongest: Forecast["strongest"] = null;
  for (const e of step.events) {
    if (e.type !== "damage" || e.target.side !== "party") continue;
    if (e.source?.side === "enemy") {
      attackLoss += e.amount;
      const raw = e.amount + e.blocked;
      if (!strongest || raw > strongest.raw) strongest = { index: e.source.index, raw };
    } else poisonLoss += e.amount;
  }
  return { attackLoss, poisonLoss, strongest, lethal: step.state.outcome === "lost" };
}

type Pick = { uid: number; target: number | null; score: number };
function chooseCard(b: BattleState): Pick | null {
  const hero = b.party[0]!;
  const foes = b.enemies.map((e, i) => ({ e, i })).filter(x => !x.e.dead).sort((p, q) => p.e.hp + p.e.block - (q.e.hp + q.e.block) || p.i - q.i);
  let f: Forecast | undefined;
  const loss = () => (f ??= forecast(b)).attackLoss;
  let best: Pick | null = null;
  for (const c of b.hand) {
    const def = effectiveCard(db, b, c);
    const target = def.target === "enemy" ? foes[0]?.i ?? null : def.target === "ally" ? 0 : null;
    if (canPlay(db, b, c.uid, target)) continue;
    const foe = target !== null && def.target === "enemy" ? b.enemies[target] : undefined;
    let damage = 0, guard = 0, heal = 0, bonus = def.cost === 0 ? 14 : 0;
    for (const e of def.effects) {
      if (e.kind === "damage") damage += e.amount * (e.hits ?? 1);
      else if (e.kind === "damage_all") damage += e.amount * foes.length;
      else if (e.kind === "detonate") damage += (foe?.status.poison ?? 0) * e.multiplier;
      else if (e.kind === "block") guard += e.amount;
      else if (e.kind === "heal") heal += e.amount;
      else if (e.kind === "draw") bonus += 2;
      else if (e.kind === "stack") bonus += 3 * e.amount;
      else if (e.kind === "cleanse" && hero.status.poison > 0) bonus += 6;
      else if (e.kind === "apply") bonus += e.status === "poison" ? 3 : 2;
    }
    let score = damage + bonus + Math.min(heal, hero.maxHp - hero.hp) * 1.5;
    if (foe && damage >= foe.hp + foe.block) score += 40;
    if (guard > 0 && loss() > 0) score += 10 + Math.min(guard, loss());
    if (score > 0 && (!best || score > best.score)) best = { uid: c.uid, target, score };
  }
  return best;
}

const usePot = (slot: number, target: number | null): TrialAction => ({ type: "potion", slot, target });
/** Conservative end-of-turn potion use. Returns null when holding is better. */
function potionPlan(s: TrialState): TrialAction | null {
  const b = s.battle!, hero = b.party[0]!, inv = s.potions!;
  if (inv.every(x => !x)) return null;
  const slot = (id: TrialPotionId) => inv.indexOf(id);
  const f = forecast(b), base = f.attackLoss + f.poisonLoss;
  const danger = f.lethal || hero.hp - base <= Math.ceil(hero.maxHp * DANGER_FRAC);
  const effect = (sl: number, target: number | null) => {
    const g = forecast(usePotion(db, structuredClone(b), sl, target).state);
    return { saved: base - g.attackLoss - g.poisonLoss, rescued: f.lethal && !g.lethal };
  };
  const cleanse = slot("tr_potion_cleanse");
  if (cleanse >= 0 && hero.status.poison >= CLEANSE_MIN_POISON) return usePot(cleanse, null);
  const weak = slot("tr_potion_weak");
  if (weak >= 0 && f.strongest && f.strongest.raw >= STRONG_HIT && f.attackLoss > 0) {
    const foe = b.enemies[f.strongest.index];
    if (foe && !foe.dead && foe.status.weak === 0) {
      const r = effect(weak, f.strongest.index);
      if (r.saved >= WEAK_MIN_SAVE || r.rescued || (danger && r.saved > 0)) return usePot(weak, f.strongest.index);
    }
  }
  const guard = slot("tr_potion_guard");
  if (guard >= 0 && f.attackLoss > 0) {
    const r = effect(guard, null);
    if (r.saved >= GUARD_MIN_SAVE || r.rescued || (danger && r.saved > 0)) return usePot(guard, null);
  }
  const herb = slot("tr_potion_herb");
  if (herb >= 0 && hero.maxHp - hero.hp >= HEAL_MISSING && (hero.hp <= Math.ceil(hero.maxHp * HEAL_HP_FRAC) || danger)) return usePot(herb, 0);
  return null;
}

function decide(s: TrialState, mode: Mode): TrialAction {
  const b = s.battle!;
  const pick = chooseCard(b);
  if (pick) return { type: "play", uid: pick.uid, target: pick.target };
  if (mode === "use" && s.potions) {
    const qi = s.potions.indexOf("tr_potion_qi");
    if (qi >= 0) {
      const alt = chooseCard({ ...b, qi: b.qi + 1 });
      if (alt && alt.score >= QI_MIN_SCORE) return usePot(qi, null);
    }
    const p = potionPlan(s);
    if (p) return p;
  }
  return { type: "endTurn" };
}

type Run = {
  seed: number; build: TrialBuild; mode: Mode; finished: boolean; won: boolean; hp: number; gold: number; turns: number;
  deck: string[]; visits: string[]; trace: string[]; offered: string[]; taken: number; skippedFull: number;
  used: Record<TrialPotionId, number>; left: number; maxHeld: number; violations: string[];
};
const zeroUsed = () => Object.fromEntries(TRIAL_POTION_IDS.map(id => [id, 0])) as Record<TrialPotionId, number>;

function playRoute(seed: number, build: TrialBuild, mode: Mode, level: ExpeditionChallengeLevel = 0): Run {
  let s: TrialState = createTrial(GAME_DB, seed, build, "expedition", level);
  if (mode === "legacy") { const { potions: _p, ...old } = s; s = old; }
  const side = seed % 3;
  const run: Run = { seed, build, mode, finished: false, won: false, hp: 0, gold: 0, turns: 0, deck: [], visits: [], trace: [], offered: [],
    taken: 0, skippedFull: 0, used: zeroUsed(), left: 0, maxHeld: 0, violations: [] };
  const bad = (m: string) => run.violations.push(`${build}/${seed}/${mode}: ${m}`);
  const held = (x: TrialState) => x.potions?.filter(Boolean).length ?? 0;

  const perform = (a: TrialAction): TrialState => {
    const before = s, b0 = before.battle, hero0 = b0?.party[0];
    let id: TrialPotionId | null = null;
    if (a.type === "play" && b0) { const r = canPlay(db, b0, a.uid, a.target); if (r) bad("illegal play: " + r); }
    if (a.type === "potion") {
      id = before.potions?.[a.slot] ?? null;
      const r = before.potions && b0 ? trialPotionUseError(db, b0, before.potions, a.slot, a.target) : "no inventory";
      if (r) bad("illegal potion: " + r);
    }
    const foeWeak0 = a.type === "potion" && a.target !== null ? b0?.enemies[a.target]?.status.weak ?? 0 : 0;
    const next = trialAction(GAME_DB, before, a);
    const delta = held(next) - held(before);
    const want = a.type === "potion" ? -1 : a.type === "lootPotion" && a.choice === "take" ? 1 : 0;
    if (delta !== want) bad(`${a.type} changed held potions by ${delta}, expected ${want}`);
    if (next.potions && (next.potions.length !== 3 || next.potions.some(x => x !== null && !(TRIAL_POTION_IDS as readonly string[]).includes(x)))) bad("malformed potion slots");
    if (!(next.hp >= 0 && next.hp <= next.maxHp)) bad("hp out of range " + next.hp);
    if (next.gold < 0) bad("negative gold");
    run.maxHeld = Math.max(run.maxHeld, held(next));
    const nb = next.battle, hero1 = nb?.party[0];
    if (next.phase === "battle" && nb && next.potions && JSON.stringify(nb.potions) !== JSON.stringify(next.potions)) bad("battle and run potion slots diverged");
    if (a.type === "endTurn") run.turns++;
    if (a.type === "potion" && id && hero0 && hero1 && b0 && nb) {
      run.used[id]++;
      if (id === "tr_potion_herb" && !(hero1.hp - hero0.hp === Math.min(6, hero0.maxHp - hero0.hp) && hero0.maxHp - hero0.hp >= 6)) bad("heal wasted or used below 6 missing HP");
      if (id === "tr_potion_guard" && !(hero1.block > hero0.block)) bad("guard potion added no block");
      if (id === "tr_potion_cleanse" && !(hero0.status.poison > 0 && hero1.status.poison === 0)) bad("cleanse without poison or failed to clear it");
      if (id === "tr_potion_qi" && nb.qi !== b0.qi + 1) bad("qi potion did not add exactly 1 qi");
      if (id === "tr_potion_weak" && !(a.target !== null && nb.enemies[a.target]!.status.weak > foeWeak0)) bad("weak potion did not weaken the target");
    }
    if (a.type === "play" || a.type === "endTurn" || a.type === "potion") {
      run.trace.push([a.type, a.type === "play" ? a.uid : "", next.phase, next.hp, nb?.turn ?? 0, nb?.qi ?? 0, hero1?.block ?? 0, nb?.enemies.map(e => e.hp).join("/") ?? ""].join("|"));
    }
    return next;
  };

  for (let i = 0; i < 2500 && s.phase !== "won" && s.phase !== "lost"; i++) {
    switch (s.phase) {
      case "route": {
        const nodes = choices(s), n = nodes.find(x => x.lane === side) ?? nodes[0]!;
        run.visits.push(`${n.id}|${s.gold}|${s.deck.map(c => c.defId).join(",")}`);
        s = perform({ type: "travel", node: n.id });
        break;
      }
      case "battle": s = perform(decide(s, mode)); break;
      case "loot": {
        const l = s.loot!;
        if (l.potion && mode !== "legacy") {
          run.offered.push(`${s.expedition!.path.at(-1)}:${l.potion}`);
          const room = mode === "use" && !!s.potions?.includes(null);
          if (mode === "use" && !room) run.skippedFull++;
          if (room) run.taken++;
          s = perform({ type: "lootPotion", choice: room ? "take" : "skip" });
          break;
        }
        s = perform({ type: "loot", choice: l.coins ? "coins" : l.relic ? "relic" : s.rewards.length ? "cards" : "continue" });
        break;
      }
      case "relic": s = perform({ type: "relic", relic: availableRelics(s)[0]! }); break;
      case "reward": {
        const priority = build === "blade" ? ["tr_split", "tr_sweep", "tr_gust", "tr_reed"] : ["tr_ash", "tr_ink", "tr_flare", "tr_reed"];
        s = perform({ type: "reward", card: priority.find(c => s.rewards.includes(c)) ?? null });
        break;
      }
      case "shop": {
        const buy = s.shop!.offers.find(x => !x.sold && x.price <= s.gold);
        s = perform(buy ? { type: "shop", choice: "buy", card: buy.id } : { type: "shop", choice: "leave" });
        break;
      }
      case "camp": s = perform({ type: "camp", choice: "rest" }); break;
      case "event": s = perform({ type: "event", choice: "pass" }); break;
    }
  }
  run.finished = s.phase === "won" || s.phase === "lost";
  run.won = s.phase === "won";
  run.hp = run.won ? s.hp : 0; // deaths count as zero
  run.gold = s.gold;
  run.deck = s.deck.map(c => c.defId);
  run.left = held(s);
  return run;
}

type Pair = { build: TrialBuild; seed: number; skip: Run; use: Run; legacy: Run };
let cache: Pair[] | undefined;
const audit = () => cache ??= BUILDS.flatMap(build => SEEDS.map(seed => ({
  build, seed, skip: playRoute(seed, build, "skip"), use: playRoute(seed, build, "use"), legacy: playRoute(seed, build, "legacy"),
})));

// Challenge tiers: the same paired skip/use policy on the same 32 seed+build routes. Legacy is a normal-only control.
type TierPair = Omit<Pair, "legacy">;
const tierCache = new Map<ExpeditionChallengeLevel, TierPair[]>();
const auditTier = (level: ExpeditionChallengeLevel): TierPair[] => {
  let rows = tierCache.get(level);
  if (!rows) {
    rows = BUILDS.flatMap(build => SEEDS.map(seed => ({ build, seed, skip: playRoute(seed, build, "skip", level), use: playRoute(seed, build, "use", level) })));
    tierCache.set(level, rows);
  }
  return rows;
};

const mean = (xs: number[]) => xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0;
const r2 = (n: number) => Math.round(n * 100) / 100;
function summarize(rows: TierPair[]) {
  const delta = rows.map(r => r.use.hp - r.skip.hp);
  const usedAny = rows.filter(r => Object.values(r.use.used).some(n => n > 0));
  const usedTotal = zeroUsed();
  rows.forEach(r => TRIAL_POTION_IDS.forEach(id => { usedTotal[id] += r.use.used[id]; }));
  const differs = (r: TierPair) => r.use.won !== r.skip.won || r.use.hp !== r.skip.hp || r.use.turns !== r.skip.turns;
  return {
    routes: rows.length,
    skip: { wins: rows.filter(r => r.skip.won).length, meanHp: r2(mean(rows.map(r => r.skip.hp))), meanTurns: r2(mean(rows.map(r => r.skip.turns))), meanNodes: r2(mean(rows.map(r => r.skip.visits.length))) },
    use: { wins: rows.filter(r => r.use.won).length, meanHp: r2(mean(rows.map(r => r.use.hp))), meanTurns: r2(mean(rows.map(r => r.use.turns))), meanNodes: r2(mean(rows.map(r => r.use.visits.length))) },
    paired: {
      bothWin: rows.filter(r => r.use.won && r.skip.won).length, bothLose: rows.filter(r => !r.use.won && !r.skip.won).length,
      useOnlyWins: rows.filter(r => r.use.won && !r.skip.won).length, skipOnlyWins: rows.filter(r => !r.use.won && r.skip.won).length,
      hpDeltaMean: r2(mean(delta)), hpBetter: delta.filter(d => d > 0).length, hpWorse: delta.filter(d => d < 0).length, hpSame: delta.filter(d => d === 0).length,
    },
    potions: {
      offeredPerRoute: r2(mean(rows.map(r => r.use.offered.length))), takenPerRoute: r2(mean(rows.map(r => r.use.taken))),
      usedPerRoute: r2(mean(rows.map(r => Object.values(r.use.used).reduce((a, b) => a + b, 0)))), leftUnusedPerRoute: r2(mean(rows.map(r => r.use.left))),
      skippedBecauseFullPerRoute: r2(mean(rows.map(r => r.use.skippedFull))), usedByType: usedTotal,
    },
    choicesMatter: { routesUsingAny: usedAny.length, routesWhereResultDiffers: rows.filter(differs).length, routesWhereOutcomeFlips: rows.filter(r => r.use.won !== r.skip.won).length },
  };
}

describe("expedition potion balance audit", () => {
  it("walks 16 blade + 16 talisman paired routes to a result with only legal, effective actions", () => {
    const rows = audit();
    expect(rows).toHaveLength(32);
    expect(rows.filter(r => r.build === "blade")).toHaveLength(16);
    expect(rows.filter(r => r.build === "talisman")).toHaveLength(16);
    for (const r of rows) for (const run of [r.skip, r.use, r.legacy]) {
      expect(run.finished, `${run.build}/${run.seed}/${run.mode} reached a result`).toBe(true);
      expect(run.violations).toEqual([]);
      expect(run.hp).toBeGreaterThanOrEqual(0);
      expect(run.won ? run.hp : 0).toBe(run.hp);
    }
  }, 30_000);

  it("keeps the normal no-potion baseline exact and replays deterministically", () => {
    for (const r of audit()) {
      // Declining potions must be indistinguishable from a save that has no potion inventory at all.
      const strip = (x: Run) => ({ won: x.won, hp: x.hp, gold: x.gold, turns: x.turns, deck: x.deck, visits: x.visits, trace: x.trace });
      expect(strip(r.skip), `${r.build}/${r.seed} skip vs legacy`).toEqual(strip(r.legacy));
    }
    for (const r of audit().filter(x => x.seed < 4)) {
      expect(playRoute(r.seed, r.build, "skip")).toEqual(r.skip);
      expect(playRoute(r.seed, r.build, "use")).toEqual(r.use);
    }
  }, 30_000);

  it("shares route, deck, gold and loot offers between paired agents until one of them stops", () => {
    for (const r of audit()) {
      const n = Math.min(r.skip.visits.length, r.use.visits.length), m = Math.min(r.skip.offered.length, r.use.offered.length);
      expect(r.use.visits.slice(0, n), `${r.build}/${r.seed} visits`).toEqual(r.skip.visits.slice(0, n));
      expect(r.use.offered.slice(0, m), `${r.build}/${r.seed} offers`).toEqual(r.skip.offered.slice(0, m));
      if (r.skip.finished && r.use.finished && r.skip.won && r.use.won) {
        expect(r.use.deck).toEqual(r.skip.deck);
        expect(r.use.gold).toBe(r.skip.gold);
      }
    }
  }, 30_000);

  it("conserves potions: every offer is taken or declined, every taken potion is used or still held", () => {
    for (const r of audit()) {
      const used = Object.values(r.use.used).reduce((a, b) => a + b, 0);
      expect(r.use.taken, `${r.build}/${r.seed}`).toBe(used + r.use.left);
      expect(r.use.offered.length).toBe(r.use.taken + r.use.skippedFull);
      expect(r.use.maxHeld).toBeLessThanOrEqual(3);
      expect(r.use.left).toBeLessThanOrEqual(3);
      // The skip agent never holds anything.
      expect(r.skip.taken).toBe(0);
      expect(r.skip.maxHeld).toBe(0);
      expect(Object.values(r.skip.used).every(n => n === 0)).toBe(true);
    }
  }, 30_000);

  it("reports paired win/loss, HP (deaths as zero), turns and potion economy without assuming a result", () => {
    const rows = audit();
    const report = { all: summarize(rows), blade: summarize(rows.filter(r => r.build === "blade")), talisman: summarize(rows.filter(r => r.build === "talisman")) };
    expect(report.all.paired.bothWin + report.all.paired.bothLose + report.all.paired.useOnlyWins + report.all.paired.skipOnlyWins).toBe(32);
    expect(report.all.paired.hpBetter + report.all.paired.hpWorse + report.all.paired.hpSame).toBe(32);
    expect(report.blade.routes + report.talisman.routes).toBe(report.all.routes);
    console.log("Expedition potion balance " + JSON.stringify(report));
    const env = (globalThis as unknown as { process?: { env?: Record<string, string> } }).process?.env;
    if (env?.SWORDCARD_BENCHMARK) {
      console.log("Expedition potion routes " + JSON.stringify(rows.map(r => ({
        build: r.build, seed: r.seed, skip: { won: r.skip.won, hp: r.skip.hp, turns: r.skip.turns, nodes: r.skip.visits.length },
        use: { won: r.use.won, hp: r.use.hp, turns: r.use.turns, nodes: r.use.visits.length, offered: r.use.offered, used: r.use.used, left: r.use.left },
      }))));
    }
  }, 30_000);

  // Challenge tiers reuse the exact policy above. These checks are about legality and pairing only:
  // whether a tier is harder or easier is reported, never asserted.
  for (const level of [1, 2, 3] as const) {
    it(`audits 32 paired routes on challenge tier ${level} with only legal, effective actions`, () => {
      const rows = auditTier(level);
      expect(rows).toHaveLength(32);
      expect(rows.filter(r => r.build === "blade")).toHaveLength(16);
      expect(rows.filter(r => r.build === "talisman")).toHaveLength(16);
      for (const r of rows) for (const run of [r.skip, r.use]) {
        expect(run.finished, `t${level} ${run.build}/${run.seed}/${run.mode} reached a result`).toBe(true);
        expect(run.violations).toEqual([]);
        expect(run.won ? run.hp : 0).toBe(run.hp);
      }
      for (const r of rows) {
        // Same route and offers as the paired agent until one stops, and the skip agent never holds a potion.
        const n = Math.min(r.skip.visits.length, r.use.visits.length), m = Math.min(r.skip.offered.length, r.use.offered.length);
        expect(r.use.visits.slice(0, n), `t${level} ${r.build}/${r.seed} visits`).toEqual(r.skip.visits.slice(0, n));
        expect(r.use.offered.slice(0, m), `t${level} ${r.build}/${r.seed} offers`).toEqual(r.skip.offered.slice(0, m));
        expect(r.skip.taken).toBe(0);
        expect(r.use.taken).toBe(Object.values(r.use.used).reduce((a, b) => a + b, 0) + r.use.left);
        expect(r.use.maxHeld).toBeLessThanOrEqual(3);
      }
    }, 120_000);
  }

  it("shares seeds, builds and routes across tiers and reports paired results by tier without assuming one", () => {
    const tiers = ([0, 1, 2, 3] as const).map(level => ({ level, rows: level === 0 ? audit() : auditTier(level) }));
    for (const { rows } of tiers) {
      expect(rows.map(r => `${r.build}/${r.seed}`)).toEqual(tiers[0]!.rows.map(r => `${r.build}/${r.seed}`));
      const p = summarize(rows).paired;
      expect(p.bothWin + p.bothLose + p.useOnlyWins + p.skipOnlyWins).toBe(32);
      expect(p.hpBetter + p.hpWorse + p.hpSame).toBe(32);
    }
    const report = Object.fromEntries(tiers.map(({ level, rows }) => [`tier${level}`, {
      all: summarize(rows), blade: summarize(rows.filter(r => r.build === "blade")), talisman: summarize(rows.filter(r => r.build === "talisman")),
    }]));
    console.log("Expedition potion balance by challenge tier " + JSON.stringify(report));
  }, 360_000);
});
