import { createTrial, trialAction, trialDb, type TrialAction, type TrialState, type TrialBuild } from "./run";
import type { ContentDb } from "../types";
import { parseExpeditionSnapshot } from "./expeditionSnapshot";
import { expeditionMap } from "./expeditionMap";
import { isPoolV4 } from "./expeditionPoolV4";

export const EXPEDITION_CHECKPOINT_KEY = "swordcard.expedition.checkpoint.v1";
/** 1.32 opt-in v4 pool runs live under their own key, so builds without v4 never read (or overwrite) them. */
export const EXPEDITION_V4_CHECKPOINT_KEY = "swordcard.expedition.v4pool.v1";
export const EXPEDITION_V5_CHECKPOINT_KEY = "swordcard.expedition.v5pool.v1";
export const EXPEDITION_V7_CHECKPOINT_KEY = "swordcard.expedition.v7pool.v1";
export const EXPEDITION_V6_CHECKPOINT_KEY = "swordcard.expedition.v6pool.v1";
export const EXPEDITION_CHECKPOINT_VERSION = 1;
export const MAX_CHECKPOINT_ACTIONS = 1024;
export const MAX_CHECKPOINT_CHARS = 100000;
const MAX_CARD_ID_CHARS = 64;
const NODE_PATTERN = /^\d{1,2}:[0-2]$/;

export type CheckpointStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export interface ExpeditionCheckpoint {
  readonly version: 1;
  readonly seed: number;
  readonly build: TrialBuild;
  readonly actions: readonly TrialAction[];
}

