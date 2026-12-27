import {discountedRemoval} from "./expeditionRelicVariety";
import { Rng } from "../rng";
import type { BattleState, CardDef, Rarity } from "../types";
import { trialAct, trialStreamSeed } from "./expeditionActs";
import { CLASS_REWARDS, type ExpeditionClassBuild } from "./expeditionClasses";
import { POOL_V4_CARD_IDS, POOL_V4_LEGACY_ARCHETYPE, isPoolV4Card, poolV4Cards } from "./expeditionPoolV4Cards";
import { poolV5Cards, POOL_V5_CARD_IDS,isPoolV5Card } from "./expeditionPoolV5Cards";
import {martialCards,MARTIAL_CARD_IDS} from "./expeditionMartial";
import {mechanistCards,MECHANIST_CARD_IDS} from "./expeditionMechanist";
import {EXPANSION_CARD_IDS,expansionCards,expansionLegalFor,isExpansionCard} from "./expeditionExpansionCards";
import { stockShopSupplies, type ExpeditionShopSupplies } from "./expeditionSupplyShop";
import type { TrialShop, TrialState } from "./run";

/**
 * 1.32 選用 v4 牌池（expedition.poolSet:"v4"，只能搭配角色遠征 v3 與 v2 牌池／法寶）。
 * 舊模式不會呼叫這裡任何函式：run.ts 只在 poolSet==="v4" 時把獎勵、商店、移除交給這裡，
 * 用的都是新的亂數鹽，所以舊模式的亂數流完全不變（golden130／golden131 鎖定）。
 */
export type ExpeditionPoolSet = "v4"|"v5"|"v6"|"v7";
/** 跨戰鬥保存的 v4 狀態（只存在 v4 遠征）：稀有保底與商店移除次數 */
export interface PoolV4Stats { pity: number; removals: number }
export type PoolV4RewardKind = "first" | "normal" | "elite" | "boss";

export const isPoolV4 = (s: Pick<TrialState, "expedition">): boolean => s.expedition?.poolSet === "v4"||s.expedition?.poolSet === "v5"||s.expedition?.poolSet === "v6"||s.expedition?.poolSet === "v7";
export const isTrialPoolSetOption = (x: unknown): x is ExpeditionPoolSet | undefined => x === undefined || x === "v4" || x === "v5"||x==="v6"||x==="v7";

/** 稀有度（百分比）：一般戰 C60/U37/R3 加保底；精英 C50/U40/R10；非最終幕頭目三張稀有 */
export const V4_RARITY = { normal: { rare: 3, uncommon: 37 }, elite: { rare: 10, uncommon: 40 } } as const;
/** 每看到一張普通牌，下一次一般戰的稀有率 +1%；看到稀有牌歸零 */
export const V4_PITY_STEP = 1;
export const V4_PITY_MAX = 40;
/** 每格獎勵是中立牌的機率 */
export const V4_NEUTRAL_SHARE = 0.2;
export const V4_PRICE: Record<"common" | "uncommon" | "rare", number> = { common: 30, uncommon: 45, rare: 68 };
export const V4_PRICE_ACT_STEP = 5;
export const V4_REMOVE_BASE = 50;
export const V4_REMOVE_STEP = 25;
export const v4RemovePrice = (removals: number) => V4_REMOVE_BASE + V4_REMOVE_STEP * removals;
export const newPoolV4Stats = (): PoolV4Stats => ({ pity: 0, removals: 0 });

const CARDS = {...poolV4Cards(),...poolV5Cards(),...mechanistCards(),...martialCards(),...expansionCards()};
/** 1.40 opt-in: only a run that carries cardExpansionSet:"expanded" ever offers the expansion cards. */
export const hasCardExpansion = (s: Pick<TrialState, "expedition">): boolean => s.expedition?.cardExpansionSet === "expanded";
/** 舊牌定義由呼叫端（run.ts 的角色遠征牌表）傳入，這裡不 import run.ts，避免循環依賴 */
export type LegacyDefs = Readonly<Record<string, CardDef | undefined>>;
type Look = (id: string) => CardDef | undefined;
const looker = (legacy: LegacyDefs): Look => (id) => CARDS[id] ?? legacy[id];

