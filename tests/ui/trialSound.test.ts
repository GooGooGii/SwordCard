import {expeditionActTwoMap} from "../../src/core/trial/expeditionMap";
import {describe,it,expect} from "vitest";
import {createTrial,type TrialState} from "../../src/core/trial/run";
import {GAME_DB} from "../../src/content";
import {TRACKS} from "../../src/platform/music";
import {trialTrack,trialCueSound,trialInstantSound,trialDecisionSound,trialTerminalSound,trialRemainingSound} from "../../src/ui/trial/trialSound";
import type {BattleEvent} from "../../src/core/types";
const s=createTrial(GAME_DB,3,"blade","expedition",0,"v2","v2");
const phase=(p:TrialState["phase"],floor=4,track:TrialState["track"]="normal")=>({...s,phase:p,floor,track});
const party={side:"party",index:0} as const,enemy={side:"enemy",index:0} as const;
const damage=(amount:number,blocked=0):BattleEvent=>({type:"damage",target:enemy,source:party,amount,blocked,effective:"normal"});
describe("trial soundtrack scene director",()=>{
 it("selects original wuxia music by trial phase; keeps combat music for reward and elite",()=>{
  expect(trialTrack(null)).toBe("title");expect(trialTrack(phase("route"))).toBe("journey");expect(trialTrack(phase("battle"))).toBe("battle");
  expect(trialTrack(phase("battle",6,"elite"))).toBe("trial-elite");expect(trialTrack(phase("loot",6,"elite"))).toBe("trial-elite");expect(trialTrack(phase("relic",6,"elite"))).toBe("trial-elite");expect(trialTrack(phase("battle",11))).toBe("boss");
  expect(trialTrack(phase("shop"))).toBe("suzhou");expect(trialTrack(phase("camp"))).toBe("butterfly");expect(trialTrack(phase("event"))).toBe("cave");expect(trialTrack(phase("won"))).toBe("ending");expect(trialTrack(phase("lost"))).toBe("sad");
  for(const p of ["route","battle","loot","reward","relic","camp","shop","event","won","lost"] as const)expect(TRACKS[trialTrack(phase(p))]).toBeDefined();expect(TRACKS["trial-elite"]).toBeDefined();const act2={...phase("battle"),expedition:{...s.expedition!,length:"long" as const,map:expeditionActTwoMap(s.seed)}};expect(trialTrack(act2)).toBe("trial-act-two-battle");expect(TRACKS[trialTrack(act2)]).toBeDefined();
 });
 it("separates anticipation, contact, parry, counter, spell, potion and death",()=>{
  expect(trialCueSound({kind:"enemy",attackPhase:"windup",attackMotion:"attack"})).toBe("trial-slash");
  expect(trialCueSound({kind:"enemy",attackPhase:"windup",attackMotion:"cast"})).toBe("trial-cast");
  expect(trialCueSound({kind:"hit",damageAmount:7,attackPhase:"impact"})).toBe("trial-impact");
  expect(trialCueSound({kind:"hit",damageAmount:12,attackPhase:"impact"})).toBe("trial-heavy");
  expect(trialCueSound({kind:"hit",counter:true,text:"反擊 −5",damageAmount:5})).toBe("trial-counter");
  expect(trialCueSound({kind:"blocked",counter:true})).toBe("trial-parry");expect(trialCueSound({kind:"hit",damageAmount:1,lethal:true})).toBe("trial-heavy");expect(trialCueSound({kind:"guard"})).toBe("block");expect(trialCueSound({kind:"effect",text:"破勢"})).toBe("break");expect(trialCueSound({kind:"potion"})).toBe("trial-potion");expect(trialCueSound({kind:"fall",at:party})).toBe("downed");expect(trialCueSound({kind:"fall",at:enemy})).toBeNull();
 });
 it("reduced motion still gives one real-event sound, even with multiple hits",()=>{
  expect(trialInstantSound([damage(5),damage(6)])).toBe("trial-impact");expect(trialInstantSound([damage(5),damage(14)])).toBe("trial-heavy");
  expect(trialInstantSound([damage(0,6)])).toBe("trial-parry");expect(trialInstantSound([{type:"heal",target:party,amount:5}])).toBe("heal");
  expect(trialInstantSound([{type:"downed",target:party}])).toBe("downed");expect(trialInstantSound([{type:"summon",target:enemy}])).toBe("trial-cast");expect(trialInstantSound([])).toBeNull();
 });
 it("terminal feedback only follows battle and fast-forward prioritizes remaining contact",()=>{
  expect(trialTerminalSound("battle","won")).toBe("victory");expect(trialTerminalSound("battle","loot")).toBe("victory");expect(trialTerminalSound("battle","lost")).toBe("defeat");expect(trialTerminalSound(null,"loot")).toBeNull();expect(trialTerminalSound("loot","loot")).toBeNull();
  expect(trialRemainingSound([{kind:"enemy",attackPhase:"windup"},{kind:"hit",damageAmount:14}])).toBe("trial-heavy");
 });
 it("only successful meaningful decisions get sound",()=>{
  expect(trialDecisionSound({type:"loot",choice:"coins"})).toBe("coin");expect(trialDecisionSound({type:"relic",relic:"venom"})).toBe("strong");expect(trialDecisionSound({type:"camp",choice:"rest"})).toBe("heal");expect(trialDecisionSound({type:"reward",card:null})).toBeNull();
 });
});