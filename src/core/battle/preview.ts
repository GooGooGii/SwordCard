import { nextInChain } from "../elements";
import type { BattleState, CardDef, ContentDb } from "../types";
import { computeDamage } from "./damage";
import { actorFor } from "./setup";
import {attackStanceMultiplier,stanceAtFirstHit} from "./stances";
import {whetstoneBonus} from "./varietyRelics";
import {directAttack,flightMultiplier,varietyHints,type VarietyHint} from "./varietyEnemies";
import { THOUGHT_CARD_ID } from "../cards";

export interface CardPreview {
  /** 每一下傷害（有目標時算對該目標，沒目標時不算守方狀態與屬性） */
  damage: number | null;
  hits: number;
  block: number | null;
  /** 這張牌打出去會得到的連鎖加成 */
  chainBonus: number;
  effective: "strong" | "weak" | "normal";
  sequence?:number[];
  /** Reactive-enemy counters this card would advance or fire (variety encounters only). */
  variety?:VarietyHint[];
}

/** 卡面預測值：和實際結算用同一個公式（REDESIGN 支柱 2：卡面即時顯示最終數字）。 */
export function previewCard(db: ContentDb, state: BattleState, def: CardDef, targetEnemy: number | null): CardPreview {
  const actor = actorFor(state, def);
  const attacker = actor !== null ? state.party[actor]!.status : null;
  let chainBonus = 0;
  if (def.element && state.chain.last && def.element === nextInChain(state.chain.last)) chainBonus = state.chain.count + 1;
  const dmgEffect = def.effects.find((e) => e.kind === "damage" || e.kind === "damage_all");
  const blockEffect = def.effects.find((e) => e.kind === "block");
  let damage: number | null = null;
  let hits = 1;
  let effective: CardPreview["effective"] = "normal";
  let sequence:number[]|undefined;
  if (dmgEffect && (dmgEffect.kind === "damage" || dmgEffect.kind === "damage_all")) {
    hits = dmgEffect.hits ?? 1;
    const enemy = targetEnemy !== null ? state.enemies[targetEnemy] : undefined;
    const stance=def.type==="attack"?attackStanceMultiplier(stanceAtFirstHit(state.v7,def.effects,state.turn)):1;
    const input={
      base: dmgEffect.amount+whetstoneBonus(state,def),
      attacker,
      defender: enemy && !enemy.dead ? enemy.status : null,
      attackElement: def.element,
      defendElement: enemy ? db.enemies[enemy.defId]?.element : undefined,
      chainBonus,
      stanceMultiplier:stance*(actor!==null&&directAttack(def)?flightMultiplier(enemy):1),
    };
    const res=computeDamage(input);
    if(actor!==null&&directAttack(def)&&enemy?.variety?.rule==="flight"&&!enemy.variety.spent&&hits>1){sequence=Array.from({length:hits},(_,i)=>computeDamage({...input,stanceMultiplier:stance*(enemy.variety!.count+i<2?.5:1)}).amount);}
    damage = res.amount;
    effective = res.effective;
  }
  const block = blockEffect && blockEffect.kind === "block" ? blockEffect.amount + (def.element ? chainBonus : 0) : null;
  const hints=varietyHints(state,def,targetEnemy,actor,def.id===THOUGHT_CARD_ID);
  return { damage, hits, block, chainBonus, effective,...(sequence?{sequence}:{}),...(hints.length?{variety:hints}:{}) };
}
