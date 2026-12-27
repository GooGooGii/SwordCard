import {describe,expect,it} from "vitest";
import {GAME_DB} from "../../src/content";
import {availableRelics,createTrial,trialAction,type TrialState,type TrialRelic} from "../../src/core/trial/run";
import {expeditionChoices,expeditionMap} from "../../src/core/trial/expeditionMap";
import {persistExpeditionSnapshot,loadExpeditionCheckpoint,EXPEDITION_CHECKPOINT_KEY} from "../../src/core/trial/expeditionCheckpoint";
const act=(s:TrialState,a:Parameters<typeof trialAction>[2])=>trialAction(GAME_DB,s,a);
const deck=(...ids:string[])=>ids.map((defId,i)=>({defId,uid:i+1,upgraded:false}));
const choices=(s:TrialState)=>expeditionChoices(s.expedition!.map,s.expedition!.path.at(-1)??"0:1");
function travelBattle(s:TrialState):TrialState{
  for(let i=0;i<11;i++){
    if(s.phase==="battle")return s;
    if(s.phase==="loot")s=act(s,{type:"loot",choice:"continue"});
    else if(s.phase==="route")s=act(s,{type:"travel",node:(choices(s).find(n=>n.kind==="battle"&&n.lane===0)??choices(s).find(n=>n.kind==="battle")??choices(s)[0]!).id});
    else if(s.phase==="event")s=act(s,{type:"event",choice:"pass"});
    else if(s.phase==="camp")s=act(s,{type:"camp",choice:"rest"});
    else if(s.phase==="shop")s=act(s,{type:"shop",choice:"leave"});
  }throw Error("failed to reach battle");
}
function cast(s:TrialState,id:string){const c=s.battle!.hand.find(x=>x.defId===id)!;expect(c).toBeDefined();return act(s,{type:"play",uid:c.uid,target:0});}
function chooseRelic(s:TrialState,relic:TrialRelic){return act({...s,phase:"relic",loot:{coins:0,relic:true}},{type:"relic",relic});}
function storage(){const m=new Map<string,string>();return {getItem:(k:string)=>m.get(k)??null,setItem:(k:string,v:string)=>{m.set(k,v);},removeItem:(k:string)=>{m.delete(k);}};}
function battleWith(relic:TrialRelic,build:"blade"|"talisman"="blade",ids=["tr_open","tr_gust","tr_strike","tr_split","tr_guard"]){const s=createTrial(GAME_DB,3,build,"expedition");return travelBattle({...chooseRelic({...s,deck:deck(...ids),nextUid:ids.length+1},relic),phase:"route",loot:null});}
describe("expedition relic choice and carry",()=>{
 it("only new maps get five choices; legacy and short keep three; duplicate and cap rejected",()=>{
  const s=createTrial(GAME_DB,3,"blade","expedition");expect(availableRelics(s)).toEqual(["sword","guard","qi","edge","ink"]);
  const old={...s,expedition:{map:expeditionMap(s.seed,false),path:[]}};
  expect(availableRelics(old)).toEqual(["sword","guard","qi"]);
  expect(availableRelics(createTrial(GAME_DB,3,"blade"))).toEqual(["sword","guard","qi"]);
  expect(()=>chooseRelic(old,"ink")).toThrow();expect(()=>chooseRelic(createTrial(GAME_DB,3,"blade"),"edge")).toThrow();
  const owned=chooseRelic(s,"edge");expect(()=>chooseRelic(owned,"edge")).toThrow();
  expect(availableRelics({...s,relics:["sword","guard","qi"]})).toEqual([]);
  expect(()=>chooseRelic({...s,relics:["sword","guard","qi"]},"edge")).toThrow();
 });
 it("winning with unspent edge carries across the map and snapshot, compared with generic sword",()=>{
  const on=battleWith("edge"),generic=battleWith("sword");
  expect(on.battle!.stacks?.trial_edge).toBe(1);expect(generic.battle!.party[0]!.status.strength).toBe(1);
  const win=(s:TrialState)=>cast(cast(cast(s,"tr_open"),"tr_gust"),"tr_strike");
  const held=win(on), other=win(generic);expect(held.phase).toBe("loot");expect(other.phase).toBe("loot");
  expect(held.carry).toEqual({edge:3,ink:0});expect(other.carry).toBeUndefined();
  const save=storage();expect(persistExpeditionSnapshot(GAME_DB,save,held)).toBe(true);
  const restored=loadExpeditionCheckpoint(GAME_DB,save)!.state;expect(restored.carry).toEqual(held.carry);
  const next=travelBattle(restored),plain=travelBattle(other);expect(next.expedition!.path).toEqual(plain.expedition!.path);
  expect(next.battle!.stacks?.trial_edge).toBe(3);expect(next.carry).toBeUndefined();
  const a=cast(next,"tr_split"),b=cast(plain,"tr_split");const hits=(s:TrialState)=>s.events.flatMap(e=>e.type==="damage"?[e.amount]:[]);
  expect(hits(a)).toEqual([11,11]);expect(hits(b)).toEqual([6,6]);expect(a.battle?.stacks?.trial_edge).toBe(0);
 });
 it("spending stacks before victory gives only one next battle and opposite-build relic is not an automatic win",()=>{
  const on=battleWith("edge");const s=cast(cast(on,"tr_open"),"tr_split");expect(s.phase).toBe("loot");expect(s.carry).toEqual({edge:0,ink:0});expect(travelBattle(s).battle!.stacks?.trial_edge).toBe(1);
  const ink=battleWith("ink","talisman",["tr_ink","tr_flare","tr_strike","tr_ash","tr_guard"]);expect(ink.battle!.stacks?.trial_ink).toBe(1);
  const off=battleWith("edge","talisman",["tr_ink","tr_flare","tr_strike","tr_ash","tr_guard"]);expect(off.battle!.stacks?.trial_ink??0).toBe(0);
  expect(off.battle!.stacks?.trial_edge).toBe(1);
 });
 it("refuses a new relic on an old map even in a snapshot",()=>{
  const s=createTrial(GAME_DB,3,"blade","expedition"),save=storage();expect(persistExpeditionSnapshot(GAME_DB,save,s)).toBe(true);
  const raw=JSON.parse(save.getItem(EXPEDITION_CHECKPOINT_KEY)!);delete raw.state.expedition.map.relicSet;raw.state.relics=["edge"];save.setItem(EXPEDITION_CHECKPOINT_KEY,JSON.stringify(raw));expect(loadExpeditionCheckpoint(GAME_DB,save)).toBeNull();
 });
});
it("ink carry rewards an unused stack, not an unconditional damage buff",()=>{
 const ids=["tr_ink","tr_flare","tr_strike","tr_ash","tr_guard"];
 const ink=battleWith("ink","talisman",ids),sword=battleWith("sword","talisman",ids);
 const win=(s:TrialState)=>{const a=cast(cast(cast(s,"tr_ink"),"tr_flare"),"tr_strike");return a.phase==="battle"?act(a,{type:"endTurn"}):a;};
 const a=win(ink),b=win(sword);expect(a.phase).toBe("loot");expect(b.phase).toBe("loot");expect(a.carry).toEqual({edge:0,ink:2});
 const next=travelBattle(a),other=travelBattle(b);expect(next.expedition!.path).toEqual(other.expedition!.path);
 expect(next.battle!.stacks?.trial_ink).toBe(2);const hit=(s:TrialState)=>s.events.flatMap(e=>e.type==="damage"?[e.amount]:[]);
 expect(hit(cast(next,"tr_ash"))[0]).toBe(11);expect(hit(cast(other,"tr_ash"))[0]).toBe(6);
});
