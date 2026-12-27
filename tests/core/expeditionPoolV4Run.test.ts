import { describe, it, expect } from "vitest";
import { GAME_DB } from "../../src/content";
import { endTurn, playCard, startBattle } from "../../src/core/battle";
import { Rng } from "../../src/core/rng";
import { EXPEDITION_CHECKPOINT_KEY, EXPEDITION_V4_CHECKPOINT_KEY, loadExpeditionCheckpoint, loadExpeditionV4Checkpoint, persistExpeditionSnapshot, persistExpeditionV4Snapshot } from "../../src/core/trial/expeditionCheckpoint";
import { applyPoolV4Battle, poolV4Archetype, poolV4Offerable, poolV4Slot, v4RemovePrice, V4_PRICE } from "../../src/core/trial/expeditionPoolV4";
import { POOL_V4_CARD_IDS, isPoolV4Card, isPoolV4Token, poolV4Cards } from "../../src/core/trial/expeditionPoolV4Cards";
import { parseExpeditionSnapshot } from "../../src/core/trial/expeditionSnapshot";
import { createTrial, stockTrialShop, trialAction, trialAct, trialCanPlay, trialDb, type TrialState } from "../../src/core/trial/run";
import { newGoldenRun, runBot, type GoldenConfig } from "./expeditionGolden";

const db = trialDb(GAME_DB, true, "v3", "v4");
const V4 = poolV4Cards();
const env = (globalThis as unknown as { process?: { env?: Record<string, string> } }).process?.env ?? {};
const roundTrip = (s: TrialState) => parseExpeditionSnapshot(JSON.parse(JSON.stringify({ ...s, events: [] })), trialDb(GAME_DB, true));
const memory = () => { const m = new Map<string, string>(); return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) }; };
const look = (id: string) => db.cards[id];

describe("v4 pool: opt-in marker and isolation", () => {
  it("poolSet only with class v3; legacy runs never carry the fields", () => {
    expect(() => createTrial(GAME_DB, 1, "blade", "expedition", 0, "v2", "v2", "standard", undefined, "v4")).toThrow();
    expect(() => createTrial(GAME_DB, 1, "blade", "expedition", 0, "v2", "v2", "standard", "v3", "v7" as never)).toThrow();
    const v4 = createTrial(GAME_DB, 1, "blade", "expedition", 0, "v2", "v2", "epic", "v3", "v4");
    expect([v4.expedition!.poolSet, v4.expedition!.v4]).toEqual(["v4", { pity: 0, removals: 0 }]);
    const v3 = createTrial(GAME_DB, 1, "blade", "expedition", 0, "v2", "v2", "epic", "v3");
    expect("poolSet" in v3.expedition! || "v4" in v3.expedition!).toBe(false);
    // Same opening otherwise: map, deck, HP and relic come from the v3 profile.
    const { poolSet: _p, v4: _s, ...rest } = v4.expedition!;
    expect(JSON.stringify({ ...v4, expedition: rest })).toBe(JSON.stringify(v3));
  });
});

