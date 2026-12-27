import type {BattleState,CardDef,TriggerOn} from '../types';
import {newRelicVarietyBattle,spendVarietyRelic,VARIETY_RELICS,type VarietyRelic} from '../trial/expeditionRelicVariety';
import {partyRef,makeCtx,finish,type Ctx} from './context';
import {drawCards} from './mechanics';
import type {TriggerInfo} from './triggers';
function emit(ctx:Ctx,id:VarietyRelic){ctx.events.push({type:'relic_proc',id,name:VARIETY_RELICS[id].name,state:structuredClone(ctx.s.itemState!)});}
function block(ctx:Ctx,amount:number){const h=ctx.s.party[0];if(h&&!h.downed){h.block+=amount;ctx.events.push({type:'block',target:partyRef(0),amount});}}
function once(ctx:Ctx,id:VarietyRelic,act:()=>void):boolean{if(ctx.s.outcome!=='ongoing'||!spendVarietyRelic(ctx.s.itemState,id))return false;emit(ctx,id);act();return true;}
/** Called once after the ordinary battle start/draw. Old runs do not invoke this. */
export function initializeVarietyRelics(db:Ctx['db'],battle:BattleState,owned:readonly string[],elite:boolean):BattleState{
 const ctx=makeCtx(db,battle);ctx.s.itemState=newRelicVarietyBattle(owned,battle.turn);
 once(ctx,'satchel',()=>drawCards(ctx,1));if(elite)once(ctx,'windlamp',()=>block(ctx,8));
 return finish(ctx).state;
}
/** Real card-play/turn/hurt/exhaust triggers, never a presentation event; mark before effect. */
export function varietyTrigger(ctx:Ctx,on:TriggerOn,info:TriggerInfo):void{
 const s=ctx.s.itemState;if(!s||ctx.s.outcome!=='ongoing')return;
 if(on==='turn_start'){s.turn=ctx.s.turn;s.skills=0;return;}
 if(on==='play'&&info.card){
  if(info.card.type==='attack'){s.attacks++;if(s.attacks===3)once(ctx,'flint',()=>{ctx.s.qi=Math.min(9,ctx.s.qi+1);});}
  if(info.card.type==='skill'){s.skills++;if(s.skills===3&&s.owned.includes('weavebelt')){emit(ctx,'weavebelt');block(ctx,4);}}
 }
 if(on==='hurt')once(ctx,'cloudmedal',()=>drawCards(ctx,1));
 if(on==='exhaust')once(ctx,'bamboobook',()=>drawCards(ctx,1));
}
/** Single-target, single-hit only, so printed card damage can exactly predict the relic bonus. */
export function whetstoneBonus(state:BattleState,def:CardDef):number{
 const s=state.itemState;if(!s?.owned.includes('whetstone')||s.spent.includes('whetstone')||def.type!=='attack'||def.target!=='enemy')return 0;
 const hits=def.effects.filter(e=>e.kind==='damage'||e.kind==='damage_all');return hits.length===1&&hits[0]?.kind==='damage'&&(hits[0].hits??1)===1?3:0;
}
export function commitWhetstone(ctx:Ctx,def:CardDef):number{const n=whetstoneBonus(ctx.s,def);if(n)once(ctx,'whetstone',()=>{});return n;}
export function varietySwordConsume(ctx:Ctx){once(ctx,'swordknot',()=>drawCards(ctx,1));}
export function varietyPoisonDetonate(ctx:Ctx){once(ctx,'talismanpouch',()=>block(ctx,5));}
export function varietyConstructRelease(ctx:Ctx){once(ctx,'gearlock',()=>block(ctx,5));}
export function varietyEnterWrath(ctx:Ctx){once(ctx,'prayerbeads',()=>block(ctx,5));}
