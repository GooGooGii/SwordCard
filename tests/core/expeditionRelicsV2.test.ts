import {describe,expect,it} from "vitest";
import {GAME_DB} from "../../src/content";
import {availableRelics,createTrial,resolveTrialCombat,trialAction,trialCanPlay,trialDb,TRIAL_RELIC,type TrialRelic,type TrialState} from "../../src/core/trial/run";
import {expeditionChoices,expeditionMap,type ExpeditionNode} from "../../src/core/trial/expeditionMap";
import {EXPEDITION_CHECKPOINT_KEY,loadExpeditionCheckpoint,persistExpeditionCheckpoint,persistExpeditionSnapshot} from "../../src/core/trial/expeditionCheckpoint";
import {EXPEDITION_V2_RELIC_IDS,FURNACE_WEAK,PURSE_COINS,SPRING_HEAL,VENOM_POISON} from "../../src/core/trial/expeditionRelics";

const DB=trialDb(GAME_DB,true);
const OLD:TrialRelic[]=["sword","guard","qi","edge","ink"];
const act=(s:TrialState,a:Parameters<typeof trialAction>[2])=>trialAction(GAME_DB,s,a);
const v2=(seed=3,build:"blade"|"talisman"="blade")=>createTrial(GAME_DB,seed,build,"expedition",0,"v2","v2");
const deck=(...ids:string[])=>ids.map((defId,i)=>({defId,uid:i+1,upgraded:false}));
function storage(){const m=new Map<string,string>();return {getItem:(k:string)=>m.get(k)??null,setItem:(k:string,v:string)=>{m.set(k,v);},removeItem:(k:string)=>{m.delete(k);}};}
const roundTrip=(s:TrialState)=>{const st=storage();expect(persistExpeditionSnapshot(GAME_DB,st,s)).toBe(true);return {st,raw:st.getItem(EXPEDITION_CHECKPOINT_KEY)!,state:loadExpeditionCheckpoint(GAME_DB,st)!.state};};
const atNode=(s:TrialState)=>s.expedition!.path.at(-1)??"0:1";

/** First battle node on lane-0-ish path; same path for every relic, so only the relic differs. */
function firstBattle(s:TrialState):TrialState{
  const n=expeditionChoices(s.expedition!.map,atNode(s)).find(x=>x.kind==="battle")!;
  return act(s,{type:"travel",node:n.id});
}
/** Plays every legal card (first living enemy as target), otherwise ends the turn; returns the settled state and last hero HP in battle. */
function fight(s:TrialState):{s:TrialState;hp:number}{
  let hp=s.battle!.party[0]!.hp;
  for(let i=0;i<300&&s.phase==="battle";i++){
    const b=s.battle!,t=b.enemies.findIndex(e=>!e.dead);
    const c=b.hand.find(c=>trialCanPlay(DB,b,c.uid,DB.cards[c.defId]!.target==="enemy"?t:null)===null);
    const {next,step}=resolveTrialCombat(DB,s,c?{type:"play",uid:c.uid,target:DB.cards[c.defId]!.target==="enemy"?t:null}:{type:"endTurn"});
    hp=step.state.party[0]!.hp;s=next;
  }
  return {s,hp};
}
/** BFS on the real map to the first reachable elite; walks it through real phases and wins every battle. */
function reachEliteRelic(s:TrialState):TrialState{
  const map=s.expedition!.map,prev=new Map<string,string>(),q=["0:1"];let goal:ExpeditionNode|undefined;
  while(q.length&&!goal){const at=q.shift()!;for(const n of expeditionChoices(map,at)){if(prev.has(n.id))continue;prev.set(n.id,at);if(n.kind==="elite"){goal=n;break;}q.push(n.id);}}
  const route:string[]=[];for(let at=goal!.id;at!=="0:1";at=prev.get(at)!)route.unshift(at);
  for(const node of route){
    s=act(s,{type:"travel",node});
    if(s.phase==="battle")s=fight(s).s;
    if(s.phase==="loot"&&node!==goal!.id)s=act(s,{type:"loot",choice:"continue"});
    if(s.phase==="event")s=act(s,{type:"event",choice:"pass"});
    if(s.phase==="camp")s=act(s,{type:"camp",choice:"rest"});
    if(s.phase==="shop")s=act(s,{type:"shop",choice:"leave"});
  }
  expect(s.phase).toBe("loot");expect(s.track).toBe("elite");expect(s.loot!.relic).toBe(true);
  return act(s,{type:"loot",choice:"relic"});
}
/** Strong deck and large HP pool so the elite route test is about relic flow, not balance. */
const strong=(s:TrialState):TrialState=>({...s,hp:400,maxHp:400,deck:deck(...Array(8).fill("tr_split"),"tr_end","tr_end"),nextUid:11});

