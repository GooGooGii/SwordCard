import type { EnemyDef, MoveDef } from "../types";
import type { ExpeditionMap, ExpeditionNode } from "./expeditionMap";
import { actTwoPressureHint, pickActTwoEncounter } from "./expeditionActTwo";
import { actThreePressureHint, pickActThreeEncounter } from "./expeditionActThree";
import { CRIMSON_DUELIST, CRIMSON_MARSHAL, VENOM_APOTHECARY, latePressurePair } from "./expeditionPressure";

const mv = (m: MoveDef): MoveDef => m;

// 偵察兵：留著它與守衛同場，每輪都會變強（蓄力加力量 ↔ 真正的連擊）
const scoutMoves: MoveDef[] = [
  mv({
    id: "exp_scout_rally",
    name: "蓄勢待發",
    intent: "buff",
    strength: 2,
  }),
  mv({
    id: "exp_scout_sting",
    name: "擾亂連刺",
    intent: "attack",
    damage: 3,
    hits: 3,
  }),
];

// 守衛：格擋與虛弱削弱交替，用單次輕擊拖住戰線，讓偵察兵有時間成長
const wardenMoves: MoveDef[] = [
  mv({ id: "exp_warden_ward", name: "鐵壁守護", intent: "block", block: 9 }),
  mv({
    id: "exp_warden_hex",
    name: "面具削弱",
    intent: "debuff",
    damage: 3,
    apply: { status: "weak", amount: 1, to: "target" },
  }),
];

// 窯爐菁英：格擋 → 蓄力（無效果，只露出意圖）→ 重擊（固定順序）
const kilnMoves: MoveDef[] = [
  mv({ id: "exp_kiln_seal", name: "封窯", intent: "block", block: 12 }),
  mv({ id: "exp_kiln_charge", name: "窯火蓄勢", intent: "charge" }),
  mv({ id: "exp_kiln_slam", name: "爆窯重擊", intent: "attack", damage: 20 }),
];

// 偶像 Boss：第一階段 守 → 蓄力 → 爆發；血量低於一半，passive 換成第二階段 守 ↔ 爆發
// 註：moves 依序列出一階段招式，其後為 phase2 招式，由 phase2 passive 以 id 切換
const idolMoves: MoveDef[] = [
  mv({ id: "exp_idol_p1_guard", name: "石像守禦", intent: "block", block: 14 }),
  mv({ id: "exp_idol_p1_charge", name: "石心回響", intent: "buff", strength: 3 }),
  mv({ id: "exp_idol_p1_smash", name: "崩山重擊", intent: "attack", damage: 16 }),
  mv({
    id: "exp_idol_p2_guard",
    name: "覺醒壁障",
    intent: "block",
    block: 10,
  }),
  mv({
    id: "exp_idol_p2_burst",
    name: "狂靈連爆",
    intent: "attack",
    damage: 9,
    hits: 2,
  }),
  mv({ id:"exp_idol_p2_fury", name:"碎甲聚力", intent:"buff", strength:4 }),
];

export const expeditionDifficultyEnemies: Record<string, EnemyDef> = {
  [CRIMSON_DUELIST.id]:CRIMSON_DUELIST,
  [CRIMSON_MARSHAL.id]:CRIMSON_MARSHAL,
  [VENOM_APOTHECARY.id]:VENOM_APOTHECARY,
  expedition_sprout_scout: {
    id: "expedition_sprout_scout",
    name: "遠征嫩芽斥候",
    maxHp: 26,
    model: "/assets/trial-v1/sprout.webp",
    height: 1.3,
    moves: scoutMoves,
    pattern: "cycle",
    canon: "遠征專用的斥候。放任它與守衛並存，連擊會越來越痛，應優先處理。",
  },
  expedition_mask_warden: {
    id: "expedition_mask_warden",
    name: "遠征面具守衛",
    maxHp: 32,
    model: "/assets/trial-v1/mask.webp",
    height: 1.6,
    moves: wardenMoves,
    pattern: "cycle",
    canon: "以格擋拖延戰局的守衛，專門替斥候爭取成長的時間。",
  },
  expedition_mask_kiln: {
    id: "expedition_mask_kiln",
    name: "窯火面具官",
    maxHp: 72,
    model: "/assets/trial-v1/kiln-warden-v3.webp",
    height: 1.9,
    moves: kilnMoves,
    pattern: "cycle",
    canon: "先封窯再蓄力，蓄力的下一回合必定重擊，抓準空檔輸出並備好格擋。",
  },
  expedition_idol_boss: {
    id: "expedition_idol_boss",
    name: "遠征石偶王",
    maxHp: 94,
    model: "/assets/trial-v1/stone-king-v2.webp",
    height: 2.4,
    moves: idolMoves,
    pattern: "cycle",
    passives: [
      {
        kind: "phase2",
        moves: ["exp_idol_p2_guard", "exp_idol_p2_burst", "exp_idol_p2_fury"],
      },
    ],
    isBoss: true,
    canon: "石心回響後雙擊更重；提早攻進第二階段可少吃一輪蓄力，但拖太久仍會愈打愈重。",
  },
};

const BASE_LONE: string[] = ["trial_sprout", "trial_mask", "trial_sprout_toxic"];

/** Pass the node's map: act-2 nodes reuse act-1 ids, so without it a second-act node would read as act 1. */
export function expeditionPressureHint(node:ExpeditionNode,map?:Pick<ExpeditionMap,"act">):string|null {
  if(map?.act===3)return actThreePressureHint(node);
  if(map?.act===2)return actTwoPressureHint(node);
  if(node.kind!=="elite"&&node.kind!=="battle")return null;
  const enemies=pickExpeditionEncounter(node);
  if(enemies.includes(VENOM_APOTHECARY.id))return "中毒";
  if(enemies.includes(CRIMSON_DUELIST.id))return "破綻";
  if(enemies.includes(CRIMSON_MARSHAL.id))return "連斬";
  return null;
}

export function pickExpeditionEncounter(node: ExpeditionNode, map?: Pick<ExpeditionMap, "act">): string[] {
  if (map?.act === 3) return pickActThreeEncounter(node);
  if (map?.act === 2) return pickActTwoEncounter(node);
  const { row, lane, kind } = node;
  const slot = (((row + lane) % 3) + 3) % 3;

  if (kind === "boss") return ["expedition_idol_boss"];

  if (kind === "elite") {
    if (row <= 4) return ["expedition_mask_kiln"];
    if (row===6&&lane===2&&node.encounter==="marshal") return [CRIMSON_MARSHAL.id];
    const companion=latePressurePair(lane,row);
    if(companion)return ["expedition_mask_kiln",...companion];
    return lane % 2 === 0
      ? ["expedition_mask_kiln"]
      : ["expedition_mask_kiln", "expedition_sprout_scout"];
  }

  if (row <= 1) return [lane === 2 ? "trial_mask" : "trial_sprout"];
  if (row <= 4) return [BASE_LONE[slot]!];

  if (row <= 7) {
    const partners: string[][] = [
      [],
      ["trial_mask"],
      ["trial_sprout_toxic"],
    ];
    return ["expedition_sprout_scout", ...partners[slot]!];
  }

  const pairs: string[][] = [
    ["expedition_sprout_scout", "expedition_mask_warden"],
    ["expedition_sprout_scout", "trial_sprout_toxic"],
    ["expedition_mask_warden", "trial_sprout_toxic"],
  ];
  const pressure=latePressurePair(lane,row);
  if(kind==="battle"&&pressure)return [...pressure,pairs[((lane%3)+3)%3]![0]!];
  return pairs[((lane % 3) + 3) % 3]!;
}
