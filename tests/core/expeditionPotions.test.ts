import { describe, expect, it } from "vitest";
import { GAME_DB } from "../../src/content";
import { canUsePotion } from "../../src/core/battle";
import { createTrial, resolveTrialCombat, trialAction, trialDb, type TrialAction, type TrialBuild, type TrialState } from "../../src/core/trial/run";
import { expeditionChoices } from "../../src/core/trial/expeditionMap";
import { TRIAL_POTIONS, TRIAL_POTION_CHANCE, TRIAL_POTION_IDS, takeTrialPotion, trialPotionOffer, type TrialPotionId } from "../../src/core/trial/expeditionPotions";
import { parseExpeditionSnapshot } from "../../src/core/trial/expeditionSnapshot";
import { EXPEDITION_CHECKPOINT_KEY, loadExpeditionCheckpoint, persistExpeditionSnapshot } from "../../src/core/trial/expeditionCheckpoint";

type Slot = TrialPotionId | null;
const db = trialDb(GAME_DB, true);
const act = (s: TrialState, a: TrialAction) => trialAction(GAME_DB, s, a);
const slots = (...ids: Slot[]): Slot[] => [...ids, null, null, null].slice(0, 3);
const herb = "tr_potion_herb", guard = "tr_potion_guard", qi = "tr_potion_qi", weak = "tr_potion_weak", cleanse = "tr_potion_cleanse";
const bogus = "tr_potion_nope" as unknown as TrialPotionId;
const choices = (s: TrialState) => expeditionChoices(s.expedition!.map, s.expedition!.path.at(-1) ?? "0:1");
const nodeOf = (s: TrialState) => s.expedition!.path.at(-1)!;

function storage() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); }, removeItem: (k: string) => { m.delete(k); } };
}

/** First expedition battle (row 1 is always a plain battle). */
function battleAt(seed = 4, build: TrialBuild = "blade"): TrialState {
  const s = createTrial(GAME_DB, seed, build, "expedition");
  return act(s, { type: "travel", node: expeditionChoices(s.expedition!.map, "0:1")[0]!.id });
}

/** Put bottles in both the run inventory and the live battle, the way the engine keeps them in sync. */
function stock(s: TrialState, ...ids: Slot[]): TrialState {
  const inv = slots(...ids);
  return { ...s, potions: inv, battle: s.battle ? { ...s.battle, potions: [...inv] } : null };
}

/** Fell every enemy through the real engine: one-HP enemies and a real strike card. */
function win(s: TrialState): TrialState {
  for (let i = 0; i < 12 && s.phase === "battle"; i++) {
    const b = structuredClone(s.battle!);
    for (const e of b.enemies) if (!e.dead) { e.hp = 1; e.block = 0; }
    b.qi = 9;
    const uid = b.nextUid++;
    b.hand.push({ uid, defId: "tr_strike", upgraded: false });
    s = act({ ...s, battle: b }, { type: "play", uid, target: b.enemies.findIndex((e) => !e.dead) });
  }
  expect(s.phase).toBe("loot");
  return s;
}

function toBattle(s: TrialState): TrialState {
  for (let i = 0; i < 12; i++) {
    if (s.phase === "battle") return s;
    if (s.phase === "loot") s = act(s, { type: "loot", choice: "continue" });
    else if (s.phase === "route") s = act(s, { type: "travel", node: (choices(s).find((n) => n.kind === "battle") ?? choices(s)[0]!).id });
    else if (s.phase === "event") s = act(s, { type: "event", choice: "pass" });
    else if (s.phase === "camp") s = act(s, { type: "camp", choice: "rest" });
    else if (s.phase === "shop") s = act(s, { type: "shop", choice: "leave" });
  }
  throw new Error("failed to reach a battle");
}

const withHp = (s: TrialState, hp: number): TrialState => ({ ...s, hp, battle: { ...s.battle!, party: [{ ...s.battle!.party[0]!, hp }] } });
const offerWith = (s: TrialState, inv: Slot[], id: TrialPotionId): TrialState => ({ ...s, potions: inv, loot: { ...s.loot!, potion: id } });
const drink = (s: TrialState, slot: number, target: number | null) => resolveTrialCombat(db, s, { type: "potion", slot, target });
const targetFor = (s: TrialState, id: TrialPotionId) => {
  const t = TRIAL_POTIONS[id]!.target;
  return t === "ally" ? 0 : t === "enemy" ? s.battle!.enemies.findIndex((e) => !e.dead) : null;
};

