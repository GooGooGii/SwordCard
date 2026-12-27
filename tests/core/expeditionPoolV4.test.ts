import { describe, it, expect } from "vitest";
import manifest from "../../docs/POOL_V4_ASSETS.json";
import { GAME_DB } from "../../src/content";
import { endTurn, playCard, startBattle } from "../../src/core/battle";
import { V4_FIRE_BUDGET } from "../../src/core/battle/effectsV4";
import { cardDef } from "../../src/core/cards";
import { describeCard } from "../../src/core/describe";
import { poolV4ClassPool } from "../../src/core/trial/expeditionPoolV4";
import { POOL_V4_CARD_IDS, POOL_V4_LEGACY_ARCHETYPE, poolV4Cards } from "../../src/core/trial/expeditionPoolV4Cards";
import { trialDb } from "../../src/core/trial/run";
import type { BattleEvent, BattleState, CardCore, CardDef, Effect } from "../../src/core/types";

const db = trialDb(GAME_DB, true, "v3", "v4");
const legacyDb = trialDb(GAME_DB, true, "v3");
const V4 = poolV4Cards();
const EDGE = "trial_edge", INK = "trial_ink";

/** A v4 (or legacy, v4:false) battle against one sturdy dummy, with the given piles and plenty of qi. */
function setup(hand: string[], o: { draw?: string[]; discard?: string[]; exhaust?: string[]; v4?: boolean; hp?: number; powers?: string[]; foeHp?: number } = {}): BattleState {
  const deck = Array.from({ length: 10 }, (_, i) => ({ uid: i + 1, defId: i % 2 ? "tr_guard" : "tr_strike", upgraded: false }));
  const b = startBattle(db, { seed: 5, party: [{ charId: "li_xiaoyao", hp: o.hp ?? 50, maxHp: 62 }], deck, enemies: ["trial_mask"] }).state;
  let uid = 100;
  const make = (ids: string[]) => ids.map((defId) => ({ uid: uid++, defId, upgraded: false }));
  b.hand = make(hand); b.draw = make(o.draw ?? Array(8).fill("tr_strike")); b.discard = make(o.discard ?? []); b.exhaust = make(o.exhaust ?? []);
  b.nextUid = uid; b.qi = 10;
  const foe = b.enemies[0]!; foe.maxHp = foe.hp = o.foeHp ?? 999;
  if (o.v4 !== false) { b.v4 = { tally: { cards: 0, attacks: 0, discards: 0 }, fires: 0 }; b.purse = 0; }
  for (const id of o.powers ?? []) (b.powers ??= []).push({ id, name: V4[id]!.name, source: "card", owner: "li_xiaoyao", triggers: V4[id]!.power!.triggers, counters: V4[id]!.power!.triggers.map(() => 0) });
  return b;
}
const play = (b: BattleState, defId: string, target: number | null = 0, d = db) => playCard(d, b, b.hand.find((c) => c.defId === defId)!.uid, V4[defId]?.target === "enemy" || d.cards[defId]?.target === "enemy" ? target : null);
const foeDamage = (events: readonly BattleEvent[]) => events.reduce((n, e) => n + (e.type === "damage" && e.target.side === "enemy" ? e.amount : 0), 0);

