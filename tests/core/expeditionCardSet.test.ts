import {describe,expect,it} from "vitest";
import {GAME_DB} from "../../src/content";
import {canPlay} from "../../src/core/battle";
import {cardDef} from "../../src/core/cards";
import {EXPEDITION_V2_CARD_IDS,isExpeditionV2CardId} from "../../src/core/trial/expeditionCardSet";
import {expeditionChoices} from "../../src/core/trial/expeditionMap";
import {parseExpeditionSnapshot} from "../../src/core/trial/expeditionSnapshot";
import {createTrial,trialAction,trialCanPlay,trialDb,type TrialState} from "../../src/core/trial/run";
import type {BattleState} from "../../src/core/types";

const db=trialDb(GAME_DB,true);
const NEW=["riposte","resolve","bloodedge","miasma","inkwell","reap"].map(k=>"tr_"+k);
const OLD15=["strike","guard","gust","ink","raise","open","split","end","flare","ash","reed","veil","seal","focus","sweep"].map(k=>"tr_"+k);
type CardSet="v1"|"v2";

/** A fresh run stepped into the first battle node of the map. */
function liveRun(cardSet:CardSet,seed=4):TrialState{
  const s=createTrial(GAME_DB,seed,"blade","expedition",0,cardSet);
  const node=expeditionChoices(s.expedition!.map,s.expedition!.map.rows[0]![0]!.id).find(n=>n.kind==="battle");
  if(!node)throw new Error("no battle node for seed "+seed);
  return trialAction(GAME_DB,s,{type:"travel",node:node.id});
}
const hasBattle=(seed:number)=>{try{liveRun("v1",seed);return true;}catch{return false;}};

/** Real run state in battle: two sturdy enemies, no block, hero at 40 HP, hand holding exactly the card under test. */
function stage(defId:string,upgraded:boolean,opts:{qi?:number;cardSet?:CardSet;setup?:(b:BattleState)=>void}={}){
  const live=liveRun(opts.cardSet??"v2");
  const b=structuredClone(live.battle!);
  for(const e of b.enemies){e.hp=200;e.maxHp=200;e.block=0;e.breakThreshold=999;}
  const second=structuredClone(b.enemies[0]!);
  second.uid=b.nextUid++;
  b.enemies.push(second);
  b.qi=opts.qi??9;
  b.party[0]!.hp=40;b.party[0]!.block=0;
  const uid=b.nextUid++;
  b.hand=[{uid,defId,upgraded}];
  opts.setup?.(b);
  return {s:{...live,battle:b,hp:b.party[0]!.hp} as TrialState,uid};
}
const play=(s:TrialState,uid:number,target:number|null)=>trialAction(GAME_DB,s,{type:"play",uid,target});
const enemyHp=(s:TrialState,i:number)=>s.battle!.enemies[i]!.hp;
const heroHp=(s:TrialState)=>s.battle!.party[0]!.hp;
const snap=(s:TrialState)=>parseExpeditionSnapshot(JSON.parse(JSON.stringify({...s,events:[]})),db);

