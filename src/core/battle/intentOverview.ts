// src/core/battle/intentOverview.ts
import type { BattleState, CharId, EnemyDef, EnemyState, Intent, IntentKind, MoveDef } from "../types";
import { ctl } from "./control";

/** 意圖總覽：只讀戰鬥狀態，照 executeIntent 的判定順序推演「現在攤開的意圖會怎樣」，不擲亂數、不算傷害。 */

/** ready 會照常出招；其餘依 executeIntent 的順序：被破勢取消 → 定身 → 昏睡 → 封印 */
export type IntentState = "ready" | "cancelled" | "stun" | "sleep" | "seal";
/** halved 破勢減半；retargeted 原定隊員昏迷、改打最左邊清醒的；confuse 每一擊有一半機率打到自己人（結果不確定） */
export type IntentTag = "halved" | "retargeted" | "confuse";

export interface IntentTarget {
  kind: "none" | "party" | "member";
  member?: CharId;
}

export interface EnemyIntentRow {
  uid: number;
  enemyName: string;
  moveId: string;
  moveName: string;
  kind: IntentKind;
  state: IntentState;
  /** 不會出招（state 不是 ready）的一律是 none */
  target: IntentTarget;
  /** 只有 attack／attack_all 照常出招時才有 */
  hitCount?: number;
  tags: IntentTag[];
  /** 全隊招式（buff／block 套用到每個活著的敵人）；UI 標「全隊」。一般招式沒有這個欄位 */
  team?: true;
}

const KINDS: ReadonlySet<string> = new Set<IntentKind>(["attack", "attack_all", "block", "buff", "debuff", "summon", "heal", "charge"]);
/** 與 enemy.ts 的 SEALABLE 相同（那邊沒有匯出）：封印中只能攻擊或防禦 */
const SEALABLE: ReadonlySet<IntentKind> = new Set<IntentKind>(["buff", "debuff", "summon", "heal"]);

type Battle = Pick<BattleState, "party" | "enemies">;

function intentState(enemy: EnemyState, intent: Intent, kind: IntentKind): IntentState {
  if (intent.cancelled) return "cancelled";
  if (ctl(enemy.status, "stun") > 0) return "stun";
  if (ctl(enemy.status, "sleep") > 0) return "sleep";
  if (ctl(enemy.status, "seal") > 0 && SEALABLE.has(kind)) return "seal";
  return "ready";
}

/** 同 enemy.ts 的 retarget：指定的隊員昏迷了就改打最左邊還清醒的 */
function memberTarget(battle: Battle, planned: number | null, tags: IntentTag[]): IntentTarget {
  // 與 aliveParty 一致：只依 downed 判定；預告不改動 battle。
  const firstAlive = battle.party.find((member) => !member.downed);
  if (!firstAlive) return { kind: "none" };
  const chosen = planned === null ? undefined : battle.party[planned];
  if (chosen && !chosen.downed) return { kind: "member", member: chosen.charId };
  if (planned !== null) tags.push("retargeted");
  return { kind: "member", member: firstAlive.charId };
}

export function buildEnemyIntentOverview(battle: Battle, defs: Readonly<Record<string, EnemyDef>>): EnemyIntentRow[] {
  const rows: EnemyIntentRow[] = [];
  for (const enemy of battle.enemies) {
    const def = defs[enemy.defId];
    const intent = enemy.intent;
    // 同 aliveEnemies：死掉的、場地都不行動；沒有意圖或資料對不上的也跳過
    if (!def || def.isField || enemy.dead || !intent) continue;
    const move: MoveDef | undefined = def.moves.find((m) => m.id === intent.moveId);
    if (!move || !KINDS.has(move.intent)) continue;

    const state = intentState(enemy, intent, move.intent);
    const row: EnemyIntentRow = {
      uid: enemy.uid,
      enemyName: def.name,
      moveId: move.id,
      moveName: move.name,
      kind: move.intent,
      state,
      target: { kind: "none" },
      tags: [],
      ...(move.team ? { team: true as const } : {}),
    };
    if (state === "ready") {
      if (intent.halved) row.tags.push("halved");
      switch (move.intent) {
        case "attack":
          row.target = memberTarget(battle, intent.target, row.tags);
          row.hitCount = move.hits ?? 1;
          if (ctl(enemy.status, "confuse") > 0) row.tags.push("confuse");
          break;
        case "attack_all":
          row.target = { kind: "party" };
          row.hitCount = move.hits ?? 1;
          break;
        case "debuff":
          if (move.apply?.to === "party") row.target = { kind: "party" };
          else if (move.apply) row.target = memberTarget(battle, intent.target, row.tags);
          break;
        default:
          break;
      }
    }
    rows.push(row);
  }
  return rows;
}
