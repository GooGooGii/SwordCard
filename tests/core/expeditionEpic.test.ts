import { describe, it, expect } from "vitest";
import { GAME_DB } from "../../src/content";
import { endTurn, playCard, startBattle } from "../../src/core/battle";
import { HAND_LIMIT } from "../../src/core/battle/mechanics";
import { makeCtx } from "../../src/core/battle/context";
import { executeIntent } from "../../src/core/battle/enemy";
import { buildEnemyIntentOverview } from "../../src/core/battle/intentOverview";
import { createTrial, isFinalBoss, trialAction, trialDb, trialDisplayFloor, trialFloors, trialRelicCap, trialTotalFloors, type TrialState } from "../../src/core/trial/run";
import { expeditionActCount, trialAct, trialStreamSeed } from "../../src/core/trial/expeditionActs";
import { expeditionActSeed, expeditionActThreeMap, expeditionActTwoMap, type ExpeditionMap } from "../../src/core/trial/expeditionMap";
import { describeExpeditionEvent } from "../../src/core/trial/expeditionEvents";
import { ACT_THREE_EVENT_IDS } from "../../src/core/trial/expeditionActThreeEvents";
import { ACT_THREE_ENEMIES, ACT_THREE_ENEMY as E, ACT_THREE_SHADE, actThreeBoss, pickActThreeEncounter } from "../../src/core/trial/expeditionActThree";
import { expeditionChallengeStrength } from "../../src/core/trial/expeditionChallenge";
import { pickExpeditionEncounter, expeditionPressureHint } from "../../src/core/trial/expeditionDifficulty";
import { parseExpeditionSnapshot } from "../../src/core/trial/expeditionSnapshot";
import { recordChallengeResult, emptyChallengeProgress } from "../../src/core/trial/expeditionChallenge";
import type { BattleState, CardInstance, ContentDb } from "../../src/core/types";
import { newGoldenRun, runBot } from "./expeditionGolden";

const db = trialDb(GAME_DB, true, "v3");
const epic = (build: "blade" | "talisman" = "blade", seed = 7, tier: 0 | 1 | 2 | 3 = 0) => createTrial(GAME_DB, seed, build, "expedition", tier, "v2", "v2", "epic", "v3");
const snap = (s: TrialState) => parseExpeditionSnapshot({ ...s, events: [] }, trialDb(GAME_DB, true));
/** Jump an epic run to the start of act 3 (as if both transitions picked vigor). */
const atActThree = (s: TrialState): TrialState => ({ ...s, phase: "route", floor: 0, maxHp: s.maxHp + 12, hp: s.maxHp + 12, expedition: { ...s.expedition!, map: expeditionActThreeMap(s.seed), path: [] } });
/** Walk up from a target node to row 0 and travel there. */
function goTo(s: TrialState, pick: (n: { row: number; kind: string; lane: number }) => boolean): TrialState {
  const map = s.expedition!.map, target = map.rows.flat().find(pick)!;
  const path: string[] = [];
  let cur = target;
  while (cur.row > 1) { cur = map.rows[cur.row - 1]!.find((x) => x.exits.includes(cur.id))!; path.unshift(cur.id); }
  return trialAction(GAME_DB, { ...s, floor: target.row - 1, expedition: { ...s.expedition!, path } }, { type: "travel", node: target.id });
}
/** A legal 11-node path ending at the boss. */
function bossPath(map: ExpeditionMap): string[] {
  const path: string[] = [];
  let cur = map.rows[11]![0]!;
  path.unshift(cur.id);
  while (cur.row > 1) { const id = cur.id; cur = map.rows[cur.row - 1]!.find((x) => x.exits.includes(id))!; path.unshift(cur.id); }
  return path;
}
const strikes = (n: number): CardInstance[] => Array.from({ length: n }, (_, i) => ({ uid: i + 1, defId: "tr_strike", upgraded: false }));
const fight = (enemies: string[], deck = strikes(10), d: ContentDb = db) => startBattle(d, { seed: 11, party: [{ charId: "li_xiaoyao", hp: 80, maxHp: 80 }], deck, enemies }).state;
const turnOf = (b: BattleState, d: ContentDb = db) => endTurn(d, structuredClone(b)).state;

