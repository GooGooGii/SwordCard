import {describe,it,expect} from "vitest";
import {GAME_DB} from "../../src/content";
import {endTurn,playCard} from "../../src/core/battle";
import {cardDef} from "../../src/core/cards";
import {describeCard} from "../../src/core/describe";
import {createTrial,trialAction,trialDb,type TrialState} from "../../src/core/trial/run";
import {EXPANSION_CARD_IDS,expansionCards,expansionLegalFor,isExpansionCard,type ExpansionGroup} from "../../src/core/trial/expeditionExpansionCards";
import {poolV4CardLegal,poolV4Offerable,poolV4Rewards,stockPoolV4Shop,type ExpeditionPoolSet} from "../../src/core/trial/expeditionPoolV4";
import {applyDeckChoiceEvent,newEventSpec} from "../../src/core/trial/expeditionChoiceEvents";
import {parseExpeditionSnapshot} from "../../src/core/trial/expeditionSnapshot";
import type {BattleState,CardDef,ContentDb,EnemyDef} from "../../src/core/types";

type Build="blade"|"talisman"|"mechanist"|"martial";
const BUILDS:readonly Build[]=["blade","talisman","mechanist","martial"];
const POOL:Record<Build,ExpeditionPoolSet>={blade:"v5",talisman:"v5",mechanist:"v6",martial:"v7"};
const LETTER:Record<Build,string>={blade:"b",talisman:"t",mechanist:"m",martial:"a"};
const GROUPS:readonly ExpansionGroup[]=["blade","talisman","mechanist","martial","neutral"];
const ALL_XP=GROUPS.flatMap(g=>EXPANSION_CARD_IDS[g]);
const make=(build:Build,seed=3,expanded=true):TrialState=>createTrial(GAME_DB,seed,build,"expedition",0,"v2","v2","epic","v3",POOL[build],undefined,undefined,undefined,expanded?"expanded":undefined);
const xdb=(build:Build)=>trialDb(GAME_DB,true,"v3",POOL[build],undefined,undefined,"expanded");
const enter=(s:TrialState)=>trialAction(GAME_DB,s,{type:"travel",node:s.expedition!.map.rows[0]![0]!.exits[0]!});
const round=(s:TrialState)=>parseExpeditionSnapshot(JSON.parse(JSON.stringify({...s,events:[]})),trialDb(GAME_DB,true));

/** A real expansion-run battle with a clean slate: one 400 hp enemy, no stacks, no block, full qi, empty piles but the draw pile. */
function arena(build:Build,enemies=1){
  const b=structuredClone(enter(make(build)).battle!);
  b.stacks={};b.party[0]!.block=0;b.qi=9;b.hand=[];b.discard=[];b.exhaust=[];
  const first=b.enemies[0]!;
  b.enemies=Array.from({length:enemies},(_,i)=>({...structuredClone(first),uid:first.uid+i*50,hp:400,maxHp:400,block:0,status:{strength:0,weak:0,vulnerable:0,poison:0}}));
  if(b.v6)b.v6={slots:[],capacity:3,tune:0,nextUid:1};
  if(b.v7)b.v7={stance:"neutral",insight:0,enlightenmentTurn:null,starterUsed:false};
  return {b,db:xdb(build)};
}
type Give=string|[string,boolean];
const give=(b:BattleState,...cards:Give[]):BattleState=>{const t=structuredClone(b);t.hand=cards.map((c,i)=>({uid:900+i,defId:Array.isArray(c)?c[0]:c,upgraded:Array.isArray(c)?c[1]:false}));return t;};
const stack=(b:BattleState,key:string)=>b.stacks?.[key]??0;
const poison=(b:BattleState)=>b.enemies.reduce((n,e)=>n+e.status.poison,0);
const handIds=(b:BattleState)=>b.hand.map(c=>c.defId);
const pileIds=(cards:BattleState["exhaust"])=>cards.map(c=>c.defId).sort();

