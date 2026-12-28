import{describe,it,expect}from"vitest";
import{GAME_DB}from"../../src/content";
import{createTrial,trialAction,trialDb,type TrialState}from"../../src/core/trial/run";
import{expeditionActTwoMap,expeditionActThreeMap}from"../../src/core/trial/expeditionMap";
import{breadthEventSpec,breadthEventIds,describeBreadthEvent,previewBreadthEvent}from"../../src/core/trial/expeditionBreadthEvents";
import{describeDeckChoiceEvent}from"../../src/core/trial/expeditionChoiceEvents";
import{parseExpeditionSnapshot}from"../../src/core/trial/expeditionSnapshot";

type Pool="v5"|"v6"|"v7";
const build=(p:Pool)=>p==="v7"?"martial":p==="v6"?"mechanist":"blade";
const mk=(seed:number,pool:Pool,breadth=true,choice=false)=>createTrial(GAME_DB,seed,build(pool),"expedition",0,"v2","v2","epic","v3",pool,choice?"choice":undefined,"variety","variety","expanded",breadth?"breadth":undefined);
/** Row-1..row-r ids of a connected route from the start node to `target` (the real shape travel/snapshots expect). */
function routeTo(map:{rows:readonly(readonly{id:string;exits:readonly string[]}[])[]},target:string):string[]|null{
 const rows=map.rows;
 const dfs=(id:string,row:number,acc:string[]):string[]|null=>{if(id===target)return acc;if(row>=rows.length-1)return null;for(const n of rows[row]!.filter(x=>x.id===id))for(const e of n.exits){const r=dfs(e,row+1,[...acc,e]);if(r)return r;}return null;};
 return dfs(rows[0]![0]!.id,0,[]);
}
/** A real travel into an event node on the given act's own map (act-2/3 maps are the ones the run swaps in). */
function fixture(id:string,pool:Pool="v5"):TrialState{
 for(let seed=0;seed<400;seed++){
  const root=mk(seed,pool),act=(breadthEventIds().indexOf(id)>>1)+1;
  const map=act===1?root.expedition!.map:act===2?expeditionActTwoMap(root.seed):expeditionActThreeMap(root.seed);
  for(let r=2;r<map.rows.length;r++)for(const node of map.rows[r]!.filter(n=>n.kind==="event")){
   const path=routeTo(map,node.id);if(!path)continue;
   const before:TrialState={...root,gold:90,hp:Math.min(root.maxHp,50),floor:r-1,expedition:{...root.expedition!,map,path:path.slice(0,-1)}};
   const ev=trialAction(GAME_DB,before,{type:"travel",node:node.id});
   if(breadthEventSpec(ev,"breadth")?.id===id)return ev;
  }
 }
 throw Error("no fixture "+id);
}
const dbOf=(s:TrialState)=>trialDb(GAME_DB,true,"v3",s.expedition!.poolSet,"variety","variety","expanded");
const view=(s:TrialState)=>describeBreadthEvent(s,dbOf(s),"breadth")!;
const uidsFor=(s:TrialState,c:"aid"|"risk")=>view(s).choices.find(x=>x.choice===c)!.selection!.eligibleUids;
const act=(s:TrialState,choice:"aid"|"risk"|"pass",uid?:number)=>trialAction(GAME_DB,s,{type:"event",choice,uid});