describe("v4 card data: manifest, anti-clone and loop-safety lint", () => {
  it("docs/POOL_V4_ASSETS.json matches the code exactly (ids, names, types, rarity, cost, distinct art)", () => {
    const docCards = [...manifest.cards, ...manifest.tokens];
    const code = [...POOL_V4_CARD_IDS.blade, ...POOL_V4_CARD_IDS.talisman, ...POOL_V4_CARD_IDS.neutral, ...POOL_V4_CARD_IDS.tokens];
    expect(docCards.map((c) => c.id).sort()).toEqual([...code].sort());
    for (const c of docCards) {
      const d = V4[c.id]!;
      expect([c.id, c.name, c.type, c.rarity, c.cost, c.art]).toEqual([d.id, d.name, d.type, d.rarity, d.cost, d.art]);
    }
    for (const c of manifest.cards) expect(c.class === "neutral" ? POOL_V4_CARD_IDS.neutral : POOL_V4_CARD_IDS[c.class as "blade" | "talisman"]).toContain(c.id);
    expect(new Set(docCards.map((c) => c.art)).size).toBe(docCards.length);
    expect(manifest.counts).toEqual({ blade: 22, talisman: 19, neutral: 13, droppable: 54, tokens: 2, artFiles: 56 });
    expect([POOL_V4_CARD_IDS.blade.length, POOL_V4_CARD_IDS.talisman.length, POOL_V4_CARD_IDS.neutral.length, POOL_V4_CARD_IDS.tokens.length]).toEqual([22, 19, 13, 2]);
  });

  // Plan signature (type, cost, effect kinds, flags, trigger on), refined: a scaling effect counts by its source (damage@v4_attacks ≠ damage@trial_edge) a condition by what it tests, recall/discard by pile or mode.
  const kinds = (effects: readonly Effect[]): string[] => effects.flatMap((e) => e.kind === "if" ? [`if:${Object.keys(e.cond)[0]}`, ...kinds(e.then), ...kinds(e.else ?? [])] : [e.kind === "recall" ? `recall@${e.from}` : e.kind === "discard" ? `discard@${e.mode}` : "per" in e && e.per ? `${e.kind}@${e.per.key}` : e.kind]);
  const sig = (d: CardDef) => JSON.stringify([d.type, d.cost, [...new Set(kinds(d.effects))].sort(), !!d.retain, !!d.exhaust, !!d.fade, !!d.unplayable,
    kinds(d.onDiscard ?? []), kinds(d.inHandAtTurnEnd ?? []), (d.power?.triggers ?? []).map((t) => [t.on, t.type ?? "", ...kinds(t.effects)].join(":")).sort()]);

  it("no v4 card shares a signature with any existing trial card or another v4 card", () => {
    const legacy = Object.values(legacyDb.cards).filter((d) => /^tr_/.test(d.id) && !d.unplayable);
    const seen = new Map(legacy.map((d) => [sig(d), d.id]));
    const clones: string[][] = [];
    for (const d of Object.values(V4)) {
      if (seen.has(sig(d))) clones.push([d.id, seen.get(sig(d))!]);
      seen.set(sig(d), d.id);
    }
    expect(clones).toEqual([]);
  });

  const faces = (d: CardDef): CardDef[] => [d, cardDef(db, d.id, true)];
  const flat = (effects: readonly Effect[]): Effect[] => effects.flatMap((e) => e.kind === "if" ? [...flat(e.then), ...flat(e.else ?? [])] : [e]);

  it("0-cost cards that draw, recall, add cards or cycle must exhaust (base and upgraded face)", () => {
    for (const d of Object.values(V4)) for (const f of faces(d)) {
      const cycles = flat(f.effects).some((e) => e.kind === "draw" || e.kind === "recall" || e.kind === "add_card" || (e.kind === "discard" && e.drawBonus !== undefined));
      if (f.cost === 0 && cycles) expect([f.id, f.exhaust]).toEqual([f.id, true]);
    }
  });

  it("any card that can refund more qi than it costs must exhaust; no v4 card can loop qi", () => {
    for (const d of Object.values(V4)) for (const f of faces(d)) {
      const gain = Math.max(0, ...[f.effects, ...f.effects.flatMap((e) => e.kind === "if" ? [e.then, e.else ?? []] : [])].map((l) => l.reduce((n, e) => n + (e.kind === "gain_qi" ? e.amount : 0), 0)));
      if (gain > f.cost) expect([f.id, f.exhaust]).toEqual([f.id, true]);
      expect(flat(f.onDiscard ?? []).some((e) => e.kind === "gain_qi")).toBe(false);
    }
  });

  it("at least 40% of upgrades change something other than numbers (cost, retain, exhaust, trigger shape)", () => {
    const droppable = [...POOL_V4_CARD_IDS.blade, ...POOL_V4_CARD_IDS.talisman, ...POOL_V4_CARD_IDS.neutral].map((id) => V4[id]!);
    const structural = (u: Partial<CardCore>) => "cost" in u || "retain" in u || "exhaust" in u || "power" in u || "fade" in u;
    const share = droppable.filter((d) => structural(d.upgrade!)).length / droppable.length;
    expect(droppable.every((d) => d.upgrade)).toBe(true);
    expect(share).toBeGreaterThanOrEqual(0.4);
  });

  it("every face has generated card text without placeholders, and legacy archetype tags point at real pool cards", () => {
    for (const d of Object.values(V4)) for (const f of faces(d)) {
      const text = describeCard(f, db);
      expect(text.length).toBeGreaterThan(2);
      expect(text).not.toMatch(/undefined|NaN|v4_/);
    }
    for (const id of Object.keys(POOL_V4_LEGACY_ARCHETYPE)) expect([...poolV4ClassPool("blade"), ...poolV4ClassPool("talisman")]).toContain(id);
  });
});

