import {GAME_DB} from "../../src/content";
import {trialAction,trialAct,trialDisplayFloor,trialCanPlay,type TrialAction,type TrialBuild,type TrialState} from "../../src/core/trial/run";
import {botAction,newGoldenRun,fnv} from "../../tests/core/expeditionGolden";
import {makePilot,score,deckAvg,db} from "./trial-long-pilot";
import type {CardDef,Effect} from "../../src/core/types";
import {poolV4Archetype} from "../../src/core/trial/expeditionPoolV4";
import {isPoolV4Card} from "../../src/core/trial/expeditionPoolV4Cards";

/** Policy audit only, not human-play telemetry. All variants share the engine, routes, combat planner, seed and event policy.
 * Varies only reward/shop picks so differences can be attributed to draft priorities, not stronger combat automation. */
export const DRAFT_POLICIES=["balanced","tempo","engine"] as const;
/** v4 adds an archetype-committed policy: after the first pick it prefers cards from the deck's most common archetype. */
export const V4_DRAFT_POLICIES=[...DRAFT_POLICIES,"archetype"] as const;
export type DraftPolicy=typeof V4_DRAFT_POLICIES[number];
export type DraftPool="v3"|"v4";
type Count={offered:number;taken:number;shopSeen:number;bought:number;handExposures:number;played:number;leftAtEnd:number;unusableAtEnd:number;winsWithCard:number;acquiredRuns:number};
const newCount=():Count=>({offered:0,taken:0,shopSeen:0,bought:0,handExposures:0,played:0,leftAtEnd:0,unusableAtEnd:0,winsWithCard:0,acquiredRuns:0});
const data=(id:string):CardDef=>db.cards[id]!;
function features(def:CardDef){let burst=0,guard=0,engine=0,draw=0;const walk=(list:readonly Effect[],w:number)=>{for(const e of list){switch(e.kind){case "damage":case "damage_all":burst+=e.amount*(e.hits??1)*(e.kind==="damage_all"?1.45:1);if(e.per)engine+=e.per.amount*3;break;case "block":guard+=e.amount;break;case "draw":draw+=e.amount;break;case "gain_qi":draw+=e.amount*2;break;case "stack":engine+=e.amount*2;break;case "strength":engine+=e.amount*3;break;case "apply":if(e.status==="poison")engine+=e.amount*1.4;else burst+=e.amount*.8;break;case "detonate":engine+=e.multiplier*3;break;case "counter":guard+=e.amount;engine+=e.amount*.5;break;case "execute":burst+=e.fallback*w;break;
  case "if":walk(e.then,w*.6);if(e.else)walk(e.else,w*.4);break;case "discard":draw+=(e.drawBonus??0)*w;engine+=.5*w;break;case "recall":draw+=e.count*w;engine+=e.count*w;break;case "keep_block":guard+=4*w;engine+=2*w;break;case "purge":guard+=e.blockEach*w;break;}}};
 walk(def.effects,1);if(isPoolV4Card(def.id)){engine+=2*(def.power?.triggers.length??0);if(def.onDiscard)engine+=1;}
 return {burst,guard,engine,draw};}
/** Deck's dominant archetype (v4 data plus the legacy map); undefined until the deck has one */
function lead(s:TrialState){const n=new Map<string,number>();for(const c of s.deck){const a=poolV4Archetype(c.defId);if(a)n.set(a,(n.get(a)??0)+1);}return [...n].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]))[0]?.[0];}
function value(s:TrialState,id:string,upgraded:boolean,policy:DraftPolicy){const base=score(id,upgraded);if(policy==="balanced")return base;
 if(policy==="archetype"){const a=poolV4Archetype(id),l=lead(s);return base+(a&&a===l?1.2:a&&!l?.6:0);}const d=data(id);const f=features(d);const early=trialDisplayFloor(s)<=8?1:0;const deck=s.deck.map(c=>features(data(c.defId)));const n=Math.max(1,deck.length);const burst=deck.reduce((a,b)=>a+b.burst,0)/n;const guard=deck.reduce((a,b)=>a+b.guard,0)/n;const weak=s.hp<s.maxHp*.55;const immediateWeight=early?.35:.2;const safety=guard<2.5||weak?.38:.10;
 if(policy==="tempo")return base+f.burst*immediateWeight+f.draw*.75+f.guard*safety-f.engine*.08-(d.cost>=2?.25:0);
 return base+f.engine*(early?.28:.48)+f.draw*.55+f.guard*safety+f.burst*(burst<3.5?.34:.10);
}
function choice(s:TrialState,seed:number,policy:DraftPolicy,pilot:{pilot:ReturnType<typeof makePilot>}):TrialAction{const base=botAction(s,seed,pilot);if(policy==="balanced"||!(s.phase==="reward"||s.phase==="shop"))return base;const avg=s.deck.reduce((sum,c)=>sum+value(s,c.defId,c.upgraded,policy),0)/Math.max(1,s.deck.length);if(s.phase==="reward"){const id=[...s.rewards].sort((a,b)=>value(s,b,false,policy)-value(s,a,false,policy))[0];return {type:"reward",card:id&&value(s,id,false,policy)>avg?id:null};}
 const item=[...s.shop!.offers].filter(x=>!x.sold&&x.price<=s.gold).sort((a,b)=>value(s,b.id,false,policy)-value(s,a.id,false,policy))[0];return item&&value(s,item.id,false,policy)>avg?{type:"shop",choice:"buy",card:item.id}:{type:"shop",choice:"leave"};}
