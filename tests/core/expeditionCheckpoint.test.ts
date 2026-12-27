import { describe, expect, it } from "vitest";
import { GAME_DB } from "../../src/content";
import { trialAction, createTrial, type TrialAction } from "../../src/core/trial/run";
import { expeditionChoices } from "../../src/core/trial/expeditionMap";
import { appendCheckpoint, clearExpeditionCheckpoint, loadExpeditionCheckpoint, makeCheckpoint, persistExpeditionCheckpoint, persistExpeditionSnapshot, EXPEDITION_CHECKPOINT_KEY } from "../../src/core/trial/expeditionCheckpoint";

function storage(){
  const data=new Map<string,string>();
  return {data,getItem:(k:string)=>data.get(k)??null,setItem:(k:string,v:string)=>{data.set(k,v);},removeItem:(k:string)=>{data.delete(k);}};
}
const choose=(state:ReturnType<typeof createTrial>):TrialAction=>({type:"travel",node:expeditionChoices(state.expedition!.map,"0:1")[1]!.id});

describe("versioned expedition checkpoint",()=>{
  it("replays a precise battle across reload while leaving story saves alone",()=>{
    const s=storage();
    s.setItem("xiaoyao.save.0","story sentinel");
    let state=createTrial(GAME_DB,4,"blade","expedition"), checkpoint=makeCheckpoint(4,"blade");
    const travel=choose(state);
    for(const action of [travel,{type:"endTurn"} as const]){
      state=trialAction(GAME_DB,state,action);
      checkpoint=appendCheckpoint(checkpoint,action);
      expect(persistExpeditionCheckpoint(s,checkpoint)).toBe(true);
    }
    expect(loadExpeditionCheckpoint(GAME_DB,s)?.state).toMatchObject({phase:"battle",floor:1,hp:state.hp,battle:{qi:state.battle?.qi,turn:2,hand:state.battle?.hand,draw:state.battle?.draw,rng:state.battle?.rng}});
    expect(s.getItem("xiaoyao.save.0")).toBe("story sentinel");
    expect(clearExpeditionCheckpoint(s)).toBe(true);
    expect(loadExpeditionCheckpoint(GAME_DB,s)).toBeNull();
    expect(s.getItem("xiaoyao.save.0")).toBe("story sentinel");
  });
  it("refuses stale schema or an impossible route without writing anything",()=>{
    const s=storage();
    expect(persistExpeditionCheckpoint(s,makeCheckpoint(3,"talisman"))).toBe(true);
    const [key]=[...s.data.keys()];
    const stale=JSON.stringify({version:2,seed:3,build:"talisman",actions:[]});
    s.setItem(key!,stale);
    expect(loadExpeditionCheckpoint(GAME_DB,s)).toBeNull();
    expect(s.getItem(key!)).toBe(stale);
    s.setItem(key!,JSON.stringify({version:1,seed:3,build:"talisman",actions:[{type:"travel",node:"11:1"}]}));
    expect(loadExpeditionCheckpoint(GAME_DB,s)).toBeNull();
  });
  it("does not throw when storage access is blocked",()=>{
    const fail=()=>{throw new Error("blocked")};
    const s={getItem:fail,setItem:fail,removeItem:fail};
    expect(loadExpeditionCheckpoint(GAME_DB,s)).toBeNull();
    expect(persistExpeditionCheckpoint(s,makeCheckpoint(3,"blade"))).toBe(false);
    expect(clearExpeditionCheckpoint(s)).toBe(false);
  });
  it("refuses to resume a terminal battle even if its entry still exists",()=>{
    const storageCopy=storage();
    let state=createTrial(GAME_DB,4,"blade","expedition"), checkpoint=makeCheckpoint(4,"blade");
    const travel=choose(state);
    state=trialAction(GAME_DB,state,travel);checkpoint=appendCheckpoint(checkpoint,travel);
    for(let i=0;i<30&&state.phase==="battle";i++){
      const wait={type:"endTurn"} as const;
      state=trialAction(GAME_DB,state,wait);checkpoint=appendCheckpoint(checkpoint,wait);
    }
    expect(state.phase).toBe("lost");
    expect(persistExpeditionCheckpoint(storageCopy,checkpoint)).toBe(true);
    expect(loadExpeditionCheckpoint(GAME_DB,storageCopy)).toBeNull();
  });
  it("restores an exact settled snapshot rather than re-running turns using new balance",()=>{
    const storageCopy=storage();
    const start=createTrial(GAME_DB,4,"blade","expedition");
    const live=trialAction(GAME_DB,start,choose(start));
    const settled=trialAction(GAME_DB,live,{type:"endTurn"});
    const b=settled.battle!;
    // A legitimate balance revision can change starting enemy HP while
    // compatibility must not undo damage already taken in the saved battle.
    b.enemies[0]!.maxHp+=10;
    b.enemies[0]!.hp+=2;
    expect(persistExpeditionSnapshot(GAME_DB,storageCopy,settled)).toBe(true);
    const raw=JSON.parse(storageCopy.getItem(EXPEDITION_CHECKPOINT_KEY)!);
    expect(raw.version).toBe(2);
    expect(loadExpeditionCheckpoint(GAME_DB,storageCopy)).toEqual({checkpoint:null,state:{...settled,events:[]}});
    raw.state.expedition.path=["11:1"];
    storageCopy.setItem(EXPEDITION_CHECKPOINT_KEY,JSON.stringify(raw));
    expect(loadExpeditionCheckpoint(GAME_DB,storageCopy)).toBeNull();
  });
  it("does not rewrite a v1 journal until a successful upgrade is saved",()=>{
    const storageCopy=storage();
    const initial=makeCheckpoint(4,"blade");
    expect(persistExpeditionCheckpoint(storageCopy,initial)).toBe(true);
    const first=loadExpeditionCheckpoint(GAME_DB,storageCopy)!;
    expect(first.checkpoint).toEqual(initial);
    expect(JSON.parse(storageCopy.getItem(EXPEDITION_CHECKPOINT_KEY)!).version).toBe(1);
    expect(persistExpeditionSnapshot(GAME_DB,storageCopy,first.state)).toBe(true);
    expect(loadExpeditionCheckpoint(GAME_DB,storageCopy)).toEqual({checkpoint:null,state:first.state});
  });
});

it(" preserves legacy encounter plans while persisting the new marshal marker",()=>{
  const start=Array.from({length:24},(_,seed)=>createTrial(GAME_DB,seed,"blade","expedition")).find(s=>s.expedition!.map.rows[6]!.some(n=>n.encounter==="marshal"))!;
  expect(start).toBeDefined();
  const s=storage();
  expect(persistExpeditionCheckpoint(s,makeCheckpoint(start.seed,start.build))).toBe(true);
  const legacy=loadExpeditionCheckpoint(GAME_DB,s)!.state;
  expect(legacy.expedition!.map.rows.flat().some(n=>n.encounter==="marshal")).toBe(false);
  expect(persistExpeditionSnapshot(GAME_DB,s,legacy)).toBe(true);
  expect(loadExpeditionCheckpoint(GAME_DB,s)!.state.expedition).toEqual(legacy.expedition);
  expect(persistExpeditionSnapshot(GAME_DB,s,start)).toBe(true);
  expect(loadExpeditionCheckpoint(GAME_DB,s)!.state.expedition).toEqual(start.expedition);
});