/** 職業牌池：v3 舊可掉落牌（含共用牌）＋ v4 職業新牌。中立池另計。 */
const poolV4BaseClassPool = (build: ExpeditionClassBuild,set:ExpeditionPoolSet="v4"): readonly string[] => build==="martial"?CLASS_REWARDS.martial:build==="mechanist"?CLASS_REWARDS.mechanist:[...CLASS_REWARDS[build], ...POOL_V4_CARD_IDS[build],...(set==="v5"?POOL_V5_CARD_IDS[build]:[])];
export const poolV4ClassPool = (build: ExpeditionClassBuild,set:ExpeditionPoolSet="v4",expanded=false): readonly string[] => expanded?[...poolV4BaseClassPool(build,set),...EXPANSION_CARD_IDS[build]]:poolV4BaseClassPool(build,set);
const poolNeutral=(set:ExpeditionPoolSet="v4",expanded=false):readonly string[]=>{const base=(set==="v5"||set==="v6"||set==="v7")?[...POOL_V4_CARD_IDS.neutral,...POOL_V5_CARD_IDS.neutral]:POOL_V4_CARD_IDS.neutral;return expanded&&(set==="v5"||set==="v6"||set==="v7")?[...base,...EXPANSION_CARD_IDS.neutral]:base;};
export const poolV4Offerable = (build: ExpeditionClassBuild,set:ExpeditionPoolSet="v4",expanded=false): readonly string[] => { const ex=expanded&&(set==="v5"||set==="v6"||set==="v7"); return [...poolV4ClassPool(build,set,ex), ...poolNeutral(set,ex)]; };
/** 牌的流派（v4 新牌讀資料，v3 舊牌看對照表）；沒有＝通用 */
export const poolV4Archetype = (id: string): string | undefined => CARDS[id]?.archetype?.replace(/^v4_/, "") ?? POOL_V4_LEGACY_ARCHETYPE[id];

const lane = (s: TrialState) => Number(s.expedition?.path.at(-1)?.split(":")[1] ?? 0);
/** 與 run.ts 的 buildSeed 同一公式，但只用 v4 專屬的鹽 */
const v4Seed = (s: TrialState, salt: number) => Math.imul(trialStreamSeed(s) ^ (s.floor * 213713 + salt + lane(s) * 31337), 0x9e3779b1) | 0;
const SALT = { reward: 0x4a17, shop: 0x5b29, sale: 0x6c31, supply: 0x7d43 } as const;

function rollRarity(rng: Rng, kind: "normal" | "elite", pity: number): "common" | "uncommon" | "rare" {
  const t = V4_RARITY[kind], rare = t.rare + (kind === "normal" ? pity : 0), roll = rng.next() * 100;
  return roll < rare ? "rare" : roll < rare + t.uncommon ? "uncommon" : "common";
}

/** 從來源挑一張還沒出現的牌；該稀有度沒有就依 rarity→uncommon→common→rare 找替代 */
function pickFrom(look: Look, rng: Rng, ids: readonly string[], rarity: Rarity, taken: readonly string[]): string | null {
  for (const r of [rarity, "uncommon", "common", "rare"] as const) {
    const pool = ids.filter((id) => look(id)?.rarity === r && !taken.includes(id));
    if (pool.length) return rng.pick(pool);
  }
  return null;
}

/**
 * 戰後三選一（不重複）。first：act 1 第一場勝利，三張來自三個不同流派（普通／罕見），讓流派一開始就看得到；
 * boss：三張稀有；normal／elite：每格 20% 中立牌，稀有度依表擲骰（一般戰有保底）。
 */
export function poolV4Rewards(s: TrialState, kind: PoolV4RewardKind, legacy: LegacyDefs): { choices: string[]; stats: PoolV4Stats } {
  const look = looker(legacy), rarityOf = (id: string) => look(id)?.rarity;
  const stats = s.expedition?.v4 ?? newPoolV4Stats();
  const rng = new Rng(v4Seed(s, SALT.reward)), build = s.build, cls = poolV4ClassPool(build,s.expedition?.poolSet,hasCardExpansion(s)), neutral = poolNeutral(s.expedition?.poolSet,hasCardExpansion(s));
  const out: string[] = [];
  if (kind === "first") {
    const groups = new Map<string, string[]>();
    for (const id of cls) {
      const a = poolV4Archetype(id), r = rarityOf(id);
      if (a && a !== "recall" && (r === "common" || r === "uncommon")) groups.set(a, [...(groups.get(a) ?? []), id]);
    }
    for (const a of rng.shuffle([...groups.keys()].sort()).slice(0, 3)) out.push(rng.pick(groups.get(a)!));
    return { choices: out, stats };
  }
  let pity = stats.pity;
  for (let slot = 0; slot < 3; slot++) {
    const src = rng.next() < V4_NEUTRAL_SHARE ? neutral : cls;
    const rarity = kind === "boss" ? "rare" : rollRarity(rng, kind, pity);
    const id = pickFrom(look, rng, src, rarity, out) ?? pickFrom(look, rng, src === neutral ? cls : neutral, rarity, out);
    if (!id) continue;
    out.push(id);
    if (kind === "normal") pity = rarityOf(id) === "rare" ? 0 : rarityOf(id) === "common" ? Math.min(V4_PITY_MAX, pity + V4_PITY_STEP) : pity;
  }
  return { choices: out, stats: { ...stats, pity } };
}