export interface LoadedExpeditionCheckpoint {
  readonly checkpoint: ExpeditionCheckpoint | null;
  readonly state: TrialState;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function hasExactKeys(r: Record<string, unknown>, keys: readonly string[]): boolean {
  const own = Object.keys(r);
  return own.length === keys.length && keys.every((k) => Object.prototype.hasOwnProperty.call(r, k));
}

function isUint32(v: unknown): v is number {
  return typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 0xffffffff;
}

function isUid(v: unknown): v is number {
  return typeof v === "number" && Number.isSafeInteger(v) && v > 0;
}

function isTarget(v: unknown): v is number | null {
  return v === null || (typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 9);
}

function isCardId(v: unknown): v is string {
  return typeof v === "string" && v.length > 0 && v.length <= MAX_CARD_ID_CHARS;
}

function isBuild(v: unknown): v is TrialBuild {
  return v === "blade" || v === "talisman";
}

function parseAction(value: unknown): TrialAction | null {
  if (!isRecord(value)) return null;
  const type = value.type;
  switch (type) {
    case "play": {
      if (!hasExactKeys(value, ["type", "uid", "target"])) return null;
      const { uid, target } = value;
      if (!isUid(uid) || !isTarget(target)) return null;
      return { type: "play", uid, target };
    }
    case "endTurn":
      return hasExactKeys(value, ["type"]) ? { type: "endTurn" } : null;
    case "reward": {
      if (!hasExactKeys(value, ["type", "card"])) return null;
      const { card } = value;
      if (card === null) return { type: "reward", card: null };
      return isCardId(card) ? { type: "reward", card } : null;
    }
    case "camp": {
      if (!hasExactKeys(value, ["type", "choice"])) return null;
      const { choice } = value;
      if (choice === "rest") return { type: "camp", choice: "rest" };
      if (choice === "remove") return { type: "camp", choice: "remove" };
      return null;
    }
    case "relic": {
      if (!hasExactKeys(value, ["type", "relic"])) return null;
      const { relic } = value;
      if (relic === "sword") return { type: "relic", relic: "sword" };
      if (relic === "guard") return { type: "relic", relic: "guard" };
      if (relic === "qi") return { type: "relic", relic: "qi" };
      return null;
    }
    case "loot": {
      if (!hasExactKeys(value, ["type", "choice"])) return null;
      const { choice } = value;
      if (choice === "coins") return { type: "loot", choice: "coins" };
      if (choice === "cards") return { type: "loot", choice: "cards" };
      if (choice === "relic") return { type: "loot", choice: "relic" };
      if (choice === "continue") return { type: "loot", choice: "continue" };
      return null;
    }
    case "travel": {
      if (!hasExactKeys(value, ["type", "node"])) return null;
      const { node } = value;
      return typeof node === "string" && NODE_PATTERN.test(node) ? { type: "travel", node } : null;
    }
    case "event": {
      if (!hasExactKeys(value, ["type", "choice"])) return null;
      const { choice } = value;
      if (choice === "pass") return { type: "event", choice: "pass" };
      if (choice === "risk" || choice === "aid") return { type: "event", choice };
      return null;
    }
    case "shop": {
      const choice = value.choice;
      if (choice === "buy") {
        if (!hasExactKeys(value, ["type", "choice", "card"])) return null;
        const { card } = value;
        return isCardId(card) ? { type: "shop", choice: "buy", card } : null;
      }
      if (choice === "remove") {
        if (!hasExactKeys(value, ["type", "choice", "uid"])) return null;
        const { uid } = value;
        return isUid(uid) ? { type: "shop", choice: "remove", uid } : null;
      }
      if (choice === "leave") {
        return hasExactKeys(value, ["type", "choice"]) ? { type: "shop", choice: "leave" } : null;
      }
      return null;
    }
    default:
      // Includes "route": route actions are not valid in an expedition.
      return null;
  }
}

function parseActions(value: unknown): readonly TrialAction[] | null {
  if (!Array.isArray(value) || value.length > MAX_CHECKPOINT_ACTIONS) return null;
  const out: TrialAction[] = [];
  for (const item of value as readonly unknown[]) {
    const action = parseAction(item);
    if (action === null) return null;
    out.push(action);
  }
  return out;
}

function parseCheckpoint(value: unknown): ExpeditionCheckpoint | null {
  if (!isRecord(value) || !hasExactKeys(value, ["version", "seed", "build", "actions"])) return null;
  const { version, seed, build, actions } = value;
  if (version !== EXPEDITION_CHECKPOINT_VERSION || !isUint32(seed) || !isBuild(build)) return null;
  const parsed = parseActions(actions);
  if (parsed === null) return null;
  return { version: 1, seed, build, actions: parsed };
}

function isTerminal(state: TrialState): boolean { return state.phase === "won" || state.phase === "lost"; }

export function makeCheckpoint(seed: number, build: TrialBuild): ExpeditionCheckpoint {
  return { version: 1, seed, build, actions: [] };
}

export function appendCheckpoint(checkpoint: ExpeditionCheckpoint, action: TrialAction): ExpeditionCheckpoint {
  return {
    version: 1,
    seed: checkpoint.seed,
    build: checkpoint.build,
    actions: [...checkpoint.actions, action],
  };
}

function replay(db: ContentDb, checkpoint: ExpeditionCheckpoint): TrialState | null {
  try {
    let state = createTrial(db, checkpoint.seed, checkpoint.build, "expedition");
    // V1 journals predate the optional mid-run elite. Do not change their encounters.
    state={...state,expedition:{map:expeditionMap(checkpoint.seed,false),path:[]}};
    if (isTerminal(state)) return null;
    for (const action of checkpoint.actions) {
      state = trialAction(db, state, action);
      if (isTerminal(state)) return null;
    }
    return state;
  } catch {
    return null;
  }
}

export function loadExpeditionCheckpoint(
  db: ContentDb,
  storage: CheckpointStorage,
): LoadedExpeditionCheckpoint | null {
  let raw: string | null;
  try {
    raw = storage.getItem(EXPEDITION_CHECKPOINT_KEY);
  } catch {
    return null;
  }
  if (raw === null || raw.length > MAX_CHECKPOINT_CHARS) return null;
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return null;
  }
  if(isRecord(json)&&json.version===2){
    const state=parseExpeditionSnapshot(json.state,trialDb(db,true));
    // A v4 run never belongs under the legacy key.
    return state&&!isTerminal(state)&&!isPoolV4(state)?{checkpoint:null,state}:null;
  }
  const checkpoint = parseCheckpoint(json);
  if (checkpoint === null) return null;
  const state = replay(db, checkpoint);
  if (state === null) return null;
  return { checkpoint, state };
}