describe("expedition relic set v2: opt-in marker",()=>{
  it("defaults are untouched; marker only on new expedition runs that opt in",()=>{
    const base=createTrial(GAME_DB,3,"blade","expedition",0,"v2");
    expect(base.expedition!.relicSet).toBeUndefined();expect(availableRelics(base)).toEqual(OLD);
    expect(createTrial(GAME_DB,3,"blade","expedition").expedition!.relicSet).toBeUndefined();
    expect(availableRelics(createTrial(GAME_DB,3,"blade"))).toEqual(["sword","guard","qi"]);
    const on=v2();expect(on.expedition!.relicSet).toBe("v2");expect(on.expedition!.cardSet).toBe("v2");
    expect(createTrial(GAME_DB,3,"blade","expedition",0,"v1","v2").expedition).toMatchObject({relicSet:"v2"});
    expect(()=>createTrial(GAME_DB,3,"blade","short",0,"v1","v2")).toThrow();
    expect(()=>createTrial(GAME_DB,3,"blade","expedition",0,"v2","v3" as never)).toThrow();
    // The five old relics keep identical text.
    expect(OLD.map(id=>TRIAL_RELIC[id].hint)).toEqual(["每戰開場，+1 氣勢。","每戰開場，+5 護體。","每戰首回合，+1 真氣。","開戰 +1 劍勢，保留上戰剩餘劍勢，最多 3 層。","開戰 +1 符勢，保留上戰剩餘符勢，最多 2 層。"]);
  });
  it("offers three seeded relics from nine, deterministic per node, never owned, empty at the cap",()=>{
    const s=v2(),at=(node:string,relics:TrialRelic[]=[])=>availableRelics({...s,relics,expedition:{...s.expedition!,path:[node]}});
    const offer=at("4:1");expect(offer).toHaveLength(3);expect(new Set(offer).size).toBe(3);
    expect(offer.every(id=>[...OLD,...EXPEDITION_V2_RELIC_IDS].includes(id as never))).toBe(true);
    expect(at("4:1")).toEqual(offer);
    const seen=new Set<string>();for(let seed=1;seed<=40;seed++)for(const node of ["4:1","6:2","8:1"]){
      const o=availableRelics({...v2(seed),expedition:{...v2(seed).expedition!,path:[node]}});expect(o).toHaveLength(3);o.forEach(x=>seen.add(x));}
    expect(seen.size).toBe(9);
    const owned=offer.slice(0,2);const rest=at("4:1",owned);expect(rest).toHaveLength(3);expect(rest.some(x=>owned.includes(x))).toBe(false);
    expect(at("4:1",["venom","spring","furnace"])).toEqual([]);
  });
});

