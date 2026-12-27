import { describe, expect, it } from "vitest";
import { GAME_DB } from "../../src/content";
import { effectiveCard, endTurn, playCard, startBattle, usePotion } from "../../src/core/battle";
import { cardDef } from "../../src/core/cards";
import { EXPEDITION_V2_CARD_IDS, isExpeditionV2CardId } from "../../src/core/trial/expeditionCardSet";
import { expeditionCampHeal } from "../../src/core/trial/expeditionChallenge";
import { expeditionChoices } from "../../src/core/trial/expeditionMap";
import { TRIAL_POTION_IDS, trialPotionUseError, type TrialPotionId } from "../../src/core/trial/expeditionPotions";
import { availableRelics, createTrial, trialAction, trialCanPlay, trialDb, type TrialAction, type TrialBuild, type TrialState } from "../../src/core/trial/run";
import type { BattleState } from "../../src/core/types";

/**
 * Expedition card set v2 balance audit. Three agents walk the same seed, build, challenge tier and route with one and
 * the same policy; only the card pool they can see differs:
 *   A  v1 pool (createTrial default)                              - the baseline
 *   B  v2 run, new cards offered but never taken (dilution)       - slot 2 of every reward / one shop slot is dead weight
 *   C  v2 run, new cards may be taken                             - the real v2 experience
 * So B-A isolates the dilution cost of the overlay, C-B the value of being able to use the new cards, C-A the net effect.
 *
 * Choosing is done by the production engine, not by per-card scores:
 *   combat  a small beam search over legal plays (trialCanPlay); every candidate is the real playCard followed by the real
 *           endTurn on a clone, so counter, strength, self damage, execute (incl. boss immunity), poison on all enemies,
 *           draw and exhaust are whatever the engine says. Nothing in the planner mentions a card id.
 *   cards   one table, same for every arm: for each card, planner gain with that card in hand minus planner gain with a basic
 *           strike in its place, averaged over fixed staged battles. Take a card only if it beats the deck's current average.
 * Nothing here asserts that any arm wins; outcomes are measured and reported.
 * Knobs: SWORDCARD_V2_SEEDS (>= 32, seeds per build), SWORDCARD_BENCHMARK (also print per-route rows).
 */
type Arm = "A" | "B" | "C";
type Tier = 2 | 3;
type Counts = Record<string, number>;
const db = trialDb(GAME_DB, true);
const env = (globalThis as unknown as { process?: { env?: Record<string, string> } }).process?.env ?? {};
const SEED_COUNT = Math.max(32, Math.floor(Number(env.SWORDCARD_V2_SEEDS)) || 32);
const SEEDS = Array.from({ length: SEED_COUNT }, (_, i) => i);
const BUILDS: TrialBuild[] = ["blade", "talisman"];
const TIERS: Tier[] = [2, 3];
const ARMS: Record<Arm, { cardSet: "v1" | "v2"; allowNew: boolean; label: string }> = {
  A: { cardSet: "v1", allowNew: false, label: "v1 old pool" },
  B: { cardSet: "v2", allowNew: false, label: "v2 ignore new cards (dilution)" },
  C: { cardSet: "v2", allowNew: true, label: "v2 allow new cards" },
};
const ARM_IDS = Object.keys(ARMS) as Arm[];
const choices = (s: TrialState) => expeditionChoices(s.expedition!.map, s.expedition!.path.at(-1) ?? "0:1");

// ── Planner (combat choice) ─────────────────────────────────────────────────────────────────────────────────────────
// Terminal value of a line of play = what the real engine leaves after the enemies act, measured against the turn start:
//   hero HP change (poison still on the hero counts as HP already owed) x W_HERO
// + enemy HP removed (poison still on an enemy counts as HP already removed, capped by its HP)
// + strength gained x the deck's average damage hits per turn x HORIZON turns (strength is the only persistent buff here).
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
/** Legal plays, one per distinct (card, upgrade, target): identical copies give identical outcomes. */
function candidates(b: BattleState): Step[] {
  const seen = new Set<string>(), out: Step[] = [];
  const foes = b.enemies.map((e, i) => ({ e, i })).filter(x => !x.e.dead);
  for (const c of b.hand) {
    const def = effectiveCard(db, b, c);
    const targets: (number | null)[] = def.target === "enemy" ? foes.map(x => x.i) : def.target === "ally" ? [0] : [null];
    for (const t of targets) {
      const step = { uid: c.uid, target: t, defId: c.defId, upgraded: c.upgraded };
      const key = stepKey(step);
      if (seen.has(key)) continue;
      seen.add(key);
      if (!trialCanPlay(db, b, c.uid, t)) out.push(step);
    }
  }
  return out;
}

type Plan = { steps: Step[]; gain: number; evals: number };
function plan(b0: BattleState, draft = false): Plan {
  const base = baseOf(b0), rootV = terminal(b0, base, draft);
  type Node = { b: BattleState; steps: Step[]; v: number };
  let best: Node = { b: b0, steps: [], v: rootV };
  let beam: Node[] = [best], evals = 0;
  for (let depth = 0; depth < DEPTH && evals < EVAL_CAP; depth++) {
    const next = new Map<string, Node>();
    for (const node of beam) {
      if (node.b.outcome !== "ongoing") continue;
      for (const c of candidates(node.b)) {
        if (evals >= EVAL_CAP) break;
        const b = playCard(db, node.b, c.uid, c.target).state;
        evals++;
        const steps = [...node.steps, c], v = terminal(b, base, draft);
        const key = steps.map(stepKey).sort().join(",");
        const old = next.get(key);
        if (!old || v > old.v + EPS) next.set(key, { b, steps, v });
        if (v > best.v + EPS) best = { b, steps, v };
      }
    }
    beam = [...next.values()].sort((p, q) => q.v - p.v).slice(0, BEAM);
    if (!beam.length) break;
  }
  return { steps: best.steps, gain: best.v - rootV, evals };
}

