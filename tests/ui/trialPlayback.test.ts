import { describe, expect, it } from "vitest";
import { GAME_DB } from "../../src/content";
import { createTrial, resolveTrialCombat, trialDb } from "../../src/core/trial/run";
import { trialFrames } from "../../src/ui/trial/trialPlayback";

const db=trialDb(GAME_DB);
describe("trial playback",()=>{
  it("spends once and plays each hit using the engine's actual shield and HP deltas",()=>{
    const s=createTrial(GAME_DB,42,"blade");
    const b=s.battle!;
    b.enemies[0]!.block=6;
    b.hand[0]={uid:99,defId:"tr_split",upgraded:false};
    const result=resolveTrialCombat(db,s,{type:"play",uid:99,target:0});
    const frames=trialFrames(b,result.step,db,false);
    expect(frames.map(f=>f.cue.kind)).toEqual(["card","blocked","hit"]);
    expect(frames.map(f=>f.cue.motion)).toEqual(["attack","guard","hit"]);
    expect(frames.map(f=>f.cue.damageAmount)).toEqual([undefined,0,4]);
    expect(frames[0]!.cue.attackPhase).toBe("windup");
    expect(frames[1]!.cue).toMatchObject({attackPhase:"impact",attackActor:{side:"party",index:0}});
    expect(frames[2]!.cue).toMatchObject({attackPhase:"impact2",attackActor:{side:"party",index:0},attackMotion:"attack"});
    expect(frames[0]!.cue.actor).toMatchObject({side:"party",index:0});
    expect(frames[2]!.cue.at).toMatchObject({side:"enemy",index:0});
    expect(frames.map(f=>[f.battle.enemies[0]!.hp,f.battle.enemies[0]!.block])).toEqual([[24,6],[24,1],[20,0]]);
    expect(frames[2]!.cue.detail).toBe("擋下 1");
    expect(frames.every(f=>f.battle.qi===2&&!f.battle.hand.some(c=>c.uid===99))).toBe(true);
    expect(b.enemies[0]).toMatchObject({hp:24,block:6});
    expect(result.next.battle?.enemies[0]).toMatchObject({hp:20,block:0});
  });

  it("holds the defeated actor on screen at zero HP before showing results",()=>{
    const s=createTrial(GAME_DB,42,"blade"),b=s.battle!;
    b.enemies[0]!.hp=1;
    b.hand[0]={uid:99,defId:"tr_strike",upgraded:false};
    const {step,next}=resolveTrialCombat(db,s,{type:"play",uid:99,target:0});
    const frames=trialFrames(b,step,db,false);
    const hit=frames.find(f=>f.cue.kind==="hit");
    expect(hit?.battle.enemies[0]).toMatchObject({hp:0,dead:false});
    expect(hit?.cue.lethal).toBe(true);
    expect(frames.at(-1)?.cue.kind).toBe("fall");
    expect(frames.at(-1)?.cue.motion).toBe("fall");
    expect(frames.at(-1)?.battle.enemies[0]?.dead).toBe(false);
    expect(next).toMatchObject({phase:"loot",battle:null,loot:{coins:16}});
  });

  it("shows the end-turn hit against existing block before replenishing qi and drawing",()=>{
    const s=createTrial(GAME_DB,42,"blade"),b=s.battle!;
    b.party[0]!.block=8;b.qi=1;
    b.enemies[0]!.intent={...b.enemies[0]!.intent!,moveId:"root"};
    const {step}=resolveTrialCombat(db,s,{type:"endTurn"});
    const frames=trialFrames(b,step,db,true);
    expect(frames.map(f=>f.cue.kind)).toEqual(["enemy","enemy","blocked","friendly"]);
    expect(frames.map(f=>f.cue.motion)).toEqual([undefined,"attack","guard",undefined]);
    expect(frames[2]!.battle).toMatchObject({qi:1,hand:[],party:[{hp:62,block:2}]});
    expect(frames[3]!.battle).toMatchObject({qi:step.state.qi,hand:step.state.hand,party:[{hp:62,block:0}]});
  });
  it("attributes consecutive direct hits across intervening events but never animates a null poison source",()=>{
    const s=createTrial(GAME_DB,42,"blade"),b=s.battle!;
    const hero={side:"party",index:0} as const,foe={side:"enemy",index:0} as const;
    const before=JSON.stringify(b);
    const frames=trialFrames(b,{state:b,events:[
      {type:"card_played",uid:99,defId:"tr_split",actor:hero,target:foe},
      {type:"status",target:foe,status:"weak",amount:1},
      {type:"damage",target:foe,amount:2,blocked:0,effective:"normal",source:hero},
      {type:"damage",target:foe,amount:1,blocked:0,effective:"normal",source:null},
      {type:"damage",target:foe,amount:2,blocked:0,effective:"normal",source:hero},
    ]},db,false);
    const effects=frames.filter(f=>f.cue.kind==="hit");
    expect(effects.map(f=>f.cue.attackPhase)).toEqual(["impact",undefined,"impact2"]);
    expect(effects[1]!.cue.attackActor).toBeUndefined();
    expect(effects[1]!.cue.motion).toBe("hit");
    expect(JSON.stringify(b)).toBe(before);
  });

  it("uses poison-caster motion only for the spell and preserves the grounded fall time in long sequences",()=>{
    const s=createTrial(GAME_DB,42,"blade"),b=s.battle!;
    const hero={side:"party",index:0} as const,foe={side:"enemy",index:0} as const;
    b.enemies[0]!.defId="expedition_venom_apothecary";
    const d=trialDb(GAME_DB,true);
    const frames=trialFrames(b,{state:b,events:[
      {type:"enemy_move",actor:foe,moveId:"venom_apothecary_mist",target:hero},
      {type:"damage",target:hero,amount:2,blocked:0,effective:"normal",source:foe},
      {type:"status",target:hero,status:"poison",amount:4},
      {type:"enemy_move",actor:foe,moveId:"venom_apothecary_ladle",target:hero},
      ...Array.from({length:9},()=>({type:"damage",target:hero,amount:9,blocked:0,effective:"normal",source:foe} as const)),
      {type:"downed",target:hero},
    ]},d,true);
    const actions=frames.filter(f=>f.cue.kind==="enemy"&&f.cue.actor);
    expect(actions.map(f=>f.cue.motion)).toEqual(["cast","attack"]);
    expect(frames.find(f=>f.cue.attackActor)?.cue.attackMotion).toBe("cast");
    expect(frames.at(-1)?.cue.motion).toBe("fall");
    expect(frames.at(-1)?.ms).toBe(520);
    expect(frames.at(-1)?.battle.party[0]?.hp).toBe(0);
  });

  it("the marshal's three genuine damage beats have a single windup and three alternating strike cues",()=>{
    const s=createTrial(GAME_DB,42,"blade"),b=s.battle!;
    const hero={side:"party",index:0} as const,foe={side:"enemy",index:0} as const;
    b.enemies[0]!.defId="expedition_crimson_marshal";
    const frames=trialFrames(b,{state:b,events:[
      {type:"enemy_move",actor:foe,moveId:"crimson_marshal_flurry",target:hero},
      ...Array.from({length:3},()=>({type:"damage",target:hero,amount:4,blocked:0,effective:"normal",source:foe} as const)),
    ]},trialDb(GAME_DB,true),true);
    expect(frames.filter(f=>f.cue.attackPhase).map(f=>f.cue.attackPhase)).toEqual(["windup","impact","impact2","impact3"]);
    expect(frames.filter(f=>f.cue.kind==="hit").map(f=>f.battle.party[0]?.hp)).toEqual([58,54,50]);
    expect(b.party[0]?.hp).toBe(62);
  });


  it("projects genuine counter hits at the actual target without waiting for turn snap",()=>{
    const s=createTrial(GAME_DB,42,"blade"),b=s.battle!;
    const hero={side:"party",index:0} as const,foe={side:"enemy",index:0} as const;
    b.party[0]!.counter=5;b.party[0]!.block=10;b.enemies[0]!.hp=24;b.enemies[0]!.block=2;
    const final=structuredClone(b);final.party[0]!.counter=0;final.party[0]!.block=0;final.enemies[0]!.hp=16;final.enemies[0]!.block=0;
    const frames=trialFrames(b,{state:final,events:[
      {type:"damage",source:foe,target:hero,amount:0,blocked:5,effective:"normal"},
      {type:"counter",actor:hero,target:foe,amount:3},
      {type:"damage",source:foe,target:hero,amount:0,blocked:5,effective:"normal"},
      {type:"counter",actor:hero,target:foe,amount:5},
      {type:"turn_start",turn:2},
    ]},db,true);
    const strikes=frames.filter(f=>f.cue.text?.startsWith("反擊"));
    expect(strikes.map(f=>[f.battle.enemies[0]!.hp,f.battle.enemies[0]!.block])).toEqual([[21,0],[16,0]]);
    expect(strikes.every(f=>f.cue.attackActor?.side==="party"&&f.cue.attackPhase==="impact")).toBe(true);
    expect(frames.at(-1)!.battle.party[0]!.counter).toBe(0);expect(b.enemies[0]!.hp).toBe(24);
  });
});
