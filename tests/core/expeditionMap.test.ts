import { describe, expect, it } from "vitest";
import { expeditionChoices, expeditionMap, travelExpedition } from "../../src/core/trial/expeditionMap";

describe("multi-floor expedition routes",()=>{
  it("replays the same seed and changes multiple route layouts over several seeds",()=>{
    expect(expeditionMap(3)).toEqual(expeditionMap(3));
    const layouts=new Set(Array.from({length:16},(_,i)=>JSON.stringify(expeditionMap(i).rows)));
    expect(layouts.size).toBeGreaterThan(12);
  });

  it("has only legal upward steps, with every node reachable and every branch leading to the boss",()=>{
    for(let i=0;i<40;i++){
      const map=expeditionMap(i);
      const ids=map.rows.flat().map(n=>n.id);
      expect(new Set(ids).size).toBe(ids.length);
      expect(map.rows[0]?.[0]?.kind).toBe("start");
      expect(map.rows.at(-1)?.[0]?.kind).toBe("boss");
      for(let row=0;row<map.rows.length-1;row++){
        const available=new Set<string>();
        for(const a of map.rows[row]!){
          const steps=expeditionChoices(map,a.id);
          expect(steps.length).toBeGreaterThan(0);
          for(const b of steps){
            expect(b.row).toBe(row+1);
            expect(Math.abs(a.lane-b.lane)).toBeLessThanOrEqual(1);
            available.add(b.id);
          }
        }
        expect([...available].sort()).toEqual(map.rows[row+1]!.map(n=>n.id).sort());
      }
    }
  });

  it("permits different committed strategies without allowing an unreachable node",()=>{
    const map=expeditionMap(3);
    const first=expeditionChoices(map,"0:1");
    expect(first).toHaveLength(3);
    expect(()=>travelExpedition(map,[],"5:1")).toThrow();
    expect(()=>travelExpedition(map,["1:0"],"2:2")).toThrow();
    const choose=(lane:number)=>{
      let path=travelExpedition(map,[],`1:${lane}`);
      for(let row=2;row<map.rows.length;row++){
        const next=expeditionChoices(map,path.at(-1)!);
        const option=next.find(n=>n.lane===lane)??next[0]!;
        path=travelExpedition(map,path,option.id);
      }
      return path;
    };
    const a=choose(0), b=choose(2);
    expect(a).not.toEqual(b);
    expect(a.at(-1)).toEqual(b.at(-1));
    expect(a).toHaveLength(11);
    expect(map.rows.some(row=>row.some(n=>n.kind==="camp"))).toBe(true);
    expect(map.rows.some(row=>row.some(n=>n.kind==="elite"))).toBe(true);
  });
});
