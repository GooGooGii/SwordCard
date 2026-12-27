import {describe,it,expect} from "vitest";
import {GAME_DB} from "../../src/content";
import {startBattle,playCard,canPlay} from "../../src/core/battle";
import {cardDef} from "../../src/core/cards";
import {trialDb} from "../../src/core/trial/run";
import {CLASS_CARD_IDS,CLASS_PROFILES,CLASS_REWARDS,classCards,isExpeditionClassCard} from "../../src/core/trial/expeditionClasses";
import type {BattleState} from "../../src/core/types";
const base=trialDb(GAME_DB,true),db={...base,cards:{...base.cards,...classCards()}};
function play(id:string,upgraded=false,setup?:(b:BattleState)=>void){
 const s=startBattle(db,{seed:7,party:[{charId:"li_xiaoyao",hp:54,maxHp:62}],deck:[{uid:1,defId:"tr_strike",upgraded:false}],enemies:["trial_sprout","trial_mask"]}).state;
 for(const e of s.enemies){e.hp=e.maxHp=200;e.block=0;}
 s.qi=3;s.hand=[{uid:100,defId:id,upgraded}];s.draw=[{uid:101,defId:"tr_strike",upgraded:false}];s.discard=[];s.nextUid=102;
 setup?.(s);const target=db.cards[id]!.target==="enemy"?0:null;expect(canPlay(db,s,100,target)).toBeFalsy();
 return playCard(db,s,100,target);
}
const id=(k:string)=>"tr_class_"+k;
describe("new-only class data and real engine effects",()=>{
 it("has distinct owned pools and actual cards, not legacy database contamination",()=>{
  const defs=classCards(),all=Object.keys(defs);expect(all).toHaveLength(12);expect(new Set(Object.values(defs).map(c=>c.art)).size).toBe(12);
  for(const k of ["blade","talisman"] as const){expect(CLASS_CARD_IDS[k]).toHaveLength(6);expect(CLASS_PROFILES[k].starter).toHaveLength(10);expect(CLASS_REWARDS[k].every(c=>!!db.cards[c])).toBe(true);for(const c of CLASS_CARD_IDS[k]){expect(CLASS_REWARDS[k]).toContain(c);expect(CLASS_REWARDS[k==="blade"?"talisman":"blade"]).not.toContain(c);expect(isExpeditionClassCard(c)).toBe(true);expect(base.cards[c]).toBeUndefined();expect(GAME_DB.cards[c]).toBeUndefined();expect(cardDef(db,c,true).effects).not.toEqual(defs[c]!.effects);}}
  defs[id("b_store")]!.effects.length=0;expect(classCards()[id("b_store")]!.effects).toHaveLength(2);
 });
 it("藏鋒 receives defense and edge, 燕返 spends no qi",()=>{
  const a=play(id("b_store"),true).state;expect(a.party[0]!.block).toBe(6);expect(a.stacks?.trial_edge).toBe(3);expect(a.qi).toBe(2);
  const b=play(id("b_swallow"),true).state;expect(b.qi).toBe(3);expect(b.stacks?.trial_edge).toBe(1);expect(b.enemies[0]!.hp).toBe(195);
 });
 it("斬浪 exhausts edge only once across all targets while 凌風式 preserves it",()=>{
  const a=play(id("b_wave"),true,s=>s.stacks={trial_edge:3}).state;expect(a.enemies.map(e=>e.hp)).toEqual([186,186]);expect(a.stacks?.trial_edge).toBe(0);expect(a.qi).toBe(1);
  const b=play(id("b_wind"),true,s=>s.stacks={trial_edge:3}).state;expect(b.enemies[0]!.hp).toBe(188);expect(b.stacks?.trial_edge).toBe(3);
 });
 it("裂甲 applies vulnerability and 護劍 draws real card while blocking",()=>{
  const a=play(id("b_crack"),true).state;expect(a.enemies[0]!.hp).toBe(183);expect(a.enemies[0]!.status.vulnerable).toBe(3);
  const b=play(id("b_ward"),true).state;expect(b.party[0]!.block).toBe(9);expect(b.hand.map(c=>c.uid)).toContain(101);
 });
 it("紙燕符 builds ink without energy, and 鎖魂符 independently poisons and weakens",()=>{
  const a=play(id("t_paper"),true).state;expect(a.qi).toBe(3);expect(a.stacks?.trial_ink).toBe(1);expect(a.enemies[0]!.hp).toBe(195);
  const b=play(id("t_lock"),true).state;expect(b.enemies[0]!.status.poison).toBe(3);expect(b.enemies[0]!.status.weak).toBe(3);
 });
 it("渡厄符 cleanses poison, gains block and draws, 凝符式 sets up future spells",()=>{
  const a=play(id("t_ward"),true,s=>{s.party[0]!.status.poison=5;}).state;expect(a.party[0]!.block).toBe(16);expect(a.party[0]!.status.poison).toBe(0);expect(a.hand.map(c=>c.uid)).toContain(101);
  const b=play(id("t_ritual"),true).state;expect(b.stacks?.trial_ink).toBe(4);expect(b.party[0]!.block).toBe(7);
 });
 it("墨雨 uses ink for both foes; 破煞 consumes enemy poison but preserves caster ink",()=>{
  const a=play(id("t_rain"),true,s=>s.stacks={trial_ink:3}).state;expect(a.enemies.map(e=>e.hp)).toEqual([186,186]);expect(a.stacks?.trial_ink).toBe(0);
  const b=play(id("t_break"),true,s=>{s.enemies[0]!.status.poison=7;s.stacks={trial_ink:3};}).state;expect(b.enemies[0]!.hp).toBe(173);expect(b.enemies[0]!.status.poison).toBe(0);expect(b.stacks?.trial_ink).toBe(3);
 });
});
