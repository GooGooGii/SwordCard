import type { ContentDb } from "../types";
import type { TrialState } from "./run";
import { expeditionActThreeMap, expeditionActTwoMap } from "./expeditionMap";
import { forgeExpeditionCard } from "./expeditionForge";

// 長征（two-act long expedition). A long run is an ordinary v2/v2 expedition carrying `expedition.length:"long"`;
// the only act marker is `expedition.map.act` (absent = act 1, 2 = second map, 3 = epic third map). Act 1 plays exactly like the
// 11-floor expedition until its boss falls; then boss loot → this transition → a fresh 11-floor act-2 map.
// 史詩遠征（epic, 1.31, class set v3 only) plays exactly like a v3 long run up to the act-2 boss, which then pays loot
// and leads through a second transition into act 3 and a seeded final boss.

export type TrialLength = "standard" | "long" | "epic";
export const isTrialLengthOption = (x: unknown): x is TrialLength => x === "standard" || x === "long" || x === "epic";

/** Floors per act on an expedition map (rows 1–11; row 0 is the start). */
export const EXPEDITION_ACT_FLOORS = 11;
export const STANDARD_RELIC_CAP = 3;
/** Long runs keep earning relics from act-2 elites: three from act 1 would otherwise close the offer for the whole second act. */
export const LONG_RELIC_CAP = 5;
/** Epic runs add a third act of elites and an altar event; the class starter relic still sits on top (7 in total). */
export const EPIC_RELIC_CAP = 6;

export const isLongExpedition = (s: Pick<TrialState, "expedition">): boolean => s.expedition?.length === "long";
export const isEpicExpedition = (s: Pick<TrialState, "expedition">): boolean => s.expedition?.length === "epic";
/** Acts in this run: epic 3, long 2, everything else 1. */
export const expeditionActCount = (s: Pick<TrialState, "expedition">): 1 | 2 | 3 => (isEpicExpedition(s) ? 3 : isLongExpedition(s) ? 2 : 1);
export const trialAct = (s: Pick<TrialState, "expedition">): 1 | 2 | 3 => (s.expedition?.map.act === 3 ? 3 : s.expedition?.map.act === 2 ? 2 : 1);
export const trialRelicCap = (s: Pick<TrialState, "expedition">): number => s.expedition?.itemSet==="variety"?(isEpicExpedition(s)?12:isLongExpedition(s)?9:6):(isEpicExpedition(s) ? EPIC_RELIC_CAP : isLongExpedition(s) ? LONG_RELIC_CAP : STANDARD_RELIC_CAP)+(s.expedition?.classSet==="v3"?1:0);
/** Seed for every per-node random stream (rewards, v2 overlays, shop, battle, potions, relic offers). Act 1 and old runs: the run seed. */
export const trialStreamSeed = (s: Pick<TrialState, "seed" | "expedition">): number => (s.expedition?.map.act ? s.expedition.map.seed : s.seed);

// ── Act transition ────────────────────────────────────────────────────────────

/** Share of missing HP restored before the boon, by challenge tier 0–3. Partial on purpose: act 1 already has camps. */
export const ACT_TRANSITION_HEAL: readonly number[] = [0.5, 0.4, 0.3, 0.3];
export const ACT_VIGOR_MAX_HP = 6;
export type ActBoon = "vigor" | "forge" | "purge";
export type ActTransitionAction = { type: "act"; boon: "vigor" } | { type: "act"; boon: "forge" | "purge"; uid: number };

export interface ActBoonView {
  boon: ActBoon;
  label: string;
  detail: string;
  /** forge/purge need a card uid; these are the legal ones. Empty = the boon is unavailable. vigor: always []. */
  uids: number[];
  disabled: boolean;
}
export interface ActTransitionView {
  heal: number;
  hpAfterHeal: number;
  maxHp: number;
  boons: ActBoonView[];
}

const transitionHeal = (s: TrialState): number => Math.ceil((s.maxHp - s.hp) * (ACT_TRANSITION_HEAL[s.challenge ?? 0] ?? ACT_TRANSITION_HEAL[0]!));

function assertTransition(s: TrialState): void {
  if (s.phase !== "act") throw new Error("這個階段不能這樣做");
  if (trialAct(s) >= expeditionActCount(s)) throw new Error("只有長征第一幕結束時可以啟程");
}

/** What the transition screen shows. Pass the expedition db (`trialDb(base, true)`). */
export function describeActTransition(s: TrialState, db: ContentDb): ActTransitionView {
  assertTransition(s);
  const heal = transitionHeal(s), hpAfterHeal = s.hp + heal;
  const forgeable = s.deck.filter((c) => !c.upgraded && !!db.cards[c.defId]?.upgrade).map((c) => c.uid);
  const removable = s.deck.length > 1 ? s.deck.map((c) => c.uid) : [];
  return {
    heal, hpAfterHeal, maxHp: s.maxHp,
    boons: [
      { boon: "vigor", label: "壯氣", detail: `生命上限 +${ACT_VIGOR_MAX_HP}，並回復 ${ACT_VIGOR_MAX_HP} 生命。`, uids: [], disabled: false },
      { boon: "forge", label: "淬鋒", detail: "免費精修一張牌。", uids: forgeable, disabled: !forgeable.length },
      { boon: "purge", label: "洗心", detail: "免費移除一張牌。", uids: removable, disabled: !removable.length },
    ],
  };
}

/** Heal, apply exactly one boon, and swap in the next act's map (act 1 → 2, epic act 2 → 3). Potions, relics, gold and edge/ink carry all stay. */
export function applyActTransition(s: TrialState, db: ContentDb, action: ActTransitionAction): TrialState {
  assertTransition(s);
  const hp = s.hp + transitionHeal(s);
  let next: TrialState = { ...s, hp };
  if (action.boon === "vigor") next = { ...next, maxHp: s.maxHp + ACT_VIGOR_MAX_HP, hp: hp + ACT_VIGOR_MAX_HP };
  else if (action.boon === "forge") next = { ...next, deck: forgeExpeditionCard({ ...next, phase: "camp" }, db, action.uid) };
  else if (action.boon === "purge") {
    if (!s.deck.some((c) => c.uid === action.uid) || s.deck.length <= 1) throw new Error("無法移除這張牌");
    next = { ...next, deck: s.deck.filter((c) => c.uid !== action.uid) };
  } else throw new Error("不支援的啟程選項");
  const third = trialAct(s) === 2;
  return {
    ...next, phase: "route", floor: 0, track: "normal", battle: null, loot: null, shop: null, rewards: [], events: [],
    note: third ? "第三幕：蝕月觀星台" : "第二幕：黑水鎮・陰山",
    expedition: { ...s.expedition!, map: third ? expeditionActThreeMap(s.seed) : expeditionActTwoMap(s.seed), path: [] },
  };
}
