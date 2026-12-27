import { cardDef } from "../cards";
import type { CardDef, CardInstance, Effect, EffectCond, StackBonus } from "../types";
import { checkOutcome, partyRef, type Ctx } from "./context";
import type { PlayContext } from "./effects";
import { drawCards, HAND_LIMIT } from "./mechanics";
import { fireTriggers } from "./triggers";

/**
 * 1.32 v4 牌池的戰鬥鉤子（棄牌、回收、條件、保留護體、狀態牌淨化、本回合計數、觸發預算）。
 * 只有 tr_v4_* 牌會用到這些效果；計數、預算與保留護體都放在 battle.v4，只有 v4 戰鬥才有這個欄位，
 * 所以舊戰鬥的每一步都不會經過這裡。
 */

/** v4 戰鬥每回合（我方回合開始重置）最多觸發幾次心法；超過就停，並送出一次 budget 事件 */
export const V4_FIRE_BUDGET = 30;

/** 可以當 per.key 的虛擬數值（不是流派層數）。舊牌只用真正的層數 key 與 qi */
export const V4_VIRTUAL_KEYS = ["v4_block", "v4_attacks", "v4_cards", "v4_hand", "v4_target_poison"] as const;

function virtual(ctx: Ctx, play: PlayContext, key: string): number | null {
  const s = ctx.s;
  switch (key) {
    case "v4_block": return play.actor !== null ? s.party[play.actor]!.block : 0;
    case "v4_attacks": return s.v4?.tally.attacks ?? 0;
    case "v4_cards": return s.v4?.tally.cards ?? 0;
    case "v4_hand": return s.hand.length;
    case "v6_slots":return s.v6?.slots.length??0;
    case "v6_wood":return s.v6?.slots.filter(c=>c.kind==="wood").length??0;
    case "v6_lantern":return s.v6?.slots.filter(c=>c.kind==="lantern").length??0;
    case "v6_wheel":return s.v6?.slots.filter(c=>c.kind==="wheel").length??0;
    case "v4_target_poison": return play.target !== null ? (s.enemies[play.target]?.status.poison ?? 0) : 0;
    default: return null;
  }
}

/** per 加成：真氣、虛擬數值或流派層數；有 max 時加成封頂 */
export function stackBonus(ctx: Ctx, play: PlayContext, per: StackBonus): number {
  const n = per.key === "qi" ? ctx.s.qi : (virtual(ctx, play, per.key) ?? ctx.s.stacks?.[per.key] ?? 0);
  return per.max === undefined ? n * per.amount : Math.min(n * per.amount, per.max);
}

export function checkCond(ctx: Ctx, play: PlayContext, cond: EffectCond): boolean {
  const s = ctx.s;
  if ("stack" in cond) return (s.stacks?.[cond.stack] ?? 0) >= cond.min;
  if ("target" in cond) {
    const e = play.target !== null ? s.enemies[play.target] : undefined;
    return !!e && !e.dead && e.status[cond.target] >= (cond.min ?? 1);
  }
  if ("hpBelow" in cond) {
    const m = play.actor !== null ? s.party[play.actor] : undefined;
    return !!m && m.hp * 100 < m.maxHp * cond.hpBelow;
  }
  if ("played" in cond) return (s.v4?.tally.cards ?? 0) >= cond.played;
  return s.hand.length === 0;
}

/** 牌被效果棄掉：計數、該牌的 onDiscard、discard 觸發（每張依序結算） */
export function discardOne(ctx: Ctx, c: CardInstance, run: (card: CardDef) => void): void {
  const s = ctx.s;
  s.hand = s.hand.filter((x) => x !== c);
  s.discard.push(c);
  if (s.v4) s.v4.tally.discards += 1;
  const def = cardDef(ctx.db, c);
  if (def.onDiscard?.length) run({ ...def, effects: def.onDiscard });
  if (s.outcome === "ongoing") fireTriggers(ctx, "discard");
}

/** 牌進入消耗堆後的 v4 觸發（打出的消耗牌、消散、淨化）。舊戰鬥沒有 battle.v4，直接略過。 */
export function v4Exhausted(ctx: Ctx, count: number): void {
  if (!ctx.s.v4) return;
  for (let i = 0; i < count && ctx.s.outcome === "ongoing"; i++) fireTriggers(ctx, "exhaust");
}

