import type { CardDef, CardInstance, ContentDb, Effect } from "../types";
import type { TrialState } from "./run";

type EffectPatch = (effect: Effect) => Effect | null;

const patchStackEdge: EffectPatch = (effect) => {
  if (effect.kind !== "stack" || effect.key !== "trial_edge") return null;
  return { ...effect, amount: effect.amount + 1 };
};

const patchSplit: EffectPatch = (effect) => {
  if (effect.kind !== "damage" || !effect.per || effect.per.key !== "trial_edge") return null;
  if (effect.per.amount === 3) return null;
  return { ...effect, per: { ...effect.per, amount: 3 } };
};

const patchPoison: EffectPatch = (effect) => {
  if (effect.kind !== "apply" || effect.status !== "poison") return null;
  return { ...effect, amount: effect.amount + 2 };
};

const patchDetonate: EffectPatch = (effect) => {
  if (effect.kind !== "detonate" || effect.multiplier === 3) return null;
  return { ...effect, multiplier: 3 };
};

const patchBlock: EffectPatch = (effect) => {
  if (effect.kind !== "block") return null;
  return { ...effect, amount: effect.amount + 2 };
};

// Raise one effect's amount from an exact base value, so a card whose base was retuned is skipped instead of mis-forged.
const patchAmount = (kind: "damage" | "damage_all" | "block" | "gain_qi", from: number, to: number): EffectPatch => (effect) => {
  if (effect.kind !== kind || effect.amount !== from) return null;
  return { ...effect, amount: to };
};

const patchWeak: EffectPatch = (effect) => {
  if (effect.kind !== "apply" || effect.status !== "weak" || effect.amount !== 2) return null;
  return { ...effect, amount: 3 };
};

const FORGE_PATCHES: Readonly<Record<string, EffectPatch>> = {
  tr_open: patchStackEdge,
  tr_gust: patchStackEdge,
  tr_split: patchSplit,
  tr_ink: patchPoison,
  tr_flare: patchPoison,
  tr_ash: patchDetonate,
  tr_reed: patchBlock,
  tr_guard: patchBlock,
  tr_strike: patchAmount("damage", 7, 10),
  tr_raise: patchAmount("gain_qi", 1, 2),
  tr_end: patchAmount("damage_all", 7, 10),
  tr_veil: patchAmount("block", 6, 9),
  tr_seal: patchWeak,
  tr_focus: patchAmount("block", 4, 7),
  tr_sweep: patchAmount("damage_all", 14, 18),
};

function patchFirstEffect(effects: readonly Effect[], patch: EffectPatch): Effect[] | null {
  for (let i = 0; i < effects.length; i++) {
    const patched = patch(effects[i]!);
    if (patched) {
      return [...effects.slice(0, i), patched, ...effects.slice(i + 1)];
    }
  }
  return null;
}

export function expeditionForgeCards(cards: Record<string, CardDef>): Record<string, CardDef> {
  const result: Record<string, CardDef> = {};
  for (const [id, def] of Object.entries(cards)) {
    if (!Object.prototype.hasOwnProperty.call(FORGE_PATCHES, id)) continue;
    const patch = FORGE_PATCHES[id]!;
    if (def.upgrade) continue;
    const baseEffects = def.effects;
    const forged = patchFirstEffect(baseEffects, patch);
    if (!forged) continue;
    result[id] = { ...def, upgrade: { effects: forged } };
  }
  return result;
}

export function forgeExpeditionCard(
  state: Pick<TrialState, "phase" | "deck" | "expedition">,
  db: ContentDb,
  uid: number,
): CardInstance[] {
  if (state.phase !== "camp") {
    throw new Error("只能在山道茶寮精修。");
  }
  if (!state.expedition) {
    throw new Error("目前沒有進行中的遠征，無法鍛造卡牌。");
  }
  const index = state.deck.findIndex((card) => card.uid === uid);
  if (index < 0) {
    throw new Error("在牌組中找不到這張卡牌，請再確認一次。");
  }
  const instance = state.deck[index]!;
  const def: CardDef | undefined = db.cards[instance.defId];
  if (!def) {
    throw new Error("找不到這張卡牌的資料，無法鍛造。");
  }
  if (!def.upgrade) {
    throw new Error("這張卡牌沒有可用的強化，無法鍛造。");
  }
  if (instance.upgraded) {
    throw new Error("這張卡牌已經強化過了，不能重複鍛造。");
  }
  return state.deck.map((card, i) => (i === index ? { ...card, upgraded: true } : card));
}
