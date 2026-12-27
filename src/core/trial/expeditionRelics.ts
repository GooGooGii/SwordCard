import { Rng } from "../rng";
import type { BattleState, ContentDb } from "../types";

// Expedition relic set v2: four extra relics that only exist in a run that opted in, plus a seeded, limited
// elite offer (3 of the pool) instead of the full list. The optional `expedition.relicSet` marker is the single switch;
// runs without it (v1 journals, 1.26 v2 snapshots, short trials) keep the old full-list offer and the five old effects.

export type ExpeditionRelicSet = "v2";
export type TrialRelicSetOption = "v1" | "v2";
export const isTrialRelicSetOption = (x: unknown): x is TrialRelicSetOption => x === "v1" || x === "v2";

export const EXPEDITION_V2_RELIC_IDS = ["venom", "spring", "furnace", "purse"] as const;
export type ExpeditionV2Relic = (typeof EXPEDITION_V2_RELIC_IDS)[number];
const V2_SET = new Set<string>(EXPEDITION_V2_RELIC_IDS);
export const isExpeditionV2Relic = (id: string): id is ExpeditionV2Relic => V2_SET.has(id);

export const VENOM_POISON = 3;
export const SPRING_HEAL = 5;
export const FURNACE_WEAK = 2;
export const PURSE_COINS = 8;
export const EXPEDITION_RELIC_OFFER = 3;

export const EXPEDITION_V2_RELIC: Record<ExpeditionV2Relic, { name: string; hint: string }> = {
  venom: { name: "蝕骨毒囊", hint: `每戰開場，所有敵人中毒 ${VENOM_POISON}。` },
  spring: { name: "回春葫蘆", hint: `每打贏一戰，回復 ${SPRING_HEAL} 生命。` },
  furnace: { name: "焚心爐", hint: `每回合 +1 真氣；但每戰開場自身虛弱 ${FURNACE_WEAK}。` },
  purse: { name: "聚寶囊", hint: `每打贏一戰，多得 ${PURSE_COINS} 文。` },
};

/**
 * Elite offer: the full pool is shuffled by its own Rng keyed on run seed + elite node, then owned relics are
 * filtered out and the first three kept. Same seed/node/owned set always yields the same offer, so a resumed
 * snapshot shows exactly what was shown before; no other RNG stream is touched.
 */
export function expeditionRelicOffer<T extends string>(pool: readonly T[], seed: number, node: string, owned: readonly string[]): T[] {
  const [row, lane] = node.split(":").map(Number);
  const rng = new Rng(Math.imul((seed >>> 0) ^ ((row ?? 0) * 7919 + (lane ?? 0) * 104729 + 0x2f6b3d1), 0x9e3779b1) | 0);
  return rng.shuffle([...pool]).filter((id) => !owned.includes(id)).slice(0, EXPEDITION_RELIC_OFFER);
}

/** Battle-start effects for the new relics only. No-op for runs that do not own any of them. */
export function applyExpeditionRelicStart(db: ContentDb, battle: BattleState, relics: readonly string[]): void {
  const hero = battle.party[0]!;
  if (relics.includes("venom")) {
    for (const e of battle.enemies) if (!e.dead && !db.enemies[e.defId]?.isField) e.status.poison += VENOM_POISON;
  }
  if (relics.includes("furnace")) {
    battle.maxQi += 1;
    battle.qi += 1;
    hero.status.weak += FURNACE_WEAK;
  }
}

export const expeditionRelicCoins = (relics: readonly string[]): number => (relics.includes("purse") ? PURSE_COINS : 0);
export const expeditionRelicHeal = (relics: readonly string[], hp: number, maxHp: number): number =>
  relics.includes("spring") ? Math.min(maxHp, hp + SPRING_HEAL) : hp;