// ── Card table: one engine-derived number per (card, upgrade), shared by all arms ────────────────────────────────────
type Scenario = { name: string; enemies: string[]; frac: number[]; poison: number; hp: number };
const SCENARIOS: Scenario[] = [
  { name: "sprout", enemies: ["trial_sprout"], frac: [1], poison: 0, hp: 50 },
  { name: "mask", enemies: ["trial_mask"], frac: [1], poison: 0, hp: 50 },
  { name: "toxic+mask", enemies: ["trial_sprout_toxic", "trial_mask"], frac: [1, 1], poison: 0, hp: 50 },
  { name: "elite", enemies: ["trial_idol_elite"], frac: [1], poison: 0, hp: 50 },
  { name: "wounded pair 25%", enemies: ["trial_mask", "trial_sprout"], frac: [0.25, 0.25], poison: 0, hp: 50 },
  { name: "curse+sprout 60%", enemies: ["trial_mask_curse", "trial_sprout"], frac: [0.6, 0.6], poison: 0, hp: 50 },
  { name: "boss", enemies: ["trial_idol_boss"], frac: [1], poison: 0, hp: 50 },
  { name: "poisoned pair", enemies: ["trial_mask", "trial_mask"], frac: [1, 1], poison: 6, hp: 50 },
];
const FILLER_DECK = ["strike", "strike", "strike", "strike", "guard", "guard", "guard", "guard", "strike", "guard"].map((k, i) => ({ uid: i + 1, defId: "tr_" + k, upgraded: false }));
type HandCard = { defId: string; upgraded: boolean };
/** Real startBattle, then a fixed hand and a fixed (basic) draw pile so only the cards under test differ. */
function stage(scn: Scenario, hand: HandCard[], hp = scn.hp): BattleState {
  const b = startBattle(db, { seed: 77, party: [{ charId: "li_xiaoyao", hp, maxHp: 62 }], deck: FILLER_DECK, enemies: scn.enemies }).state;
  b.enemies.forEach((e, i) => { e.hp = Math.max(1, Math.round(e.maxHp * (scn.frac[i] ?? 1))); e.status.poison = scn.poison; });
  let uid = b.nextUid;
  b.hand = hand.map(h => ({ uid: uid++, defId: h.defId, upgraded: h.upgraded }));
  b.draw = Array.from({ length: 8 }, (_, i) => ({ uid: uid++, defId: i % 2 ? "tr_guard" : "tr_strike", upgraded: false }));
  b.discard = []; b.exhaust = []; b.nextUid = uid; b.qi = b.maxQi;
  return b;
}
const basic = (k: string): HandCard => ({ defId: "tr_" + k, upgraded: false });
const REF_HAND = [basic("strike"), basic("strike"), basic("strike"), basic("guard"), basic("guard")];
let refGains: number[] | undefined;
const scoreCache = new Map<string, number>();
function score(defId: string, upgraded: boolean): number {
  const key = defId + (upgraded ? "+" : "");
  let v = scoreCache.get(key);
  if (v === undefined) {
    refGains ??= SCENARIOS.map(scn => plan(stage(scn, REF_HAND), true).gain);
    const gains = SCENARIOS.map(scn => plan(stage(scn, [{ defId, upgraded }, basic("strike"), basic("strike"), basic("guard"), basic("guard")]), true).gain);
    v = gains.reduce((n, g, i) => n + g - refGains![i]!, 0) / SCENARIOS.length;
    scoreCache.set(key, v);
  }
  return v;
}
const deckAvg = (s: TrialState) => s.deck.reduce((n, c) => n + score(c.defId, c.upgraded), 0) / Math.max(1, s.deck.length);

// ── Potions: same conservative policy as expeditionPotionBalance, applied identically to every arm ──────────────────
const HEAL_MISSING = 6, HEAL_HP_FRAC = 0.5, DANGER_FRAC = 0.35;
const GUARD_MIN_SAVE = 6, WEAK_MIN_SAVE = 5, STRONG_HIT = 10, CLEANSE_MIN_POISON = 2, QI_MIN_GAIN = 12;
type Forecast = { attackLoss: number; poisonLoss: number; strongest: { index: number; raw: number } | null; lethal: boolean };
function forecast(b: BattleState): Forecast {
  const step = endTurn(db, b);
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

// ── One route ───────────────────────────────────────────────────────────────────────────────────────────────────────
const TAKE_MARGIN = 0, FORGE_MIN_GAIN = 0.5, REST_BELOW_HP_FRAC = 0.6;
type Run = {
  arm: Arm; tier: Tier; build: TrialBuild; seed: number; finished: boolean; won: boolean; hp: number; gold: number; turns: number; battles: number;
  nodes: string[]; foes: string[]; deck: string[]; hash: number; violations: string[]; mismatches: number; clean: boolean;
  rewardOffered: Counts; rewardPicked: Counts; shopOffered: Counts; shopBought: Counts; plays: Counts;
  rewardAt: Record<string, string[]>; shopAt: Record<string, { id: string; price: number }[]>;
  forged: number; rested: number; startDeck: number; potions: { offered: number; taken: number; skippedFull: number; used: Record<TrialPotionId, number>; left: number; maxHeld: number };
};
const inc = (c: Counts, k: string, n = 1) => { c[k] = (c[k] ?? 0) + n; };
const zeroUsed = () => Object.fromEntries(TRIAL_POTION_IDS.map(id => [id, 0])) as Record<TrialPotionId, number>;
const mix = (h: number, str: string) => { for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619) >>> 0; return h; };
const V2_RE = new RegExp(EXPEDITION_V2_CARD_IDS.join("|"));

