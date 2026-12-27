import { newEnemy } from "../../core/battle/setup";
import {effectiveCard,type BattleStep} from "../../core/battle";
import { STATUS_NAME } from "../../core/describe";
import type { BattleState, CardDef, ContentDb, Ref } from "../../core/types";

export type TrialMotionClip = "idle"|"attack"|"cast"|"guard"|"hit"|"fall";
export type TrialActionPhase = "windup"|"impact"|"impact2"|"impact3";
export type TrialCue = {
  motion?:TrialMotionClip;
  attackPhase?:TrialActionPhase;
  attackMotion?:"attack"|"cast";
  attackActor?:Ref;
  damageSource?:Ref;
  isDamage?:true;
  damageAmount?:number;
  lethal?:boolean;
  counter?:true;
  summon?:true;
  kind:"card"|"potion"|"enemy"|"friendly"|"hit"|"blocked"|"guard"|"heal"|"effect"|"fall";
  text?:string;
  detail?:string;
  at?:Ref;
  actor?:Ref;
};
export type TrialFrame = { battle:BattleState; cue:TrialCue; ms:number };

/** A display projection only. Route and input always use the single engine result. */
export function trialFrames(before:BattleState,{state:after,events}:BattleStep,db:ContentDb,ending:boolean):TrialFrame[] {
  // Act 2 can summon a fresh enemy or reuse a dead slot. One explicit summon per slot is projectable;
  // if a slot is recycled more than once in a reducer step, snap rather than invent an intermediate identity.
  const summoned=events.filter(e=>e.type==="summon").map(e=>e.target.index), slots=new Set(summoned);
  if(slots.size!==summoned.length||before.enemies.length>after.enemies.length||
    before.enemies.some((e,i)=>!slots.has(i)&&e.uid!==after.enemies[i]?.uid)||
    after.enemies.some((e,i)=>i>=before.enemies.length&&!slots.has(i))||summoned.some(i=>!after.enemies[i]))return [];
  let shown:BattleState={
    ...before,hand:ending?[]:after.hand,
    discard:after.discard,potions:after.potions,draw:ending?before.draw:after.draw,qi:ending?before.qi:after.qi,
    party:before.party.map(u=>({...u,status:{...u.status}})),
    enemies:before.enemies.map(u=>({...u,status:{...u.status}})),
  };
  const frames:TrialFrame[]=[];
  const push=(cue:TrialCue,ms:number)=>frames.push({battle:shown,cue,ms});
  const unit=(at:Ref)=>at.side==="party"?shown.party[at.index]:shown.enemies[at.index];
  const patch=(at:Ref,change:{hp?:number;block?:number;status?:BattleState["party"][number]["status"]})=>{
    shown=at.side==="party"?{...shown,party:shown.party.map((u,i)=>i===at.index?{...u,...change}:u)}:
      {...shown,enemies:shown.enemies.map((u,i)=>i===at.index?{...u,...change}:u)};
  };
  const started=new Set<number>();
  const startEnemy=(i:number)=>{
    if(started.has(i))return;
    started.add(i);patch({side:"enemy",index:i},{block:0});
  };
  let enemyPhase=ending,playedId:string|undefined,playedDef:CardDef|undefined;
  if(ending)push({kind:"enemy",text:"敵方回合"},190);
  for(const e of events){
    switch(e.type){
      case "relic_proc":{
        shown={...shown,itemState:structuredClone(e.state)};push({kind:"effect",at:{side:"party",index:0},text:e.name+"・觸發"},170);break;
      }
      case "stance":{
        shown={...shown,v7:structuredClone(e.state)};
        if(e.previous!==e.state.stance)push({kind:"effect",actor:{side:"party",index:0},motion:"cast",text:({neutral:"收勢",calm:"定心",wrath:"破勢",insight:"悟境"})[e.state.stance]},190);
        break;
      }
      case "card_played":{
        const instance=before.hand.find(c=>c.uid===e.uid),card=instance?effectiveCard(db,before,instance):db.cards[e.defId];playedId=e.defId;playedDef=card;
        if(card?.effects.some(x=>x.kind==="counter")&&e.actor?.side==="party"){const i=e.actor.index;shown={...shown,party:shown.party.map((u,j)=>j===i?{...u,counter:after.party[i]?.counter??u.counter}:u)};}
        const mechanism=(card?.id.startsWith("tr_v6_m_")||card?.id.startsWith("tr_xp_m_"))&&card.effects.some(e=>e.kind.startsWith("construct_"));
        const motion=mechanism?"cast":card?.type==="spell"?"cast":card?.type==="attack"?"attack":card?.effects.some(x=>x.kind==="block")?"guard":"cast";
        push({kind:"card",actor:e.actor??undefined,motion},mechanism?270:motion==="attack"?220:145);break;
      }
      case "potion":
        push({kind:"potion",actor:e.actor??undefined,motion:"cast",text:"使用 "+(db.potions?.[e.id]?.name??"藥品")},145);break;
      case "enemy_move":{
        if(e.actor.side==="enemy")startEnemy(e.actor.index);
        const foe=shown.enemies[e.actor.index];
        const move=foe&&db.enemies[foe.defId]?.moves.find(m=>m.id===e.moveId);
        push({kind:"enemy",actor:e.actor,motion:(foe?.defId==="expedition_venom_apothecary"&&(move?.intent==="debuff"||move?.intent==="buff"))||move?.id==="crimson_marshal_mark"?"cast":(move?.intent==="attack"||move?.intent==="attack_all"||!!move?.damage)?"attack":move?.intent==="block"||move?.block?"guard":"cast",text:move?.name??"敵方行動"},move?.id==="exp_kiln_slam"?290:move?.id==="crimson_duelist_strike"?190:move?.id==="crimson_marshal_finisher"?280:move?.id==="crimson_marshal_flurry"?210:foe?.defId==="expedition_idol_boss"&&(move?.intent==="attack"||move?.intent==="attack_all")?310:foe?.defId.startsWith("trial_idol")&&move?.intent==="attack"?245:foe?.defId.startsWith("trial_sprout")&&move?.intent==="attack"?210:145);break;
      }
      case "damage":{
        if(enemyPhase&&e.source===null&&e.target.side==="enemy")startEnemy(e.target.index);
        const u=unit(e.target);if(!u)break;
        const execute=playedDef?.effects.find(x=>x.kind==="execute"),enemy=e.target.side==="enemy"?shown.enemies[e.target.index]:undefined,enemyDef=enemy?db.enemies[enemy.defId]:undefined;
        const executed=execute?.kind==="execute"&&!!enemy&&!!enemyDef&&!enemyDef.isBoss&&!enemyDef.isField&&enemy.hp*100<enemy.maxHp*execute.below&&e.amount===enemy.hp;
        patch(e.target,{block:Math.max(0,u.block-e.blocked),hp:Math.max(0,u.hp-e.amount)});
        push({kind:e.amount>0?"hit":e.blocked>0?"blocked":"effect",at:e.target,damageSource:e.source??undefined,isDamage:true,damageAmount:e.amount,lethal:e.amount>0&&u.hp-e.amount<=0,motion:e.amount>0?"hit":e.blocked>0?"guard":undefined,
          text:e.amount>0?(executed?"斬殺 −":playedId==="tr_bloodedge"&&e.source===null&&e.target.side==="party"?"自損 −":"−")+e.amount:e.blocked>0?"擋下 "+e.blocked:"0",
          detail:e.amount>0&&e.blocked>0?"擋下 "+e.blocked:undefined},175);break;
      }
      case "counter":{
        const u=unit(e.target),a=unit(e.actor);if(!u||!a)break;
        // Production counter emits its own event rather than a damage event. The raw counter
        // still absorbs enemy block; the event amount is the actual HP loss, not an invented hit.
        const power=e.actor.side==="party"?shown.party[e.actor.index]?.counter??0:0;
        const blocked=Math.min(u.block,power);
        patch(e.target,{block:Math.max(0,u.block-blocked),hp:Math.max(0,u.hp-e.amount)});
        push({kind:e.amount>0?"hit":blocked>0?"blocked":"effect",at:e.target,attackActor:e.actor,attackMotion:"attack",attackPhase:"impact",damageSource:e.actor,counter:true,isDamage:true,damageAmount:e.amount,lethal:e.amount>0&&u.hp-e.amount<=0,motion:e.amount>0?"hit":blocked>0?"guard":undefined,text:e.amount>0?"反擊 −"+e.amount:"反擊 擋下 "+blocked,detail:e.amount>0&&blocked>0?"擋下 "+blocked:undefined},190);break;
      }
      case "block":{
        const u=unit(e.target);if(!u||e.amount<=0)break;
        patch(e.target,{block:u.block+e.amount});
        push({kind:"guard",at:e.target,motion:"guard",text:"護體 +"+e.amount},155);break;
      }
      case "heal":{
        const u=unit(e.target);if(!u||e.amount<=0)break;
        patch(e.target,{hp:Math.min(u.maxHp,u.hp+e.amount)});
        push({kind:"heal",at:e.target,text:"+"+e.amount},130);break;
      }
      case "status":{
        const u=unit(e.target);if(!u||e.status==="break")break;
        patch(e.target,{status:{...u.status,[e.status]:e.amount}});
        push({kind:"effect",at:e.target,text:STATUS_NAME[e.status]+" "+e.amount},120);break;
      }
      case "stack":
        if(e.key==="trial_edge"||e.key==="trial_ink")shown={...shown,stacks:{...shown.stacks,[e.key]:e.amount}};
        break;
      case "break":
        push({kind:"effect",at:e.target,text:e.result==="cancelled"?"破勢・意圖取消":"破勢・威力減半"},175);break;
      case "summon":{
        const i=e.target.index,fresh=after.enemies[i];if(e.target.side!=="enemy"||!fresh||shown.enemies[i]&&!shown.enemies[i]!.dead)return [];
        const enemies=[...shown.enemies];enemies[i]=newEnemy(db,fresh.defId,fresh.uid,after.enemyHpScale);shown={...shown,enemies};started.delete(i);
        push({kind:"effect",at:e.target,summon:true,motion:"cast",text:"招魂・"+(db.enemies[fresh.defId]?.name??"鬼火")},220);break;
      }
      case "enemy_died":
        push({kind:"fall",at:e.target,motion:"fall"},280);
        shown={...shown,enemies:shown.enemies.map((u,i)=>i===e.target.index?{...u,dead:true}:u)};break;
      case "downed":
        push({kind:"fall",at:e.target,motion:"fall"},e.target.side==="party"?520:280);break;
      case "turn_start":
        enemyPhase=false;
        shown={...shown,turn:e.turn,qi:after.qi,hand:after.hand,draw:after.draw,
          party:shown.party.map((u,i)=>({...u,block:0,counter:after.party[i]?.counter??0})),
          enemies:shown.enemies.map((u,i)=>({...u,intent:after.enemies[i]?.intent??null}))};
        push({kind:"friendly",text:"第 "+e.turn+" 回合・我方"},240);break;
    }
  }
  // Link consecutive direct damage to its actual current action source.
  // Null-source poison still has a target reaction but never swings a weapon;
  // intervening guard/status events must not lose attribution.
  let active:{index:number;actor:Ref;motion:"attack"|"cast";hits:number}|undefined;
  for(let i=0;i<frames.length;i++){
    const f=frames[i]!,c=f.cue;
    if(c.kind==="card"||c.kind==="potion"||c.kind==="enemy"||c.kind==="friendly"){
      active=c.actor&&(c.motion==="attack"||c.motion==="cast")?{index:i,actor:c.actor,motion:c.motion,hits:0}:undefined;
      continue;
    }
    if(!active||!c.damageSource||c.damageSource.side!==active.actor.side||c.damageSource.index!==active.actor.index)continue;
    if(c.at?.side===active.actor.side&&c.at.index===active.actor.index)continue;
    if(active.hits===0){
      frames[active.index]!.cue.attackPhase="windup";
      for(let j=active.index+1;j<i;j++){
        const bridge=frames[j]!.cue;
        if(bridge.kind==="effect"&&!bridge.isDamage){
          bridge.attackActor=active.actor;bridge.attackMotion=active.motion;bridge.attackPhase="windup";
        }
      }
      c.attackPhase="impact";
      if(active.actor.side==="party"&&active.motion==="attack")f.ms=240;
      else if(active.actor.side==="enemy"&&(f.battle.enemies[active.actor.index]?.defId==="expedition_mask_kiln"||f.battle.enemies[active.actor.index]?.defId==="expedition_idol_boss"||f.battle.enemies[active.actor.index]?.defId==="expedition_a2_ghost_general_boss"||f.battle.enemies[active.actor.index]?.defId.startsWith("trial_idol")))f.ms=240;
    }else c.attackPhase=active.hits%2===1?"impact2":"impact3";
    c.attackActor=active.actor;c.attackMotion=active.motion;active.hits++;
  }
  // Apply a bounded budget for long sequences without dropping individual hits.
  const duration=frames.reduce((n,f)=>n+f.ms,0);
  const budget=ending?1750:1050;
  if(duration<=budget)return frames;
  const fixed=(f:TrialFrame)=>f.cue.kind==="fall"&&f.cue.at?.side==="party";
  const reserved=frames.reduce((n,f)=>n+(fixed(f)?f.ms:0),0);
  const scale=Math.max(0,budget-reserved)/Math.max(1,duration-reserved);
  return frames.map(f=>fixed(f)?f:{...f,ms:Math.max(72,Math.round(f.ms*scale))});
}
