import { GAME_DB } from "../../src/content";
import { createTrial, trialAction, availableRelics, type TrialState, type TrialBuild, type TrialAction, type TrialRelic } from "../../src/core/trial/run";
import { expeditionChoices } from "../../src/core/trial/expeditionMap";
import { makePilot, score, deckAvg, db } from "../../tools/qa/trial-long-pilot";

// Shared deterministic bot for 1.31 regression goldens and the epic balance test.
// Same policy as expeditionClassBalance (lane = seed % 3, pass events, vigor at act transitions).

export type GoldenConfig = "short7" | "v1_11" | "v2_11" | "long22" | "v3_11" | "v3_22" | "epic33" | "v4_11" | "v4_22" | "v4_33";
export const GOLDEN_CONFIGS: readonly GoldenConfig[] = ["short7", "v1_11", "v2_11", "long22", "v3_11", "v3_22"];

export function newGoldenRun(config: GoldenConfig, seed: number, build: TrialBuild, tier: 0 | 2 = 0): TrialState {
  switch (config) {
    case "short7": return createTrial(GAME_DB, seed, build, "short");
    case "v1_11": return createTrial(GAME_DB, seed, build, "expedition", tier);
    case "v2_11": return createTrial(GAME_DB, seed, build, "expedition", tier, "v2", "v2");
    case "long22": return createTrial(GAME_DB, seed, build, "expedition", tier, "v2", "v2", "long");
    case "v3_11": return createTrial(GAME_DB, seed, build, "expedition", tier, "v2", "v2", "standard", "v3");
    case "v3_22": return createTrial(GAME_DB, seed, build, "expedition", tier, "v2", "v2", "long", "v3");
    // `as never` keeps this file compiling against the pre-1.31 TrialLength while the golden is captured.
    case "epic33": return createTrial(GAME_DB, seed, build, "expedition", tier, "v2", "v2", "epic" as never, "v3");
    // 1.32 opt-in v4 pool (not in GOLDEN_CONFIGS: the legacy lock never includes it).
    case "v4_11": return createTrial(GAME_DB, seed, build, "expedition", tier, "v2", "v2", "standard", "v3", "v4");
    case "v4_22": return createTrial(GAME_DB, seed, build, "expedition", tier, "v2", "v2", "long", "v3", "v4");
    case "v4_33": return createTrial(GAME_DB, seed, build, "expedition", tier, "v2", "v2", "epic", "v3", "v4");
  }
}

/** FNV-1a over a string, chained through every intermediate state. */
export function fnv(text: string, h = 0x811c9dc5): number {
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h >>> 0;
}

export interface BotRun {
  final: TrialState;
  moves: number;
  hash: number;
  trace: string[];
  bosses: string[];
}

export interface BotOptions {
  keepTrace?: boolean;
  stop?: (s: TrialState, a: TrialAction) => boolean;
  event?: (s: TrialState) => TrialAction;
  observe?: (prev: TrialState, action: TrialAction, next: TrialState) => void;
}

export function botAction(s: TrialState, seed: number, pilotRef: { pilot: ReturnType<typeof makePilot> }, opts: BotOptions = {}): TrialAction {
  const build = s.build;
  const priority: TrialRelic[] = build === "blade" ? ["spring", "furnace", "sword", "edge", "venom", "guard", "qi", "ink", "purse"] : ["spring", "venom", "furnace", "ink", "guard", "qi", "sword", "edge", "purse"];
  switch (s.phase) {
    case "route": {
      if (!s.expedition) return { type: "route", route: (["safe", "shop", "elite"] as const)[seed % 3]! };
      const map = s.expedition.map, nodes = expeditionChoices(map, s.expedition.path.at(-1) ?? map.rows[0]![0]!.id);
      const node = nodes.find((x) => x.lane === seed % 3) ?? nodes[0]!;
      if (node.kind === "battle" || node.kind === "elite" || node.kind === "boss") pilotRef.pilot = makePilot(true, () => { throw Error("planner mismatch"); });
      return { type: "travel", node: node.id };
    }
    case "battle": return pilotRef.pilot(s);
    case "event": return opts.event ? opts.event(s) : { type: "event", choice: "pass" };
    case "loot":
      return s.loot!.coins ? { type: "loot", choice: "coins" } : s.loot!.relic ? { type: "loot", choice: "relic" } : s.rewards.length ? { type: "loot", choice: "cards" }
        : s.loot!.potion ? (s.potions!.includes(null) ? { type: "lootPotion", choice: "take", slot: s.potions!.indexOf(null) } : { type: "lootPotion", choice: "skip" }) : { type: "loot", choice: "continue" };
    case "relic": { const offers = availableRelics(s); return { type: "relic", relic: priority.find((r) => offers.includes(r)) ?? offers[0]! }; }
    case "reward": { const top = [...s.rewards].sort((x, y) => score(y, false) - score(x, false))[0]; return { type: "reward", card: top && score(top, false) > deckAvg(s) ? top : null }; }
    case "shop": {
      const offer = [...s.shop!.offers].filter((o) => !o.sold && o.price <= s.gold).sort((x, y) => score(y.id, false) - score(x.id, false))[0];
      return offer && score(offer.id, false) > deckAvg(s) ? { type: "shop", choice: "buy", card: offer.id } : { type: "shop", choice: "leave" };
    }
    case "camp": {
      if (!s.expedition) return { type: "camp", choice: "rest" };
      const c = s.deck.filter((c) => !c.upgraded && db.cards[c.defId]?.upgrade).sort((a, b) => (score(b.defId, true) - score(b.defId, false)) - (score(a.defId, true) - score(a.defId, false)))[0];
      return s.hp > s.maxHp * 0.6 && c && score(c.defId, true) - score(c.defId, false) > 0.5 ? { type: "camp", choice: "forge", uid: c.uid } : { type: "camp", choice: "rest" };
    }
    case "act": return { type: "act", boon: "vigor" };
    default: throw Error(s.phase);
  }
}

export function runBot(start: TrialState, seed: number, opts: BotOptions = {}): BotRun {
  let s = start, moves = 0, hash = fnv(JSON.stringify(s));
  const pilotRef = { pilot: makePilot(true, () => { throw Error("planner mismatch"); }) };
  const trace: string[] = [], bosses: string[] = [];
  if (opts.keepTrace) trace.push(JSON.stringify(s));
  while (!["won", "lost"].includes(s.phase) && moves++ < 8000) {
    const a = botAction(s, seed, pilotRef, opts);
    if (opts.stop?.(s, a)) break;
    const prev = s;
    s = trialAction(GAME_DB, s, a);
    opts.observe?.(prev, a, s);
    if (s.phase === "battle" && s.battle && s.battle.turn === 1 && a.type === "travel") {
      const boss = s.battle.enemies.filter((e) => e.defId.includes("boss") ||/a3_(monolith|sun|moon)/.test(e.defId)).map((e) => e.defId);
      if (boss.length) bosses.push(boss.join("+"));
    }
    const json = JSON.stringify(s);
    hash = fnv(json, hash);
    if (opts.keepTrace) trace.push(json);
  }
  return { final: s, moves, hash, trace, bosses };
}
