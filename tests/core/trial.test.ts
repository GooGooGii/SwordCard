import { describe, expect, it } from "vitest";
import { GAME_DB } from "../../src/content";
import { createTrial, trialAction, trialDb, CAMP_PRICE, CAMP_HEAL } from "../../src/core/trial/run";

const start=(seed=42)=>createTrial(GAME_DB,seed,"blade");
describe("independent SwordCard trial",()=>{
  it("starts immediately, offers two different decks and reproduces a seed",()=>{
    const a=start(),f=createTrial(GAME_DB,42,"talisman");
    expect(a.phase).toBe("battle");
    expect(a.battle?.hand).toHaveLength(5);
    expect(a.battle?.qi).toBe(3);
    expect(start()).toEqual(a);
    expect(f.deck.map(x=>x.defId)).not.toEqual(a.deck.map(x=>x.defId));
    expect(GAME_DB.cards.tr_strike).toBeUndefined();
    expect(trialDb(GAME_DB).cards.tr_strike).toBeDefined();
  });
  it("skipping does not give gold and moves to the expected fork",()=>{
    const a={...start(),phase:"reward" as const,floor:2,battle:null,rewards:["tr_open"],gold:32,loot:{coins:0,relic:false}};
    const skipped=trialAction(GAME_DB,a,{type:"reward",card:null});
    const selected=trialAction(GAME_DB,a,{type:"reward",card:"tr_open"});
    expect(skipped.phase).toBe("loot");
    expect(trialAction(GAME_DB,skipped,{type:"loot",choice:"continue"}).phase).toBe("route");
    expect(skipped.gold).toBe(a.gold);
    expect(skipped.deck).toHaveLength(10);
    expect(selected.deck).toHaveLength(11);
    expect(a.deck).toHaveLength(10);
    expect(()=>trialAction(GAME_DB,a,{type:"reward",card:"not-offered"})).toThrow();
  });
  it("collects coins, cards and the elite relic separately without paying twice",()=>{
    const a={...start(),phase:"loot" as const,floor:3,battle:null,rewards:["tr_open"],loot:{coins:29,relic:true}};
    const buy=(s:typeof a,choice:"coins"|"cards"|"relic"|"continue")=>trialAction(GAME_DB,s,{type:"loot",choice});
    const coins=buy(a,"coins");
    expect(coins.gold).toBe(29);
    expect(()=>trialAction(GAME_DB,coins,{type:"loot",choice:"coins"})).toThrow();
    const card=trialAction(GAME_DB,trialAction(GAME_DB,coins,{type:"loot",choice:"cards"}),{type:"reward",card:"tr_open"});
    expect(card.deck).toHaveLength(11);
    expect(()=>trialAction(GAME_DB,card,{type:"loot",choice:"cards"})).toThrow();
    const relic=trialAction(GAME_DB,trialAction(GAME_DB,card,{type:"loot",choice:"relic"}),{type:"relic",relic:"sword"});
    expect(relic.relics).toEqual(["sword"]);
    expect(()=>trialAction(GAME_DB,relic,{type:"loot",choice:"relic"})).toThrow();
    expect(buy(a,"continue").gold).toBe(0);
    expect(a.deck).toHaveLength(10);
  });
  it("stocks a deterministic merchant and enforces scarcity, unique IDs and specific removal",()=>{
    const startShop=(gold:number)=>trialAction(GAME_DB,{...start(3),phase:"route",floor:2,battle:null,gold,hp:33},{type:"route",route:"shop"});
    const a=startShop(32), wealthy=startShop(80);
    expect(a.shop).toEqual(wealthy.shop);
    expect(a.shop?.offers).toHaveLength(4);
    const [first,,,rare]=a.shop!.offers;
    expect(new Set(a.shop!.offers.map(o=>o.id)).size).toBe(4);
    expect(()=>trialAction(GAME_DB,a,{type:"shop",choice:"buy",card:rare!.id})).toThrow();
    const purchase=trialAction(GAME_DB,a,{type:"shop",choice:"buy",card:first!.id});
    expect(purchase.gold).toBe(32-first!.price);
    expect(purchase.deck.at(-1)).toMatchObject({uid:a.nextUid,defId:first!.id});
    expect(()=>trialAction(GAME_DB,purchase,{type:"shop",choice:"buy",card:first!.id})).toThrow();
    expect(()=>trialAction(GAME_DB,purchase,{type:"shop",choice:"remove",uid:a.deck[0]!.uid})).toThrow();
    const victim=a.deck.at(-1)!;
    const removed=trialAction(GAME_DB,wealthy,{type:"shop",choice:"remove",uid:victim.uid});
    expect(removed.deck.map(c=>c.uid)).toEqual(a.deck.filter(c=>c.uid!==victim.uid).map(c=>c.uid));
    expect(()=>trialAction(GAME_DB,removed,{type:"shop",choice:"remove",uid:a.deck[0]!.uid})).toThrow();
    const left=trialAction(GAME_DB,a,{type:"shop",choice:"leave"});
    expect(left).toMatchObject({phase:"battle",floor:3,gold:32,hp:33,shop:null,path:["shop"]});
  });
  it("safe and elite routes use different opponents, risk and economy on the same seed",()=>{
    const s={...start(),phase:"route" as const,floor:2,battle:null,hp:33,gold:32};
    const camp=trialAction(GAME_DB,s,{type:"route",route:"safe"});
    const elite=trialAction(GAME_DB,s,{type:"route",route:"elite"});
    const rested=trialAction(GAME_DB,camp,{type:"camp",choice:"rest"});
    const thinned=trialAction(GAME_DB,camp,{type:"camp",choice:"remove"});
    expect(elite.floor).toBe(3);
    expect(rested.floor).toBe(3);
    expect(rested.hp).toBe(s.hp+CAMP_HEAL);
    expect(elite.hp).toBe(s.hp);
    expect(rested.battle?.enemies[0]?.defId).not.toBe(elite.battle?.enemies[0]?.defId);
    expect(thinned.gold).toBe(s.gold-CAMP_PRICE);
    expect(thinned.deck).toHaveLength(s.deck.length-1);
  });
  it("losing ends the run with no retry",()=>{
    const a=start(); const battle=structuredClone(a.battle!);
    battle.party[0]!.hp=1; battle.party[0]!.block=0;
    battle.enemies[0]!.intent={moveId:"root",target:0,cancelled:false,halved:false};
    const lost=trialAction(GAME_DB,{...a,battle},{type:"endTurn"});
    expect(lost.phase).toBe("lost");
    expect(()=>trialAction(GAME_DB,lost,{type:"endTurn"})).toThrow();
  });
});
