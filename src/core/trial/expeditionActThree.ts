import { Rng } from "../rng";
import type { CardDef, EnemyDef, MoveDef } from "../types";
import type { ExpeditionNode } from "./expeditionMap";

// 史詩遠征第三幕「蝕月觀星台」：只存在於 epic（33 層）的第三張地圖。
// New pressure comes from the optional engine hooks added for 1.31 (team moves, a fading status card pushed onto the
// draw pile, and an "alone" phase), so no existing enemy changes. Summoned embers never receive challenge strength.

const art = "/assets/trial-v1/";
const mv = (m: MoveDef): MoveDef => m;

/** 蝕影（第三幕）：被塞到抽牌堆頂，佔掉一個抽牌位；回合結束時還在手上就消散（移出這場戰鬥）。永遠不進牌組。 */
export const ACT_THREE_SHADE = "tr_a3_shade";
export const ACT_THREE_STATUS_CARDS: Record<string, CardDef> = {
  [ACT_THREE_SHADE]: {
    id: ACT_THREE_SHADE, name: "蝕影", owner: null, type: "skill", target: "none", rarity: "special", cost: 0, effects: [],
    unplayable: true, fade: true, motion: "guard",
    canon: "史詩遠征第三幕：蝕月之下遮蔽心神的暗影",
    art: art + "card-v2/a3-shade.webp",
    note: "不能打出。被敵人塞到抽牌堆頂，佔掉這回合的一個抽牌位；回合結束時消散（移出這場戰鬥，保留也留不住）。淨化可提前移除。",
  },
};

const shade = (count: number) => ({ addCard: { card: ACT_THREE_SHADE, count, to: "draw" as const } });

function foe(id: string, name: string, maxHp: number, sprite: string, height: number, moves: MoveDef[], canon: string, extra: Partial<EnemyDef> = {}): EnemyDef {
  return { id, name, maxHp, model: art + sprite + ".webp", height, moves, pattern: "cycle", canon, scriptedCycle: true, ...extra };
}

export const ACT_THREE_ENEMY = {
  sentinel: "expedition_a3_sentinel", scroll: "expedition_a3_scroll", moth: "expedition_a3_moth", ember: "expedition_a3_ember",
  ritualist: "expedition_a3_ritualist", censer: "expedition_a3_censer",
  monolith: "expedition_a3_monolith_boss", sun: "expedition_a3_sun_boss", moon: "expedition_a3_moon_boss",
} as const;
const E = ACT_THREE_ENEMY;

/** Seeded final boss variants; the id is stamped on the act-3 boss node as `encounter`. */
export type ActThreeBoss = "monolith" | "twins";
export const ACT_THREE_BOSSES: readonly ActThreeBoss[] = ["monolith", "twins"];

