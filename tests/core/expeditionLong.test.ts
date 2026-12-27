import {describe,expect,it} from "vitest";
import {GAME_DB} from "../../src/content";
import {availableRelics, createTrial, describeActTransition, isLongExpedition, resolveTrialCombat, trialAction, trialAct, trialCanPlay, trialDb, trialDisplayFloor, trialRelicCap, trialTotalFloors,type TrialAction,type TrialState} from "../../src/core/trial/run";
import {expeditionActSeed, expeditionActTwoMap, expeditionChoices, expeditionMap} from "../../src/core/trial/expeditionMap";
import {ACT_TWO_CORPSE,ACT_TWO_ENEMY,pickActTwoEncounter} from "../../src/core/trial/expeditionActTwo";
import {EXPEDITION_CHECKPOINT_KEY,loadExpeditionCheckpoint,persistExpeditionSnapshot} from "../../src/core/trial/expeditionCheckpoint";
import {recordChallengeResult,type ChallengeProgress} from "../../src/core/trial/expeditionChallenge";
const db=trialDb(GAME_DB,true);
const run=(s:TrialState,a:TrialAction)=>trialAction(GAME_DB,s,a);
const make=(seed=7,long=true)=>createTrial(GAME_DB,seed,"blade","expedition",0,"v2","v2",long?"long":"standard");
const store=()=>{const m=new Map<string,string>();return {getItem:(k:string)=>m.get(k)??null,setItem:(k:string,v:string)=>{m.set(k,v)},removeItem:(k:string)=>{m.delete(k)}};};
function roundtrip(s:TrialState){const mem=store();expect(persistExpeditionSnapshot(GAME_DB,mem,s),`${s.phase} act${trialAct(s)} floor${s.floor}`).toBe(true);const got=loadExpeditionCheckpoint(GAME_DB,mem)?.state;expect(got,`${s.phase} act${trialAct(s)} floor${s.floor}`).not.toBeNull();expect(got?.expedition).toEqual(s.expedition);expect(got?.deck).toEqual(s.deck);expect(got?.relics).toEqual(s.relics);expect(got?.hp).toEqual(s.hp);return {state:got!,mem};}
const nextNode=(s:TrialState)=>expeditionChoices(s.expedition!.map,s.expedition!.path.at(-1)??"0:1")[0]!;
const strong=(s:TrialState):TrialState=>({...s,hp:400,maxHp:400,deck:Array.from({length:12},(_,i)=>({uid:i+1,defId:i<8?"tr_split":"tr_end",upgraded:true})),nextUid:13});
function fight(s:TrialState){for(let i=0;i<350&&s.phase==="battle";i++){
 const b=s.battle!,target=b.enemies.findIndex(e=>!e.dead);const c=b.hand.find(c=>trialCanPlay(db,b,c.uid,db.cards[c.defId]?.target==="enemy"?target:null)===null);
 s=resolveTrialCombat(db,s,c?{type:"play",uid:c.uid,target:db.cards[c.defId]?.target==="enemy"?target:null}:{type:"endTurn"}).next;
 }expect(s.phase).not.toBe("battle");return s;}
