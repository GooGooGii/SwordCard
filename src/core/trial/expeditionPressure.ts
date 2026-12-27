import type { EnemyDef } from "../types";

// Poison specialist: a debuff that deals light damage and applies poison, then a moderate hit.
// Poison ticks regardless of block, so stalling behind block is punished.
export const VENOM_APOTHECARY: EnemyDef = {
  id: "expedition_venom_apothecary",
  name: "蝕脈藥師",
  maxHp: 36,
  model: "/assets/trial-v1/venom-apothecary-v2.webp",
  height: 1.7,
  pattern: "cycle",
  canon:
    "山腳藥鋪的老藥師,把毒草熬成細針般的藥霧。他從不急著出手,只等你一層層疊起護甲,毒卻早已順著脈絡慢慢爬進去。",
  moves: [
    {
      id: "venom_apothecary_mist",
      name: "蝕脈藥霧",
      intent: "debuff",
      damage: 2,
      hits: 1,
      apply: { status: "poison", amount: 4, to: "target" },
    },
    {
      id: "venom_apothecary_ladle",
      name: "藥杓重擊",
      intent: "attack",
      damage: 9,
      hits: 1,
    },
  ],
};

// Red duellist: sets vulnerable with a pure debuff turn, then lands one strong telegraphed hit.
// Players can answer with block or by killing/pressuring first; the follow-up is not a surprise.
export const CRIMSON_DUELIST: EnemyDef = {
  id: "expedition_crimson_duelist",
  name: "赤綾劍客",
  maxHp: 34,
  model: "/assets/trial-v1/crimson-duelist-v3.webp",
  height: 1.9,
  pattern: "cycle",
  canon:
    "披著赤紅綢帶的獨行劍客,出招前總先以眼神鎖住對手的破綻。他的第一式只為看穿你的防備,第二式才是真正的決勝一擊。",
  moves: [
    {
      id: "crimson_duelist_read",
      name: "窺破綻",
      intent: "debuff",
      apply: { status: "vulnerable", amount: 2, to: "target" },
    },
    {
      id: "crimson_duelist_strike",
      name: "赤綾一斬",
      intent: "attack",
      damage: 11,
      hits: 1,
    },
  ],
};

// A distinct mid-run elite: light mark, telegraphed multi-hit, defensive
// recovery, then single finisher. No increased HP across existing enemies.
export const CRIMSON_MARSHAL: EnemyDef = {
  id:"expedition_crimson_marshal",name:"赤綾督戰官",maxHp:56,
  model:"/assets/trial-v1/crimson-marshal-v1.webp",height:2.1,pattern:"cycle",scriptedCycle:true,
  canon:"先鎖住你的破綻，緊接三連斬。趁收鞘喘息，切勿錯過決勝一斬的預告。",
  moves:[
    {id:"crimson_marshal_mark",name:"鎖影令",intent:"debuff",damage:3,hits:1,apply:{status:"vulnerable",amount:2,to:"target"}},
    {id:"crimson_marshal_flurry",name:"赤綾連斬",intent:"attack",damage:4,hits:3},
    {id:"crimson_marshal_sheathe",name:"收鞘凝勢",intent:"block",block:10},
    {id:"crimson_marshal_finisher",name:"決勝一斬",intent:"attack",damage:14,hits:1},
  ],
};

// Only specific lanes carry late pressure; the remaining lanes on each row stay safe for both builds.
// Row 8: elite companions (lane 0 poison, lane 1 duelist; lane 2 clear).
// Row 9: ordinary, lane 2 only (poison).
// Row 10: ordinary, lane 0 only (duelist).
export function latePressurePair(lane: number, row: number): string[] | undefined {
  if (!Number.isInteger(lane) || !Number.isInteger(row)) return undefined;

  if (row === 8) {
    if (lane === 0) return [VENOM_APOTHECARY.id];
    if (lane === 1) return [CRIMSON_DUELIST.id];
    return undefined;
  }
  if (row === 9) {
    return lane === 2 ? [VENOM_APOTHECARY.id] : undefined;
  }
  if (row === 10) {
    return lane === 0 ? [CRIMSON_DUELIST.id] : undefined;
  }
  return undefined;
}
