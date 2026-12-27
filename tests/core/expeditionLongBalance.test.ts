import { describe, expect, it } from "vitest";
import { GAME_DB } from "../../src/content";
import { effectiveCard, endTurn, playCard, startBattle, usePotion } from "../../src/core/battle";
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
type Tier = 0 | 1 | 2 | 3;
type Counts = Record<string, number>;
const db = trialDb(GAME_DB, true);
const env = (globalThis as unknown as { process?: { env?: Record<string, string> } }).process?.env ?? {};
const SEED_COUNT = Math.max(32, Math.floor(Number(env.SWORDCARD_LONG_SEEDS)) || 32);
const SEEDS = Array.from({ length: SEED_COUNT }, (_, i) => i);
const BUILDS: TrialBuild[] = ["blade", "talisman"];
const TIERS: Tier[] = env.SWORDCARD_LONG_TIERS==="3"?[3]:[0,1,2,3];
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

// Long vs standard, identical build/seed/first-act map, same lookahead. Record deaths and act entry rather than inventing a quality score.
const mean=(xs:number[])=>xs.length?xs.reduce((a,b)=>a+b,0)/xs.length:0;
const median=(xs:number[])=>{if(!xs.length)return 0;const a=[...xs].sort((x,y)=>x-y);return a[Math.floor(a.length/2)]!;};
type Length="standard"|"long";
type Row={length:Length;tier:Tier;build:TrialBuild;seed:number;won:boolean;firstClear:boolean;entered2:boolean;firstHp:number;act2Hp:number;hp:number;floor:number;turns:number;battles:number;act2Turns:number[];bossReached:boolean;relics:string[];picks:number;shops:number;mismatch:number;boon:string};
function chooseRelic(s:TrialState,offer:TrialRelic[],ahead:ExpeditionNode[]){
 const fights=ahead.filter(n=>FIGHT_KINDS.has(n.kind)).length+(s.expedition?.length==="long"&&trialAct(s)===1?5:0);
 const p:ProbeIn={tier:(s.challenge??0) as Tier,build:s.build,deck:s.deck,nextUid:s.nextUid,hp:s.hp,maxHp:s.maxHp,relics:s.relics};
 const none=meanLoss(p,DECISION_PROBES),v=offer.map(r=>({r,value:BATTLE_RELICS.includes(r)?(none-meanLoss({...p,relics:[...s.relics,r]},DECISION_PROBES))*fights:r==="spring"?Math.min(SPRING_HEAL,none)*Math.max(0,fights-1):0}));
 const top=v.reduce<{r:TrialRelic;value:number}|null>((a,b)=>b.value>EPS&&(!a||b.value>a.value+EPS)?b:a,null);
 return top?.r??(offer.includes("purse")&&ahead.some(n=>n.kind==="shop")?"purse":null);
}
function simulate(length:Length,tier:Tier,build:TrialBuild,seed:number):Row{
 let s=createTrial(GAME_DB,seed,build,"expedition",tier,"v2","v2",length);const side=seed%3;
 const row:Row={length,tier,build,seed,won:false,firstClear:false,entered2:false,firstHp:0,act2Hp:0,hp:0,floor:0,turns:0,battles:0,act2Turns:[],bossReached:false,relics:[],picks:0,shops:0,mismatch:0,boon:""};
 let pilot=makePilot(true,()=>row.mismatch++),relicDone=false,turnCount=0,boss=false,pending:TrialRelic|null=null;
 const perform=(a:TrialAction)=>{const prior=s;const n=trialAction(GAME_DB,s,a);if(!Number.isFinite(n.hp)||n.hp<0||n.hp>n.maxHp||n.relics.length>trialRelicCap(n)||n.deck.some(c=>c.defId.startsWith("tr_a2_")))throw Error(`invalid real state ${seed} ${length} ${trialDisplayFloor(n)} ${a.type}`);if(a.type==="endTurn"){row.turns++;turnCount++;}if(prior.phase==="battle"&&n.phase!=="battle"&&trialAct(prior)===2)row.act2Turns.push(turnCount);return n;};
 for(let i=0;i<6000&&s.phase!=="won"&&s.phase!=="lost";i++){
  switch(s.phase){
   case "route":{const nodes=expeditionChoices(s.expedition!.map,s.expedition!.path.at(-1)??"0:1"),n=nodes.find(x=>x.lane===side)??nodes[0]!;boss=n.kind==="boss";if(trialAct(s)===2&&boss)row.bossReached=true;s=perform({type:"travel",node:n.id});if(s.phase==="battle"){row.battles++;pilot=makePilot(true,()=>row.mismatch++);turnCount=0;relicDone=false;}break;}
   case "battle":{const prev=s;s=perform(pilot(s));if(prev.phase==="battle"&&s.phase!=="battle"&&boss&&trialAct(prev)===1&&s.phase!=="lost"){row.firstClear=true;row.firstHp=s.hp;}break;}
   case "loot":{const l=s.loot!;if(l.potion){s=perform({type:"lootPotion",choice:s.potions?.includes(null)?"take":"skip"});break;}if(l.coins){s=perform({type:"loot",choice:"coins"});break;}if(l.relic&&!relicDone){relicDone=true;pending=chooseRelic(s,availableRelics(s),walk(s.expedition!.map,s.expedition!.path.at(-1)??"0:1",side));if(pending){s=perform({type:"loot",choice:"relic"});break;}}s=perform({type:"loot",choice:s.rewards.length?"cards":"continue"});break;}
   case "relic":{if(!pending)throw Error("missing relic selection");s=perform({type:"relic",relic:pending});pending=null;break;}
   case "reward":{const avg=deckAvg(s),top=s.rewards.map(id=>({id,v:score(id,false)})).sort((a,b)=>b.v-a.v)[0];const pick=top&&top.v>avg?top.id:null;if(pick)row.picks++;s=perform({type:"reward",card:pick});break;}
   case "shop":{const avg=deckAvg(s),buy=s.shop!.offers.filter(o=>!o.sold&&o.price<=s.gold).map(o=>({id:o.id,v:score(o.id,false)})).filter(x=>x.v>avg).sort((a,b)=>b.v-a.v)[0];const low=[...s.deck].sort((a,b)=>score(a.defId,a.upgraded)-score(b.defId,b.upgraded))[0];if(buy){row.shops++;s=perform({type:"shop",choice:"buy",card:buy.id});}else if(low&&s.deck.length>13&&!s.shop!.removed&&s.gold>=s.shop!.removePrice&&score(low.defId,low.upgraded)<avg-1)s=perform({type:"shop",choice:"remove",uid:low.uid});else s=perform({type:"shop",choice:"leave"});break;}
   case "camp":{const best=s.deck.filter(c=>!c.upgraded&&db.cards[c.defId]?.upgrade).map(c=>({uid:c.uid,gain:score(c.defId,true)-score(c.defId,false)})).sort((a,b)=>b.gain-a.gain)[0];s=perform(s.hp>s.maxHp*.60&&best&&best.gain>.5?{type:"camp",choice:"forge",uid:best.uid}:{type:"camp",choice:"rest"});break;}
   case "event":s=perform({type:"event",choice:"pass"});break;
   case "act":{const view=describeActTransition(s,db),best=s.deck.filter(c=>view.boons.find(x=>x.boon==="forge")!.uids.includes(c.uid)).map(c=>({uid:c.uid,gain:score(c.defId,true)-score(c.defId,false)})).sort((a,b)=>b.gain-a.gain)[0],low=[...s.deck].sort((a,b)=>score(a.defId,a.upgraded)-score(b.defId,b.upgraded))[0];if(view.hpAfterHeal<s.maxHp*.75){row.boon="vigor";s=perform({type:"act",boon:"vigor"});}else if(best&&best.gain>=1){row.boon="forge";s=perform({type:"act",boon:"forge",uid:best.uid});}else if(low&&s.deck.length>14&&score(low.defId,low.upgraded)<deckAvg(s)-1){row.boon="purge";s=perform({type:"act",boon:"purge",uid:low.uid});}else{row.boon="vigor";s=perform({type:"act",boon:"vigor"});}row.entered2=true;row.act2Hp=s.hp;break;}
  }
 }
 if(s.phase!=="won"&&s.phase!=="lost")throw Error(`nonterminating ${seed} ${length}`);row.won=s.phase==="won";row.hp=row.won?s.hp:0;row.floor=trialDisplayFloor(s);row.relics=s.relics;return row;
}
function summarize(a:Row[]){return {runs:a.length,wins:a.filter(x=>x.won).length,firstClear:a.filter(x=>x.firstClear).length,entered2:a.filter(x=>x.entered2).length,boss2Reached:a.filter(x=>x.bossReached).length,avgFirstHp:+mean(a.filter(x=>x.firstClear).map(x=>x.firstHp)).toFixed(2),avgAct2Hp:+mean(a.filter(x=>x.entered2).map(x=>x.act2Hp)).toFixed(2),meanHp:+mean(a.map(x=>x.hp)).toFixed(2),avgRelics:+mean(a.map(x=>x.relics.length)).toFixed(2),meanFloor:+mean(a.map(x=>x.floor)).toFixed(2),medianAct2Turns:median(a.flatMap(x=>x.act2Turns)),deaths:a.filter(x=>!x.won).reduce<Record<number,number>>((r,x)=>(r[x.floor]=(r[x.floor]??0)+1,r),{}),boons:a.reduce<Record<string,number>>((r,x)=>(x.boon&&(r[x.boon]=(r[x.boon]??0)+1),r),{})};}
describe("optional long expedition real balance",()=>{
 it("runs two lengths, two builds, tiers 0–3 and 32 paired seeds through actual legal reducer choices",()=>{
  const rows:Row[]=[];for(const tier of TIERS)for(const length of ["standard","long"] as const)for(const build of BUILDS)for(const seed of SEEDS)rows.push(simulate(length,tier,build,seed));
  expect(rows.length).toBe(SEED_COUNT*TIERS.length*4);expect(rows.every(x=>x.mismatch===0)).toBe(true);const stats=Object.fromEntries(TIERS.map(tier=>[tier,Object.fromEntries((["standard","long"] as const).map(length=>[length,Object.fromEntries(BUILDS.map(build=>[build,summarize(rows.filter(r=>r.tier===tier&&r.length===length&&r.build===build))]))]))]));console.log("Expedition long balance "+JSON.stringify(stats));
 },600_000);
});