/** Store the settled engine state, not a history that would re-run under new balance. */
export function persistExpeditionSnapshot(db:ContentDb,storage:CheckpointStorage,state:TrialState):boolean {
  if(isPoolV4(state))return false;
  return writeSnapshot(db,storage,state,EXPEDITION_CHECKPOINT_KEY);
}

/** v4 pool runs only (explicit opt-in): same settled-snapshot format under EXPEDITION_V4_CHECKPOINT_KEY. */
export function persistExpeditionV4Snapshot(db:ContentDb,storage:CheckpointStorage,state:TrialState):boolean {
  return state.expedition?.poolSet==="v4"&&writeSnapshot(db,storage,state,EXPEDITION_V4_CHECKPOINT_KEY);
}

export function loadExpeditionV4Checkpoint(db:ContentDb,storage:CheckpointStorage):LoadedExpeditionCheckpoint|null {
  try {
    const raw=storage.getItem(EXPEDITION_V4_CHECKPOINT_KEY);
    if(raw===null||raw.length>MAX_CHECKPOINT_CHARS)return null;
    const json:unknown=JSON.parse(raw);
    if(!isRecord(json)||json.version!==2)return null;
    const state=parseExpeditionSnapshot(json.state,trialDb(db,true));
    return state&&!isTerminal(state)&&state.expedition?.poolSet==="v4"?{checkpoint:null,state}:null;
  }catch{return null;}
}

export function clearExpeditionV4Checkpoint(storage:CheckpointStorage):boolean {
  try { storage.removeItem(EXPEDITION_V4_CHECKPOINT_KEY); return true; } catch { return false; }
}

