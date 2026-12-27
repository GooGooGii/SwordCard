import {describeCard} from "../../core/describe";
import {fullV4Card} from "./trialV4CardText";
import type {CardDef,ContentDb} from "../../core/types";

type Numbers={damage:number|null;block:number|null};
/** Full trial-only rules: clarify mechanics that differ from the formal shared engine. */
export function describeTrialCard(def:CardDef,db:ContentDb,numbers?:Numbers):string{
 if(/^tr_(?:v[4567]|xp)_/.test(def.id))return fullV4Card(def,db,numbers);
 if(def.id==="tr_a3_shade")return def.note??"不能打出；回合末消散。";
 if(def.id==="tr_a2_corpse")return def.note??"不能打出；回合結束時失去生命。";
 let rules=describeCard(def,db,numbers);
 if(def.id==="tr_bloodedge"){
   const cost=def.effects.find(e=>e.kind==="self_damage");
   if(cost?.kind==="self_damage"&&!cost.percent)rules=rules.replace("（最低留 1）",`（至少需 ${cost.amount+1} 生命才能使用）`);
 }
 if(def.id==="tr_riposte")rules=rules.replace("本回合受擊時反擊","本回合每次受擊（含格擋）反擊");
 if(def.id==="tr_resolve")rules=rules.replace("獲得 ","本戰獲得 ");
 return rules;
}
/** Compact card-window text derived from the actual effective card, not hardcoded upgrade values. */
export function compactTrialV2Card(def:CardDef,numbers?:Numbers):string|undefined{
 const block=def.effects.find(e=>e.kind==="block"),counter=def.effects.find(e=>e.kind==="counter"),strength=def.effects.find(e=>e.kind==="strength"),self=def.effects.find(e=>e.kind==="self_damage"),damage=def.effects.find(e=>e.kind==="damage"),poison=def.effects.find(e=>e.kind==="apply"&&e.status==="poison"),ink=def.effects.find(e=>e.kind==="stack"&&e.key==="trial_ink"),draw=def.effects.find(e=>e.kind==="draw"),execute=def.effects.find(e=>e.kind==="execute");
 const edge=def.effects.find(e=>e.kind==="stack"&&e.key==="trial_edge"),all=def.effects.find(e=>e.kind==="damage_all"),weak=def.effects.find(e=>e.kind==="apply"&&e.status==="weak"),vulnerable=def.effects.find(e=>e.kind==="apply"&&e.status==="vulnerable"),detonate=def.effects.find(e=>e.kind==="detonate");
 switch(def.id){
  case "tr_class_b_store":return block?.kind==="block"&&edge?.kind==="stack"?`護體 ${numbers?.block??block.amount}。\n劍勢 +${edge.amount}。`:undefined;
  case "tr_class_b_swallow":return damage?.kind==="damage"&&edge?.kind==="stack"?`傷害 ${numbers?.damage??damage.amount}。\n劍勢 +${edge.amount}。`:undefined;
  case "tr_class_b_crack":return damage?.kind==="damage"&&vulnerable?.kind==="apply"?`傷害 ${numbers?.damage??damage.amount}。\n破綻 ${vulnerable.amount}。`:undefined;
  case "tr_class_b_wave":return all?.kind==="damage_all"&&all.per?`全體傷 ${numbers?.damage??all.amount}\n劍勢每層+${all.per.amount}\n耗盡劍勢`:undefined;
  case "tr_class_b_ward":return block?.kind==="block"&&draw?.kind==="draw"?`護體 ${numbers?.block??block.amount}。\n抽 ${draw.amount} 張。`:undefined;
  case "tr_class_b_wind":return damage?.kind==="damage"&&damage.per?`傷害 ${numbers?.damage??damage.amount}\n劍勢每層+${damage.per.amount}\n保留劍勢`:undefined;
  case "tr_class_t_paper":return damage?.kind==="damage"&&ink?.kind==="stack"?`傷害 ${numbers?.damage??damage.amount}。\n符勢 +${ink.amount}。`:undefined;
  case "tr_class_t_lock":return poison?.kind==="apply"&&weak?.kind==="apply"?`中毒 ${poison.amount}。\n虛弱 ${weak.amount}。`:undefined;
  case "tr_class_t_ward":return block?.kind==="block"&&draw?.kind==="draw"?`護體 ${numbers?.block??block.amount}\n淨化\n抽 ${draw.amount} 張`:undefined;
  case "tr_class_t_rain":return all?.kind==="damage_all"&&all.per?`全體傷 ${numbers?.damage??all.amount}\n符勢每層+${all.per.amount}\n耗盡符勢`:undefined;
  case "tr_class_t_ritual":return block?.kind==="block"&&ink?.kind==="stack"?`符勢 +${ink.amount}。\n護體 ${numbers?.block??block.amount}。`:undefined;
  case "tr_class_t_break":return damage?.kind==="damage"&&detonate?.kind==="detonate"?`傷害 ${numbers?.damage??damage.amount}\n引爆中毒×${detonate.multiplier}`:undefined;
  case "tr_a3_shade":return "不能打出\n回合末消散";
  case "tr_a2_corpse":{const loss=def.inHandAtTurnEnd?.find(e=>e.kind==="self_damage");return `不能打出\n回合末-${loss?.kind==="self_damage"?loss.amount:3}命\n淨化可除`;}
  case "tr_riposte":return block?.kind==="block"&&counter?.kind==="counter"?`護體 ${numbers?.block??block.amount}。受擊反擊 ${counter.amount}。`:undefined;
  case "tr_resolve":return strength?.kind==="strength"?`本戰氣勢 +${strength.amount}。消耗。`:undefined;
  case "tr_bloodedge":return self?.kind==="self_damage"&&damage?.kind==="damage"?`自損 ${self.amount} 生命。傷害 ${numbers?.damage??damage.amount}。`:undefined;
  case "tr_miasma":return poison?.kind==="apply"&&ink?.kind==="stack"?`全體中毒 ${poison.amount}。符勢 +${ink.amount}。`:undefined;
  case "tr_inkwell":return draw?.kind==="draw"&&ink?.kind==="stack"?`抽 ${draw.amount} 張牌。符勢 +${ink.amount}。消耗。`:undefined;
  case "tr_reap":return execute?.kind==="execute"?`非首領血<${execute.below}%\n斬殺\n否則傷 ${execute.fallback}`:undefined;
 }
}