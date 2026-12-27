import type { CardInstance } from "../types";

// Shared plumbing for expedition events (act 1 in expeditionEvents.ts, act 2 in expeditionActTwoEvents.ts).
// Act 1/2 results only ever touch hp, gold and the deck; act 3 (expeditionActThreeEvents.ts) may also add a relic or change potions.

export type ExpeditionEventChoice = "aid" | "risk" | "pass";

export interface ExpeditionEventState {
  floor: number;
  hp: number;
  maxHp: number;
  gold: number;
  deck: readonly CardInstance[];
  nextUid: number;
  /** A full TrialState passes this through; `map.act` 2/3 selects the second/third-act event table. */
  expedition?: { map: { act?: 2 | 3; seed?: number }; path?: readonly string[]; itemSet?:"variety" };
  /** Act-3 events only (a full TrialState passes these through). */
  build?: string;
  relics?: readonly string[];
  potions?: readonly (string | null)[];
}

export interface ExpeditionEventChoiceView {
  choice: ExpeditionEventChoice;
  label: string;
  detail: string;
  disabled: boolean;
  note?: string;
  selection?: {operation:"upgrade"|"transform"|"copy"|"remove";eligibleUids:number[]};
}

export interface ExpeditionEventView {
  id: string;
  title: string;
  subtitle: string;
  choices: ExpeditionEventChoiceView[];
}

export interface ExpeditionEventResult {
  hp: number;
  gold: number;
  deck: CardInstance[];
  nextUid: number;
  /** Only act-3 events set these; absent = unchanged. */
  relics?: string[];
  potions?: (string | null)[];
}

export type Plan = { ok: true; result: ExpeditionEventResult } | { ok: false; reason: string };

export interface ChoiceSpec {
  label: string;
  detail: string;
  plan: (state: ExpeditionEventState) => Plan;
}

export interface EventSpec {
  id: string;
  title: string;
  subtitle: string;
  choices: Record<ExpeditionEventChoice, ChoiceSpec>;
}

export const blocked = (reason: string): Plan => ({ ok: false, reason });

export const ok = (state: ExpeditionEventState, patch: Partial<ExpeditionEventResult> = {}): Plan => ({
  ok: true,
  result: {
    hp: state.hp,
    gold: state.gold,
    deck: state.deck.slice(),
    nextUid: state.nextUid,
    ...patch,
  },
});

export function stateProblem(state: ExpeditionEventState): string | null {
  const ints = [state.floor, state.hp, state.maxHp, state.gold, state.nextUid];
  if (!ints.every((n) => Number.isInteger(n))) return "狀態數值無效";
  if (state.hp < 1 || state.maxHp < 1) return "生命狀態無效";
  if (state.gold < 0 || state.nextUid < 0) return "狀態數值無效";
  return null;
}

export function freshUid(state: ExpeditionEventState): number {
  let next = state.nextUid;
  for (const card of state.deck) {
    if (card.uid >= next) next = card.uid + 1;
  }
  return next;
}

export function makeCard(uid: number, defId: string): CardInstance {
  return { uid, defId, upgraded: false };
}

export function firstBasicIndex(state: ExpeditionEventState, defId: string): number {
  return state.deck.findIndex((c) => c.defId === defId && !c.upgraded);
}

export function needGold(state: ExpeditionEventState, price: number): string | null {
  return state.gold >= price ? null : `需要 ${price} 文，目前只有 ${state.gold} 文`;
}

export function needSurvive(state: ExpeditionEventState, cost: number): string | null {
  return state.hp - cost >= 1 ? null : `生命不足，需高於 ${cost}（目前 ${state.hp}）`;
}

export function healAmount(state: ExpeditionEventState, max: number): number {
  return Math.max(0, Math.min(max, state.maxHp - state.hp));
}

export const PASS_BOW: Pick<ChoiceSpec, "plan"> = { plan: (s) => ok(s) };

export function payHeal(price: number, max: number): ChoiceSpec["plan"] {
  return (s) => {
    const gold = needGold(s, price);
    if (gold) return blocked(gold);
    const heal = healAmount(s, max);
    if (heal <= 0) return blocked("生命已滿");
    return ok(s, { gold: s.gold - price, hp: s.hp + heal });
  };
}

export function payAddCard(price: number, defId: string): ChoiceSpec["plan"] {
  return (s) => {
    const gold = needGold(s, price);
    if (gold) return blocked(gold);
    const uid = freshUid(s);
    return ok(s, {
      gold: s.gold - price,
      deck: [...s.deck, makeCard(uid, defId)],
      nextUid: uid + 1,
    });
  };
}

export function hpAddCard(cost: number, defId: string): ChoiceSpec["plan"] {
  return (s) => {
    const hp = needSurvive(s, cost);
    if (hp) return blocked(hp);
    const uid = freshUid(s);
    return ok(s, {
      hp: s.hp - cost,
      deck: [...s.deck, makeCard(uid, defId)],
      nextUid: uid + 1,
    });
  };
}