describe("expedition potion table", () => {
  it("defines the five trial-only potions and exposes them to the existing engine only on expeditions", () => {
    expect(Object.keys(TRIAL_POTIONS)).toEqual([...TRIAL_POTION_IDS]);
    expect(TRIAL_POTIONS[herb]).toMatchObject({ name: "止血草", target: "ally", effects: [{ kind: "heal", amount: 6, to: "target" }] });
    expect(TRIAL_POTIONS[guard]).toMatchObject({ name: "護體散", target: "self", effects: [{ kind: "block", amount: 8 }] });
    expect(TRIAL_POTIONS[qi]).toMatchObject({ name: "聚氣露", target: "none", effects: [{ kind: "gain_qi", amount: 1 }] });
    expect(TRIAL_POTIONS[weak]).toMatchObject({ name: "鎮氣符露", target: "enemy", effects: [{ kind: "apply", status: "weak", amount: 2, to: "target" }] });
    expect(TRIAL_POTIONS[cleanse]).toMatchObject({ name: "雄黃酒", target: "self", effects: [{ kind: "cleanse" }, { kind: "block", amount: 3 }] });
    for (const id of TRIAL_POTION_IDS) {
      expect(TRIAL_POTIONS[id]!.id).toBe(id);
      expect(GAME_DB.potions?.[id]).toBeUndefined();
      expect(db.potions?.[id]).toBe(TRIAL_POTIONS[id]);
      expect(trialDb(GAME_DB, false).potions?.[id]).toBeUndefined();
    }
    for (const formal of Object.keys(GAME_DB.potions ?? {})) expect(db.potions?.[formal]).toBe(GAME_DB.potions![formal]);
  });

  it("starts a new expedition with three empty slots but never gives the short trial any potion", () => {
    expect(createTrial(GAME_DB, 4, "blade", "expedition").potions).toEqual([null, null, null]);
    const short = createTrial(GAME_DB, 4, "blade");
    expect(short.potions).toBeUndefined();
    expect(short.battle!.potions).toBeUndefined();
    expect(() => act(short, { type: "potion", slot: 0, target: null })).toThrow();
    const forged = { ...short, potions: slots(guard), battle: { ...short.battle!, potions: slots(guard) } };
    expect(() => act(forged, { type: "potion", slot: 0, target: null })).toThrow();
    const loot = win(short);
    expect(loot.loot).not.toHaveProperty("potion");
    expect(() => act(loot, { type: "lootPotion", choice: "skip" })).toThrow();
    expect(() => act({ ...loot, loot: { ...loot.loot!, potion: herb } }, { type: "lootPotion", choice: "take" })).toThrow();
  });
});

