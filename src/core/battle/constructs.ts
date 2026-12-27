import type {ConstructKind,ConstructSlot,MechanistBattle} from "../types";
import {checkOutcome,partyRef,type Ctx} from "./context";
import {drawCards,hitEnemy} from "./mechanics";
import {aliveEnemies} from "./setup";
import {varietyConstructRelease} from "./varietyRelics";

/** 1.34 isolated prototype. No existing battle invokes these functions or gains v6 automatically. */
export const CONSTRUCT_CAPACITY_MIN=3,CONSTRUCT_CAPACITY_MAX=5,CONSTRUCT_TUNE_MAX=3;
export const CONSTRUCT_NAMES:Record<ConstructKind,string>={wood:"木衛",lantern:"靈燈",wheel:"風輪"};
export const newMechanistBattle=():MechanistBattle=>({slots:[],capacity:3,tune:0,nextUid:1});
const validKinds=new Set<ConstructKind>(["wood","lantern","wheel"]);
function block(ctx:Ctx,amount:number){const m=ctx.s.party[0];if(!m||m.downed)return;m.block+=amount;ctx.events.push({type:"block",target:partyRef(0),amount});}
function damage(ctx:Ctx,amount:number){const front=aliveEnemies(ctx.db,ctx.s)[0];if(front===undefined)return;hitEnemy(ctx,front,{base:amount,attacker:null,sourceIndex:null});checkOutcome(ctx);}
function releaseEffect(ctx:Ctx,c:ConstructSlot){const tune=ctx.s.v6!.tune;switch(c.kind){case "wood":block(ctx,6+tune);break;case "lantern":damage(ctx,5+tune);break;case "wheel":ctx.s.qi=Math.min(9,ctx.s.qi+1);drawCards(ctx,1);break;}}
/** Removal before release; the oldest entry is index 0. No RNG change for invalid/empty choice. */
export function releaseConstruct(ctx:Ctx,index=0):boolean{
 const v=ctx.s.v6;if(!v||ctx.s.outcome!=="ongoing"||!Number.isInteger(index)||index<0||index>=v.slots.length)return false;
 const [c]=v.slots.splice(index,1);if(!c)return false;ctx.events.push({type:"construct",action:"release",uid:c.uid,kind:c.kind,state:structuredClone(v)});varietyConstructRelease(ctx);releaseEffect(ctx,c);return true;
}
/** Full capacity necessarily releases the oldest before replacing it; terminal release can't spawn another slot. */
export function deployConstruct(ctx:Ctx,kind:ConstructKind):boolean{
 const v=ctx.s.v6;if(!v||!validKinds.has(kind)||ctx.s.outcome!=="ongoing")return false;
 if(v.slots.length>=v.capacity)releaseConstruct(ctx,0);
 if(ctx.s.outcome!=="ongoing")return true;
 const c:ConstructSlot={uid:v.nextUid++,kind,ticks:kind==="wheel"?1:0};v.slots.push(c);ctx.events.push({type:"construct",action:"deploy",uid:c.uid,kind:c.kind,state:structuredClone(v)});return true;
}
/** The live engine will call start after ordinary draw; end before the opponents execute. */
export function pulseConstructs(ctx:Ctx,phase:"start"|"end"):void{
 const v=ctx.s.v6;if(!v)return;
 for(const c of v.slots){if(ctx.s.outcome!=="ongoing")break;
  if(phase==="start"&&c.kind==="wheel"){c.ticks=(c.ticks+1)%2;if(c.ticks===0){ctx.events.push({type:"construct",action:"pulse",uid:c.uid,kind:c.kind,state:structuredClone(v)});drawCards(ctx,1);}continue;}
  if(phase!=="end"||c.kind==="wheel")continue;
  ctx.events.push({type:"construct",action:"pulse",uid:c.uid,kind:c.kind,state:structuredClone(v)});if(c.kind==="wood")block(ctx,2+v.tune);else damage(ctx,2+v.tune);
 }
}
export function tuneConstructs(ctx:Ctx,amount:number):boolean{
 const v=ctx.s.v6;if(!v||!Number.isFinite(amount)||amount<0)return false;v.tune=Math.min(CONSTRUCT_TUNE_MAX,v.tune+Math.floor(amount));ctx.events.push({type:"construct",action:"tune",uid:null,kind:null,state:structuredClone(v)});return true;
}
export function expandConstructs(ctx:Ctx):boolean{
 const v=ctx.s.v6;if(!v||v.capacity>=CONSTRUCT_CAPACITY_MAX)return false;v.capacity++;ctx.events.push({type:"construct",action:"expand",uid:null,kind:null,state:structuredClone(v)});return true;
}
/** Rotate the next release to the back without triggering it. */
export function rotateConstructs(ctx:Ctx):boolean{
 const v=ctx.s.v6;if(!v||v.slots.length<2||ctx.s.outcome!=="ongoing")return false;
 const c=v.slots.shift()!;v.slots.push(c);ctx.events.push({type:"construct",action:"rotate",uid:c.uid,kind:c.kind,state:structuredClone(v)});return true;
}
