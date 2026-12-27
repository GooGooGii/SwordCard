import { describe, it, expect } from "vitest";
import { GAME_DB } from "../../src/content";
import { createTrial, trialAction, availableRelics, type TrialAction, type TrialBuild, type TrialRelic, type TrialState } from "../../src/core/trial/run";
import { expeditionChoices, type ExpeditionMap, type ExpeditionNode } from "../../src/core/trial/expeditionMap";
import { poolV4Archetype } from "../../src/core/trial/expeditionPoolV4";
import { v5db, makeV5AdaptivePilot, v5PickCard, v5ShopAction, v5CampAction } from "../../tools/qa/trial-v5-adaptive-pilot";

/**
 * Matched-state decision regression (actual reducer, actual adaptive pilot, no forced picking).
 * Legacy v5 baseline only: this fixture does not enable the 1.40 v7 variety/expanded flags and does not prove current game balance.
 *
 * One run per case is played with the adaptive pilot until the first card-reward screen. That exact TrialState is the
 * branch point: every arm starts from the same object (HP, deck, nextUid, relics, gold, potions, floor, path, seed), so
 * the only difference between arms is the single reward action (take offer i / skip). From there each arm replays two
 * fixed routes with the same pilot policies (plain trialAction calls):
 *   held   the route that reaches the first elite (map row 4)
 *   safer  a route to the same depth that avoids every elite (prefers camp / shop / event over battle)
 * Both end when the node of the target row has been fully resolved (loot, relic and reward screens included).
 *
 * Nothing here asserts that any arm is better. It asserts the matching invariants (same pre-reward state, same held
 * route, determinism) and prints exact cards, HP, turns, potions and outcomes. Each row is ONE seeded sample, not a statistic.
 */

type Route = "held" | "safer";
const ELITE_ROW = 4;

function pathsTo(map: ExpeditionMap, from: string, depth: number): ExpeditionNode[][] {
  const out: ExpeditionNode[][] = [];
  const walk = (at: string, acc: ExpeditionNode[]) => {
    if (acc.length === depth) { out.push(acc); return; }
    for (const n of expeditionChoices(map, at)) walk(n.id, [...acc, n]);
  };
  walk(from, []);
  return out;
}

/** The first row-1 node that still leaves BOTH an elite route and an elite-free route to row 4; held/safer node ids after it. */
function planRoutes(map: ExpeditionMap) {
  const start = map.rows[0]![0]!.id;
  const all = pathsTo(map, start, ELITE_ROW);
  const elite = all.filter(p => p.at(-1)!.kind === "elite");
  const safe = all.filter(p => p.every(n => n.kind !== "elite"));
  const rank = (p: ExpeditionNode[]) => p.reduce((n, x) => n + (x.kind === "camp" ? 3 : x.kind === "shop" ? 2 : x.kind === "event" ? 1 : x.kind === "battle" ? -2 : 0), 0);
  for (const e of elite) {
    const sibling = safe.filter(p => p[0]!.id === e[0]!.id).sort((a, b) => rank(b) - rank(a))[0];
    if (sibling) return { held: e.map(n => n.id), safer: sibling.map(n => n.id), kinds: { held: e.map(n => n.kind), safer: sibling.map(n => n.kind) } };
  }
  return null;
}

type Snapshot = { hp: number; maxHp: number; gold: number; floor: number; deck: string[]; relics: string[]; potions: (string | null)[]; path: string[]; nextUid: number };
const snap = (s: TrialState): Snapshot => ({
  hp: s.hp, maxHp: s.maxHp, gold: s.gold, floor: s.floor, deck: s.deck.map(c => c.defId + (c.upgraded ? "+" : "")).sort(),
  relics: [...s.relics], potions: [...(s.potions ?? [])], path: [...s.expedition!.path], nextUid: s.nextUid,
});

type Fight = { node: string; kind: string; hpBefore: number; hpAfter: number; turns: number; potions: string[]; opening: string[]; outcome: "won" | "lost" };
type Arm = { route: Route; end: Snapshot; phase: string; fights: Fight[]; picks: string[]; log: string };