describe("deterministic potion offers", () => {
  it("rolls from its own seeded stream: stable, 35%-ish, and guaranteed rolls agree with natural ones", () => {
    let hits = 0, total = 0;
    const seen = new Set<string>();
    for (let seed = 0; seed < 400; seed++) {
      for (const node of ["1:0", "2:1", "4:2", "9:0", "10:1"]) {
        const natural = trialPotionOffer(seed, node, false);
        expect(trialPotionOffer(seed, node, false)).toBe(natural);
        const forced = trialPotionOffer(seed, node, true);
        expect(forced).not.toBeNull();
        if (natural) { expect(natural).toBe(forced); hits++; }
        seen.add(forced!);
        total++;
      }
    }
    expect(TRIAL_POTION_CHANCE).toBe(0.35);
    expect(hits / total).toBeGreaterThan(0.25);
    expect(hits / total).toBeLessThan(0.45);
    expect([...seen].sort()).toEqual([...TRIAL_POTION_IDS].sort());
  });

  it("guarantees a bottle after the first expedition floor and after every elite", () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const loot = win(battleAt(seed));
      expect(loot.loot?.potion).toBe(trialPotionOffer(seed, nodeOf(loot), true));
      expect(loot.loot?.potion).toBeDefined();
      const elite = win({ ...battleAt(seed), floor: 3, track: "elite" });
      expect(elite.loot?.potion).toBe(trialPotionOffer(seed, nodeOf(elite), true));
      expect(elite.loot?.potion).toBeDefined();
    }
  });

  it("offers other wins only by the independent roll", () => {
    let offered = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const loot = win({ ...battleAt(seed), floor: 2 });
      const expected = trialPotionOffer(seed, nodeOf(loot), false);
      expect(loot.loot?.potion).toBe(expected ?? undefined);
      if (expected) offered++; else expect(loot.loot).not.toHaveProperty("potion");
    }
    expect(offered).toBeGreaterThan(0);
    expect(offered).toBeLessThan(40);
  });

  it("does not disturb card rewards, coins or the next fight, and a legacy save without the fields stays that way until a bottle is taken", () => {
    const fresh = battleAt(4);
    const { potions: _drop, ...legacyBase } = fresh;
    const legacyBattle = structuredClone(fresh.battle!);
    delete legacyBattle.potions;
    const legacy: TrialState = { ...legacyBase, battle: legacyBattle };
    const a = win(fresh), b = win(legacy);
    expect(b.rewards).toEqual(a.rewards);
    expect(b.loot).toEqual(a.loot);
    expect(a.potions).toEqual([null, null, null]);
    expect(Object.hasOwn(b, "potions")).toBe(false);
    const a2 = toBattle(a), b2 = toBattle(b);
    expect(b2.battle!.rng).toBe(a2.battle!.rng);
    expect(b2.battle!.hand).toEqual(a2.battle!.hand);
    expect(a2.battle!.potions).toEqual([null, null, null]);
    expect(b2.battle!.potions).toBeUndefined();
    const taken = act(b, { type: "lootPotion", choice: "take" });
    expect(taken.potions).toEqual(slots(b.loot!.potion!));
    expect(toBattle(taken).battle!.potions).toEqual(slots(b.loot!.potion!));
  });
});