describe("expedition relic set v2: real elite flow, no duplicate or reward exploit",()=>{
  it("elite win offers three, snapshot resume shows the same offer, one pick only, off-offer rejected",()=>{
    const s=reachEliteRelic(strong(v2(11)));expect(s.phase).toBe("relic");
    const offer=availableRelics(s);expect(offer).toHaveLength(3);
    const back=roundTrip(s).state;expect(back.expedition!.relicSet).toBe("v2");expect(availableRelics(back)).toEqual(offer);
    const returned=act(back,{type:"relicBack"});expect(returned.phase).toBe("loot");expect(returned.loot?.relic).toBe(true);expect(returned.relics).toEqual([]);
    expect(availableRelics(act(roundTrip(returned).state,{type:"loot",choice:"relic"}))).toEqual(offer);
    const off=[...OLD,...EXPEDITION_V2_RELIC_IDS].find(id=>!offer.includes(id))!;
    expect(()=>act(back,{type:"relic",relic:off})).toThrow();
    const picked=act(back,{type:"relic",relic:offer[0]!});expect(picked.relics).toEqual([offer[0]]);expect(picked.loot!.relic).toBe(false);
    expect(()=>act(picked,{type:"loot",choice:"relic"})).toThrow();
    expect(()=>act({...picked,phase:"relic"},{type:"relic",relic:offer[1]!})).toThrow();
    expect(roundTrip(picked).state.relics).toEqual([offer[0]]);
  });
});

describe("expedition relic set v2: effects in real battles",()=>{
  const pair=(relic:TrialRelic,patch:Partial<TrialState>={})=>{const s={...v2(),...patch};return {on:firstBattle({...s,relics:[relic]}),off:firstBattle(s)};};
  it("venom poisons every enemy at the start and ticks on their turn",()=>{
    const {on,off}=pair("venom");
    expect(on.battle!.enemies.map(e=>e.status.poison)).toEqual(off.battle!.enemies.map(e=>e.status.poison+VENOM_POISON));
    const hp=(s:TrialState)=>s.battle!.enemies.map(e=>e.hp);
    const a=act(on,{type:"endTurn"}),b=act(off,{type:"endTurn"});
    expect(hp(a).map((h,i)=>hp(b)[i]!-h)).toEqual(on.battle!.enemies.map(()=>VENOM_POISON));
    expect(a.battle!.enemies.every(e=>e.status.poison===VENOM_POISON-1)).toBe(true);
  });
  it("furnace gives +1 qi every turn but starts weakened, and resets each battle instead of stacking",()=>{
    const {on,off}=pair("furnace",{deck:deck(...Array(10).fill("tr_strike")),nextUid:11});
    expect(on.battle!.maxQi).toBe(off.battle!.maxQi+1);expect(on.battle!.qi).toBe(off.battle!.qi+1);
    expect(on.battle!.party[0]!.status.weak).toBe(FURNACE_WEAK);
    const dmg=(s:TrialState)=>{const c=s.battle!.hand[0]!;return act(s,{type:"play",uid:c.uid,target:0}).events.flatMap(e=>e.type==="damage"?[e.amount]:[])[0]!;};
    expect(dmg(on)).toBeLessThan(dmg(off));
    const t2=act(on,{type:"endTurn"});expect(t2.battle!.qi).toBe(off.battle!.maxQi+1);
    const won=fight(on).s;expect(won.phase).toBe("loot");
    const again=firstBattle(act(won,{type:"loot",choice:"continue"}));expect(again.battle!.maxQi).toBe(off.battle!.maxQi+1);
  });
  it("spring heals once after a win, capped at max HP; purse adds coins once",()=>{
    const hurt={hp:40};const {on,off}=pair("spring",hurt);
    const a=fight(on),b=fight(off);expect(a.s.phase).toBe("loot");
    expect(a.s.hp).toBe(Math.min(62,a.hp+SPRING_HEAL));expect(b.s.hp).toBe(b.hp);
    const full=fight(pair("spring").on);expect(full.s.hp).toBeLessThanOrEqual(62);
    const p=fight(pair("purse").on).s,q=fight(pair("purse").off).s;
    expect(p.loot!.coins).toBe(q.loot!.coins+PURSE_COINS);
    const paid=act(p,{type:"loot",choice:"coins"});expect(paid.gold).toBe(p.gold+p.loot!.coins);
    expect(()=>act(paid,{type:"loot",choice:"coins"})).toThrow();
  });
  it("spring and purse settle the final boss exactly once as well",()=>{
    let s=strong({...v2(7),relics:["spring","purse"]});
    for(let i=1;i<=11;i++){
      const n=expeditionChoices(s.expedition!.map,atNode(s))[0]!;
      if(n.kind==="boss")s={...s,hp:200};
      s=act(s,{type:"travel",node:n.id});
      if(s.phase==="battle"){
        const before=s.gold, result=fight(s);s=result.s;
        if(n.kind==="boss"){
          expect(s.phase).toBe("won");expect(s.hp).toBe(Math.min(s.maxHp,result.hp+SPRING_HEAL));expect(s.gold).toBe(before+16+PURSE_COINS);
          expect(s.note).toContain("回春葫蘆");expect(s.note).toContain("聚寶囊");expect(()=>act(s,{type:"loot",choice:"coins"})).toThrow();break;
        }
      }
      if(s.phase==="loot")s=act(s,{type:"loot",choice:"continue"});
      else if(s.phase==="event")s=act(s,{type:"event",choice:"pass"});
      else if(s.phase==="camp")s=act(s,{type:"camp",choice:"rest"});
      else if(s.phase==="shop")s=act(s,{type:"shop",choice:"leave"});
    }
    expect(s.phase).toBe("won");
  });
  it("old relics behave identically inside a v2 relic run",()=>{
    for(const r of OLD){
      const a=firstBattle({...v2(),relics:[r]}).battle!,b=firstBattle({...createTrial(GAME_DB,3,"blade","expedition",0,"v2"),relics:[r]}).battle!;
      expect(a).toEqual(b);
    }
  });
});