export function persistExpeditionV5Snapshot(db:ContentDb,storage:CheckpointStorage,state:TrialState):boolean {
  return state.expedition?.poolSet==="v5"&&state.expedition.eventBreadthSet!=="breadth"&&writeSnapshot(db,storage,state,EXPEDITION_V5_CHECKPOINT_KEY);
}
export function loadExpeditionV5Checkpoint(db:ContentDb,storage:CheckpointStorage):LoadedExpeditionCheckpoint|null {
  try{const raw=storage.getItem(EXPEDITION_V5_CHECKPOINT_KEY);if(raw===null||raw.length>MAX_CHECKPOINT_CHARS)return null;const json:unknown=JSON.parse(raw);if(!isRecord(json)||json.version!==2)return null;const state=parseExpeditionSnapshot(json.state,trialDb(db,true));return state&&!isTerminal(state)&&state.expedition?.poolSet==="v5"&&state.expedition.eventBreadthSet!=="breadth"?{checkpoint:null,state}:null;}catch{return null;}
}
export function clearExpeditionV5Checkpoint(storage:CheckpointStorage):boolean {
  try{storage.removeItem(EXPEDITION_V5_CHECKPOINT_KEY);return true;}catch{return false;}
}
export function persistExpeditionV6Snapshot(db:ContentDb,storage:CheckpointStorage,state:TrialState):boolean {
  return state.expedition?.poolSet==="v6"&&state.expedition.eventBreadthSet!=="breadth"&&writeSnapshot(db,storage,state,EXPEDITION_V6_CHECKPOINT_KEY);
}
export function loadExpeditionV6Checkpoint(db:ContentDb,storage:CheckpointStorage):LoadedExpeditionCheckpoint|null {
  try{const raw=storage.getItem(EXPEDITION_V6_CHECKPOINT_KEY);if(raw===null||raw.length>MAX_CHECKPOINT_CHARS)return null;const json:unknown=JSON.parse(raw);if(!isRecord(json)||json.version!==2)return null;const state=parseExpeditionSnapshot(json.state,trialDb(db,true));return state&&!isTerminal(state)&&state.expedition?.poolSet==="v6"&&state.expedition.eventBreadthSet!=="breadth"?{checkpoint:null,state}:null;}catch{return null;}
}
export function clearExpeditionV6Checkpoint(storage:CheckpointStorage):boolean {
  try{storage.removeItem(EXPEDITION_V6_CHECKPOINT_KEY);return true;}catch{return false;}
}
export function persistExpeditionV7Snapshot(db:ContentDb,storage:CheckpointStorage,state:TrialState):boolean {return state.expedition?.poolSet==="v7"&&state.expedition.eventBreadthSet!=="breadth"&&writeSnapshot(db,storage,state,EXPEDITION_V7_CHECKPOINT_KEY);}
export function loadExpeditionV7Checkpoint(db:ContentDb,storage:CheckpointStorage):LoadedExpeditionCheckpoint|null {try{const raw=storage.getItem(EXPEDITION_V7_CHECKPOINT_KEY);if(raw===null||raw.length>MAX_CHECKPOINT_CHARS)return null;const json:unknown=JSON.parse(raw);if(!isRecord(json)||json.version!==2)return null;const state=parseExpeditionSnapshot(json.state,trialDb(db,true));return state&&!isTerminal(state)&&state.expedition?.poolSet==="v7"&&state.expedition.eventBreadthSet!=="breadth"?{checkpoint:null,state}:null;}catch{return null;}}
export function clearExpeditionV7Checkpoint(storage:CheckpointStorage):boolean {try{storage.removeItem(EXPEDITION_V7_CHECKPOINT_KEY);return true;}catch{return false;}}

/** 1.41 event-breadth runs: one isolated key per pool. Legacy persist/load/clear never touch these keys. */
export type ExpeditionBreadthPool="v5"|"v6"|"v7";
export const EXPEDITION_V5_BREADTH_CHECKPOINT_KEY="swordcard.expedition.v5pool.breadth.v1";
export const EXPEDITION_V6_BREADTH_CHECKPOINT_KEY="swordcard.expedition.v6pool.breadth.v1";
export const EXPEDITION_V7_BREADTH_CHECKPOINT_KEY="swordcard.expedition.v7pool.breadth.v1";
const BREADTH_KEYS:Readonly<Record<ExpeditionBreadthPool,string>>={
  v5:EXPEDITION_V5_BREADTH_CHECKPOINT_KEY,
  v6:EXPEDITION_V6_BREADTH_CHECKPOINT_KEY,
  v7:EXPEDITION_V7_BREADTH_CHECKPOINT_KEY,
};
const isBreadthState=(state:TrialState,pool:ExpeditionBreadthPool):boolean=>
  state.expedition?.poolSet===pool&&state.expedition.eventBreadthSet==="breadth";