describe("loot potion choice", () => {
  const loot = win(battleAt(4));
  const id = loot.loot!.potion!;

  it("takes into the first empty slot, once, without mutating the input or touching the other loot", () => {
    const taken = act(loot, { type: "lootPotion", choice: "take" });
    expect(taken.phase).toBe("loot");
    expect(taken.potions).toEqual(slots(id));
    expect(taken.loot).toEqual({ coins: loot.loot!.coins, relic: loot.loot!.relic });
    expect(taken.rewards).toEqual(loot.rewards);
    expect(loot.potions).toEqual([null, null, null]);
    expect(loot.loot!.potion).toBe(id);
    expect(() => act(taken, { type: "lootPotion", choice: "take" })).toThrow();
    expect(() => act(taken, { type: "lootPotion", choice: "skip" })).toThrow();
    const second = act(offerWith(taken, slots(herb), id), { type: "lootPotion", choice: "take" });
    expect(second.potions).toEqual(slots(herb, id));
  });

  it("accepts an explicit empty slot but refuses to overwrite a bottle while a slot is free", () => {
    expect(act(loot, { type: "lootPotion", choice: "take", slot: 2 }).potions).toEqual([null, null, id]);
    const partly = offerWith(loot, slots(herb, null, guard), weak);
    expect(() => act(partly, { type: "lootPotion", choice: "take", slot: 0 })).toThrow();
    expect(act(partly, { type: "lootPotion", choice: "take", slot: 1 }).potions).toEqual([herb, weak, guard]);
  });

  it("with a full inventory needs an explicit valid slot to replace, and skip keeps everything", () => {
    const full = offerWith(loot, [herb, guard, qi], weak);
    expect(() => act(full, { type: "lootPotion", choice: "take" })).toThrow(/已滿/);
    for (const slot of [-1, 3, 1.5, Number.NaN, Infinity, null as unknown as number, "1" as unknown as number]) {
      expect(() => act(full, { type: "lootPotion", choice: "take", slot })).toThrow();
    }
    const replaced = act(full, { type: "lootPotion", choice: "take", slot: 1 });
    expect(replaced.potions).toEqual([herb, weak, qi]);
    expect(replaced.loot).not.toHaveProperty("potion");
    expect(full.potions).toEqual([herb, guard, qi]);
    const skipped = act(full, { type: "lootPotion", choice: "skip" });
    expect(skipped.potions).toEqual([herb, guard, qi]);
    expect(skipped.loot).not.toHaveProperty("potion");
    expect(() => act(skipped, { type: "lootPotion", choice: "take", slot: 0 })).toThrow();
    expect(() => act(full, { type: "lootPotion", choice: "skip", slot: 0 })).toThrow();
  });

  it("only works for a real offer in the loot phase, and continuing simply drops it", () => {
    const none = { ...loot, loot: { coins: loot.loot!.coins, relic: loot.loot!.relic } };
    expect(() => act(none, { type: "lootPotion", choice: "take" })).toThrow();
    expect(() => act(none, { type: "lootPotion", choice: "skip" })).toThrow();
    expect(() => act(offerWith(loot, slots(), bogus), { type: "lootPotion", choice: "take" })).toThrow();
    expect(() => act({ ...loot, loot: { ...loot.loot!, potion: "potion_heal" as unknown as TrialPotionId } }, { type: "lootPotion", choice: "take" })).toThrow();
    expect(() => act({ ...loot, loot: null }, { type: "lootPotion", choice: "take" })).toThrow();
    expect(() => act({ ...loot, phase: "route", loot: null }, { type: "lootPotion", choice: "take" })).toThrow();
    const cont = act(loot, { type: "loot", choice: "continue" });
    expect(cont.phase).toBe("route");
    expect(cont.potions).toEqual([null, null, null]);
    expect(() => act(cont, { type: "lootPotion", choice: "take" })).toThrow();
  });

  it("keeps the offer through coins, cards and relics, but cannot be taken from the reward screen", () => {
    const paid = act(loot, { type: "loot", choice: "coins" });
    expect(paid.loot!.potion).toBe(id);
    const picking = act(paid, { type: "loot", choice: "cards" });
    expect(picking.phase).toBe("reward");
    expect(() => act(picking, { type: "lootPotion", choice: "take" })).toThrow();
    const back = act(picking, { type: "reward", card: null });
    expect(back.loot!.potion).toBe(id);
    expect(act(back, { type: "lootPotion", choice: "take" }).potions).toEqual(slots(id));
  });

  it("takeTrialPotion is pure and refuses a malformed inventory", () => {
    const inv: Slot[] = [herb, null, null];
    expect(takeTrialPotion(inv, qi)).toEqual([herb, qi, null]);
    expect(inv).toEqual([herb, null, null]);
    expect(takeTrialPotion(undefined, qi)).toEqual([qi, null, null]);
    expect(() => takeTrialPotion([null, null], qi)).toThrow();
    expect(() => takeTrialPotion([null, null, null, null], qi)).toThrow();
  });
});

