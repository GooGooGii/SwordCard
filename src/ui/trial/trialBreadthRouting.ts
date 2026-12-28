import type { ContentDb } from "../../core/types";
import {
  clearExpeditionCheckpoint,
  clearExpeditionV4Checkpoint,
  clearExpeditionV5BreadthCheckpoint,
  clearExpeditionV5Checkpoint,
  clearExpeditionV6BreadthCheckpoint,
  clearExpeditionV6Checkpoint,
  clearExpeditionV7BreadthCheckpoint,
  clearExpeditionV7Checkpoint,
  loadExpeditionCheckpoint,
  loadExpeditionV4Checkpoint,
  loadExpeditionV5BreadthCheckpoint,
  loadExpeditionV5Checkpoint,
  loadExpeditionV6BreadthCheckpoint,
  loadExpeditionV6Checkpoint,
  loadExpeditionV7BreadthCheckpoint,
  loadExpeditionV7Checkpoint,
  persistExpeditionSnapshot,
  persistExpeditionV4Snapshot,
  persistExpeditionV5BreadthSnapshot,
  persistExpeditionV5Snapshot,
  persistExpeditionV6BreadthSnapshot,
  persistExpeditionV6Snapshot,
  persistExpeditionV7BreadthSnapshot,
  persistExpeditionV7Snapshot,
  type CheckpointStorage,
  type ExpeditionBreadthPool,
  type LoadedExpeditionCheckpoint,
} from "../../core/trial/expeditionCheckpoint";
import type { ExpeditionChallengeLevel } from "../../core/trial/expeditionChallenge";
import { ALL_TRIAL_POTIONS } from "../../core/trial/expeditionPotions";
import { createTrial, TRIAL_RELIC, type TrialBuild, type TrialLength, type TrialRelic, type TrialState } from "../../core/trial/run";

export type PoolMode = "v3" | "v4" | "v5" | "v6" | "v7";
export type ExpeditionSlot =
  | "v3"
  | "v4"
  | "v5"
  | "v6"
  | "v7"
  | "v5:breadth"
  | "v6:breadth"
  | "v7:breadth";

export const ALL_EXPEDITION_SLOTS: readonly ExpeditionSlot[] = [
  "v3",
  "v4",
  "v5",
  "v6",
  "v7",
  "v5:breadth",
  "v6:breadth",
  "v7:breadth",
];

export type ExpeditionResumeMap = Record<ExpeditionSlot, LoadedExpeditionCheckpoint | null>;

export type ProgressScope =
  | "legacy"
  | "class-v3"
  | "pool-v4"
  | "pool-v5"
  | "pool-v6"
  | "pool-v7"
  | "pool-v5-breadth"
  | "pool-v6-breadth"
  | "pool-v7-breadth";

const PROGRESS_SUFFIX: Readonly<Record<ProgressScope, string>> = {
  legacy: "",
  "class-v3": ".class-v3",
  "pool-v4": ".pool-v4",
  "pool-v5": ".pool-v5",
  "pool-v6": ".pool-v6",
  "pool-v7": ".pool-v7",
  "pool-v5-breadth": ".pool-v5.breadth",
  "pool-v6-breadth": ".pool-v6.breadth",
  "pool-v7-breadth": ".pool-v7.breadth",
};

export function isBreadthEligiblePool(pool: PoolMode): pool is ExpeditionBreadthPool {
  return pool === "v5" || pool === "v6" || pool === "v7";
}

export function slotForSelection(pool: PoolMode, breadthOptIn: boolean): ExpeditionSlot {
  if (breadthOptIn && isBreadthEligiblePool(pool)) {
    return `${pool}:breadth`;
  }
  return pool;
}

export function poolOfSlot(slot: ExpeditionSlot): PoolMode {
  return slot.replace(":breadth", "") as PoolMode;
}

export function isBreadthSlot(slot: ExpeditionSlot): boolean {
  return slot.endsWith(":breadth");
}

export function slotOfState(state: TrialState): ExpeditionSlot | null {
  const exp = state.expedition;
  if (!exp) return null;
  const pool = exp.poolSet;
  if (exp.eventBreadthSet === "breadth") {
    if (pool === "v5" || pool === "v6" || pool === "v7") return `${pool}:breadth`;
    return null;
  }
  if (pool === "v7" || pool === "v6" || pool === "v5" || pool === "v4") return pool;
  return "v3";
}

