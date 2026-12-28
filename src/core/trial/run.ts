import { canPlay, effectiveCard, endTurn, playCard, startBattle, usePotion, type BattleStep } from "../battle";
import { Rng } from "../rng";
import type { BattleEvent, BattleState, CardDef, CardInstance, ContentDb, Effect, EnemyDef, MoveDef } from "../types";
import { expeditionMap, expeditionNode, travelExpedition, type ExpeditionMap, type ExpeditionNode } from "./expeditionMap";
import { expeditionDifficultyEnemies, pickExpeditionEncounter } from "./expeditionDifficulty";
import { applyExpeditionEvent, type ExpeditionEventChoice } from "./expeditionEvents";
import {applyDeckChoiceEvent,type ExpeditionEventSet} from "./expeditionChoiceEvents";
import {applyBreadthEvent,isEventBreadthSetOption,type ExpeditionEventBreadthSet} from "./expeditionBreadthEvents";
import { expeditionCardOverrides, expeditionRewardChoices } from "./expeditionCardCombos";
import { expeditionForgeCards, forgeExpeditionCard } from "./expeditionForge";
import { expeditionV2Cards, isTrialCardSetOption, overlayExpeditionRewards, overlayExpeditionShop, type ExpeditionCardSet, type TrialCardSetOption } from "./expeditionCardSet";
import { emptyTrialPotions, isTrialPotionId, syncTrialPotions, takeTrialPotion, trialPotionOffer, trialPotionUseError, withTrialPotions, TRIAL_POTIONS, ALL_TRIAL_POTIONS, type TrialPotionId } from "./expeditionPotions";
import { applyExpeditionRelicStart, expeditionRelicCoins, expeditionRelicHeal, expeditionRelicOffer, isTrialRelicSetOption, EXPEDITION_V2_RELIC, EXPEDITION_V2_RELIC_IDS, type ExpeditionRelicSet, type ExpeditionV2Relic, type TrialRelicSetOption } from "./expeditionRelics";
import { CLASS_PROFILES, CLASS_REWARDS, CLASS_CARD_IDS, CLASS_STARTER_RELICS, applyClassRelicStart, classCards, type ExpeditionClassStarterRelic, type ExpeditionClassSet } from "./expeditionClasses";
import { ACT_TWO_ENEMIES, ACT_TWO_STATUS_CARDS } from "./expeditionActTwo";
import { ACT_THREE_ENEMIES, ACT_THREE_STATUS_CARDS } from "./expeditionActThree";
import { buySupplyRelic, buySupplyPotion, stockShopSupplies, shopSupplySeed, type ExpeditionShopSupplies, type SupplyRelic } from "./expeditionSupplyShop";
import { applyActTransition, expeditionActCount, isEpicExpedition, isTrialLengthOption, trialAct, trialRelicCap, trialStreamSeed, EXPEDITION_ACT_FLOORS, type ActTransitionAction, type TrialLength } from "./expeditionActs";
import { EXPEDITION_NORMAL_CAMP_HEAL, expeditionCampHeal, expeditionChallengeConfig, expeditionChallengeStrength, isExpeditionChallengeLevel, type ExpeditionChallenge, type ExpeditionChallengeLevel, type ExpeditionFoeClass } from "./expeditionChallenge";
import { applyPoolV4Battle, isPoolV4, isTrialPoolSetOption, newPoolV4Stats, poolV4Rewards, stockPoolV4Shop, type ExpeditionPoolSet, type PoolV4Stats } from "./expeditionPoolV4";
import { poolV4Cards } from "./expeditionPoolV4Cards";
import {expansionCards,isCardExpansionOption,type CardExpansionSet} from "./expeditionExpansionCards";
import { poolV5Cards } from "./expeditionPoolV5Cards";
import {martialCards} from "./expeditionMartial";
import {newMartialBattle} from "../battle/stances";
import {initializeVarietyRelics} from "../battle/varietyRelics";
import {VARIETY_RELICS,varietyRelicsFor,type VarietyRelic,type RelicVarietySet} from "./expeditionRelicVariety";
import {VARIETY_ENEMIES,expeditionFormation,isEncounterSetOption,type EncounterVarietySet} from "./expeditionEncounterVariety";
import {mechanistCards} from "./expeditionMechanist";
import {newMechanistBattle} from "../battle/constructs";
export { EVENT_COST, EVENT_GOLD } from "./expeditionEvents";
export { ALL_TRIAL_POTIONS as TRIAL_POTIONS, type TrialPotionId } from "./expeditionPotions";
export { describeActTransition, expeditionActCount, isEpicExpedition, isLongExpedition, trialAct, trialRelicCap, ACT_TRANSITION_HEAL, ACT_VIGOR_MAX_HP, EPIC_RELIC_CAP, EXPEDITION_ACT_FLOORS, LONG_RELIC_CAP, STANDARD_RELIC_CAP, type ActBoon, type ActBoonView, type ActTransitionView, type TrialLength } from "./expeditionActs";