describe("using a potion in battle", () => {
  it("is validated by the real engine as well", () => {
    const s = stock(battleAt(4), guard);
    expect(canUsePotion(db, s.battle!, 0, null)).toBeNull();
    expect(canUsePotion(db, s.battle!, 1, null)).not.toBeNull();
  });

  it("spends no qi for the guard potion, adds 8 block, consumes the bottle and counts as no card", () => {
    const s = stock(battleAt(4), guard);
    const b0 = s.battle!;
    const { next, step } = drink(s, 0, null);
    const b = next.battle!;
    expect(b.qi).toBe(b0.qi);
    expect(b.party[0]!.block).toBe(b0.party[0]!.block + 8);
    expect(step.events).toContainEqual({ type: "block", target: { side: "party", index: 0 }, amount: 8 });
    expect(step.events.some((e) => e.type === "potion" && e.id === guard)).toBe(true);
    expect({ turn: b.turn, chain: b.chain, combo: b.comboGauge, hand: b.hand, draw: b.draw, discard: b.discard, exhaust: b.exhaust })
      .toEqual({ turn: b0.turn, chain: b0.chain, combo: b0.comboGauge, hand: b0.hand, draw: b0.draw, discard: b0.discard, exhaust: b0.exhaust });
    expect(next.potions).toEqual([null, null, null]);
    expect(b.potions).toEqual([null, null, null]);
    expect(s.potions).toEqual(slots(guard));
    expect(s.battle!.potions).toEqual(slots(guard));
    expect(() => act(next, { type: "potion", slot: 0, target: null })).toThrow();
    expect(act(next, { type: "endTurn" }).potions).toEqual([null, null, null]);
  });

  it("works with a db that lacks the potion table, and through trialAction", () => {
    const s = stock(battleAt(4), guard);
    const block = s.battle!.party[0]!.block;
    expect(resolveTrialCombat(trialDb(GAME_DB, false), s, { type: "potion", slot: 0, target: null }).next.battle!.party[0]!.block).toBe(block + 8);
    expect(act(s, { type: "potion", slot: 0, target: null }).battle!.party[0]!.block).toBe(block + 8);
  });

  it("heals only party member 0, never above max HP", () => {
    const s = stock(withHp(battleAt(4), 30), herb);
    const { next, step } = drink(s, 0, 0);
    expect(next.hp).toBe(36);
    expect(next.battle!.party[0]!.hp).toBe(36);
    expect(step.events).toContainEqual({ type: "heal", target: { side: "party", index: 0 }, amount: 6 });
    expect(next.battle!.qi).toBe(s.battle!.qi);
    const nearly = stock(withHp(battleAt(4), s.maxHp - 2), herb);
    expect(drink(nearly, 0, 0).next.hp).toBe(nearly.maxHp);
    for (const target of [null, 1, -1, 0.5, Number.NaN]) {
      expect(() => drink(s, 0, target)).toThrow();
    }
    expect(s.potions).toEqual(slots(herb));
  });

  it("gives exactly one qi for 聚氣露 and takes no target", () => {
    const s = stock(battleAt(4), qi);
    const { next } = drink(s, 0, null);
    expect(next.battle!.qi).toBe(s.battle!.qi + 1);
    expect(next.potions).toEqual([null, null, null]);
    expect(() => drink(s, 0, 0)).toThrow();
  });

  it("weakens one legal enemy for 2 and rejects missing, dead or out-of-range targets", () => {
    const s = stock(battleAt(4), weak);
    const before = s.battle!.enemies[0]!.status.weak;
    const { next, step } = drink(s, 0, 0);
    expect(next.battle!.enemies[0]!.status.weak).toBe(before + 2);
    expect(step.events).toContainEqual({ type: "status", target: { side: "enemy", index: 0 }, status: "weak", amount: before + 2 });
    expect(next.battle!.qi).toBe(s.battle!.qi);
    for (const target of [null, 9, -1, 0.5, Number.NaN]) expect(() => drink(s, 0, target)).toThrow();
    const dead = { ...s, battle: { ...s.battle!, enemies: s.battle!.enemies.map((e, i) => (i === 0 ? { ...e, dead: true, hp: 0 } : e)) } };
    expect(() => drink(dead, 0, 0)).toThrow(/敵人/);
    expect(() => drink(stock(battleAt(4), guard), 0, 0)).toThrow();
  });

  it("cleanses the hero and adds 3 block with 雄黃酒", () => {
    const base = stock(battleAt(4), cleanse);
    const hero = { ...base.battle!.party[0]!, status: { ...base.battle!.party[0]!.status, poison: 4, weak: 1, vulnerable: 2 } };
    const s = { ...base, battle: { ...base.battle!, party: [hero] } };
    const { next } = drink(s, 0, null);
    expect(next.battle!.party[0]!.status).toMatchObject({ poison: 0, weak: 0, vulnerable: 0 });
    expect(next.battle!.party[0]!.block).toBe(hero.block + 3);
    expect(next.battle!.qi).toBe(s.battle!.qi);
  });

  it("rejects bad or empty slots, desynced inventories, and any use outside a battle", () => {
    const s = stock(battleAt(4), guard);
    for (const slot of [-1, 3, 1, 2, 0.5, Number.NaN, "0" as unknown as number, null as unknown as number]) {
      expect(() => drink(s, slot, null)).toThrow();
    }
    const desync = { ...s, battle: { ...s.battle!, potions: slots() } };
    expect(() => drink(desync, 0, null)).toThrow();
    const route = createTrial(GAME_DB, 4, "blade", "expedition");
    expect(() => act({ ...route, potions: slots(guard) }, { type: "potion", slot: 0, target: null })).toThrow();
    const loot = win(battleAt(4));
    expect(() => act({ ...loot, potions: slots(guard) }, { type: "potion", slot: 0, target: null })).toThrow();
    const noInventory = { ...battleAt(4) };
    delete noInventory.potions;
    expect(() => act(noInventory, { type: "potion", slot: 0, target: null })).toThrow();
  });
});

