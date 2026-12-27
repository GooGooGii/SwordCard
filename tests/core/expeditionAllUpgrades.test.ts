import {describe,expect,it} from "vitest";
import {GAME_DB} from "../../src/content";
import {effectiveCard,playCard} from "../../src/core/battle";
import {cardDef} from "../../src/core/cards";
import {expeditionForgeCards} from "../../src/core/trial/expeditionForge";
import {parseExpeditionSnapshot} from "../../src/core/trial/expeditionSnapshot";
import {expeditionChoices} from "../../src/core/trial/expeditionMap";
import {createTrial,trialAction,trialDb,type TrialState} from "../../src/core/trial/run";

const db=trialDb(GAME_DB,true);
const ALL=["strike","guard","gust","ink","raise","open","split","end","flare","ash","reed","veil","seal","focus","sweep"].map(k=>"tr_"+k);
const V2=["riposte","resolve","bloodedge","miasma","inkwell","reap"].map(k=>"tr_"+k);
const OLD=["tr_open","tr_gust","tr_split","tr_ink","tr_flare","tr_ash","tr_reed","tr_guard"];
const NEW=["tr_strike","tr_raise","tr_end","tr_veil","tr_seal","tr_focus","tr_sweep"];
const forge=(s:TrialState,uid:number)=>trialAction(GAME_DB,s,{type:"camp",choice:"forge",uid});

/** A camp holding one copy of every expedition card; uid is index+1. */
function campWithAll():TrialState{
  const s=createTrial(GAME_DB,8,"blade","expedition");
  return {...s,phase:"camp",deck:ALL.map((defId,i)=>({uid:i+1,defId,upgraded:false})),nextUid:ALL.length+1};
}

/** Real engine arena: two sturdy enemies, no block, no break, hero hurt so heals are visible. */
function arena(qi:number){
  const s=createTrial(GAME_DB,4,"blade","expedition");
  const live=trialAction(GAME_DB,s,{type:"travel",node:expeditionChoices(s.expedition!.map,"0:1")[0]!.id});
  const b=structuredClone(live.battle!);
  for(const e of b.enemies){e.hp=200;e.maxHp=200;e.block=0;e.breakThreshold=999;}
  const second=structuredClone(b.enemies[0]!);
  second.uid=b.nextUid++;
  b.enemies.push(second);
  b.qi=qi;
  b.party[0]!.hp=40;b.party[0]!.block=0;
  return b;
}
function play(defId:string,upgraded:boolean,qi=9){
  const b=arena(qi);
  const uid=b.nextUid++;
  const inst={uid,defId,upgraded};
  b.hand=[inst];
  const before=structuredClone(b);
  const eff=effectiveCard(db,b,inst);
  const after=playCard(db,b,uid,eff.target==="enemy"?0:null).state;
  const lost=(i:number)=>before.enemies[i]!.hp-after.enemies[i]!.hp;
  return {before,after,eff,uid,lost};
}

