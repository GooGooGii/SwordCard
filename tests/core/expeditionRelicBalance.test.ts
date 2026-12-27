import { describe, expect, it } from "vitest";
import { GAME_DB } from "../../src/content";
import { effectiveCard, endTurn, playCard, startBattle, usePotion } from "../../src/core/battle";
import { cardDef } from "../../src/core/cards";
import { expeditionCampHeal } from "../../src/core/trial/expeditionChallenge";
import { expeditionChoices, expeditionMap, type ExpeditionMap, type ExpeditionNode } from "../../src/core/trial/expeditionMap";
import { TRIAL_POTION_IDS, trialPotionUseError, type TrialPotionId } from "../../src/core/trial/expeditionPotions";
import { EXPEDITION_V2_RELIC_IDS, FURNACE_WEAK, isExpeditionV2Relic, PURSE_COINS, SPRING_HEAL, VENOM_POISON } from "../../src/core/trial/expeditionRelics";
import { availableRelics, createTrial, resolveTrialCombat, trialAction, trialCanPlay, trialDb, type TrialAction, type TrialBuild, type TrialRelic, type TrialState } from "../../src/core/trial/run";
import type { BattleState } from "../../src/core/types";

/**
 * Expedition relic set v2 balance audit. Every arm plays the v2 card pool with the same card / reward / potion / rest /
 * shop policy and the same lane-following route; only the relic side differs:
 *   A  relic set v1: the old full list of five (sword, guard, qi, edge, ink)                         - the baseline
 *   B  relic set v2 (seeded 3 of 9), new relics never taken; no old relic worth taking -> relicBack   - cost of the limited offer
 *   C  relic set v2, any offered relic may be taken                                                    - the real v2 experience
 * B-A isolates the limited offer, C-B the value of the four new relics, C-A the net effect.
 *
 * Relic choice (identical rule for every arm, documented so it can be argued with):
 *   battle-start relics  value = engine HP saved per fight x fights left on this route. "HP saved per fight" is measured
 *                        on the spot: the current deck, HP and owned relics fight three fixed probe encounters (a probe map,
 *                        never the route's own upcoming fights) with and without the relic, through the real travel/begin and
 *                        battle reducer, piloted by the same planner as the route.
 *   spring               value = min(SPRING_HEAL, probe HP lost per fight without a new relic) x (fights left - 1): the heal after
 *                        the boss is worth nothing, and a heal larger than the damage taken is overheal.
 *   purse                no HP value; taken only as a fallback when no other option is worth > 0 and a shop is still ahead.
 *   A relic is never taken at value <= 0; ties keep offer order. "New" is never a reason by itself.
 * Nothing here asserts that any arm wins; outcomes are measured and reported.
 * Knobs: SWORDCARD_RELIC_SEEDS (>= 32, seeds per build), SWORDCARD_BENCHMARK (also print per-route rows).
 */
type Arm = "A" | "B" | "C";
type Tier = 2 | 3;
type Counts = Record<string, number>;
const db = trialDb(GAME_DB, true);
const env = (globalThis as unknown as { process?: { env?: Record<string, string> } }).process?.env ?? {};
const SEED_COUNT = Math.max(32, Math.floor(Number(env.SWORDCARD_RELIC_SEEDS)) || 32);
const SEEDS = Array.from({ length: SEED_COUNT }, (_, i) => i);
const BUILDS: TrialBuild[] = ["blade", "talisman"];
const TIERS: Tier[] = [2, 3];
const ARMS: Record<Arm, { relicSet: "v1" | "v2"; allowNew: boolean; label: string }> = {
  A: { relicSet: "v1", allowNew: false, label: "relic v1 full old list" },
  B: { relicSet: "v2", allowNew: false, label: "relic v2 limited offer, old relics only (relicBack otherwise)" },
  C: { relicSet: "v2", allowNew: true, label: "relic v2 limited offer, all relics" },
};
const ARM_IDS = Object.keys(ARMS) as Arm[];
const OLD_RELICS: TrialRelic[] = ["sword", "guard", "qi", "edge", "ink"];
const BATTLE_RELICS: TrialRelic[] = [...OLD_RELICS, "venom", "furnace"];
const ALL_RELICS: TrialRelic[] = [...OLD_RELICS, ...EXPEDITION_V2_RELIC_IDS];
const FIGHT_KINDS = new Set(["battle", "elite", "boss"]);