describe("carrying bottles between fights", () => {
  it("keeps an unused bottle through loot and the map, syncs clones into the next battle, and drops a used one", () => {
    const first = win(battleAt(4));
    const id = first.loot!.potion!;
    const taken = act(first, { type: "lootPotion", choice: "take" });
    const second = toBattle(taken);
    expect(second.battle!.potions).toEqual(slots(id));
    expect(second.battle!.potions).not.toBe(second.potions);
    expect(taken.potions).toEqual(slots(id));

    // Mutating the battle copy can never leak into the run inventory.
    const probe = structuredClone(second);
    probe.battle!.potions![0] = null;
    expect(second.potions).toEqual(slots(id));

    // Fighting without drinking keeps the bottle all the way to the loot screen.
    const idle = act(second, { type: "endTurn" });
    expect(idle.potions).toEqual(slots(id));
    expect(idle.battle!.potions).toEqual(slots(id));

    const used = drink(second, 0, targetFor(second, id)).next;
    expect(used.potions).toEqual([null, null, null]);
    const loot2 = win(used);
    expect(loot2.potions!.filter(Boolean)).toHaveLength(0);
    const third = toBattle(loot2);
    expect(third.battle!.potions).toEqual([null, null, null]);
    expect(third.potions).toEqual([null, null, null]);
  });

  it("carries an unused bottle across a victory into the next loot and battle", () => {
    const taken = act(win(battleAt(4)), { type: "lootPotion", choice: "take" });
    const id = taken.potions![0]!;
    const second = toBattle(taken);
    const loot2 = win(second);
    expect(loot2.potions).toEqual(slots(id));
    expect(toBattle(loot2).battle!.potions).toEqual(slots(id));
  });
});

