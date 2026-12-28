import{describe,it,expect}from"vitest";
import{GAME_DB}from"../../src/content";
import{createTrial}from"../../src/core/trial/run";
import{
  EXPEDITION_V5_BREADTH_CHECKPOINT_KEY,EXPEDITION_V6_BREADTH_CHECKPOINT_KEY,EXPEDITION_V7_BREADTH_CHECKPOINT_KEY,
  EXPEDITION_V5_CHECKPOINT_KEY,EXPEDITION_V6_CHECKPOINT_KEY,EXPEDITION_V7_CHECKPOINT_KEY,
  persistExpeditionBreadthSnapshot,loadExpeditionBreadthCheckpoint,clearExpeditionBreadthCheckpoint,
  persistExpeditionV5BreadthSnapshot,loadExpeditionV5BreadthCheckpoint,clearExpeditionV5BreadthCheckpoint,
  persistExpeditionV6BreadthSnapshot,loadExpeditionV6BreadthCheckpoint,
  persistExpeditionV7BreadthSnapshot,loadExpeditionV7BreadthCheckpoint,
  persistExpeditionV5Snapshot,loadExpeditionV5Checkpoint,clearExpeditionV5Checkpoint,
  persistExpeditionV6Snapshot,loadExpeditionV6Checkpoint,persistExpeditionV7Snapshot,loadExpeditionV7Checkpoint,
  type ExpeditionBreadthPool,
}from"../../src/core/trial/expeditionCheckpoint";

type Pool=ExpeditionBreadthPool;
const build=(p:Pool)=>p==="v7"?"martial":p==="v6"?"mechanist":"blade";
const mk=(pool:Pool,breadth=true,seed=7)=>createTrial(GAME_DB,seed,build(pool),"expedition",0,"v2","v2","epic","v3",pool,undefined,"variety","variety","expanded",breadth?"breadth":undefined);
function storage(){
  const m=new Map<string,string>();
  return{m,getItem:(k:string)=>m.get(k)??null,setItem:(k:string,v:string)=>{m.set(k,v);},removeItem:(k:string)=>{m.delete(k);}};
}
const pools:Pool[]=["v5","v6","v7"];
const breadthKey={v5:EXPEDITION_V5_BREADTH_CHECKPOINT_KEY,v6:EXPEDITION_V6_BREADTH_CHECKPOINT_KEY,v7:EXPEDITION_V7_BREADTH_CHECKPOINT_KEY};
const legacyKey={v5:EXPEDITION_V5_CHECKPOINT_KEY,v6:EXPEDITION_V6_CHECKPOINT_KEY,v7:EXPEDITION_V7_CHECKPOINT_KEY};
const legacy={
  v5:{persist:persistExpeditionV5Snapshot,load:loadExpeditionV5Checkpoint},
  v6:{persist:persistExpeditionV6Snapshot,load:loadExpeditionV6Checkpoint},
  v7:{persist:persistExpeditionV7Snapshot,load:loadExpeditionV7Checkpoint},
};

