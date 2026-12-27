import { Rng } from "../rng";
import type { CardDef, Effect } from "../types";

// Expedition card set v2: six extra cards that only exist in the expedition db and only enter a run that opted in.
// Everything is native engine effects; the optional `expedition.cardSet` marker on the run is the single switch.

export type ExpeditionCardSet = "v2";
export type TrialCardSetOption = "v1" | "v2";

export const isTrialCardSetOption = (x: unknown): x is TrialCardSetOption => x === "v1" || x === "v2";

const art = "/assets/trial-v1/card-v2/";
const INK = "trial_ink";

function card(key: string, name: string, type: CardDef["type"], target: CardDef["target"], cost: number, effects: Effect[], rarity: CardDef["rarity"], upgrade: NonNullable<CardDef["upgrade"]>, exhaust = false): CardDef {
  return {
    id: "tr_" + key, name, type, target, cost, effects, rarity, owner: "li_xiaoyao",
    motion: type === "attack" ? "strike" : type === "spell" ? "cast" : "guard",
    canon: "十里坡試煉專用", art: art + key + ".webp", ...(exhaust ? { exhaust: true } : {}), upgrade,
  };
}

const poisonAll = (amount: number): Effect => ({ kind: "apply", status: "poison", amount, to: "all_enemies" });

const V2_CARDS: readonly CardDef[] = [
  card("riposte", "回鋒守式", "skill", "self", 1, [{ kind: "block", amount: 3 }, { kind: "counter", amount: 5 }], "common",
    { effects: [{ kind: "block", amount: 5 }, { kind: "counter", amount: 7 }] }),
  card("resolve", "凝神運勁", "skill", "self", 2, [{ kind: "strength", amount: 2 }], "rare", { cost: 1 }, true),
  card("bloodedge", "燃血一劍", "attack", "enemy", 1, [{ kind: "self_damage", amount: 5 }, { kind: "damage", amount: 14 }], "uncommon",
    { effects: [{ kind: "self_damage", amount: 4 }, { kind: "damage", amount: 16 }] }),
  card("miasma", "瘴霧符", "spell", "all_enemies", 1, [poisonAll(3), { kind: "stack", key: INK, amount: 1 }], "uncommon",
    { effects: [poisonAll(5), { kind: "stack", key: INK, amount: 1 }] }),
  card("inkwell", "墨池凝神", "spell", "none", 1, [{ kind: "draw", amount: 2 }, { kind: "stack", key: INK, amount: 2 }], "common", { cost: 0 }, true),
  card("reap", "斷魂一劍", "attack", "enemy", 1, [{ kind: "execute", below: 30, fallback: 6 }], "uncommon",
    { effects: [{ kind: "execute", below: 35, fallback: 8 }] }),
];

export const EXPEDITION_V2_CARD_IDS: readonly string[] = V2_CARDS.map((c) => c.id);
const V2_SET = new Set(EXPEDITION_V2_CARD_IDS);
export const isExpeditionV2CardId = (id: string): boolean => V2_SET.has(id);

/** Fresh copies so callers can never mutate the shared definitions. */
export function expeditionV2Cards(): Record<string, CardDef> {
  return Object.fromEntries(V2_CARDS.map((c) => [c.id, structuredClone(c)]));
}

/**
 * Reward overlay: slot 0 (the guaranteed first-win choice) and slot 1 stay exactly as the base shuffle left them;
 * only the last slot is replaced by one v2 card. The pick comes from its own Rng, so the base shuffle is untouched.
 */
export function overlayExpeditionRewards(choices: readonly string[], seed: number): string[] {
  if (choices.length < 3) return [...choices];
  const pick = new Rng(seed).pick(EXPEDITION_V2_CARD_IDS);
  return [choices[0]!, choices[1]!, pick];
}

/** Shop overlay: one slot (own Rng) is swapped for a v2 card of the same rarity, so prices and the rarity mix stay put. */
export function overlayExpeditionShop<T extends { id: string }>(offers: readonly T[], seed: number, rarityOf: (id: string) => CardDef["rarity"] | undefined): T[] {
  const rng = new Rng(seed);
  const slot = rng.int(offers.length);
  const rarity = rarityOf(offers[slot]?.id ?? "");
  const same = V2_CARDS.filter((c) => c.rarity === rarity);
  if (!same.length) return [...offers];
  const id = rng.pick(same).id;
  return offers.map((o, i) => (i === slot ? { ...o, id } : o));
}