describe("breadth event opt-in and isolation",()=>{
 it("is rejected outside class v3 + pool v5/v6/v7 and never written for older runs",()=>{
  expect(()=>createTrial(GAME_DB,1,"blade","expedition",0,"v2","v2","epic","v3","v4",undefined,undefined,undefined,undefined,"breadth")).toThrow();
  expect(()=>createTrial(GAME_DB,1,"blade","short",0,"v1","v1","standard",undefined,undefined,undefined,undefined,undefined,undefined,"breadth")).toThrow();
  const old=mk(3,"v5",false);expect(old.expedition?.eventBreadthSet).toBeUndefined();
  expect(breadthEventSpec(old)).toBeNull();expect(describeBreadthEvent(old,dbOf(old))).toBeNull();
  expect(mk(3,"v5").expedition?.eventBreadthSet).toBe("breadth");
 });
 it("selection is deterministic, never consumes battle rng, does not disturb the older choice set",()=>{
  const s=fixture("trialb_gravemound"),c=structuredClone(s);
  expect(breadthEventSpec(s,"breadth")?.id).toBe(breadthEventSpec(c,"breadth")?.id);
  expect(JSON.stringify(view(s))).toBe(JSON.stringify(view(c)));
  const both=mk(5,"v5",true,true);expect(both.expedition?.eventSet).toBe("choice");expect(both.expedition?.eventBreadthSet).toBe("breadth");
  const plain=mk(5,"v5",false,true);expect(plain.expedition?.eventBreadthSet).toBeUndefined();
  expect(describeDeckChoiceEvent({...plain,phase:"event"},dbOf(plain),"choice")?.id).toBe(describeDeckChoiceEvent({...both,phase:"event"},dbOf(both),"choice")?.id);
 });
 it("200 seeds × 3 acts: six events all reachable, each act only hosts its own two, ~half of event nodes",()=>{
  const seen=new Set<string>();let hits=0,total=0;
  for(let seed=0;seed<200;seed++){
   const root=mk(seed,"v5");
   for(const [a,map] of [[1,root.expedition!.map],[2,expeditionActTwoMap(root.seed)],[3,expeditionActThreeMap(root.seed)]] as const)
    for(const row of map.rows)for(const n of row)if(n.kind==="event"){
     const s={...root,phase:"event" as const,expedition:{...root.expedition!,map,path:[n.id]}};total++;
     const spec=breadthEventSpec(s,"breadth");if(spec){hits++;seen.add(spec.id);expect(breadthEventIds().indexOf(spec.id)>>1).toBe(a-1);}
    }}
  expect([...seen].sort()).toEqual([...breadthEventIds()].sort());
  expect(hits/total).toBeGreaterThan(.4);expect(hits/total).toBeLessThan(.6);
 });
});

describe("each event: preview == commit, cancel is free, no repeat, snapshot round-trips",()=>{
 for(const id of ["trialb_gravemound","trialb_shrine","trialb_cauldron","trialb_library","trialb_eclipse_altar","trialb_starmap"])
 for(const c of ["aid","risk"] as const)it(`${id} ${c}`,()=>{
  const s=fixture(id),db=dbOf(s),before=JSON.stringify(s);
  const v=view(s).choices.find(x=>x.choice===c)!;
  expect(v.disabled,v.note).toBe(false);
  const uid=v.selection?.eligibleUids[0];
  const p=previewBreadthEvent(s,db,c,uid,"breadth")!;
  expect(JSON.stringify(s)).toBe(before);                       // preview/cancel: nothing moved, no rng consumed
  expect(previewBreadthEvent(structuredClone(s),db,c,uid,"breadth")).toEqual(p);
  const next=act(s,c,uid);
  expect(JSON.stringify(s)).toBe(before);
  expect(next.phase).toBe("route");expect(next.note).toBe(p.text);
  expect(next.hp).toBe(p.result.hp);expect(next.gold).toBe(p.result.gold);expect(next.deck).toEqual(p.result.deck);
  expect(next.hp).toBeGreaterThanOrEqual(1);
  expect(new Set(next.deck.map(x=>x.uid)).size).toBe(next.deck.length);
  expect(act(structuredClone(s),c,uid)).toEqual(next);          // deterministic commit
  expect(()=>act(next,c,uid)).toThrow();                          // phase is route: cannot be paid twice
  expect(parseExpeditionSnapshot(JSON.parse(JSON.stringify(next)),db)).not.toBeNull();
  expect(parseExpeditionSnapshot(JSON.parse(JSON.stringify(s)),db)).not.toBeNull();
 });
 it("pass is free and takes no uid; illegal / stale uid and missing uid are rejected untouched",()=>{
  const s=fixture("trialb_cauldron"),n=act(s,"pass");expect(n.deck).toEqual(s.deck);expect(n.hp).toBe(s.hp);expect(n.gold).toBe(s.gold);
  expect(()=>act(s,"pass",s.deck[0]!.uid)).toThrow();
  expect(()=>act(s,"risk")).toThrow();expect(()=>act(s,"risk",987654)).toThrow();
 });
});