describe("v2 card definitions",()=>{
  it("registers exactly six collectable v2 cards and one battle-only Act II status",()=>{
    expect(EXPEDITION_V2_CARD_IDS).toEqual(NEW);
    expect(Object.keys(db.cards).filter(k=>k.startsWith("tr_")).sort()).toEqual([...OLD15,...NEW,"tr_a2_corpse","tr_a3_shade"].sort());
    const short=trialDb(GAME_DB);
    for(const id of NEW){expect(short.cards[id],id).toBeUndefined();expect(GAME_DB.cards[id],id).toBeUndefined();expect(isExpeditionV2CardId(id)).toBe(true);}
    expect(Object.keys(short.cards).filter(k=>k.startsWith("tr_")).sort()).toEqual([...OLD15].sort());
    expect(isExpeditionV2CardId("tr_strike")).toBe(false);
    expect(isExpeditionV2CardId("tr_a2_corpse")).toBe(false);
    expect(db.cards.tr_a2_corpse).toMatchObject({unplayable:true,rarity:"special",inHandAtTurnEnd:[{kind:"self_damage",amount:3}]});
    expect(short.cards.tr_a2_corpse).toBeUndefined();
    expect(GAME_DB.cards.tr_a2_corpse).toBeUndefined();
  });
  it("has the exact base and upgraded effects, costs and unique art",()=>{
    const row=(id:string,name:string,type:string,target:string,cost:number,rarity:string,effects:unknown[],up:{cost:number;effects:unknown[];exhaust:boolean})=>{
      const base=db.cards[id]!,upg=cardDef(db,id,true);
      expect(base,id).toMatchObject({name,type,target,cost,rarity,effects,owner:"li_xiaoyao"});
      expect(upg.name).toBe(name+"＋");
      expect(upg,id).toMatchObject({type,target,rarity,cost:up.cost,effects:up.effects});
      expect(!!upg.exhaust,id).toBe(up.exhaust);
      expect(Object.keys(base.upgrade!).length,id).toBe(1);
    };
    row("tr_riposte","回鋒守式","skill","self",1,"common",[{kind:"block",amount:3},{kind:"counter",amount:5}],{cost:1,effects:[{kind:"block",amount:5},{kind:"counter",amount:7}],exhaust:false});
    row("tr_resolve","凝神運勁","skill","self",2,"rare",[{kind:"strength",amount:2}],{cost:1,effects:[{kind:"strength",amount:2}],exhaust:true});
    row("tr_bloodedge","燃血一劍","attack","enemy",1,"uncommon",[{kind:"self_damage",amount:5},{kind:"damage",amount:14}],{cost:1,effects:[{kind:"self_damage",amount:4},{kind:"damage",amount:16}],exhaust:false});
    const poison=(amount:number)=>({kind:"apply",status:"poison",amount,to:"all_enemies"});
    row("tr_miasma","瘴霧符","spell","all_enemies",1,"uncommon",[poison(3),{kind:"stack",key:"trial_ink",amount:1}],{cost:1,effects:[poison(5),{kind:"stack",key:"trial_ink",amount:1}],exhaust:false});
    row("tr_inkwell","墨池凝神","spell","none",1,"common",[{kind:"draw",amount:2},{kind:"stack",key:"trial_ink",amount:2}],{cost:0,effects:[{kind:"draw",amount:2},{kind:"stack",key:"trial_ink",amount:2}],exhaust:true});
    row("tr_reap","斷魂一劍","attack","enemy",1,"uncommon",[{kind:"execute",below:30,fallback:6}],{cost:1,effects:[{kind:"execute",below:35,fallback:8}],exhaust:false});
    expect(db.cards.tr_resolve!.exhaust).toBe(true);
    expect(db.cards.tr_inkwell!.exhaust).toBe(true);
    const arts=NEW.map(id=>db.cards[id]!.art);
    expect(arts).toEqual(["riposte","resolve","bloodedge","miasma","inkwell","reap"].map(k=>`/assets/trial-v1/card-v2/${k}.webp`));
    expect(new Set([...arts,...OLD15.map(id=>db.cards[id]!.art)]).size).toBe(21);
  });
  it("leaves the 15 short-trial cards, their upgrades and the shared engine db untouched",()=>{
    const short=trialDb(GAME_DB);
    for(const id of OLD15){expect(db.cards[id]!.effects.length,id).toBeGreaterThan(0);expect(short.cards[id]!.upgrade,id).toBeUndefined();}
    expect(db.cards.tr_strike!.upgrade).toEqual({effects:[{kind:"damage",amount:10}]});
    expect(db.cards.tr_sweep!.upgrade).toEqual({effects:[{kind:"damage_all",amount:18}]});
  });
});