/** Reward-screen action shared by all arms after the branch: the adaptive pilot's own pick function. */
function loot(s: TrialState): TrialAction {
  return s.loot!.coins ? { type: "loot", choice: "coins" } : s.loot!.relic ? { type: "loot", choice: "relic" } : s.rewards.length ? { type: "loot", choice: "cards" }
    : s.loot!.potion ? (s.potions!.includes(null) ? { type: "lootPotion", choice: "take", slot: s.potions!.indexOf(null) } : { type: "lootPotion", choice: "skip" }) : { type: "loot", choice: "continue" };
}
const RELIC_PRIORITY: Record<string, TrialRelic[]> = {
  blade: ["spring", "furnace", "sword", "guard", "edge", "qi", "venom", "ink", "purse"],
  talisman: ["spring", "furnace", "venom", "ink", "guard", "qi", "sword", "edge", "purse"],
};

function replay(branch: TrialState, first: TrialAction, route: Route, ids: string[]): Arm {
  let s = trialAction(GAME_DB, branch, first);
  const policy = "adaptive" as const;
  let pilot = makeV5AdaptivePilot(policy);
  const fights: Fight[] = [], picks: string[] = [];
  let cur: { node: string; kind: string; hpBefore: number; turns: number; potions: string[]; opening: string[] } | null = null;
  let moves = 0;
  const done = () => s.phase === "lost" || s.phase === "won" || (s.phase === "route" && s.expedition!.path.length >= ELITE_ROW);
  while (!done() && moves++ < 4000) {
    let a: TrialAction;
    switch (s.phase) {
      case "route": {
        const want = ids[s.expedition!.path.length]!, node = expeditionChoices(s.expedition!.map, s.expedition!.path.at(-1)!).find(n => n.id === want);
        if (!node) throw Error(`route ${route}: ${want} unreachable`);
        a = { type: "travel", node: node.id };
        if (node.kind === "battle" || node.kind === "elite" || node.kind === "boss") { pilot = makeV5AdaptivePilot(policy); cur = { node: node.id, kind: node.kind, hpBefore: s.hp, turns: 0, potions: [], opening: [] }; }
        break;
      }
      case "battle":
        a = pilot(s);
        if (cur && !cur.opening.length) cur.opening = s.battle!.hand.map(c => c.defId).sort();
        if (cur) cur.turns = Math.max(cur.turns, s.battle!.turn);
        if (cur && a.type === "potion") cur.potions.push(s.potions![a.slot] ?? "?");
        break;
      case "reward": { const id = v5PickCard(s, s.rewards, policy); if (id) picks.push(id); a = { type: "reward", card: id }; break; }
      case "shop": a = v5ShopAction(s, policy); if (a.type === "shop" && a.choice === "buy") picks.push(a.card); break;
      case "camp": a = v5CampAction(s, policy); break;
      case "loot": a = loot(s); break;
      case "relic": { const o = availableRelics(s); a = { type: "relic", relic: RELIC_PRIORITY[s.build]!.find(r => o.includes(r)) ?? o[0]! }; break; }
      case "event": a = { type: "event", choice: "pass" }; break;
      default: throw Error("unexpected phase " + s.phase);
    }
    const before = s.phase;
    s = trialAction(GAME_DB, s, a);
    if (before === "battle" && s.phase !== "battle" && cur) {
      fights.push({ ...cur, hpAfter: s.hp, outcome: s.phase === "lost" ? "lost" : "won" });
      cur = null;
    }
  }
  expect(moves).toBeLessThan(4000);
  return { route, end: snap(s), phase: s.phase, fights, picks, log: s.phase === "lost" ? s.note : "" };
}

/** Plays the adaptive pilot (lane-following route, same as the full-run harness) to the first card-reward screen. */
function toFirstReward(seed: number, build: TrialBuild, ids: (map: ExpeditionMap) => string): TrialState | null {
  let s = createTrial(GAME_DB, seed, build, "expedition", 0, "v2", "v2", "epic", "v3", "v5");
  const plan = planRoutes(s.expedition!.map);
  if (!plan) return null;
  const pilot = makeV5AdaptivePilot("adaptive");
  let p = pilot;
  for (let i = 0; i < 2000 && s.phase !== "reward" && s.phase !== "lost"; i++) {
    let a: TrialAction;
    switch (s.phase) {
      case "route": a = { type: "travel", node: ids(s.expedition!.map) }; p = makeV5AdaptivePilot("adaptive"); break;
      case "battle": a = p(s); break;
      case "loot": a = loot(s); break;
      default: throw Error("unexpected phase " + s.phase);
    }
    s = trialAction(GAME_DB, s, a);
  }
  return s.phase === "reward" ? s : null;
}

