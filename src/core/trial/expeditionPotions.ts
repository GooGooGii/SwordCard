import { canUsePotion, POTION_SLOTS } from "../battle";
import { Rng, seedFromString } from "../rng";
import type { BattleState, ContentDb, PotionDef } from "../types";

/** 遠征專用藥品：只存在於試煉，不進正式劇情的藥品表。 */
export const TRIAL_POTION_IDS = ["tr_potion_herb", "tr_potion_guard", "tr_potion_qi", "tr_potion_weak", "tr_potion_cleanse"] as const;
export const VARIETY_POTION_IDS=["tr_potion_fire","tr_potion_smoke","tr_potion_venom","tr_potion_might","tr_potion_focus","tr_potion_rupture","tr_potion_twin"] as const;
export const ALL_TRIAL_POTION_IDS=[...TRIAL_POTION_IDS,...VARIETY_POTION_IDS] as const;
export type TrialPotionId = (typeof ALL_TRIAL_POTION_IDS)[number];
export const isVarietyPotion=(x:string)=>(VARIETY_POTION_IDS as readonly string[]).includes(x);
export type TrialPotionSlots = (TrialPotionId | null)[];

/** 遠征第一層與精英戰必掉；其餘戰鬥的獨立機率 */
export const TRIAL_POTION_CHANCE = 0.35;

function potion(id: TrialPotionId, name: string, target: PotionDef["target"], effects: PotionDef["effects"], rarity: PotionDef["rarity"]): PotionDef {
  return { id, name, target, effects, rarity, canon: "十里坡試煉專用" };
}

export const VARIETY_POTIONS:Record<(typeof VARIETY_POTION_IDS)[number],PotionDef>={
  tr_potion_fire:potion("tr_potion_fire","烈火彈","enemy",[{kind:"damage",amount:12}],"common"),
  tr_potion_smoke:potion("tr_potion_smoke","散霧丸","none",[{kind:"apply",status:"weak",amount:1,to:"all_enemies"}],"uncommon"),
  tr_potion_venom:potion("tr_potion_venom","青蛇露","enemy",[{kind:"apply",status:"poison",amount:5,to:"target"}],"uncommon"),
  tr_potion_might:potion("tr_potion_might","壯骨散","self",[{kind:"strength",amount:2}],"uncommon"),
  tr_potion_focus:potion("tr_potion_focus","清心露","none",[{kind:"draw",amount:2}],"common"),
  tr_potion_rupture:potion("tr_potion_rupture","破甲液","enemy",[{kind:"apply",status:"vulnerable",amount:2,to:"target"}],"uncommon"),
  tr_potion_twin:potion("tr_potion_twin","雙靈葫蘆","none",[{kind:"gain_qi",amount:1},{kind:"draw",amount:1}],"rare"),
};
export const TRIAL_POTIONS:Record<string,PotionDef>={
  tr_potion_herb: potion("tr_potion_herb", "止血草", "ally", [{ kind: "heal", amount: 6, to: "target" }], "common"),
  tr_potion_guard: potion("tr_potion_guard", "護體散", "self", [{ kind: "block", amount: 8 }], "common"),
  tr_potion_qi: potion("tr_potion_qi", "聚氣露", "none", [{ kind: "gain_qi", amount: 1 }], "uncommon"),
  tr_potion_weak: potion("tr_potion_weak", "鎮氣符露", "enemy", [{ kind: "apply", status: "weak", amount: 2, to: "target" }], "uncommon"),
  tr_potion_cleanse: potion("tr_potion_cleanse", "雄黃酒", "self", [{ kind: "cleanse" }, { kind: "block", amount: 3 }], "common"),
};

export const ALL_TRIAL_POTIONS={...TRIAL_POTIONS,...VARIETY_POTIONS} as Record<TrialPotionId,PotionDef>;

export function isTrialPotionId(v: unknown): v is TrialPotionId {
  return typeof v === "string" && (ALL_TRIAL_POTION_IDS as readonly string[]).includes(v);
}

export const emptyTrialPotions = (): TrialPotionSlots => Array.from({ length: POTION_SLOTS }, () => null);

