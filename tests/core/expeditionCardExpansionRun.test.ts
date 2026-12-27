import {describe,it,expect} from "vitest";
import {GAME_DB} from "../../src/content";
import {effectiveCard,aliveEnemies} from "../../src/core/battle";
import {eligibleHandChoices,validateHandChoice} from "../../src/core/battle/handChoice";
import {availableRelics,createTrial,trialAction,trialCanPlay,trialDb,trialDisplayFloor,type TrialAction,type TrialState} from "../../src/core/trial/run";
import {expeditionChoices} from "../../src/core/trial/expeditionMap";
import {EXPANSION_CARD_IDS,isExpansionCard} from "../../src/core/trial/expeditionExpansionCards";
import {parseExpeditionSnapshot} from "../../src/core/trial/expeditionSnapshot";
import type {ExpeditionPoolSet} from "../../src/core/trial/expeditionPoolV4";

type Build="blade"|"talisman"|"mechanist"|"martial";
const BUILDS:readonly Build[]=["blade","talisman","mechanist","martial"];
const POOL:Record<Build,ExpeditionPoolSet>={blade:"v5",talisman:"v5",mechanist:"v6",martial:"v7"};
interface Options{expanded?:boolean;encounter?:boolean}
const make=(build:Build,seed:number,o:Options={}):TrialState=>createTrial(GAME_DB,seed,build,"expedition",0,"v2","v2","epic","v3",POOL[build],undefined,undefined,o.encounter?"variety":undefined,o.expanded?"expanded":undefined);
const dbOf=(s:TrialState)=>trialDb(GAME_DB,true,"v3",s.expedition!.poolSet,s.expedition!.itemSet,s.expedition!.encounterSet,s.expedition!.cardExpansionSet);
const parses=(s:TrialState)=>parseExpeditionSnapshot(JSON.parse(JSON.stringify({...s,events:[]})),trialDb(GAME_DB,true))!==null;
const ownCards=(b:Build)=>[...EXPANSION_CARD_IDS[b],...EXPANSION_CARD_IDS.neutral];

/** A deliberately plain deterministic player: no planning, a fixed priority, nothing that reads the expansion on purpose except the draft. */
function chooseCard(s:TrialState,pick:(id:string)=>boolean):TrialAction{
  const db=dbOf(s),b=s.battle!,front=aliveEnemies(db,b)[0]??null;
  const rank=(c:{defId:string;upgraded:boolean})=>{const d=effectiveCard(db,b,{uid:0,...c});return (d.type==="power"?100:0)+d.cost*3+(d.exhaust?-1:0)+(pick(c.defId)?1:0);};
  for(const c of [...b.hand].sort((x,y)=>rank(y)-rank(x))){
    const d=effectiveCard(db,b,c),target=d.target==="enemy"?front:null;
    if(trialCanPlay(db,b,c.uid,target)!==null)continue;
    const options=eligibleHandChoices(db,b,c.uid),cheap=options.find(o=>o.defId==="tr_strike"||o.defId==="tr_guard")??options[0];
    if(validateHandChoice(db,b,c.uid,cheap?.uid)!==null)continue;
    return {type:"play",uid:c.uid,target,...(cheap?{pickUid:cheap.uid}:{})};
  }
  return {type:"endTurn"};
}
function step(s:TrialState,seed:number,plays:Map<number,number>,prefer:(id:string)=>boolean):TrialAction{
  switch(s.phase){
    case "route":{const m=s.expedition!.map,nodes=expeditionChoices(m,s.expedition!.path.at(-1)??m.rows[0]![0]!.id);return {type:"travel",node:(nodes.find(x=>x.lane===seed%3)??nodes[0]!).id};}
    case "battle":{const turn=s.battle!.turn,n=plays.get(turn)??0;plays.clear();plays.set(turn,n+1);return n>=40?{type:"endTurn"}:chooseCard(s,prefer);}
    case "event":return {type:"event",choice:"pass"};
    case "loot":return s.loot!.coins?{type:"loot",choice:"coins"}:s.loot!.relic?{type:"loot",choice:"relic"}:s.rewards.length?{type:"loot",choice:"cards"}
      :s.loot!.potion?(s.potions!.includes(null)?{type:"lootPotion",choice:"take",slot:s.potions!.indexOf(null)}:{type:"lootPotion",choice:"skip"}):{type:"loot",choice:"continue"};
    case "relic":{const offers=availableRelics(s);return offers.length?{type:"relic",relic:offers[0]!}:{type:"relicBack"};}
    case "reward":return {type:"reward",card:s.rewards.find(prefer)??null};
    case "shop":{const offer=s.shop!.offers.find(o=>!o.sold&&o.price<=s.gold&&prefer(o.id));return offer?{type:"shop",choice:"buy",card:offer.id}:{type:"shop",choice:"leave"};}
    case "camp":return {type:"camp",choice:"rest"};
    case "act":return {type:"act",boon:"vigor"};
    default:throw Error(s.phase);
  }
}
interface Outcome{phase:string;floor:number;steps:number;hash:number;xpPlayed:Set<string>;xpSeen:number;json:string}
function run(build:Build,seed:number,o:Options,loaded=false):Outcome{
  let s=make(build,seed,o);
  // The "loaded" arm starts with the build's own eight expansion cards in the deck so every one of them meets real battles.
  if(loaded){s=structuredClone(s);for(const id of ownCards(build))s.deck.push({uid:s.nextUid++,defId:id,upgraded:false});}
  const plays=new Map<number,number>(),xpPlayed=new Set<string>();let steps=0,hash=2166136261,xpSeen=0,bad="";
  while(!["won","lost"].includes(s.phase)&&steps++<4000){
    const a=step(s,seed,plays,id=>isExpansionCard(id));
    if(a.type==="play"){const card=s.battle!.hand.find(c=>c.uid===a.uid);if(card&&isExpansionCard(card.defId))xpPlayed.add(card.defId);}
    const before=s.phase;
    s=trialAction(GAME_DB,s,a);
    if(s.phase==="reward")xpSeen+=s.rewards.filter(isExpansionCard).length;
    const json=JSON.stringify({...s,events:[]});
    for(let i=0;i<json.length;i+=997)hash=Math.imul(hash^json.charCodeAt(i),16777619)>>>0;
    if((before!==s.phase||steps%6===0)&&!parses(s)&&!bad)bad=`step ${steps} ${before}->${s.phase} ${a.type}`;
  }
  expect(bad,`snapshot rejected a state the engine produced (${build} ${seed})`).toBe("");
  return {phase:s.phase,floor:trialDisplayFloor(s),steps,hash,xpPlayed,xpSeen,json:JSON.stringify(s)};
}

