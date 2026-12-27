import { describe, it, expect } from "vitest";
import { GAME_DB } from "../../src/content";
import { createTrial, trialAction, availableRelics, type TrialAction, type TrialBuild, type TrialRelic, type TrialState } from "../../src/core/trial/run";
import { expeditionChoices, type ExpeditionMap, type ExpeditionNode } from "../../src/core/trial/expeditionMap";
import { poolV4Archetype } from "../../src/core/trial/expeditionPoolV4";
import { v5db, makeV5AdaptivePilot, v5PickCard, v5ShopAction, v5CampAction } from "../../tools/qa/trial-expansion-v5-adaptive-pilot";
import { v7db, makeV7AdaptivePilot, v7PickCard, v7ShopAction, v7CampAction } from "../../tools/qa/trial-expansion-v7-adaptive-pilot";

/**
 * Matched-state reward decision regression against the CURRENT 1.40 expansion flags (actual reducer, actual expansion
 * adaptive pilots, no forced picking). The legacy v5 baseline lives in expeditionDecisionTradeoff.test.ts and is untouched;
 * nothing printed there is evidence for this file and nothing here is evidence for it.
 *
 * Flag reality (createTrial guard in src/core/trial/run.ts): poolSet "v7" is martial-only, and blade/talisman cannot take
 * "v7" (createTrial throws). The shipped TrialScreen therefore creates, per build:
 *   martial          createTrial(GAME_DB, seed, "martial",  "expedition", 0, "v2","v2","epic","v3","v7","choice","variety","variety","expanded")  + trial-expansion-v7-adaptive-pilot
 *   blade / talisman createTrial(GAME_DB, seed, build,      "expedition", 0, "v2","v2","epic","v3","v5","choice","variety","variety","expanded")  + trial-expansion-v5-adaptive-pilot (its db is trialDb(...,"v5","variety","variety","expanded"))
 * So the blade/talisman rows are the current expansion-flag runs of those builds (poolSet v5), NOT v7-pool runs; the martial row is the only true v7.
 *
 * One run per case is played with that case's expansion pilot until the first card-reward screen. That exact TrialState is the
 * branch point: every arm starts from the same object (HP, deck, nextUid, relics, gold, potions, floor, path, seed), so the only
 * difference between arms is the single reward action (take real offer i / skip). From there each arm replays two fixed routes
 * with the same pilot policies (plain trialAction calls):
 *   held   the route that reaches the first elite (map row 4)
 *   safer  a route to the same depth that avoids every elite (prefers camp / shop / event over battle)
 * Both end when the node of the target row is fully resolved (loot, relic and reward screens included).
 *
 * Nothing asserts that any arm is better. It asserts matching invariants (same pre-reward state, same held route, determinism,
 * deep input immutability) and prints exact cards, HP, deck, opening hand, turns, potions, routes and outcomes. Each row is ONE
 * seeded sample, not a statistic.
 */

type Route = "held" | "safer";
const ELITE_ROW = 4;

type Kit = {
  label: string; build: TrialBuild; flags: string; poolSet: "v5" | "v7"; seeds: number[]; wanted: number;
  pilot: () => (s: TrialState) => TrialAction;
  pick: (s: TrialState, offers: readonly string[]) => string | null;
  shop: (s: TrialState) => TrialAction;
  camp: (s: TrialState) => TrialAction;
  relics: TrialRelic[];
  cards: Record<string, { name: string; cost: number; type: string; rarity?: string; power?: unknown; effects: { kind: string; amount?: number; hits?: number }[] }>;
};
const create = (seed: number, build: TrialBuild, poolSet: "v5" | "v7") =>
  createTrial(GAME_DB, seed, build, "expedition", 0, "v2", "v2", "epic", "v3", poolSet, "choice", "variety", "variety", "expanded");

const V5_PRIORITY = { blade: ["spring", "furnace", "sword", "guard", "edge", "qi", "venom", "ink", "purse"], talisman: ["spring", "furnace", "venom", "ink", "guard", "qi", "sword", "edge", "purse"] } as Record<string, TrialRelic[]>;
const V7_PRIORITY: TrialRelic[] = ["spring", "furnace", "weavebelt", "whetstone", "prayerbeads", "satchel", "flint", "venom", "guard", "sword", "bamboobook", "cloudmedal", "windlamp", "qi", "merchantseal", "ink", "edge", "purse"];
const v5kit = (label: string, build: "blade" | "talisman", seeds: number[], wanted: number): Kit => ({
  label, build, poolSet: "v5", seeds, wanted, flags: `"v2","v2","epic","v3","v5","choice","variety","variety","expanded"`,
  pilot: () => makeV5AdaptivePilot("adaptive"), pick: (s, o) => v5PickCard(s, o, "adaptive"), shop: s => v5ShopAction(s, "adaptive"), camp: s => v5CampAction(s, "adaptive"),
  relics: V5_PRIORITY[build]!, cards: v5db.cards as Kit["cards"],
});
const kits: Kit[] = [
  v5kit("快劍 (blade, expansion flags v5 pool)", "blade", [42, 43, 44, 45, 46, 47, 48, 49, 50, 51, 52, 53, 54], 2),
  v5kit("符師 (talisman, expansion flags v5 pool)", "talisman", [42, 43, 44, 45, 46, 47, 48, 49, 50, 51, 52, 53, 54], 1),
  {
    label: "武僧 (martial, true v7 pool)", build: "martial", poolSet: "v7", seeds: [42, 43, 44, 45, 46, 47, 48, 49, 50, 51, 52, 53, 54], wanted: 1,
    flags: `"v2","v2","epic","v3","v7","choice","variety","variety","expanded"`,
    pilot: () => makeV7AdaptivePilot("adaptive"), pick: (s, o) => v7PickCard(s, o, "adaptive"), shop: s => v7ShopAction(s, "adaptive"), camp: s => v7CampAction(s, "adaptive"),
    relics: V7_PRIORITY, cards: v7db.cards as Kit["cards"],
  },
];

