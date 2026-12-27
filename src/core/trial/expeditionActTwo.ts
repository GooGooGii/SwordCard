import type { CardDef, EnemyDef, MoveDef } from "../types";
import type { ExpeditionNode } from "./expeditionMap";

// 長征第二幕「黑水鎮・陰山」：行屍、夜梟、招魂巫與陰山鬼將。只存在於長征的第二張地圖。
// Pressure comes from mechanics the engine already resolves (summons, status cards, regen, scripted cycles, phase 2),
// not from raw damage. Summoned enemies spawn mid-battle and never receive challenge strength (that is added once in begin()).

const art = "/assets/trial-v1/";
const mv = (m: MoveDef): MoveDef => m;

/** 屍毒（第二幕）：只會被敵人塞進戰鬥牌堆，戰鬥結束即消失，永遠不進牌組。 */
export const ACT_TWO_CORPSE = "tr_a2_corpse";
export const ACT_TWO_CORPSE_LOSS = 3;
export const ACT_TWO_STATUS_CARDS: Record<string, CardDef> = {
  [ACT_TWO_CORPSE]: {
    id: ACT_TWO_CORPSE, name: "屍毒", owner: null, type: "skill", target: "none", rarity: "special", cost: 0, effects: [],
    unplayable: true, inHandAtTurnEnd: [{ kind: "self_damage", amount: ACT_TWO_CORPSE_LOSS }], motion: "guard",
    canon: "長征第二幕：黑水鎮行屍留下的屍毒",
    // Placeholder art while AGY draws the card; expected final file: /assets/trial-v1/card-v2/a2-corpse.webp
    art: art + "card-v2/a2-corpse.webp",
    note: `不能打出。回合結束時還在手上，失去 ${ACT_TWO_CORPSE_LOSS} 點生命（不會因此倒下）。只存在於這場戰鬥；淨化可把手上的屍毒移除。`,
  },
};

// The engine only resolves a debuff's damage when it also applies a status, so plain status-card hits are attacks.
const corpse = (count: number) => ({ addCard: { card: ACT_TWO_CORPSE, count } });

function foe(id: string, name: string, maxHp: number, sprite: string, height: number, moves: MoveDef[], canon: string, extra: Partial<EnemyDef> = {}): EnemyDef {
  return { id, name, maxHp, model: art + sprite + ".webp", height, moves, pattern: "cycle", canon, ...extra };
}

export const ACT_TWO_ENEMY = {
  ghoul: "expedition_a2_ghoul", owl: "expedition_a2_owl", shaman: "expedition_a2_shaman", wisp: "expedition_a2_wisp",
  ironCorpse: "expedition_a2_iron_corpse", redOni: "expedition_a2_red_oni", boss: "expedition_a2_ghost_general_boss",
} as const;
const E = ACT_TWO_ENEMY;