export type TrialBuild = "blade" | "talisman" | "mechanist" | "martial";
export type TrialRoute = "safe" | "shop" | "elite";
export type TrialRelic = "sword" | "guard" | "qi" | "edge" | "ink" | ExpeditionV2Relic | ExpeditionClassStarterRelic | VarietyRelic;
type Track = "normal" | TrialRoute;
export type TrialPhase = "battle" | "loot" | "reward" | "route" | "camp" | "shop" | "event" | "relic" | "act" | "won" | "lost";
export type ShopOffer = { id:string; price:number; sold:boolean };
export type TrialShop = { offers:ShopOffer[]; removePrice:number; removed:boolean; supplies?:ExpeditionShopSupplies };
export interface TrialState {
  phase: TrialPhase; seed:number; build:TrialBuild; floor:number; hp:number; maxHp:number; gold:number;
  deck:CardInstance[]; nextUid:number; battle:BattleState|null; rewards:string[];
  path:TrialRoute[]; relics:TrialRelic[]; track:Track; note:string; events:readonly BattleEvent[];
  loot:{coins:number; relic:boolean; potion?:TrialPotionId}|null; shop:TrialShop|null;
  expedition?:{map:ExpeditionMap; path:string[]; /** 遠征牌池 v2；沒有這個欄位＝舊牌池 */ cardSet?:ExpeditionCardSet; /** 法寶 v2（限量種子選項＋四件新法寶）；沒有這個欄位＝舊法寶池 */ relicSet?:ExpeditionRelicSet; /** 長征（兩幕各 11 層）／史詩（三幕，限角色遠征 v3）；沒有這個欄位＝11 層遠征。幕別只看 map.act */ length?:"long"|"epic"; /** Optional new class rules; absent preserves every legacy starter/reward stream. */ classSet?:ExpeditionClassSet; /** 1.32 opt-in v4 card pool (class v3 only) and its persisted pity/removal counters; absent = every older mode. */ poolSet?:ExpeditionPoolSet; eventSet?:ExpeditionEventSet; /** 1.41 opt-in six act-specific deck-decision events (class v3 + pool v5/v6/v7 fresh runs only); absent = every older run. */ eventBreadthSet?:ExpeditionEventBreadthSet; itemSet?:RelicVarietySet; /** 1.39 opt-in six new encounters (class v3 + pool v5/v6/v7 fresh runs only); absent = every older run. */ encounterSet?:EncounterVarietySet; /** 1.40 opt-in 20 original rewardable cards (class v3 + pool v5/v6/v7 fresh runs only); absent = every older run. */ cardExpansionSet?:CardExpansionSet; v4?:PoolV4Stats};
  carry?:{edge:number;ink:number};
  /** 遠征藥品欄，恰好 3 格；短試煉與舊遠征存檔沒有這個欄位，第一次拿到藥才補上 */
  potions?:(TrialPotionId|null)[];
  /** 遠征挑戰階級 1–3；常規遠征、短試煉與舊存檔沒有這個欄位 */
  challenge?:ExpeditionChallenge;
}
export type TrialAction =
  | {type:"play";uid:number;target:number|null;pickUid?:number} | {type:"endTurn"}
  | {type:"potion";slot:number;target:number|null} | {type:"lootPotion";choice:"take"|"skip";slot?:number}
  | {type:"reward";card:string|null} | {type:"route";route:TrialRoute}
  | {type:"camp";choice:"rest"|"remove"} | {type:"camp";choice:"forge";uid:number} | {type:"relic";relic:TrialRelic} | {type:"relicBack"}
  | {type:"loot";choice:"coins"|"cards"|"relic"|"continue"}
  | {type:"travel";node:string} | {type:"event";choice:ExpeditionEventChoice;uid?:number}
  | {type:"shop";choice:"buy";card:string} | {type:"shop";choice:"remove";uid:number} | {type:"shop";choice:"leave"}
  | {type:"shop";choice:"buyRelic";relic:SupplyRelic} | {type:"shop";choice:"buyPotion";potion:TrialPotionId;slot?:number}
  | ActTransitionAction;