function pathsTo(map: ExpeditionMap, from: string, depth: number): ExpeditionNode[][] {
  const out: ExpeditionNode[][] = [];
  const walk = (at: string, acc: ExpeditionNode[]) => {
    if (acc.length === depth) { out.push(acc); return; }
    for (const n of expeditionChoices(map, at)) walk(n.id, [...acc, n]);
  };
  walk(from, []);
  return out;
}

/** A shared row-1 BATTLE node (so a first reward screen exists) that still leaves both an elite route and an elite-free route to row 4. */
function planRoutes(map: ExpeditionMap) {
  const start = map.rows[0]![0]!.id;
  const all = pathsTo(map, start, ELITE_ROW);
  const elite = all.filter(p => p.at(-1)!.kind === "elite" && p[0]!.kind === "battle");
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

function deepFreeze<T>(x: T): T {
  if (x && typeof x === "object" && !Object.isFrozen(x)) { Object.freeze(x); for (const v of Object.values(x as object)) deepFreeze(v); }
  return x;
}

type Fight = { node: string; kind: string; hpBefore: number; hpAfter: number; turns: number; potions: string[]; opening: string[]; outcome: "won" | "lost" };
type Arm = { route: Route; end: Snapshot; phase: string; fights: Fight[]; picks: string[]; log: string };

function loot(s: TrialState): TrialAction {
  return s.loot!.coins ? { type: "loot", choice: "coins" } : s.loot!.relic ? { type: "loot", choice: "relic" } : s.rewards.length ? { type: "loot", choice: "cards" }
    : s.loot!.potion ? (s.potions!.includes(null) ? { type: "lootPotion", choice: "take", slot: s.potions!.indexOf(null) } : { type: "lootPotion", choice: "skip" }) : { type: "loot", choice: "continue" };
}

function replay(kit: Kit, branch: TrialState, first: TrialAction, route: Route, ids: string[]): Arm {
  let s = trialAction(GAME_DB, branch, first);
  let pilot = kit.pilot();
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
        if (node.kind === "battle" || node.kind === "elite" || node.kind === "boss") { pilot = kit.pilot(); cur = { node: node.id, kind: node.kind, hpBefore: s.hp, turns: 0, potions: [], opening: [] }; }
        break;
      }
      case "battle":
        a = pilot(s);
        if (cur && !cur.opening.length) cur.opening = s.battle!.hand.map(c => c.defId).sort();
        if (cur) cur.turns = Math.max(cur.turns, s.battle!.turn);
        if (cur && a.type === "potion") cur.potions.push(s.potions![a.slot] ?? "?");
        break;
      case "reward": { const id = kit.pick(s, s.rewards); if (id) picks.push(id); a = { type: "reward", card: id }; break; }
      case "shop": a = kit.shop(s); if (a.type === "shop" && a.choice === "buy") picks.push(a.card); break;
      case "camp": a = kit.camp(s); break;
      case "loot": a = loot(s); break;
      case "relic": { const o = availableRelics(s); a = { type: "relic", relic: kit.relics.find(r => o.includes(r)) ?? o[0]! }; break; }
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

/** Plays the case's adaptive pilot over the shared first (battle) node to the first card-reward screen. */
function toFirstReward(kit: Kit, seed: number, firstNode: string): TrialState | null {
  let s = create(seed, kit.build, kit.poolSet);
  let p = kit.pilot();
  for (let i = 0; i < 2000 && s.phase !== "reward" && s.phase !== "lost"; i++) {
    let a: TrialAction;
    switch (s.phase) {
      case "route": a = { type: "travel", node: firstNode }; p = kit.pilot(); break;
      case "battle": a = p(s); break;
      case "loot": a = loot(s); break;
      default: return null; // anything else before the first reward (event, relic...) is not a clean matched branch
    }
    s = trialAction(GAME_DB, s, a);
  }
  return s.phase === "reward" ? s : null;
}

function describeOffer(kit: Kit, s: TrialState, id: string) {
  const d = kit.cards[id]!, arch = poolV4Archetype(id);
  const partners = s.deck.filter(c => poolV4Archetype(c.defId) === arch && arch !== "neutral").length;
  const immediateDamage = (d.effects ?? []).reduce((n, e) => n + (e.kind === "damage" ? (e.amount ?? 0) * (e.hits ?? 1) : e.kind === "damage_all" ? (e.amount ?? 0) : 0), 0);
  return { id, name: d.name, cost: d.cost, type: d.type, rarity: d.rarity, archetype: arch, immediateDamage, persistent: !!d.power, partnersInDeck: partners };
}

describe("matched-state reward decision tradeoff, current 1.40 expansion flags (actual reducer, expansion adaptive pilot)", () => {
  for (const kit of kits) {
    it(`${kit.label}: every real offer + skip, held elite route vs safer route`, () => {
      // the flags string printed below is exactly what create() passes after (…, "expedition", 0,)
      let found = 0;
      for (const seed of kit.seeds) {
        if (found >= kit.wanted) break;
        const fresh = create(seed, kit.build, kit.poolSet);
        expect(fresh.expedition!.poolSet).toBe(kit.poolSet);
        expect(fresh.expedition!.cardExpansionSet).toBe("expanded");
        expect(fresh.expedition!.itemSet).toBe("variety");
        expect(fresh.expedition!.encounterSet).toBe("variety");
        expect(fresh.expedition!.eventSet).toBe("choice");
        expect(fresh.expedition!.classSet).toBe("v3");
        expect(fresh.expedition!.length).toBe("epic");
        const plan = planRoutes(fresh.expedition!.map);
        if (!plan) continue;
        const branch = toFirstReward(kit, seed, plan.held[0]!);
        if (!branch) continue;
        expect(plan.held[0]).toBe(plan.safer[0]); // shared prefix by construction
        const offerIds = [...branch.rewards];
        expect(new Set(offerIds).size).toBe(offerIds.length);
        if (offerIds.length < 2) continue;
        found++;

        // Determinism of the branch point itself, then freeze a deep clone so any mutation by the reducer throws.
        const rebuilt = toFirstReward(kit, seed, plan.held[0]!);
        expect(JSON.stringify(rebuilt)).toBe(JSON.stringify(branch));
        const before = snap(branch), beforeFull = JSON.stringify(branch);
        const frozen = deepFreeze(structuredClone(branch));
        const described = offerIds.map(id => describeOffer(kit, branch, id));
        const arms: { label: string; card: string | null }[] = [...offerIds.map(id => ({ label: "offer", card: id as string | null })), { label: "skip", card: null }];

        const rows: unknown[] = [];
        for (const arm of arms) {
          for (const route of ["held", "safer"] as Route[]) {
            const ids = plan[route];
            const first: TrialAction = { type: "reward", card: arm.card };
            const r1 = replay(kit, frozen, first, route, ids), r2 = replay(kit, frozen, first, route, ids);
            expect(r2).toEqual(r1); // deterministic from identical state
            expect(snap(frozen)).toEqual(before); // reducer never mutated the shared branch state
            expect(JSON.stringify(frozen)).toBe(beforeFull); // deep: nothing in the input changed anywhere
            expect(r1.end.path).toEqual(r1.phase === "lost" ? ids.slice(0, r1.end.path.length) : ids); // exact route, or exact prefix on death
            const afterChoice = trialAction(GAME_DB, frozen, first);
            expect(afterChoice.deck.length).toBe(before.deck.length + (arm.card ? 1 : 0));
            if (arm.card) expect(afterChoice.deck.filter(c => c.defId === arm.card).length).toBe(frozen.deck.filter(c => c.defId === arm.card).length + 1);
            rows.push({
              arm: arm.label, card: arm.card ? `${arm.card} ${kit.cards[arm.card]?.name ?? ""}` : null, route,
              hp: `${r1.end.hp}/${r1.end.maxHp}`, gold: r1.end.gold, relics: r1.end.relics, potionsLeft: r1.end.potions, deckSize: r1.end.deck.length, deck: r1.end.deck,
              laterPicks: r1.picks, phase: r1.phase, note: r1.log,
              fights: r1.fights.map(f => `${f.node} ${f.kind}:${f.hpBefore}->${f.hpAfter} turns=${f.turns} potions=[${f.potions}] opening=[${f.opening}] ${f.outcome}`),
            });
          }
        }
        console.log("DECISION_TRADEOFF_V7 " + JSON.stringify({
          case: kit.label, seed, createTrialFlags: kit.flags, routes: { held: plan.kinds.held, safer: plan.kinds.safer, heldIds: plan.held, saferIds: plan.safer },
          preReward: { ...before, hp: `${before.hp}/${before.maxHp}` }, offers: described, rows,
        }, null, 1));
      }
      expect(found).toBe(kit.wanted);
    }, 600000);
  }
});
