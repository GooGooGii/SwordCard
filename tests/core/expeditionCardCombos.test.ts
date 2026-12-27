import { describe, expect, it } from "vitest";
import { GAME_DB } from "../../src/content";
import { startBattle } from "../../src/core/battle";
import { createTrial, trialAction, trialDb, type TrialBuild, type TrialState } from "../../src/core/trial/run";
import { expeditionRewardChoices } from "../../src/core/trial/expeditionCardCombos";
import { trialComboPreview } from "../../src/ui/trial/trialCombo";

const expedition=trialDb(GAME_DB,true);
const deckOf=(...ids:string[])=>ids.map((defId,i)=>({uid:i+1,defId,upgraded:false}));
function setup(build:TrialBuild,...ids:string[]):TrialState{
  const s=createTrial(GAME_DB,11,build,"expedition");
  const deck=deckOf(...ids);
  const battle=startBattle(expedition,{seed:11,party:[{charId:"li_xiaoyao",hp:62,maxHp:62}],deck,enemies:["trial_idol_boss"]}).state;
  return {...s,phase:"battle",floor:4,battle,deck};
}
const cast=(s:TrialState,uid:number)=>trialAction(GAME_DB,s,{type:"play",uid,target:0});
const damage=(s:TrialState)=>s.events.flatMap(e=>e.type==="damage"?[e.amount]:[]);

describe("expedition combo payoffs",()=>{
  it("breaks posture then spends edge on both blade hits, and predicts the actual value",()=>{
    const s=setup("blade","tr_open","tr_split");
    const primed=cast(s,1);
    expect(primed.battle!.stacks?.trial_edge).toBe(2);
    expect(trialComboPreview(expedition,primed.battle!,expedition.cards.tr_split!,0)).toMatchObject({damage:13,hits:2});
    const spent=cast(primed,2);
    expect(damage(spent)).toEqual([13,13]);
    expect(spent.battle!.stacks?.trial_edge).toBe(0);
    const reverse=cast(s,2);
    expect(damage(reverse)).toEqual([5,5]);
    expect(cast(reverse,1).battle!.enemies[0]!.hp).toBeGreaterThan(spent.battle!.enemies[0]!.hp);
  });
  it("does not double-spend ink or poison; target poison is distinct from the caster's ink",()=>{
    const s=setup("talisman","tr_ink","tr_flare","tr_ash");
    const primed=cast(cast(s,1),2);
    expect(primed.battle!.stacks?.trial_ink).toBe(3);
    expect(primed.battle!.enemies[0]!.status.poison).toBe(9);
    expect(trialComboPreview(expedition,primed.battle!,expedition.cards.tr_ash!,0)).toMatchObject({damage:14,hits:1});
    const spent=cast(primed,3);
    expect(damage(spent)).toEqual([14,18]);
    expect(spent.battle!.stacks?.trial_ink).toBe(0);
    expect(spent.battle!.enemies[0]!.status.poison).toBe(0);
    expect(damage(cast(s,3))).toEqual([5]);
  });
  it("keeps short-trial effects, original art and costs intact, and offers real first-draft alternatives",()=>{
    const short=trialDb(GAME_DB);
    expect(short.cards.tr_gust!.effects.some(e=>e.kind==="stack")).toBe(false);
    expect(short.cards.tr_split!.effects).toEqual([{kind:"damage",amount:5,hits:2}]);
    expect(expedition.cards.tr_split).toMatchObject({art:short.cards.tr_split!.art,cost:short.cards.tr_split!.cost});
    expect(expeditionRewardChoices(["tr_reed","tr_seal","tr_ash","tr_split","tr_gust"],deckOf("tr_gust"),"blade")).toEqual(["tr_split","tr_reed","tr_seal"]);
    expect(expeditionRewardChoices(["tr_reed","tr_seal","tr_ash","tr_split"],deckOf("tr_ink"),"talisman")).toEqual(["tr_ash","tr_reed","tr_seal"]);
    expect(expeditionRewardChoices(["tr_reed","tr_seal","tr_ash","tr_gust"],deckOf("tr_gust","tr_split"),"blade")).toEqual(["tr_reed","tr_seal","tr_ash"]);
  });
});
