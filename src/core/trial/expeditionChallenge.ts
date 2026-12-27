import type { TrialBuild, TrialState } from "./run";

/**
 * Optional expedition challenge tiers. Level 0 is the normal expedition and is never stored on the run:
 * a state without `challenge` behaves exactly as it did before tiers existed.
 * Tiers only change the opening HP, visible enemy strength (the "氣勢" every intent preview already reads)
 * and camp healing. Enemy HP, map, rewards and every RNG stream are untouched.
 */
export type ExpeditionChallenge = 1 | 2 | 3;
export type ExpeditionChallengeLevel = 0 | ExpeditionChallenge;
export type ExpeditionFoeClass = "normal" | "elite" | "boss";

export interface ExpeditionChallengeConfig {
  readonly level: ExpeditionChallengeLevel;
  readonly label: string;
  readonly hint: string;
  readonly startHp: number;
  readonly maxHp: number;
  readonly campHeal: number;
  /** Strength added to every non-field enemy once, when its battle begins. */
  readonly strength: Readonly<Record<ExpeditionFoeClass, number>>;
}

export const EXPEDITION_MAX_HP = 62;
export const EXPEDITION_NORMAL_CAMP_HEAL = 15;

const CONFIGS: readonly ExpeditionChallengeConfig[] = [
  { level: 0, label: "常規", hint: "原本的遠征。", startHp: EXPEDITION_MAX_HP, maxHp: EXPEDITION_MAX_HP, campHeal: EXPEDITION_NORMAL_CAMP_HEAL, strength: { normal: 0, elite: 0, boss: 0 } },
  { level: 1, label: "挑戰一", hint: "起始氣血 56；精英與首領 +2 氣勢；營地回復 12。", startHp: 56, maxHp: EXPEDITION_MAX_HP, campHeal: 12, strength: { normal: 0, elite: 2, boss: 2 } },
  { level: 2, label: "挑戰二", hint: "起始氣血 50；一般敵人 +2、精英與首領 +3 氣勢；營地回復 8。", startHp: 50, maxHp: EXPEDITION_MAX_HP, campHeal: 8, strength: { normal: 2, elite: 3, boss: 3 } },
  { level: 3, label: "挑戰三", hint: "起始氣血 44；一般敵人 +3、精英與首領 +4 氣勢；營地回復 6。", startHp: 44, maxHp: EXPEDITION_MAX_HP, campHeal: 6, strength: { normal: 3, elite: 4, boss: 4 } },
];

/** Selectable challenge tiers (without normal), lowest first. */
export const EXPEDITION_CHALLENGE_TIERS: readonly ExpeditionChallengeConfig[] = CONFIGS.slice(1);
export const EXPEDITION_CHALLENGE_LEVELS: readonly ExpeditionChallengeLevel[] = [0, 1, 2, 3];
export const EXPEDITION_MAX_CHALLENGE = 3;

export function isExpeditionChallenge(v: unknown): v is ExpeditionChallenge {
  return v === 1 || v === 2 || v === 3;
}
export function isExpeditionChallengeLevel(v: unknown): v is ExpeditionChallengeLevel {
  return v === 0 || isExpeditionChallenge(v);
}

/** Config for a level; a missing or unknown level is normal. */
export function expeditionChallengeConfig(level?: unknown): ExpeditionChallengeConfig {
  return CONFIGS.find((c) => c.level === level) ?? CONFIGS[0]!;
}
export const expeditionChallengeLabel = (level?: unknown): string => expeditionChallengeConfig(level).label;
// Acts 2 and 3 (long/epic) share the softened tier rules.
export const expeditionCampHeal = (level?: unknown, act:1|2|3=1): number => {const c=expeditionChallengeConfig(level);return act>=2&&c.level>0?Math.min(EXPEDITION_NORMAL_CAMP_HEAL,c.campHeal+(c.level===3?4:3)):c.campHeal;};
export const expeditionChallengeStrength = (level: unknown, foe: ExpeditionFoeClass,act:1|2|3=1): number => {const c=expeditionChallengeConfig(level),base=c.strength[foe];return act>=2?Math.max(0,base-(c.level===3?2:1)):base;};

// ── Progression ────────────────────────────────────────────────────────────────
// Stored separately from run saves. `cleared` is the highest tier won per build:
// -1 = never won, 0 = won the normal expedition, 1..3 = won that challenge tier.