function advance(s:TrialState,save=false):TrialState{
 if(save)roundtrip(s);
 switch(s.phase){case "route":return run(s,{type:"travel",node:nextNode(s).id});case "battle":return fight(s);case "loot":return s.loot?.coins?run(s,{type:"loot",choice:"coins"}):run(s,{type:"loot",choice:"continue"});case "event":return run(s,{type:"event",choice:"pass"});case "shop":return run(s,{type:"shop",choice:"leave"});case "camp":return run(s,{type:"camp",choice:"rest"});default:throw Error(s.phase);}
}
function firstAct(s:TrialState,save=false){for(let i=0;i<100&&s.phase!=="act"&&s.phase!=="won"&&s.phase!=="lost";i++)s=advance(s,save);return s;}
function norm(s:TrialState){const {expedition,...rest}=s;const {length,...old}=expedition!;return {...rest,expedition:old};}
describe("optional two-act expedition",()=>{
 it("keeps legacy modes and Act 1 seeded map/RNG exact",()=>{
  const a=make(7,false),b=make(7,true);expect(norm(b)).toEqual(a);expect(trialTotalFloors(a)).toBe(11);expect(trialTotalFloors(b)).toBe(22);expect(trialRelicCap(a)).toBe(3);expect(trialRelicCap(b)).toBe(5);
  expect(expeditionActSeed(7,1)).toBe(7);expect(expeditionActSeed(7,2)).not.toBe(7);expect(expeditionActTwoMap(7)).toEqual(expeditionActTwoMap(7));expect(expeditionActTwoMap(7).rows).not.toEqual(expeditionMap(7).rows);
  let x=strong(a),y=strong(b);for(let i=0;i<100&&x.phase!=="won";i++){expect(norm(y)).toEqual(x);x=advance(x);y=advance(y);}
  expect(x.phase).toBe("won");expect(y.phase).toBe("loot");expect(y.floor).toBe(11);expect(y.loot?.coins).toBeGreaterThanOrEqual(40);expect(y.loot?.potion).toBeTruthy();expect(y.rewards.length).toBe(3);
 });
 it("Act transition persists, offers an exact-once choice and starts a distinct seeded second map",()=>{
  let s=firstAct(strong(make(7,true)),true);expect(s.phase).toBe("act");s={...s,hp:250,relics:["sword","guard","qi"],potions:["tr_potion_herb",null,null]};
  const back=roundtrip(s).state;const view=describeActTransition(back,db);expect(view.heal).toBe(75);expect(view.hpAfterHeal).toBe(325);
  const act2=run(back,{type:"act",boon:"vigor"});expect(trialAct(act2)).toBe(2);expect(act2.hp).toBe(331);expect(act2.maxHp).toBe(406);expect(act2.floor).toBe(0);expect(trialDisplayFloor(act2)).toBe(11);expect(act2.expedition?.path).toEqual([]);expect(act2.expedition?.map).toEqual(expeditionActTwoMap(7));
  expect(act2.deck).toEqual(s.deck);expect(act2.relics).toEqual(s.relics);expect(act2.potions).toEqual(s.potions);expect(act2.gold).toBe(s.gold);expect(()=>run(act2,{type:"act",boon:"vigor"})).toThrow();expect(roundtrip(act2).state).toMatchObject({phase:"route",floor:0});
  expect(availableRelics(act2)).toHaveLength(3);expect(availableRelics({...act2,relics:["sword","guard","qi","spring","venom"]})).toEqual([]);
  const purge=run(back,{type:"act",boon:"purge",uid:back.deck[0]!.uid});expect(purge.deck.length).toBe(back.deck.length-1);expect(purge.hp).toBe(325);expect(()=>run(back,{type:"act",boon:"purge",uid:9999})).toThrow();
 });
 it("actual second act has distinct encounters and can finish 22 floors, with real save roundtrips",()=>{
  let s=firstAct(strong(make(7,true)),true);expect(s.phase).toBe("act");s=run(s,{type:"act",boon:"vigor"});let fought=0;for(let i=0;i<100&&s.phase!=="won"&&s.phase!=="lost";i++){
   roundtrip(s);if(s.phase==="battle"){fought++;expect(s.battle!.enemies.every(e=>e.defId.startsWith("expedition_a2_"))).toBe(true);expect(s.deck.every(c=>c.defId!==ACT_TWO_CORPSE)).toBe(true);}
   s=advance(s);
  }
  expect(fought).toBeGreaterThanOrEqual(4);expect(s.phase).toBe("won");expect(trialDisplayFloor(s)).toBe(22);expect(s.deck.every(c=>c.defId!==ACT_TWO_CORPSE)).toBe(true);
  const progress:ChallengeProgress={version:1,cleared:{blade:-1,talisman:-1}};expect(recordChallengeResult(progress,s)).toBe(progress);
 });
 it("validates map/version, battle-only status, and legacy 3 vs long 5 relic cap",()=>{
  const a=run(firstAct(strong(make(7,true))),{type:"act",boon:"vigor"});const {mem}=roundtrip({...a,relics:["sword","guard","qi","spring","venom"]});const raw=JSON.parse(mem.getItem(EXPEDITION_CHECKPOINT_KEY)!);
  const mutate=(fn:(x:any)=>void)=>{const v=structuredClone(raw);fn(v.state);mem.setItem(EXPEDITION_CHECKPOINT_KEY,JSON.stringify(v));return loadExpeditionCheckpoint(GAME_DB,mem);};
  expect(mutate(x=>{delete x.expedition.length;})).toBeNull();expect(mutate(x=>{x.expedition.map.seed=7;})).toBeNull();expect(mutate(x=>{delete x.expedition.map.act;})).toBeNull();
  expect(mutate(x=>{x.deck.push({uid:x.nextUid++,defId:ACT_TWO_CORPSE,upgraded:false});})).toBeNull();expect(mutate(x=>{x.expedition.map.rows[1][0].kind="elite";})).toBeNull();
  expect(persistExpeditionSnapshot(GAME_DB,store(),{...make(7,false),relics:["sword","guard","qi","spring"]})).toBe(false);
 });
 it("actual ghoul status is battle-only and shaman spawns new wisps",()=>{
  const a=run(firstAct(strong(make(7,true))),{type:"act",boon:"vigor"});
  const find=(id:string)=>{const n=a.expedition!.map.rows[1]!.find(n=>n.kind==="battle"&&pickActTwoEncounter(n).includes(id));return n;};
  // Use a deterministic alternate long run seed if this map's first row doesn't cover both roles.
  const fixture=(id:string)=>{for(let seed=0;seed<60;seed++){const map=expeditionActTwoMap(seed),n=map.rows[1]!.find(n=>n.kind==="battle"&&pickActTwoEncounter(n).includes(id));if(n)return run({...a,seed,expedition:{...a.expedition!,map,path:[]}}, {type:"travel",node:n.id});}throw Error('no fixture for '+id);};
  expect(find(ACT_TWO_ENEMY.ghoul)||find(ACT_TWO_ENEMY.owl)||find(ACT_TWO_ENEMY.shaman)).toBeTruthy();
  let g=fixture(ACT_TWO_ENEMY.ghoul);const gd=g.deck.length;g=resolveTrialCombat(db,g,{type:"endTurn"}).next;expect(g.phase).toBe("battle");expect([...g.battle!.draw,...g.battle!.hand,...g.battle!.discard,...g.battle!.exhaust].some(c=>c.defId===ACT_TWO_CORPSE)).toBe(true);expect(g.deck.length).toBe(gd);roundtrip(g);
  let sh=fixture(ACT_TWO_ENEMY.shaman);sh=resolveTrialCombat(db,sh,{type:"endTurn"}).next;expect(sh.battle!.enemies.some(e=>e.defId===ACT_TWO_ENEMY.wisp)).toBe(true);roundtrip(sh);
 });
});