describe("expedition breadth checkpoints",()=>{
  it("uses three distinct keys, none equal to a legacy key",()=>{
    const all=[...Object.values(breadthKey),...Object.values(legacyKey)];
    expect(new Set(all).size).toBe(6);
  });

  for(const pool of pools)it(`${pool}: round trips under its own key and clears`,()=>{
    const s=storage(),state=mk(pool);
    expect(persistExpeditionBreadthSnapshot(GAME_DB,s,state,pool)).toBe(true);
    expect([...s.m.keys()]).toEqual([breadthKey[pool]]);
    expect(loadExpeditionBreadthCheckpoint(GAME_DB,s,pool)).toEqual({checkpoint:null,state:{...state,events:[]}});
    expect(clearExpeditionBreadthCheckpoint(s,pool)).toBe(true);
    expect(s.m.size).toBe(0);
    expect(loadExpeditionBreadthCheckpoint(GAME_DB,s,pool)).toBeNull();
  });

  it("typed wrappers match the generic API",()=>{
    const s=storage();
    expect(persistExpeditionV5BreadthSnapshot(GAME_DB,s,mk("v5"))).toBe(true);
    expect(persistExpeditionV6BreadthSnapshot(GAME_DB,s,mk("v6"))).toBe(true);
    expect(persistExpeditionV7BreadthSnapshot(GAME_DB,s,mk("v7"))).toBe(true);
    expect(loadExpeditionV5BreadthCheckpoint(GAME_DB,s)?.state.expedition?.poolSet).toBe("v5");
    expect(loadExpeditionV6BreadthCheckpoint(GAME_DB,s)?.state.expedition?.poolSet).toBe("v6");
    expect(loadExpeditionV7BreadthCheckpoint(GAME_DB,s)?.state.expedition?.poolSet).toBe("v7");
    expect(clearExpeditionV5BreadthCheckpoint(s)).toBe(true);
    expect(s.m.has(breadthKey.v5)).toBe(false);
    expect(s.m.has(breadthKey.v6)&&s.m.has(breadthKey.v7)).toBe(true);
  });

  it("refuses to persist a state of another pool, without the breadth flag",()=>{
    const s=storage();
    for(const pool of pools){
      for(const other of pools.filter(p=>p!==pool))expect(persistExpeditionBreadthSnapshot(GAME_DB,s,mk(other),pool)).toBe(false);
      expect(persistExpeditionBreadthSnapshot(GAME_DB,s,mk(pool,false),pool)).toBe(false);

    }
    expect(s.m.size).toBe(0);
  });

  it("a failed persist leaves an existing checkpoint untouched",()=>{
    const s=storage(),good=mk("v5");
    persistExpeditionBreadthSnapshot(GAME_DB,s,good,"v5");
    const before=s.m.get(breadthKey.v5);
    expect(persistExpeditionBreadthSnapshot(GAME_DB,s,mk("v6"),"v5")).toBe(false);

    expect(s.m.get(breadthKey.v5)).toBe(before);
  });

  it("terminal snapshot prevents resume even if clearing storage fails",()=>{
    for(const pool of pools){
      const s=storage(),plain=mk(pool,false,3),breadth=mk(pool,true,9);
      expect(legacy[pool].persist(GAME_DB,s,plain)).toBe(true);
      for(const phase of ["won","lost"] as const){
        expect(persistExpeditionBreadthSnapshot(GAME_DB,s,breadth,pool)).toBe(true);
        expect(loadExpeditionBreadthCheckpoint(GAME_DB,s,pool)?.state.seed).toBe(9);
        expect(persistExpeditionBreadthSnapshot(GAME_DB,s,{...breadth,phase},pool)).toBe(true);
        expect(clearExpeditionBreadthCheckpoint({...s,removeItem:()=>{throw Error("blocked")}},pool)).toBe(false);
        expect(loadExpeditionBreadthCheckpoint(GAME_DB,s,pool)).toBeNull();
        expect(legacy[pool].load(GAME_DB,s)?.state.seed).toBe(3);
      }
    }
  });
  it("load rejects mismatched pool, missing breadth, terminal, and corrupt payloads",()=>{
    for(const pool of pools){
      const s=storage();
      // A valid snapshot of another pool or without breadth planted under this pool's breadth key.
      for(const other of pools.filter(p=>p!==pool)){
        const t=storage();persistExpeditionBreadthSnapshot(GAME_DB,t,mk(other),other);
        s.setItem(breadthKey[pool],t.m.get(breadthKey[other])!);
        expect(loadExpeditionBreadthCheckpoint(GAME_DB,s,pool)).toBeNull();
      }
      const plain=storage();legacy[pool].persist(GAME_DB,plain,mk(pool,false));
      s.setItem(breadthKey[pool],plain.m.get(legacyKey[pool])!);
      expect(loadExpeditionBreadthCheckpoint(GAME_DB,s,pool)).toBeNull();
      const t=storage();persistExpeditionBreadthSnapshot(GAME_DB,t,mk(pool),pool);
      const won=JSON.parse(t.m.get(breadthKey[pool])!);won.state.phase="won";
      s.setItem(breadthKey[pool],JSON.stringify(won));
      expect(loadExpeditionBreadthCheckpoint(GAME_DB,s,pool)).toBeNull();
      for(const bad of["","{","null","[]",'{"version":1}','{"version":2,"state":{}}',"x".repeat(100001)]){
        s.setItem(breadthKey[pool],bad);
        expect(loadExpeditionBreadthCheckpoint(GAME_DB,s,pool)).toBeNull();
      }
    }
  });

  it("storage failures are handled, not thrown",()=>{
    const boom=()=>{throw new Error("blocked");};
    const bad={getItem:boom,setItem:boom,removeItem:boom};
    for(const pool of pools){
      expect(persistExpeditionBreadthSnapshot(GAME_DB,bad,mk(pool),pool)).toBe(false);
      expect(loadExpeditionBreadthCheckpoint(GAME_DB,bad,pool)).toBeNull();
      expect(clearExpeditionBreadthCheckpoint(bad,pool)).toBe(false);
    }
  });

  it("an unknown pool at runtime fails closed",()=>{
    const s=storage(),p="v4" as unknown as Pool;
    expect(persistExpeditionBreadthSnapshot(GAME_DB,s,mk("v5"),p)).toBe(false);
    expect(loadExpeditionBreadthCheckpoint(GAME_DB,s,p)).toBeNull();
    expect(clearExpeditionBreadthCheckpoint(s,p)).toBe(false);
  });

  for(const pool of pools)it(`${pool}: legacy and breadth slots are isolated`,()=>{
    const s=storage(),plain=mk(pool,false,3),breadth=mk(pool,true,9);
    expect(legacy[pool].persist(GAME_DB,s,plain)).toBe(true);
    expect(persistExpeditionBreadthSnapshot(GAME_DB,s,breadth,pool)).toBe(true);
    expect(legacy[pool].load(GAME_DB,s)?.state.seed).toBe(plain.seed);
    expect(loadExpeditionBreadthCheckpoint(GAME_DB,s,pool)?.state.seed).toBe(breadth.seed);
    // Clearing one never touches the other.
    clearExpeditionBreadthCheckpoint(s,pool);
    expect(legacy[pool].load(GAME_DB,s)?.state.seed).toBe(plain.seed);
    persistExpeditionBreadthSnapshot(GAME_DB,s,breadth,pool);
    if(pool==="v5")clearExpeditionV5Checkpoint(s);
    else s.removeItem(legacyKey[pool]);
    expect(loadExpeditionBreadthCheckpoint(GAME_DB,s,pool)?.state.seed).toBe(breadth.seed);
  });

  it("legacy APIs never read the breadth keys and keep their old behavior",()=>{
    for(const pool of pools){
      const s=storage();
      persistExpeditionBreadthSnapshot(GAME_DB,s,mk(pool),pool);
      expect(legacy[pool].load(GAME_DB,s)).toBeNull();
      // New breadth flag must never invade a legacy slot, even if the caller chooses the wrong API.
      const t=storage(),plain=mk(pool,false,3);
      expect(legacy[pool].persist(GAME_DB,t,plain)).toBe(true);
      const before=t.m.get(legacyKey[pool]);
      expect(legacy[pool].persist(GAME_DB,t,mk(pool))).toBe(false);
      expect(t.m.get(legacyKey[pool])).toBe(before);
      expect(legacy[pool].load(GAME_DB,t)?.state.seed).toBe(plain.seed);
      t.setItem(legacyKey[pool],s.m.get(breadthKey[pool])!);
      expect(legacy[pool].load(GAME_DB,t)).toBeNull();
      // A different pool's breadth state does not leak into this pool's breadth slot.
      for(const other of pools.filter(p=>p!==pool))expect(loadExpeditionBreadthCheckpoint(GAME_DB,s,other)).toBeNull();
    }
  });
});
