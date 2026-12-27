import { describe, expect, it } from "vitest";
import { GAME_DB } from "../../src/content";
import { canPlay, effectiveCard } from "../../src/core/battle";
import { expeditionChoices } from "../../src/core/trial/expeditionMap";
import { describeExpeditionEvent } from "../../src/core/trial/expeditionEvents";
import { trialComboPreview } from "../../src/ui/trial/trialCombo";
import { createTrial, EVENT_COST, EVENT_GOLD, trialAction, trialDb, type TrialAction, type TrialBuild, type TrialState } from "../../src/core/trial/run";

const db=trialDb(GAME_DB,true);
const act=(s:TrialState,a:TrialAction)=>trialAction(GAME_DB,s,a);
const choices=(s:TrialState)=>expeditionChoices(s.expedition!.map,s.expedition!.path.at(-1)??"0:1");

function fight(s:TrialState,tactical=false,first?:string,policy:"balanced"|"rush"|"turtle"="balanced"):TrialAction{
  const b=s.battle!, hero=b.party[0]!;
  const foe=b.enemies.map((e,i)=>({e,i})).filter(x=>!x.e.dead).sort((a,b)=>Number(b.e.defId===first)-Number(a.e.defId===first)||a.e.hp-b.e.hp)[0];
  const incoming=b.enemies.reduce((n,e)=>{
    const m=!e.dead&&db.enemies[e.defId]?.moves.find(m=>m.id===e.intent?.moveId);
    return n+(m?(m.damage??0)*(m.hits??1):0);
  },0);
  const play=b.hand.map(c=>{
    const def=effectiveCard(db,b,c),target=def.target==="enemy"?(foe?.i??null):def.target==="ally"?0:null;
    const preview=tactical?trialComboPreview(db,b,def,target):null;
    const burst=foe?def.effects.reduce((n,e)=>n+(e.kind==="detonate"?foe.e.status.poison*e.multiplier:0),0):0;
    const damage=preview?(preview.damage??0)*preview.hits+burst:def.effects.reduce((n,e)=>n+(e.kind==="damage"||e.kind==="damage_all"?e.amount*(e.hits??1):0),0);
    const follow=tactical?def.effects.reduce((n,e)=>{
      if(e.kind!=="stack")return n;
      const next=e.key==="trial_edge"?"tr_split":"tr_ash";
      return b.qi>def.cost&&b.hand.some(x=>x.defId===next)?n+5*e.amount:n;
    },0):0;
    const guard=def.effects.reduce((n,e)=>n+(e.kind==="block"?e.amount:0),0);
    const score=(!def.cost?14:0)+(def.effects.some(e=>e.kind==="apply"&&e.status==="poison")?3:0)+damage+follow+
      (damage&&foe&&damage>=foe.e.hp+foe.e.block?40:0)+
      (guard>0&&b.qi>0?(policy==="turtle"?40+guard:policy==="balanced"&&incoming>hero.block?10+Math.min(guard,incoming-hero.block):0):0);
    return {uid:c.uid,target,score};
  }).filter(x=>x.score>0&&!canPlay(db,b,x.uid,x.target)).sort((a,b)=>b.score-a.score)[0];
  return play?{type:"play",uid:play.uid,target:play.target}:{type:"endTurn"};
}
function run(seed:number,build:TrialBuild,side:number,pickReward=true,tactical=false,forge=false,seekCamp=false,until?:(s:TrialState)=>boolean,removeFirst=false){
  let s=createTrial(GAME_DB,seed,build,"expedition");
  const stages:string[]=[],enemies:string[]=[],steps:string[]=[];
  let turns=0,firstCamp:number|null=null,forged:string|null=null,removed=false;
  for(let i=0;i<800&&s.phase!=="won"&&s.phase!=="lost";i++){
    if(until?.(s))break;
    switch(s.phase){
      case "route":{
        const nodes=choices(s),n=(seekCamp&&firstCamp===null?nodes.find(x=>x.kind==="camp"):undefined)??nodes.find(x=>x.lane===side)??nodes[0]!;
        steps.push(n.id);stages.push(n.kind);s=act(s,{type:"travel",node:n.id});
        if(s.battle)enemies.push(s.battle.enemies.map(e=>e.defId).join("+"));
        break;
      }
      case "battle":{const a=fight(s,tactical);if(a.type==="endTurn")turns++;s=act(s,a);break;}
      case "loot":s=act(s,{type:"loot",choice:s.loot!.coins?"coins":s.loot!.relic?"relic":s.rewards.length?"cards":"continue"});break;
      case "relic":s=act(s,{type:"relic",relic:(["sword","guard","qi"] as const).find(x=>!s.relics.includes(x))!});break;
      case "reward":{
        const priority=build==="blade"?["tr_split","tr_sweep","tr_gust","tr_reed"]:["tr_ash","tr_ink","tr_flare","tr_reed"];
        if(tactical&&build==="blade")priority.splice(1,0,"tr_open");
        if(tactical&&build==="talisman")priority.splice(1,2,"tr_flare","tr_ink");
        const best=priority.find(c=>s.rewards.includes(c)&&(!tactical||s.deck.filter(d=>d.defId===c).length<(c==="tr_ash"||c==="tr_split"?1:3)));
        s=act(s,{type:"reward",card:pickReward?best??null:null});break;
      }
      case "shop":{
        const buy=s.shop!.offers.find(x=>!x.sold&&x.price<=s.gold);
        if(removeFirst&&!removed&&!s.shop!.removed&&s.gold>=s.shop!.removePrice){const card=s.deck.find(x=>x.defId==="tr_strike");if(card){s=act(s,{type:"shop",choice:"remove",uid:card.uid});removed=true;break;}}
        if(side===2&&buy)s=act(s,{type:"shop",choice:"buy",card:buy.id});
        else s=act(s,{type:"shop",choice:"leave"});
        break;
      }
      case "camp":{
        const eligible=firstCamp===null&&forge;
        firstCamp??=s.hp;
        const priorities=build==="blade"?["tr_split","tr_open","tr_gust","tr_guard"]:["tr_ash","tr_flare","tr_ink","tr_guard"];
        const card=eligible?priorities.map(id=>s.deck.find(c=>c.defId===id&&!c.upgraded)).find(Boolean):null;
        if(card)forged=card.defId;
        s=act(s,card?{type:"camp",choice:"forge",uid:card.uid}:{type:"camp",choice:"rest"});break;
      }
      case "event":{
        const canRisk=describeExpeditionEvent(s).choices.some(c=>c.choice==="risk"&&!c.disabled);
        s=act(s,{type:"event",choice:side===2&&s.hp>24&&canRisk?"risk":"pass"});break;
      }
    }
  }
  return {phase:s.phase,hp:s.hp,gold:s.gold,turns,firstCamp,forged,cards:s.deck.map(x=>x.defId),steps,stages,enemies,state:s,removed};
}
const VENOM="expedition_venom_apothecary";
function compareTargetPriority(start:TrialState,first:string,policy:"balanced"|"rush"|"turtle"="balanced"){
  let s=start,turns=0,peakPoison=0;
  for(let i=0;i<400&&s.phase==="battle";i++){
    const action=fight(s,true,first,policy);
    if(action.type==="endTurn")turns++;
    s=act(s,action);
    peakPoison=Math.max(peakPoison,s.battle?.party[0]?.status.poison??0);
  }
  return {phase:s.phase,hp:s.hp,turns,peakPoison};
}
describe("playable expedition",()=>{
  it("compares targeting the venom specialist to another foe at the same reachable state",()=>{
    const hasVenom=(s:TrialState)=>s.phase==="battle"&&s.battle!.enemies.some(e=>e.defId===VENOM)&&s.battle!.enemies.some(e=>e.defId!==VENOM);
    const rows=(["blade","talisman"] as const).flatMap(build=>[0,1,2,3,4,5,6,7].flatMap(seed=>[0,1,2].flatMap(side=>{
      const start=run(seed,build,side,true,true,false,false,hasVenom).state;
      if(!hasVenom(start))return [];
      const original=JSON.stringify(start);
      const foes=[...new Set(start.battle!.enemies.map(e=>e.defId))].filter(id=>id!==VENOM);
      const venom=compareTargetPriority(start,VENOM);
      expect(compareTargetPriority(start,VENOM)).toEqual(venom);
      return foes.map(other=>{
        const alt=compareTargetPriority(start,other);
        expect(JSON.stringify(start)).toBe(original);
        return {build,seed,side,node:start.expedition!.path.at(-1),hp0:start.hp,other,venomFirst:venom,otherFirst:alt,hpDelta:venom.hp-alt.hp};
      });
    })));
    expect(rows.length).toBeGreaterThan(0);
    rows.forEach(r=>{expect(r.venomFirst.phase).not.toBe("battle");expect(r.otherFirst.phase).not.toBe("battle");});
    expect(rows.some(r=>r.venomFirst.hp!==r.otherFirst.hp||r.venomFirst.phase!==r.otherFirst.phase||r.venomFirst.turns!==r.otherFirst.turns||r.venomFirst.peakPoison!==r.otherFirst.peakPoison)).toBe(true);
    const env=(globalThis as unknown as {process?:{env?:Record<string,string>}}).process?.env;
    if(env?.SWORDCARD_BENCHMARK)console.log("Venom target-order benchmark "+JSON.stringify(rows));
  });
  it("starts on the map and rejects skipping a node or using short-trial routes",()=>{
    const s=createTrial(GAME_DB,3,"blade","expedition");
    expect(s).toMatchObject({phase:"route",floor:0,battle:null});
    expect(choices(s)).toHaveLength(3);
    expect(()=>act(s,{type:"travel",node:"2:0"})).toThrow();
    expect(()=>act(s,{type:"route",route:"elite"})).toThrow();
    const first=act(s,{type:"travel",node:choices(s)[0]!.id});
    expect(first).toMatchObject({phase:"battle",floor:1});
    expect(()=>act(first,{type:"travel",node:"2:0"})).toThrow();
  });
  it("returns shop and event to the same map node, with irreversible once-only costs",()=>{
    const s=createTrial(GAME_DB,3,"blade","expedition");
    const shop=s.expedition!.map.rows.flat().find(n=>n.kind==="shop")!;
    const event=s.expedition!.map.rows.flat().find(n=>n.kind==="event")!;
    const at=(n:typeof shop)=>({...s,floor:n.row,expedition:{...s.expedition!,path:[n.id]}});
    const done=act({...at(shop),phase:"shop",shop:{offers:[],removePrice:25,removed:false}},{type:"shop",choice:"leave"});
    expect(done).toMatchObject({phase:"route",floor:shop.row,battle:null});
    const risk=act({...at(event),phase:"event"},{type:"event",choice:"risk"});
    expect(risk).toMatchObject({phase:"route",floor:event.row,hp:s.hp-EVENT_COST,gold:s.gold+EVENT_GOLD});
    expect(()=>act(risk,{type:"event",choice:"risk"})).toThrow();
  });
  it("runs two genuinely different complete paths on the same seed without bypassing combat",()=>{
    const a=run(3,"blade",0),b=run(3,"blade",2);
    expect(a).toEqual(run(3,"blade",0));
    expect(a.phase).toBe("won");expect(b.phase).toBe("won");
    expect(a.steps).toHaveLength(11);expect(b.steps).toHaveLength(11);
    expect(a.enemies).not.toEqual(b.enemies);
    expect(a.cards).not.toEqual(b.cards);
    expect([a.hp,a.gold]).not.toEqual([b.hp,b.gold]);
  });
  it("replays the same terrain when rewards are declined",()=>{
    const draft=run(3,"blade",0),skip=run(3,"blade",0,false);
    expect(skip).toEqual(run(3,"blade",0,false));
    expect(skip.steps).toEqual(draft.steps.slice(0,skip.steps.length));
    expect(skip.cards).not.toEqual(draft.cards);
  });
  it("pairs first-camp rest and forge using exactly the same later route and strategy",()=>{
    const cases=(["blade","talisman"] as const).flatMap(build=>Array.from({length:8},(_,seed)=>[0,2].map(side=>{
      const rest=run(seed,build,side,true,true,false,true),forge=run(seed,build,side,true,true,true,true);
      const depth=Math.min(rest.steps.length,forge.steps.length);
      expect(rest.steps.slice(0,depth)).toEqual(forge.steps.slice(0,depth));
      expect(rest.firstCamp).toEqual(forge.firstCamp);
      return {build,seed,side,firstCamp:rest.firstCamp,upgraded:forge.forged,rest:{hp:rest.hp,turns:rest.turns,phase:rest.phase},forge:{hp:forge.hp,turns:forge.turns,phase:forge.phase}};
    }))).flat().filter(x=>x.upgraded);
    expect(cases.length).toBeGreaterThan(20);
    expect(cases.some(x=>x.forge.turns<x.rest.turns)).toBe(true);
    expect(cases.some(x=>x.rest.hp>x.forge.hp)).toBe(true);
    const env=(globalThis as unknown as {process?:{env?:Record<string,string>}}).process?.env;
    if(env?.SWORDCARD_BENCHMARK)console.log("Camp benchmark "+JSON.stringify(cases));
  });
  it("can run a paired draft benchmark without changing the path or shuffling policy",()=>{
    const env=(globalThis as unknown as {process?:{env?:Record<string,string>}}).process?.env;
    if(!env?.SWORDCARD_BENCHMARK)return;
    const rows=([false,true] as const).flatMap(tactical=>(["blade","talisman"] as const).flatMap(build=>[0,1,2,3,4,5,6,7].flatMap(seed=>[0,2].map(side=>{
      const draft=run(seed,build,side,true,tactical),skip=run(seed,build,side,false,tactical);
      const common=Math.min(draft.steps.length,skip.steps.length);
      expect(draft.steps.slice(0,common)).toEqual(skip.steps.slice(0,common));
      return {seed,side,build,tactical,draft:{phase:draft.phase,hp:draft.hp,turns:draft.turns,depth:draft.steps.length},skip:{phase:skip.phase,hp:skip.hp,turns:skip.turns,depth:skip.steps.length}};
    }))));
    console.log("SwordCard benchmark "+JSON.stringify(rows));
  });
});
it("a paid basic-card removal can strengthen one build without changing routes or card offers",()=>{
  const rows=(["blade","talisman"] as const).flatMap(build=>Array.from({length:16},(_,seed)=>[0,1].map(side=>{
    const control=run(seed,build,side,true,true),thin=run(seed,build,side,true,true,false,false,undefined,true);
    const common=Math.min(control.steps.length,thin.steps.length);expect(control.steps.slice(0,common)).toEqual(thin.steps.slice(0,common));
    return {build,seed,side,removed:thin.removed,stages:thin.stages,a:{phase:control.phase,turns:control.turns,hp:control.hp,gold:control.gold},b:{phase:thin.phase,turns:thin.turns,hp:thin.hp,gold:thin.gold}};
  })));
  const selected=rows.flat().filter(r=>r.removed);
  expect(selected.length).toBeGreaterThan(8);
  expect(selected.some(r=>r.b.phase==="won"&&(r.a.phase!=="won"||r.b.turns<r.a.turns||r.b.hp>r.a.hp))).toBe(true);
  const env=(globalThis as unknown as {process?:{env?:Record<string,string>}}).process?.env;
  if(env?.SWORDCARD_BENCHMARK)console.log("Basic removal benchmark "+JSON.stringify(selected));
});
it("late encounters punish ignoring guard and wasting turns on unnecessary guard",()=>{
  const hasVenom=(s:TrialState)=>s.floor>=8&&s.phase==="battle"&&s.battle!.enemies.some(e=>e.defId===VENOM)&&s.battle!.enemies.some(e=>e.defId!==VENOM);
  const rows=(["blade","talisman"] as const).flatMap(build=>[0,1,2,3,4,5,6,7].flatMap(seed=>[0,1,2].flatMap(side=>{
    const start=run(seed,build,side,true,true,false,false,hasVenom).state;if(!hasVenom(start))return [];
    return [{build,seed,side,hp0:start.hp,balanced:compareTargetPriority(start,VENOM),rush:compareTargetPriority(start,VENOM,"rush"),turtle:compareTargetPriority(start,VENOM,"turtle")}];
  })));
  expect(rows.length).toBeGreaterThan(8);
  expect(rows.some(r=>r.balanced.hp>r.rush.hp)).toBe(true);
  expect(rows.some(r=>r.balanced.hp>r.turtle.hp)).toBe(true);
  const env=(globalThis as unknown as {process?:{env?:Record<string,string>}}).process?.env;
  if(env?.SWORDCARD_BENCHMARK)console.log("Late defense benchmark "+JSON.stringify(rows));
});
