import { GAME_DB } from "../../src/content";
import { effectiveCard, endTurn, playCard, startBattle, usePotion } from "../../src/core/battle";
import { eligibleHandChoices,validateHandChoice } from "../../src/core/battle/handChoice";
import { cardDef } from "../../src/core/cards";
import { expeditionCampHeal } from "../../src/core/trial/expeditionChallenge";
import { expeditionChoices, expeditionMap, type ExpeditionMap, type ExpeditionNode } from "../../src/core/trial/expeditionMap";
import { TRIAL_POTION_IDS, trialPotionUseError, type TrialPotionId } from "../../src/core/trial/expeditionPotions";
import { EXPEDITION_V2_RELIC_IDS, FURNACE_WEAK, isExpeditionV2Relic, PURSE_COINS, SPRING_HEAL, VENOM_POISON } from "../../src/core/trial/expeditionRelics";
import { availableRelics, createTrial, describeActTransition, trialAct, trialDisplayFloor, trialRelicCap, resolveTrialCombat, trialAction, trialCanPlay, trialDb, type TrialAction, type TrialBuild, type TrialRelic, type TrialState } from "../../src/core/trial/run";
import type { BattleState } from "../../src/core/types";

/**
 * Two-act balance audit (shared real-engine planner derived from Claude relic balance audit). Every arm plays the v2 card pool with the same card / reward / potion / rest /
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
 * Knobs: SWORDCARD_LONG_SEEDS (>= 32, seeds per build), SWORDCARD_BENCHMARK (also print per-route rows).
 */
type Arm = "A" | "B" | "C";
type Tier = 0 | 2;
type Counts = Record<string, number>;
// Includes the opt-in v4 cards so the same planner can pilot v4 battles; legacy decks never reference them.
const db = trialDb(GAME_DB, true, "v3", "v7","variety","variety","expanded");
const env = (globalThis as unknown as { process?: { env?: Record<string, string> } }).process?.env ?? {};
const SEED_COUNT = Math.max(32, Math.floor(Number(env.SWORDCARD_LONG_SEEDS)) || 32);
const SEEDS = Array.from({ length: SEED_COUNT }, (_, i) => i);
const BUILDS: TrialBuild[] = ["blade", "talisman"];
const TIERS: Tier[] = [0, 2];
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
const W_HERO = 1.5, HORIZON = 2, BEAM = 3, DEPTH = 5, EVAL_CAP = 80, WIN = 10_000, EPS = 1e-9;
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
const machines=(b:BattleState)=>b.v7?(b.v7.stance==="calm"?2:0)+b.v7.insight*.65:0;
type Base = { hero: number; foes: number; str: number; hits: number;machines:number };
const baseOf = (b: BattleState): Base => ({ hero: heroEff(b), foes: foesEff(b), str: b.party[0]!.status.strength, hits: hitsPerTurn(b),machines:machines(b) });
function terminal(node: BattleState, base: Base, draft = false): number {
  if (node.outcome === "won") return draft ? 8 + (heroEff(node) - base.hero) * W_HERO + base.foes : WIN + node.party[0]!.hp * W_HERO;
  if (node.outcome !== "ongoing") return draft ? -50 : -WIN;
  const f = endTurn(db, node).state;
  if (f.outcome === "won") return draft ? 8 + (heroEff(f) - base.hero) * W_HERO + base.foes : WIN + f.party[0]!.hp * W_HERO;
  if (f.outcome !== "ongoing") return draft ? -50 : -WIN;
  return W_HERO * (heroEff(f) - base.hero) + (base.foes - foesEff(f)) + (f.party[0]!.status.strength - base.str) * base.hits * HORIZON + machines(f)-base.machines;
}
type Step = { uid: number; target: number | null; defId: string; upgraded: boolean; pickUid?:number };
const stepKey = (x: Step) => `${x.defId}#${x.uid}${x.upgraded ? "+" : ""}@${x.target}/${x.pickUid??"-"}`;
function candidates(b: BattleState): Step[] {
  const seen = new Set<string>(), out: Step[] = [];
  const foes = b.enemies.map((e, i) => ({ e, i })).filter(x => !x.e.dead);
  for (const c of b.hand) {
    const def = effectiveCard(db, b, c);
    const targets: (number | null)[] = def.target === "enemy" ? foes.map(x => x.i) : def.target === "ally" ? [0] : [null];
    for (const t of targets) {
      if(trialCanPlay(db,b,c.uid,t))continue;
      const choices=eligibleHandChoices(db,b,c.uid);
      const picks=choices.length?choices.map(x=>x.uid):[undefined];
      for(const pickUid of picks){const step={uid:c.uid,target:t,defId:c.defId,upgraded:c.upgraded,pickUid},key=stepKey(step);if(!seen.has(key)&&!validateHandChoice(db,b,c.uid,pickUid)){seen.add(key);out.push(step);}}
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
        const b = playCard(db, node.b, c.uid, c.target,c.pickUid).state;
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
  b.discard = []; b.exhaust = []; b.nextUid = uid; b.qi = b.maxQi; b.v5={retainOnce:[],discounts:{}};b.v7={stance:"neutral",insight:0,enlightenmentTurn:null,starterUsed:false};b.v4={tally:{cards:0,attacks:0,discards:0},fires:0};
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
  const fire=slot("tr_potion_fire");if(fire>=0){const victim=b.enemies.findIndex(e=>!e.dead&&e.hp+e.block<=12);if(victim>=0)return usePot(fire,victim);}
  const smoke=slot("tr_potion_smoke");if(smoke>=0&&f.attackLoss>0){const r=effect(smoke,null);if(r.saved>=4||r.rescued)return usePot(smoke,null);}
  const poison=slot("tr_potion_venom");if(poison>=0&&b.turn<=2){const target=b.enemies.findIndex(e=>!e.dead&&e.hp>=35);if(target>=0)return usePot(poison,target);}
  const might=slot("tr_potion_might");if(might>=0&&b.turn<=2&&b.enemies.reduce((n,e)=>n+(e.dead?0:e.hp),0)>45)return usePot(might,null);
  const rupture=slot("tr_potion_rupture");if(rupture>=0&&b.turn<=3){const target=b.enemies.findIndex(e=>!e.dead&&e.hp>=32&&!e.status.vulnerable);if(target>=0)return usePot(rupture,target);}
  const focus=slot("tr_potion_focus");if(focus>=0&&b.qi>=2&&b.hand.length<=4)return usePot(focus,null);
  const twin=slot("tr_potion_twin");if(twin>=0&&b.qi<=2&&(danger||b.hand.length>=2))return usePot(twin,null);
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
      if (!b.hand.some(c => c.uid === st.uid) || trialCanPlay(db, b, st.uid, st.target)||validateHandChoice(db,b,st.uid,st.pickUid)) { onMismatch(); queue = []; doneTurn = b.turn; }
      else return { type: "play", uid: st.uid, target: st.target,...(st.pickUid===undefined?{}:{pickUid:st.pickUid}) };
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

export {makePilot,score,deckAvg,db};