describe("1.31 epic: setup, seeds and act-3 map", () => {
  it("epic is class mode only and starts exactly like a v3 long run", () => {
    expect(() => createTrial(GAME_DB, 7, "blade", "expedition", 0, "v2", "v2", "epic")).toThrow();
    expect(() => createTrial(GAME_DB, 7, "blade", "expedition", 0, "v1", "v2", "epic", "v3")).toThrow();
    expect(() => createTrial(GAME_DB, 7, "blade", "short", 0, "v1", "v1", "epic")).toThrow();
    for (const b of ["blade", "talisman"] as const) {
      const e = epic(b), l = createTrial(GAME_DB, 7, b, "expedition", 0, "v2", "v2", "long", "v3");
      const { length: el, ...ee } = e.expedition!, { length: ll, ...le } = l.expedition!;
      expect([el, ll]).toEqual(["epic", "long"]);
      expect({ ...e, expedition: ee }).toEqual({ ...l, expedition: le });
      expect(expeditionActCount(e)).toBe(3);
      expect(trialRelicCap(e)).toBe(7);
      expect(trialTotalFloors(e)).toBe(33);
      expect(snap(e)).toEqual(e);
    }
  });
  it("act-3 seed differs from act 1 and act 2 for 10k seeds; act-2 formula unchanged", () => {
    for (let seed = 0; seed < 10000; seed++) {
      const s3 = expeditionActSeed(seed, 3);
      expect(s3 === expeditionActSeed(seed, 1) || s3 === expeditionActSeed(seed, 2)).toBe(false);
    }
    expect(expeditionActSeed(7, 2)).toBe(Math.imul(7 ^ 0x5a17c0de, 0x9e3779b1) >>> 0);
  });
  it("act-3 map: 4 event rows (1,2,4,6), one per row; seeded boss stamped; both variants occur", () => {
    const seen = new Set<string>();
    for (let seed = 0; seed < 64; seed++) {
      const map = expeditionActThreeMap(seed);
      expect(map.act).toBe(3);
      expect(map.seed).toBe(expeditionActSeed(seed, 3));
      expect(map.rows).toHaveLength(12);
      const eventRows = map.rows.map((r, i) => [i, r.filter((n) => n.kind === "event").length] as const).filter(([, n]) => n > 0);
      expect(eventRows).toEqual([[1, 1], [2, 1], [4, 1], [6, 1]]);
      const boss = map.rows[11]![0]!;
      expect(boss.encounter).toBe(actThreeBoss(map.seed));
      expect(map.rows.flat().filter((n) => n.encounter)).toEqual([boss]);
      seen.add(boss.encounter!);
      expect(JSON.stringify(expeditionActThreeMap(seed))).toBe(JSON.stringify(map));
      expect(pickExpeditionEncounter(boss, map)).toEqual(boss.encounter === "twins" ? [E.sun, E.moon] : [E.monolith]);
    }
    expect([...seen].sort()).toEqual(["monolith", "twins"]);
  });
  it("every act-3 encounter uses only act-3 enemies with existing art, at most 3, and pressure hints read act 3", () => {
    const map = expeditionActThreeMap(7);
    for (const n of map.rows.flat()) {
      if (!["battle", "elite", "boss"].includes(n.kind)) { expect(expeditionPressureHint(n, map)).toBeNull(); continue; }
      const ids = pickExpeditionEncounter(n, map);
      expect(ids.length).toBeGreaterThan(0);
      expect(ids.length).toBeLessThanOrEqual(3);
      for (const id of ids) expect(ACT_THREE_ENEMIES[id]?.model).toMatch(/^\/assets\/trial-v1\/a3-[a-z]+\.webp$/);
    }
    expect(Object.keys(ACT_THREE_ENEMIES)).toHaveLength(9);
    expect(pickActThreeEncounter({ id: "5:1", row: 5, lane: 1, kind: "elite", exits: [] })).toEqual([E.censer]);
    expect(expeditionPressureHint({ id: "5:1", row: 5, lane: 1, kind: "elite", exits: [] }, map)).toBe("護持");
  });
});

