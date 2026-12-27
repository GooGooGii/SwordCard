import type {BattleState,CardDef,EnemyState} from '../types';
import {enemyRef,partyRef,checkOutcome,type Ctx} from './context';
import {absorb} from './damage';
import {settleMemberHp} from './mechanics';
import {VARIETY_LIMIT,MANTIS_RECOVER_MOVE,type EnemyVarietyRule} from '../trial/expeditionEncounterVariety';
/** Cards of type attack/spell that strike through `strike()`. Poison, potions, flying swords, constructs and relic hits never count. */
export const directAttack=(def:CardDef)=>def.type==='attack'||def.type==='spell';
export const flightMultiplier=(foe:EnemyState|undefined)=>foe?.variety?.rule==='flight'&&!foe.variety.spent?0.5:1;
const REFLECT=4,TIME_BLOCK=6,JUDGE_STRENGTH=2;
function publish(ctx:Ctx,i:number,label:string,extra:{strength?:number;block?:number;grounded?:boolean}={}){const e=ctx.s.enemies[i];if(e?.variety)ctx.events.push({type:'enemy_rule',target:enemyRef(i),state:structuredClone(e.variety),label,...extra});}
/** Direct card hit happened, including one fully absorbed by enemy block. Never reflect after death. */
export function afterVarietyHit(ctx:Ctx,index:number,actor:number|null):void{
 const foe=ctx.s.enemies[index],v=foe?.variety;if(!foe||foe.dead||!v||v.spent||actor===null||ctx.s.outcome!=='ongoing')return;
 if(v.rule==='flight'){
  v.count=Math.min(VARIETY_LIMIT.flight,v.count+1);
  if(v.count===VARIETY_LIMIT.flight){v.spent=true;publish(ctx,index,'擊落・本回合與下回合吃正常傷害',{grounded:true});}else publish(ctx,index,'飛行 1/2');
 }
 else if(v.rule==='reflect'){
  v.count=1;v.spent=true;publish(ctx,index,'鏡甲反震');const hero=ctx.s.party[actor];if(!hero||hero.downed)return;
  const {hpLoss,blocked}=absorb(hero,REFLECT);ctx.events.push({type:'damage',target:partyRef(actor),amount:hpLoss,blocked,effective:'normal',source:enemyRef(index)});settleMemberHp(ctx,actor);checkOutcome(ctx);
 }
}
/** Player turn start (before intents are chosen). A mantis grounded last turn stays grounded and recovers; a recovered one takes off again. */
export function resetEnemyVariety(ctx:Ctx){for(const e of ctx.s.enemies){const v=e.variety;if(!v)continue;
 if(v.rule==='flight'&&v.spent&&!v.recover){v.recover=true;continue;}
 v.count=0;v.spent=false;delete v.recover;}}
/** Intent override: a recovering mantis always shows (and later uses) its recovery move. */
export function forcedVarietyMove(foe:EnemyState):string|null{return foe.variety?.rule==='flight'&&foe.variety.recover?MANTIS_RECOVER_MOVE:null;}
/** Enemy phase block reset: the hourglass keeps the block its sixth-card punishment just granted. */
export function carriedVarietyBlock(foe:EnemyState):number{return foe.variety?.rule==='timeLimit'&&foe.variety.spent?Math.min(foe.block,TIME_BLOCK):0;}
/** Invoke once after a committed card and all effects. Returns a single forced turn-end flag. */
export function afterVarietyCard(ctx:Ctx,card:CardDef):boolean{
 if(ctx.s.outcome!=='ongoing')return false;let forced=false;
 for(let i=0;i<ctx.s.enemies.length;i++){const e=ctx.s.enemies[i]!,v=e.variety;if(e.dead||!v||v.spent)continue;
  if(v.rule==='skillPunish'&&card.type==='skill'){v.count=Math.min(VARIETY_LIMIT.skillPunish,v.count+1);if(v.count===VARIETY_LIMIT.skillPunish){v.spent=true;e.status.strength+=JUDGE_STRENGTH;publish(ctx,i,'鎖鏈增勢 +2',{strength:e.status.strength});}else publish(ctx,i,`判官 ${v.count}/3`);}
  if(v.rule==='timeLimit'){v.count=Math.min(VARIETY_LIMIT.timeLimit,v.count+1);if(v.count===VARIETY_LIMIT.timeLimit){v.spent=true;e.block+=TIME_BLOCK;forced=true;ctx.events.push({type:'block',target:enemyRef(i),amount:TIME_BLOCK});publish(ctx,i,'沙漏止時・回合結束',{block:e.block});}else publish(ctx,i,`沙漏 ${v.count}/6`);}
 }
 return forced;
}
export interface VarietyHint {enemy:number;rule:EnemyVarietyRule;count:number;limit:number;/** this card advances the counter */counts:boolean;/** this card fires the one-shot */triggers:boolean}
/** What playing `def` would do to each reactive enemy; mirrors afterVarietyHit/afterVarietyCard so previews cannot lie. */
export function varietyHints(state:BattleState,def:CardDef,target:number|null,actor:number|null,isThought=false):VarietyHint[]{
 const out:VarietyHint[]=[];if(isThought)return out;
 const dmg=def.effects.find(e=>e.kind==='damage'||e.kind==='damage_all'),all=dmg?.kind==='damage_all',hits=dmg&&(dmg.kind==='damage'||dmg.kind==='damage_all')?dmg.hits??1:0;
 state.enemies.forEach((e,i)=>{const v=e.variety;if(!v||e.dead)return;const limit=VARIETY_LIMIT[v.rule],base={enemy:i,rule:v.rule,count:v.count,limit};
  if(v.rule==='flight'||v.rule==='reflect'){
   const hit=!!dmg&&actor!==null&&directAttack(def)&&(all||target===i);
   out.push({...base,counts:hit&&!v.spent,triggers:hit&&!v.spent&&(v.rule==='reflect'||v.count+hits>=limit)});
  }else if(v.rule==='skillPunish'){const c=def.type==='skill'&&!v.spent;out.push({...base,counts:c,triggers:c&&v.count+1>=limit});}
  else{const c=!v.spent;out.push({...base,counts:c,triggers:c&&v.count+1>=limit});}
 });
 return out;
}