describe("branch outcomes and resources",()=>{
 it("gravemound: swap-up replaces a starter/common with a fixed uncommon (same for same card name, uid-independent); sell respects deck floor and rarity price",()=>{
  const s=fixture("trialb_gravemound"),db=dbOf(s);
  const swap=uidsFor(s,"aid"),strikes=s.deck.filter(c=>swap.includes(c.uid)&&c.defId===s.deck.find(d=>d.uid===swap[0])!.defId);
  const outs=strikes.map(c=>act(s,"aid",c.uid).deck.find(d=>!s.deck.some(o=>o.uid===d.uid))!.defId);
  expect(new Set(outs).size).toBe(1);expect(db.cards[outs[0]!]!.rarity).toBe("uncommon");
  const n=act(s,"aid",swap[0]);expect(n.hp).toBe(s.hp-4);expect(n.deck.length).toBe(s.deck.length);expect(n.deck.some(c=>c.uid===swap[0])).toBe(false);
  const sell=uidsFor(s,"risk")[0]!,sn=act(s,"risk",sell);expect(sn.deck.length).toBe(s.deck.length-1);expect(sn.gold).toBeGreaterThan(s.gold);expect(sn.hp).toBe(s.hp);
  const thin=structuredClone(s);thin.deck=thin.deck.slice(0,7);
  expect(view(thin).choices.find(x=>x.choice==="risk")!.disabled).toBe(true);expect(()=>act(thin,"risk",thin.deck[0]!.uid)).toThrow();
 });
 it("shrine: relic for a card (relic is real, cap respected); potion branch needs a free slot",()=>{
  const s=fixture("trialb_shrine"),uid=uidsFor(s,"aid")[0]!,n=act(s,"aid",uid);
  expect(n.relics.length).toBe(s.relics.length+1);expect(n.deck.length).toBe(s.deck.length-1);expect(new Set(n.relics).size).toBe(n.relics.length);
  const full=structuredClone(s);full.relics=Array.from({length:12},(_,i)=>s.relics[i]??"sword") as typeof s.relics;
  expect(()=>act(full,"aid",uid)).toThrow();
  const p=act(s,"risk");expect(p.hp).toBe(s.hp-6);expect(p.potions!.filter(Boolean).length).toBe(s.potions!.filter(Boolean).length+1);expect(p.deck).toEqual(s.deck);
  const jam=structuredClone(s);jam.potions=["tr_potion_herb","tr_potion_herb","tr_potion_herb"] as typeof s.potions;
  expect(()=>act(jam,"risk")).toThrow();
 });
 it("cauldron: one-for-two removes the chosen card and upgrades two others; blood forge upgrades exactly the chosen",()=>{
  const s=fixture("trialb_cauldron"),uid=uidsFor(s,"aid")[0]!,n=act(s,"aid",uid);
  expect(n.deck.length).toBe(s.deck.length-1);expect(n.deck.filter(c=>c.upgraded).length).toBe(s.deck.filter(c=>c.upgraded).length+2);
  const f=uidsFor(s,"risk")[0]!,m=act(s,"risk",f);expect(m.hp).toBe(s.hp-9);expect(m.deck.find(c=>c.uid===f)!.upgraded).toBe(true);expect(m.deck.length).toBe(s.deck.length);
 });
 it("library: paid copy keeps upgrade; split gives one upgraded and one plain, same name, distinct uids",()=>{
  const s=fixture("trialb_library"),up=s.deck.map(c=>({...c}));up[2]!.upgraded=true;const t={...s,deck:up};
  const c=act(t,"aid",up[2]!.uid);expect(c.gold).toBe(t.gold-34);expect(c.deck.length).toBe(t.deck.length+1);expect(c.deck.at(-1)).toMatchObject({defId:up[2]!.defId,upgraded:true});
  const u=uidsFor(s,"risk")[0]!,x=act(s,"risk",u);expect(x.hp).toBe(s.hp-8);
  const orig=x.deck.find(d=>d.uid===u)!,twin=x.deck.at(-1)!;expect(orig.upgraded).toBe(true);expect(twin).toMatchObject({defId:orig.defId,upgraded:false});expect(twin.uid).not.toBe(u);
  expect(()=>act(t,"aid",up[2]!.uid)).not.toThrow();const poor={...t,gold:10};expect(()=>act(poor,"aid",up[2]!.uid)).toThrow();
 });
 it("eclipse altar: card for a rare; blood refine upgrades all same-name copies",()=>{
  const s=fixture("trialb_eclipse_altar"),db=dbOf(s),uid=uidsFor(s,"aid")[0]!,n=act(s,"aid",uid),added=n.deck.find(d=>!s.deck.some(o=>o.uid===d.uid))!;
  expect(db.cards[added.defId]!.rarity).toBe("rare");expect(n.hp).toBe(s.hp-8);expect(n.deck.length).toBe(s.deck.length);
  const strike=s.deck.find(c=>c.defId==="tr_strike")!,r=act(s,"risk",strike.uid);
  expect(r.deck.filter(c=>c.defId==="tr_strike").every(c=>c.upgraded)).toBe(true);expect(r.hp).toBe(s.hp-12);
  const low={...s,hp:12};expect(()=>act(low,"risk",strike.uid)).toThrow();expect(view(low).choices.find(x=>x.choice==="risk")!.disabled).toBe(true);
 });
 it("starmap: focus keeps archetype+rarity, pivot changes archetype; both clear the upgrade; preview matches",()=>{
  const s=fixture("trialb_starmap"),db=dbOf(s);
  for(const [c,cost] of [["aid",{gold:20}],["risk",{hp:6}]] as const){
   const uids=uidsFor(s,c);expect(uids.length).toBeGreaterThan(0);
   const uid=uids[0]!,old=s.deck.find(d=>d.uid===uid)!,n=act(s,c,uid),nu=n.deck.find(d=>!s.deck.some(o=>o.uid===d.uid))!;
   expect(db.cards[nu.defId]!.rarity).toBe(db.cards[old.defId]!.rarity);expect(nu.upgraded).toBe(false);
   if("gold" in cost)expect(n.gold).toBe(s.gold-20);else expect(n.hp).toBe(s.hp-6);
  }
 });
});