const nameOf = (id: string) => v5db.cards[id]?.name ?? id;
const damageOf = (id: string) => (v5db.cards[id]?.effects ?? []).reduce((n, e) => n + (e.kind === "damage" ? e.amount * (e.hits ?? 1) : e.kind === "damage_all" ? e.amount : 0), 0);
function describeOffer(s: TrialState, id: string) {
  const d = v5db.cards[id]!, arch = poolV4Archetype(id);
  const partners = s.deck.filter(c => poolV4Archetype(c.defId) === arch && arch !== "neutral").length;
  return { id, name: d.name, cost: d.cost, type: d.type, rarity: d.rarity, archetype: arch, immediateDamage: damageOf(id), persistent: !!d.power, partnersInDeck: partners };
}

const cases: { label: string; build: TrialBuild; seeds: number[] }[] = [
  { label: "快劍 (blade)", build: "blade", seeds: [42, 43, 44, 45, 46, 47, 48, 49, 50, 51, 52, 53, 54] },
  { label: "符師 (talisman)", build: "talisman", seeds: [42, 43, 44, 45, 46, 47, 48, 49, 50, 51, 52, 53, 54] },
];

describe("matched-state reward decision tradeoff (actual reducer, adaptive pilot)", () => {
  for (const c of cases) {
    it(`${c.label}: burst vs synergy vs skip, held elite route vs safer route`, () => {
      const wanted = c.label.startsWith("快劍") ? 2 : 1; // report the first two valid blade seeds, first valid talisman seed (+ one spare for each)
      let found = 0;
      for (const seed of c.seeds) {
        if (found >= wanted) break;
        const fresh = createTrial(GAME_DB, seed, c.build, "expedition", 0, "v2", "v2", "epic", "v3", "v5");
        const plan = planRoutes(fresh.expedition!.map);
        if (!plan) continue;
        // pre-branch route: first node of the shared prefix (identical for held and safer by construction)
        const branch = toFirstReward(seed, c.build, () => plan.held[0]!);
        if (!branch) continue;
        const offers = [...new Set(branch.rewards)];
        if (offers.length < 2) continue;
        found++;

        // Matched-state check: every arm starts from the SAME object, replay twice to prove determinism.
        const before = snap(branch);
        const described = offers.map(id => describeOffer(branch, id));
        const burst = [...described].sort((x, y) => y.immediateDamage - x.immediateDamage)[0]!;
        const synergyPool = described.filter(d => d.id !== burst.id && (d.persistent || d.partnersInDeck > 0));
        const synergy = synergyPool.sort((x, y) => (y.partnersInDeck + +y.persistent) - (x.partnersInDeck + +x.persistent))[0] ?? null;
        const arms = [...offers.map(id => ({ label: id === burst.id ? "burst" : id === synergy?.id ? "synergy" : "other", card: id as string | null })), { label: "skip", card: null as string | null }];

        const rows: unknown[] = [];
        for (const arm of arms) {
          for (const route of ["held", "safer"] as Route[]) {
            const ids = plan[route];
            const first: TrialAction = { type: "reward", card: arm.card };
            const r1 = replay(branch, first, route, ids), r2 = replay(branch, first, route, ids);
            expect(r2).toEqual(r1); // deterministic from identical state
            expect(snap(branch)).toEqual(before); // reducer never mutated the shared branch state
            expect(r1.end.path).toEqual(ids); // exact route held
            if (arm.card) expect(r1.end.deck.length).toBeGreaterThanOrEqual(before.deck.length);
            rows.push({
              arm: arm.label, card: arm.card ? `${arm.card} ${nameOf(arm.card)}` : null, route,
              hp: `${r1.end.hp}/${r1.end.maxHp}`, gold: r1.end.gold, relics: r1.end.relics, potionsLeft: r1.end.potions, deckSize: r1.end.deck.length,
              laterPicks: r1.picks, phase: r1.phase, note: r1.log,
              fights: r1.fights.map(f => `${f.kind}:${f.hpBefore}->${f.hpAfter} turns=${f.turns} potions=[${f.potions}] opening=[${f.opening}] ${f.outcome}`),
            });
          }
        }
        console.log("DECISION_TRADEOFF " + JSON.stringify({
          case: c.label, seed, routes: { held: plan.kinds.held, safer: plan.kinds.safer }, preReward: before, offers: described,
          labels: { burst: burst.id, synergy: synergy?.id ?? "none offered with partners/power" }, rows,
        }, null, 1));
      }
      expect(found).toBeGreaterThan(0);
    }, 240000);
  }
});