const art="/assets/trial-v1/";
const a=(amount:number):Effect=>({kind:"damage",amount});
const b=(amount:number):Effect=>({kind:"block",amount});
const poison=(amount:number):Effect=>({kind:"apply",status:"poison",amount,to:"target"});
function card(id:string,name:string,type:CardDef["type"],target:CardDef["target"],cost:number,effects:Effect[],rarity:CardDef["rarity"]="common"):CardDef {
  return {id:"tr_"+id,name,type,target,cost,effects,rarity,owner:"li_xiaoyao",motion:type==="attack"?"strike":type==="spell"?"cast":"guard",canon:"十里坡試煉專用",art:art+"card-v2/"+id+".webp"};
}
const cards=[
  card("strike","劍招","attack","enemy",1,[a(7)],"starter"),
  card("guard","護體","skill","self",1,[b(6)],"starter"),
  card("gust","疾風斬","attack","enemy",1,[a(8),{kind:"draw",amount:1}]),
  card("ink","淬毒符","spell","enemy",1,[a(3),poison(4)]),
  card("raise","聚氣符","spell","none",0,[{kind:"gain_qi",amount:1}], "uncommon"),
  card("open","破綻一劍","attack","enemy",1,[a(7),{kind:"apply",status:"vulnerable",amount:2}]),
  card("split","穿林雙斬","attack","enemy",1,[{kind:"damage",amount:5,hits:2}],"uncommon"),
  card("end","旋風劍","attack","all_enemies",1,[{kind:"damage_all",amount:7}],"uncommon"),
  card("flare","火符","spell","enemy",1,[a(5),poison(5)]),
  card("ash","引毒爆","spell","enemy",1,[a(5),{kind:"detonate",multiplier:2}],"rare"),
  card("reed","竹影護身","skill","self",1,[b(9),{kind:"draw",amount:1}]),
  card("veil","靜心訣","skill","self",1,[b(6),{kind:"cleanse"}]),
  card("seal","鎮氣符","spell","enemy",1,[a(6),{kind:"apply",status:"weak",amount:2}],"uncommon"),
  {...card("focus","調息","skill","self",1,[b(4),{kind:"heal",amount:5}],"rare"),exhaust:true},
  card("sweep","萬劍掠影","attack","all_enemies",2,[{kind:"damage_all",amount:14}],"rare"),
];
const defCards=Object.fromEntries(cards.map(x=>[x.id,x]));
const attack=(id:string,name:string,damage:number,hits?:number):MoveDef=>({id,name,intent:"attack",damage,hits});
const protect=(block:number):MoveDef=>({id:"guard",name:"護體",intent:"block",block});
const weaken:MoveDef={id:"weak",name:"鎮神紙符",intent:"debuff",apply:{status:"weak",amount:2,to:"target"},damage:4};
const toxic:MoveDef={id:"toxic",name:"濕葉濁氣",intent:"debuff",apply:{status:"poison",amount:3,to:"target"}};
function enemy(id:string,name:string,maxHp:number,sprite:string,moves:MoveDef[],isBoss=false):EnemyDef {
  return {id,name,maxHp,model:art+sprite+".webp",height:1,moves,pattern:"cycle",isBoss,canon:"十里坡試煉專用"};
}
const encounters=[
  enemy("trial_sprout","草妖",24,"sprout",[attack("root","根鞭",6),attack("leaf","葉割",7),protect(4)]),
  enemy("trial_mask","紙面劍客",32,"mask",[attack("cut","紙刃",8),attack("rush","踏前二連",5,2),protect(6)]),
  enemy("trial_sprout_toxic","毒藤草妖",33,"sprout",[toxic,attack("root","鈎根",9),attack("leaf","濕葉刃",8)]),
  enemy("trial_mask_curse","封箋劍客",43,"mask",[weaken,attack("cut","斷竹",10),protect(7),attack("double","裂紙二連",6,2)]),
  enemy("trial_idol_elite","巡廟青銅像",50,"idol",[protect(9),attack("ram","撞鐘",13),attack("double","巨掌二連",7,2)]),
  enemy("trial_idol_boss","青銅鎮廟將",75,"idol",[attack("strike","鐘槌",10),protect(8),{id:"charge",name:"燃燈蓄勢",intent:"charge",strength:2},attack("crush","裂階",15),attack("double","鎮土二連",8,2)],true),
];
const defEnemies=Object.fromEntries(encounters.map(x=>[x.id,x]));
const comboCards={...defCards,...expeditionCardOverrides(defCards)};
const expeditionCards={...comboCards,...expeditionForgeCards(comboCards),...expeditionV2Cards(),...ACT_TWO_STATUS_CARDS,...ACT_THREE_STATUS_CARDS};
const expeditionClassCards={...expeditionCards,...classCards()};
const expeditionV4Cards={...expeditionClassCards,...poolV4Cards()};
const expeditionV5Cards={...expeditionV4Cards,...poolV5Cards()};
const expeditionV6Cards={...expeditionV5Cards,...mechanistCards()};
const expeditionV7Cards:Record<string,CardDef>={...expeditionV5Cards,...martialCards(),
  tr_strike:{...expeditionV5Cards.tr_strike!,name:"棍招",art:"/assets/trial-v1/pool-v7/a_basic_strike.webp"},
  tr_guard:{...expeditionV5Cards.tr_guard!,name:"架棍",art:"/assets/trial-v1/pool-v7/a_basic_guard.webp"},
};
export function trialDb(base:ContentDb,expedition=false,classSet?:ExpeditionClassSet,poolSet?:ExpeditionPoolSet,itemSet?:RelicVarietySet,encounterSet?:EncounterVarietySet,cardExpansionSet?:CardExpansionSet):ContentDb {
  return {...base,cards:{...base.cards,...(expedition&&classSet==="v3"&&cardExpansionSet==="expanded"?expansionCards():{}),...(expedition?(classSet==="v3"?(poolSet==="v7"?expeditionV7Cards:poolSet==="v6"?expeditionV6Cards:poolSet==="v5"?expeditionV5Cards:poolSet==="v4"?expeditionV4Cards:expeditionClassCards):expeditionCards):defCards)},enemies:{...base.enemies,...defEnemies,...expeditionDifficultyEnemies,...ACT_TWO_ENEMIES,...ACT_THREE_ENEMIES,...(expedition&&encounterSet==="variety"?VARIETY_ENEMIES:{})},...(expedition?{potions:{...base.potions,...(itemSet==="variety"?ALL_TRIAL_POTIONS:TRIAL_POTIONS)}}:{})};
}
const rewardPool=["gust","ink","open","split","end","flare","ash","reed","veil","seal","focus","sweep","raise"].map(k=>"tr_"+k);
export const TRIAL_RELIC:Record<TrialRelic,{name:string;hint:string}> = {
 sword:{name:"嶽紋劍穗",hint:"每戰開場，+1 氣勢。"},
 guard:{name:"鎮山玉珮",hint:"每戰開場，+5 護體。"},
 qi:{name:"聚息古錢",hint:"每戰首回合，+1 真氣。"},
 edge:{name:"留鋒石",hint:"開戰 +1 劍勢，保留上戰剩餘劍勢，最多 3 層。"},
 ink:{name:"殘墨硯",hint:"開戰 +1 符勢，保留上戰剩餘符勢，最多 2 層。"},
 ...EXPEDITION_V2_RELIC,
 ...CLASS_STARTER_RELICS,
  ...VARIETY_RELICS,
};
export function availableRelics(s:TrialState):TrialRelic[]{
  const pool:TrialRelic[]=s.expedition?.map.relicSet==="expanded"?["sword","guard","qi","edge","ink"]:["sword","guard","qi"];
  if(s.relics.length>=trialRelicCap(s))return [];
  if(s.expedition?.relicSet==="v2")return expeditionRelicOffer([...pool,...EXPEDITION_V2_RELIC_IDS,...(s.expedition.itemSet==="variety"?varietyRelicsFor(s.build):[])],trialStreamSeed(s),s.expedition.path.at(-1)??"",s.relics);
  return pool.filter(id=>!s.relics.includes(id));
}
export const CAMP_PRICE=30;
export const CAMP_HEAL=EXPEDITION_NORMAL_CAMP_HEAL;
export const TRIAL_FLOORS=7;
const lane=(s:TrialState)=>s.expedition?Number(s.expedition.path.at(-1)?.split(":")[1]??0):0;
const buildSeed=(s:TrialState,salt:number)=>Math.imul(trialStreamSeed(s)^(s.floor*213713+salt+lane(s)*31337),0x9e3779b1)|0;
/** Floors on the current map (per act; the boss row). Short trial: 7. */
export const trialFloors=(s:TrialState)=>s.expedition?s.expedition.map.rows.length-1:TRIAL_FLOORS;
/** Floors of the whole run for progress UI: epic = 33, long = 22, expedition = 11, short = 7. */
export const trialTotalFloors=(s:TrialState)=>expeditionActCount(s)>1?expeditionActCount(s)*EXPEDITION_ACT_FLOORS:trialFloors(s);
/** Floor counted across acts for progress UI (act 2 row 3 → 14, act 3 row 3 → 25). Core `floor` stays local to the act. */
export const trialDisplayFloor=(s:TrialState)=>(trialAct(s)-1)*EXPEDITION_ACT_FLOORS+s.floor;
/** The boss whose defeat ends the run: the boss of the run's last act. */
export const isFinalBoss=(s:TrialState)=>s.floor===trialFloors(s)&&trialAct(s)===expeditionActCount(s);
const requirePhase=(s:TrialState,p:TrialPhase)=>{if(s.phase!==p)throw new Error("這個階段不能這樣做");};
const classMode=(s:TrialState)=>s.expedition?.classSet==="v3";
const classPool=(s:TrialState)=>classMode(s)?CLASS_REWARDS[s.build]:rewardPool;
const classDef=(s:TrialState,id:string)=>classMode(s)?(s.expedition?.poolSet==="v7"?expeditionV7Cards[id]:s.expedition?.poolSet==="v6"?expeditionV6Cards[id]:expeditionClassCards[id]):defCards[id];
/** Keep three distinct choices. When legacy first-win starter synergy is present, never replace it. */
function classChoices(s:TrialState,choices:readonly string[],salt:number):string[]{
  if(choices.some(id=>CLASS_CARD_IDS[s.build].includes(id)))return [...choices];
  const candidates=CLASS_CARD_IDS[s.build].filter(id=>!choices.includes(id));
  if(!candidates.length||!choices.length)return [...choices];
  return [...choices.slice(0,-1),new Rng(buildSeed(s,salt)).pick(candidates)];
}
export function stockTrialShop(s:TrialState):TrialShop{
  if(isPoolV4(s))return stockPoolV4Shop(s,expeditionClassCards);
  const rng=new Rng(buildSeed(s,8219));
  const ids=(rarity:CardDef["rarity"])=>rng.shuffle(classPool(s).filter(id=>classDef(s,id)?.rarity===rarity));
  const act=trialAct(s),up=act===3?12:act===2?6:0;
  const offers=[
    ...ids("common").slice(0,2).map((id,i)=>({id,price:24+i*4+up,sold:false})),
    ...ids("uncommon").slice(0,1).map(id=>({id,price:35+up,sold:false})),
    ...ids("rare").slice(0,1).map(id=>({id,price:49+up,sold:false})),
  ];
  // v2 swaps one slot for a same-rarity new card using its own seed; the base shuffle above has already run untouched.
  const stocked=classMode(s)?(()=>{
    if(offers.some(o=>CLASS_CARD_IDS[s.build].includes(o.id)))return offers;
    const rng=new Rng(buildSeed(s,7411)),slot=rng.int(offers.length),old=offers[slot]!;
    const same=CLASS_CARD_IDS[s.build].filter(id=>classDef(s,id)?.rarity===classDef(s,old.id)?.rarity);
    return same.length?offers.map((o,i)=>i===slot?{...o,id:rng.pick(same)}:o):offers;
  })():s.expedition?.cardSet==="v2"?overlayExpeditionShop(offers,buildSeed(s,7411),id=>expeditionCards[id]?.rarity):offers;
    if(act===3&&isEpicExpedition(s)){
      const more=new Rng(buildSeed(s,9217)).shuffle(CLASS_CARD_IDS[s.build].filter(id=>!stocked.some(o=>o.id===id)));
      const id=more[0];const rarity=id?classDef(s,id)?.rarity:undefined;
      return {offers:id?[...stocked,{id,price:(rarity==="rare"?49:rarity==="uncommon"?35:28)+up,sold:false}]:stocked,removePrice:50,removed:false,supplies:stockShopSupplies(shopSupplySeed(s),3,s.relics)};
    }
    return {offers:stocked,removePrice:act===2?40:s.floor===2?25:32,removed:false};
}
function enemiesAt(floor:number,track:Track):string[]{
  if(track==="elite")return floor===3?["trial_idol_elite"]:["trial_idol_elite","trial_sprout"];
  if(floor===1)return ["trial_sprout"];
  if(floor===2)return ["trial_mask"];
  if(floor===3)return ["trial_sprout_toxic"];
  if(floor===4)return ["trial_mask","trial_sprout"];
  if(floor===5)return ["trial_mask_curse"];
  if(floor===6)return ["trial_sprout_toxic","trial_mask"];
  return ["trial_idol_boss"];
}
function begin(db:ContentDb,s:TrialState,floor:number,track:Track="normal",node?:ExpeditionNode):TrialState {
  const next={...s,floor,track};
  const step=startBattle(db,{seed:buildSeed(next,927),party:[{charId:"li_xiaoyao",hp:s.hp,maxHp:s.maxHp}],deck:s.deck,enemies:node?expeditionFormation(node,s.expedition?.map,s.expedition?.encounterSet,pickExpeditionEncounter(node,s.expedition?.map)):enemiesAt(floor,track)});
  const battle=step.state, hero=battle.party[0]!;
  // Challenge strength is written into the enemy status bag exactly once, here, so intent previews and damage read the same number.
  if(s.expedition&&s.challenge){
    const foe:ExpeditionFoeClass=node?.kind==="boss"?"boss":track==="elite"?"elite":"normal",add=expeditionChallengeStrength(s.challenge,foe,trialAct(s));
    if(add)for(const e of battle.enemies)if(!db.enemies[e.defId]?.isField)e.status.strength+=add;
  }
  if(s.potions)battle.potions=[...s.potions];
  if(s.relics.includes("sword"))hero.status.strength++;
  if(s.relics.includes("guard"))hero.block+=5;
  if(s.relics.includes("qi"))battle.qi++;
  if(s.relics.includes("edge")){battle.stacks={...battle.stacks,trial_edge:Math.min(3,1+(s.carry?.edge??0))};}
  if(s.relics.includes("ink")){battle.stacks={...battle.stacks,trial_ink:Math.min(2,1+(s.carry?.ink??0))};}
  applyExpeditionRelicStart(db,battle,s.relics);
  if(s.expedition?.poolSet==="v6")battle.v6=newMechanistBattle();
  if(s.expedition?.poolSet==="v7")battle.v7=newMartialBattle();
  if(s.expedition?.classSet==="v3")applyClassRelicStart(db,battle,s.relics);
  if(isPoolV4(s))applyPoolV4Battle(battle,s.gold);
  if(s.expedition?.poolSet==="v5"||s.expedition?.poolSet==="v6"||s.expedition?.poolSet==="v7")battle.v5={retainOnce:[],discounts:{}};
  if(s.expedition?.itemSet==="variety")Object.assign(battle,initializeVarietyRelics(db,battle,s.relics,track==="elite"));
  const parts=[track==="elite"?"精英戰：打贏可選法寶。":"",s.relics.length?"法寶："+s.relics.map(id=>TRIAL_RELIC[id].name).join("、"):""].filter(Boolean);
  const {carry:_,...rest}=next;
  return {...rest,phase:"battle",battle,rewards:[],loot:null,shop:null,note:parts.join("　"),events:[]};
}
export function createTrial(base:ContentDb,seed:number,build:TrialBuild,mode:"short"|"expedition"="short",challenge:ExpeditionChallengeLevel=0,cardSet:TrialCardSetOption="v1",relicSet:TrialRelicSetOption="v1",length:TrialLength="standard",classSet?:ExpeditionClassSet,poolSet?:ExpeditionPoolSet,eventSet?:ExpeditionEventSet,itemSet?:RelicVarietySet,encounterSet?:EncounterVarietySet,cardExpansionSet?:CardExpansionSet,eventBreadthSet?:ExpeditionEventBreadthSet):TrialState {
  if(!Number.isFinite(seed)||(build!=="blade"&&build!=="talisman"&&build!=="mechanist"&&build!=="martial"))throw new Error("不支援的試煉開局");
  if(!isExpeditionChallengeLevel(challenge)||(challenge!==0&&mode!=="expedition"))throw new Error("不支援的挑戰階級");
  if(!isTrialCardSetOption(cardSet)||(cardSet==="v2"&&mode!=="expedition"))throw new Error("不支援的牌池版本");
  if(!isTrialRelicSetOption(relicSet)||(relicSet==="v2"&&mode!=="expedition"))throw new Error("不支援的法寶版本");
  // The long expedition only exists on the current pools; its opening (map, HP, deck) is identical to the 11-floor run.
  if(!isTrialLengthOption(length)||(length!=="standard"&&(mode!=="expedition"||cardSet!=="v2"||relicSet!=="v2")))throw new Error("不支援的長征設定");
  // The epic (three acts) is a class-mode run only: its act 3 is tuned against the v3 profiles.
  if(length==="epic"&&classSet!=="v3")throw new Error("史詩遠征只開放角色遠征");
  if(classSet!==undefined&&(classSet!=="v3"||mode!=="expedition"||cardSet!=="v2"||relicSet!=="v2"))throw new Error("不支援的角色遠征設定");
  if(!isTrialPoolSetOption(poolSet)||(poolSet!==undefined&&classSet!=="v3")||(build==="mechanist")!==(poolSet==="v6")||(build==="martial")!==(poolSet==="v7")||((build==="mechanist"||build==="martial")&&mode!=="expedition"))throw new Error("v4 牌池只開放角色遠征");
  if(eventSet!==undefined&&(eventSet!=="choice"||mode!=="expedition"||classSet!=="v3"||(poolSet!=="v5"&&poolSet!=="v6"&&poolSet!=="v7")))throw Error("不支援的奇遇規則");
  if(eventBreadthSet!==undefined&&(!isEventBreadthSetOption(eventBreadthSet)||mode!=="expedition"||classSet!=="v3"||(poolSet!=="v5"&&poolSet!=="v6"&&poolSet!=="v7")))throw Error("不支援的奇遇廣度規則");
  if(itemSet!==undefined&&(itemSet!=="variety"||mode!=="expedition"||classSet!=="v3"||(poolSet!=="v5"&&poolSet!=="v6"&&poolSet!=="v7")))throw Error("不支援的法寶規則");
  if(encounterSet!==undefined&&(!isEncounterSetOption(encounterSet)||mode!=="expedition"||classSet!=="v3"||(poolSet!=="v5"&&poolSet!=="v6"&&poolSet!=="v7")))throw Error("不支援的遭遇規則");
  if(cardExpansionSet!==undefined&&(!isCardExpansionOption(cardExpansionSet)||mode!=="expedition"||classSet!=="v3"||(poolSet!=="v5"&&poolSet!=="v6"&&poolSet!=="v7")))throw Error("不支援的擴充牌池");
  const profile=classSet==="v3"?CLASS_PROFILES[build]:undefined;
  const ids=build==="blade"?["strike","strike","strike","strike","strike","guard","guard","guard","guard","gust"]
    :["strike","strike","strike","guard","guard","guard","guard","ink","ink","raise"];
  const s:TrialState={phase:"battle",seed:seed>>>0,build,floor:1,hp:profile?.hp??62,maxHp:profile?.hp??62,gold:0,
    deck:(profile?profile.starter:ids.map(id=>"tr_"+id)).map((id,i)=>({uid:i+1,defId:id,upgraded:false})),nextUid:(profile?.starter.length??ids.length)+1,
    battle:null,rewards:[],path:[],relics:profile?[profile.relic]:[],track:"normal",note:"",events:[],loot:null,shop:null};
  return mode==="expedition"?{...s,...(challenge?{hp:profile?profile.hp-(62-expeditionChallengeConfig(challenge).startHp):expeditionChallengeConfig(challenge).startHp,challenge}:{}),floor:0,phase:"route",expedition:{map:expeditionMap(seed),path:[],...(cardSet==="v2"?{cardSet}:{}),...(relicSet==="v2"?{relicSet}:{}),...(length!=="standard"?{length}:{}),...(classSet==="v3"?{classSet}:{}),...(poolSet?{poolSet,v4:newPoolV4Stats()}:{}),...(eventSet?{eventSet}:{}),...(eventBreadthSet?{eventBreadthSet}:{}),...(itemSet?{itemSet}:{}),...(encounterSet?{encounterSet}:{}),...(cardExpansionSet?{cardExpansionSet}:{})},potions:emptyTrialPotions()}:begin(trialDb(base),s,1);
}
const backToMap=(s:TrialState):TrialState=>({...s,phase:"route",track:"normal",battle:null,loot:null,shop:null,rewards:[],events:[],note:""});
function settled(db:ContentDb,s:TrialState,step:BattleStep,action:TrialCombatAction):TrialState {
  const battle=step.state,hp=battle.party[0]?.hp??0;
  const damage=step.events.filter(x=>x.type==="damage").map(x=>x.amount).filter(x=>x>0);
  const note=damage.length?"結算傷害："+damage.join("、"):"";
  const carried=syncTrialPotions(s.potions,battle),kept=carried?{potions:carried}:{};
  if(battle.outcome==="ongoing")return {...s,...kept,battle,hp,note,events:step.events};
  if(battle.outcome==="lost"||hp<=0){
    const hits=step.events.filter(e=>e.type==="damage"&&e.target.side==="party");
    const final=hits.at(-1);
    const dealt=hits.reduce((n,h)=>n+(h.type==="damage"?h.amount:0),0),blocked=hits.reduce((n,h)=>n+(h.type==="damage"?h.blocked:0),0);
    const from=final?.type==="damage"&&final.source?.side==="enemy"?db.enemies[battle.enemies[final.source.index]?.defId??""]?.name:null;
    const usableGuard=action.type==="endTurn"&&!!s.battle&&s.battle.hand.some(c=>effectiveCard(db,s.battle!,c).effects.some(e=>e.kind==="block")&&!trialCanPlay(db,s.battle!,c.uid,null));
    const poisoned=final?.type==="damage"&&!final.source&&(s.battle?.party[0]?.status.poison??0)>0;
    const advice=poisoned?"中毒不會被護體擋下，優先處理施毒者或淨化。":from&&usableGuard?"結束回合前仍有可用的護體牌；下次先比較敵方意圖與真氣。":from?"下次用敵方意圖預留護體，或先收掉威脅最大的敵人。":"下一局可試試不同的路線與牌組。";
    return {...s,phase:"lost",battle:null,hp,note:`第 ${trialDisplayFloor(s)} 層・第 ${s.battle?.turn??battle.turn} 回合${from?`，${from}的攻擊`:poisoned?"，中毒":""}。最後結算扣血 ${dealt}，護體擋下 ${blocked}。${advice}`,events:[]};
  }
  const bonusCoins=expeditionRelicCoins(s.relics), healedHp=expeditionRelicHeal(s.relics,hp,s.maxHp);
  // Later acts pay more. A non-final act boss is not the end: it pays like a big elite and leads to the act transition.
  const act=trialAct(s),act1=act===1,actBoss=s.floor===trialFloors(s)&&!isFinalBoss(s);
  const coins=(actBoss?40:s.track==="elite"?[29,34,40][act-1]!:[16,20,24][act-1]!)+bonusCoins;
  const relicNote=[healedHp>hp?`回春葫蘆：+${healedHp-hp} 生命`:null,bonusCoins?`聚寶囊：+${bonusCoins} 文`:null].filter(Boolean).join("　");
  if(isFinalBoss(s))return {...s,...kept,phase:"won",battle:null,hp:healedHp,gold:s.gold+coins,note:relicNote};
  const rng=new Rng(buildSeed(s,3481)),shuffled=rng.shuffle([...classPool(s)]);
  // The first win introduces one possible synergy (act 1 only); later offers stay seed-driven.
  const baseChoices=actBoss?bossRewards(s):s.expedition&&s.floor===1&&act1?expeditionRewardChoices(shuffled,s.deck,(s.build==="mechanist"||s.build==="martial")?"blade":s.build):shuffled.slice(0,3);
  // v2 keeps the guaranteed first choice and the second base slot, and puts one new card in the last slot from an independent seed.
  const v4=isPoolV4(s)?poolV4Rewards(s,actBoss?"boss":s.track==="elite"?"elite":s.floor===1&&act1?"first":"normal",expeditionClassCards):null;
  const choices=v4?v4.choices:actBoss&&act===2&&isEpicExpedition(s)?epicBossChoices(s,baseChoices):classMode(s)?classChoices(s,baseChoices,6113):s.expedition?.cardSet==="v2"?overlayExpeditionRewards(baseChoices,buildSeed(s,6113)):baseChoices;
  const carry=s.relics.includes("edge")||s.relics.includes("ink")?{
    edge:s.relics.includes("edge")?Math.min(3,Math.max(0,battle.stacks?.trial_edge??0)):0,
    ink:s.relics.includes("ink")?Math.min(2,Math.max(0,battle.stacks?.trial_ink??0)):0,
  }:undefined;
  // Potion drops use their own RNG stream; card, relic and route draws above are untouched.
  const potion=s.expedition?trialPotionOffer(trialStreamSeed(s),s.expedition.path.at(-1)??"",(s.floor===1&&act1)||s.track==="elite"||actBoss,s.expedition.itemSet==="variety"):null;
  // v4: coins spent or earned by cards in battle (purse) settle into run gold; pity persists in the opt-in stats.
  return {...s,...kept,...(carry?{carry}:{}),...(v4?{gold:Math.max(0,s.gold+battle.coinsGained),expedition:{...s.expedition!,v4:v4.stats}}:{}),phase:"loot",battle:null,hp:healedHp,rewards:choices,loot:{coins,relic:(s.track==="elite"||actBoss)&&availableRelics(s).length>0,...(potion?{potion}:{})},note:relicNote};
}
/** Epic act-2 boss (new path): the same-rarity class swap the shop uses, so a rare/uncommon slot never turns common. */
function epicBossChoices(s:TrialState,choices:readonly string[]):string[]{
  if(choices.some(id=>CLASS_CARD_IDS[s.build].includes(id)))return [...choices];
  const rng=new Rng(buildSeed(s,6113)),slot=rng.int(choices.length),old=choices[slot]!;
  const same=CLASS_CARD_IDS[s.build].filter(id=>classDef(s,id)?.rarity===classDef(s,old)?.rarity&&!choices.includes(id));
  return same.length?choices.map((id,i)=>i===slot?rng.pick(same):id):[...choices];
}
/** Non-final act boss cards (long/epic): two rares and one uncommon from their own salt (the v2 overlay still swaps the last slot). */
function bossRewards(s:TrialState):string[]{
  const rng=new Rng(buildSeed(s,5501)),of=(rarity:CardDef["rarity"])=>rng.shuffle(classPool(s).filter(id=>classDef(s,id)?.rarity===rarity));
  return [...of("rare").slice(0,2),...of("uncommon").slice(0,1)];
}
export type TrialCombatAction = Extract<TrialAction,{type:"play"|"endTurn"|"potion"}>;
/** The formal canPlay plus one trial rule: 燃血一劍 cannot be played when its self-damage would take HP to 1 or less (the engine floors self_damage at 1 HP). */
export function trialCanPlay(db:ContentDb,battle:BattleState,uid:number,target:number|null=null):string|null {
  const reason=canPlay(db,battle,uid,target);if(reason)return reason;
  const inst=battle.hand.find(c=>c.uid===uid);
  if(inst?.defId!=="tr_bloodedge")return null;
  const def=effectiveCard(db,battle,inst),hero=battle.party.find(m=>m.charId===def.owner);
  if(!hero)return null;
  const cost=def.effects.reduce((n,e)=>e.kind==="self_damage"?n+(e.percent?Math.ceil(hero.maxHp*e.amount/100):e.amount):n,0);
  return cost>0&&hero.hp<=cost?`生命不足：${def.name}要損耗 ${cost} 點生命，目前只剩 ${hero.hp} 點，打出會把自己逼到 1 點以下。`:null;
}
export function resolveTrialCombat(db:ContentDb,s:TrialState,action:TrialCombatAction):{next:TrialState;step:BattleStep} {
  requirePhase(s,"battle");
  const battle=s.battle!;
  let step:BattleStep;
  if(action.type==="play"){
    const reason=trialCanPlay(db,battle,action.uid,action.target);if(reason)throw new Error(reason);
    step=playCard(db,battle,action.uid,action.target,action.pickUid);
  }else if(action.type==="potion"){
    if(!s.expedition||!s.potions)throw new Error("這場試煉沒有藥品");
    const reason=trialPotionUseError(db,battle,s.potions,action.slot,action.target);if(reason)throw new Error(reason);
    step=usePotion(withTrialPotions(db,s.expedition?.itemSet==="variety"),battle,action.slot,action.target);
  }else step=endTurn(db,battle);
  return {next:settled(db,s,step,action),step};
}
export function trialAction(base:ContentDb,s:TrialState,action:TrialAction):TrialState {
  const db=trialDb(base,!!s.expedition,s.expedition?.classSet,s.expedition?.poolSet,s.expedition?.itemSet,s.expedition?.encounterSet,s.expedition?.cardExpansionSet);
  switch(action.type){
   case "play":
   case "endTurn":
   case "potion": return resolveTrialCombat(db,s,action).next;
   case "lootPotion": {
    requirePhase(s,"loot");
    const offer:NonNullable<TrialState["loot"]>=s.loot??{coins:0,relic:false};
    const {potion,...rest}=offer;
    if(!s.expedition||!isTrialPotionId(potion))throw new Error("沒有可領的藥品");
    if(action.choice==="skip"){
      if(action.slot!==undefined)throw new Error("放棄藥品不需要指定藥格");
      return {...s,loot:rest};
    }
    if(action.choice!=="take")throw new Error("不支援的藥品選項");
    return {...s,potions:takeTrialPotion(s.potions,potion,action.slot),loot:rest};
   }
   case "travel": {
    requirePhase(s,"route");
    const route=s.expedition;if(!route)throw new Error("請先開始遠征");
    const path=travelExpedition(route.map,route.path,action.node);
    const node=expeditionNode(route.map,action.node)!;
    const next:TrialState={...s,floor:node.row,expedition:{...route,path}};
    if(node.kind==="shop")return {...next,phase:"shop",shop:stockTrialShop(next)};
    if(node.kind==="camp")return {...next,phase:"camp"};
    if(node.kind==="event")return {...next,phase:"event"};
    return begin(db,next,node.row,node.kind==="elite"?"elite":"normal",node);
   }
   case "event":{
    requirePhase(s,"event");
    const breadth=applyBreadthEvent(s,db,action.choice,action.uid,s.expedition?.eventBreadthSet);
    if(breadth)return {...backToMap({...s,...breadth.result} as TrialState),note:breadth.text};
    const chosen=applyDeckChoiceEvent(s,db,action.choice,action.uid,s.expedition?.eventSet);
    if(chosen){
      const before=s.deck.find(c=>c.uid===action.uid),kept=before?chosen.deck.find(c=>c.uid===before.uid):undefined,added=chosen.deck.find(c=>!s.deck.some(old=>old.uid===c.uid));
      const name=(c:typeof before)=>c?`${db.cards[c.defId]?.name??c.defId}${c.upgraded?"＋":""}`:"";
      const note=!before?"離開奇遇。":added?(kept?`拓印 ${name(added)}`:`${name(before)} → ${name(added)}`):kept?`精修 ${name(kept)}`:`移除 ${name(before)}`;
      return {...backToMap({...s,...chosen} as TrialState),note};
    }
    if(action.uid!==undefined)throw Error("此奇遇不需要選牌");
    return backToMap({...s,...applyExpeditionEvent(s,action.choice)} as TrialState);
   }
   case "loot": {
    requirePhase(s,"loot");
    const loot=s.loot!;
    if(action.choice==="coins"&&loot.coins>0)return {...s,gold:s.gold+loot.coins,loot:{...loot,coins:0}};
    if(action.choice==="cards"&&s.rewards.length)return {...s,phase:"reward"};
    if(action.choice==="relic"&&loot.relic)return {...s,phase:"relic"};
    if(action.choice!=="continue")throw new Error("這項獎勵已經領取");
    const next:TrialState={...s,loot:null,rewards:[]};
    // Only a non-final act boss (long act 1, epic acts 1–2) leaves loot at the boss row; every other boss win is terminal.
    if(s.expedition)return trialAct(s)<expeditionActCount(s)&&s.floor===trialFloors(s)?{...backToMap(next),phase:"act"}:backToMap(next);
    if(s.floor===2||s.floor===4)return {...next,phase:"route"};
    return begin(db,next,s.floor+1);
   }
   case "reward": {
    requirePhase(s,"reward");
    const id=action.card;
    if(id!==null&&!s.rewards.includes(id))throw new Error("這張牌不在獎勵中");
    return id?{...s,phase:"loot",deck:[...s.deck,{uid:s.nextUid,defId:id,upgraded:false}],nextUid:s.nextUid+1,rewards:[]}:{...s,phase:"loot",rewards:[]};
   }
   case "route": {
    requirePhase(s,"route");
    if(s.expedition)throw new Error("請從地圖選擇可達的節點");
    if(action.route!=="safe"&&action.route!=="elite"&&action.route!=="shop")throw new Error("不支援的路線");
    const next={...s,path:[...s.path,action.route]};
    if(action.route==="safe")return {...next,phase:"camp"};
    if(action.route==="shop")return {...next,phase:"shop",shop:stockTrialShop(s)};
    return begin(db,next,s.floor+1,"elite");
   }
   case "camp": {
    requirePhase(s,"camp");
    const leave=(next:TrialState)=>s.expedition?backToMap(next):begin(db,next,s.floor+1,"safe");
    if(action.choice==="rest")return leave({...s,hp:Math.min(s.maxHp,s.hp+(s.expedition?expeditionCampHeal(s.challenge,trialAct(s)):CAMP_HEAL))});
    if(action.choice==="forge")return leave({...s,deck:forgeExpeditionCard(s,db,action.uid)});
    const remove=s.deck.find(c=>c.defId==="tr_strike");
    if(action.choice!=="remove"||!remove||s.gold<CAMP_PRICE)throw new Error("不能移除基礎劍招");
    return leave({...s,gold:s.gold-CAMP_PRICE,deck:s.deck.filter(c=>c.uid!==remove.uid)});
   }
   case "shop":{
    requirePhase(s,"shop");
    const shop=s.shop!;
      if(action.choice==="leave")return s.expedition?backToMap(s):begin(db,s,s.floor+1,"shop");
      if(action.choice==="buyRelic"){
        if(!shop.supplies||(!isPoolV4(s)&&(trialAct(s)!==3||!isEpicExpedition(s))))throw new Error("此行商不出售法寶");
        const result=buySupplyRelic(shop.supplies,action.relic,s.gold,s.relics,trialRelicCap(s));
        return {...s,gold:result.gold,relics:result.relics,shop:{...shop,supplies:result.supplies}};
      }
      if(action.choice==="buyPotion"){
        if(!shop.supplies||(!isPoolV4(s)&&(trialAct(s)!==3||!isEpicExpedition(s))))throw new Error("此行商不出售藥品");
        const result=buySupplyPotion(shop.supplies,action.potion,s.gold,s.potions,action.slot);
        return {...s,gold:result.gold,potions:result.potions,shop:{...shop,supplies:result.supplies}};
      }
    if(action.choice==="buy"){
      const item=shop.offers.find(o=>o.id===action.card);
      if(!item||item.sold||s.gold<item.price)throw new Error("這張牌已售出或銅錢不足");
      return {...s,gold:s.gold-item.price,deck:[...s.deck,{uid:s.nextUid,defId:item.id,upgraded:false}],nextUid:s.nextUid+1,
        shop:{...shop,offers:shop.offers.map(o=>o===item?{...o,sold:true}:o)}};
    }
    const card=s.deck.find(c=>c.uid===action.uid);
    if(!card||shop.removed||s.gold<shop.removePrice||s.deck.length<=1)throw new Error("無法移除這張牌");
    const v4Removed=isPoolV4(s)?{expedition:{...s.expedition!,v4:{...s.expedition!.v4!,removals:s.expedition!.v4!.removals+1}}}:{};
    return {...s,...v4Removed,gold:s.gold-shop.removePrice,deck:s.deck.filter(c=>c.uid!==card.uid),shop:{...shop,removed:true}};
   }
   case "act": return applyActTransition(s,db,action);
   case "relicBack":
    requirePhase(s,"relic");
    if(s.expedition?.relicSet!=="v2"||!s.loot?.relic)throw new Error("無法返回法寶獎勵");
    return {...s,phase:"loot"};
   case "relic":
    requirePhase(s,"relic");
    if(!availableRelics(s).includes(action.relic)||!s.loot?.relic)throw new Error("不能拿這件法寶");
    return {...s,phase:"loot",loot:{...s.loot,relic:false},relics:[...s.relics,action.relic]};
  }
}
