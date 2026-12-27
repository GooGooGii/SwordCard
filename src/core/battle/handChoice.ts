import type { BattleState, CardDef, CardInstance, ContentDb, HandChoice } from "../types";
import type { Ctx } from "./context";
import { actorFor, effectiveCard } from "./setup";
import { discardOne, v4Exhausted } from "./effectsV4";
import { resolveEffects } from "./effects";

/** Only Phase B battles opt into the explicit hand-choice contract. Normal cards never accept extra UID input. */
export function eligibleHandChoices(db:ContentDb,s:BattleState,sourceUid:number):CardInstance[]{
  if(!s.v5)return [];
  const source=s.hand.find(c=>c.uid===sourceUid);
  const choice=source?effectiveCard(db,s,source).handChoice:undefined;
  if(!choice)return [];
  return s.hand.filter(c=>{
    if(c.uid===sourceUid)return false;
    const d=effectiveCard(db,s,c);
    if(choice.kind==="retain")return !d.fade&&!d.retain&&!s.v5!.retainOnce.includes(c.uid);
    if(choice.kind==="discount")return !d.unplayable&&d.cost>0;
    return true;
  });
}
export function validateHandChoice(db:ContentDb,s:BattleState,sourceUid:number,pickUid?:number):string|null{
  const source=s.hand.find(c=>c.uid===sourceUid),choice=source?effectiveCard(db,s,source).handChoice:undefined;
  if(!choice)return pickUid===undefined?null:"這張牌不需要選擇其他手牌";
  if(!s.v5)return "此戰鬥不支援選擇手牌";
  const options=eligibleHandChoices(db,s,sourceUid);
  if(options.length===0)return pickUid===undefined?null:"沒有可選的手牌";
  return options.some(c=>c.uid===pickUid)?null:"請選擇有效的另一張手牌";
}

/** The caller validates against the untouched pre-play state before cloning, spending qi, or advancing RNG. */
export function applyHandChoice(ctx:Ctx,choice:HandChoice|undefined,pickUid:number|undefined):void{
  const s=ctx.s;
  if(!choice||!s.v5||pickUid===undefined)return;
  const c=s.hand.find(card=>card.uid===pickUid);
  if(!c)throw Error("selected hand card vanished before resolution");
  switch(choice.kind){
    case "discard":
      discardOne(ctx,c,(def:CardDef)=>resolveEffects(ctx,{card:def,actor:actorFor(s,def),target:null,chainBonus:0}));
      break;
    case "exhaust":
      s.hand=s.hand.filter(card=>card.uid!==pickUid);s.exhaust.push(c);v4Exhausted(ctx,1);
      break;
    case "retain":s.v5.retainOnce.push(pickUid);break;
    case "discount":{
      const cost=effectiveCard(ctx.db,s,c).cost;
      const amount=Math.max(0,Math.min(cost,Math.floor(choice.amount)));
      if(amount>0)s.v5.discounts[pickUid]=(s.v5.discounts[pickUid]??0)+amount;
      break;
    }
  }
}