/** 打出一張牌之後（效果已結算）更新本回合計數 */
export function v4Played(ctx: Ctx, def: CardDef): void {
  const v4 = ctx.s.v4;
  if (!v4) return;
  v4.tally.cards += 1;
  if (def.type === "attack") v4.tally.attacks += 1;
}

/** 我方回合開始：計數與觸發預算歸零 */
export function v4TurnStart(ctx: Ctx): void {
  const v4 = ctx.s.v4;
  if (!v4) return;
  v4.tally = { cards: 0, attacks: 0, discards: 0 };
  v4.fires = 0;
}

/** 觸發前檢查預算：用完回傳 false（只在第一次用完時送出 budget 事件） */
export function v4SpendFire(ctx: Ctx): boolean {
  const v4 = ctx.s.v4;
  if (!v4) return true;
  if (v4.fires >= V4_FIRE_BUDGET) {
    if (v4.fires === V4_FIRE_BUDGET) {
      v4.fires += 1;
      ctx.events.push({ type: "budget", fires: V4_FIRE_BUDGET });
    }
    return false;
  }
  v4.fires += 1;
  return true;
}

type Run = { list: (effects: Effect[]) => void; card: (card: CardDef) => void };

/** v4 新效果；不是 v4 效果回傳 false */
export function resolveV4(ctx: Ctx, play: PlayContext, effect: Effect, run: Run): boolean {
  const s = ctx.s;
  switch (effect.kind) {
    case "if":
      run.list(checkCond(ctx, play, effect.cond) ? effect.then : (effect.else ?? []));
      return true;
    case "discard": {
      // 隨機棄牌用戰鬥亂數（存檔可重現）；被打出的牌已經離開手牌，不會棄到自己
      const picks: CardInstance[] = [];
      if (effect.mode === "hand") picks.push(...s.hand);
      else {
        const pool = [...s.hand];
        for (let n = 0; n < (effect.amount ?? 1) && pool.length; n++) picks.push(pool.splice(ctx.rng.int(pool.length), 1)[0]!);
      }
      for (const c of picks) {
        if (s.outcome !== "ongoing") return true;
        discardOne(ctx, c, run.card);
      }
      if (effect.drawBonus !== undefined && s.outcome === "ongoing") drawCards(ctx, picks.length + effect.drawBonus);
      return true;
    }
    case "recall": {
      const pile = effect.from === "discard" ? s.discard : s.exhaust;
      const taken: number[] = [];
      for (let i = pile.length - 1; i >= 0 && taken.length < effect.count; i--) {
        if (s.hand.length + taken.length >= HAND_LIMIT) break;
        const c = pile[i]!, def = cardDef(ctx.db, c);
        if (def.unplayable || def.type === "power" || def.type === "combo" || c.defId === play.card.id) continue;
        if (effect.type && def.type !== effect.type) continue;
        taken.push(i);
      }
      const back = taken.map((i) => pile[i]!);
      const rest = pile.filter((_, i) => !taken.includes(i));
      if (effect.from === "discard") s.discard = rest;
      else s.exhaust = rest;
      s.hand.push(...back);
      return true;
    }
    case "keep_block":
      if (s.v4) s.v4.keepBlock = true;
      return true;
    case "purge": {
      const junk = (c: CardInstance) => !!ctx.db.cards[c.defId]?.unplayable;
      const gone = [...s.hand.filter(junk), ...s.discard.filter(junk)];
      s.hand = s.hand.filter((c) => !junk(c));
      s.discard = s.discard.filter((c) => !junk(c));
      s.exhaust.push(...gone);
      if (gone.length && play.actor !== null && !s.party[play.actor]!.downed) {
        const amount = gone.length * effect.blockEach;
        s.party[play.actor]!.block += amount;
        ctx.events.push({ type: "block", target: partyRef(play.actor), amount });
      }
      v4Exhausted(ctx, gone.length);
      checkOutcome(ctx);
      return true;
    }
    default:
      return false;
  }
}
