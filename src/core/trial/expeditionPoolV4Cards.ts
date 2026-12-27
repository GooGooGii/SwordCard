import type { CardCore, CardDef, CardTarget, CardType, Effect, EffectCond, Rarity, Trigger } from "../types";

/**
 * 1.32 v4 牌池（選用，expedition.poolSet:"v4"）Phase A 卡牌資料。舊牌（試煉、v2、角色遠征 v3）一張都不改。
 * id／名稱／美術路徑的對外清單在 docs/POOL_V4_ASSETS.json，測試會比對兩邊一致。
 * 安全規則（tests/core/expeditionPoolV4.test.ts 檢查）：0 費且會抽牌、回收或加牌的牌一定消耗；
 * 淨得真氣的牌一定消耗；沒有兩張牌的簽名（牌型、費用、效果種類、旗標、觸發）相同。
 */
export type PoolV4Archetype = "edge" | "guard" | "tempo" | "blood" | "recall" | "poison" | "ink" | "flow" | "control" | "neutral";
export const POOL_V4_ART = "/assets/trial-v1/pool-v4/";
const EDGE = "trial_edge", INK = "trial_ink";

const D = (amount: number): Effect => ({ kind: "damage", amount });
const B = (amount: number): Effect => ({ kind: "block", amount });
const S = (key: string, amount: number): Effect => ({ kind: "stack", key, amount });
const P = (amount: number): Effect => ({ kind: "apply", status: "poison", amount, to: "target" });
const draw = (amount: number): Effect => ({ kind: "draw", amount });
const when = (cond: EffectCond, then: Effect[], otherwise?: Effect[]): Effect => ({ kind: "if", cond, then, ...(otherwise ? { else: otherwise } : {}) });
const power = (...triggers: Trigger[]) => ({ power: { triggers } });

type Extra = Partial<Pick<CardDef, "retain" | "exhaust" | "power" | "inHandAtTurnEnd" | "onDiscard">>;
function card(key: string, name: string, archetype: PoolV4Archetype | null, type: CardType, target: CardTarget, cost: number, rarity: Rarity,
  effects: Effect[], upgrade: Partial<CardCore>, extra: Extra = {}): CardDef {
  const motion = type === "attack" ? "strike" : type === "spell" ? "cast" : "guard";
  return { id: "tr_v4_" + key, name, type, target, cost, rarity, owner: "li_xiaoyao", effects, upgrade, motion, art: POOL_V4_ART + key + ".webp", canon: "1.32 v4 牌池", ...(archetype ? { archetype: "v4_" + archetype } : {}), ...extra };
}

