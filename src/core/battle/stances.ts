/** Fourth-class isolated reducer primitives. Nothing in legacy combat receives this state. */
import type {Effect} from "../types";
import type {Ctx} from "./context";
import {drawCards} from "./mechanics";
import {varietyEnterWrath} from "./varietyRelics";
export type MartialStance="neutral"|"calm"|"wrath"|"insight";
export interface MartialBattle { stance:MartialStance; insight:number; enlightenmentTurn:number|null; starterUsed:boolean }
export interface StanceChange { state:MartialBattle; qiGain:number; draw:number; changed:boolean }
export const INSIGHT_THRESHOLD=9;
export const newMartialBattle=():MartialBattle=>({stance:"neutral",insight:0,enlightenmentTurn:null,starterUsed:false});
export const attackStanceMultiplier=(stance:MartialStance|undefined):number=>stance==="wrath"?2:stance==="insight"?3:1;
export const incomingStanceMultiplier=(stance:MartialStance|undefined):number=>stance==="wrath"?2:1;
/** Leaving calm, not entering it, is the resource payout. A repeated stance is a true no-op. */
export function switchMartialStance(old:MartialBattle,next:MartialStance,turn:number):StanceChange{
 const empty={state:old,qiGain:0,draw:0,changed:false};
 if(old.stance===next)return empty;
 if(next==="insight"&&old.enlightenmentTurn===turn)return empty;
 const leaveCalm=old.stance==="calm",starter=leaveCalm&&!old.starterUsed;
 return {state:{...old,stance:next,starterUsed:old.starterUsed||starter,enlightenmentTurn:next==="insight"?turn:old.enlightenmentTurn},qiGain:(leaveCalm?2:0)+(next==="insight"?3:0),draw:starter?1:0,changed:true};
}
/** Carry excess, but never trigger two enlightenment entries during the same turn. */
export function gainMartialInsight(old:MartialBattle,amount:number,turn:number):StanceChange{
 if(!Number.isFinite(amount)||amount<=0)return {state:old,qiGain:0,draw:0,changed:false};
 const insight=Math.min(2*INSIGHT_THRESHOLD-1,old.insight+Math.floor(amount));
 const state={...old,insight};
 if(insight<INSIGHT_THRESHOLD||old.enlightenmentTurn===turn||old.stance==="insight")return {state,qiGain:0,draw:0,changed:false};
 return switchMartialStance({...state,insight:insight-INSIGHT_THRESHOLD},"insight",turn);
}
export function endMartialTurn(old:MartialBattle,turn:number):StanceChange{
 return old.stance==="insight"?switchMartialStance(old,"neutral",turn):{state:old,qiGain:0,draw:0,changed:false};
}
/** Predict only the stance at the first direct hit, without touching state or RNG. */
export function stanceAtFirstHit(old:MartialBattle|undefined,effects:readonly Effect[],turn:number):MartialStance|undefined{
 if(!old)return undefined;let state=old;
 for(const e of effects){if(e.kind==="damage"||e.kind==="damage_all")break;if(e.kind==="stance")state=switchMartialStance(state,e.stance,turn).state;if(e.kind==="insight")state=gainMartialInsight(state,e.amount,turn).state;}
 return state.stance;
}
/** Apply committed stance transition and publish a frame event; preview only uses the pure functions above. */
export function applyMartialChange(ctx:Ctx,change:StanceChange):void{
 const prev=ctx.s.v7;if(!prev||prev===change.state)return;
 ctx.s.v7=change.state;const qiBefore=ctx.s.qi;
 ctx.s.qi=Math.min(9,ctx.s.qi+change.qiGain);
 ctx.events.push({type:"stance",state:structuredClone(change.state),previous:prev.stance,qiGain:ctx.s.qi-qiBefore});
 if(prev.stance!=="wrath"&&change.state.stance==="wrath")varietyEnterWrath(ctx);
 if(change.draw)drawCards(ctx,change.draw);
}
