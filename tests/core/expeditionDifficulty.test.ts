import { describe, expect, it } from "vitest";
import { GAME_DB } from "../../src/content";
import { startBattle,endTurn,playCard } from "../../src/core/battle";
import { createTrial,trialDb } from "../../src/core/trial/run";
import { expeditionDifficultyEnemies, pickExpeditionEncounter } from "../../src/core/trial/expeditionDifficulty";
import { expeditionMap } from "../../src/core/trial/expeditionMap";
import { CRIMSON_DUELIST, VENOM_APOTHECARY } from "../../src/core/trial/expeditionPressure";

const db=trialDb(GAME_DB),start=createTrial(GAME_DB,3,"blade");
const battle=(ids:string[])=>startBattle(db,{seed:3,party:[{charId:"li_xiaoyao",hp:62,maxHp:62}],deck:start.deck,enemies:ids}).state;
const hit=(step:ReturnType<typeof endTurn>)=>step.events.filter(e=>e.type==="damage"&&e.target.side==="party");
describe("expedition encounter pressure",()=>{
  it("maps every fight to valid enemies and leaves the seven-battle boss untouched",()=>{
    for(let seed=0;seed<12;seed++)for(const node of expeditionMap(seed).rows.flat()){
      if(!["battle","elite","boss"].includes(node.kind))continue;
      const ids=pickExpeditionEncounter(node);
      expect(ids.length).toBeGreaterThan(0);expect(ids.every(id=>!!db.enemies[id])).toBe(true);
    }
    expect(db.enemies.trial_idol_boss?.maxHp).toBe(75);
    expect(expeditionDifficultyEnemies.expedition_idol_boss?.maxHp).toBe(94);
  });
  it("kiln rotates block, visible charge and a single 20 burst in engine order",()=>{
    const first=battle(["expedition_mask_kiln"]);
    expect(first.enemies[0]?.intent?.moveId).toBe("exp_kiln_seal");
    const shield=endTurn(db,first);
    expect(shield.state.enemies[0]?.block).toBe(12);
    expect(shield.state.enemies[0]?.intent?.moveId).toBe("exp_kiln_charge");
    const charged=endTurn(db,shield.state);
    expect(hit(charged)).toHaveLength(0);
    expect(charged.state.enemies[0]?.intent?.moveId).toBe("exp_kiln_slam");
    expect(hit(endTurn(db,charged.state))).toMatchObject([{amount:20,blocked:0}]);
  });
  it("scout powers up and hits three times instead of presenting a fake multi-hit",()=>{
    const s=battle(["expedition_sprout_scout","expedition_mask_warden"]);
    const a=endTurn(db,s);expect(a.state.enemies[0]?.status.strength).toBe(2);
    const next=hit(endTurn(db,a.state)).filter(e=>e.type==="damage"&&e.source?.side==="enemy"&&e.source.index===0);
    expect(next).toMatchObject([{amount:5},{amount:5},{amount:5}]);
  });
  it("idol switches to a different shield-and-two-hit pattern below half HP",()=>{
    const boss=battle(["expedition_idol_boss"]);
    boss.enemies[0]!.hp=46;
    const switchPhase=endTurn(db,boss).state;
    expect(switchPhase.enemies[0]).toMatchObject({phase2:true,intent:{moveId:"exp_idol_p2_guard"}});
    const shield=endTurn(db,switchPhase).state;
    expect(shield.enemies[0]).toMatchObject({block:10,intent:{moveId:"exp_idol_p2_burst"}});
    expect(hit(endTurn(db,shield))).toMatchObject([{amount:9},{amount:9}]);
  });
  it("punishes stalling by stacking visible strength across phases without raising HP",()=>{
    const boss=battle(["expedition_idol_boss"]);
    const windup=endTurn(db,boss).state;
    expect(windup.enemies[0]?.intent?.moveId).toBe("exp_idol_p1_charge");
    const prepared=endTurn(db,windup);
    expect(prepared.state.enemies[0]).toMatchObject({maxHp:94,status:{strength:3},intent:{moveId:"exp_idol_p1_smash"}});
    expect(hit(endTurn(db,prepared.state))).toMatchObject([{amount:19}]);
    const belowHalf=battle(["expedition_idol_boss"]);
    belowHalf.enemies[0]!.hp=42;
    let next=endTurn(db,belowHalf).state;
    next=endTurn(db,next).state;
    const burst=endTurn(db,next);
    expect(burst.state.enemies[0]?.intent?.moveId).toBe("exp_idol_p2_fury");
    const boosted=endTurn(db,burst.state).state;
    expect(boosted.enemies[0]?.status.strength).toBe(4);
    expect(hit(endTurn(db,endTurn(db,boosted).state))).toMatchObject([{amount:13},{amount:13}]);
  });
  it("late enemies force different defenses: damage can be blocked, but poison persists",()=>{
    const venom=battle([VENOM_APOTHECARY.id]);
    venom.party[0]!.block=9;
    const mist=endTurn(db,venom).state;
    expect(mist.party[0]!.hp).toBe(58);
    expect(mist.party[0]!.status.poison).toBe(3);
    expect(mist.enemies[0]?.intent?.moveId).toBe("venom_apothecary_ladle");
    const duel=battle([CRIMSON_DUELIST.id]);
    const mark=endTurn(db,duel).state;
    expect(mark.party[0]!.status.vulnerable).toBe(2);
    expect(mark.enemies[0]?.intent?.moveId).toBe("crimson_duelist_strike");
    expect(hit(endTurn(db,mark))).toMatchObject([{amount:16}]);
  });
});