const BLADE: readonly CardDef[] = [
  // 劍勢：存與兌現
  card("b_gather", "蓄勢", "edge", "skill", "none", 1, "common", [S(EDGE, 3)], { effects: [S(EDGE, 4)] }, { retain: true }),
  card("b_draw", "拔劍式", "edge", "attack", "enemy", 0, "common", [D(4), when({ stack: EDGE, min: 3 }, [D(4)])], { effects: [D(6), when({ stack: EDGE, min: 3 }, [D(4)])] }),
  card("b_sheathe", "歸鞘", "edge", "skill", "self", 1, "uncommon", [B(8)], { effects: [B(11)] }, { retain: true, inHandAtTurnEnd: [S(EDGE, 1)] }),
  card("b_intent", "劍意長存", "edge", "power", "none", 2, "rare", [S(EDGE, 2)], { cost: 1 }, power({ on: "turn_start", effects: [S(EDGE, 1)] })),
  card("b_frost", "一劍霜寒", "edge", "attack", "enemy", 2, "rare", [{ kind: "damage", amount: 10, per: { key: EDGE, amount: 5, consume: true } }], { cost: 1 }),
  // 回鋒：護體與反擊
  card("b_parry", "橫劍格擋", "guard", "skill", "self", 1, "common", [B(7), when({ stack: EDGE, min: 2 }, [{ kind: "counter", amount: 4 }])],
    { effects: [B(9), when({ stack: EDGE, min: 2 }, [{ kind: "counter", amount: 6 }])] }),
  card("b_riposte", "反身刺", "guard", "attack", "enemy", 0, "common", [D(3), { kind: "counter", amount: 3 }], { retain: true }),
  card("b_bodyblade", "以守代攻", "guard", "attack", "enemy", 1, "uncommon", [{ kind: "damage", amount: 0, per: { key: "v4_block", amount: 1 } }], { cost: 0 }),
  card("b_ironclad", "鐵衣", "guard", "power", "none", 1, "uncommon", [B(4)], { cost: 0 }, power({ on: "hurt", effects: [S(EDGE, 1)] })),
  card("b_mountain", "不動如山", "guard", "power", "none", 3, "rare", [B(6), { kind: "keep_block" }], { cost: 2 }, power()),
  // 快劍：本回合出牌數
  card("b_dash", "疾步", "tempo", "skill", "none", 0, "common", [draw(1)], { effects: [draw(2)] }, { exhaust: true }),
  card("b_chain", "連環刺", "tempo", "attack", "enemy", 0, "common", [D(3), when({ played: 2 }, [D(3)])], { effects: [D(4), when({ played: 2 }, [D(4)])] }),
  card("b_whirl", "風捲殘雲", "tempo", "power", "none", 1, "uncommon", [], { power: { triggers: [{ on: "play", type: "attack", every: 2, effects: [draw(1)] }] } },
    power({ on: "play", type: "attack", every: 3, effects: [draw(1)] })),
  card("b_meteor", "流星趕月", "tempo", "attack", "enemy", 1, "uncommon", [{ kind: "damage", amount: 4, per: { key: "v4_attacks", amount: 3 } }], { effects: [{ kind: "damage", amount: 4, per: { key: "v4_attacks", amount: 4 } }] }),
  card("b_rain", "劍雨", "tempo", "power", "none", 2, "rare", [], { cost: 1 }, power({ on: "play", type: "attack", target: "random", effects: [D(2)] })),
  // 破軍：破綻與血
  card("b_rout", "破軍", "blood", "attack", "enemy", 1, "common", [when({ target: "vulnerable" }, [draw(1)]), D(6), { kind: "apply", status: "vulnerable", amount: 1 }],
    { effects: [when({ target: "vulnerable" }, [draw(1)]), D(8), { kind: "apply", status: "vulnerable", amount: 2 }] }),
  card("b_cleave", "斬鐵", "blood", "attack", "enemy", 2, "common", [D(12), when({ target: "vulnerable" }, [D(8)])], { effects: [D(15), when({ target: "vulnerable" }, [D(8)])] }),
  card("b_sacrifice", "捨身", "blood", "attack", "enemy", 0, "uncommon", [{ kind: "self_damage", amount: 3 }, D(9)], { effects: [{ kind: "self_damage", amount: 3 }, D(12)] }),
  card("b_bloodwar", "血戰", "blood", "power", "none", 1, "uncommon", [{ kind: "strength", amount: 1 }], { cost: 0 }, power({ on: "hurt", every: 2, effects: [{ kind: "strength", amount: 1 }] })),
  card("b_laststand", "背水一戰", "blood", "skill", "none", 1, "rare", [when({ hpBelow: 50 }, [{ kind: "gain_qi", amount: 2 }, { kind: "strength", amount: 2 }], [{ kind: "strength", amount: 1 }])],
    { effects: [when({ hpBelow: 50 }, [{ kind: "gain_qi", amount: 2 }, { kind: "strength", amount: 3 }], [{ kind: "strength", amount: 2 }])] }, { exhaust: true }),
  // 回收（快劍／劍勢的延伸）
  card("b_borrow", "借力", "recall", "skill", "none", 1, "uncommon", [{ kind: "recall", from: "discard", type: "attack", count: 1 }, S(EDGE, 1)], { retain: true }),
  card("b_origin", "劍歸本源", "recall", "skill", "none", 2, "rare", [{ kind: "recall", from: "discard", type: "attack", count: 3 }], { cost: 1 }, { exhaust: true }),
];