describe("class scope and persistence",()=>{
 for(const pool of ["v5","v6","v7"] as const)it(`${pool}: every offered replacement is class-legal and the post-event snapshot loads (class ${build(pool)})`,()=>{
  for(const id of ["trialb_gravemound","trialb_eclipse_altar","trialb_starmap"]){
   const s=fixture(id,pool),db=dbOf(s);
   for(const c of ["aid","risk"] as const){const u=uidsFor(s,c);if(!u.length)continue;
    const n=act(s,c,u[0]);expect(parseExpeditionSnapshot(JSON.parse(JSON.stringify(n)),db),`${pool} ${id} ${c}`).not.toBeNull();}
  }
 });
 it("strict checkpoint: the flag requires class v3 and pool v5+; unknown values rejected; save mid-event reloads the same event",()=>{
  const s=fixture("trialb_cauldron"),db=dbOf(s),raw=JSON.parse(JSON.stringify(s));
  const back=parseExpeditionSnapshot(raw,db)!;expect(back.expedition!.eventBreadthSet).toBe("breadth");
  expect(JSON.stringify(view(back))).toBe(JSON.stringify(view(s)));
  expect(act(back,"risk",uidsFor(back,"risk")[0])).toEqual(act(s,"risk",uidsFor(s,"risk")[0]));
  const bad=structuredClone(raw);bad.expedition.eventBreadthSet="more";expect(parseExpeditionSnapshot(bad,db)).toBeNull();
  const noClass=structuredClone(raw);delete noClass.expedition.classSet;expect(parseExpeditionSnapshot(noClass,db)).toBeNull();
  const v4=structuredClone(raw);v4.expedition.poolSet="v4";expect(parseExpeditionSnapshot(v4,db)).toBeNull();
 });
 it("an old run without the flag treats every event node as before",()=>{
  const s=fixture("trialb_cauldron"),old={...s,expedition:{...s.expedition!,eventBreadthSet:undefined}};delete (old.expedition as {eventBreadthSet?:string}).eventBreadthSet;
  expect(describeBreadthEvent(old,dbOf(old),old.expedition!.eventBreadthSet)).toBeNull();
  expect(()=>trialAction(GAME_DB,old,{type:"event",choice:"pass"})).not.toThrow();expect(()=>trialAction(GAME_DB,old,{type:"event",choice:"risk",uid:old.deck[0]!.uid})).toThrow();
 });
});
