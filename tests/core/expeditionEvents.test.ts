import {describe,expect,it} from "vitest";
import {applyExpeditionEvent,describeExpeditionEvent,type ExpeditionEventChoice} from "../../src/core/trial/expeditionEvents";

const sample={floor:2,hp:40,maxHp:62,gold:32,nextUid:8,deck:[
  {uid:4,defId:"tr_strike",upgraded:false},{uid:5,defId:"tr_guard",upgraded:false},{uid:7,defId:"tr_ink",upgraded:false},
]};
describe("expedition events",()=>{
  it("has four genuinely distinct event screens without reusing the bridge",()=>{
    expect([2,5,7,9].map(floor=>describeExpeditionEvent({...sample,floor}).title))
      .toEqual(["溪邊斷橋","殘頁書攤","竹刀試鋒","渡口問藥"]);
  });
  it("branches the bookstall between different cards paid in gold or HP",()=>{
    const state={...sample,floor:5};
    const a=applyExpeditionEvent(state,"aid"),b=applyExpeditionEvent(state,"risk");
    expect(a).toMatchObject({gold:14,hp:40,nextUid:9});
    expect(a.deck.at(-1)).toEqual({uid:8,defId:"tr_reed",upgraded:false});
    expect(b).toMatchObject({gold:32,hp:34,nextUid:9});
    expect(b.deck.at(-1)?.defId).toBe("tr_seal");
    expect(state.deck).toHaveLength(3);
  });
  it("transforms only the matching card; the ferry thins guard and caps recovery",()=>{
    const dojo=applyExpeditionEvent({...sample,floor:7},"aid");
    expect(dojo.gold).toBe(12);
    expect(dojo.deck.map(x=>x.defId)).toEqual(["tr_split","tr_guard","tr_ink"]);
    expect(dojo.deck.map(x=>x.uid)).toEqual([8,5,7]);
    const ferry=applyExpeditionEvent({...sample,floor:9,hp:60},"risk");
    expect(ferry.hp).toBe(62);
    expect(ferry.deck.map(c=>c.defId)).toEqual(["tr_strike","tr_ink"]);
    expect(ferry.gold).toBe(32);
  });
  it("button availability and reducer agree on funds, fatal costs and a one-card deck",()=>{
    const small={...sample,floor:5,gold:17,hp:6};
    expect(describeExpeditionEvent(small).choices.map(c=>c.disabled)).toEqual([true,true,false]);
    expect(()=>applyExpeditionEvent(small,"aid")).toThrow();
    expect(()=>applyExpeditionEvent(small,"risk")).toThrow();
    expect(applyExpeditionEvent(small,"pass")).toMatchObject({hp:6,gold:17});
    expect(()=>applyExpeditionEvent({...sample,floor:9,deck:[sample.deck[1]!]},"risk")).toThrow();
    expect(()=>applyExpeditionEvent(sample,"unknown" as ExpeditionEventChoice)).toThrow();
  });
});