type Stats = { rows: number; shops: number; offered: Record<string, number>; picked: Record<string, number>; maxEvents: number; snapshots: number };
function audit(config: GoldenConfig, seed: number, build: "blade" | "talisman", tier: 0 | 2, st: Stats) {
  let firstSeen = false;
  return runBot(newGoldenRun(config, seed, build, tier), seed, {
    observe: (prev, action, next) => {
      st.maxEvents = Math.max(st.maxEvents, next.events.length);
      expect(next.events.length).toBeLessThanOrEqual(300);
      if (next.phase === "loot" && prev.phase === "battle") {
        const r = next.rewards;
        st.rows++;
        expect(new Set(r).size).toBe(r.length);
        expect(r.length).toBe(3);
        expect(r.every((id) => poolV4Offerable(build).includes(id))).toBe(true);
        for (const id of r) st.offered[id] = (st.offered[id] ?? 0) + 1;
        if (!firstSeen && trialAct(next) === 1) { firstSeen = true; expect(new Set(r.map(poolV4Archetype)).size).toBe(3); }
        if (prev.floor === 11 && next.phase === "loot" && trialAct(prev) < (config === "v4_33" ? 3 : config === "v4_22" ? 2 : 1)) expect(r.every((id) => look(id)!.rarity === "rare")).toBe(true);
      }
      if (action.type === "reward" && action.card) st.picked[action.card] = (st.picked[action.card] ?? 0) + 1;
      if (next.phase === "shop" && prev.phase !== "shop") {
        st.shops++;
        const o = next.shop!.offers, slots = o.slice(0, 5).map((x) => poolV4Slot(look, x.id));
        expect(o.length).toBe(7);
        expect(slots).toEqual(["attack", "attack", "skill", "skill", "power"]);
        expect(o.slice(5).map((x) => [isPoolV4Card(x.id) && POOL_V4_CARD_IDS.neutral.includes(x.id as never), look(x.id)!.rarity])).toEqual([[true, "uncommon"], [true, "rare"]]);
        const full = (id: string) => V4_PRICE[look(id)!.rarity as "common"] + (trialAct(next) - 1) * 5;
        expect(o.filter((x) => x.price < full(x.id)).length).toBe(1);
        expect(next.shop!.removePrice).toBe(v4RemovePrice(next.expedition!.v4!.removals));
        expect(next.shop!.supplies?.relics.length).toBeGreaterThan(0);
      }
      // Snapshot legality at every phase change and every new player turn (incl. powers, tally, purse).
      if (next.phase !== prev.phase || (next.battle && prev.battle && next.battle.turn !== prev.battle.turn)) {
        if (next.phase !== "won" && next.phase !== "lost") {
          st.snapshots++;
          const back = roundTrip(next);
          expect(back, `${config}/${build}/${seed} ${next.phase} f${next.floor}`).not.toBeNull();
          expect(back).toEqual({ ...next, events: [] });
        }
      }
      if (next.battle) {
        // Conservation: every deck card is still in exactly one pile; anything extra is a token or a status card.
        const piles = [...next.battle.draw, ...next.battle.hand, ...next.battle.discard, ...next.battle.exhaust];
        expect(new Set(piles.map((c) => c.uid)).size).toBe(piles.length);
        const deck = new Set(next.deck.map((c) => c.uid));
        expect(piles.filter((c) => deck.has(c.uid)).length).toBe(deck.size);
        expect(piles.filter((c) => !deck.has(c.uid)).every((c) => isPoolV4Token(c.defId) || !!look(c.defId)!.unplayable)).toBe(true);
      }
    },
  });
}

describe("v4 pool: seeded full runs (rewards, shops, snapshots, conservation)", () => {
  const seeds = Number(env.SWORDCARD_V4_SEEDS ?? 64);
  it(`${seeds} seeds x both classes, epic 33 floors (plus 11/22 tier 2 samples) finish with legal rewards, shops and saves`, () => {
    const st: Stats = { rows: 0, shops: 0, offered: {}, picked: {}, maxEvents: 0, snapshots: 0 };
    const outcome: Record<string, number> = {};
    for (const build of ["blade", "talisman"] as const) for (let seed = 0; seed < seeds; seed++) {
      const r = audit("v4_33", seed, build, 0, st);
      expect(["won", "lost"]).toContain(r.final.phase);
      outcome[`${build}/${r.final.phase}`] = (outcome[`${build}/${r.final.phase}`] ?? 0) + 1;
    }
    for (const config of ["v4_11", "v4_22"] as const) for (const build of ["blade", "talisman"] as const) for (const seed of [0, 1, 2]) {
      expect(["won", "lost"]).toContain(audit(config, seed, build, 2, st).final.phase);
    }
    const v4Offered = Object.keys(st.offered).filter(isPoolV4Card).length;
    console.log(JSON.stringify({ seeds, outcome, rewardRows: st.rows, shops: st.shops, snapshots: st.snapshots, maxEventsPerAction: st.maxEvents, distinctOffered: Object.keys(st.offered).length, v4CardsOffered: v4Offered, distinctPicked: Object.keys(st.picked).length, v4Picked: Object.keys(st.picked).filter(isPoolV4Card).length }));
    // 每張可掉落的 v4 新牌都要真的出現在獎勵或商店（樣本太小時不檢查）
    if (seeds >= 32) expect(v4Offered).toBe(POOL_V4_CARD_IDS.blade.length + POOL_V4_CARD_IDS.talisman.length + POOL_V4_CARD_IDS.neutral.length);
  }, 900000);
});