describe("expedition relic set v2: old saves unaltered",()=>{
  it("1.26 v2 snapshot without marker keeps the full offer and an identical round trip",()=>{
    const old={...createTrial(GAME_DB,3,"blade","expedition",0,"v2"),phase:"relic" as const,loot:{coins:0,relic:true},relics:["edge"] as TrialRelic[]};
    const {raw,state,st}=roundTrip(old);expect(JSON.parse(raw).state.expedition.relicSet).toBeUndefined();
    expect(availableRelics(state)).toEqual(["sword","guard","qi","ink"]);
    expect(persistExpeditionSnapshot(GAME_DB,st,state)).toBe(true);expect(JSON.parse(st.getItem(EXPEDITION_CHECKPOINT_KEY)!)).toEqual(JSON.parse(raw));
  });
  it("rejects new relics without the marker and the marker on an old map",()=>{
    const st=storage();expect(persistExpeditionSnapshot(GAME_DB,st,createTrial(GAME_DB,3,"blade","expedition",0,"v2"))).toBe(true);
    const raw=JSON.parse(st.getItem(EXPEDITION_CHECKPOINT_KEY)!);
    const load=(mut:(r:any)=>void)=>{const r=structuredClone(raw);mut(r);st.setItem(EXPEDITION_CHECKPOINT_KEY,JSON.stringify(r));return loadExpeditionCheckpoint(GAME_DB,st);};
    expect(load(r=>{r.state.relics=["venom"];})).toBeNull();
    expect(load(r=>{r.state.expedition.relicSet="v2";delete r.state.expedition.map.relicSet;})).toBeNull();
    expect(load(r=>{r.state.expedition.relicSet="v1";})).toBeNull();
    expect(load(r=>{r.state.expedition.relicSet="v2";r.state.relics=["venom","spring","furnace"];})!.state.relics).toEqual(["venom","spring","furnace"]);
    expect(load(r=>{r.state.expedition.relicSet="v2";r.state.relics=["venom","venom"];})).toBeNull();
    expect(load(r=>{r.state.expedition.relicSet="v2";r.state.relics=["venom","spring","furnace","purse"];})).toBeNull();
  });
  it("v1 journals cannot pick a new relic and replay on the old map",()=>{
    const st=storage();
    expect(persistExpeditionCheckpoint(st,{version:1,seed:3,build:"blade",actions:[{type:"relic",relic:"venom"}]})).toBe(false);
    st.setItem(EXPEDITION_CHECKPOINT_KEY,JSON.stringify({version:1,seed:3,build:"blade",actions:[]}));
    const s=loadExpeditionCheckpoint(GAME_DB,st)!.state;expect(s.expedition).toEqual({map:expeditionMap(3,false),path:[]});
    expect(availableRelics(s)).toEqual(["sword","guard","qi"]);
  });
});