describe("1.40 card expansion: data",()=>{
  it("exactly 20 cards, 4 per group, unique ids/names/art, class letters match the groups",()=>{
    const cards=expansionCards();
    expect(Object.keys(cards)).toHaveLength(20);
    for(const g of GROUPS)expect(EXPANSION_CARD_IDS[g]).toHaveLength(4);
    expect(new Set(ALL_XP).size).toBe(20);
    expect(new Set(Object.values(cards).map(c=>c.name)).size).toBe(20);
    expect(new Set(Object.values(cards).map(c=>c.art)).size).toBe(20);
    const letter:Record<ExpansionGroup,string>={blade:"b",talisman:"t",mechanist:"m",martial:"a",neutral:"n"};
    for(const g of GROUPS)for(const id of EXPANSION_CARD_IDS[g])expect(id.startsWith(`tr_xp_${letter[g]}_`)).toBe(true);
    for(const c of Object.values(cards)){expect(c.owner).toBe("li_xiaoyao");expect(c.art).toMatch(/^\/assets\/trial-v1\/pool-x1\/[a-z_]+\.webp$/);expect(["common","uncommon","rare"]).toContain(c.rarity);}
  });
  it("rarity spread is fixed per group",()=>{
    const cards=expansionCards(),rarity=(g:ExpansionGroup)=>EXPANSION_CARD_IDS[g].map(id=>cards[id]!.rarity).sort();
    expect(rarity("blade")).toEqual(["common","rare","uncommon","uncommon"]);
    expect(rarity("talisman")).toEqual(["common","rare","uncommon","uncommon"]);
    expect(rarity("mechanist")).toEqual(["common","rare","uncommon","uncommon"]);
    expect(rarity("martial")).toEqual(["common","rare","uncommon","uncommon"]);
    expect(rarity("neutral")).toEqual(["common","rare","uncommon","uncommon"]);
  });
  it("names are new: no collision with any card in the content db or any expedition pool",()=>{
    const names=new Map<string,string>();
    for(const b of BUILDS)for(const d of Object.values(xdb(b).cards))if(!isExpansionCard(d.id))names.set(d.name,d.id);
    for(const d of Object.values(GAME_DB.cards))names.set(d.name,d.id);
    for(const d of Object.values(expansionCards()))expect(names.has(d.name),`${d.name} duplicates ${names.get(d.name)}`).toBe(false);
  });
  it("no duplicated power: structure (numbers ignored) is unique among new cards and against every card the same builds can see",()=>{
    const shape=(d:CardDef)=>JSON.stringify([d.type,d.target,d.cost,!!d.exhaust,!!d.retain,!!d.fade,d.handChoice?.kind??null,d.effects,d.power?.triggers??null,d.inHandAtTurnEnd??null,d.onDiscard??null],(_k,v)=>typeof v==="number"?0:v);
    const xp=expansionCards();
    for(const build of BUILDS){
      const seen=new Map<string,string>();
      for(const d of Object.values(xdb(build).cards)){if(isExpansionCard(d.id)||d.rarity==="special"||d.unplayable)continue;if(!seen.has(shape(d)))seen.set(shape(d),d.id);}
      for(const id of expansionOfferableFor(build)){const hit=seen.get(shape(xp[id]!));expect(hit,`${id} duplicates ${hit}`).toBeUndefined();}
    }
    const own=new Map<string,string>();
    for(const d of Object.values(xp)){const k=shape(d);expect(own.has(k),`${d.id} duplicates ${own.get(k)}`).toBe(false);own.set(k,d.id);}
  });
  it("compact and real: 1-3 effects, at most one trigger, a power always has a trigger and nothing is filler",()=>{
    for(const d of Object.values(expansionCards())){
      expect(d.effects.length).toBeLessThanOrEqual(3);
      if(d.type==="power"){expect(d.power?.triggers).toHaveLength(1);}
      else{expect(d.power).toBeUndefined();expect(d.effects.length).toBeGreaterThan(0);}
      expect(d.effects.length>0||d.power!==undefined).toBe(true);
      if(d.effects.length>0)expect(JSON.stringify(d.effects)).not.toBe("[]");
    }
  });
  it("0-cost safety: a free card that draws, recalls or gives qi exhausts; a card that nets qi exhausts",()=>{
    for(const d of Object.values(expansionCards())){
      const json=JSON.stringify(d.effects);
      const loops=/"kind":"(draw|recall|gain_qi|add_card)"/.test(json);
      if(d.cost===0&&loops)expect(d.exhaust,`${d.id} loops for free`).toBe(true);
      if(/"gain_qi"/.test(json))expect(d.exhaust).toBe(true);
      const up=cardDef({cards:{[d.id]:d}} as unknown as ContentDb,d.id,true);
      if(up.cost===0&&/"kind":"(draw|recall|gain_qi|add_card)"/.test(JSON.stringify(up.effects)))expect(up.exhaust,`${d.id}+ loops for free`).toBe(true);
    }
  });
  it("every card has a real upgrade that never costs more or does less",()=>{
    const sum=(x:unknown):number=>typeof x==="number"?x:Array.isArray(x)?x.reduce((n:number,y)=>n+sum(y),0):x&&typeof x==="object"?Object.values(x).reduce((n:number,v)=>n+sum(v),0):0;
    const gain=(effects:readonly {kind:string}[])=>sum(effects.filter(e=>e.kind!=="self_damage"));
    for(const d of Object.values(expansionCards())){
      expect(d.upgrade,d.id).toBeDefined();
      const one={cards:{[d.id]:d}} as unknown as ContentDb,up=cardDef(one,d.id,true);
      expect(JSON.stringify({...up,name:""}),`${d.id} upgrade is a no-op`).not.toBe(JSON.stringify({...d,name:""}));
      expect(up.cost).toBeLessThanOrEqual(d.cost);
      expect(gain(up.effects)).toBeGreaterThanOrEqual(gain(d.effects));
    }
  });
  it("auto-generated card text exists for every card, base and upgraded, in every build's db",()=>{
    for(const build of BUILDS){const db=xdb(build);for(const id of ALL_XP)for(const up of [false,true]){const text=describeCard(cardDef(db,id,up),db);expect(text.length,id).toBeGreaterThan(3);expect(text).not.toMatch(/undefined|NaN|\[object/);}}
  });
});
function expansionOfferableFor(build:Build){return [...EXPANSION_CARD_IDS[build],...EXPANSION_CARD_IDS.neutral];}

describe("1.40 card expansion: blade effects",()=>{
  it("折鋒式: exhausts a chosen hand card, hits for 9 (12+), gives 2 edge; the pick is mandatory when it exists",()=>{
    const {b,db}=arena("blade"),h=give(b,"tr_xp_b_snap","tr_strike");
    expect(()=>playCard(db,h,900,0)).toThrow();
    expect(()=>playCard(db,h,900,0,900)).toThrow();
    expect(()=>playCard(db,h,900,0,4242)).toThrow();
    const r=playCard(db,h,900,0,901).state;
    expect(r.enemies[0]!.hp).toBe(391);expect(stack(r,"trial_edge")).toBe(2);
    expect(pileIds(r.exhaust)).toEqual(["tr_strike"]);expect(pileIds(r.discard)).toEqual(["tr_xp_b_snap"]);
    const alone=playCard(db,give(b,"tr_xp_b_snap"),900,0).state;expect(alone.enemies[0]!.hp).toBe(391);
    const up=playCard(db,give(b,["tr_xp_b_snap",true],"tr_strike"),900,0,901).state;expect(up.enemies[0]!.hp).toBe(388);expect(stack(up,"trial_edge")).toBe(2);
  });
  it("以鋒為盾: 4 block plus 2 per edge, bonus capped at 10, edge is kept; upgrade starts at 6",()=>{
    const {b,db}=arena("blade");
    for(const [edge,block] of [[0,4],[3,10],[5,14],[9,14]] as const){const s=give(b,"tr_xp_b_edgeward");s.stacks={trial_edge:edge};const r=playCard(db,s,900,null).state;expect(r.party[0]!.block).toBe(block);expect(stack(r,"trial_edge")).toBe(edge);}
    const s=give(b,["tr_xp_b_edgeward",true]);s.stacks={trial_edge:3};expect(playCard(db,s,900,null).state.party[0]!.block).toBe(12);
  });
  it("劍塚: every exhaust (chosen, self-exhaust, or purge) gives 1 edge and 3 block; the power itself does not trigger it",()=>{
    const {b,db}=arena("blade");
    let r=playCard(db,give(b,"tr_xp_b_tomb","tr_xp_b_snap","tr_strike","tr_xp_b_unearth"),900,null).state;
    expect(r.powers?.map(p=>p.id)).toEqual(["tr_xp_b_tomb"]);expect(r.party[0]!.block).toBe(3);expect(stack(r,"trial_edge")).toBe(0);
    r=playCard(db,r,901,0,902).state;
    expect(stack(r,"trial_edge")).toBe(3);expect(r.party[0]!.block).toBe(6);
    const self=playCard(db,r,903,null).state;
    expect(stack(self,"trial_edge")).toBe(3+2+1);expect(self.party[0]!.block).toBe(9);
    expect(db.cards["tr_xp_b_tomb"]!.cost).toBe(2);expect(cardDef(db,"tr_xp_b_tomb",true).cost).toBe(1);
  });
  it("拾遺劍: pulls the newest exhausted attack back to hand, +2 edge, exhausts itself; upgrade is free",()=>{
    const {b,db}=arena("blade");
    const s=give(b,"tr_xp_b_unearth");s.exhaust=[{uid:800,defId:"tr_strike",upgraded:false},{uid:801,defId:"tr_guard",upgraded:false}];s.qi=1;
    const r=playCard(db,s,900,null).state;
    expect(handIds(r)).toEqual(["tr_strike"]);expect(pileIds(r.exhaust)).toEqual(["tr_guard","tr_xp_b_unearth"]);expect(stack(r,"trial_edge")).toBe(2);
    const free=give(b,["tr_xp_b_unearth",true]);free.qi=0;free.exhaust=[{uid:800,defId:"tr_strike",upgraded:false}];
    expect(handIds(playCard(db,free,900,null).state)).toEqual(["tr_strike"]);
    const base=give(b,"tr_xp_b_unearth");base.qi=0;expect(()=>playCard(db,base,900,null)).toThrow();
    const none=give(b,"tr_xp_b_unearth");none.exhaust=[{uid:801,defId:"tr_guard",upgraded:false}];expect(handIds(playCard(db,none,900,null).state)).toEqual([]);
  });
});

describe("1.40 card expansion: talisman effects",()=>{
  it("蝕墨印: 3 poison, 3 more at 3+ ink; upgrade 4/8",()=>{
    const {b,db}=arena("talisman");
    for(const [ink,total,up] of [[0,3,4],[2,3,4],[3,6,8],[7,6,8]] as const){
      const s=give(b,"tr_xp_t_stain",["tr_xp_t_stain",true]);s.stacks={trial_ink:ink};
      expect(poison(playCard(db,s,900,0).state)).toBe(total);expect(poison(playCard(db,s,901,0).state)).toBe(up);
    }
  });
  it("傳符: 5 damage; with 2 cards already played it also gives 2 ink and 4 block (upgrade 7/6)",()=>{
    const {b,db}=arena("talisman");
    const cold=playCard(db,give(b,"tr_xp_t_relay"),900,0).state;expect(cold.enemies[0]!.hp).toBe(395);expect(stack(cold,"trial_ink")).toBe(0);expect(cold.party[0]!.block).toBe(0);
    const warm=give(b,"tr_xp_t_relay",["tr_xp_t_relay",true]);warm.v4!.tally.cards=2;
    const r=playCard(db,warm,900,0).state,u=playCard(db,warm,901,0).state;
    expect([r.enemies[0]!.hp,stack(r,"trial_ink"),r.party[0]!.block]).toEqual([395,2,4]);
    expect([u.enemies[0]!.hp,stack(u,"trial_ink"),u.party[0]!.block]).toEqual([393,2,6]);
    const one=give(b,"tr_xp_t_relay");one.v4!.tally.cards=1;expect(stack(playCard(db,one,900,0).state,"trial_ink")).toBe(0);
  });
  it("蝕心咒: weak grows with ink (cap +3), vulnerable 1 (upgrade 2), ink is kept",()=>{
    const {b,db}=arena("talisman");
    for(const [ink,weak] of [[0,1],[2,3],[3,4],[8,4]] as const){
      const s=give(b,"tr_xp_t_hex",["tr_xp_t_hex",true]);s.stacks={trial_ink:ink};
      const r=playCard(db,s,900,0).state,u=playCard(db,s,901,0).state;
      expect(r.enemies[0]!.status.weak).toBe(weak);expect(r.enemies[0]!.status.vulnerable).toBe(1);expect(u.enemies[0]!.status.vulnerable).toBe(2);expect(stack(r,"trial_ink")).toBe(ink);
    }
  });
  it("墨脈: every third spell drops 3 poison on a random enemy and gives 1 ink; other card types do not count",()=>{
    const {b,db}=arena("talisman",2);
    let r=playCard(db,give(b,"tr_xp_t_vein","tr_v4_t_bone","tr_v4_t_bone","tr_guard","tr_v4_t_bone","tr_v4_t_bone"),900,null).state;
    expect(stack(r,"trial_ink")).toBe(2);expect(r.powers?.map(p=>p.id)).toEqual(["tr_xp_t_vein"]);
    r=playCard(db,r,901,0).state;r=playCard(db,r,902,0).state;expect(poison(r)).toBe(6);expect(stack(r,"trial_ink")).toBe(2);
    r=playCard(db,r,903,null).state;expect(poison(r)).toBe(6);
    r=playCard(db,r,904,0).state;expect(poison(r)).toBe(12);expect(stack(r,"trial_ink")).toBe(3);
    expect(cardDef(db,"tr_xp_t_vein",true).cost).toBe(1);
  });
});

describe("1.40 card expansion: mechanist effects",()=>{
  const slot=(uid:number,kind:"wood"|"lantern"|"wheel",ticks=0)=>({uid,kind,ticks});
  it("換樞: releases the oldest construct first, then fits a fresh wood guard and 2 block",()=>{
    const {b,db}=arena("mechanist");
    const s=give(b,"tr_xp_m_refit");s.v6!.slots=[slot(1,"lantern")];s.v6!.nextUid=2;
    const r=playCard(db,s,900,null).state;
    expect(r.v6!.slots.map(c=>c.kind)).toEqual(["wood"]);expect(r.enemies[0]!.hp).toBe(395);expect(r.party[0]!.block).toBe(2);
    const full=give(b,["tr_xp_m_refit",true]);full.v6!.slots=[slot(1,"wood"),slot(2,"wood"),slot(3,"wood")];full.v6!.nextUid=4;
    const f=playCard(db,full,900,null).state;expect(f.v6!.slots.map(c=>c.uid)).toEqual([2,3,4]);expect(f.party[0]!.block).toBe(6+5);
    const empty=playCard(db,give(b,"tr_xp_m_refit"),900,null).state;expect(empty.v6!.slots.map(c=>c.kind)).toEqual(["wood"]);expect(empty.party[0]!.block).toBe(2);
  });
  it("風輪斬: 3 damage plus 4 per wheel (cap 12) before fitting another wheel; at full slots the oldest releases",()=>{
    const {b,db}=arena("mechanist");
    const none=playCard(db,give(b,"tr_xp_m_gale"),900,0).state;expect(none.enemies[0]!.hp).toBe(397);expect(none.v6!.slots.map(c=>c.kind)).toEqual(["wheel"]);
    const two=give(b,"tr_xp_m_gale");two.v6!.slots=[slot(1,"wheel",1),slot(2,"wheel")];two.v6!.nextUid=3;
    const r=playCard(db,two,900,0).state;expect(r.enemies[0]!.hp).toBe(400-11);expect(r.v6!.slots).toHaveLength(3);
    const three=give(b,["tr_xp_m_gale",true]);three.v6!.slots=[slot(1,"wheel",1),slot(2,"wheel"),slot(3,"wheel")];three.v6!.nextUid=4;
    const t=playCard(db,three,900,0).state;expect(t.enemies[0]!.hp).toBe(400-17);expect(t.v6!.slots.map(c=>c.uid)).toEqual([2,3,4]);
  });
  it("隨損隨修: every second hurt fits a wood guard; a fully blocked hit is not a hurt",()=>{
    const {b,db}=arena("mechanist");
    const punisher:EnemyDef={id:"x_two_hit",name:"test",maxHp:400,model:"x",height:1,moves:[{id:"hit",name:"hit",intent:"attack",damage:4,hits:2}],pattern:"cycle",canon:"test"};
    const db2:ContentDb={...db,enemies:{...db.enemies,x_two_hit:punisher}};
    const arm=(s:BattleState,block:number)=>{const t=structuredClone(s);t.party[0]!.block=block;t.v6!.slots=[];t.enemies=[{...t.enemies[0]!,defId:"x_two_hit",hp:400,maxHp:400,intent:{moveId:"hit",target:0,cancelled:false,halved:false}}];return t;};
    const powered=playCard(db2,give(b,"tr_xp_m_mend"),900,null).state;
    expect(powered.powers?.map(p=>p.id)).toEqual(["tr_xp_m_mend"]);expect(powered.party[0]!.block).toBe(4);
    const hit=endTurn(db2,arm(powered,0)).state;expect(hit.party[0]!.hp).toBe(powered.party[0]!.hp-8);expect(hit.v6!.slots.map(c=>c.kind)).toEqual(["wood"]);
    const blocked=endTurn(db2,arm(powered,99)).state;expect(blocked.party[0]!.hp).toBe(powered.party[0]!.hp);expect(blocked.v6!.slots).toHaveLength(0);
    expect(cardDef(db,"tr_xp_m_mend",true).cost).toBe(1);
  });
  it("連環弩陣: damages everyone for 2 plus 3 per filled slot (cap 15) and then releases the oldest",()=>{
    const {b,db}=arena("mechanist",2);
    const s=give(b,"tr_xp_m_volley",["tr_xp_m_volley",true]);s.v6!.slots=[slot(1,"wood"),slot(2,"lantern"),slot(3,"wheel")];s.v6!.nextUid=4;
    const r=playCard(db,s,900,null).state;
    expect(r.enemies.map(e=>e.hp)).toEqual([400-11,400-11]);expect(r.v6!.slots.map(c=>c.uid)).toEqual([2,3]);expect(r.party[0]!.block).toBe(6);
    const up=playCard(db,s,901,null).state;expect(up.enemies.map(e=>e.hp)).toEqual([400-13,400-13]);
    const empty=playCard(db,give(b,"tr_xp_m_volley"),900,null).state;expect(empty.enemies[0]!.hp).toBe(398);
  });
});

describe("1.40 card expansion: martial effects",()=>{
  it("破釜棍: enters wrath, pays 3 hp, 7 damage doubled by wrath (9 doubled upgraded)",()=>{
    const {b,db}=arena("martial"),hp=b.party[0]!.hp;
    const r=playCard(db,give(b,"tr_xp_a_cauldron",["tr_xp_a_cauldron",true]),900,0).state;
    expect(r.v7!.stance).toBe("wrath");expect(r.party[0]!.hp).toBe(hp-3);expect(r.enemies[0]!.hp).toBe(400-14);
    const u=playCard(db,give(b,["tr_xp_a_cauldron",true]),900,0).state;expect(u.enemies[0]!.hp).toBe(400-18);
    const low=give(b,"tr_xp_a_cauldron");low.party[0]!.hp=2;const l=playCard(db,low,900,0).state;expect(l.party[0]!.hp).toBe(1);
  });
  it("轉勢: calm then wrath always pays the leave-calm 2 qi (and the first-time draw once), ends in wrath, exhausts",()=>{
    const {b,db}=arena("martial");
    const s=give(b,"tr_xp_a_pivot","tr_xp_a_pivot");s.qi=5;
    const first=playCard(db,s,900,null).state;
    expect(first.v7!.stance).toBe("wrath");expect(first.qi).toBe(5-1+2);expect(first.v7!.insight).toBe(1);expect(first.v7!.starterUsed).toBe(true);
    expect(first.hand).toHaveLength(2);expect(pileIds(first.exhaust)).toEqual(["tr_xp_a_pivot"]);
    const second=playCard(db,first,901,null).state;
    expect(second.qi).toBe(first.qi-1+2);expect(second.hand).toHaveLength(1);expect(second.v7!.insight).toBe(2);
    const fromCalm=give(b,"tr_xp_a_pivot");fromCalm.qi=5;fromCalm.v7!.stance="calm";
    expect(playCard(db,fromCalm,900,null).state.qi).toBe(6);
    const up=playCard(db,give(b,["tr_xp_a_pivot",true]),900,null).state;expect(up.v7!.insight).toBe(3);
  });
  it("苦禪: 2 insight; below half hp 2 more plus 4 block (upgrade 3 / 2+6)",()=>{
    const {b,db}=arena("martial");
    const well=playCard(db,give(b,"tr_xp_a_penance",["tr_xp_a_penance",true]),900,null).state;expect(well.v7!.insight).toBe(2);expect(well.party[0]!.block).toBe(0);
    const hurt=give(b,"tr_xp_a_penance",["tr_xp_a_penance",true]);hurt.party[0]!.hp=20;
    const r=playCard(db,hurt,900,null).state,u=playCard(db,hurt,901,null).state;
    expect(r.v7!.insight).toBe(4);expect(r.party[0]!.block).toBe(4);expect(u.v7!.insight).toBe(5);expect(u.party[0]!.block).toBe(6);
    const edge=give(b,"tr_xp_a_penance");edge.party[0]!.hp=31;expect(playCard(db,edge,900,null).state.v7!.insight).toBe(2);
  });
  it("持戒: every third skill adds 1 insight and 4 block; attacks do not count",()=>{
    const {b,db}=arena("martial");
    let r=playCard(db,give(b,"tr_xp_a_vow","tr_guard","tr_guard","tr_strike","tr_guard"),900,null).state;
    expect(r.v7!.insight).toBe(2);expect(r.powers?.map(p=>p.id)).toEqual(["tr_xp_a_vow"]);
    r=playCard(db,r,901,null).state;const guard=r.party[0]!.block;
    r=playCard(db,r,902,null).state;expect(r.party[0]!.block).toBe(guard*2);expect(r.v7!.insight).toBe(2);
    r=playCard(db,r,903,0).state;expect(r.v7!.insight).toBe(2);
    const before=r.party[0]!.block;r=playCard(db,r,904,null).state;
    expect(r.v7!.insight).toBe(3);expect(r.party[0]!.block).toBe(before+guard+4);
    expect(cardDef(db,"tr_xp_a_vow",true).cost).toBe(1);
  });
});

describe("1.40 card expansion: neutral effects (every class)",()=>{
  it("割捨: sacrifices a chosen card for 6 block and 3 heal (8/4), in all four builds",()=>{
    for(const build of BUILDS){
      const {b,db}=arena(build),s=give(b,"tr_xp_n_forfeit","tr_strike",["tr_xp_n_forfeit",true]);s.party[0]!.hp=40;
      expect(()=>playCard(db,s,900,null)).toThrow();
      const r=playCard(db,s,900,null,901).state;
      expect(r.party[0]!.block).toBe(6);expect(r.party[0]!.hp).toBe(43);expect(pileIds(r.exhaust)).toEqual(["tr_strike"]);
      const u=playCard(db,s,902,null,901).state;expect(u.party[0]!.block).toBe(8);expect(u.party[0]!.hp).toBe(44);
    }
  });
  it("抽成: each kill pays 3 coins into this run's purse (and nothing without the power), in all four builds",()=>{
    for(const build of BUILDS){
      const {b,db}=arena(build,2);b.enemies[0]!.hp=1;
      const control=playCard(db,give(b,"tr_strike"),900,0).state;
      const powered=playCard(db,give(b,"tr_xp_n_tithe","tr_strike"),900,null).state;
      expect(powered.coinsGained).toBe(b.coinsGained);
      const paid=playCard(db,powered,901,0).state;
      expect(paid.enemies[0]!.dead).toBe(true);expect(paid.coinsGained).toBe(control.coinsGained+3);expect(paid.purse).toBe(control.purse!+3);
      expect(cardDef(db,"tr_xp_n_tithe",true).cost).toBe(0);expect(db.cards["tr_xp_n_tithe"]!.cost).toBe(1);
    }
  });
  it("後發制人: 4 block, 6 more once two cards are already played (upgrade 5/8)",()=>{
    for(const build of BUILDS){
      const {b,db}=arena(build),s=give(b,"tr_xp_n_second",["tr_xp_n_second",true]);
      expect(playCard(db,s,900,null).state.party[0]!.block).toBe(4);expect(playCard(db,s,901,null).state.party[0]!.block).toBe(5);
      s.v4!.tally.cards=2;expect(playCard(db,s,900,null).state.party[0]!.block).toBe(10);expect(playCard(db,s,901,null).state.party[0]!.block).toBe(13);
      s.v4!.tally.cards=1;expect(playCard(db,s,900,null).state.party[0]!.block).toBe(4);
    }
  });
  it("血契: free, pays 5 hp (3 upgraded, never lethal), gains 2 qi and draws 2, exhausts",()=>{
    for(const build of BUILDS){
      const {b,db}=arena(build),hp=b.party[0]!.hp,s=give(b,"tr_xp_n_covenant",["tr_xp_n_covenant",true]);s.qi=3;
      const r=playCard(db,s,900,null).state;
      expect(r.qi).toBe(5);expect(r.party[0]!.hp).toBe(hp-5);expect(r.hand).toHaveLength(3);expect(pileIds(r.exhaust)).toEqual(["tr_xp_n_covenant"]);
      expect(playCard(db,s,901,null).state.party[0]!.hp).toBe(hp-3);
      const low=give(b,"tr_xp_n_covenant");low.party[0]!.hp=3;expect(playCard(db,low,900,null).state.party[0]!.hp).toBe(1);
    }
  });
});

describe("1.40 card expansion: gating, pools and class isolation",()=>{
  it("createTrial accepts the marker only for class v3 expedition on pool v5/v6/v7, and never stores it otherwise",()=>{
    for(const b of BUILDS)expect(make(b).expedition!.cardExpansionSet).toBe("expanded");
    for(const b of BUILDS){const s=make(b,1,false);expect("cardExpansionSet" in s.expedition!).toBe(false);expect(JSON.stringify(s)).not.toContain("cardExpansionSet");}
    const attempt=(mode:"short"|"expedition",classSet:"v3"|undefined,poolSet:ExpeditionPoolSet|undefined,marker:unknown)=>()=>createTrial(GAME_DB,1,"blade",mode,0,"v2","v2","standard",classSet,poolSet,undefined,undefined,undefined,marker as "expanded");
    expect(attempt("short","v3","v5","expanded")).toThrow();
    expect(()=>createTrial(GAME_DB,1,"blade","short",0,"v1","v1","standard",undefined,undefined,undefined,undefined,undefined,"expanded")).toThrow();
    expect(attempt("expedition",undefined,undefined,"expanded")).toThrow();
    expect(attempt("expedition","v3",undefined,"expanded")).toThrow();
    expect(attempt("expedition","v3","v4","expanded")).toThrow();
    expect(attempt("expedition","v3","v5","expandedx")).toThrow();
    expect(attempt("expedition","v3","v5","v2")).toThrow();
    expect(attempt("expedition","v3","v5",null)).toThrow();
    expect(attempt("expedition","v3","v5","expanded")).not.toThrow();
    expect(attempt("expedition","v3","v5",undefined)).not.toThrow();
  });
  it("the cards exist in a db only when asked for (expedition + class v3 + marker)",()=>{
    const has=(db:ContentDb)=>ALL_XP.filter(id=>db.cards[id]);
    expect(has(GAME_DB)).toEqual([]);expect(has(trialDb(GAME_DB))).toEqual([]);expect(has(trialDb(GAME_DB,true))).toEqual([]);
    for(const set of ["v4","v5","v6","v7"] as const)expect(has(trialDb(GAME_DB,true,"v3",set,undefined,undefined))).toEqual([]);
    expect(has(trialDb(GAME_DB,false,"v3","v5",undefined,undefined,"expanded"))).toEqual([]);
    expect(has(trialDb(GAME_DB,true,undefined,"v5",undefined,undefined,"expanded"))).toEqual([]);
    for(const b of BUILDS)expect(has(xdb(b))).toHaveLength(20);
  });
  it("offerable pools: legacy functions are unchanged without the flag; with it each build gets exactly its 4 plus the 4 neutral",()=>{
    for(const b of BUILDS)for(const set of ["v5","v6","v7"] as const){
      const old=poolV4Offerable(b,set),same=poolV4Offerable(b,set,false);
      expect(same).toEqual(old);expect(old.some(isExpansionCard)).toBe(false);
      const plus=poolV4Offerable(b,set,true);
      expect(plus.filter(id=>!isExpansionCard(id))).toEqual([...old]);
      expect(plus.filter(isExpansionCard).sort()).toEqual([...EXPANSION_CARD_IDS[b],...EXPANSION_CARD_IDS.neutral].sort());
    }
    expect(poolV4Offerable("blade","v4",true).some(isExpansionCard)).toBe(false);
  });
  it("poolV4CardLegal truth table: legal only with the marker, on v5/v6/v7, for the card's own class (neutral for all)",()=>{
    for(const b of BUILDS)for(const id of ALL_XP)for(const set of ["v4","v5","v6","v7"] as const)for(const expanded of [true,false])for(const inBattle of [true,false]){
      const want=expanded&&set!=="v4"&&(id.startsWith("tr_xp_n_")||id.startsWith(`tr_xp_${LETTER[b]}_`));
      expect(poolV4CardLegal(b,id,inBattle,set,expanded),`${b} ${id} ${set} ${expanded}`).toBe(want);
      expect(expansionLegalFor(b,id)).toBe(id.startsWith("tr_xp_n_")||id.startsWith(`tr_xp_${LETTER[b]}_`));
    }
  });
  it("rewards and merchants: every card offered is in the build's pool, every own and neutral card turns up, no other class ever does",()=>{
    const kinds=["first","normal","elite","boss"] as const;
    for(const b of BUILDS){
      const db=xdb(b),pool=poolV4Offerable(b,POOL[b],true),seen=new Set<string>(),outside=new Set<string>(),unstable:string[]=[];
      for(let seed=0;seed<120;seed++){
        const s=make(b,seed);
        for(let floor=1;floor<=11;floor++){
          const at={...s,floor};
          for(const k of kinds){const c=poolV4Rewards(at,k,db.cards).choices;if(new Set(c).size!==c.length||JSON.stringify(poolV4Rewards(at,k,db.cards).choices)!==JSON.stringify(c))unstable.push(`${seed}/${floor}/${k}`);c.forEach(id=>{seen.add(id);if(!pool.includes(id))outside.add(id);});}
          const shop=stockPoolV4Shop(at,db.cards).offers.map(o=>o.id);
          if(new Set(shop).size!==shop.length)unstable.push(`${seed}/${floor}/shop`);
          shop.forEach(id=>{seen.add(id);if(!pool.includes(id))outside.add(id);});
        }
      }
      expect([...outside]).toEqual([]);expect(unstable).toEqual([]);
      expect([...seen].filter(isExpansionCard).sort()).toEqual([...EXPANSION_CARD_IDS[b],...EXPANSION_CARD_IDS.neutral].sort());
    }
  });
  it("without the marker rewards and merchants never contain an expansion card (and match the unflagged formulas)",()=>{
    for(const b of BUILDS){
      const db=trialDb(GAME_DB,true,"v3",POOL[b]);
      for(let seed=0;seed<40;seed++){
        const s=make(b,seed,false);
        for(let floor=1;floor<=11;floor+=2){
          const at={...s,floor};
          const ids=[...(["first","normal","elite","boss"] as const).flatMap(k=>poolV4Rewards(at,k,db.cards).choices),...stockPoolV4Shop(at,db.cards).offers.map(o=>o.id)];
          expect(ids.some(isExpansionCard)).toBe(false);
        }
      }
    }
  });
  it("transform: the event picks from the build's own and neutral expansion cards only, deterministically; without the marker never",()=>{
    for(const b of BUILDS){
      const db=xdb(b),pool=poolV4Offerable(b,POOL[b],true),got=new Set<string>();let tried=0;
      for(let seed=0;seed<400&&tried<60;seed++){
        const base=make(b,seed),state={...base,hp:50,gold:80,floor:1,expedition:{...base.expedition!,path:["1:0"]}};
        if(newEventSpec(state,"choice")?.id!=="trialx_inkstone")continue;
        tried++;
        const out=applyDeckChoiceEvent(state,db,"risk",1,"choice")!,again=applyDeckChoiceEvent(state,db,"risk",1,"choice")!;
        expect(again).toEqual(out);expect(out.hp).toBe(44);
        const id=out.deck[0]!.defId;expect(pool).toContain(id);expect(out.deck[0]!.upgraded).toBe(false);got.add(id);
      }
      expect(tried).toBeGreaterThan(20);
      expect([...got].some(isExpansionCard)).toBe(true);
      for(const id of got)if(isExpansionCard(id))expect(expansionLegalFor(b,id)).toBe(true);
      const plainDb=trialDb(GAME_DB,true,"v3",POOL[b]);
      for(let seed=0;seed<200;seed++){
        const base=make(b,seed,false),state={...base,hp:50,gold:80,floor:1,expedition:{...base.expedition!,path:["1:0"]}};
        if(newEventSpec(state,"choice")?.id!=="trialx_inkstone")continue;
        expect(isExpansionCard(applyDeckChoiceEvent(state,plainDb,"risk",1,"choice")!.deck[0]!.defId)).toBe(false);
      }
    }
  });
});

describe("1.40 card expansion: strict deterministic snapshot",()=>{
  const own=(b:Build)=>[...EXPANSION_CARD_IDS[b],...EXPANSION_CARD_IDS.neutral];
  const foreign=(b:Build)=>ALL_XP.filter(id=>!own(b).includes(id));
  const withDeck=(s:TrialState,ids:readonly string[],upgraded=false):TrialState=>{const t=structuredClone(s);for(const id of ids)t.deck.push({uid:t.nextUid++,defId:id,upgraded});return t;};
  it("a flagged run round-trips exactly, with all eight own cards in the deck (base and upgraded)",()=>{
    for(const b of BUILDS)for(const up of [false,true]){const s=withDeck(make(b),own(b),up);expect(round(s)).toEqual({...s,events:[]});}
  });
  it("rejects: another class's card, any expansion card without the marker, wrong pool, bad marker values",()=>{
    for(const b of BUILDS){
      for(const id of foreign(b))expect(round(withDeck(make(b),[id])),`${b} ${id}`).toBeNull();
      for(const id of own(b)){const s=withDeck(make(b),[id]);delete s.expedition!.cardExpansionSet;expect(round(s)).toBeNull();}
      const bogus=withDeck(make(b),[]);(bogus.expedition as {cardExpansionSet?:string}).cardExpansionSet="bogus";expect(round(bogus)).toBeNull();
      const bare=make(b,3,false);expect(round(bare)).not.toBeNull();
    }
    const v4=createTrial(GAME_DB,3,"blade","expedition",0,"v2","v2","epic","v3","v4");v4.expedition!.cardExpansionSet="expanded";expect(round(v4)).toBeNull();
    const noClass=make("blade");delete noClass.expedition!.classSet;expect(round(noClass)).toBeNull();
  });
  it("reward screens: own and neutral cards are accepted, foreign ones and unflagged ones are not",()=>{
    for(const b of BUILDS){
      const reward=(ids:string[],flag=true)=>{const s=make(b,3,flag);s.phase="reward";s.loot={coins:0,relic:false};s.rewards=ids;return s;};
      expect(round(reward(own(b).slice(0,3)))).not.toBeNull();
      expect(round(reward(foreign(b).slice(0,1)))).toBeNull();
      expect(round(reward(own(b).slice(0,1),false))).toBeNull();
    }
  });
  it("battles: expansion cards in every pile and the loot are accepted for the owner, rejected for others and unflagged runs",()=>{
    for(const b of BUILDS){
      const s=enter(make(b)),inject=(t:TrialState,ids:string[])=>{ids.forEach((id,i)=>{const bt=t.battle!,piles=[bt.hand,bt.draw,bt.discard,bt.exhaust];piles[i%4]!.push({uid:bt.nextUid++,defId:id,upgraded:i%2===0});});return t;};
      const ok=inject(structuredClone(s),own(b));expect(round(ok)).toEqual({...ok,events:[]});
      const loot=structuredClone(s);loot.battle!.loot=[own(b)[0]!];expect(round(loot)).not.toBeNull();
      const badLoot=structuredClone(s);badLoot.battle!.loot=[foreign(b)[0]!];expect(round(badLoot)).toBeNull();
      expect(round(inject(structuredClone(s),[foreign(b)[0]!]))).toBeNull();
      const plain=inject(structuredClone(s),[own(b)[0]!]);delete plain.expedition!.cardExpansionSet;expect(round(plain)).toBeNull();
    }
  });
  it("active powers are validated against the card definition: genuine accepted, edited triggers rejected",()=>{
    const power:Record<Build,string>={blade:"tr_xp_b_tomb",talisman:"tr_xp_t_vein",mechanist:"tr_xp_m_mend",martial:"tr_xp_a_vow"};
    for(const b of BUILDS){
      const s=enter(make(b));s.battle!.qi=9;s.battle!.hand.push({uid:s.battle!.nextUid++,defId:power[b],upgraded:false});
      const played=trialAction(GAME_DB,s,{type:"play",uid:s.battle!.hand.at(-1)!.uid,target:null});
      expect(played.battle!.powers?.map(p=>p.id)).toEqual([power[b]]);expect(round(played)).toEqual({...played,events:[]});
      const forged=structuredClone(played);forged.battle!.powers![0]!.triggers[0]!.effects=[{kind:"strength",amount:9}];expect(round(forged)).toBeNull();
      const swapped=structuredClone(played);swapped.battle!.powers![0]!.id=foreign(b).find(id=>cardDef(xdb(b),id).type==="power")??"tr_xp_x_missing";expect(round(swapped)).toBeNull();
    }
  });
});