describe("marshal route and turn timing",()=>{
  it("new maps expose a different elite without rewriting old map encounters",()=>{
    const maps=Array.from({length:16},(_,seed)=>expeditionMap(seed));
    const chosen=maps.find(m=>m.rows[6]?.some(n=>n.encounter==="marshal"))!;
    expect(chosen).toBeDefined();
    const current=chosen.rows[6]!.find(n=>n.encounter==="marshal")!;
    const legacy=expeditionMap(chosen.seed,false).rows[6]!.find(n=>n.id===current.id)!;
    expect(pickExpeditionEncounter(legacy)).toEqual(["expedition_mask_kiln"]);
    expect(pickExpeditionEncounter(current)).toEqual(["expedition_crimson_marshal"]);
    expect(chosen.rows.flat().filter(n=>n.encounter==="marshal")).toHaveLength(1);
    expect(pickExpeditionEncounter(chosen.rows[11]![0]!)).toEqual(["expedition_idol_boss"]);
  });
  it("same 18 block at the right turn saves fourteen more HP, actual multi-hit",()=>{
    const start=battle(["expedition_crimson_marshal"]);
    expect(start.enemies[0]?.intent?.moveId).toBe("crimson_marshal_mark");
    const early=structuredClone(start);early.party[0]!.block=18;
    const a=endTurn(db,endTurn(db,early).state).state;
    const marked=endTurn(db,start).state;
    expect(marked.party[0]).toMatchObject({hp:58,status:{vulnerable:2}});
    expect(marked.enemies[0]?.intent?.moveId).toBe("crimson_marshal_flurry");
    const noBlock=endTurn(db,marked);
    expect(hit(noBlock)).toMatchObject([{amount:6},{amount:6},{amount:6}]);
    const late=structuredClone(marked);late.party[0]!.block=18;
    const b=endTurn(db,late).state;
    expect(a.party[0]!.hp).toBe(44);expect(b.party[0]!.hp).toBe(58);
    const shielded=endTurn(db,b).state;
    expect(shielded.enemies[0]).toMatchObject({block:10,intent:{moveId:"crimson_marshal_finisher"}});
    expect(hit(endTurn(db,shielded))).toMatchObject([{amount:14}]);
  });
});
it("spending two real guard cards at the right turn saves health on a fixed deck",()=>{
  const setup=Array.from({length:64},(_,seed)=>startBattle(db,{seed,party:[{charId:"li_xiaoyao",hp:62,maxHp:62}],deck:start.deck,enemies:["expedition_crimson_marshal"]}).state).find(s=>s.hand.filter(c=>c.defId==="tr_guard").length===2&&endTurn(db,s).state.hand.filter(c=>c.defId==="tr_guard").length===2)!;
  expect(setup).toBeDefined();
  const spend=(s:typeof setup)=>s.hand.filter(c=>c.defId==="tr_guard").reduce((b,c)=>playCard(db,b,c.uid,null).state,s);
  const early=spend(setup);expect(early.qi).toBe(1);expect(early.party[0]!.block).toBe(12);
  const a=endTurn(db,endTurn(db,early).state).state;
  const late=spend(endTurn(db,setup).state);expect(late.qi).toBe(1);expect(late.party[0]!.block).toBe(12);
  const b=endTurn(db,late).state;
  expect(a.party[0]!.hp).toBe(44);expect(b.party[0]!.hp).toBe(52);
});
it("real cards crossing boss threshold before its buff save six HP over four turns",()=>{
  const deck=[...Array.from({length:6},()=>"tr_strike"),...Array.from({length:4},()=>"tr_guard")].map((defId,i)=>({defId,uid:i+1,upgraded:false}));
  const setup=Array.from({length:64},(_,seed)=>startBattle(db,{seed,party:[{charId:"li_xiaoyao",hp:62,maxHp:62}],deck,enemies:["expedition_idol_boss"]}).state).find(s=>s.hand.filter(c=>c.defId==="tr_strike").length===3&&endTurn(db,s).state.hand.filter(c=>c.defId==="tr_strike").length===3)!;
  expect(setup).toBeDefined();setup.enemies[0]!.hp=50; // controlled common state near the phase threshold
  const burst=(s:typeof setup)=>s.hand.filter(c=>c.defId==="tr_strike").reduce((cur,c)=>playCard(db,cur,c.uid,0).state,s);
  const early=endTurn(db,burst(setup)).state;expect(early.enemies[0]).toMatchObject({hp:29,phase2:true,intent:{moveId:"exp_idol_p2_guard"}});
  const lateOpen=endTurn(db,setup).state;expect(lateOpen.enemies[0]).toMatchObject({hp:50,block:14,intent:{moveId:"exp_idol_p1_charge"}});
  const late=endTurn(db,burst(lateOpen)).state;expect(late.enemies[0]).toMatchObject({hp:43,phase2:true,status:{strength:3},intent:{moveId:"exp_idol_p2_guard"}});
  const finishEarly=endTurn(db,endTurn(db,endTurn(db,early).state).state).state;
  const finishLate=endTurn(db,endTurn(db,late).state).state;
  expect(finishEarly.party[0]!.hp).toBe(44);expect(finishLate.party[0]!.hp).toBe(38);
});