const TALISMAN: readonly CardDef[] = [
  // 毒
  card("t_bone", "蝕骨符", "poison", "spell", "enemy", 0, "common", [P(3)], { effects: [P(5)] }),
  card("t_creep", "蔓毒", "poison", "spell", "enemy", 1, "common", [when({ target: "poison" }, [P(2)]), { kind: "apply", status: "poison", amount: 2, to: "all_enemies" }],
    { effects: [when({ target: "poison" }, [P(3)]), { kind: "apply", status: "poison", amount: 3, to: "all_enemies" }] }),
  card("t_rot", "腐心咒", "poison", "spell", "enemy", 1, "uncommon", [{ kind: "apply", status: "poison", amount: 2, to: "target", per: { key: "v4_target_poison", amount: 1, max: 30 } }], { cost: 0 }, { exhaust: true }),
  card("t_marrow", "毒入膏肓", "poison", "power", "none", 1, "uncommon", [S(INK, 1), {kind:"apply",status:"poison",amount:1,to:"all_enemies"}], { cost: 0 }, power({ on: "poison_tick", every: 2, effects: [S(INK, 1)] })),
  card("t_gu", "萬蠱噬心", "poison", "power", "none", 2, "rare", [{ kind: "apply", status: "poison", amount: 2, to: "all_enemies" }], { cost: 1 },
    power({ on: "turn_end", effects: [{ kind: "apply", status: "poison", amount: 2, to: "all_enemies" }] })),
  // 符勢：符勢與消耗
  card("t_ember", "符燼", "ink", "skill", "none", 0, "common", [B(2),S(INK, 2)], { effects: [B(3),S(INK, 3)] }, { exhaust: true }),
  card("t_burn", "燃符", "ink", "spell", "enemy", 1, "common", [D(11)], { effects: [D(15)] }, { exhaust: true }),
  card("t_ashheart", "灰燼心法", "ink", "power", "none", 1, "uncommon", [B(4),S(INK, 1)], { cost: 0 }, power({ on: "exhaust", effects: [S(INK, 1)] })),
  card("t_split", "一符化三", "ink", "skill", "none", 1, "uncommon", [{ kind: "add_card", card: "tr_v4_tok_swallow", count: 2 }], { effects: [{ kind: "add_card", card: "tr_v4_tok_swallow", count: 3 }] }),
  card("t_inkguard", "墨守成規", "ink", "skill", "self", 1, "uncommon", [{ kind: "block", amount: 4, per: { key: INK, amount: 2 } }], { effects: [{ kind: "block", amount: 4, per: { key: INK, amount: 3 } }] }),
  card("t_sea", "符海", "ink", "power", "none", 2, "rare", [B(5),S(INK, 2)], { cost: 1 }, power({ on: "turn_start", effects: [S(INK, 1), when({ stack: INK, min: 4 }, [draw(1)])] })),
  card("t_banner", "招魂幡", "ink", "skill", "none", 2, "rare", [{ kind: "recall", from: "exhaust", count: 2 }], { cost: 1 }, { exhaust: true }),
  // 流轉：棄牌與抽牌
  card("t_flip", "翻符", "flow", "skill", "none", 1, "common", [B(4),{ kind: "discard", mode: "random", amount: 1, drawBonus: 1 }], { effects: [B(5),{ kind: "discard", mode: "random", amount: 1, drawBonus: 2 }] }),
  card("t_paperstep", "符紙遁", "flow", "skill", "self", 1, "common", [B(6)], { effects: [B(9)] }, { onDiscard: [draw(1)] }),
  card("t_scatter", "散符訣", "flow", "skill", "none", 1, "uncommon", [{ kind: "discard", mode: "hand", drawBonus: 1 }], { effects: [{ kind: "discard", mode: "hand", drawBonus: 2 }] }),
  card("t_wind", "隨風", "flow", "power", "none", 1, "uncommon", [B(4)], { cost: 0 }, power({ on: "discard", target: "random", effects: [D(2)] })),
  // 鎮：控制
  card("t_bind", "縛靈符", "control", "spell", "enemy", 1, "common", [{ kind: "apply", status: "weak", amount: 2 }, B(6)], { effects: [{ kind: "apply", status: "weak", amount: 3 }, B(8)] }),
  card("t_pin", "定身符", "control", "spell", "enemy", 1, "uncommon", [{ kind: "apply", status: "weak", amount: 1 }, { kind: "apply", status: "stun", amount: 1 }], { cost: 0 }, { exhaust: true }),
  card("t_lock", "鎖心", "control", "spell", "all_enemies", 2, "rare",
    [{ kind: "apply", status: "weak", amount: 2, to: "all_enemies" }, { kind: "apply", status: "vulnerable", amount: 2, to: "all_enemies" }], { exhaust: false }, { exhaust: true }),
];