describe("v2 cards through trialAction and the real engine",()=>{
  it("riposte gives block and counter, and the counter fires once per hit of a multihit even when fully blocked",()=>{
    for(const upgraded of [false,true]){
      const block=upgraded?5:3,counter=upgraded?7:5;
      const intent=(b:BattleState)=>{
        b.enemies[0]!.defId="trial_mask";
        b.enemies[0]!.intent={moveId:"rush",target:0,cancelled:false,halved:false};
        b.enemies[1]!.intent=null;
      };
      const {s,uid}=stage("tr_riposte",upgraded,{setup:intent});
      const played=play(s,uid,null);
      expect(played.battle!.party[0]).toMatchObject({block,counter});
      expect(played.battle!.qi).toBe(8);
      expect(played.battle!.discard.map(c=>c.uid)).toContain(uid);
      // trial_mask 踏前二連: 5 damage twice. Counter applies to each hit.
      const after=trialAction(GAME_DB,played,{type:"endTurn"});
      expect(enemyHp(after,0),"counter x2").toBe(200-counter*2);
      expect(heroHp(after),"block soaks the first hit(s)").toBe(40-(Math.max(0,5-block)+5));
      expect(enemyHp(after,1)).toBe(200);
      // Control: with no riposte, nobody is countered.
      const bare=stage("tr_riposte",upgraded,{setup:intent});
      const idle=trialAction(GAME_DB,{...bare.s,battle:{...bare.s.battle!,hand:[]}},{type:"endTurn"});
      expect(enemyHp(idle,0)).toBe(200);
      expect(heroHp(idle)).toBe(30);
    }
  });
  it("reap executes a non-boss strictly below the threshold regardless of block",()=>{
    for(const [upgraded,below,fallback] of [[false,30,6],[true,35,8]] as const){
      const at=(hp:number,block:number,defId?:string,maxHp=100)=>stage("tr_reap",upgraded,{setup:b=>{const e=b.enemies[0]!;e.hp=hp;e.maxHp=maxHp;e.block=block;if(defId)e.defId=defId;}});
      const kill=at(below-1,99),k=kill;
      const done=play(k.s,k.uid,0);
      expect(done.battle!.enemies[0]!.dead).toBe(true);
      expect(enemyHp(done,0)).toBe(0);
      expect(enemyHp(done,1)).toBe(200);
      // Exactly at the threshold is not "below": fallback damage goes through block first.
      const edge=at(below,3),hit=play(edge.s,edge.uid,0);
      expect(hit.battle!.enemies[0]).toMatchObject({dead:false,block:0,hp:below-(fallback-3)});
      const walled=at(below,50),wall=play(walled.s,walled.uid,0);
      expect(wall.battle!.enemies[0]).toMatchObject({dead:false,hp:below,block:50-fallback});
      // A boss is never executed, even at 1 HP percent-wise; it only takes the fallback.
      const boss=at(10,0,"trial_idol_boss",75),big=play(boss.s,boss.uid,0);
      expect(big.battle!.enemies[0]).toMatchObject({dead:false,hp:10-fallback});
    }
  });
  it("bloodedge pays its full self damage then hits for 14 (16 upgraded)",()=>{
    for(const [upgraded,cost,damage] of [[false,5,14],[true,4,16]] as const){
      const {s,uid}=stage("tr_bloodedge",upgraded);
      expect(trialCanPlay(db,s.battle!,uid,0)).toBeNull();
      const after=play(s,uid,0);
      expect(heroHp(after)).toBe(40-cost);
      expect(after.hp).toBe(40-cost);
      expect(enemyHp(after,0)).toBe(200-damage);
      expect(enemyHp(after,1)).toBe(200);
    }
  });
  it("bloodedge is refused when HP is at or below the real cost, without touching the state",()=>{
    for(const [upgraded,cost] of [[false,5],[true,4]] as const){
      for(const hp of [1,cost-1,cost]){
        const {s,uid}=stage("tr_bloodedge",upgraded,{setup:b=>{b.party[0]!.hp=hp;}});
        const before=structuredClone(s);
        // The formal engine would happily floor the loss at 1 HP; the trial wrapper must not.
        expect(canPlay(db,s.battle!,uid,0)).toBeNull();
        const reason=trialCanPlay(db,s.battle!,uid,0);
        expect(reason).toMatch(/生命不足/);
        expect(reason).toContain(String(cost));
        expect(()=>play(s,uid,0)).toThrow(/生命不足/);
        expect(s).toEqual(before);
      }
      // One HP above the cost is legal and leaves exactly 1.
      const ok=stage("tr_bloodedge",upgraded,{setup:b=>{b.party[0]!.hp=cost+1;}});
      expect(trialCanPlay(db,ok.s.battle!,ok.uid,0)).toBeNull();
      expect(heroHp(play(ok.s,ok.uid,0))).toBe(1);
    }
  });
  it("trialCanPlay forwards formal reasons and ignores other cards",()=>{
    const broke=stage("tr_bloodedge",false,{qi:0});
    expect(trialCanPlay(db,broke.s.battle!,broke.uid,0)).toBe("真氣不足");
    const noTarget=stage("tr_bloodedge",false);
    expect(trialCanPlay(db,noTarget.s.battle!,noTarget.uid,null)).toBe("請選擇一名敵人");
    const strike=stage("tr_strike",false,{setup:b=>{b.party[0]!.hp=1;}});
    expect(trialCanPlay(db,strike.s.battle!,strike.uid,0)).toBeNull();
    expect(trialCanPlay(db,strike.s.battle!,999,0)).toBe("這張牌不在手上");
  });
  it("miasma poisons every enemy for 3 (5 upgraded) and adds one ink",()=>{
    for(const [upgraded,poison] of [[false,3],[true,5]] as const){
      const {s,uid}=stage("tr_miasma",upgraded);
      const after=play(s,uid,null);
      expect(after.battle!.enemies.map(e=>e.status.poison)).toEqual([poison,poison]);
      expect(after.battle!.stacks?.trial_ink).toBe(1);
      expect(after.battle!.qi).toBe(8);
      expect(enemyHp(after,0)).toBe(200);
    }
  });
  it("resolve gives +2 strength, exhausts, and costs 2 (1 upgraded)",()=>{
    for(const [upgraded,cost] of [[false,2],[true,1]] as const){
      const {s,uid}=stage("tr_resolve",upgraded,{setup:b=>{b.hand.push({uid:b.nextUid++,defId:"tr_strike",upgraded:false});}});
      const after=play(s,uid,null);
      expect(after.battle!.party[0]!.status.strength).toBe(2);
      expect(after.battle!.qi).toBe(9-cost);
      expect(after.battle!.exhaust.map(c=>c.uid)).toContain(uid);
      expect(after.battle!.discard.map(c=>c.uid)).not.toContain(uid);
      const strikeUid=after.battle!.hand[0]!.uid;
      expect(enemyHp(play(after,strikeUid,0),0)).toBe(200-9);
    }
    const low=stage("tr_resolve",false,{qi:1}),lowUp=stage("tr_resolve",true,{qi:1});
    expect(trialCanPlay(db,low.s.battle!,low.uid)).toBe("真氣不足");
    expect(trialCanPlay(db,lowUp.s.battle!,lowUp.uid)).toBeNull();
  });
  it("inkwell draws 2, adds 2 ink, exhausts, and is free when upgraded",()=>{
    for(const [upgraded,cost] of [[false,1],[true,0]] as const){
      const fill=(b:BattleState)=>{b.draw=Array.from({length:3},()=>({uid:b.nextUid++,defId:"tr_strike",upgraded:false}));b.stacks={trial_ink:1};};
      const {s,uid}=stage("tr_inkwell",upgraded,{setup:fill});
      const after=play(s,uid,null);
      expect(after.battle!.hand).toHaveLength(2);
      expect(after.battle!.draw).toHaveLength(1);
      expect(after.battle!.stacks?.trial_ink).toBe(3);
      expect(after.battle!.qi).toBe(9-cost);
      expect(after.battle!.exhaust.map(c=>c.uid)).toContain(uid);
      expect(after.battle!.discard.map(c=>c.uid)).not.toContain(uid);
    }
    const zero=stage("tr_inkwell",true,{qi:0});
    expect(trialCanPlay(db,zero.s.battle!,zero.uid)).toBeNull();
  });
});