function playRoute(arm: Arm, tier: Tier, build: TrialBuild, seed: number, omitCardSet = false): Run {
  const cfg = ARMS[arm];
  let s: TrialState = omitCardSet ? createTrial(GAME_DB, seed, build, "expedition", tier) : createTrial(GAME_DB, seed, build, "expedition", tier, cfg.cardSet);
  const side = seed % 3;
  const allowed = (id: string) => cfg.allowNew || !isExpeditionV2CardId(id);
  const run: Run = { arm, tier, build, seed, finished: false, won: false, hp: 0, gold: 0, turns: 0, battles: 0, nodes: [], foes: [], deck: [], hash: 2166136261, violations: [], mismatches: 0, clean: true,
    rewardOffered: {}, rewardPicked: {}, shopOffered: {}, shopBought: {}, plays: {}, rewardAt: {}, shopAt: {}, forged: 0, rested: 0, startDeck: s.deck.length,
    potions: { offered: 0, taken: 0, skippedFull: 0, used: zeroUsed(), left: 0, maxHeld: 0 } };
  const bad = (m: string) => run.violations.push(`${arm}/t${tier}/${build}/${seed}: ${m}`);
  const held = (x: TrialState) => x.potions?.filter(Boolean).length ?? 0;
  const here = () => s.expedition!.path.at(-1) ?? "";

  const perform = (a: TrialAction): TrialState => {
    const before = s, b0 = before.battle;
    let playedId = "", potionId: TrialPotionId | null = null;
    if (a.type === "play") {
      const r = b0 ? trialCanPlay(db, b0, a.uid, a.target) : "no battle";
      if (r) bad("illegal play: " + r);
      playedId = b0?.hand.find(c => c.uid === a.uid)?.defId ?? "";
    }
    if (a.type === "potion") {
      potionId = before.potions?.[a.slot] ?? null;
      const r = before.potions && b0 ? trialPotionUseError(db, b0, before.potions, a.slot, a.target) : "no inventory";
      if (r) bad("illegal potion: " + r);
    }
    const next = trialAction(GAME_DB, before, a);

    // Ledgers: HP range, gold, deck size, potions, card-set flag.
    if (!(next.hp >= 0 && next.hp <= next.maxHp)) bad("hp out of range " + next.hp);
    let wantGold = before.gold;
    if (a.type === "loot" && a.choice === "coins") wantGold += before.loot?.coins ?? 0;
    else if (a.type === "shop" && a.choice === "buy") wantGold -= before.shop?.offers.find(o => o.id === a.card)?.price ?? 0;
    else if ((a.type === "play" || a.type === "endTurn" || a.type === "potion") && next.phase === "won") wantGold += before.track === "elite" ? 29 : 16;
    if (next.gold !== wantGold || next.gold < 0) bad(`gold ${before.gold} -> ${next.gold}, expected ${wantGold} after ${a.type}`);
    const wantDeck = (a.type === "reward" && a.card) || (a.type === "shop" && a.choice === "buy") ? 1 : 0;
    if (next.deck.length - before.deck.length !== wantDeck) bad(`deck size changed by ${next.deck.length - before.deck.length}, expected ${wantDeck} after ${a.type}`);
    if (wantDeck && new Set(next.deck.map(c => c.uid)).size !== next.deck.length) bad("duplicate card uid");
    if (a.type === "camp" && a.choice === "forge" && next.deck.filter(c => c.upgraded).length !== before.deck.filter(c => c.upgraded).length + 1) bad("forge did not upgrade exactly one card");
    if (a.type === "camp" && a.choice === "rest" && next.hp !== Math.min(next.maxHp, before.hp + expeditionCampHeal(before.challenge))) bad("rest healed the wrong amount");
    if (["travel", "loot", "reward", "shop", "relic", "lootPotion", "event"].includes(a.type) && next.hp !== before.hp) bad(`${a.type} changed hp`);
    const d = held(next) - held(before), want = a.type === "potion" ? -1 : a.type === "lootPotion" && a.choice === "take" ? 1 : 0;
    if (d !== want) bad(`${a.type} changed held potions by ${d}, expected ${want}`);
    run.potions.maxHeld = Math.max(run.potions.maxHeld, held(next));
    if (next.expedition?.cardSet !== (cfg.cardSet === "v2" ? "v2" : undefined)) bad("card set flag changed");
    if (!cfg.allowNew && (wantDeck || a.type === "shop") && next.deck.some(c => isExpeditionV2CardId(c.defId))) bad("deck holds a new card in an arm that never takes them");

    if (a.type === "play" && playedId) inc(run.plays, playedId);
    if (a.type === "endTurn") run.turns++;
    if (a.type === "potion" && potionId) run.potions.used[potionId]++;
    if (a.type === "play" || a.type === "endTurn" || a.type === "potion") {
      const nb = next.battle;
      run.hash = mix(run.hash, [a.type, a.type === "play" ? a.uid : "", next.phase, next.hp, nb?.turn ?? 0, nb?.qi ?? 0, nb?.party[0]?.block ?? 0, nb?.enemies.map(e => e.hp).join("/") ?? ""].join("|"));
    }
    return next;
  };

  let queue: Step[] = [], doneKey = -1;
  const combat = (): TrialAction => {
    const b = s.battle!, key = run.battles * 1000 + b.turn;
    if (!queue.length && doneKey !== key) {
      queue = plan(b).steps;
      if (!queue.length) doneKey = key;
    }
    if (queue.length) {
      const st = queue.shift()!;
      if (!queue.length) doneKey = key;
      if (!b.hand.some(c => c.uid === st.uid) || trialCanPlay(db, b, st.uid, st.target)) { run.mismatches++; queue = []; doneKey = key; }
      else return { type: "play", uid: st.uid, target: st.target };
    }
    if (s.potions) {
      const qi = s.potions.indexOf("tr_potion_qi");
      if (qi >= 0 && plan({ ...b, qi: b.qi + 1 }).gain >= QI_MIN_GAIN) { doneKey = -1; return usePot(qi, null); }
      const p = potionPlan(s);
      if (p) { doneKey = -1; return p; }
    }
    queue = [];
    return { type: "endTurn" };
  };

  for (let i = 0; i < 4000 && s.phase !== "won" && s.phase !== "lost"; i++) {
    switch (s.phase) {
      case "route": {
        const nodes = choices(s), n = nodes.find(x => x.lane === side) ?? nodes[0]!;
        run.nodes.push(n.id);
        s = perform({ type: "travel", node: n.id });
        if (s.phase === "battle") { run.battles++; queue = []; doneKey = -1; run.foes.push(s.battle!.enemies.map(e => e.defId).join("+")); }
        break;
      }
      case "battle": s = perform(combat()); break;
      case "loot": {
        const l = s.loot!;
        if (l.potion) {
          const room = !!s.potions?.includes(null);
          run.potions.offered++;
          if (room) run.potions.taken++; else run.potions.skippedFull++;
          s = perform({ type: "lootPotion", choice: room ? "take" : "skip" });
          break;
        }
        s = perform({ type: "loot", choice: l.coins ? "coins" : l.relic ? "relic" : s.rewards.length ? "cards" : "continue" });
        break;
      }
      case "relic": s = perform({ type: "relic", relic: availableRelics(s)[0]! }); break;
      case "reward": {
        run.rewardAt[here()] = [...s.rewards];
        for (const id of s.rewards) inc(run.rewardOffered, id);
        const avg = deckAvg(s);
        const top = s.rewards.filter(allowed).map(id => ({ id, v: score(id, false) })).reduce<{ id: string; v: number } | null>((p, q) => (!p || q.v > p.v ? q : p), null);
        const pick = top && top.v > avg + TAKE_MARGIN ? top.id : null;
        if (pick) inc(run.rewardPicked, pick);
        s = perform({ type: "reward", card: pick });
        break;
      }
      case "shop": {
        if (!run.shopAt[here()]) {
          run.shopAt[here()] = s.shop!.offers.map(o => ({ id: o.id, price: o.price }));
          for (const o of s.shop!.offers) inc(run.shopOffered, o.id);
        }
        const avg = deckAvg(s);
        const buy = s.shop!.offers.filter(o => !o.sold && o.price <= s.gold && allowed(o.id)).map(o => ({ id: o.id, v: score(o.id, false) }))
          .filter(x => x.v > avg + TAKE_MARGIN).reduce<{ id: string; v: number } | null>((p, q) => (!p || q.v > p.v ? q : p), null);
        if (buy) inc(run.shopBought, buy.id);
        s = perform(buy ? { type: "shop", choice: "buy", card: buy.id } : { type: "shop", choice: "leave" });
        break;
      }
      case "camp": {
        let forge: { uid: number; gain: number } | null = null;
        if (s.hp > s.maxHp * REST_BELOW_HP_FRAC) {
          for (const c of s.deck) {
            if (c.upgraded || !db.cards[c.defId]?.upgrade) continue;
            const gain = score(c.defId, true) - score(c.defId, false);
            if (gain > FORGE_MIN_GAIN && (!forge || gain > forge.gain)) forge = { uid: c.uid, gain };
          }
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
  run.gold = s.gold;
  run.deck = s.deck.map(c => c.defId + (c.upgraded ? "+" : ""));
  run.potions.left = held(s);
  const json = JSON.stringify(s);
  run.clean = cfg.cardSet === "v2" ? json.includes('"cardSet":"v2"') : !json.includes("cardSet") && !V2_RE.test(json);
  return run;
}

// ── Benchmark ───────────────────────────────────────────────────────────────────────────────────────────────────────
type Bench = { runs: Map<string, Run[]>; elapsedMs: number };
let cache: Bench | undefined;
const keyOf = (tier: Tier, arm: Arm) => `${tier}/${arm}`;
function bench(): Bench {
  if (cache) return cache;
  const t0 = Date.now(), runs = new Map<string, Run[]>();
  for (const tier of TIERS) for (const arm of ARM_IDS) {
    runs.set(keyOf(tier, arm), BUILDS.flatMap(build => SEEDS.map(seed => playRoute(arm, tier, build, seed))));
  }
  return cache = { runs, elapsedMs: Date.now() - t0 };
}
const rows = (tier: Tier, arm: Arm) => bench().runs.get(keyOf(tier, arm))!;

// ── Statistics ──────────────────────────────────────────────────────────────────────────────────────────────────────
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const r2 = (n: number) => Math.round(n * 100) / 100;
const sum = (c: Counts) => Object.values(c).reduce((a, b) => a + b, 0);
function summarize(rs: Run[]) {
  const winners = rs.filter(r => r.won);
  return {
    routes: rs.length, wins: winners.length, winRate: r2(winners.length / Math.max(1, rs.length)), deaths: rs.length - winners.length,
    meanHp: r2(mean(rs.map(r => r.hp))), meanHpOfWinners: r2(mean(winners.map(r => r.hp))), meanTurns: r2(mean(rs.map(r => r.turns))),
    meanNodes: r2(mean(rs.map(r => r.nodes.length))), meanBattles: r2(mean(rs.map(r => r.battles))), meanGold: r2(mean(rs.map(r => r.gold))),
    cardsPickedPerRoute: r2(mean(rs.map(r => sum(r.rewardPicked) + sum(r.shopBought)))), forgedPerRoute: r2(mean(rs.map(r => r.forged))),
  };
}
/** Exact two-sided sign test on discordant pairs. */
function signP(a: number, b: number): number {
  const n = a + b;
  if (!n) return 1;
  let p = Math.pow(0.5, n), cum = 0;
  for (let i = 0; i <= Math.min(a, b); i++) { cum += p; p = (p * (n - i)) / (i + 1); }
  return Math.min(1, 2 * cum);
}
/**
 * x minus y on the same routes. The two builds share a seed (and so a map), so HP deltas are averaged per seed first and
 * the interval uses those independent seed clusters, not the inflated route count.
 */
function pairStats(xs: Run[], ys: Run[], keep: (i: number) => boolean = () => true) {
  const idx = xs.map((_, i) => i).filter(keep);
  const delta = (i: number) => xs[i]!.hp - ys[i]!.hp;
  const xOnly = idx.filter(i => xs[i]!.won && !ys[i]!.won).length, yOnly = idx.filter(i => !xs[i]!.won && ys[i]!.won).length;
  const clusters = new Map<number, number[]>();
  for (const i of idx) { const k = xs[i]!.seed; clusters.set(k, [...(clusters.get(k) ?? []), delta(i)]); }
  const cm = [...clusters.values()].map(mean), n = cm.length, m = mean(cm);
  const sd = n > 1 ? Math.sqrt(cm.reduce((a, c) => a + (c - m) ** 2, 0) / (n - 1)) : 0, se = n > 1 ? sd / Math.sqrt(n) : 0;
  const t = n > 1 ? 1.96 + 2.4 / (n - 1) : 0; // close to the two-sided 95% t quantile
  const differ = idx.filter(i => xs[i]!.hash !== ys[i]!.hash || xs[i]!.won !== ys[i]!.won);
  return {
    routes: idx.length, seedClusters: n,
    wins: { bothWin: idx.filter(i => xs[i]!.won && ys[i]!.won).length, bothLose: idx.filter(i => !xs[i]!.won && !ys[i]!.won).length, xOnly, yOnly, signTestP: r2(signP(xOnly, yOnly)) },
    winRateDeltaPct: r2((100 * (xOnly - yOnly)) / Math.max(1, idx.length)),
    hp: { meanDelta: r2(mean(idx.map(delta))), seedClusterSE: r2(se), ci95: [r2(m - t * se), r2(m + t * se)], better: idx.filter(i => delta(i) > 0).length, worse: idx.filter(i => delta(i) < 0).length, same: idx.filter(i => delta(i) === 0).length },
    turnsDelta: r2(mean(idx.map(i => xs[i]!.turns - ys[i]!.turns))), nodesDelta: r2(mean(idx.map(i => xs[i]!.nodes.length - ys[i]!.nodes.length))),
    routesWhereRunsDiffer: differ.length, meanHpDeltaWhereTheyDiffer: r2(mean(differ.map(delta))),
  };
}
function cardReport(rs: Run[]) {
  const ids = new Set<string>(), tally = (pick: (r: Run) => Counts) => { const t: Counts = {}; for (const r of rs) for (const [k, v] of Object.entries(pick(r))) { inc(t, k, v); ids.add(k); } return t; };
  const ro = tally(r => r.rewardOffered), rp = tally(r => r.rewardPicked), so = tally(r => r.shopOffered), sb = tally(r => r.shopBought), pl = tally(r => r.plays);
  const fin: Counts = {};
  for (const r of rs) for (const c of r.deck) inc(fin, c.replace("+", ""));
  return Object.fromEntries([...ids].sort().map(id => [id, { rewardOffered: ro[id] ?? 0, rewardPicked: rp[id] ?? 0, shopOffered: so[id] ?? 0, shopBought: sb[id] ?? 0, plays: pl[id] ?? 0, inFinalDecks: fin[id] ?? 0, score: r2(score(id, false)) }]));
}
const byBuild = <T,>(rs: Run[], f: (x: Run[]) => T) => ({ all: f(rs), blade: f(rs.filter(r => r.build === "blade")), talisman: f(rs.filter(r => r.build === "talisman")) });
function buildReport() {
  const b = bench(), warnings: string[] = [];
  const tiers = Object.fromEntries(TIERS.map(tier => {
    const A = rows(tier, "A"), B = rows(tier, "B"), C = rows(tier, "C");
    const pair = (x: Run[], y: Run[]) => ({
      all: pairStats(x, y), blade: pairStats(x, y, i => x[i]!.build === "blade"), talisman: pairStats(x, y, i => x[i]!.build === "talisman"),
    });
    const newPicked = (r: Run) => EXPEDITION_V2_CARD_IDS.some(id => (r.rewardPicked[id] ?? 0) + (r.shopBought[id] ?? 0) > 0);
    if (!C.some(newPicked)) warnings.push(`tier ${tier}: arm C never took a new card, so C-B has no signal`);
    const picks = sum(Object.fromEntries(EXPEDITION_V2_CARD_IDS.map(id => [id, C.reduce((n, r) => n + (r.rewardPicked[id] ?? 0) + (r.shopBought[id] ?? 0), 0)])));
    const offers = sum(Object.fromEntries(EXPEDITION_V2_CARD_IDS.map(id => [id, C.reduce((n, r) => n + (r.rewardOffered[id] ?? 0) + (r.shopOffered[id] ?? 0), 0)])));
    return [`tier${tier}`, {
      arms: Object.fromEntries(ARM_IDS.map(arm => [arm, { label: ARMS[arm].label, ...byBuild(rows(tier, arm), summarize) }])),
      pairs: { "B-A dilution": pair(B, A), "C-B new cards usable": pair(C, B), "C-A net": pair(C, A) },
      "C-A on routes where C took a new card (post-hoc subset, selected on the outcome path)": pairStats(C, A, i => newPicked(C[i]!)),
      newCardsInC: { offered: offers, taken: picks, takeRate: r2(picks / Math.max(1, offers)), routesTakingOne: C.filter(newPicked).length },
      cards: Object.fromEntries(ARM_IDS.map(arm => [arm, cardReport(rows(tier, arm))])),
    }];
  }));
  return {
    config: { seedsPerBuild: SEED_COUNT, builds: BUILDS, tiers: TIERS, routesPerArm: SEED_COUNT * BUILDS.length, planner: { W_HERO, HORIZON, BEAM, DEPTH, EVAL_CAP }, policy: { TAKE_MARGIN, FORGE_MIN_GAIN, REST_BELOW_HP_FRAC } },
    elapsedMs: b.elapsedMs, scoreTable: Object.fromEntries(Object.keys(db.cards).filter(k => k.startsWith("tr_")).sort().map(id => [id, { base: r2(score(id, false)), upgraded: db.cards[id]!.upgrade ? r2(score(id, true)) : null }])),
    tiers, warnings,
  };
}

// ── Tests ───────────────────────────────────────────────────────────────────────────────────────────────────────────
describe("planner uses the real engine for the new card mechanics", () => {
  const simulate = (b: BattleState, steps: Step[]) => steps.reduce((x, st) => playCard(db, x, st.uid, st.target).state, b);
  const lone = (defId: string, upgraded = false, scn = SCENARIOS[1]!, hp?: number) => stage(scn, [{ defId, upgraded }], hp);

  it("plays riposte into an incoming attack: block plus counter beat doing nothing", () => {
    const b = lone("tr_riposte");
    b.enemies[0]!.intent = { moveId: "cut", target: 0, cancelled: false, halved: false };
    const p = plan(b);
    expect(p.steps.map(x => x.defId)).toEqual(["tr_riposte"]);
    expect(p.gain).toBeGreaterThan(0);
    const after = endTurn(db, simulate(b, p.steps)).state;
    expect(after.enemies[0]!.hp).toBeLessThan(b.enemies[0]!.hp);
  });
  it("does not permit a lethal incoming attack to win via posthumous riposte", () => {
    const b = lone("tr_riposte");
    b.party[0]!.hp = 1;
    b.party[0]!.block = 0;
    b.party[0]!.counter = 5;
    b.enemies[0]!.hp = 1;
    b.enemies[0]!.block = 0;
    b.enemies[0]!.intent = { moveId: "cut", target: 0, cancelled: false, halved: false };
    const after = endTurn(db, b);
    expect(after.state.outcome).toBe("lost");
    expect(after.state.party[0]!.hp).toBe(0);
    expect(after.state.enemies[0]!.hp).toBe(1);
    expect(after.events.some(e => e.type === "counter")).toBe(false);
  });
  it("plays resolve before a strike when it can afford both, and the strike really hits harder", () => {
    const b = stage(SCENARIOS[3]!, [basic("strike"), { defId: "tr_resolve", upgraded: false }]);
    const p = plan(b);
    expect(p.steps.map(x => x.defId)).toEqual(["tr_resolve", "tr_strike"]);
    const hpAfter = simulate(b, p.steps).enemies[0]!.hp;
    expect(hpAfter).toBe(b.enemies[0]!.hp - 9);
  });
  it("executes a wounded non-boss with reap, and cannot execute a boss", () => {
    const wounded = lone("tr_reap", false, { ...SCENARIOS[1]!, frac: [0.25] });
    const p = plan(wounded);
    expect(p.steps.map(x => x.defId)).toEqual(["tr_reap"]);
    expect(simulate(wounded, p.steps).enemies[0]!.dead).toBe(true);
    const boss = lone("tr_reap", false, { ...SCENARIOS[6]!, frac: [0.2] });
    const q = plan(boss);
    expect(simulate(boss, q.steps).enemies[0]!.dead).toBe(false);
    expect(simulate(boss, q.steps).enemies[0]!.hp).toBe(boss.enemies[0]!.hp - 6);
  });
  it("never offers bloodedge when its self damage would leave the hero at 1 HP or less", () => {
    const low = lone("tr_bloodedge", false, SCENARIOS[1]!, 5);
    expect(candidates(low)).toEqual([]);
    expect(plan(low).steps).toEqual([]);
    const ok = lone("tr_bloodedge", false, SCENARIOS[1]!, 30);
    expect(candidates(ok).map(x => x.defId)).toEqual(["tr_bloodedge"]);
    expect(simulate(ok, plan(ok).steps).party[0]!.hp).toBeLessThan(30);
  });
  it("sees miasma poison on every enemy and inkwell's extra draw", () => {
    const gas = stage(SCENARIOS[2]!, [{ defId: "tr_miasma", upgraded: false }]);
    const g = plan(gas);
    expect(g.steps.map(x => x.defId)).toEqual(["tr_miasma"]);
    expect(simulate(gas, g.steps).enemies.map(e => e.status.poison)).toEqual([3, 3]);
    const ink = stage(SCENARIOS[0]!, [{ defId: "tr_inkwell", upgraded: true }, basic("strike")]);
    const i = plan(ink);
    expect(i.steps.filter(x => x.defId === "tr_inkwell")).toHaveLength(1);
    expect(i.steps.filter(x => x.defId === "tr_strike").length).toBeGreaterThan(1);
  });
  it("builds an engine-derived card table that is finite for every trial card, with the strike as the zero point", () => {
    expect(score("tr_strike", false)).toBe(0);
    for (const id of Object.keys(db.cards).filter(k => k.startsWith("tr_"))) {
      expect(Number.isFinite(score(id, false)), id).toBe(true);
      expect(Math.abs(score(id, false)), id).toBeLessThan(100);
      if (db.cards[id]!.upgrade) expect(Number.isFinite(score(id, true)), id + "+").toBe(true);
    }
  }, 60_000);
});

describe("expedition v2 balance audit", () => {
  it("walks at least 32 seeds x 2 builds per arm on tiers 2 and 3 to a result with only legal, conserving actions", () => {
    expect(SEED_COUNT).toBeGreaterThanOrEqual(32);
    for (const tier of TIERS) for (const arm of ARM_IDS) {
      const rs = rows(tier, arm);
      expect(rs).toHaveLength(SEED_COUNT * BUILDS.length);
      expect(rs.filter(r => r.build === "blade")).toHaveLength(SEED_COUNT);
      expect(rs.filter(r => r.build === "talisman")).toHaveLength(SEED_COUNT);
      for (const r of rs) {
        const tag = `${arm}/t${tier}/${r.build}/${r.seed}`;
        expect(r.finished, tag + " reached a result").toBe(true);
        expect(r.violations).toEqual([]);
        expect(r.mismatches, tag + " plan diverged from the engine").toBe(0);
        expect(r.clean, tag + " card-set markers").toBe(true);
        expect(r.hp).toBeGreaterThanOrEqual(0);
        expect(r.won ? r.hp : 0).toBe(r.hp);
        expect(r.won ? r.hp : 1, tag + " a win keeps at least 1 HP").toBeGreaterThan(0);
        // Deck ledger: starting deck + every taken card; the camp and events never change its size here.
        expect(r.deck.length, tag).toBe(r.startDeck + sum(r.rewardPicked) + sum(r.shopBought));
        for (const id of Object.keys(r.rewardPicked)) expect(r.rewardPicked[id]!, tag + id).toBeLessThanOrEqual(r.rewardOffered[id]!);
        for (const id of Object.keys(r.shopBought)) expect(r.shopBought[id]!, tag + id).toBeLessThanOrEqual(r.shopOffered[id]!);
        expect(sum(r.plays), tag).toBeGreaterThan(0);
        const used = Object.values(r.potions.used).reduce((a, b) => a + b, 0);
        expect(r.potions.taken, tag + " potions").toBe(used + r.potions.left);
        expect(r.potions.offered).toBe(r.potions.taken + r.potions.skippedFull);
        expect(r.potions.maxHeld).toBeLessThanOrEqual(3);
      }
    }
  }, 300_000);

  it("never lets arm A or B hold a new card, and arm A never carries any v2 marker", () => {
    for (const tier of TIERS) {
      for (const r of rows(tier, "A")) {
        expect(r.deck.some(c => isExpeditionV2CardId(c.replace("+", "")))).toBe(false);
        expect(Object.keys({ ...r.rewardOffered, ...r.shopOffered, ...r.plays }).some(isExpeditionV2CardId)).toBe(false);
      }
      for (const r of rows(tier, "B")) {
        expect(r.deck.some(c => isExpeditionV2CardId(c.replace("+", "")))).toBe(false);
        expect(Object.keys({ ...r.rewardPicked, ...r.shopBought, ...r.plays }).some(isExpeditionV2CardId)).toBe(false);
      }
    }
  }, 300_000);

  it("pairs arms on the same seeds, builds, route and encounters until one of them stops", () => {
    for (const tier of TIERS) {
      const A = rows(tier, "A");
      for (const arm of ["B", "C"] as const) {
        const X = rows(tier, arm);
        expect(X.map(r => `${r.build}/${r.seed}`)).toEqual(A.map(r => `${r.build}/${r.seed}`));
        X.forEach((r, i) => {
          const a = A[i]!, n = Math.min(a.nodes.length, r.nodes.length), m = Math.min(a.foes.length, r.foes.length);
          expect(r.nodes.slice(0, n), `${arm}/t${tier}/${r.build}/${r.seed} route`).toEqual(a.nodes.slice(0, n));
          expect(r.foes.slice(0, m), `${arm}/t${tier}/${r.build}/${r.seed} encounters`).toEqual(a.foes.slice(0, m));
          // Two agents that both reach the end walked the very same map.
          if (a.won && r.won) expect(r.nodes).toEqual(a.nodes);
        });
      }
      // B and C are compared directly as well, not only through A.
      const B = rows(tier, "B");
      rows(tier, "C").forEach((c, i) => {
        const n = Math.min(c.nodes.length, B[i]!.nodes.length);
        expect(c.nodes.slice(0, n), `C vs B t${tier} ${c.build}/${c.seed}`).toEqual(B[i]!.nodes.slice(0, n));
      });
    }
  }, 300_000);

  it("keeps the v2 offer overlay exact: slots 0-1 as v1, one new card in slot 2, one same-rarity same-price shop swap", () => {
    let rewards = 0, shops = 0;
    for (const tier of TIERS) {
      const A = rows(tier, "A"), B = rows(tier, "B"), C = rows(tier, "C");
      A.forEach((a, i) => {
        const b = B[i]!, c = C[i]!;
        for (const [node, old] of Object.entries(a.rewardAt)) {
          expect(old, "v1 offers no new card").toHaveLength(3);
          for (const x of [b, c]) {
            const next = x.rewardAt[node];
            if (!next) continue;
            rewards++;
            expect(next.slice(0, 2), `${x.arm}/t${tier}/${x.build}/${x.seed}@${node}`).toEqual(old.slice(0, 2));
            expect(isExpeditionV2CardId(next[2]!)).toBe(true);
            expect(new Set(next).size).toBe(3);
          }
          if (b.rewardAt[node] && c.rewardAt[node]) expect(c.rewardAt[node]).toEqual(b.rewardAt[node]);
        }
        for (const [node, old] of Object.entries(a.shopAt)) {
          for (const x of [b, c]) {
            const next = x.shopAt[node];
            if (!next) continue;
            shops++;
            expect(next).toHaveLength(old.length);
            const diff = next.map((_, k) => k).filter(k => next[k]!.id !== old[k]!.id);
            expect(diff).toHaveLength(1);
            const k = diff[0]!;
            expect(isExpeditionV2CardId(next[k]!.id)).toBe(true);
            expect(next[k]!.price).toBe(old[k]!.price);
            expect(db.cards[next[k]!.id]!.rarity).toBe(db.cards[old[k]!.id]!.rarity);
          }
          if (b.shopAt[node] && c.shopAt[node]) expect(c.shopAt[node]).toEqual(b.shopAt[node]);
        }
      });
    }
    expect(rewards).toBeGreaterThan(0);
    expect(shops, "the sample must reach at least one shop to audit the swap").toBeGreaterThan(0);
  }, 300_000);

  it("keeps v1 byte-compatible: the 5-argument createTrial plays exactly the explicit v1 route", () => {
    for (const tier of TIERS) for (const build of BUILDS) for (const seed of [0, 1, 2, 3]) {
      const legacy = playRoute("A", tier, build, seed, true);
      expect(legacy).toEqual(rows(tier, "A").find(r => r.build === build && r.seed === seed));
      expect(legacy.clean).toBe(true);
    }
  }, 300_000);

  it("replays deterministically", () => {
    for (const tier of TIERS) for (const arm of ARM_IDS) for (const build of BUILDS) for (const seed of [0, 1, 2]) {
      expect(playRoute(arm, tier, build, seed)).toEqual(rows(tier, arm).find(r => r.build === build && r.seed === seed));
    }
  }, 300_000);

  it("reports results by tier, arm and build with paired differences, without assuming a result", () => {
    const report = buildReport();
    for (const tier of TIERS) {
      const t = report.tiers[`tier${tier}`]!;
      for (const arm of ARM_IDS) {
        const all = t.arms[arm]!.all;
        expect(all.routes).toBe(SEED_COUNT * BUILDS.length);
        expect(all.wins + all.deaths).toBe(all.routes);
        expect(t.arms[arm]!.blade.routes + t.arms[arm]!.talisman.routes).toBe(all.routes);
      }
      for (const name of ["B-A dilution", "C-B new cards usable", "C-A net"] as const) {
        const p = t.pairs[name].all;
        expect(p.routes).toBe(SEED_COUNT * BUILDS.length);
        expect(p.seedClusters).toBe(SEED_COUNT);
        expect(p.wins.bothWin + p.wins.bothLose + p.wins.xOnly + p.wins.yOnly).toBe(p.routes);
        expect(p.hp.better + p.hp.worse + p.hp.same).toBe(p.routes);
        expect(p.hp.ci95[0]).toBeLessThanOrEqual(p.hp.meanDelta);
        expect(p.hp.ci95[1]).toBeGreaterThanOrEqual(p.hp.meanDelta);
        expect(p.routesWhereRunsDiffer).toBeLessThanOrEqual(p.routes);
      }
      // B and A differ only where the overlay mattered; C and A can only differ if something in the offers differs.
      expect(t.newCardsInC.offered).toBeGreaterThan(0);
    }
    for (const w of report.warnings) console.warn("Expedition v2 balance warning: " + w);
    console.log("Expedition v2 balance " + JSON.stringify(report));
    if (env.SWORDCARD_BENCHMARK) {
      console.log("Expedition v2 routes " + JSON.stringify(TIERS.flatMap(tier => ARM_IDS.flatMap(arm => rows(tier, arm).map(r => ({
        tier, arm, build: r.build, seed: r.seed, won: r.won, hp: r.hp, turns: r.turns, nodes: r.nodes.length, plays: r.plays, deck: r.deck,
      }))))));
    }
  }, 300_000);
});