export interface DraftRun {policy:DraftPolicy;build:TrialBuild;seed:number;won:boolean;floor:number;hp:number;moves:number;hash:number;rewardRows:number;skips:number;acquired:string[];counts:Record<string,Count>;byAct:Record<string,Count>}
export function auditDraftRun(seed:number,build:TrialBuild,policy:DraftPolicy,pool:DraftPool="v3"):DraftRun{let s=newGoldenRun(pool==="v4"?"v4_33":"epic33",seed,build),moves=0,hash=fnv(JSON.stringify(s)),rewardRows=0,skips=0;const counts:Record<string,Count>={},byAct:Record<string,Count>={},acquired=new Set<string>(),seenShop=new Set<string>();const pilot={pilot:makePilot(true,()=>{throw Error("planner mismatch")})};
 const inc=(id:string,k:keyof Count,act:number)=>{(counts[id]??=newCount())[k]++;(byAct[`${act}:${id}`]??=newCount())[k]++;};
 while(!["won","lost"].includes(s.phase)&&moves++<8000){const a=choice(s,seed,policy,pilot);const act=trialAct(s);
  if(s.phase==="reward"&&a.type==="reward"){rewardRows++;for(const id of new Set(s.rewards))inc(id,"offered",act);if(a.card){inc(a.card,"taken",act);acquired.add(a.card);}else skips++;}
  if(s.phase==="shop"&&a.type==="shop"){const key=`${act}:${s.floor}`;if(!seenShop.has(key)){seenShop.add(key);for(const o of s.shop!.offers.filter(x=>!x.sold))inc(o.id,"shopSeen",act);}if(a.choice==="buy"){inc(a.card,"bought",act);acquired.add(a.card);}}
  if(s.battle&&a.type==="play"){const c=s.battle.hand.find(c=>c.uid===a.uid);if(c)inc(c.defId,"played",act);}
  if(s.battle&&a.type==="endTurn"){for(const c of s.battle.hand){inc(c.defId,"leftAtEnd",act);const d=data(c.defId);const targetIds=d.target==="enemy"?s.battle.enemies.map((e,i)=>e.dead?null:i).filter((x):x is number=>x!==null):[null];if(targetIds.every(t=>!!trialCanPlay(db,s.battle!,c.uid,t)))inc(c.defId,"unusableAtEnd",act);}}
  const prev=s;s=trialAction(GAME_DB,s,a);if(s.battle){const prior=prev.battle?.hand??[];for(const c of s.battle.hand){if(!prior.some(x=>x.uid===c.uid)||!prev.battle)inc(c.defId,"handExposures",trialAct(s));}}
  hash=fnv(JSON.stringify(s),hash);
 }
 if(moves>=8000)throw Error("draft policy hit move limit");for(const id of acquired){(counts[id]??=newCount()).acquiredRuns++;if(s.phase==="won")counts[id]!.winsWithCard++;}return {policy,build,seed,won:s.phase==="won",floor:trialDisplayFloor(s),hp:s.hp,moves,hash,rewardRows,skips,acquired:[...acquired],counts,byAct};}
export function summarizeDraftRuns(rows:DraftRun[]){const counts:Record<string,Count>={},byAct:Record<string,Count>={};for(const r of rows)for(const [src,dst] of [[r.counts,counts],[r.byAct,byAct]] as const)for(const [id,c] of Object.entries(src)){const v=dst[id]??=newCount();for(const k of Object.keys(c) as (keyof Count)[])v[k]+=c[k];}return {runs:rows.length,wins:rows.filter(r=>r.won).length,rewardRows:rows.reduce((n,r)=>n+r.rewardRows,0),skips:rows.reduce((n,r)=>n+r.skips,0),distinctPicked:Object.keys(counts).filter(id=>counts[id]!.taken+counts[id]!.bought>0).length,counts,byAct};}
