import {describe,it,expect} from "vitest";
import {GAME_DB} from "../../src/content";
import {startBattle,playCard,endTurn,effectiveCard} from "../../src/core/battle";
import {eligibleHandChoices} from "../../src/core/battle/handChoice";
import {trialDb} from "../../src/core/trial/run";
import type {BattleState,CardDef,HandChoice} from "../../src/core/types";
const base=trialDb(GAME_DB,true,"v3","v4");
function setup(kind:HandChoice,enabled=true){
 const choice:CardDef={...base.cards.tr_guard!,id:"qa_choice",name:"Hand choice QA",cost:1,effects:[{kind:"block",amount:4}],handChoice:kind};
 const db={...base,cards:{...base.cards,qa_choice:choice}};
 const b=startBattle(db,{seed:5,party:[{charId:"li_xiaoyao",hp:62,maxHp:62}],deck:Array.from({length:10},(_,i)=>({uid:i+1,defId:"tr_strike",upgraded:false})),enemies:["trial_mask"]}).state;
 b.hand=["qa_choice","tr_strike","tr_v4_t_paperstep","tr_guard"].map((defId,i)=>({defId,uid:100+i,upgraded:false}));b.draw=Array.from({length:12},(_,i)=>({defId:"tr_strike",uid:200+i,upgraded:false}));b.discard=[];b.exhaust=[];b.nextUid=300;b.qi=3;b.maxQi=3;b.enemies[0]!.hp=b.enemies[0]!.maxHp=999;
 if(enabled){b.v5={retainOnce:[],discounts:{}};b.v4={tally:{cards:0,attacks:0,discards:0},fires:0};}
 return {b,db};
}
const has=(b:BattleState,where:"hand"|"discard"|"exhaust",uid:number)=>b[where].some(c=>c.uid===uid);
describe("Phase B atomic hand selection",()=>{
 it("rejects missing, source, nonexistent and unexpected choice without mutation",()=>{
  const {b,db}=setup({kind:"exhaust"});const original=JSON.stringify(b);
  expect(eligibleHandChoices(db,b,100).map(c=>c.uid)).toEqual([101,102,103]);
  for(const pick of [undefined,100,999])expect(()=>playCard(db,b,100,null,pick)).toThrow();
  expect(()=>playCard(db,b,101,0,102)).toThrow();expect(JSON.stringify(b)).toBe(original);
 });
 it("chosen discard triggers the actual onDiscard only once and pays once",()=>{
  const {b,db}=setup({kind:"discard"});const r=playCard(db,b,100,null,102).state;
  expect(has(r,"discard",102)).toBe(true);expect(has(r,"hand",101)).toBe(true);expect(r.hand.length).toBe(3);expect(r.qi).toBe(2);expect(r.v4!.tally.discards).toBe(1);
  expect(()=>playCard(db,r,100,null,102)).toThrow();
 });
 it("chosen exhaust is deterministic and other cards stay in hand",()=>{
  const {b,db}=setup({kind:"exhaust"});const r=playCard(db,b,100,null,101).state;
  expect(has(r,"exhaust",101)).toBe(true);expect(has(r,"hand",102)).toBe(true);expect(r.qi).toBe(2);expect(r.v4!.tally.discards).toBe(0);expect(playCard(db,b,100,null,101).state).toEqual(r);
 });
 it("retains the selected UID into exactly the next turn",()=>{
  const {b,db}=setup({kind:"retain"});const r=playCard(db,b,100,null,101).state;
  expect(r.v5!.retainOnce).toEqual([101]);const next=endTurn(db,r).state;
  expect(has(next,"hand",101)).toBe(true);expect(has(next,"discard",102)).toBe(true);expect(next.v5!.retainOnce).toEqual([]);
  expect(has(endTurn(db,next).state,"discard",101)).toBe(true);
 });
 it("discount applies to the selected instance, is consumed on play, and expires at turn end",()=>{
  const {b,db}=setup({kind:"discount",amount:2});const r=playCard(db,b,100,null,101).state;
  expect(effectiveCard(db,r,r.hand.find(c=>c.uid===101)!).cost).toBe(0);expect(effectiveCard(db,r,r.hand.find(c=>c.uid===103)!).cost).toBe(1);
  const played=playCard(db,r,101,0).state;expect(played.qi).toBe(2);expect(played.v5!.discounts).toEqual({});expect(endTurn(db,r).state.v5!.discounts).toEqual({});
 });
 it("empty options can resolve the base effect without selection; old mode rejects hand-choice card",()=>{
  const {b,db}=setup({kind:"retain"});b.hand=b.hand.slice(0,1);expect(playCard(db,b,100,null).state.qi).toBe(2);
  const old=setup({kind:"retain"},false);expect(()=>playCard(old.db,old.b,100,null,101)).toThrow();
 });
});