describe("every expedition card has a forge upgrade",()=>{
  it("upgrades 15 of 15 cards, adding no ids and leaving base cards alone",()=>{
    const base=trialDb(GAME_DB).cards;
    expect(ALL).toHaveLength(15);
    for(const id of ALL){
      const def=db.cards[id]!;
      expect(def.upgrade,id).toBeDefined();
      const up=cardDef(db,id,true);
      expect(up.effects,id).not.toEqual(def.effects);
      expect(up.name).toBe(def.name+"＋");
      expect(up).toMatchObject({id:def.id,type:def.type,target:def.target,cost:def.cost,rarity:def.rarity,art:def.art});
      expect(Object.keys(def.upgrade!),id).toEqual(["effects"]);
    }
    expect(Object.keys(expeditionForgeCards(db.cards))).toEqual([]);
    // The expedition db also registers the six v2 cards (covered in expeditionCardSet.test.ts); the 15 short-trial ids are exactly the base set.
    expect(Object.keys(db.cards).filter(k=>k.startsWith("tr_")&&!V2.includes(k)&&k!=="tr_a2_corpse"&&k!=="tr_a3_shade").sort()).toEqual(Object.keys(base).filter(k=>k.startsWith("tr_")).sort());
    expect(Object.keys(base).filter(k=>k.startsWith("tr_")).sort()).toEqual([...ALL].sort());
  });
  it("keeps the old eight upgrades exactly",()=>{
    const up=(id:string)=>cardDef(db,id,true).effects;
    expect(up("tr_open")).toEqual([{kind:"damage",amount:7},{kind:"apply",status:"vulnerable",amount:2},{kind:"stack",key:"trial_edge",amount:3}]);
    expect(up("tr_gust")).toEqual([{kind:"damage",amount:8},{kind:"draw",amount:1},{kind:"stack",key:"trial_edge",amount:2}]);
    expect(up("tr_split")).toEqual([{kind:"damage",amount:5,hits:2,per:{key:"trial_edge",amount:3,consume:true}}]);
    expect(up("tr_ink")).toEqual([{kind:"damage",amount:3},{kind:"apply",status:"poison",amount:6,to:"target"},{kind:"stack",key:"trial_ink",amount:1}]);
    expect(up("tr_flare")).toEqual([{kind:"damage",amount:5},{kind:"apply",status:"poison",amount:7,to:"target"},{kind:"stack",key:"trial_ink",amount:2}]);
    expect(up("tr_ash")).toEqual([{kind:"damage",amount:5,per:{key:"trial_ink",amount:3,consume:true}},{kind:"detonate",multiplier:3}]);
    expect(up("tr_reed")).toEqual([{kind:"block",amount:11},{kind:"draw",amount:1}]);
    expect(up("tr_guard")).toEqual([{kind:"block",amount:8}]);
    expect(OLD.concat(NEW).sort()).toEqual([...ALL].sort());
  });
  it("defines the seven new upgrades and changes nothing else on those cards",()=>{
    const up=(id:string)=>cardDef(db,id,true);
    expect(up("tr_strike").effects).toEqual([{kind:"damage",amount:10}]);
    expect(up("tr_raise").effects).toEqual([{kind:"gain_qi",amount:2}]);
    expect(up("tr_end").effects).toEqual([{kind:"damage_all",amount:10}]);
    expect(up("tr_veil").effects).toEqual([{kind:"block",amount:9},{kind:"cleanse"}]);
    expect(up("tr_seal").effects).toEqual([{kind:"damage",amount:6},{kind:"apply",status:"weak",amount:3}]);
    expect(up("tr_focus").effects).toEqual([{kind:"block",amount:7},{kind:"heal",amount:5}]);
    expect(up("tr_focus").exhaust).toBe(true);
    expect(up("tr_sweep").effects).toEqual([{kind:"damage_all",amount:18}]);
    expect(up("tr_sweep").cost).toBe(2);
  });
  it("leaves the short trial without any upgrade",()=>{
    const short=trialDb(GAME_DB);
    for(const id of ALL)expect(short.cards[id]?.upgrade,id).toBeUndefined();
    expect(short.cards.tr_strike?.effects).toEqual([{kind:"damage",amount:7}]);
    expect(short.cards.tr_sweep?.effects).toEqual([{kind:"damage_all",amount:14}]);
    const shortRun=createTrial(GAME_DB,8,"blade");
    expect(()=>forge({...shortRun,phase:"camp"},1)).toThrow();
  });
});