export function persistExpeditionBreadthSnapshot(db:ContentDb,storage:CheckpointStorage,state:TrialState,pool:ExpeditionBreadthPool):boolean {
  return Object.hasOwn(BREADTH_KEYS,pool)&&isBreadthState(state,pool)&&writeSnapshot(db,storage,state,BREADTH_KEYS[pool]);
}
export function loadExpeditionBreadthCheckpoint(db:ContentDb,storage:CheckpointStorage,pool:ExpeditionBreadthPool):LoadedExpeditionCheckpoint|null {
  const key=Object.hasOwn(BREADTH_KEYS,pool)?BREADTH_KEYS[pool]:undefined;
  if(key===undefined)return null;
  try{
    const raw=storage.getItem(key);
    if(raw===null||raw.length>MAX_CHECKPOINT_CHARS)return null;
    const json:unknown=JSON.parse(raw);
    if(!isRecord(json)||json.version!==2)return null;
    const state=parseExpeditionSnapshot(json.state,trialDb(db,true));
    return state&&!isTerminal(state)&&isBreadthState(state,pool)?{checkpoint:null,state}:null;
  }catch{return null;}
}
export function clearExpeditionBreadthCheckpoint(storage:CheckpointStorage,pool:ExpeditionBreadthPool):boolean {
  const key=Object.hasOwn(BREADTH_KEYS,pool)?BREADTH_KEYS[pool]:undefined;
  if(key===undefined)return false;
  try{storage.removeItem(key);return true;}catch{return false;}
}
export const persistExpeditionV5BreadthSnapshot=(db:ContentDb,storage:CheckpointStorage,state:TrialState):boolean=>persistExpeditionBreadthSnapshot(db,storage,state,"v5");
export const loadExpeditionV5BreadthCheckpoint=(db:ContentDb,storage:CheckpointStorage):LoadedExpeditionCheckpoint|null=>loadExpeditionBreadthCheckpoint(db,storage,"v5");
export const clearExpeditionV5BreadthCheckpoint=(storage:CheckpointStorage):boolean=>clearExpeditionBreadthCheckpoint(storage,"v5");
export const persistExpeditionV6BreadthSnapshot=(db:ContentDb,storage:CheckpointStorage,state:TrialState):boolean=>persistExpeditionBreadthSnapshot(db,storage,state,"v6");
export const loadExpeditionV6BreadthCheckpoint=(db:ContentDb,storage:CheckpointStorage):LoadedExpeditionCheckpoint|null=>loadExpeditionBreadthCheckpoint(db,storage,"v6");
export const clearExpeditionV6BreadthCheckpoint=(storage:CheckpointStorage):boolean=>clearExpeditionBreadthCheckpoint(storage,"v6");
export const persistExpeditionV7BreadthSnapshot=(db:ContentDb,storage:CheckpointStorage,state:TrialState):boolean=>persistExpeditionBreadthSnapshot(db,storage,state,"v7");
export const loadExpeditionV7BreadthCheckpoint=(db:ContentDb,storage:CheckpointStorage):LoadedExpeditionCheckpoint|null=>loadExpeditionBreadthCheckpoint(db,storage,"v7");
export const clearExpeditionV7BreadthCheckpoint=(storage:CheckpointStorage):boolean=>clearExpeditionBreadthCheckpoint(storage,"v7");

function writeSnapshot(db:ContentDb,storage:CheckpointStorage,state:TrialState,key:string):boolean {
  try {
    const snapshot={...state,events:[]};
    if(!isTerminal(state)&&!parseExpeditionSnapshot(snapshot,trialDb(db,true)))return false;
    const value=JSON.stringify({version:2,state:snapshot});
    if(value.length>MAX_CHECKPOINT_CHARS)return false;
    storage.setItem(key,value);
    return true;
  }catch{return false;}
}

export function persistExpeditionCheckpoint(
  storage: CheckpointStorage,
  checkpoint: ExpeditionCheckpoint,
): boolean {
  try {
    // Re-validate through a JSON round trip so only well-formed data is ever written.
    const serialized = JSON.stringify(checkpoint);
    if (serialized.length > MAX_CHECKPOINT_CHARS) return false;
    if (parseCheckpoint(JSON.parse(serialized)) === null) return false;
    storage.setItem(EXPEDITION_CHECKPOINT_KEY, serialized);
    return true;
  } catch {
    return false;
  }
}

export function clearExpeditionCheckpoint(storage: CheckpointStorage): boolean {
  try {
    storage.removeItem(EXPEDITION_CHECKPOINT_KEY);
    return true;
  } catch {
    return false;
  }
}
