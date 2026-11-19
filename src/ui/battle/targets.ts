import { actorFor, canPlay, effectiveCard, previewCard } from "../../core/battle";
import type { BattleState, CardDef, ContentDb } from "../../core/types";

export type TargetRef = { side: "enemy" | "party"; index: number };

export interface TargetBox {
  target: TargetRef;
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/**
 * 合法目標只有一個時回傳它（只剩一隻敵人、單人隊伍…），否則 null：要玩家自己選。
 * 同一張牌再點一次、或往上拖沒拖到目標時，用它直接出牌（FEEL-003）。
 * 頭目＋可攻擊的場地這種兩個目標的情況仍要選。
 */
export function soleTarget(db: ContentDb, battle: BattleState, uid: number, kind: "enemy" | "party" | null): number | null {
  if (!kind) return null;
  const count = kind === "enemy" ? battle.enemies.length : battle.party.length;
  const legal: number[] = [];
  for (let i = 0; i < count; i++) if (!canPlay(db, battle, uid, i)) legal.push(i);
  return legal.length === 1 ? legal[0]! : null;
}

/** 手上是否還有任何一張可合法打出的牌（FEEL-004 #28：結束回合提醒） */
export function hasPlayableCard(db: ContentDb, battle: BattleState): boolean {
  if (battle.outcome !== "ongoing") return false;
  for (const card of battle.hand) {
    const def = effectiveCard(db, battle, card);
    if (def.target === "enemy") {
      if (battle.enemies.some((_, i) => !canPlay(db, battle, card.uid, i))) return true;
    } else if (def.target === "ally") {
      if (battle.party.some((_, i) => !canPlay(db, battle, card.uid, i))) return true;
    } else if (!canPlay(db, battle, card.uid, null)) {
      return true;
    }
  }
  return false;
}

/**
 * 最近合法目標吸附（FEEL-003 #10）：
 * 若座標落在目標框內，或距最近的目標框邊緣 <= radius（預設 44px），回傳該目標。
 */
export function snapToTarget(
  x: number,
  y: number,
  boxes: TargetBox[],
  kind: "enemy" | "party" | null,
  radius = 44,
): TargetRef | null {
  let best: TargetRef | null = null;
  let bestDist = radius + 0.001;
  for (const b of boxes) {
    if (kind && b.target.side !== kind) continue;
    const dx = x < b.left ? b.left - x : x > b.right ? x - b.right : 0;
    const dy = y < b.top ? b.top - y : y > b.bottom ? y - b.bottom : 0;
    const dist = Math.hypot(dx, dy);
    if (dist < bestDist) {
      bestDist = dist;
      best = b.target;
    }
  }
  return best;
}

export interface EnemyOutcomePreview {
  totalDamage: number;
  hpLoss: number;
  kill: boolean;
  effective: "strong" | "weak" | "normal";
}

/** 預測這張牌對指定敵人造成的總傷害與是否可擊殺（FEEL-004 #17） */
export function previewOutcomeOnEnemy(
  db: ContentDb,
  battle: BattleState,
  def: CardDef,
  enemyIndex: number,
  shownHp: number,
  shownBlock: number,
): EnemyOutcomePreview | null {
  const enemy = battle.enemies[enemyIndex];
  if (!enemy || enemy.dead || shownHp <= 0) return null;
  const p = previewCard(db, battle, def, enemyIndex);
  if (p.damage === null || p.damage <= 0) return null;
  const totalDamage = p.damage * p.hits;
  const hpLoss = Math.max(0, totalDamage - shownBlock);
  return {
    totalDamage,
    hpLoss,
    kill: hpLoss >= shownHp,
    effective: p.effective,
  };
}

export interface AllyOutcomePreview {
  heal: number;
  block: number;
  revive: boolean;
}

/** 預測這張牌對指定隊友造成的治療／復活／護體（FEEL-004 #18） */
export function previewOutcomeOnAlly(
  db: ContentDb,
  battle: BattleState,
  def: CardDef,
  allyIndex: number,
  shownHp: number,
  maxHp: number,
): AllyOutcomePreview | null {
  const member = battle.party[allyIndex];
  if (!member) return null;
  const p = previewCard(db, battle, def, null);
  let heal = 0;
  let revive = false;
  for (const e of def.effects) {
    if (e.kind === "heal" && !member.downed) heal += e.amount;
    if (e.kind === "revive") {
      if (member.downed) {
        revive = true;
        heal += e.amount;
      } else {
        heal += e.amount;
      }
    }
  }
  const effectiveHeal = revive ? Math.min(maxHp, heal) : Math.max(0, Math.min(maxHp - shownHp, heal));
  const selfIdx = actorFor(battle, def) ?? 0;
  const receivesBlock =
    p.block !== null &&
    p.block > 0 &&
    !member.downed &&
    (def.target === "ally" || def.target === "party" || (def.target === "self" && allyIndex === selfIdx));
  const block = receivesBlock ? p.block! : 0;
  if (effectiveHeal <= 0 && block <= 0 && !revive) return null;
  return { heal: effectiveHeal, block, revive };
}