describe("v4 battle hooks (only active when battle.v4 exists)", () => {
  it("H4 conditions: stack, played-this-turn, target status, hp threshold", () => {
    let b = setup(["tr_v4_b_draw", "tr_v4_b_draw"]);
    expect(foeDamage(play(b, "tr_v4_b_draw").events)).toBe(4);
    b.stacks = { [EDGE]: 3 };
    expect(foeDamage(play(b, "tr_v4_b_draw").events)).toBe(8);
    expect(b.stacks[EDGE]).toBe(3); // no consume

    b = setup(["tr_strike", "tr_strike", "tr_v4_b_chain"]);
    b = play(b, "tr_strike").state; b = play(b, "tr_strike").state;
    expect(foeDamage(play(b, "tr_v4_b_chain").events)).toBe(6);

    b = setup(["tr_v4_b_rout"]);
    expect(play(b, "tr_v4_b_rout").state.hand.length).toBe(0);
    b = setup(["tr_v4_b_rout"]); b.enemies[0]!.status.vulnerable = 1;
    expect(play(b, "tr_v4_b_rout").state.hand.length).toBe(1);

    const blockOf = (s: BattleState) => s.party[0]!.block;
    expect(blockOf(play(setup(["tr_v4_n_calm"], { hp: 50 }), "tr_v4_n_calm").state)).toBe(7);
    expect(blockOf(play(setup(["tr_v4_n_calm"], { hp: 20 }), "tr_v4_n_calm").state)).toBe(15);
  });

  it("H8/H10 tally and virtual per keys: attacks this turn, current block, hand size, target poison with cap", () => {
    let b = setup(["tr_strike", "tr_strike", "tr_v4_b_meteor"]);
    b = play(b, "tr_strike").state; b = play(b, "tr_strike").state;
    expect(b.v4!.tally).toEqual({ cards: 2, attacks: 2, discards: 0 });
    expect(foeDamage(play(b, "tr_v4_b_meteor").events)).toBe(4 + 2 * 3);
    expect(endTurn(db, b).state.v4!.tally).toEqual({ cards: 0, attacks: 0, discards: 0 });

    b = setup(["tr_v4_b_bodyblade"]); b.party[0]!.block = 17;
    expect(foeDamage(play(b, "tr_v4_b_bodyblade").events)).toBe(17);

    b = setup(["tr_v4_n_allin", "tr_guard", "tr_guard", "tr_guard"]);
    const all = play(b, "tr_v4_n_allin");
    expect(foeDamage(all.events)).toBe(4 + 3 * 3);
    expect(all.state.hand).toEqual([]);
    expect(all.state.v4!.tally.discards).toBe(3);

    b = setup(["tr_v4_t_rot"]); b.enemies[0]!.status.poison = 10;
    expect(play(b, "tr_v4_t_rot").state.enemies[0]!.status.poison).toBe(10 + 2 + 10);
    b = setup(["tr_v4_t_rot"]); b.enemies[0]!.status.poison = 50;
    expect(play(b, "tr_v4_t_rot").state.enemies[0]!.status.poison).toBe(50 + 2 + 30);

    b = setup(["tr_v4_t_inkguard"]); b.stacks = { [INK]: 3 };
    const ig = play(b, "tr_v4_t_inkguard").state;
    expect([ig.party[0]!.block, ig.stacks![INK]]).toEqual([4 + 6, 3]);
  });

  it("H1/H2 discard: seeded random discard, onDiscard, discard power, drawBonus; deterministic", () => {
    const run = () => play(setup(["tr_v4_t_flip", "tr_guard", "tr_v4_t_paperstep", "tr_strike"]), "tr_v4_t_flip");
    const a = run(), again = run();
    expect(JSON.stringify(a.state)).toBe(JSON.stringify(again.state));
    expect(a.state.discard.length - 1).toBe(1); // one discarded (+ the played 翻符)
    const paper = a.state.discard.some((c) => c.defId === "tr_v4_t_paperstep");
    expect(a.state.hand.length).toBe(2 + 2 + (paper ? 1 : 0));

    const b = play(setup(["tr_v4_t_scatter", "tr_v4_t_paperstep", "tr_v4_t_paperstep", "tr_strike"], { powers: ["tr_v4_t_wind"] }), "tr_v4_t_scatter");
    expect(b.state.v4!.tally.discards).toBe(3);
    expect(b.state.hand.length).toBe(2 + 3 + 1); // two onDiscard draws + (3 discarded + 1)
    expect(b.events.filter((e) => e.type === "power").length).toBe(3);
    expect(foeDamage(b.events)).toBe(6);
  });

  it("H3 recall: most recent first, type filter, skips powers / status / same-name, respects hand cap", () => {
    let r = play(setup(["tr_v4_b_borrow"], { discard: ["tr_strike", "tr_v4_b_borrow", "tr_guard", "tr_v4_b_cleave", "tr_guard"] }), "tr_v4_b_borrow").state;
    expect(r.hand.map((c) => c.defId)).toEqual(["tr_v4_b_cleave"]);
    r = play(setup(["tr_v4_t_banner"], { exhaust: ["tr_v4_t_burn", "tr_v4_tok_swallow", "tr_v4_t_banner", "tr_v4_b_mountain", "tr_a3_shade"] }), "tr_v4_t_banner").state;
    expect(r.hand.map((c) => c.defId)).toEqual(["tr_v4_tok_swallow", "tr_v4_t_burn"]);
    expect(r.exhaust.map((c) => c.defId)).toEqual(["tr_v4_t_banner", "tr_v4_b_mountain", "tr_a3_shade", "tr_v4_t_banner"]);
    const full = setup(["tr_v4_b_origin", ...Array(9).fill("tr_guard")], { discard: ["tr_strike", "tr_strike", "tr_strike"] });
    expect(play(full, "tr_v4_b_origin").state.hand.length).toBe(10);
  });

  it("H5 keep block persists only in a v4 battle; legacy battle still clears block", () => {
    const v4 = play(setup(["tr_v4_b_mountain"]), "tr_v4_b_mountain").state;
    v4.party[0]!.block = 40;
    const next = endTurn(db, v4).state;
    expect(next.party[0]!.block).toBeGreaterThan(0);
    const legacy = play(setup(["tr_v4_b_mountain"], { v4: false }), "tr_v4_b_mountain").state;
    legacy.party[0]!.block = 40;
    expect(endTurn(db, legacy).state.party[0]!.block).toBe(0);
  });

  it("H2 exhaust trigger fires on played exhaust cards and on fade; never in a legacy battle", () => {
    const b = setup(["tr_v4_t_burn", "tr_a3_shade"], { powers: ["tr_v4_t_ashheart"] });
    const played = play(b, "tr_v4_t_burn").state;
    expect(played.stacks?.[INK]).toBe(1);
    expect(endTurn(db, played).state.stacks?.[INK]).toBeGreaterThanOrEqual(2);
    const legacy = play(setup(["tr_v4_t_burn"], { powers: ["tr_v4_t_ashheart"], v4: false }), "tr_v4_t_burn").state;
    expect(legacy.stacks?.[INK] ?? 0).toBe(0);
  });

  it("purge exhausts status cards from hand and discard for block", () => {
    const r = play(setup(["tr_v4_n_purify", "tr_a3_shade"], { discard: ["tr_a3_shade", "tr_strike", "tr_a3_shade"] }), "tr_v4_n_purify").state;
    expect(r.party[0]!.block).toBe(6 + 3 * 3);
    expect(r.discard.map((c) => c.defId)).toEqual(["tr_strike", "tr_v4_n_purify"]);
  });

  it("per-turn trigger budget: at most 30 power fires, one budget event, resets next turn", () => {
    const b = setup(["tr_strike", "tr_strike"], { powers: Array(40).fill("tr_v4_b_rain") });
    const one = play(b, "tr_strike");
    expect(one.events.filter((e) => e.type === "power").length).toBe(V4_FIRE_BUDGET);
    expect(one.events.filter((e) => e.type === "budget").length).toBe(1);
    const two = play(one.state, "tr_strike");
    expect(two.events.filter((e) => e.type === "power" || e.type === "budget").length).toBe(0);
    expect(endTurn(db, two.state).state.v4!.fires).toBeLessThanOrEqual(V4_FIRE_BUDGET);
    const legacy = play(setup(["tr_strike"], { powers: Array(40).fill("tr_v4_b_rain"), v4: false }), "tr_strike");
    expect(legacy.events.filter((e) => e.type === "power").length).toBe(40);
  });
});