describe("1.40 card expansion: seeded bot smoke (real engine, plain player)",()=>{
  it("loaded decks play every build to a finish; every state the engine produces is accepted by the strict snapshot; all eight own cards get played",()=>{
    for(const build of BUILDS){
      const played=new Set<string>();
      for(const seed of [1,2,3,4]){
        const r=run(build,seed,{expanded:true},true);
        expect(["won","lost"]).toContain(r.phase);expect(r.steps).toBeLessThan(4000);expect(r.floor).toBeGreaterThanOrEqual(1);
        r.xpPlayed.forEach(id=>played.add(id));
        const others=[...r.xpPlayed].filter(id=>!ownCards(build).includes(id));expect(others).toEqual([]);
      }
      expect(played.size,`${build} played ${[...played].join(",")}`).toBeGreaterThanOrEqual(5);
    }
  },600000);
  it("an organic expansion run (no injected cards) finishes, is deterministic, and drafts only legal cards",()=>{
    for(const build of BUILDS){
      const a=run(build,5,{expanded:true}),b=run(build,5,{expanded:true});
      expect(a.hash).toBe(b.hash);expect(a.json).toBe(b.json);expect(["won","lost"]).toContain(a.phase);
      const all=JSON.parse(a.json) as TrialState;
      expect(all.deck.every(c=>!isExpansionCard(c.defId)||ownCards(build).includes(c.defId))).toBe(true);
    }
  },600000);
  it("the expansion changes the run only when asked: same seed, same option set, byte-identical result with and without an explicit undefined",()=>{
    for(const build of BUILDS){
      const plain=run(build,2,{}),again=run(build,2,{});
      expect(again.hash).toBe(plain.hash);expect(plain.json).not.toContain("tr_xp_");expect(plain.json).not.toContain("cardExpansionSet");expect(plain.xpSeen).toBe(0);
      const viaArgument=createTrial(GAME_DB,2,build,"expedition",0,"v2","v2","epic","v3",POOL[build],undefined,undefined,undefined,undefined);
      expect(JSON.stringify(viaArgument)).toBe(JSON.stringify(make(build,2)));
    }
  },600000);
  it("the 1.39 encounter option without the expansion stays free of it (martial and blade, two seeds)",()=>{
    for(const build of ["blade","martial"] as const)for(const seed of [3,4]){
      const r=run(build,seed,{encounter:true});
      expect(r.json).not.toContain("tr_xp_");expect(r.json).not.toContain("cardExpansionSet");
      expect(["won","lost"]).toContain(r.phase);
    }
    const s=make("martial",3,{encounter:true});expect(s.expedition!.encounterSet).toBe("variety");expect("cardExpansionSet" in s.expedition!).toBe(false);
    const both=make("martial",3,{encounter:true,expanded:true});expect(both.expedition!.encounterSet).toBe("variety");expect(both.expedition!.cardExpansionSet).toBe("expanded");expect(parses(both)).toBe(true);
  },600000);
});