// ── Planner (same as expeditionV2Balance: beam search on the real playCard + endTurn, no card ids) ─────────────────
const W_HERO = 1.5, HORIZON = 2, BEAM = 3, DEPTH = 5, EVAL_CAP = 40, WIN = 10_000, EPS = 1e-9;
const tri = (n: number) => (n > 0 ? (n * (n + 1)) / 2 : 0);
const heroEff = (b: BattleState) => { const h = b.party[0]!; return h.downed ? 0 : h.hp - Math.min(h.hp, tri(h.status.poison)); };
const foesEff = (b: BattleState) => b.enemies.reduce((n, e) => (e.dead ? n : n + Math.max(0, e.hp - tri(e.status.poison))), 0);
function hitsPerTurn(b: BattleState): number {
  const zones = [...b.draw, ...b.hand, ...b.discard, ...b.exhaust];
  let hits = 0;
  for (const c of zones) for (const e of cardDef(db, c).effects) {
    if (e.kind === "damage" || e.kind === "damage_all") hits += (e as { hits?: number }).hits ?? 1;
    else if (e.kind === "execute" || e.kind === "detonate") hits += 1;
  }
  return zones.length ? (hits / zones.length) * b.handSize : 0;
}
type Base = { hero: number; foes: number; str: number; hits: number };
const baseOf = (b: BattleState): Base => ({ hero: heroEff(b), foes: foesEff(b), str: b.party[0]!.status.strength, hits: hitsPerTurn(b) });
function terminal(node: BattleState, base: Base, draft = false): number {
  if (node.outcome === "won") return draft ? 8 + (heroEff(node) - base.hero) * W_HERO + base.foes : WIN + node.party[0]!.hp * W_HERO;
  if (node.outcome !== "ongoing") return draft ? -50 : -WIN;
  const f = endTurn(db, node).state;
  if (f.outcome === "won") return draft ? 8 + (heroEff(f) - base.hero) * W_HERO + base.foes : WIN + f.party[0]!.hp * W_HERO;
  if (f.outcome !== "ongoing") return draft ? -50 : -WIN;
  return W_HERO * (heroEff(f) - base.hero) + (base.foes - foesEff(f)) + (f.party[0]!.status.strength - base.str) * base.hits * HORIZON;
}
type Step = { uid: number; target: number | null; defId: string; upgraded: boolean };
const stepKey = (x: Step) => `${x.defId}${x.upgraded ? "+" : ""}@${x.target}`;
function candidates(b: BattleState): Step[] {
  const seen = new Set<string>(), out: Step[] = [];
  const foes = b.enemies.map((e, i) => ({ e, i })).filter(x => !x.e.dead);
  for (const c of b.hand) {
    const def = effectiveCard(db, b, c);
    const targets: (number | null)[] = def.target === "enemy" ? foes.map(x => x.i) : def.target === "ally" ? [0] : [null];
    for (const t of targets) {
      const step = { uid: c.uid, target: t, defId: c.defId, upgraded: c.upgraded }, key = stepKey(step);
      if (seen.has(key)) continue;
      seen.add(key);
      if (!trialCanPlay(db, b, c.uid, t)) out.push(step);
    }
  }
  return out;
}
function plan(b0: BattleState, draft = false): { steps: Step[]; gain: number } {
  const base = baseOf(b0), rootV = terminal(b0, base, draft);
  type Node = { b: BattleState; steps: Step[]; v: number };
  let best: Node = { b: b0, steps: [], v: rootV }, beam: Node[] = [best], evals = 0;
  for (let depth = 0; depth < DEPTH && evals < EVAL_CAP; depth++) {
    const next = new Map<string, Node>();
    for (const node of beam) {
      if (node.b.outcome !== "ongoing") continue;
      for (const c of candidates(node.b)) {
        if (evals >= EVAL_CAP) break;
        const b = playCard(db, node.b, c.uid, c.target).state;
        evals++;
        const steps = [...node.steps, c], v = terminal(b, base, draft), key = steps.map(stepKey).sort().join(",");
        const old = next.get(key);
        if (!old || v > old.v + EPS) next.set(key, { b, steps, v });
        if (v > best.v + EPS) best = { b, steps, v };
      }
    }
    beam = [...next.values()].sort((p, q) => q.v - p.v).slice(0, BEAM);
    if (!beam.length) break;
  }
  return { steps: best.steps, gain: best.v - rootV };
}

// ── Card table (same staged scenarios and margin as expeditionV2Balance) ───────────────────────────────────────────
type Scenario = { enemies: string[]; frac: number[]; poison: number };
const SCENARIOS: Scenario[] = [
  { enemies: ["trial_sprout"], frac: [1], poison: 0 }, { enemies: ["trial_mask"], frac: [1], poison: 0 },
  { enemies: ["trial_sprout_toxic", "trial_mask"], frac: [1, 1], poison: 0 }, { enemies: ["trial_idol_elite"], frac: [1], poison: 0 },
  { enemies: ["trial_mask", "trial_sprout"], frac: [0.25, 0.25], poison: 0 }, { enemies: ["trial_mask_curse", "trial_sprout"], frac: [0.6, 0.6], poison: 0 },
  { enemies: ["trial_idol_boss"], frac: [1], poison: 0 }, { enemies: ["trial_mask", "trial_mask"], frac: [1, 1], poison: 6 },
];
const FILLER_DECK = ["strike", "strike", "strike", "strike", "guard", "guard", "guard", "guard", "strike", "guard"].map((k, i) => ({ uid: i + 1, defId: "tr_" + k, upgraded: false }));
type HandCard = { defId: string; upgraded: boolean };
function stage(scn: Scenario, hand: HandCard[]): BattleState {
  const b = startBattle(db, { seed: 77, party: [{ charId: "li_xiaoyao", hp: 50, maxHp: 62 }], deck: FILLER_DECK, enemies: scn.enemies }).state;
  b.enemies.forEach((e, i) => { e.hp = Math.max(1, Math.round(e.maxHp * (scn.frac[i] ?? 1))); e.status.poison = scn.poison; });
  let uid = b.nextUid;
  b.hand = hand.map(h => ({ uid: uid++, defId: h.defId, upgraded: h.upgraded }));
  b.draw = Array.from({ length: 8 }, (_, i) => ({ uid: uid++, defId: i % 2 ? "tr_guard" : "tr_strike", upgraded: false }));
  b.discard = []; b.exhaust = []; b.nextUid = uid; b.qi = b.maxQi;
  return b;
}
const basic = (k: string): HandCard => ({ defId: "tr_" + k, upgraded: false });
let refGains: number[] | undefined;
const scoreCache = new Map<string, number>();
function score(defId: string, upgraded: boolean): number {
  const key = defId + (upgraded ? "+" : "");
  let v = scoreCache.get(key);
  if (v === undefined) {
    refGains ??= SCENARIOS.map(scn => plan(stage(scn, [basic("strike"), basic("strike"), basic("strike"), basic("guard"), basic("guard")]), true).gain);
    const gains = SCENARIOS.map(scn => plan(stage(scn, [{ defId, upgraded }, basic("strike"), basic("strike"), basic("guard"), basic("guard")]), true).gain);
    v = gains.reduce((n, g, i) => n + g - refGains![i]!, 0) / SCENARIOS.length;
    scoreCache.set(key, v);
  }
  return v;
}
const deckAvg = (s: TrialState) => s.deck.reduce((n, c) => n + score(c.defId, c.upgraded), 0) / Math.max(1, s.deck.length);