export function slotLabel(slot: ExpeditionSlot): string {
  switch (slot) {
    case "v7:breadth":
      return "武僧廣度遠征";
    case "v6:breadth":
      return "機關廣度遠征";
    case "v5:breadth":
      return "手選廣度遠征";
    case "v7":
      return "武僧遠征";
    case "v6":
      return "機關遠征";
    case "v5":
      return "手選遠征";
    case "v4":
      return "流派遠征";
    case "v3":
      return "遠征";
  }
}

export function loadExpeditionSlot(
  db: ContentDb,
  storage: CheckpointStorage,
  slot: ExpeditionSlot,
): LoadedExpeditionCheckpoint | null {
  switch (slot) {
    case "v3":
      return loadExpeditionCheckpoint(db, storage);
    case "v4":
      return loadExpeditionV4Checkpoint(db, storage);
    case "v5":
      return loadExpeditionV5Checkpoint(db, storage);
    case "v6":
      return loadExpeditionV6Checkpoint(db, storage);
    case "v7":
      return loadExpeditionV7Checkpoint(db, storage);
    case "v5:breadth":
      return loadExpeditionV5BreadthCheckpoint(db, storage);
    case "v6:breadth":
      return loadExpeditionV6BreadthCheckpoint(db, storage);
    case "v7:breadth":
      return loadExpeditionV7BreadthCheckpoint(db, storage);
  }
}

export function loadAllExpeditionCheckpoints(
  db: ContentDb,
  storage: CheckpointStorage,
): ExpeditionResumeMap {
  return {
    v3: loadExpeditionCheckpoint(db, storage),
    v4: loadExpeditionV4Checkpoint(db, storage),
    v5: loadExpeditionV5Checkpoint(db, storage),
    v6: loadExpeditionV6Checkpoint(db, storage),
    v7: loadExpeditionV7Checkpoint(db, storage),
    "v5:breadth": loadExpeditionV5BreadthCheckpoint(db, storage),
    "v6:breadth": loadExpeditionV6BreadthCheckpoint(db, storage),
    "v7:breadth": loadExpeditionV7BreadthCheckpoint(db, storage),
  };
}

/** Route snapshot persistence strictly by state.expedition.eventBreadthSet and poolSet; fail closed on invalid breadth state. */
export function persistExpeditionForState(
  db: ContentDb,
  storage: CheckpointStorage,
  state: TrialState,
): boolean {
  const exp = state.expedition;
  if (!exp) return false;
  if (exp.eventBreadthSet === "breadth") {
    if (exp.poolSet === "v5") return persistExpeditionV5BreadthSnapshot(db, storage, state);
    if (exp.poolSet === "v6") return persistExpeditionV6BreadthSnapshot(db, storage, state);
    if (exp.poolSet === "v7") return persistExpeditionV7BreadthSnapshot(db, storage, state);
    return false;
  }
  if (exp.poolSet === "v7") return persistExpeditionV7Snapshot(db, storage, state);
  if (exp.poolSet === "v6") return persistExpeditionV6Snapshot(db, storage, state);
  if (exp.poolSet === "v5") return persistExpeditionV5Snapshot(db, storage, state);
  if (exp.poolSet === "v4") return persistExpeditionV4Snapshot(db, storage, state);
  return persistExpeditionSnapshot(db, storage, state);
}

/** Route checkpoint clearing strictly by state.expedition.eventBreadthSet and poolSet; never clears a legacy slot for a breadth state. */
export function clearExpeditionForState(storage: CheckpointStorage, state: TrialState): boolean {
  const exp = state.expedition;
  if (!exp) return false;
  if (exp.eventBreadthSet === "breadth") {
    if (exp.poolSet === "v5") return clearExpeditionV5BreadthCheckpoint(storage);
    if (exp.poolSet === "v6") return clearExpeditionV6BreadthCheckpoint(storage);
    if (exp.poolSet === "v7") return clearExpeditionV7BreadthCheckpoint(storage);
    return false;
  }
  if (exp.poolSet === "v7") return clearExpeditionV7Checkpoint(storage);
  if (exp.poolSet === "v6") return clearExpeditionV6Checkpoint(storage);
  if (exp.poolSet === "v5") return clearExpeditionV5Checkpoint(storage);
  if (exp.poolSet === "v4") return clearExpeditionV4Checkpoint(storage);
  return clearExpeditionCheckpoint(storage);
}