const NEUTRAL: readonly CardDef[] = [
  card("n_qinggong", "輕功", "neutral", "skill", "self", 0, "common", [B(3), draw(1)], { effects: [B(5), draw(1)] }, { exhaust: true }),
  card("n_acupoint", "點穴", "neutral", "skill", "enemy", 0, "common", [{ kind: "apply", status: "weak", amount: 1 }, { kind: "apply", status: "vulnerable", amount: 1 }],
    { effects: [{ kind: "apply", status: "weak", amount: 2 }, { kind: "apply", status: "vulnerable", amount: 2 }] }, { exhaust: true }),
  card("n_coindart", "錢鏢", "neutral", "attack", "enemy", 1, "common", [{ kind: "spend_coins", amount: 5 }, D(12)], { effects: [{ kind: "spend_coins", amount: 5 }, D(16)] }),
  card("n_flee", "走為上", "neutral", "skill", "self", 1, "common", [B(4), { kind: "add_card", card: "tr_v4_tok_mist" }], { effects: [B(6), { kind: "add_card", card: "tr_v4_tok_mist" }] }),
  card("n_waittree", "守株待兔", "neutral", "skill", "none", 1, "common", [{ kind: "counter", amount: 6 }], { effects: [{ kind: "counter", amount: 9 }] }, { retain: true }),
  card("n_thrift", "精打細算", "neutral", "skill", "none", 1, "uncommon", [{ kind: "gain_coins", amount: 6 }, draw(1)], { effects: [{ kind: "gain_coins", amount: 9 }, draw(1)] }, { exhaust: true }),
  card("n_calm", "臨危不亂", "neutral", "skill", "self", 1, "uncommon", [when({ hpBelow: 40 }, [B(15)], [B(7)])], { effects: [when({ hpBelow: 40 }, [B(18)], [B(9)])] }),
  card("n_breath", "內力循環", "neutral", "power", "none", 1, "uncommon", [], { cost: 0 }, power({ on: "turn_start", every: 2, effects: [{ kind: "gain_qi", amount: 1 }] })),
  card("n_shift", "移形換影", "neutral", "skill", "self", 1, "uncommon", [{ kind: "recall", from: "discard", type: "skill", count: 1 }, B(3)], { retain: true }),
  card("n_net", "天羅地網", "neutral", "power", "none", 2, "rare", [{ kind: "counter", amount: 4 }], { cost: 1 },
    power({ on: "counter", target: "source", effects: [{ kind: "apply", status: "weak", amount: 1 }] })),
  card("n_insight", "醍醐灌頂", "neutral", "skill", "none", 1, "rare", [{ kind: "upgrade_hand" }], { cost: 0 }, { exhaust: true }),
  card("n_allin", "孤注一擲", "neutral", "attack", "enemy", 1, "rare", [{ kind: "damage", amount: 4, per: { key: "v4_hand", amount: 3 } }, { kind: "discard", mode: "hand" }],
    { effects: [{ kind: "damage", amount: 4, per: { key: "v4_hand", amount: 4 } }, { kind: "discard", mode: "hand" }] }),
  card("n_purify", "洗髓", "neutral", "skill", "self", 2, "rare", [B(6), { kind: "purge", blockEach: 3 }], { cost: 1 }),
];

/** 戰鬥中產生的衍生牌：只會出現在戰鬥牌堆，永遠不進牌組、獎勵或商店 */
const TOKENS: readonly CardDef[] = [
  card("tok_swallow", "紙燕", null, "spell", "enemy", 0, "special", [D(3)], { effects: [D(5)] }, { exhaust: true }),
  card("tok_mist", "迷蹤", null, "skill", "none", 0, "special", [{ kind: "counter", amount: 3 }, draw(1)], { effects: [{ kind: "counter", amount: 5 }, draw(1)] }, { exhaust: true }),
];

export const POOL_V4_CARD_IDS = {
  blade: BLADE.map((c) => c.id),
  talisman: TALISMAN.map((c) => c.id),
  neutral: NEUTRAL.map((c) => c.id),
  tokens: TOKENS.map((c) => c.id),
} as const;
const ALL = [...BLADE, ...TALISMAN, ...NEUTRAL, ...TOKENS];
const ALL_IDS = new Set(ALL.map((c) => c.id));
export const isPoolV4Card = (id: string) => ALL_IDS.has(id);
export const isPoolV4Token = (id: string) => (POOL_V4_CARD_IDS.tokens as readonly string[]).includes(id);
/** Fresh copies every call so nobody can mutate the shared definitions. */
export const poolV4Cards = (): Record<string, CardDef> => Object.fromEntries(ALL.map((c) => [c.id, structuredClone(c)]));

/** v3 角色遠征舊牌在 v4 牌池裡的流派（只給首戰獎勵分流用；舊牌定義本身不改） */
export const POOL_V4_LEGACY_ARCHETYPE: Readonly<Record<string, PoolV4Archetype>> = {
  tr_class_b_store: "edge", tr_class_b_swallow: "edge", tr_class_b_wave: "edge", tr_class_b_wind: "edge", tr_class_b_ward: "guard", tr_class_b_crack: "blood",
  tr_riposte: "guard", tr_bloodedge: "blood", tr_open: "blood", tr_gust: "tempo",
  tr_class_t_paper: "ink", tr_class_t_ritual: "ink", tr_class_t_rain: "ink", tr_class_t_lock: "control", tr_class_t_ward: "control", tr_class_t_break: "poison",
  tr_ink: "poison", tr_flare: "poison", tr_ash: "poison", tr_seal: "control", tr_miasma: "poison", tr_inkwell: "ink",
};
