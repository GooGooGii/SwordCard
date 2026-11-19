import { useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";
import { snapToTarget, soleTarget, type TargetBox, type TargetRef } from "./targets";
import { canPlay, effectiveCard, previewCard } from "../../core/battle";
import type { BattleState, CardDef, CardInstance } from "../../core/types";
import { game } from "../../game/store";
import { CardFace } from "../common/CardFace";

/**
 * 手牌：扇形排列。兩種出牌方式（滑鼠與觸控同一套）：
 * - 拖曳：拖到敵人／隊友身上（或容錯半徑內吸附）放開；不用選目標的牌往上拖過門檻放開
 * - 點選：點一下選起，再點目標（或再點同一張）打出
 * 拖曳中用 elementsFromPoint（避開手牌自身遮擋）＋幾何最近目標吸附找落點。
 */
export type { TargetRef };

const PLAY_DRAG_PX = 64;
const TAP_PX = 8;

export function needsTarget(def: CardDef): "enemy" | "party" | null {
  if (def.target === "enemy") return "enemy";
  if (def.target === "ally") return "party";
  return null;
}

/** 判斷「現在能不能打」用的任一合法目標 */
export function defaultTarget(battle: BattleState, def: CardDef): number | null {
  const kind = needsTarget(def);
  if (kind === "enemy") {
    const i = battle.enemies.findIndex((e) => !e.dead);
    return i >= 0 ? i : null;
  }
  if (kind === "party") {
    const revives = def.effects.some((e) => e.kind === "revive");
    const i = battle.party.findIndex((m) => revives || !m.downed);
    return i >= 0 ? i : null;
  }
  return null;
}

function parseTargetAttr(raw: string | undefined): TargetRef | null {
  if (!raw) return null;
  const [side, index] = raw.split(":");
  return side === "enemy" || side === "party" ? { side, index: Number(index) } : null;
}

function targetAt(x: number, y: number, kind: "enemy" | "party" | null = null): TargetRef | null {
  // 1. 優先穿透拖曳中的卡片本身，找游標／手指正下方的 [data-target]
  const stack = typeof document.elementsFromPoint === "function"
    ? document.elementsFromPoint(x, y)
    : [document.elementFromPoint(x, y)].filter((el): el is Element => el !== null);
  for (const node of stack) {
    const el = node.closest?.("[data-target]") as HTMLElement | null;
    const parsed = parseTargetAttr(el?.dataset.target);
    if (parsed && (!kind || parsed.side === kind)) return parsed;
  }
  // 2. 若稍微偏出目標框，在 44px 容錯範圍內自動吸附最近的合法目標框（FEEL-003 #10）
  const nodes = document.querySelectorAll<HTMLElement>("[data-target]");
  const boxes: TargetBox[] = [];
  nodes.forEach((node) => {
    const parsed = parseTargetAttr(node.dataset.target);
    if (!parsed) return;
    const rect = node.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    boxes.push({ target: parsed, left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom });
  });
  return snapToTarget(x, y, boxes, kind, 44);
}

export interface HandProps {
  battle: BattleState;
  disabled: boolean;
  selected: number | null;
  onSelect: (uid: number | null) => void;
  onHover: (target: TargetRef | null) => void;
  hover: TargetRef | null;
  onPlay: (uid: number, target: number | null) => void;
  onDragKind: (kind: "enemy" | "party" | null) => void;
  onReject?: (reason: string) => void;
}

const HOLD_MS = 450;

export function Hand({ battle, disabled, selected, onSelect, onHover, hover, onPlay, onDragKind, onReject }: HandProps) {
  const [drag, setDrag] = useState<{ uid: number; dx: number; dy: number } | null>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  // 長按預覽（手機沒有滑鼠懸停）：按住不動 0.45 秒放大顯示，放開不出牌
  const [peek, setPeek] = useState<number | null>(null);
  const holdTimer = useRef<number | null>(null);
  const clearHold = () => {
    if (holdTimer.current !== null) window.clearTimeout(holdTimer.current);
    holdTimer.current = null;
  };

  const tryPlay = (card: CardInstance, def: CardDef, target: TargetRef | null, draggedUp: boolean): boolean => {
    const kind = needsTarget(def);
    if (kind) {
      // 往上拖但沒拖到目標：只有一個合法目標就直接打它
      if ((!target || target.side !== kind) && draggedUp) {
        const only = soleTarget(game.db, battle, card.uid, kind);
        if (only !== null) {
          onPlay(card.uid, only);
          return true;
        }
        const reason = canPlay(game.db, battle, card.uid, defaultTarget(battle, def));
        if (reason) onReject?.(reason);
        return false;
      }
      if (!target || target.side !== kind) return false;
      const reason = canPlay(game.db, battle, card.uid, target.index);
      if (reason) {
        onReject?.(reason);
        return false;
      }
      onPlay(card.uid, target.index);
      return true;
    }
    if (!draggedUp) return false;
    const reason = canPlay(game.db, battle, card.uid, null);
    if (reason) {
      onReject?.(reason);
      return false;
    }
    onPlay(card.uid, null);
    return true;
  };

  const onDown = (card: CardInstance) => (e: ReactPointerEvent<HTMLDivElement>) => {
    if (disabled) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    start.current = { x: e.clientX, y: e.clientY };
    setDrag({ uid: card.uid, dx: 0, dy: 0 });
    onDragKind(needsTarget(effectiveCard(game.db, battle, card)));
    clearHold();
    holdTimer.current = window.setTimeout(() => setPeek(card.uid), HOLD_MS);
  };
  const onMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!drag || !start.current) return;
    const dx = e.clientX - start.current.x;
    const dy = e.clientY - start.current.y;
    if (Math.hypot(dx, dy) > TAP_PX) clearHold();
    setDrag({ ...drag, dx, dy });
    const card = battle.hand.find((c) => c.uid === drag.uid);
    const kind = card ? needsTarget(effectiveCard(game.db, battle, card)) : null;
    onHover(targetAt(e.clientX, e.clientY, kind));
  };
  const onUp = (card: CardInstance, def: CardDef) => (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag;
    setDrag(null);
    onDragKind(null);
    start.current = null;
    clearHold();
    if (peek !== null) {
      setPeek(null);
      return;
    }
    if (!d || d.uid !== card.uid) return;
    const moved = Math.hypot(d.dx, d.dy);
    const kind = needsTarget(def);
    if (moved < TAP_PX) {
      const baseReason = canPlay(game.db, battle, card.uid, defaultTarget(battle, def));
      // 點選：同一張再點一次＝打出（不用選目標的牌，或合法目標只有一個的牌）
      if (selected === card.uid) {
        if (!kind) {
          if (!baseReason) return onPlay(card.uid, null);
          onReject?.(baseReason);
          return;
        }
        const only = soleTarget(game.db, battle, card.uid, kind);
        if (only !== null) return onPlay(card.uid, only);
        if (baseReason) onReject?.(baseReason);
      } else if (baseReason) {
        onReject?.(baseReason);
      }
      onSelect(selected === card.uid ? null : card.uid);
      return;
    }
    const target = targetAt(e.clientX, e.clientY, kind);
    onHover(null);
    if (tryPlay(card, def, target, -d.dy > PLAY_DRAG_PX)) onSelect(null);
  };

  const mid = (battle.hand.length - 1) / 2;
  const peekCard = peek !== null ? battle.hand.find((c) => c.uid === peek) : undefined;
  return (
    <>
    {peekCard ? (
      <div className="bt-peek">
        <CardFace def={effectiveCard(game.db, battle, peekCard)} upgraded={peekCard.upgraded} />
      </div>
    ) : null}
    <div className="bt-hand" style={{ "--hand-count": battle.hand.length } as CSSProperties}>
      {battle.hand.map((card, i) => {
        const def = effectiveCard(game.db, battle, card);
        const thought = def.id !== card.defId;
        const offset = i - mid;
        const dragging = drag?.uid === card.uid;
        const isSelected = selected === card.uid;
        const onlyEnemy = (dragging || isSelected) && needsTarget(def) === "enemy" ? soleTarget(game.db, battle, card.uid, "enemy") : null;
        const targetIndex = hover && hover.side === "enemy" && (dragging || isSelected) ? hover.index : onlyEnemy;
        const preview = previewCard(game.db, battle, def, targetIndex);
        const affordable = canPlay(game.db, battle, card.uid, defaultTarget(battle, def)) === null;
        const transform = dragging
          ? `translate(${drag.dx}px, ${drag.dy}px) scale(1.08)`
          : isSelected
            ? `translateY(-46px) scale(1.06)`
            : `translateY(${-18 + Math.abs(offset) * 4}px) rotate(${offset * 2.5}deg)`;
        return (
          <div
            key={card.uid}
            className={`bt-card ${dragging ? "dragging" : ""} ${affordable ? "" : "unaffordable"} ${isSelected ? "selected" : ""} ${thought ? "thought" : ""}`}
            style={{ transform, zIndex: dragging ? 60 : isSelected ? 50 : 10 + i }}
            onPointerDown={onDown(card)}
            onPointerMove={onMove}
            onPointerUp={onUp(card, def)}
            onPointerCancel={() => (setDrag(null), onDragKind(null), onHover(null), clearHold(), setPeek(null), start.current = null)}
          >
            <CardFace
              def={def}
              upgraded={card.upgraded}
              numbers={{ damage: preview.damage, block: preview.block }}
              dim={!affordable}
            />
            {preview.effective === "strong" && targetIndex !== null ? <span className="bt-card-tag strong">剋</span> : null}
            {preview.effective === "weak" && targetIndex !== null ? <span className="bt-card-tag weak">抗</span> : null}
            {preview.chainBonus > 0 ? <span className="bt-card-tag chain">連鎖 +{preview.chainBonus}</span> : null}
          </div>
        );
      })}
    </div>
    </>
  );
}