export function progressScopeForSetup(
  classSetup: boolean,
  pool: PoolMode,
  breadthOptIn: boolean,
): ProgressScope {
  if (!classSetup) return "legacy";
  if (breadthOptIn && isBreadthEligiblePool(pool)) {
    return `pool-${pool}-breadth`;
  }
  if (pool === "v3") return "class-v3";
  return `pool-${pool}`;
}

export function progressScopeForState(state: TrialState): ProgressScope | null {
  const exp = state.expedition;
  if (!exp) return null;
  if (exp.eventBreadthSet === "breadth") {
    if (exp.poolSet === "v5") return "pool-v5-breadth";
    if (exp.poolSet === "v6") return "pool-v6-breadth";
    if (exp.poolSet === "v7") return "pool-v7-breadth";
    return null;
  }
  if (exp.poolSet === "v7") return "pool-v7";
  if (exp.poolSet === "v6") return "pool-v6";
  if (exp.poolSet === "v5") return "pool-v5";
  if (exp.poolSet === "v4") return "pool-v4";
  return exp.classSet === "v3" ? "class-v3" : "legacy";
}

export function scopedProgressStorage(
  base: CheckpointStorage,
  scope: ProgressScope,
): CheckpointStorage {
  const suffix = PROGRESS_SUFFIX[scope];
  if (!suffix) return base;
  return {
    getItem: (key) => base.getItem(key + suffix),
    setItem: (key, value) => base.setItem(key + suffix, value),
    removeItem: (key) => base.removeItem(key + suffix),
  };
}

export interface TrialLaunchSetup {
  readonly seed: number;
  readonly build: TrialBuild;
  readonly mode: "short" | "expedition";
  readonly length: TrialLength;
  readonly tier: ExpeditionChallengeLevel;
  readonly classSetup: boolean;
  readonly poolSetup: PoolMode;
  readonly breadthSetup: boolean;
}

export function createTrialFromSetup(db: ContentDb, setup: TrialLaunchSetup): TrialState {
  const isExp = setup.mode === "expedition";
  const selectedPool: PoolMode = isExp && setup.classSetup ? setup.poolSetup : "v3";
  const v5 = selectedPool === "v5";
  const v6 = selectedPool === "v6";
  const v7 = selectedPool === "v7";
  const v4 = selectedPool === "v4";
  const isExpandedPool = v5 || v6 || v7;
  const breadthOptIn = isExp && setup.classSetup && isExpandedPool && setup.breadthSetup;
  return createTrial(
    db,
    setup.seed,
    setup.build,
    setup.mode,
    isExp ? setup.tier : 0,
    isExp ? "v2" : "v1",
    isExp ? "v2" : "v1",
    isExp ? setup.length : "standard",
    isExp && setup.classSetup ? "v3" : undefined,
    v7 ? "v7" : v6 ? "v6" : v5 ? "v5" : v4 ? "v4" : undefined,
    isExpandedPool ? "choice" : undefined,
    isExpandedPool ? "variety" : undefined,
    isExpandedPool ? "variety" : undefined,
    isExpandedPool ? "expanded" : undefined,
    breadthOptIn ? "breadth" : undefined,
  );
}

/** Resolve raw relic or potion ids in core event outcome notes into display names for the route banner. */
export function formatEventOutcomeNote(note: string, db: ContentDb): string {
  if (!note) return note;
  let formatted = note.replace(/法寶「([^」]+)」/g, (full, rawId: string) => {
    const relic = Object.prototype.hasOwnProperty.call(TRIAL_RELIC, rawId)
      ? TRIAL_RELIC[rawId as TrialRelic]
      : undefined;
    return relic ? `法寶「${relic.name}」` : full;
  });
  formatted = formatted.replace(/得到藥品\s+([a-z0-9_]+)/g, (full, rawId: string) => {
    const potion = db.potions?.[rawId] ?? (ALL_TRIAL_POTIONS as Record<string, { name: string } | undefined>)[rawId];
    return potion ? `得到藥品「${potion.name}」` : full;
  });
  return formatted;
}