describe("1.31 epic ≡ v3 long through act 2, then act 3", () => {
  it("bot trace is identical (apart from length) up to the act-2 boss settle; epic then loots into act 3", () => {
    let checked = 0;
    for (const build of ["blade", "talisman"] as const) for (let seed = 0; seed < 12 && checked < 3; seed++) {
      const long = runBot(newGoldenRun("v3_22", seed, build), seed, { keepTrace: true });
      if (long.final.phase !== "won") continue;
      const ep = runBot(newGoldenRun("epic33", seed, build), seed, { keepTrace: true, stop: (s) => trialAct(s) === 3 && s.phase === "route" });
      const norm = (j: string) => j.replace('"length":"epic"', '"length":"long"');
      const last = long.trace.length - 1;
      for (let i = 0; i < last; i++) expect(norm(ep.trace[i]!)).toBe(long.trace[i]);
      const lw = JSON.parse(long.trace[last]!) as TrialState, ew = JSON.parse(ep.trace[last]!) as TrialState;
      expect([lw.phase, ew.phase]).toEqual(["won", "loot"]);
      expect(ew.loot!.coins).toBeGreaterThanOrEqual(40);
      expect(ew.loot!.potion).toBeDefined();
      expect(ew.rewards).toHaveLength(3);
      const s = ep.final;
      expect([trialAct(s), s.phase, s.floor, s.note]).toEqual([3, "route", 0, "第三幕：蝕月觀星台"]);
      expect(s.expedition!.map).toEqual(expeditionActThreeMap(seed));
      expect(s.maxHp).toBe(ew.maxHp + 6);
      expect(ew.maxHp).toBe(lw.maxHp);
      expect(trialStreamSeed(s)).toBe(expeditionActSeed(seed, 3));
      expect(() => trialAction(GAME_DB, s, { type: "act", boon: "vigor" })).toThrow();
      expect(() => trialAction(GAME_DB, { ...s, phase: "act" }, { type: "act", boon: "vigor" })).toThrow();
      expect(snap(s)).toEqual(s);
      expect(snap({ ...s, phase: "act" })).toBeNull();
      checked++;
    }
    expect(checked).toBeGreaterThan(0);
  }, 300000);
  it("act-3 display, economy, final boss and challenge record", () => {
    const s = atActThree(epic("talisman"));
    const shop = goTo(s, (n) => n.kind === "shop" && n.row === 3);
    expect(trialDisplayFloor(shop)).toBe(25);
    expect(shop.shop!.removePrice).toBe(50);
    expect(shop.shop!.offers.every((o) => o.price >= 36)).toBe(true);
    const boss = { ...s, floor: 11, expedition: { ...s.expedition! } };
    expect(isFinalBoss(boss)).toBe(true);
    expect(trialFloors(boss)).toBe(11);
    const won = { ...boss, phase: "won" as const, expedition: { ...s.expedition!, path: ["x"] } };
    expect(recordChallengeResult(emptyChallengeProgress(), won)).toEqual(emptyChallengeProgress());
  });
  it("act-3 battle: challenge strength on both twins, none on summoned embers", () => {
    const base = atActThree(epic("blade", 7, 2));
    const add = expeditionChallengeStrength(2, "boss", 3);
    expect(add).toBe(2);
    let seed = 0;
    while (actThreeBoss(expeditionActSeed(seed, 3)) !== "twins") seed++;
    const tw = atActThree(epic("blade", seed, 2));
    const fightTw = goTo(tw, (n) => n.kind === "boss");
    expect(fightTw.battle!.enemies.map((e) => [e.defId, e.status.strength])).toEqual([[E.sun, add], [E.moon, add]]);
    const elite = goTo(base, (n) => n.kind === "elite" && n.row >= 7 && pickActThreeEncounter(n as never).includes(E.ritualist));
    const r = elite.battle!;
    expect(r.enemies[0]!.status.strength).toBe(expeditionChallengeStrength(2, "elite", 3));
    const after = turnOf(r);
    const ember = after.enemies.find((e) => e.defId === E.ember)!;
    expect(ember.status.strength).toBe(0);
    expect(snap(elite)).not.toBeNull();
  });
});