describe("v4 pool: shop supplies, progressive removal, coins", () => {
  it("act-1 shop sells relics/potions in v4 only; removal price rises 50 → 75 and persists", () => {
    const at = { ...createTrial(GAME_DB, 3, "blade", "expedition", 0, "v2", "v2", "epic", "v3", "v4"), phase: "shop", floor: 3, gold: 500 } as TrialState;
    const open: TrialState = { ...at, shop: stockTrialShop(at) };
    expect(open.shop!.supplies!.relics.length).toBe(3);
    const relic = open.shop!.supplies!.relics[0]!;
    expect(trialAction(GAME_DB, open, { type: "shop", choice: "buyRelic", relic: relic.id }).relics).toContain(relic.id);
    const potion = open.shop!.supplies!.potions[0]!;
    expect(trialAction(GAME_DB, open, { type: "shop", choice: "buyPotion", potion: potion.id }).potions).toContain(potion.id);
    expect(open.shop!.removePrice).toBe(50);
    const removed = trialAction(GAME_DB, open, { type: "shop", choice: "remove", uid: open.deck[0]!.uid });
    expect([removed.gold, removed.expedition!.v4!.removals, removed.shop!.removed]).toEqual([450, 1, true]);
    expect(() => trialAction(GAME_DB, removed, { type: "shop", choice: "remove", uid: removed.deck[0]!.uid })).toThrow();
    expect(stockTrialShop({ ...removed, shop: null }).removePrice).toBe(75);
    // Same act-1 shop in the legacy v3 epic: no supplies, and buying a relic is still refused.
    const legacy = { ...createTrial(GAME_DB, 3, "blade", "expedition", 0, "v2", "v2", "epic", "v3"), phase: "shop", floor: 3, gold: 500 } as TrialState;
    const legacyOpen: TrialState = { ...legacy, shop: stockTrialShop(legacy) };
    expect(legacyOpen.shop!.supplies).toBeUndefined();
    expect(() => trialAction(GAME_DB, legacyOpen, { type: "shop", choice: "buyRelic", relic: relic.id })).toThrow();
  });

  it("coins: purse starts at run gold, spent/earned coins settle into gold after a win", () => {
    const b = startBattle(db, { seed: 9, party: [{ charId: "li_xiaoyao", hp: 60, maxHp: 62 }], deck: [{ uid: 1, defId: "tr_strike", upgraded: false }], enemies: ["trial_sprout"] }).state;
    applyPoolV4Battle(b, 4);
    b.hand = [{ uid: 50, defId: "tr_v4_n_coindart", upgraded: false }, { uid: 51, defId: "tr_v4_n_thrift", upgraded: false }];
    expect(trialCanPlay(db, b, 50, 0)).toMatch(/銅錢不足/);
    const after = playCard(db, b, 51, null).state;
    expect([after.purse, after.coinsGained]).toEqual([10, 6]);
    expect(trialCanPlay(db, after, 50, 0)).toBeNull();
    const spent = playCard(db, after, 50, 0).state;
    expect([spent.purse, spent.coinsGained]).toEqual([5, 1]);
  });
});

describe("v4 pool: snapshot and checkpoint legality", () => {
  const v4Battle = () => {
    let s = newGoldenRun("v4_33", 2, "talisman");
    s = runBot(s, 2, { stop: (x) => x.phase === "battle" }).final;
    return s;
  };
  it("a mid-battle v4 save with a played power round-trips; forged fields are rejected", () => {
    let s = v4Battle();
    const b = structuredClone(s.battle!);
    b.hand.push({ uid: b.nextUid++, defId: "tr_v4_t_ashheart", upgraded: false });
    b.qi = 3;
    const played = playCard(db, b, b.hand.at(-1)!.uid, null).state;
    s = { ...s, battle: played };
    expect(roundTrip(s)).not.toBeNull();
    const bad = (f: (x: TrialState) => void) => { const x = structuredClone(s); f(x); return roundTrip(x); };
    expect(bad((x) => { x.battle!.powers![0]!.triggers = [{ on: "turn_start", effects: [{ kind: "gain_qi", amount: 9 }] }]; })).toBeNull();
    expect(bad((x) => { x.battle!.powers![0]!.id = "tr_v4_b_rain"; })).toBeNull();
    expect(bad((x) => { x.battle!.purse = 999; })).toBeNull();
    expect(bad((x) => { x.battle!.v4!.keepBlock = true; })).toBeNull();
    expect(bad((x) => { x.battle!.v4!.fires = 99; })).toBeNull();
    expect(bad((x) => { delete x.battle!.v4; })).toBeNull();
    expect(bad((x) => { x.deck.push({ uid: x.nextUid++, defId: "tr_v4_tok_swallow", upgraded: false }); })).toBeNull();
    expect(bad((x) => { x.deck.push({ uid: x.nextUid++, defId: "tr_v4_b_rain", upgraded: false }); })).toBeNull();
    expect(bad((x) => { delete x.expedition!.v4; })).toBeNull();
    expect(bad((x) => { x.expedition!.v4!.pity = 999; })).toBeNull();
    // A legacy (v3) save may not mention any v4 card, field or power.
    expect(bad((x) => { delete x.expedition!.poolSet; delete x.expedition!.v4; })).toBeNull();
    const v3 = runBot(newGoldenRun("epic33", 2, "talisman"), 2, { stop: (x) => x.phase === "battle" }).final;
    expect(roundTrip(v3)).not.toBeNull();
    const legacyBad = (f: (x: TrialState) => void) => { const x = structuredClone(v3); f(x); return roundTrip(x); };
    expect(legacyBad((x) => { x.deck.push({ uid: x.nextUid++, defId: "tr_v4_t_bone", upgraded: false }); })).toBeNull();
    expect(legacyBad((x) => { x.battle!.v4 = { tally: { cards: 0, attacks: 0, discards: 0 }, fires: 0 }; })).toBeNull();
    expect(legacyBad((x) => { x.battle!.powers = structuredClone(s.battle!.powers!); })).toBeNull();
  });

  it("v4 saves use their own key; the legacy key never accepts or yields a v4 run", () => {
    const s = v4Battle(), store = memory();
    expect(persistExpeditionSnapshot(GAME_DB, store, s)).toBe(false);
    expect(store.m.has(EXPEDITION_CHECKPOINT_KEY)).toBe(false);
    expect(persistExpeditionV4Snapshot(GAME_DB, store, s)).toBe(true);
    expect([...store.m.keys()]).toEqual([EXPEDITION_V4_CHECKPOINT_KEY]);
    expect(loadExpeditionV4Checkpoint(GAME_DB, store)!.state).toEqual({ ...s, events: [] });
    expect(loadExpeditionCheckpoint(GAME_DB, store)).toBeNull();
    store.m.set(EXPEDITION_CHECKPOINT_KEY, store.m.get(EXPEDITION_V4_CHECKPOINT_KEY)!);
    expect(loadExpeditionCheckpoint(GAME_DB, store)).toBeNull();
    const v3 = runBot(newGoldenRun("epic33", 2, "talisman"), 2, { stop: (x) => x.phase === "battle" }).final;
    expect(persistExpeditionV4Snapshot(GAME_DB, store, v3)).toBe(false);
    store.m.clear();
    expect(persistExpeditionSnapshot(GAME_DB, store, v3)).toBe(true);
    expect(loadExpeditionV4Checkpoint(GAME_DB, store)).toBeNull();
  });
});

