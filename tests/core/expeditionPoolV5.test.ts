import {describe,it,expect} from "vitest";
import {GAME_DB} from "../../src/content";
import {createTrial,trialAction,trialDb,type TrialState} from "../../src/core/trial/run";
import {poolV4Offerable,poolV4Rewards,stockPoolV4Shop} from "../../src/core/trial/expeditionPoolV4";
import {poolV5Cards,POOL_V5_CARD_IDS} from "../../src/core/trial/expeditionPoolV5Cards";
import {parseExpeditionSnapshot} from "../../src/core/trial/expeditionSnapshot";
import {EXPEDITION_V4_CHECKPOINT_KEY,EXPEDITION_V5_CHECKPOINT_KEY,persistExpeditionV4Snapshot,persistExpeditionV5Snapshot,loadExpeditionV4Checkpoint,loadExpeditionV5Checkpoint,persistExpeditionSnapshot} from "../../src/core/trial/expeditionCheckpoint";
const create=(pool:"v4"|"v5",build:"blade"|"talisman"="blade",seed=6)=>createTrial(GAME_DB,seed,build,"expedition",0,"v2","v2","epic","v3",pool);
const official=trialDb(GAME_DB,true);
const v5db=trialDb(GAME_DB,true,"v3","v5");
const battle=(pool:"v4"|"v5")=>{const s=create(pool);return trialAction(GAME_DB,s,{type:"travel",node:s.expedition!.map.rows[0]![0]!.exits[0]!});};
const round=(s:TrialState)=>parseExpeditionSnapshot(JSON.parse(JSON.stringify({...s,events:[]})),official);
const storage=()=>{const m=new Map<string,string>();return {m,getItem:(k:string)=>m.get(k)??null,setItem:(k:string,v:string)=>{m.set(k,v);},removeItem:(k:string)=>{m.delete(k);}};};
describe("Phase B v5 pool isolation",()=>{
 it("all six choice cards exist only in v5, correct class and real shop/reward offer",()=>{
  expect(()=>createTrial(GAME_DB,1,"blade","expedition",0,"v2","v2","standard",undefined,"v5")).toThrow();const seen=new Set<string>();const cards=poolV5Cards();expect(Object.keys(cards)).toHaveLength(6);
  for(const build of ["blade","talisman"] as const){const old=trialDb(GAME_DB,true,"v3","v4");for(const id of [...POOL_V5_CARD_IDS[build],...POOL_V5_CARD_IDS.neutral]){expect(old.cards[id]).toBeUndefined();expect(v5db.cards[id]?.handChoice).toBeDefined();expect(poolV4Offerable(build,"v4")).not.toContain(id);expect(poolV4Offerable(build,"v5")).toContain(id);}
    for(let seed=0;seed<96;seed++){const oldState=create("v4",build,seed),s=create("v5",build,seed);s.floor=3;oldState.floor=3;const offers=[...poolV4Rewards(s,"normal",v5db.cards).choices,...stockPoolV4Shop(s,v5db.cards).offers.map(o=>o.id)];offers.forEach(id=>{if(id.startsWith("tr_v5_"))seen.add(id);});expect(offers.every(id=>poolV4Offerable(build,"v5").includes(id))).toBe(true);expect(stockPoolV4Shop(oldState,old.cards).offers.every(o=>!o.id.startsWith("tr_v5_"))).toBe(true);}
  }
  expect([...seen].sort()).toEqual(Object.keys(cards).sort());
 });
 it("v4 and v5 save keys are disjoint and exact, v4 cannot receive v5 cards or battle state",()=>{
  const old=battle("v4"),s=battle("v5"),store=storage();expect(s.battle?.v5).toEqual({retainOnce:[],discounts:{}});expect(old.battle?.v5).toBeUndefined();
  expect(persistExpeditionV4Snapshot(GAME_DB,store,old)).toBe(true);expect(persistExpeditionV5Snapshot(GAME_DB,store,s)).toBe(true);
  expect(persistExpeditionSnapshot(GAME_DB,store,s)).toBe(false);expect(persistExpeditionV4Snapshot(GAME_DB,store,s)).toBe(false);expect(persistExpeditionV5Snapshot(GAME_DB,store,old)).toBe(false);
  expect([...store.m.keys()]).toEqual([EXPEDITION_V4_CHECKPOINT_KEY,EXPEDITION_V5_CHECKPOINT_KEY]);expect(loadExpeditionV4Checkpoint(GAME_DB,store)?.state).toEqual({...old,events:[]});expect(loadExpeditionV5Checkpoint(GAME_DB,store)?.state).toEqual({...s,events:[]});
  const bad=structuredClone(old);bad.battle!.v5={retainOnce:[],discounts:{}};expect(round(bad)).toBeNull();
  const bad2=structuredClone(s);bad2.battle!.v5!.retainOnce=[999999];expect(round(bad2)).toBeNull();
  const badDiscount=structuredClone(s);badDiscount.battle!.v5!.discounts[badDiscount.battle!.hand[0]!.uid]=20;expect(round(badDiscount)).toBeNull();
  const bad3=structuredClone(s);bad3.deck.push({defId:"tr_v5_t_exchange",uid:bad3.nextUid++,upgraded:false});expect(round(bad3)).toBeNull();
 });
 it("valid selection is settled atomically and resumed with chosen UID",()=>{
  let s=battle("v5");const b=s.battle!;b.hand.push({uid:b.nextUid++,defId:"tr_v5_b_meditate",upgraded:false});const source=b.hand.at(-1)!,other=b.hand[0]!;const old=JSON.stringify(s);
  expect(()=>trialAction(GAME_DB,s,{type:"play",uid:source.uid,target:null})).toThrow();expect(JSON.stringify(s)).toBe(old);
  s=trialAction(GAME_DB,s,{type:"play",uid:source.uid,target:null,pickUid:other.uid});expect(s.battle!.v5!.retainOnce).toEqual([other.uid]);expect(round(s)).toEqual({...s,events:[]});
 });
});