describe("1.31 engine hooks (optional; unused by every older definition)", () => {
  it("fade: shade drawn from the top of the draw pile exhausts at turn end, overrides retain, cleanse removes it, never reaches the deck", () => {
    // Moth turn 1 puts one shade on top of the draw pile.
    let b = fight([E.moth]);
    expect(b.enemies[0]!.intent!.moveId).toBe("a3_moth_dust");
    b = turnOf(b);
    expect(b.hand.filter((c) => c.defId === ACT_THREE_SHADE)).toHaveLength(1);
    const shadeUid = b.hand.find((c) => c.defId === ACT_THREE_SHADE)!.uid;
    b = turnOf(b);
    expect(b.exhaust.map((c) => c.uid)).toContain(shadeUid);
    expect([...b.hand, ...b.draw, ...b.discard].some((c) => c.uid === shadeUid)).toBe(false);
    // retain + fade → fade wins
    const retained: ContentDb = { ...db, cards: { ...db.cards, [ACT_THREE_SHADE]: { ...db.cards[ACT_THREE_SHADE]!, retain: true } } };
    let r = fight([E.sentinel], [...strikes(9), { uid: 10, defId: ACT_THREE_SHADE, upgraded: false }], retained);
    if (!r.hand.some((c) => c.uid === 10)) r.hand.push(...r.draw.splice(r.draw.findIndex((c) => c.uid === 10), 1));
    r = turnOf(r, retained);
    expect(r.exhaust.map((c) => c.uid)).toContain(10);
    // cleanse (靜心訣) removes a shade in hand
    let c = fight([E.sentinel], [{ uid: 1, defId: "tr_veil", upgraded: false }, { uid: 2, defId: ACT_THREE_SHADE, upgraded: false }]);
    expect(c.hand.map((x) => x.uid).sort()).toEqual([1, 2]);
    c = playCard(db, structuredClone(c), 1, null).state;
    expect(c.hand).toHaveLength(0);
    expect(c.exhaust.map((x) => x.uid)).toContain(2);
  });
  it("addCard to draw while the hand is at HAND_LIMIT goes on top of the draw pile, not into the hand", () => {
    const b = structuredClone(fight([E.moth], strikes(14)));
    while (b.hand.length < HAND_LIMIT) b.hand.push(b.draw.pop()!);
    const handBefore = b.hand.map((c) => c.uid), drawBefore = b.draw.map((c) => c.uid), rngBefore = b.rng;
    const ctx = makeCtx(db, b);
    executeIntent(ctx, 0);
    expect(ctx.s.hand.map((c) => c.uid)).toEqual(handBefore);
    expect(ctx.s.draw.slice(0, -1).map((c) => c.uid)).toEqual(drawBefore);
    expect(ctx.s.draw.at(-1)!.defId).toBe(ACT_THREE_SHADE);
    expect(ctx.s.rng).toBe(rngBefore);
    // the next draw takes it first
    const ended = endTurn(db, structuredClone(fight([E.moth], strikes(14)))).state;
    expect(ended.hand.some((c) => c.defId === ACT_THREE_SHADE)).toBe(true);
  });
  it("twins: Moon's veil persists on Sun into the player's turn and Sun's bless lands on Moon; alone phase; both dead → win", () => {
    let b = fight([E.sun, E.moon], strikes(20));
    expect(b.enemies.map((e) => e.intent!.moveId)).toEqual(["a3_sun_blaze", "a3_moon_chill"]);
    b = turnOf(b);
    expect(b.enemies.map((e) => e.intent!.moveId)).toEqual(["a3_sun_bless", "a3_moon_veil"]);
    const overview = buildEnemyIntentOverview(b, db.enemies);
    expect(overview.map((r) => r.team)).toEqual([true, true]);
    b = turnOf(b);
    const veil = ACT_THREE_ENEMIES[E.moon]!.moves.find((m) => m.id === "a3_moon_veil")!.block!;
    expect(b.enemies.map((e) => e.block)).toEqual([veil, veil]);
    expect(b.enemies.map((e) => e.status.strength)).toEqual([2, 2]);
    // Moon dies → Sun switches to its alone moves at the next intent.
    const solo = structuredClone(b);
    solo.enemies[1]!.hp = 0; solo.enemies[1]!.dead = true; solo.enemies[1]!.intent = null;
    const next = turnOf(solo);
    expect(next.enemies[0]!.phase2).toBe(true);
    expect(["a3_sun_alone_rage", "a3_sun_alone_flare"]).toContain(next.enemies[0]!.intent!.moveId);
    // Sun dies → Moon alone.
    const solo2 = structuredClone(b);
    solo2.enemies[0]!.hp = 0; solo2.enemies[0]!.dead = true; solo2.enemies[0]!.intent = null;
    const next2 = turnOf(solo2);
    expect(next2.enemies[1]!.phase2).toBe(true);
    expect(next2.enemies[1]!.intent!.moveId).toBe("a3_moon_alone_ward");
    // Both at 1 HP with no block → two strikes win.
    const end = structuredClone(b);
    for (const e of end.enemies) { e.hp = 1; e.block = 0; }
    const [u1, u2] = end.hand.map((c) => c.uid);
    let w = playCard(db, end, u1!, 0).state;
    expect(w.outcome).toBe("ongoing");
    w = playCard(db, w, u2!, 1).state;
    expect(w.outcome).toBe("won");
  });
  it("HP-half phase 2 is unchanged for bosses without `when` (monolith)", () => {
    const b = fight([E.monolith], strikes(20));
    const low = structuredClone(b);
    const half = ACT_THREE_ENEMIES[E.monolith]!.maxHp / 2;
    low.enemies[0]!.hp = Math.ceil(half) - 1;
    expect(turnOf(low).enemies[0]!.phase2).toBe(true);
    const high = structuredClone(b);
    high.enemies[0]!.hp = Math.ceil(half);
    expect(turnOf(high).enemies[0]!.phase2).toBe(false);
  });
  it("stunned or sealed Sun skips the team bless; bless is skipped at strength 8 without desync", () => {
    let b = turnOf(fight([E.sun, E.moon], strikes(20)));
    expect(b.enemies[0]!.intent!.moveId).toBe("a3_sun_bless");
    for (const st of ["stun", "seal"] as const) {
      const c = structuredClone(b);
      c.enemies[0]!.status[st] = 1;
      const n = turnOf(c);
      expect(n.enemies.map((e) => e.status.strength)).toEqual([0, 0]);
    }
    const capped = structuredClone(fight([E.sun, E.moon], strikes(20)));
    capped.enemies[0]!.status.strength = 8;
    b = turnOf(capped);
    expect(b.enemies[0]!.intent!.moveId).not.toBe("a3_sun_bless");
    b = turnOf(b);
    expect(b.outcome === "ongoing" || b.outcome === "lost").toBe(true);
  });
  it("censer team veil shields an ember that acted earlier", () => {
    const b = fight([E.ember, E.censer], strikes(20));
    expect(b.enemies[1]!.intent!.moveId).toBe("a3_censer_veil");
    const n = turnOf(b);
    const veil = ACT_THREE_ENEMIES[E.censer]!.moves.find((m) => m.id === "a3_censer_veil")!.block!;
    expect(n.enemies.map((e) => e.block)).toEqual([veil, veil]);
  });
});