describe("v2 run flag, rewards and shop",()=>{
  it("keeps the 5-argument createTrial exactly as before and adds cardSet only for v2",()=>{
    for(const build of ["blade","talisman"] as const){
      const old=createTrial(GAME_DB,8,build,"expedition");
      expect(createTrial(GAME_DB,8,build,"expedition",0,"v1")).toEqual(old);
      expect(old.expedition).not.toHaveProperty("cardSet");
      expect(JSON.stringify(old)).not.toContain("cardSet");
      const v2=createTrial(GAME_DB,8,build,"expedition",0,"v2");
      expect(v2.expedition).toEqual({...old.expedition,cardSet:"v2"});
      expect({...v2,expedition:old.expedition}).toEqual(old);
    }
    expect(createTrial(GAME_DB,8,"blade","expedition",2,"v2")).toMatchObject({challenge:2,expedition:{cardSet:"v2"}});
    expect(createTrial(GAME_DB,8,"blade")).toEqual(createTrial(GAME_DB,8,"blade","short",0,"v1"));
  });
  it("rejects v2 for the short trial and unknown card sets",()=>{
    expect(()=>createTrial(GAME_DB,8,"blade","short",0,"v2")).toThrow();
    expect(()=>createTrial(GAME_DB,8,"blade","expedition",0,"v3" as never)).toThrow();
    expect(()=>createTrial(GAME_DB,8,"blade","expedition",0,undefined as never)).not.toThrow();
  });
  function firstReward(cardSet:CardSet,seed:number):string[]{
    const live=liveRun(cardSet,seed);
    const b=structuredClone(live.battle!);
    for(const e of b.enemies){e.hp=1;e.block=0;}
    b.qi=9;b.party[0]!.hp=40;
    const uid=b.nextUid++;
    b.hand=[{uid,defId:"tr_end",upgraded:false}];
    const won=play({...live,battle:b,hp:40},uid,null);
    expect(won.phase).toBe("loot");
    return won.rewards;
  }
  const seeds=Array.from({length:60},(_,i)=>i+1).filter(hasBattle);
  it("offers: v1 never sees v2 cards, v2 keeps slots 0-1 of the base offer and puts one v2 card in slot 2",()=>{
    expect(seeds.length).toBeGreaterThan(5);
    for(const seed of seeds){
      const old=firstReward("v1",seed),next=firstReward("v2",seed);
      expect(old).toHaveLength(3);
      expect(old.some(isExpeditionV2CardId),"v1").toBe(false);
      expect(old[0]).toBe("tr_split");
      expect(next.slice(0,2),"guaranteed + base shuffle kept").toEqual(old.slice(0,2));
      expect(next[0]).toBe("tr_split");
      expect(isExpeditionV2CardId(next[2]!),"v2 slot").toBe(true);
      expect(new Set(next).size).toBe(3);
      expect(firstReward("v2",seed),"deterministic").toEqual(next);
    }
    const picked=new Set(seeds.map(seed=>firstReward("v2",seed)[2]));
    expect(picked.size,"independent seed spreads across the set").toBeGreaterThan(2);
  });
  it("taking a v2 reward adds it to the deck and the save still validates",()=>{
    const live=liveRun("v2",4);
    const reward:TrialState={...live,phase:"reward",battle:null,rewards:["tr_reap"],loot:{coins:0,relic:false},events:[]};
    const taken=trialAction(GAME_DB,reward,{type:"reward",card:"tr_reap"});
    expect(taken.deck.at(-1)).toMatchObject({defId:"tr_reap",upgraded:false});
    expect(snap({...taken,phase:"route",loot:null})).not.toBeNull();
  });
  const shopSeeds=Array.from({length:200},(_,i)=>i+1).filter(seed=>{
    const s=createTrial(GAME_DB,seed,"blade","expedition");
    return s.expedition!.map.rows.flat().some(n=>n.kind==="shop");
  });
  const shopOf=(cardSet:CardSet,seed:number)=>{
    const s=createTrial(GAME_DB,seed,"blade","expedition",0,cardSet);
    const map=s.expedition!.map,node=map.rows.flat().find(n=>n.kind==="shop")!;
    const path:string[]=[];for(let n=node;n.row>0;){const prev=map.rows[n.row-1]!.find(x=>x.exits.includes(n.id))!;if(prev.row)path.unshift(prev.id);n=prev;}
    return trialAction(GAME_DB,{...s,floor:node.row-1,expedition:{...s.expedition!,path}},{type:"travel",node:node.id});
  };
  it("shop: v2 swaps exactly one slot for a same-rarity v2 card at the same price, deterministically",()=>{
    expect(shopSeeds.length).toBeGreaterThan(3);
    const injected=new Set<string>();
    for(const seed of shopSeeds.slice(0,25)){
      const old=shopOf("v1",seed).shop!.offers,next=shopOf("v2",seed).shop!.offers;
      expect(old.some(o=>isExpeditionV2CardId(o.id))).toBe(false);
      expect(next).toHaveLength(old.length);
      const diff=next.map((o,i)=>i).filter(i=>next[i]!.id!==old[i]!.id);
      expect(diff).toHaveLength(1);
      const i=diff[0]!;
      expect(isExpeditionV2CardId(next[i]!.id)).toBe(true);
      expect(db.cards[next[i]!.id]!.rarity).toBe(db.cards[old[i]!.id]!.rarity);
      expect(next[i]).toEqual({...old[i],id:next[i]!.id});
      injected.add(next[i]!.id);
      expect(shopOf("v2",seed).shop).toEqual(shopOf("v2",seed).shop);
    }
    expect(injected.size).toBeGreaterThan(1);
  });
  it("buying a v2 shop card works and survives a snapshot",()=>{
    const seed=shopSeeds.find(sd=>shopOf("v2",sd).shop!.offers.some(o=>isExpeditionV2CardId(o.id)))!;
    const shop=shopOf("v2",seed);
    const offer=shop.shop!.offers.find(o=>isExpeditionV2CardId(o.id))!;
    const bought=trialAction(GAME_DB,{...shop,gold:200},{type:"shop",choice:"buy",card:offer.id});
    expect(bought.deck.at(-1)!.defId).toBe(offer.id);
    expect(bought.gold).toBe(200-offer.price);
    expect(snap(bought)).toEqual({...bought,events:[]});
  });
});

