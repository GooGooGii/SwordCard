import {describe,expect,it} from "vitest";
import {GAME_DB} from "../../src/content";
import {cardDef} from "../../src/core/cards";
import {createTrial,trialAction,trialDb,type TrialState} from "../../src/core/trial/run";

const db=trialDb(GAME_DB,true);
const act=(s:TrialState,uid:number)=>trialAction(GAME_DB,s,{type:"camp",choice:"forge",uid});
describe("expedition camp forging",()=>{
  it("uses only one camp action, and changes the chosen copy rather than refilling life",()=>{
    const start=createTrial(GAME_DB,8,"talisman","expedition");
    const camp={...start,phase:"camp" as const,hp:29,gold:51};
    const card=camp.deck.find(c=>c.defId==="tr_ink")!;
    const forged=act(camp,card.uid);
    expect(forged).toMatchObject({phase:"route",hp:29,gold:51});
    expect(forged.deck.filter(c=>c.upgraded).map(c=>c.uid)).toEqual([card.uid]);
    expect(cardDef(db,forged.deck.find(c=>c.uid===card.uid)!).effects).toContainEqual({kind:"apply",status:"poison",amount:6,to:"target"});
    expect(camp.deck.find(c=>c.uid===card.uid)?.upgraded).toBe(false);
    expect(()=>act(forged,card.uid)).toThrow();
    expect(()=>act({...forged,phase:"camp"},card.uid)).toThrow();
    expect(()=>act(camp,999)).toThrow();
    const rested=trialAction(GAME_DB,camp,{type:"camp",choice:"rest"});
    expect(rested).toMatchObject({phase:"route",hp:44,gold:51,deck:camp.deck});
  });
  it("keeps short trial unchanged and preserves spend rules for both play styles",()=>{
    const short=createTrial(GAME_DB,8,"blade");
    expect(()=>act({...short,phase:"camp"},6)).toThrow();
    expect(trialDb(GAME_DB).cards.tr_guard?.upgrade).toBeUndefined();
    expect(cardDef(db,"tr_split",true).effects[0]).toMatchObject({hits:2,per:{key:"trial_edge",amount:3,consume:true}});
    expect(cardDef(db,"tr_ash",true).effects[1]).toMatchObject({kind:"detonate",multiplier:3});
    expect(cardDef(db,"tr_ash",true).art).toBe(db.cards.tr_ash?.art);
  });
});