describe("1.31 snapshot: strict for epic, unchanged for older saves", () => {
  const route = atActThree(epic("blade"));
  const battle = goTo(route, (n) => n.kind === "battle" && n.row === 1);
  it("accepts real act-3 states", () => {
    expect(snap(route)).toEqual(route);
    expect(snap(battle)).not.toBeNull();
  });
  it("rejects forged epic / act-3 saves", () => {
    const s = route;
    const reject = (x: unknown) => expect(parseExpeditionSnapshot(x, trialDb(GAME_DB, true))).toBeNull();
    const { classSet: _c, ...noClass } = s.expedition!;
    reject({ ...s, relics: [], expedition: noClass });
    reject({ ...s, expedition: { ...s.expedition!, length: "long" } });
    const tamper = structuredClone(s.expedition!.map) as unknown as { rows: { kind: string; encounter?: string }[][] };
    tamper.rows[3]![0]!.kind = tamper.rows[3]![0]!.kind === "camp" ? "shop" : "camp";
    reject({ ...s, expedition: { ...s.expedition!, map: tamper } });
    const swap = structuredClone(s.expedition!.map) as unknown as { rows: { encounter?: string }[][] };
    swap.rows[11]![0]!.encounter = swap.rows[11]![0]!.encounter === "twins" ? "monolith" : "twins";
    reject({ ...s, expedition: { ...s.expedition!, map: swap } });
    // act-3 "act" phase and an epic win at act 2 (a long run may win there: control)
    const done3 = { ...s, phase: "act" as const, floor: 11, expedition: { ...s.expedition!, path: bossPath(s.expedition!.map) } };
    reject(done3);
    const e2 = epic("blade"), m2 = expeditionActTwoMap(e2.seed);
    const won2 = { ...e2, phase: "won" as const, floor: 11, maxHp: e2.maxHp + 6, expedition: { ...e2.expedition!, map: m2, path: bossPath(m2) } };
    reject(won2);
    expect(snap({ ...won2, expedition: { ...won2.expedition, length: "long" as const } })).not.toBeNull();
    expect(snap({ ...done3, phase: "won" as const })).not.toBeNull();
    // enemy prefix must match the act (intent/history cleared so only the prefix rule can reject)
    const b2 = structuredClone(battle);
    Object.assign(b2.battle!.enemies[0]!, { defId: "expedition_a2_ghoul", intent: null, history: undefined });
    reject(b2);
    const a2b = goTo({ ...e2, maxHp: e2.maxHp + 6, expedition: { ...e2.expedition!, map: m2 } }, (n) => n.kind === "battle" && n.row === 1);
    expect(snap(a2b)).not.toBeNull();
    Object.assign(a2b.battle!.enemies[0]!, { defId: E.sentinel, intent: null, history: undefined });
    reject(a2b);
    // shade: only act-3 battle piles, never upgraded, never in the deck
    reject({ ...s, deck: [...s.deck, { uid: s.nextUid, defId: ACT_THREE_SHADE, upgraded: false }], nextUid: s.nextUid + 1 });
    const up = structuredClone(battle);
    up.battle!.discard.push({ uid: up.battle!.nextUid, defId: ACT_THREE_SHADE, upgraded: true }); up.battle!.nextUid++;
    reject(up);
    const okShade = structuredClone(battle);
    okShade.battle!.discard.push({ uid: okShade.battle!.nextUid, defId: ACT_THREE_SHADE, upgraded: false }); okShade.battle!.nextUid++;
    expect(snap(okShade)).not.toBeNull();
    // 8 relics; v3 max HP 999; v3 stack key foo or 9999
    reject({ ...s, relics: ["class_blade_charm", "sword", "guard", "qi", "edge", "ink", "venom", "spring"] });
    expect(snap({ ...s, relics: ["class_blade_charm", "sword", "guard", "qi", "edge", "ink", "venom"] })).not.toBeNull();
    reject({ ...s, maxHp: 999, hp: 999 });
    reject({ ...s, maxHp: s.maxHp + 6, hp: s.hp });
    const foo = structuredClone(battle); foo.battle!.stacks = { ...foo.battle!.stacks, foo: 1 }; reject(foo);
    const big = structuredClone(battle); big.battle!.stacks = { ...big.battle!.stacks, trial_edge: 9999 }; reject(big);
    const frac = structuredClone(battle); frac.battle!.stacks = { ...frac.battle!.stacks, trial_edge: 1.5 }; reject(frac);
  });
  it("v3 22-floor bounds: max HP +6 only after act 1; legacy saves keep the loose stack schema", () => {
    const l = createTrial(GAME_DB, 7, "blade", "expedition", 0, "v2", "v2", "long", "v3");
    expect(snap({ ...l, maxHp: l.maxHp + 6 })).toBeNull();
    const old = createTrial(GAME_DB, 7, "blade", "expedition", 0, "v2", "v2");
    const ob = goTo(old, (n) => n.kind === "battle" && n.row === 1);
    const legacy = structuredClone(ob); legacy.battle!.stacks = { trial_edge: 9999 };
    expect(snap(legacy)).not.toBeNull();
  });
});