export const ACT_TWO_ENEMIES: Record<string, EnemyDef> = {
  [E.ghoul]: foe(E.ghoul, "黑水行屍", 46, "a2-ghoul", 1.7, [
    mv({ id: "a2_ghoul_claw", name: "屍毒爪", intent: "attack", damage: 7, ...corpse(1) }),
    mv({ id: "a2_ghoul_bite", name: "撲咬", intent: "attack", damage: 11 }),
    mv({ id: "a2_ghoul_guard", name: "僵身硬挺", intent: "block", block: 8 }),
  ], "黑水鎮夜裡游蕩的行屍。屍毒爪會把屍毒塞進牌堆，拖得越久手牌越髒。", { scriptedCycle: true }),
  [E.owl]: foe(E.owl, "陰山夜梟", 34, "a2-owl", 1.5, [
    mv({ id: "a2_owl_rake", name: "連爪掠", intent: "attack", damage: 3, hits: 3 }),
    mv({ id: "a2_owl_screech", name: "夜啼攝魂", intent: "debuff", damage: 4, apply: { status: "weak", amount: 2, to: "target" } }),
  ], "夜啼削弱出手，再以連爪收割。護體能一次擋下多段，但不能拖著不打。"),
  [E.shaman]: foe(E.shaman, "招魂巫", 40, "a2-shaman", 1.8, [
    mv({ id: "a2_shaman_call", name: "招魂引火", intent: "summon", summon: E.wisp }),
    mv({ id: "a2_shaman_hex", name: "斷魂咒", intent: "debuff", damage: 5, apply: { status: "vulnerable", amount: 2, to: "target" } }),
    mv({ id: "a2_shaman_ward", name: "陰符護身", intent: "block", block: 10 }),
  ], "不斷招來鬼火。先收掉巫師，鬼火就不會再多。", { scriptedCycle: true }),
  [E.wisp]: foe(E.wisp, "鬼火", 18, "a2-wisp", 1.1, [
    mv({ id: "a2_wisp_burn", name: "陰火灼身", intent: "attack", damage: 5 }),
    mv({ id: "a2_wisp_flare", name: "火勢漸旺", intent: "buff", strength: 2 }),
  ], "血少但會越燒越旺，適合用群攻一起清掉。", { floats: true }),
  [E.ironCorpse]: foe(E.ironCorpse, "鐵甲屍", 105, "a2-iron-corpse", 2.0, [
    mv({ id: "a2_iron_slam", name: "鐵臂砸落", intent: "attack", damage: 16 }),
    mv({ id: "a2_iron_spew", name: "屍氣噴吐", intent: "debuff", damage: 4, apply: { status: "poison", amount: 3, to: "target" }, ...corpse(2) }),
    mv({ id: "a2_iron_shell", name: "鐵甲合身", intent: "block", block: 14 }),
  ], "每回合回復 4 生命，還會塞兩張屍毒並施毒。要集中火力一口氣打穿。", { scriptedCycle: true, passives: [{ kind: "regen", amount: 4 }] }),
  [E.redOni]: foe(E.redOni, "赤鬼", 92, "a2-red-oni", 2.1, [
    mv({ id: "a2_oni_roar", name: "怒焰蓄力", intent: "buff", strength: 3 }),
    mv({ id: "a2_oni_flurry", name: "鬼爪二連", intent: "attack", damage: 8, hits: 2 }),
    mv({ id: "a2_oni_crush", name: "赤焰碎骨", intent: "attack", damage: 18 }),
  ], "固定先蓄力、再二連、再重擊，氣勢會一路疊上去。越早打倒越好。", { scriptedCycle: true }),
  [E.boss]: foe(E.boss, "陰山鬼將", 170, "a2-ghost-general", 2.5, [
    mv({ id: "a2_general_summon", name: "點兵招魂", intent: "summon", summon: E.wisp }),
    mv({ id: "a2_general_cleave", name: "陰刀橫斬", intent: "attack", damage: 14 }),
    mv({ id: "a2_general_wall", name: "鬼甲列陣", intent: "block", block: 16 }),
    mv({ id: "a2_general_p2_flurry", name: "百鬼連斬", intent: "attack", damage: 7, hits: 3 }),
    mv({ id: "a2_general_p2_summon", name: "陰兵再起", intent: "summon", summon: E.wisp }),
    mv({ id: "a2_general_p2_curse", name: "鬼將詛咒", intent: "debuff", apply: { status: "weak", amount: 2, to: "target" }, ...corpse(1) }),
  ], "第一階段召鬼火、斬擊、列陣；血量低於一半改成三連斬、再召鬼火、詛咒並塞屍毒。", {
    isBoss: true, scriptedCycle: true, passives: [{ kind: "phase2", moves: ["a2_general_p2_flurry", "a2_general_p2_summon", "a2_general_p2_curse"] }],
  }),
};

/** Act-2 encounters keyed on the local row/lane, rotating like act 1. Never uses act-1 late pressure or the marshal. */
export function pickActTwoEncounter(node: ExpeditionNode): string[] {
  const { row, lane, kind } = node;
  const slot = (((row + lane) % 3) + 3) % 3;
  if (kind === "boss") return [E.boss];
  if (kind === "elite") {
    if (row <= 5) return [E.ironCorpse];
    return slot === 0 ? [E.redOni, E.wisp] : [E.redOni];
  }
  if (row <= 3) return [[E.ghoul, E.owl, E.shaman][slot]!];
  if (row <= 7) return [[E.ghoul, E.wisp], [E.owl, E.ghoul], [E.shaman, E.ghoul]][slot]!;
  return [[E.shaman, E.owl], [E.ghoul, E.ghoul], [E.owl, E.wisp, E.wisp]][slot]!;
}

/** Map danger label for act-2 nodes (same shape as the act-1 hint). */
export function actTwoPressureHint(node: ExpeditionNode): string | null {
  if (node.kind !== "elite" && node.kind !== "battle") return null;
  const enemies = pickActTwoEncounter(node);
  if (enemies.includes(E.ironCorpse)) return "再生";
  if (enemies.includes(E.shaman)) return "招魂";
  if (enemies.includes(E.ghoul)) return "屍毒";
  return null;
}