describe("v4 battle fuzz: random legal actions terminate and conserve cards", () => {
  const battles = Number(env.SWORDCARD_V4_FUZZ ?? 2000);
  it(`${battles} seeded battles: <=300 events per action, ends or reaches turn 60, no card lost`, () => {
    const droppable = [...POOL_V4_CARD_IDS.blade, ...POOL_V4_CARD_IDS.talisman, ...POOL_V4_CARD_IDS.neutral];
    const foes = [["trial_sprout"], ["trial_mask", "trial_sprout"], ["trial_idol_elite"], ["trial_mask_curse", "trial_sprout_toxic"], ["trial_idol_boss"]];
    let maxEvents = 0, ended = 0, capped = 0, budgets = 0;
    for (let n = 0; n < battles; n++) {
      const rng = new Rng(n * 7919 + 13);
      const ids = ["tr_strike", "tr_strike", "tr_guard", "tr_guard", ...Array.from({ length: 6 + rng.int(10) }, () => rng.pick(droppable)), ...(n % 5 === 0 ? ["tr_a3_shade"] : [])];
      const deck = ids.map((defId, i) => ({ uid: i + 1, defId, upgraded: rng.next() < 0.3 && !!V4[defId]?.upgrade }));
      let b = startBattle(db, { seed: n, party: [{ charId: "li_xiaoyao", hp: 62, maxHp: 62 }], deck, enemies: rng.pick(foes) }).state;
      applyPoolV4Battle(b, 20);
      for (let actions = 0; b.outcome === "ongoing" && b.turn <= 60; actions++) {
        expect(actions).toBeLessThan(5000);
        const plays = b.hand.flatMap((c) => (V4[c.defId] ?? db.cards[c.defId])!.target === "enemy" ? b.enemies.map((_, i) => ({ uid: c.uid, t: i as number | null })) : [{ uid: c.uid, t: null }]).filter((p) => !trialCanPlay(db, b, p.uid, p.t));
        const step = plays.length && rng.next() < 0.8 ? (() => { const p = rng.pick(plays); return playCard(db, b, p.uid, p.t); })() : endTurn(db, b);
        maxEvents = Math.max(maxEvents, step.events.length);
        budgets += step.events.filter((e) => e.type === "budget").length;
        expect(step.events.length).toBeLessThanOrEqual(300);
        b = step.state;
        const piles = [...b.draw, ...b.hand, ...b.discard, ...b.exhaust];
        expect(new Set(piles.map((c) => c.uid)).size).toBe(piles.length);
        expect(deck.every((c) => piles.some((p) => p.uid === c.uid))).toBe(true);
        expect(piles.filter((c) => c.uid > deck.length).every((c) => isPoolV4Token(c.defId) || !!db.cards[c.defId]!.unplayable)).toBe(true);
        expect(b.hand.length).toBeLessThanOrEqual(10);
      }
      if (b.outcome !== "ongoing") ended++; else capped++;
    }
    console.log(JSON.stringify({ battles, ended, cappedAtTurn60: capped, maxEventsPerAction: maxEvents, budgetEvents: budgets }));
  }, 900000);
});
