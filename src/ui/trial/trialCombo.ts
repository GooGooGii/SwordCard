import { previewCard, type CardPreview } from "../../core/battle";
import type { BattleState, CardDef, ContentDb } from "../../core/types";

export const TRIAL_COMBOS=[
  {key:"trial_edge",name:"劍勢",payoff:"tr_split"},
  {key:"trial_ink",name:"符勢",payoff:"tr_ash"},
] as const;

export function trialComboPreview(db:ContentDb,battle:BattleState,def:CardDef,target:number|null):CardPreview {
  const first=def.effects.find(e=>e.kind==="damage"||e.kind==="damage_all");
  if(!first?.per||!TRIAL_COMBOS.some(c=>c.key===first.per?.key))return previewCard(db,battle,def,target);
  const count=battle.stacks?.[first.per.key]??0;
  return previewCard(db,battle,{...def,effects:def.effects.map(e=>e===first?
    {...first,amount:first.amount+count*first.per!.amount}:e)},target);
}
