import {describe,it,expect} from "vitest";
import {startBattle,endTurn} from "../../src/core/battle";
import {trialDb} from "../../src/core/trial/run";
import {GAME_DB} from "../../src/content";
import {ACT_TWO_ENEMY} from "../../src/core/trial/expeditionActTwo";
import {trialFrames} from "../../src/ui/trial/trialPlayback";
const db=trialDb(GAME_DB,true),deck=Array.from({length:10},(_,i)=>({uid:i+1,defId:"tr_strike",upgraded:false}));
const make=(enemies:string[])=>startBattle(db,{seed:5,party:[{charId:"li_xiaoyao",hp:62,maxHp:62}],deck,enemies}).state;
describe("second act summon playback",()=>{
 it("shows the actual caster and fresh wisp with true UID and starting HP",()=>{
  const b=make([ACT_TWO_ENEMY.shaman]);const step=endTurn(db,b);const frames=trialFrames(b,step,db,true);expect(step.events.some(e=>e.type==="summon")).toBe(true);
  expect(frames.length).toBeGreaterThan(1);const cast=frames.find(f=>f.cue.actor?.side==="enemy"&&f.cue.motion==="cast");expect(cast).toBeTruthy();expect(cast!.battle.enemies).toHaveLength(1);
  const spawn=frames.find(f=>f.cue.summon);expect(spawn).toBeTruthy();expect(spawn!.battle.enemies).toHaveLength(2);expect(spawn!.battle.enemies[1]!.uid).toBe(step.state.enemies[1]!.uid);expect(spawn!.battle.enemies[1]!.defId).toBe(ACT_TWO_ENEMY.wisp);expect(spawn!.battle.enemies[1]!.hp).toBe(step.state.enemies[1]!.maxHp);
 });
 it("does not give the replacement a dead actor's UID or HP",()=>{
  const b=make([ACT_TWO_ENEMY.wisp,ACT_TWO_ENEMY.shaman]);b.enemies[0]!.hp=0;b.enemies[0]!.dead=true;const old=b.enemies[0]!.uid;const step=endTurn(db,b);const frames=trialFrames(b,step,db,true);const spawn=frames.find(f=>f.cue.summon);expect(spawn).toBeTruthy();expect(spawn!.battle.enemies[0]!.uid).not.toBe(old);expect(spawn!.battle.enemies[0]!.uid).toBe(step.state.enemies[0]!.uid);expect(spawn!.battle.enemies[0]!.dead).toBe(false);expect(frames[0]!.battle.enemies[0]!.dead).toBe(true);
 });
});