export const ACT_THREE_ENEMIES: Record<string, EnemyDef> = {
  [E.sentinel]: foe(E.sentinel, "灰燼哨衛", 54, "a3-sentinel", 1.9, [
    mv({ id: "a3_sentinel_wall", name: "灰甲列守", intent: "block", block: 15 }),
    mv({ id: "a3_sentinel_halberd", name: "燼戟劈落", intent: "attack", damage: 13 }),
    mv({ id: "a3_sentinel_mark", name: "破甲標記", intent: "debuff", damage: 7, apply: { status: "vulnerable", amount: 1, to: "target" } }),
  ], "固定先守、再劈、再標記破綻。它舉盾那回合是最好的出手空檔。"),
  [E.scroll]: foe(E.scroll, "墨卷妖", 42, "a3-scroll", 1.6, [
    mv({ id: "a3_scroll_smear", name: "墨染神識", intent: "debuff", damage: 5, apply: { status: "weak", amount: 2, to: "target" } }),
    mv({ id: "a3_scroll_lash", name: "卷鋒三掃", intent: "attack", damage: 4, hits: 3 }),
    mv({ id: "a3_scroll_rot", name: "腐墨滲體", intent: "debuff", apply: { status: "poison", amount: 4, to: "target" } }),
  ], "先弱化、再三連掃、再施毒。拖越久毒越深。"),
  [E.moth]: foe(E.moth, "蝕月蛾", 30, "a3-moth", 1.3, [
    mv({ id: "a3_moth_dust", name: "蝕鱗撒落", intent: "attack", damage: 6, ...shade(1) }),
    mv({ id: "a3_moth_flutter", name: "翅刃連拍", intent: "attack", damage: 4, hits: 2 }),
  ], "鱗粉把蝕影塞到抽牌堆頂，下回合少抽一張有用的牌。血少，宜先清。", { floats: true }),
  [E.ember]: foe(E.ember, "燼靈", 22, "a3-ember", 1.1, [
    mv({ id: "a3_ember_spark", name: "餘燼灼身", intent: "attack", damage: 6 }),
    mv({ id: "a3_ember_kindle", name: "燃星助勢", intent: "buff", strength: 1, team: true }),
  ], "會替全隊添氣勢。血量很低，群攻一併清掉最划算。", { floats: true }),
  [E.ritualist]: foe(E.ritualist, "祭星術士", 90, "a3-ritualist", 1.9, [
    mv({ id: "a3_ritualist_call", name: "祭星引燼", intent: "summon", summon: E.ember }),
    mv({ id: "a3_ritualist_bolt", name: "星火雙矢", intent: "attack", damage: 9, hits: 2 }),
    mv({ id: "a3_ritualist_brand", name: "星烙破綻", intent: "debuff", damage: 8, apply: { status: "vulnerable", amount: 2, to: "target" } }),
  ], "不斷召來燼靈，燼靈又替全隊添氣勢。先收掉術士，火就燒不起來。"),
  [E.censer]: foe(E.censer, "香爐護法", 118, "a3-censer", 2.1, [
    mv({ id: "a3_censer_veil", name: "香煙護陣", intent: "block", block: 16, team: true }),
    mv({ id: "a3_censer_slam", name: "銅爐撞擊", intent: "attack", damage: 18 }),
    mv({ id: "a3_censer_smoke", name: "毒香迷神", intent: "debuff", apply: { status: "poison", amount: 3, to: "target" }, ...shade(1) }),
  ], "每回合回復 5 生命，替全隊上護體，還會施毒並塞蝕影。要集中火力打穿香煙。", { passives: [{ kind: "regen", amount: 5 }] }),
  [E.monolith]: foe(E.monolith, "日蝕石碑", 185, "a3-monolith", 2.6, [
    mv({ id: "a3_monolith_eclipse", name: "日蝕封光", intent: "block", block: 30, ...shade(1) }),
    mv({ id: "a3_monolith_fall", name: "碑影壓落", intent: "attack", damage: 14 }),
    mv({ id: "a3_monolith_gather", name: "蝕光聚力", intent: "buff", strength: 2 }),
    mv({ id: "a3_monolith_p2_shards", name: "碎碑三擊", intent: "attack", damage: 7, hits: 3 }),
    mv({ id: "a3_monolith_p2_eclipse", name: "全蝕", intent: "block", block: 24, ...shade(2) }),
    mv({ id: "a3_monolith_p2_crush", name: "天柱崩", intent: "attack", damage: 23 }),
  ], "第一階段封光塞一張蝕影、壓落、聚力；血量低於一半改成三連擊、全蝕、天柱崩。", {
    isBoss: true, passives: [{ kind: "phase2", moves: ["a3_monolith_p2_shards", "a3_monolith_p2_eclipse", "a3_monolith_p2_crush"] }],
  }),
  [E.sun]: foe(E.sun, "赤陽守", 122, "a3-sun", 2.3, [
    mv({ id: "a3_sun_blaze", name: "赤陽斬", intent: "attack", damage: 12 }),
    mv({ id: "a3_sun_bless", name: "日輪加持", intent: "buff", strength: 2, team: true }),
    mv({ id: "a3_sun_twin", name: "雙焰斬", intent: "attack", damage: 6, hits: 2 }),
    mv({ id: "a3_sun_alone_rage", name: "孤陽怒", intent: "buff", strength: 3 }),
    mv({ id: "a3_sun_alone_flare", name: "烈日三擊", intent: "attack", damage: 8, hits: 3 }),
  ], "替雙守一起添氣勢。素月倒下後改成獨自蓄怒、三連擊。", {
    isBoss: true, passives: [{ kind: "phase2", moves: ["a3_sun_alone_rage", "a3_sun_alone_flare"], when: "alone" }],
  }),
  [E.moon]: foe(E.moon, "素月守", 104, "a3-moon", 2.3, [
    mv({ id: "a3_moon_chill", name: "寒月侵神", intent: "debuff", damage: 6, apply: { status: "weak", amount: 2, to: "target" } }),
    mv({ id: "a3_moon_veil", name: "月華護陣", intent: "block", block: 9, team: true }),
    mv({ id: "a3_moon_eclipse", name: "月蝕刃", intent: "attack", damage: 9, ...shade(1) }),
    mv({ id: "a3_moon_alone_ward", name: "殘月自守", intent: "block", block: 20 }),
    mv({ id: "a3_moon_alone_eclipse", name: "孤月蝕", intent: "attack", damage: 11, ...shade(2) }),
  ], "替雙守一起上護體，月蝕刃塞蝕影。赤陽倒下後改成獨自固守、重擊。", {
    isBoss: true, passives: [{ kind: "phase2", moves: ["a3_moon_alone_ward", "a3_moon_alone_eclipse"], when: "alone" }],
  }),
};

/** The act-3 final boss is a seeded pick from its own Rng instance, so the map stream is untouched. */
export function actThreeBoss(actSeed: number): ActThreeBoss {
  return ACT_THREE_BOSSES[new Rng(Math.imul((actSeed >>> 0) ^ 0x7b05e11, 0x9e3779b1)).int(2)]!;
}

/** Act-3 encounters keyed on the local row/lane, rotating like the earlier acts. Sun spawns at index 0 so Moon's veil (index 1) carries into the player's turn. */
export function pickActThreeEncounter(node: ExpeditionNode): string[] {
  const { row, lane, kind } = node;
  const slot = (((row + lane) % 3) + 3) % 3;
  if (kind === "boss") return node.encounter === "twins" ? [E.sun, E.moon] : [E.monolith];
  if (kind === "elite") {
    if (row <= 5) return [E.censer];
    return [[E.ritualist], [E.censer, E.ember], [E.ritualist]][slot]!;
  }
  if (row <= 3) return [[E.sentinel], [E.scroll], [E.moth, E.ember]][slot]!;
  if (row <= 7) return [[E.sentinel, E.moth], [E.scroll, E.ember], [E.sentinel, E.scroll]][slot]!;
  return [[E.moth, E.moth, E.sentinel], [E.scroll, E.ember, E.ember], [E.sentinel, E.scroll, E.moth]][slot]!;
}

/** Map danger label for act-3 nodes (same shape as the earlier hints). */
export function actThreePressureHint(node: ExpeditionNode): string | null {
  if (node.kind !== "elite" && node.kind !== "battle") return null;
  const enemies = pickActThreeEncounter(node);
  if (enemies.includes(E.censer)) return "護持";
  if (enemies.includes(E.ritualist) || enemies.includes(E.ember)) return "燃星";
  if (enemies.includes(E.moth)) return "蝕影";
  return null;
}