// ── Potions (same conservative policy as expeditionV2Balance) ───────────────────────────────────────────────────────
const HEAL_MISSING = 6, HEAL_HP_FRAC = 0.5, DANGER_FRAC = 0.35, GUARD_MIN_SAVE = 6, WEAK_MIN_SAVE = 5, STRONG_HIT = 10, CLEANSE_MIN_POISON = 2, QI_MIN_GAIN = 12;
function forecast(b: BattleState) {
  const step = endTurn(db, b);
  let attackLoss = 0, poisonLoss = 0, strongest: { index: number; raw: number } | null = null;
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
const usePot = (slot: number, target: number | null): TrialAction => ({ type: "potion", slot, target });
function potionPlan(s: TrialState): TrialAction | null {
  const b = s.battle!, hero = b.party[0]!, inv = s.potions!;
  if (inv.every(x => !x)) return null;
  const slot = (id: TrialPotionId) => inv.indexOf(id);
  const f = forecast(b), base = f.attackLoss + f.poisonLoss;
  const danger = f.lethal || hero.hp - base <= Math.ceil(hero.maxHp * DANGER_FRAC);
  const effect = (sl: number, target: number | null) => {
    const g = forecast(usePotion(db, b, sl, target).state);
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

/** One pilot per battle: plays the planned line card by card, then potions (route only), then ends the turn. */
function makePilot(potions: boolean, onMismatch: () => void) {
  let queue: Step[] = [], doneTurn = -1;
  return (s: TrialState): TrialAction => {
    const b = s.battle!;
    if (!queue.length && doneTurn !== b.turn) {
      queue = plan(b).steps;
      if (!queue.length) doneTurn = b.turn;
    }
    if (queue.length) {
      const st = queue.shift()!;
      if (!queue.length) doneTurn = b.turn;
      if (!b.hand.some(c => c.uid === st.uid) || trialCanPlay(db, b, st.uid, st.target)) { onMismatch(); queue = []; doneTurn = b.turn; }
      else return { type: "play", uid: st.uid, target: st.target };
    }
    if (potions && s.potions) {
      const qi = s.potions.indexOf("tr_potion_qi");
      if (qi >= 0 && plan({ ...b, qi: b.qi + 1 }).gain >= QI_MIN_GAIN) { doneTurn = -1; return usePot(qi, null); }
      const p = potionPlan(s);
      if (p) { doneTurn = -1; return p; }
    }
    queue = [];
    return { type: "endTurn" };
  };
}

// ── Route geometry: the lane-following rule, walked on the visible map ────────────────────────────────────────────
function walk(map: ExpeditionMap, from: string, side: number): ExpeditionNode[] {
  const out: ExpeditionNode[] = [];
  for (let at = from; ;) {
    const ns = expeditionChoices(map, at);
    if (!ns.length) return out;
    const n = ns.find(x => x.lane === side) ?? ns[0]!;
    out.push(n); at = n.id;
  }
}

// ── Probe fights: real travel -> begin (relics applied by the engine) -> real battle, no potions ─────────────────
const PROBE_SEED = 900913;
const probeMap = expeditionMap(PROBE_SEED);
const probeRoute = walk(probeMap, "0:1", 1).filter(n => FIGHT_KINDS.has(n.kind));
const DECISION_PROBES: ExpeditionNode[] = [
  probeMap.rows.flat().find(n => n.kind === "battle" && n.row >= 5)!, probeMap.rows.flat().find(n => n.kind === "elite")!, probeMap.rows.flat().find(n => n.kind === "boss")!,
];
const AUDIT_PROBES: ExpeditionNode[] = [...probeRoute, ...walk(expeditionMap(31337), "0:1", 0).filter(n => FIGHT_KINDS.has(n.kind))];
type ProbeIn = { tier: Tier; build: TrialBuild; deck: TrialState["deck"]; nextUid: number; hp: number; maxHp: number; relics: TrialRelic[]; patch?: (b: BattleState) => void };
type ProbeOut = { loss: number; won: boolean; turns: number; start: { qi: number; maxQi: number; weak: number; poison: number } };
const probeTemplates = new Map<string, TrialState>();
function probeFight(p: ProbeIn, node: ExpeditionNode, map = probeMap): ProbeOut {
  const key = `${p.tier}/${p.build}/${map.seed}`;
  let tpl = probeTemplates.get(key);
  if (!tpl) probeTemplates.set(key, tpl = createTrial(GAME_DB, map.seed, p.build, "expedition", p.tier, "v2", "v2"));
  const pred = map.rows[node.row - 1]!.find(x => x.exits.includes(node.id))!;
  let s: TrialState = { ...tpl, deck: p.deck, nextUid: p.nextUid, hp: p.hp, maxHp: p.maxHp, relics: p.relics, expedition: { ...tpl.expedition!, path: [pred.id] } };
  s = trialAction(GAME_DB, s, { type: "travel", node: node.id });
  if (p.patch) { const b = structuredClone(s.battle!); p.patch(b); s = { ...s, battle: b }; }
  const b0 = s.battle!, start = { qi: b0.qi, maxQi: b0.maxQi, weak: b0.party[0]!.status.weak, poison: b0.enemies.reduce((n, e) => n + e.status.poison, 0) };
  const pilot = makePilot(false, () => {});
  let pre = p.hp, turns = 1;
  for (let i = 0; i < 3000 && s.phase === "battle"; i++) {
    const a = pilot(s);
    const r = resolveTrialCombat(db, s, a as Extract<TrialAction, { type: "play" | "endTurn" }>);
    pre = r.step.state.party[0]!.hp;
    if (a.type === "endTurn" && r.next.phase === "battle") turns++;
    s = r.next;
  }
  const won = s.phase === "loot" || s.phase === "won";
  return { loss: won ? p.hp - pre : p.hp, won, turns, start };
}
const meanLoss = (p: ProbeIn, nodes: ExpeditionNode[], map?: ExpeditionMap) => mean(nodes.map(n => probeFight(p, n, map).loss));

// ── One route ───────────────────────────────────────────────────────────────────────────────────────────────────────
const TAKE_MARGIN = 0, FORGE_MIN_GAIN = 0.5, REST_BELOW_HP_FRAC = 0.6;
type Decision = { node: string; offer: TrialRelic[]; values: Record<string, number>; pick: TrialRelic | null; action: "relic" | "relicBack" | "skip"; reason: string };
type Run = {
  arm: Arm; tier: Tier; build: TrialBuild; seed: number; finished: boolean; won: boolean; hp: number; turns: number; battles: number;
  nodes: string[]; plannedNodes: string[]; hash: number; violations: string[]; mismatches: number;
  goldEarned: number; goldSpent: number; goldLeft: number; shopBuys: number; cardsTaken: number; forged: number; rested: number;
  relicFound: Counts; relicPicked: Counts; relicBattles: Counts; relics: TrialRelic[]; decisions: Decision[]; relicBacks: number; relicSkips: number;
  venomPoison: number; furnaceTurns: number; furnaceWeakApplied: number;
  spring: { wins: number; healed: number; overheal: number; afterFinal: number };
  purse: { coins: number; finalCoins: number; dependentBuys: number };
  potions: { offered: number; taken: number; skippedFull: number; used: Record<TrialPotionId, number>; left: number };
};
const inc = (c: Counts, k: string, n = 1) => { c[k] = (c[k] ?? 0) + n; };
const mix = (h: number, str: string) => { for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619) >>> 0; return h; };

function chooseRelic(s: TrialState, arm: Arm, offer: TrialRelic[], ahead: ExpeditionNode[]): { pick: TrialRelic | null; values: Record<string, number>; reason: string } {
  const cands = offer.filter(r => ARMS[arm].allowNew || !isExpeditionV2Relic(r));
  if (!cands.length) return { pick: null, values: {}, reason: "no old relic offered" };
  const fights = ahead.filter(n => FIGHT_KINDS.has(n.kind)).length;
  const p: ProbeIn = { tier: s.challenge as Tier, build: s.build, deck: s.deck, nextUid: s.nextUid, hp: s.hp, maxHp: s.maxHp, relics: s.relics };
  const none = meanLoss(p, DECISION_PROBES), values: Record<string, number> = {};
  for (const r of cands) {
    if (BATTLE_RELICS.includes(r)) values[r] = (none - meanLoss({ ...p, relics: [...s.relics, r] }, DECISION_PROBES)) * fights;
    else if (r === "spring") values[r] = Math.min(SPRING_HEAL, none) * Math.max(0, fights - 1);
    else values[r] = 0; // purse
  }
  const best = cands.reduce<TrialRelic | null>((b, r) => (values[r]! > EPS && (!b || values[r]! > values[b]! + EPS) ? r : b), null);
  if (best) return { pick: best, values, reason: "highest positive value" };
  if (cands.includes("purse") && ahead.some(n => n.kind === "shop")) return { pick: "purse", values, reason: "fallback: purse, shop ahead" };
  return { pick: null, values, reason: "no offered relic worth > 0" };
}

function playRoute(arm: Arm, tier: Tier, build: TrialBuild, seed: number): Run {
  const cfg = ARMS[arm];
  let s = createTrial(GAME_DB, seed, build, "expedition", tier, "v2", cfg.relicSet);
  const side = seed % 3;
  const run: Run = { arm, tier, build, seed, finished: false, won: false, hp: 0, turns: 0, battles: 0, nodes: [], plannedNodes: walk(s.expedition!.map, "0:1", side).map(n => n.id),
    hash: 2166136261, violations: [], mismatches: 0, goldEarned: 0, goldSpent: 0, goldLeft: 0, shopBuys: 0, cardsTaken: 0, forged: 0, rested: 0,
    relicFound: {}, relicPicked: {}, relicBattles: {}, relics: [], decisions: [], relicBacks: 0, relicSkips: 0, venomPoison: 0, furnaceTurns: 0, furnaceWeakApplied: 0,
    spring: { wins: 0, healed: 0, overheal: 0, afterFinal: 0 }, purse: { coins: 0, finalCoins: 0, dependentBuys: 0 },
    potions: { offered: 0, taken: 0, skippedFull: 0, used: Object.fromEntries(TRIAL_POTION_IDS.map(id => [id, 0])) as Record<TrialPotionId, number>, left: 0 } };
  const bad = (m: string) => run.violations.push(`${arm}/t${tier}/${build}/${seed}: ${m}`);
  const held = (x: TrialState) => x.potions?.filter(Boolean).length ?? 0;
  const here = () => s.expedition!.path.at(-1) ?? "0:1";
  let pilot = makePilot(true, () => run.mismatches++), relicDone = false, purseBanked = 0, pending: Decision | null = null;

  const perform = (a: TrialAction): TrialState => {
    const before = s;
    let next: TrialState, pre = -1;
    if (a.type === "play" || a.type === "endTurn" || a.type === "potion") {
      if (a.type === "play") { const r = trialCanPlay(db, before.battle!, a.uid, a.target); if (r) bad("illegal play: " + r); }
      if (a.type === "potion") {
        const r = trialPotionUseError(db, before.battle!, before.potions!, a.slot, a.target);
        if (r) bad("illegal potion: " + r);
        const id = before.potions![a.slot];
        if (id) run.potions.used[id]++;
      }
      const r = resolveTrialCombat(db, before, a);
      next = r.next; pre = r.step.state.party[0]!.hp;
      if (a.type === "endTurn") { run.turns++; if (next.phase === "battle" && before.relics.includes("furnace")) run.furnaceTurns++; }
      const nb = next.battle;
      run.hash = mix(run.hash, [a.type, a.type === "play" ? a.uid : "", next.phase, next.hp, nb?.turn ?? 0, nb?.qi ?? 0, nb?.party[0]?.block ?? 0, nb?.enemies.map(e => e.hp).join("/") ?? ""].join("|"));
    } else next = trialAction(GAME_DB, before, a);

    // Ledgers, all checked against what the engine returned.
    if (!(next.hp >= 0 && next.hp <= next.maxHp)) bad("hp out of range " + next.hp);
    const purse = before.relics.includes("purse"), spring = before.relics.includes("spring");
    const winCoins = (before.track === "elite" ? 29 : 16) + (purse ? PURSE_COINS : 0);
    let wantGold = before.gold;
    if (before.phase === "battle" && (next.phase === "loot" || next.phase === "won")) {
      const healed = next.hp - pre, want = spring ? Math.min(next.maxHp, pre + SPRING_HEAL) : pre;
      if (next.hp !== want) bad(`win hp ${next.hp}, expected ${want}`);
      if (spring) { run.spring.wins++; run.spring.healed += healed; run.spring.overheal += SPRING_HEAL - healed; if (next.phase === "won") run.spring.afterFinal += healed; }
      if (next.phase === "loot" && next.loot!.coins !== winCoins) bad(`loot coins ${next.loot!.coins}, expected ${winCoins}`);
      if (next.phase === "won") { wantGold += winCoins; run.goldEarned += winCoins; if (purse) { run.purse.coins += PURSE_COINS; run.purse.finalCoins += PURSE_COINS; } }
      relicDone = false;
    }
    if (a.type === "loot" && a.choice === "coins") {
      const c = before.loot!.coins;
      wantGold += c; run.goldEarned += c;
      if (purse) { run.purse.coins += PURSE_COINS; purseBanked += PURSE_COINS; } // purse was owned when this battle was won
    }
    if (a.type === "shop" && a.choice === "buy") {
      const price = before.shop!.offers.find(o => o.id === a.card)!.price;
      wantGold -= price; run.goldSpent += price; run.shopBuys++;
      if (before.gold - purseBanked < price) run.purse.dependentBuys++;
      purseBanked = Math.max(0, Math.min(purseBanked, before.gold - price));
    }
    if (next.gold !== wantGold || next.gold < 0) bad(`gold ${before.gold} -> ${next.gold}, expected ${wantGold} after ${a.type}`);
    const wantDeck = (a.type === "reward" && a.card) || (a.type === "shop" && a.choice === "buy") ? 1 : 0;
    if (next.deck.length - before.deck.length !== wantDeck) bad(`deck size changed after ${a.type}`);
    if (a.type === "camp" && a.choice === "rest" && next.hp !== Math.min(next.maxHp, before.hp + expeditionCampHeal(before.challenge))) bad("rest healed the wrong amount");
    if (["travel", "loot", "reward", "shop", "relic", "relicBack", "lootPotion", "event"].includes(a.type) && next.hp !== before.hp) bad(`${a.type} changed hp`);
    const d = held(next) - held(before), want = a.type === "potion" ? -1 : a.type === "lootPotion" && a.choice === "take" ? 1 : 0;
    if (d !== want) bad(`${a.type} changed held potions by ${d}`);
    const wantRelics = before.relics.length + (a.type === "relic" ? 1 : 0);
    if (next.relics.length !== wantRelics) bad(`relic count ${next.relics.length}, expected ${wantRelics} after ${a.type}`);
    if (a.type === "relicBack" && (next.phase !== "loot" || !next.loot?.relic)) bad("relicBack did not return to an open relic loot");
    if (a.type === "relic" && next.loot?.relic) bad("relic loot still open after a pick");
    if (!cfg.allowNew && next.relics.some(isExpeditionV2Relic)) bad("holds a new relic in an arm that never takes one");
    if ((next.expedition?.relicSet ?? "v1") !== cfg.relicSet || next.expedition?.cardSet !== "v2") bad("set marker changed");
    if (a.type === "travel" && next.phase === "battle") {
      const b = next.battle!;
      for (const r of next.relics) inc(run.relicBattles, r);
      if (next.relics.includes("venom")) run.venomPoison += b.enemies.filter(e => !e.dead && !db.enemies[e.defId]?.isField).length * VENOM_POISON;
      if (next.relics.includes("furnace")) { run.furnaceTurns++; if (b.party[0]!.status.weak >= FURNACE_WEAK) run.furnaceWeakApplied++; else bad("furnace did not weaken"); }
    }
    return next;
  };

  for (let i = 0; i < 4000 && s.phase !== "won" && s.phase !== "lost"; i++) {
    switch (s.phase) {
      case "route": {
        const nodes = expeditionChoices(s.expedition!.map, here()), n = nodes.find(x => x.lane === side) ?? nodes[0]!;
        run.nodes.push(n.id);
        s = perform({ type: "travel", node: n.id });
        if (s.phase === "battle") { run.battles++; pilot = makePilot(true, () => run.mismatches++); }
        break;
      }
      case "battle": s = perform(pilot(s)); break;
      case "loot": {
        const l = s.loot!;
        if (l.potion) {
          const room = !!s.potions?.includes(null);
          run.potions.offered++;
          if (room) run.potions.taken++; else run.potions.skippedFull++;
          s = perform({ type: "lootPotion", choice: room ? "take" : "skip" });
          break;
        }
        if (l.coins) { s = perform({ type: "loot", choice: "coins" }); break; }
        if (l.relic && !relicDone) {
          relicDone = true;
          const offer = availableRelics(s), ahead = walk(s.expedition!.map, here(), side);
          for (const r of offer) inc(run.relicFound, r);
          const c = chooseRelic(s, arm, offer, ahead);
          pending = { node: here(), offer, values: c.values, pick: c.pick, action: c.pick ? "relic" : cfg.relicSet === "v2" ? "relicBack" : "skip", reason: c.reason };
          run.decisions.push(pending);
          // v2 arms always open the relic screen and step back with relicBack; v1 has no back action, so A simply does not open it.
          if (pending.action !== "skip") { s = perform({ type: "loot", choice: "relic" }); break; }
          run.relicSkips++; pending = null;
        }
        s = perform({ type: "loot", choice: s.rewards.length ? "cards" : "continue" });
        break;
      }
      case "relic": {
        const d = pending!;
        pending = null;
        if (JSON.stringify(availableRelics(s)) !== JSON.stringify(d.offer)) bad("relic screen offer differs from the loot preview");
        if (d.pick) { inc(run.relicPicked, d.pick); s = perform({ type: "relic", relic: d.pick }); }
        else { run.relicBacks++; s = perform({ type: "relicBack" }); }
        break;
      }
      case "reward": {
        const avg = deckAvg(s);
        const top = s.rewards.map(id => ({ id, v: score(id, false) })).reduce<{ id: string; v: number } | null>((p, q) => (!p || q.v > p.v ? q : p), null);
        const pick = top && top.v > avg + TAKE_MARGIN ? top.id : null;
        if (pick) run.cardsTaken++;
        s = perform({ type: "reward", card: pick });
        break;
      }
      case "shop": {
        const avg = deckAvg(s);
        const buy = s.shop!.offers.filter(o => !o.sold && o.price <= s.gold).map(o => ({ id: o.id, v: score(o.id, false) }))
          .filter(x => x.v > avg + TAKE_MARGIN).reduce<{ id: string; v: number } | null>((p, q) => (!p || q.v > p.v ? q : p), null);
        if (buy) run.cardsTaken++;
        s = perform(buy ? { type: "shop", choice: "buy", card: buy.id } : { type: "shop", choice: "leave" });
        break;
      }
      case "camp": {
        let forge: { uid: number; gain: number } | null = null;
        if (s.hp > s.maxHp * REST_BELOW_HP_FRAC) for (const c of s.deck) {
          if (c.upgraded || !db.cards[c.defId]?.upgrade) continue;
          const gain = score(c.defId, true) - score(c.defId, false);
          if (gain > FORGE_MIN_GAIN && (!forge || gain > forge.gain)) forge = { uid: c.uid, gain };
        }
        if (forge) run.forged++; else run.rested++;
        s = perform(forge ? { type: "camp", choice: "forge", uid: forge.uid } : { type: "camp", choice: "rest" });
        break;
      }
      case "event": s = perform({ type: "event", choice: "pass" }); break;
    }
  }
  run.finished = s.phase === "won" || s.phase === "lost";
  run.won = s.phase === "won";
  run.hp = run.won ? s.hp : 0; // deaths count as zero
  run.goldLeft = s.gold;
  run.relics = [...s.relics];
  run.potions.left = held(s);
  return run;
}

// ── Bench and statistics ───────────────────────────────────────────────────────────────────────────────────────────
let cache: { runs: Map<string, Run[]>; elapsedMs: number } | undefined;
function bench() {
  if (cache) return cache;
  const t0 = Date.now(), runs = new Map<string, Run[]>();
  for (const tier of TIERS) for (const arm of ARM_IDS) runs.set(`${tier}/${arm}`, BUILDS.flatMap(build => SEEDS.map(seed => playRoute(arm, tier, build, seed))));
  return cache = { runs, elapsedMs: Date.now() - t0 };
}
const rows = (tier: Tier, arm: Arm) => bench().runs.get(`${tier}/${arm}`)!;
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const r2 = (n: number) => Math.round(n * 100) / 100;
function summarize(rs: Run[]) {
  const w = rs.filter(r => r.won);
  return {
    routes: rs.length, wins: w.length, winRate: r2(w.length / Math.max(1, rs.length)), meanHp: r2(mean(rs.map(r => r.hp))), meanHpOfWinners: r2(mean(w.map(r => r.hp))),
    meanTurns: r2(mean(rs.map(r => r.turns))), meanGoldEarned: r2(mean(rs.map(r => r.goldEarned))), meanGoldSpent: r2(mean(rs.map(r => r.goldSpent))),
    meanGoldLeft: r2(mean(rs.map(r => r.goldLeft))), shopBuysPerRoute: r2(mean(rs.map(r => r.shopBuys))), cardsTakenPerRoute: r2(mean(rs.map(r => r.cardsTaken))),
    relicsPerRoute: r2(mean(rs.map(r => r.relics.length))), relicDecisions: rs.reduce((n, r) => n + r.decisions.length, 0),
    relicBacks: rs.reduce((n, r) => n + r.relicBacks, 0), relicSkips: rs.reduce((n, r) => n + r.relicSkips, 0),
  };
}
function signP(a: number, b: number): number {
  const n = a + b;
  if (!n) return 1;
  let p = Math.pow(0.5, n), cum = 0;
  for (let i = 0; i <= Math.min(a, b); i++) { cum += p; p = (p * (n - i)) / (i + 1); }
  return Math.min(1, 2 * cum);
}
/** x minus y on the same routes; HP deltas averaged per seed (both builds share a map) before the interval. */
function pairStats(xs: Run[], ys: Run[]) {
  const idx = xs.map((_, i) => i), delta = (i: number) => xs[i]!.hp - ys[i]!.hp;
  const xOnly = idx.filter(i => xs[i]!.won && !ys[i]!.won).length, yOnly = idx.filter(i => !xs[i]!.won && ys[i]!.won).length;
  const clusters = new Map<number, number[]>();
  for (const i of idx) clusters.set(xs[i]!.seed, [...(clusters.get(xs[i]!.seed) ?? []), delta(i)]);
  const cm = [...clusters.values()].map(mean), n = cm.length, m = mean(cm);
  const sd = n > 1 ? Math.sqrt(cm.reduce((a, c) => a + (c - m) ** 2, 0) / (n - 1)) : 0, se = n > 1 ? sd / Math.sqrt(n) : 0, t = n > 1 ? 1.96 + 2.4 / (n - 1) : 0;
  const differ = idx.filter(i => xs[i]!.hash !== ys[i]!.hash || xs[i]!.won !== ys[i]!.won);
  return {
    routes: idx.length, seedClusters: n,
    wins: { bothWin: idx.filter(i => xs[i]!.won && ys[i]!.won).length, bothLose: idx.filter(i => !xs[i]!.won && !ys[i]!.won).length, xOnly, yOnly, signTestP: r2(signP(xOnly, yOnly)) },
    hp: { meanDelta: r2(mean(idx.map(delta))), seedClusterSE: r2(se), ci95: [r2(m - t * se), r2(m + t * se)], better: idx.filter(i => delta(i) > 0).length, worse: idx.filter(i => delta(i) < 0).length, same: idx.filter(i => delta(i) === 0).length },
    goldEarnedDelta: r2(mean(idx.map(i => xs[i]!.goldEarned - ys[i]!.goldEarned))), shopBuysDelta: r2(mean(idx.map(i => xs[i]!.shopBuys - ys[i]!.shopBuys))),
    routesWhereRunsDiffer: differ.length,
  };
}
function relicReport(rs: Run[]) {
  return Object.fromEntries(ALL_RELICS.map(id => {
    const holders = rs.filter(r => r.relics.includes(id));
    return [id, {
      found: rs.reduce((n, r) => n + (r.relicFound[id] ?? 0), 0), picked: rs.reduce((n, r) => n + (r.relicPicked[id] ?? 0), 0),
      battlesHeld: rs.reduce((n, r) => n + (r.relicBattles[id] ?? 0), 0), routesHolding: holders.length,
      // Outcome of the routes that picked it: selected on the outcome path, descriptive only.
      holders: { wins: holders.filter(r => r.won).length, meanHp: r2(mean(holders.map(r => r.hp))) },
    }];
  }).filter(([, v]) => (v as { found: number }).found > 0));
}
function newRelicAudit(rs: Run[]) {
  const s = (f: (r: Run) => number) => rs.reduce((n, r) => n + f(r), 0);
  return {
    venom: { poisonAppliedAtBattleStart: s(r => r.venomPoison) },
    furnace: { battles: s(r => r.relicBattles.furnace ?? 0), extraQiTurns: s(r => r.furnaceTurns), battlesStartedWeak: s(r => r.furnaceWeakApplied) },
    spring: { winsHeld: s(r => r.spring.wins), healed: s(r => r.spring.healed), overheal: s(r => r.spring.overheal), healedAfterFinalWin: s(r => r.spring.afterFinal) },
    purse: { coins: s(r => r.purse.coins), coinsFromFinalWin: s(r => r.purse.finalCoins), buysThatNeededPurseCoins: s(r => r.purse.dependentBuys),
      goldLeftOnPurseRoutes: s(r => (r.relics.includes("purse") ? r.goldLeft : 0)) },
  };
}
function decisionReport(rs: Run[]) {
  const reasons: Counts = {};
  for (const r of rs) for (const d of r.decisions) inc(reasons, `${d.action}: ${d.reason}`);
  return reasons;
}

/** Starter-deck audit: fixed fights on two probe maps, full HP, no potions; furnaceNoWeak is a counterfactual (weak removed after begin). */
const AUDIT_VARIANTS: Record<string, { relics: TrialRelic[]; patch?: (b: BattleState) => void }> = {
  none: { relics: [] }, sword: { relics: ["sword"] }, guard: { relics: ["guard"] }, qi: { relics: ["qi"] }, edge: { relics: ["edge"] }, ink: { relics: ["ink"] },
  venom: { relics: ["venom"] }, furnace: { relics: ["furnace"] },
  furnaceNoWeak: { relics: ["furnace"], patch: b => { b.party[0]!.status.weak = Math.max(0, b.party[0]!.status.weak - FURNACE_WEAK); } },
};
const auditCache = new Map<string, Record<string, ProbeOut[]>>();
function starterAudit(tier: Tier, build: TrialBuild) {
  const key = `${tier}/${build}`;
  let out = auditCache.get(key);
  if (!out) {
    const t = createTrial(GAME_DB, 0, build, "expedition", tier, "v2", "v2");
    const maps = [probeMap, expeditionMap(31337)];
    out = Object.fromEntries(Object.entries(AUDIT_VARIANTS).map(([k, v]) => [k, AUDIT_PROBES.map((n, i) => probeFight({ tier, build, deck: t.deck, nextUid: t.nextUid, hp: t.hp, maxHp: t.maxHp, relics: v.relics, patch: v.patch }, n, i < probeRoute.length ? maps[0] : maps[1]))]));
    auditCache.set(key, out);
  }
  return out;
}
const auditSummary = (o: Record<string, ProbeOut[]>) => Object.fromEntries(Object.entries(o).map(([k, xs]) => [k, {
  fights: xs.length, wins: xs.filter(x => x.won).length, meanHpLost: r2(mean(xs.map(x => x.loss))), meanTurns: r2(mean(xs.map(x => x.turns))),
  hpSavedVsNone: r2(mean(o.none!.map(x => x.loss)) - mean(xs.map(x => x.loss))),
}]));

// ── Tests ───────────────────────────────────────────────────────────────────────────────────────────────────────────
describe("relic probes run through the real engine", () => {
  it("applies furnace, qi and venom at begin exactly as the engine defines, and the counterfactual only removes furnace weak", () => {
    for (const tier of TIERS) for (const build of BUILDS) {
      const o = starterAudit(tier, build);
      o.none!.forEach((n, i) => {
        expect(o.furnace![i]!.start.maxQi).toBe(n.start.maxQi + 1);
        expect(o.furnace![i]!.start.qi).toBe(n.start.qi + 1);
        expect(o.furnace![i]!.start.weak).toBe(n.start.weak + FURNACE_WEAK);
        expect(o.furnaceNoWeak![i]!.start.weak).toBe(n.start.weak);
        expect(o.furnaceNoWeak![i]!.start.maxQi).toBe(n.start.maxQi + 1);
        expect(o.qi![i]!.start.qi).toBe(n.start.qi + 1);
        expect(o.qi![i]!.start.maxQi).toBe(n.start.maxQi);
        expect(o.venom![i]!.start.poison).toBeGreaterThan(n.start.poison);
      });
      for (const xs of Object.values(o)) for (const x of xs) { expect(x.loss).toBeGreaterThanOrEqual(0); expect(x.turns).toBeGreaterThan(0); }
    }
  }, 300_000);
});

describe("expedition relic v2 balance audit", () => {
  it("walks at least 32 seeds x 2 builds per arm on tiers 2 and 3 with legal actions and engine-consistent ledgers", () => {
    expect(SEED_COUNT).toBeGreaterThanOrEqual(32);
    for (const tier of TIERS) for (const arm of ARM_IDS) {
      const rs = rows(tier, arm);
      expect(rs).toHaveLength(SEED_COUNT * BUILDS.length);
      for (const r of rs) {
        const tag = `${arm}/t${tier}/${r.build}/${r.seed}`;
        expect(r.finished, tag).toBe(true);
        expect(r.violations).toEqual([]);
        expect(r.mismatches, tag).toBe(0);
        expect(r.goldLeft, tag + " gold ledger").toBe(r.goldEarned - r.goldSpent);
        expect(r.relics.length, tag).toBe(Object.values(r.relicPicked).reduce((a, b) => a + b, 0));
        expect(r.relicBacks + r.relicSkips + r.relics.length, tag).toBe(r.decisions.length);
        expect(r.spring.overheal).toBeGreaterThanOrEqual(0);
        if (r.won) expect(r.nodes, tag + " walked the planned lane").toEqual(r.plannedNodes);
        const used = Object.values(r.potions.used).reduce((a, b) => a + b, 0);
        expect(r.potions.taken, tag).toBe(used + r.potions.left);
      }
    }
  }, 600_000);

  it("keeps each arm inside its relic rules", () => {
    for (const tier of TIERS) {
      for (const r of rows(tier, "A")) {
        expect(r.relics.some(isExpeditionV2Relic)).toBe(false);
        expect(r.relicBacks).toBe(0);
        for (const d of r.decisions) expect(d.offer.some(isExpeditionV2Relic)).toBe(false);
      }
      for (const arm of ["B", "C"] as const) for (const r of rows(tier, arm)) {
        expect(r.relicSkips).toBe(0);
        for (const d of r.decisions) {
          expect(d.offer.length).toBeLessThanOrEqual(3);
          if (d.pick) expect(d.offer).toContain(d.pick);
          if (arm === "B" && !d.offer.some(x => !isExpeditionV2Relic(x))) expect(d.action).toBe("relicBack");
        }
      }
      for (const r of rows(tier, "B")) expect(r.relics.some(isExpeditionV2Relic)).toBe(false);
    }
  }, 600_000);

  it("pairs arms on the same seeds, builds and route until one of them stops", () => {
    for (const tier of TIERS) {
      const A = rows(tier, "A");
      for (const arm of ["B", "C"] as const) rows(tier, arm).forEach((r, i) => {
        expect(`${r.build}/${r.seed}`).toBe(`${A[i]!.build}/${A[i]!.seed}`);
        const n = Math.min(r.nodes.length, A[i]!.nodes.length);
        expect(r.nodes.slice(0, n)).toEqual(A[i]!.nodes.slice(0, n));
      });
    }
  }, 600_000);

  it("replays deterministically", () => {
    for (const tier of TIERS) for (const arm of ARM_IDS) for (const build of BUILDS) {
      expect(playRoute(arm, tier, build, 1)).toEqual(rows(tier, arm).find(r => r.build === build && r.seed === 1));
    }
  }, 600_000);

  it("reports wins, HP, gold, per-relic use and paired differences without assuming a result", () => {
    const b = bench(), warnings: string[] = [];
    const tiers = Object.fromEntries(TIERS.map(tier => {
      const A = rows(tier, "A"), B = rows(tier, "B"), C = rows(tier, "C");
      const newPicks = C.reduce((n, r) => n + EXPEDITION_V2_RELIC_IDS.reduce((m, id) => m + (r.relicPicked[id] ?? 0), 0), 0);
      if (!newPicks) warnings.push(`tier ${tier}: arm C never took a new relic, so C-B has no signal`);
      for (const id of EXPEDITION_V2_RELIC_IDS) if (!C.some(r => r.relics.includes(id))) warnings.push(`tier ${tier}: no C route held ${id}; its route audit is empty`);
      return [`tier${tier}`, {
        arms: Object.fromEntries(ARM_IDS.map(arm => [arm, { label: ARMS[arm].label, all: summarize(rows(tier, arm)),
          blade: summarize(rows(tier, arm).filter(r => r.build === "blade")), talisman: summarize(rows(tier, arm).filter(r => r.build === "talisman")) }])),
        pairs: { "B-A limited offer": pairStats(B, A), "C-B new relics usable": pairStats(C, B), "C-A net": pairStats(C, A) },
        relics: Object.fromEntries(ARM_IDS.map(arm => [arm, relicReport(rows(tier, arm))])),
        newRelicRouteAudit: { B: newRelicAudit(B), C: newRelicAudit(C) },
        decisions: Object.fromEntries(ARM_IDS.map(arm => [arm, decisionReport(rows(tier, arm))])),
        starterDeckProbeAudit: Object.fromEntries(BUILDS.map(build => [build, auditSummary(starterAudit(tier, build))])),
      }];
    }));
    for (const tier of TIERS) {
      const t = tiers[`tier${tier}`] as { pairs: Record<string, ReturnType<typeof pairStats>> };
      for (const p of Object.values(t.pairs)) {
        expect(p.wins.bothWin + p.wins.bothLose + p.wins.xOnly + p.wins.yOnly).toBe(p.routes);
        expect(p.hp.better + p.hp.worse + p.hp.same).toBe(p.routes);
        expect(p.hp.ci95[0]).toBeLessThanOrEqual(p.hp.meanDelta);
        expect(p.hp.ci95[1]).toBeGreaterThanOrEqual(p.hp.meanDelta);
      }
    }
    for (const w of warnings) console.warn("Expedition relic balance warning: " + w);
    console.log("Expedition relic balance " + JSON.stringify({
      config: { seedsPerBuild: SEED_COUNT, builds: BUILDS, tiers: TIERS, cardSet: "v2 (new cards allowed, all arms)", probeSeed: PROBE_SEED,
        decisionProbes: DECISION_PROBES.map(n => `${n.id}:${n.kind}`), auditProbes: AUDIT_PROBES.length, planner: { W_HERO, HORIZON, BEAM, DEPTH, EVAL_CAP } },
      elapsedMs: b.elapsedMs, tiers, warnings,
    }));
    if (env.SWORDCARD_BENCHMARK) console.log("Expedition relic routes " + JSON.stringify(TIERS.flatMap(tier => ARM_IDS.flatMap(arm => rows(tier, arm).map(r => ({
      tier, arm, build: r.build, seed: r.seed, won: r.won, hp: r.hp, gold: [r.goldEarned, r.goldSpent], relics: r.relics, decisions: r.decisions,
    }))))));
  }, 600_000);
});
