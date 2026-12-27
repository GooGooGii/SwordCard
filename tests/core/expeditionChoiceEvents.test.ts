import{describe,it,expect}from"vitest";
import{GAME_DB}from"../../src/content";
import{createTrial,trialDb,type TrialState}from"../../src/core/trial/run";
import{newEventSpec,describeDeckChoiceEvent,applyDeckChoiceEvent}from"../../src/core/trial/expeditionChoiceEvents";
import{choiceEventFixture}from"../../tools/qa/trial-choice-event-fixture";
import{trialAction}from"../../src/core/trial/run";
import{parseExpeditionSnapshot}from"../../src/core/trial/expeditionSnapshot";
const db=trialDb(GAME_DB,true,"v3","v5");
function fixture(id:string):TrialState{for(let seed=0;seed<200;seed++){const s=createTrial(GAME_DB,seed,"blade","expedition",0,"v2","v2","epic","v3","v5");s.phase="event";s.floor=5;s.gold=80;if(newEventSpec(s,"choice")?.id===id)return s;}throw Error("no event seed");}
describe("new opt-in event selection primitive",()=>{
 it("old modes do not change, opt-in event selection deterministic",()=>{const s=fixture("trialx_inkstone");expect(newEventSpec(s)).toBeNull();expect(describeDeckChoiceEvent(s,db)).toBeNull();expect(applyDeckChoiceEvent(s,db,"aid",s.deck[0]!.uid)).toBeNull();expect(describeDeckChoiceEvent(s,db,"choice")).toEqual(describeDeckChoiceEvent(structuredClone(s),db,"choice"));});
 it("transform has a real seeded replacement and no preview mutation",()=>{const s=fixture("trialx_inkstone"),old=JSON.stringify(s),uid=s.deck[0]!.uid;const view=describeDeckChoiceEvent(s,db,"choice")!;expect(view.choices[1]!.selection?.eligibleUids).toContain(uid);expect(JSON.stringify(s)).toBe(old);expect(()=>applyDeckChoiceEvent(s,db,"risk",undefined,"choice")).toThrow();expect(()=>applyDeckChoiceEvent(s,db,"risk",9999,"choice")).toThrow();const a=applyDeckChoiceEvent(s,db,"risk",uid,"choice")!,b=applyDeckChoiceEvent(structuredClone(s),db,"risk",uid,"choice")!;expect(a).toEqual(b);expect(a.hp).toBe(s.hp-6);expect(a.deck[0]!.defId).not.toBe(s.deck[0]!.defId);expect(a.deck[0]!.uid).not.toBe(uid);expect(a.deck.slice(1)).toEqual(s.deck.slice(1));expect(JSON.stringify(s)).toBe(old);});
 it("copy preserves selected upgrade; two identical cards remain unique UIDs",()=>{const s=fixture("trialx_mirror");s.deck[2]!.upgraded=true;const uid=s.deck[2]!.uid;const r=applyDeckChoiceEvent(s,db,"aid",uid,"choice")!;expect(r.deck.length).toBe(s.deck.length+1);expect(r.gold).toBe(s.gold-38);expect({...r.deck.at(-1),uid}).toEqual(s.deck[2]);expect(new Set(r.deck.map(c=>c.uid)).size).toBe(r.deck.length);expect(r.nextUid).toBeGreaterThan(r.deck.at(-1)!.uid);});
 it("upgrade and remove target exact UID, empty/last invalid, pass is free",()=>{const s=fixture("trialx_stele"),uid=s.deck[1]!.uid;const r=applyDeckChoiceEvent(s,db,"risk",uid,"choice")!;expect(r.deck[1]!.upgraded).toBe(true);expect(r.deck[0]!.upgraded).toBe(false);expect(r.hp).toBe(s.hp-7);const rm=applyDeckChoiceEvent(s,db,"aid",uid,"choice")!;expect(rm.deck.some(c=>c.uid===uid)).toBe(false);expect(rm.deck.length).toBe(s.deck.length-1);const scarce=structuredClone(s);scarce.gold=0;expect(()=>applyDeckChoiceEvent(scarce,db,"aid",uid,"choice")).toThrow();const one=structuredClone(s);one.deck=[one.deck[0]!];expect(describeDeckChoiceEvent(one,db,"choice")!.choices[0]!.disabled).toBe(true);expect(()=>applyDeckChoiceEvent(one,db,"aid",one.deck[0]!.uid,"choice")).toThrow();expect(applyDeckChoiceEvent(s,db,"pass",undefined,"choice")!.deck).toEqual(s.deck);expect(()=>applyDeckChoiceEvent(s,db,"pass",uid,"choice")).toThrow();});
});
describe('choice events in real expedition transitions',()=>{
 for(const pool of ['v5','v6','v7'] as const)for(const [id,choice] of [['trialx_inkstone','risk'],['trialx_mirror','aid'],['trialx_stele','aid'],['trialx_stele','risk']] as const)it(`${pool} ${id} ${choice} persists exact result and cannot repeat`,()=>{
  const s=choiceEventFixture(id,pool),db=trialDb(GAME_DB,true,'v3',pool),v=describeDeckChoiceEvent(s,db,'choice')!,uid=v.choices.find(x=>x.choice===choice)!.selection!.eligibleUids[0]!;
  expect(parseExpeditionSnapshot(s,db)).not.toBeNull();const original=structuredClone(s);
  expect(()=>trialAction(GAME_DB,s,{type:'event',choice,uid:999999})).toThrow();
  const next=trialAction(GAME_DB,s,{type:'event',choice,uid});expect(next.phase).toBe('route');expect(next.note.length).toBeGreaterThan(0);expect(s).toEqual(original);
  expect(next.deck).toEqual(applyDeckChoiceEvent(s,db,choice,uid,'choice')!.deck);
  expect(parseExpeditionSnapshot(next,db)).not.toBeNull();expect(()=>trialAction(GAME_DB,next,{type:'event',choice,uid})).toThrow();
  expect(trialAction(GAME_DB,structuredClone(s),{type:'event',choice,uid})).toEqual(next);
 });
 it('opt-in is rejected outside expanded pools and omitted in old save',()=>{const old=createTrial(GAME_DB,2,'blade','expedition',0,'v2','v2','epic','v3','v4');expect(old.expedition?.eventSet).toBeUndefined();expect(newEventSpec(old,'choice')).toBeNull();expect(()=>createTrial(GAME_DB,2,'blade','expedition',0,'v2','v2','epic','v3','v4','choice')).toThrow();});
});