describe("expedition snapshot validation", () => {
  const parse = (v: unknown) => parseExpeditionSnapshot(JSON.parse(JSON.stringify({ ...(v as object), events: [] })), db);
  const formal = Object.keys(GAME_DB.potions ?? {})[0] ?? "potion_heal";

  it("loads a legacy save with no potion fields unchanged and does not inject any", () => {
    const fresh = battleAt(4);
    const { potions: _p, ...legacyBase } = fresh;
    const lb = structuredClone(fresh.battle!);
    delete lb.potions;
    const legacy: TrialState = { ...legacyBase, battle: lb };
    const out = parse(legacy)!;
    expect(out).not.toBeNull();
    expect(Object.hasOwn(out, "potions")).toBe(false);
    expect(Object.hasOwn(out.battle!, "potions")).toBe(false);
    expect(out).toEqual({ ...legacy, events: [] });

    const routeLegacy = { ...createTrial(GAME_DB, 4, "blade", "expedition") } as Partial<TrialState>;
    delete routeLegacy.potions;
    expect(Object.hasOwn(parse(routeLegacy)!, "potions")).toBe(false);

    const loot = win(fresh);
    const { potions: _q, ...lootLegacy } = loot;
    const noOffer = { ...lootLegacy, loot: { coins: loot.loot!.coins, relic: loot.loot!.relic } };
    expect(Object.hasOwn(parse(noOffer)!.loot!, "potion")).toBe(false);
  });

  it("still accepts the old all-null battle inventory when the run has none", () => {
    const fresh = battleAt(4);
    const { potions: _p, ...legacyBase } = fresh;
    for (const old of [[null, null, null], [null], []]) {
      const out = parse({ ...legacyBase, battle: { ...fresh.battle!, potions: old } });
      expect(out).not.toBeNull();
      expect(out!.battle!.potions).toEqual(old);
      expect(Object.hasOwn(out!, "potions")).toBe(false);
    }
  });

  it("accepts correct new inventories in every phase and survives a persist/load round trip", () => {
    const route = createTrial(GAME_DB, 4, "blade", "expedition");
    expect(parse(route)!.potions).toEqual([null, null, null]);
    const live = stock(battleAt(4), herb, null, qi);
    expect(parse(live)).toEqual({ ...live, events: [] });
    const loot = win(battleAt(4));
    expect(parse(loot)!.loot!.potion).toBe(loot.loot!.potion);
    const full = offerWith(loot, [herb, guard, qi], weak);
    expect(parse(full)).toEqual({ ...full, events: [] });

    const store = storage();
    expect(persistExpeditionSnapshot(GAME_DB, store, full)).toBe(true);
    expect(JSON.parse(store.getItem(EXPEDITION_CHECKPOINT_KEY)!).version).toBe(2);
    expect(loadExpeditionCheckpoint(GAME_DB, store)).toEqual({ checkpoint: null, state: { ...full, events: [] } });
    const midBattle = stock(battleAt(4), cleanse, weak);
    expect(persistExpeditionSnapshot(GAME_DB, store, midBattle)).toBe(true);
    expect(loadExpeditionCheckpoint(GAME_DB, store)!.state.battle!.potions).toEqual(slots(cleanse, weak));
  });

  it("rejects non-trial ids, wrong slot counts and malformed inventories", () => {
    const route = createTrial(GAME_DB, 4, "blade", "expedition");
    const bad: unknown[] = [
      [formal, null, null], ["tr_potion_nope", null, null], ["__proto__", null, null], [1, null, null], [[], null, null], ["", null, null],
      [null, null], [null, null, null, null], [], "tr_potion_herb", { 0: herb, 1: null, 2: null, length: 3 }, null,
    ];
    for (const potions of bad) {
      expect(parse({ ...route, potions }), JSON.stringify(potions)).toBeNull();
    }
    expect(parse({ ...route, potions: [herb, herb, herb] })).not.toBeNull();
  });

  it("requires the battle inventory to match the run inventory exactly", () => {
    const live = stock(battleAt(4), herb, null, qi);
    const mismatches: unknown[] = [
      slots(), slots(qi, null, herb), slots(herb, null, guard), slots(herb, qi, qi), [herb, null, qi, null], [herb, null], undefined,
    ];
    for (const potions of mismatches) {
      const battle = { ...live.battle!, potions };
      if (potions === undefined) delete (battle as { potions?: unknown }).potions;
      expect(parse({ ...live, battle }), JSON.stringify(potions)).toBeNull();
    }
    const noRunInventory = { ...live } as Partial<TrialState>;
    delete noRunInventory.potions;
    for (const potions of [slots(herb), [null, herb, null], ["tr_potion_nope", null, null], [formal, null, null], [1, null, null]]) {
      expect(parse({ ...noRunInventory, battle: { ...live.battle!, potions } }), JSON.stringify(potions)).toBeNull();
    }
    // The run inventory may differ from the battle only when there is no battle.
    expect(parse({ ...createTrial(GAME_DB, 4, "blade", "expedition"), potions: slots(herb) })).not.toBeNull();
  });

  it("validates the loot offer id", () => {
    const loot = win(battleAt(4));
    for (const potion of ["tr_potion_nope", formal, "", 7, null, [], {}]) {
      expect(parse({ ...loot, loot: { ...loot.loot!, potion } }), JSON.stringify(potion)).toBeNull();
    }
    for (const id of TRIAL_POTION_IDS) expect(parse({ ...loot, loot: { ...loot.loot!, potion: id } })!.loot!.potion).toBe(id);
    // A loot object only ever exists while looting.
    expect(parse({ ...createTrial(GAME_DB, 4, "blade", "expedition"), loot: { coins: 0, relic: false, potion: herb } })).toBeNull();
  });
});