type Slot = "attack" | "skill" | "power";
const damaging = (d: CardDef) => JSON.stringify(d.effects).match(/"kind":"(damage|damage_all|detonate|execute)"/) !== null;
/** 商店分格：心法、攻擊（攻擊牌與會造成傷害的仙術）、其餘技能 */
export const poolV4Slot = (look: Look, id: string): Slot | null => {
  const d = look(id);
  return !d ? null : d.type === "power" ? "power" : d.type === "attack" || (d.type === "spell" && damaging(d)) ? "attack" : "skill";
};
const price = (r: Rarity | undefined, act: number) => V4_PRICE[r === "rare" ? "rare" : r === "uncommon" ? "uncommon" : "common"] + (act - 1) * V4_PRICE_ACT_STEP;

/**
 * v4 行商（每一幕、每個商店節點都一樣）：職業 2 攻擊、2 技能、1 心法＋中立罕見 1、稀有 1；其中一張半價。
 * 另有 3 件法寶、3 瓶藥（沿用 stockShopSupplies，v4 專屬鹽）與遞增價格的移除（50 起，每次 +25）。
 */
export function stockPoolV4Shop(s: TrialState, legacy: LegacyDefs): TrialShop {
  const look = looker(legacy);
  const rng = new Rng(v4Seed(s, SALT.shop)), act = trialAct(s), cls = poolV4ClassPool(s.build,s.expedition?.poolSet,hasCardExpansion(s)), ids: string[] = [];
  const want: Slot[] = ["attack", "attack", "skill", "skill", "power"];
  for (const slot of want) {
    const src = cls.filter((id) => poolV4Slot(look, id) === slot);
    const id = pickFrom(look, rng, src, rollRarity(rng, "normal", 0), ids) ?? pickFrom(look, rng, cls, "common", ids);
    if (id) ids.push(id);
  }
  for (const r of ["uncommon", "rare"] as const) {
    const id = pickFrom(look, rng, poolNeutral(s.expedition?.poolSet,hasCardExpansion(s)), r, ids);
    if (id) ids.push(id);
  }
  const sale = new Rng(v4Seed(s, SALT.sale)).int(ids.length);
  const offers = ids.map((id, i) => { const p = price(look(id)?.rarity, act); return { id, price: i === sale ? Math.floor(p / 2) : p, sold: false }; });
  const removals = s.expedition?.v4?.removals ?? 0;
  return { offers, removePrice: s.expedition?.itemSet==="variety"?discountedRemoval(v4RemovePrice(removals),s.relics):v4RemovePrice(removals), removed: false, supplies: stockShopSupplies(poolV4SupplySeed(s), act, s.relics,s.expedition?.itemSet==="variety"?s.build:undefined) };
}
export const poolV4SupplySeed = (s: TrialState) => v4Seed(s, SALT.supply);
export type { ExpeditionShopSupplies };

/** 戰鬥開場：本回合計數、觸發預算；銅錢從行程帶進戰鬥（錢鏢、精打細算） */
export function applyPoolV4Battle(battle: BattleState, gold: number): void {
  battle.v4 = { tally: { cards: 0, attacks: 0, discards: 0 }, fires: 0 };
  battle.purse = gold;
}

/** 可以出現在 v4 存檔裡的牌：舊的可掉落牌與起始牌由舊檢查負責；這裡只回答 v4 新牌是否合法 */
export const poolV4CardLegal = (build: ExpeditionClassBuild, id: string, inBattle: boolean,set?:ExpeditionPoolSet,expanded=false): boolean => {
  if(isExpansionCard(id))return expanded&&(set==="v5"||set==="v6"||set==="v7")&&expansionLegalFor(build,id);
  if(id.startsWith("tr_v7_"))return set==="v7"&&build==="martial"&&MARTIAL_CARD_IDS.includes(id);
  if(id.startsWith("tr_v6_"))return set==="v6"&&build==="mechanist"&&MECHANIST_CARD_IDS.includes(id);
  if(isPoolV5Card(id))return (set==="v5"||set==="v6"||set==="v7")&&(POOL_V5_CARD_IDS.neutral.includes(id)||(build!=="martial"&&build!=="mechanist"&&POOL_V5_CARD_IDS[build].includes(id)));
  if(!isPoolV4Card(id))return true;
  return (build!=="martial"&&build!=="mechanist"&&(POOL_V4_CARD_IDS[build] as readonly string[]).includes(id))||(POOL_V4_CARD_IDS.neutral as readonly string[]).includes(id)||(inBattle&&(POOL_V4_CARD_IDS.tokens as readonly string[]).includes(id));
};