describe("1.31 act-3 events (aid / risk / pass)", () => {
  const at = (row: number, patch: Partial<TrialState> = {}, build: "blade" | "talisman" = "blade") => {
    const s = goTo(atActThree(epic(build)), (n) => n.kind === "event" && n.row === row);
    return { ...s, gold: 200, ...patch };
  };
  const view = (s: TrialState) => describeExpeditionEvent(s);
  const enabled = (s: TrialState) => view(s).choices.map((c) => (c.disabled ? "x" : c.choice));
  it("ids, rows and art names", () => {
    expect([1, 2, 4, 6].map((r) => view(at(r)).id)).toEqual([...ACT_THREE_EVENT_IDS]);
    expect([...ACT_THREE_EVENT_IDS]).toEqual(["trial3_astrolabe", "trial3_altar", "trial3_library", "trial3_kiln"]);
  });
  it("星盤: upgrades the first two own-class cards / basics; disabled without any", () => {
    const t = at(1, {}, "talisman");
    const aid = trialAction(GAME_DB, t, { type: "event", choice: "aid" });
    expect(aid.deck.filter((c) => c.upgraded).map((c) => c.defId)).toEqual(["tr_class_t_paper", "tr_class_t_ritual"]);
    expect([aid.gold, aid.phase]).toEqual([160, "route"]);
    const risk = trialAction(GAME_DB, t, { type: "event", choice: "risk" });
    expect(risk.deck.filter((c) => c.upgraded).map((c) => c.defId)).toEqual(["tr_strike", "tr_guard"]);
    expect(risk.hp).toBe(t.hp - 10);
    const none = at(1, { deck: [{ uid: 1, defId: "tr_gust", upgraded: false }], nextUid: 2 });
    expect(enabled(none)).toEqual(["x", "x", "pass"]);
    expect(snap(aid)).toEqual(aid);
  });
  it("香案: seeded relic for gold or all potions; disabled at the cap and with no potions", () => {
    const s = at(2);
    expect(enabled(s)).toEqual(["aid", "x", "pass"]);
    const aid = trialAction(GAME_DB, s, { type: "event", choice: "aid" });
    expect(aid.relics).toHaveLength(2);
    expect(aid.gold).toBe(150);
    expect(trialAction(GAME_DB, s, { type: "event", choice: "aid" })).toEqual(aid);
    const withPot = { ...s, potions: ["tr_potion_herb", null, "tr_potion_qi"] as TrialState["potions"] };
    const risk = trialAction(GAME_DB, withPot, { type: "event", choice: "risk" });
    expect(risk.relics).toEqual(aid.relics);
    expect([risk.potions, risk.gold]).toEqual([[null, null, null], 200]);
    const full = { ...withPot, relics: ["class_blade_charm", "sword", "guard", "qi", "edge", "ink", "venom"] as TrialState["relics"] };
    expect(enabled(full)).toEqual(["x", "x", "pass"]);
    expect(() => trialAction(GAME_DB, full, { type: "event", choice: "aid" })).toThrow();
    expect(snap(risk)).toEqual(risk);
  });
  it("書閣: class rare for gold; burn strike + guard; disabled with too small a deck", () => {
    for (const b of ["blade", "talisman"] as const) {
      const aid = trialAction(GAME_DB, at(4, {}, b), { type: "event", choice: "aid" });
      expect(aid.deck.at(-1)!.defId).toBe(b === "blade" ? "tr_class_b_wave" : "tr_class_t_rain");
    }
    const s = at(4);
    const risk = trialAction(GAME_DB, s, { type: "event", choice: "risk" });
    expect(risk.deck).toHaveLength(s.deck.length - 2);
    const small = at(4, { deck: [{ uid: 1, defId: "tr_strike", upgraded: false }, { uid: 2, defId: "tr_guard", upgraded: false }], nextUid: 3 });
    expect(enabled(small)[1]).toBe("x");
  });
  it("燼爐: heal for gold; seeded potion + 25 coins for HP; disabled with full slots", () => {
    const s = at(6, { hp: 30 });
    const aid = trialAction(GAME_DB, s, { type: "event", choice: "aid" });
    expect([aid.hp, aid.gold]).toEqual([54, 170]);
    const risk = trialAction(GAME_DB, s, { type: "event", choice: "risk" });
    expect([risk.hp, risk.gold]).toEqual([24, 225]);
    expect(risk.potions!.filter(Boolean)).toHaveLength(1);
    expect(trialAction(GAME_DB, s, { type: "event", choice: "risk" })).toEqual(risk);
    const full = { ...s, potions: ["tr_potion_herb", "tr_potion_herb", "tr_potion_qi"] as TrialState["potions"] };
    expect(enabled(full)).toEqual(["aid", "x", "pass"]);
    expect(snap(risk)).toEqual(risk);
  });
  it("events never change max HP", () => {
    for (const r of [1, 2, 4, 6]) for (const c of ["aid", "risk", "pass"] as const) {
      const s = at(r, { hp: 40, potions: ["tr_potion_herb", null, null] });
      if (view(s).choices.find((x) => x.choice === c)!.disabled) continue;
      expect(trialAction(GAME_DB, s, { type: "event", choice: c }).maxHp).toBe(s.maxHp);
    }
  });
});

describe("1.31 natural epic runs pass the strict snapshot", () => {
  it("every state of full bot epic runs (both classes, tier 0/2) re-validates; shade never reaches the deck", () => {
    let states = 0, act3 = 0;
    for (const build of ["blade", "talisman"] as const) for (const tier of [0, 2] as const) for (let seed = 0; seed < 4; seed++) {
      runBot(newGoldenRun("epic33", seed, build, tier), seed, {
        event: (s) => ({ type: "event", choice: describeExpeditionEvent(s).choices.find((c) => !c.disabled)!.choice }),
        observe: (_p, _a, next) => {
          expect(next.deck.some((c) => c.defId.startsWith("tr_a3_"))).toBe(false);
          if (next.phase === "lost" || next.phase === "won" && trialAct(next) < 3) return;
          states++;
          if (trialAct(next) === 3) act3++;
          expect(snap(next), `${build}/${tier}/${seed} ${next.phase} a${trialAct(next)}:${next.floor}`).not.toBeNull();
        },
      });
    }
    expect(act3).toBeGreaterThan(0);
    expect(states).toBeGreaterThan(act3);
  }, 600000);
});