/** 讓既有的藥品引擎認得試煉藥；已經有的話原樣回傳 */
export function withTrialPotions(db: ContentDb,variety=false): ContentDb {
  const table=variety?ALL_TRIAL_POTIONS:TRIAL_POTIONS;
  if (Object.keys(table).every((id) => db.potions?.[id] === table[id as keyof typeof table])) return db;
  return { ...db, potions: { ...db.potions, ...table } };
}

/**
 * 戰勝後這個節點掉不掉藥：只看（種子, 節點）。用自己的亂數，不碰卡牌／法寶／路線的亂數，
 * 所以舊種子的獎勵牌與敵人行動完全不變。必掉的節點也照樣擲骰，掉哪一瓶不受必掉影響。
 */
export function trialPotionOffer(seed: number, nodeId: string, guaranteed: boolean,variety=false): TrialPotionId | null {
  const rng = new Rng(Math.imul((seed | 0) ^ seedFromString("trial-potion:" + nodeId), 0x9e3779b1) | 0);
  const hit = rng.next() < TRIAL_POTION_CHANCE;
  const id = rng.pick(variety?ALL_TRIAL_POTION_IDS:TRIAL_POTION_IDS);
  return guaranteed || hit ? id : null;
}

/**
 * 把戰利品的藥放進藥品欄（回傳新陣列，不改原本的）。
 * 沒指定 slot：放進第一個空格，滿了就丟錯；指定 slot：必須是空格，或欄位全滿時要換掉的那格。
 */
export function takeTrialPotion(inventory: readonly (TrialPotionId | null)[] | undefined, id: TrialPotionId, slot?: number): TrialPotionSlots {
  const slots: TrialPotionSlots = inventory ? [...inventory] : emptyTrialPotions();
  if (slots.length !== POTION_SLOTS) throw new Error("藥品欄格數不正確");
  const empty = slots.indexOf(null);
  if (slot === undefined) {
    if (empty < 0) throw new Error("藥品欄已滿，請選擇要換掉的藥");
    slots[empty] = id;
    return slots;
  }
  if (!Number.isInteger(slot) || slot < 0 || slot >= slots.length) throw new Error("沒有這個藥格");
  if (empty >= 0 && slots[slot] !== null) throw new Error("還有空格，請放進空格");
  slots[slot] = id;
  return slots;
}

/** 這瓶藥現在能不能用？可以回傳 null，不行回傳原因。目標規則比引擎更嚴：治療只能對 0 號隊員，自身／無目標必須是 null。 */
export function trialPotionUseError(db: ContentDb, battle: BattleState, inventory: readonly (TrialPotionId | null)[], slot: number, target: number | null): string | null {
  if (!Number.isInteger(slot) || slot < 0 || slot >= inventory.length) return "沒有這個藥格";
  const id = inventory[slot];
  if (!id || !isTrialPotionId(id)) return "這格沒有藥品";
  if (battle.potions?.[slot] !== id) return "藥品欄與戰鬥不同步";
  if(isVarietyPotion(id)&&!battle.itemState)return "舊試煉不能使用新藥品";
  const def = ALL_TRIAL_POTIONS[id];
  if (def.target === "ally") {
    if (target !== 0) return "請選擇李逍遙";
  } else if (def.target === "enemy") {
    if (target === null || !Number.isInteger(target) || target < 0) return "請選擇一名敵人";
  } else if (target !== null) return "這瓶藥不需要選擇目標";
  return canUsePotion(withTrialPotions(db,!!battle.itemState), battle, slot, target);
}

/** 戰鬥結束或每個動作之後，把戰鬥裡剩下的藥帶回試煉狀態（複製，不共用陣列）；沒有藥品欄的舊存檔回傳 undefined */
export function syncTrialPotions(current: readonly (TrialPotionId | null)[] | undefined, battle: BattleState): TrialPotionSlots | undefined {
  if (!current) return undefined;
  const live = battle.potions;
  if (!live || live.length !== current.length) return [...current];
  return live.map((x) => (isTrialPotionId(x) ? x : null));
}