export const EXPEDITION_CHALLENGE_PROGRESS_KEY = "swordcard.expedition.challenge.v1";
export const EXPEDITION_CHALLENGE_PROGRESS_VERSION = 1;
export type ChallengeStorage = Pick<Storage, "getItem" | "setItem">;
export interface ChallengeProgress {
  readonly version: 1;
  readonly cleared: Readonly<Record<"blade"|"talisman", number>&{mechanist?:number;martial?:number}>;
}

export const emptyChallengeProgress = (): ChallengeProgress => ({ version: 1, cleared: { blade: -1, talisman: -1 } });

const isBuild = (v: unknown): v is TrialBuild => v === "blade" || v === "talisman" || v==="mechanist"||v==="martial";
const isCleared = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= -1 && v <= EXPEDITION_MAX_CHALLENGE;
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Anything unknown, old or malformed is treated as "nothing cleared yet". */
export function parseChallengeProgress(value: unknown): ChallengeProgress {
  if (!isRecord(value) || value.version !== EXPEDITION_CHALLENGE_PROGRESS_VERSION || !isRecord(value.cleared)) return emptyChallengeProgress();
  const { blade, talisman,mechanist,martial } = value.cleared;
  if (!isCleared(blade) || !isCleared(talisman)) return emptyChallengeProgress();
  return { version: 1, cleared: { blade, talisman,...(isCleared(mechanist)?{mechanist}:{}),...(isCleared(martial)?{martial}:{}) } };
}

export function loadChallengeProgress(storage: ChallengeStorage): ChallengeProgress {
  try {
    const raw = storage.getItem(EXPEDITION_CHALLENGE_PROGRESS_KEY);
    return raw === null ? emptyChallengeProgress() : parseChallengeProgress(JSON.parse(raw));
  } catch {
    return emptyChallengeProgress();
  }
}

export function saveChallengeProgress(storage: ChallengeStorage, progress: ChallengeProgress): boolean {
  try {
    storage.setItem(EXPEDITION_CHALLENGE_PROGRESS_KEY, JSON.stringify(parseChallengeProgress(progress)));
    return true;
  } catch {
    return false;
  }
}

/** Highest tier won with this build, or -1. */
export const clearedChallenge = (progress: ChallengeProgress, build: TrialBuild): number => parseChallengeProgress(progress).cleared[build]??-1;

/** Pure: only a finished, won expedition counts; short trials, losses and unfinished runs return the same progress object. */
export function recordChallengeResult(progress: ChallengeProgress, state: TrialState): ChallengeProgress {
  // Long and epic wins never record tier progress (the tiers are tuned on the 11-floor expedition).
  if(state.expedition?.length==="long"||state.expedition?.length==="epic")return progress;
  if (state.phase !== "won" || !state.expedition || !isBuild(state.build) || state.floor !== state.expedition.map.rows.length - 1 || state.hp <= 0 || state.battle) return progress;
  if (state.challenge !== undefined && !isExpeditionChallenge(state.challenge)) return progress;
  const level = state.challenge ?? 0;
  const current = clearedChallenge(progress, state.build);
  if (level !== current + 1) return progress;
  return { version: 1, cleared: { ...parseChallengeProgress(progress).cleared, [state.build]: level } };
}

/** Load, record and save a result; storage is only written when the progress actually grows. */
export function recordExpeditionWin(storage: ChallengeStorage, state: TrialState): ChallengeProgress {
  const before = loadChallengeProgress(storage);
  const after = recordChallengeResult(before, state);
  if (after !== before) saveChallengeProgress(storage, after);
  return after;
}

/** Highest tier the player may start with this build: min(3, cleared + 1); normal only until a first win. */
export const maxSelectableChallenge = (progress: ChallengeProgress, build: TrialBuild): ExpeditionChallengeLevel =>
  Math.max(0, Math.min(EXPEDITION_MAX_CHALLENGE, clearedChallenge(progress, build) + 1)) as ExpeditionChallengeLevel;
export const isChallengeUnlocked = (progress: ChallengeProgress, build: TrialBuild, level: unknown): level is ExpeditionChallengeLevel =>
  isExpeditionChallengeLevel(level) && level <= maxSelectableChallenge(progress, build);
export const unlockedChallengeLevels = (progress: ChallengeProgress, build: TrialBuild): ExpeditionChallengeLevel[] =>
  EXPEDITION_CHALLENGE_LEVELS.filter((l) => isChallengeUnlocked(progress, build, l));