describe("snapshot validation of the card set",()=>{
  const v2=createTrial(GAME_DB,8,"blade","expedition",0,"v2"),v1=createTrial(GAME_DB,8,"blade","expedition");
  const withDeckCard=(s:TrialState):TrialState=>({...s,deck:[...s.deck,{uid:s.nextUid,defId:"tr_riposte",upgraded:true}],nextUid:s.nextUid+1});

  it("round-trips old and v2 saves exactly, with no cardSet key appearing on old ones",()=>{
    expect(snap(v1)).toEqual({...v1,events:[]});
    expect(JSON.stringify(snap(v1))).not.toContain("cardSet");
    expect(snap(v2)).toEqual({...v2,events:[]});
    expect(snap(withDeckCard(v2))).toEqual({...withDeckCard(v2),events:[]});
    const wrapped=parseExpeditionSnapshot({version:2,state:JSON.parse(JSON.stringify({...v1,events:[]}))},db);
    expect(wrapped).toEqual({...v1,events:[]});
  });
  it("rejects v2 card ids in every place when the save has no cardSet",()=>{
    const loot={coins:0,relic:false};
    const states:Record<string,(s:TrialState)=>TrialState>={
      deck:withDeckCard,
      reward:s=>({...s,phase:"reward",rewards:["tr_reap"],loot}),
      shop:s=>({...s,phase:"shop",shop:{offers:[{id:"tr_miasma",price:35,sold:false}],removePrice:32,removed:false}}),
    };
    for(const [name,make] of Object.entries(states)){
      expect(snap(make(v2)),name+" v2").not.toBeNull();
      expect(snap(make(v1)),name+" v1").toBeNull();
    }
    const live1=liveRun("v1"),live2=liveRun("v2");
    expect(snap(live1)).not.toBeNull();
    expect(snap(live2)).not.toBeNull();
    const battles:Record<string,(b:BattleState)=>void>={
      hand:b=>{b.hand.push({uid:b.nextUid++,defId:"tr_inkwell",upgraded:false});},
      draw:b=>{b.draw.push({uid:b.nextUid++,defId:"tr_resolve",upgraded:false});},
      discard:b=>{b.discard.push({uid:b.nextUid++,defId:"tr_bloodedge",upgraded:false});},
      exhaust:b=>{b.exhaust.push({uid:b.nextUid++,defId:"tr_miasma",upgraded:true});},
      loot:b=>{b.loot.push("tr_reap");},
    };
    for(const [name,mutate] of Object.entries(battles)){
      for(const [label,live,ok] of [["v1",live1,false],["v2",live2,true]] as const){
        const b=structuredClone(live.battle!);
        mutate(b);
        const s={...live,battle:b};
        expect(snap(s)!==null,`${name} ${label}`).toBe(ok);
      }
    }
  });
  it("rejects invalid cardSet values and v2 cards unknown to the db",()=>{
    for(const bad of ["v1","v3",2,null,true]){
      expect(snap({...v2,expedition:{...v2.expedition!,cardSet:bad as never}}),String(bad)).toBeNull();
    }
    expect(parseExpeditionSnapshot(JSON.parse(JSON.stringify({...withDeckCard(v2),events:[]})),trialDb(GAME_DB))).toBeNull();
  });
});