describe("new upgrades through the real engine",()=>{
  it("strike hits for 7, upgraded for 10",()=>{
    expect(play("tr_strike",false).lost(0)).toBe(7);
    const r=play("tr_strike",true);
    expect(r.eff.name).toBe("劍招＋");
    expect(r.lost(0)).toBe(10);
    expect(r.lost(1)).toBe(0);
  });
  it("raise gives 1 qi, upgraded 2",()=>{
    expect(play("tr_raise",false,1).after.qi).toBe(2);
    expect(play("tr_raise",true,1).after.qi).toBe(3);
  });
  it("end hits every enemy for 7, upgraded for 10",()=>{
    const base=play("tr_end",false),up=play("tr_end",true);
    expect([base.lost(0),base.lost(1)]).toEqual([7,7]);
    expect([up.lost(0),up.lost(1)]).toEqual([10,10]);
  });
  it("veil blocks 6, upgraded 9, and still cleanses",()=>{
    for(const upgraded of [false,true]){
      const b=arena(9);
      const uid=b.nextUid++;
      b.hand=[{uid,defId:"tr_veil",upgraded}];
      b.party[0]!.status.weak=2;b.party[0]!.status.poison=3;
      const after=playCard(db,b,uid,null).state;
      expect(after.party[0]!.block).toBe(upgraded?9:6);
      expect(after.party[0]!.status).toMatchObject({weak:0,poison:0});
    }
  });
  it("seal deals 6 and weakens for 2, upgraded for 3",()=>{
    const base=play("tr_seal",false),up=play("tr_seal",true);
    expect([base.lost(0),base.after.enemies[0]!.status.weak]).toEqual([6,2]);
    expect([up.lost(0),up.after.enemies[0]!.status.weak]).toEqual([6,3]);
    expect(up.after.enemies[1]!.status.weak).toBe(0);
  });
  it("focus blocks 4, upgraded 7, heals 5 and exhausts both ways",()=>{
    for(const upgraded of [false,true]){
      const r=play("tr_focus",upgraded);
      expect(r.after.party[0]!.block).toBe(upgraded?7:4);
      expect(r.after.party[0]!.hp).toBe(45);
      expect(r.after.exhaust.map(c=>c.uid)).toContain(r.uid);
      expect(r.after.discard.map(c=>c.uid)).not.toContain(r.uid);
    }
  });
  it("sweep hits every enemy for 14, upgraded for 18, still costing 2",()=>{
    const base=play("tr_sweep",false),up=play("tr_sweep",true);
    expect([base.lost(0),base.lost(1),base.after.qi]).toEqual([14,14,7]);
    expect([up.lost(0),up.lost(1),up.after.qi]).toEqual([18,18,7]);
  });
});

describe("forging the new cards",()=>{
  it("upgrades exactly one copy for each card, once, and survives a snapshot",()=>{
    const camp=campWithAll();
    for(const [i,id] of ALL.entries()){
      const uid=i+1;
      const forged=forge(camp,uid);
      expect(forged.phase,id).toBe("route");
      expect(forged.deck.filter(c=>c.upgraded).map(c=>c.uid),id).toEqual([uid]);
      expect(camp.deck.some(c=>c.upgraded),id).toBe(false);
      expect(()=>forge(forged,uid),id).toThrow();
      expect(()=>forge({...forged,phase:"camp"},uid),id).toThrow();
      const again=forge({...forged,phase:"camp"},uid===1?2:1);
      expect(again.deck.filter(c=>c.upgraded)).toHaveLength(2);
      const restored=parseExpeditionSnapshot(JSON.parse(JSON.stringify({...forged,events:[]})),db);
      expect(restored,id).toEqual({...forged,events:[]});
      const copy=restored!.deck.find(c=>c.uid===uid)!;
      expect(copy.upgraded).toBe(true);
      expect(cardDef(db,copy).effects).toEqual(cardDef(db,id,true).effects);
      expect(restored!.deck.filter(c=>c.upgraded)).toHaveLength(1);
    }
  });
  it("forges an owned starter strike into a 10-damage card in a live battle",()=>{
    const camp=campWithAll();
    const forged=forge(camp,1);
    const b=arena(9);
    const uid=b.nextUid++;
    b.hand=[{uid,defId:"tr_strike",upgraded:forged.deck.find(c=>c.uid===1)!.upgraded}];
    const before=b.enemies[0]!.hp;
    expect(before-playCard(db,b,uid,0).state.enemies[0]!.hp).toBe(10);
  });
});
