import type {CardCore,CardDef,Effect,EffectCond,HandChoice} from "../types";

/**
 * 1.40 optional card expansion (expedition.cardExpansionSet:"expanded"): 20 original rewardable cards.
 * Nothing here is reachable unless the run carries the marker; legacy pools, streams and saves never import these ids.
 * Ids are tr_xp_<class>_<key>; the class letter (b/t/m/a/n) decides who may own the card.
 */
export type CardExpansionSet="expanded";
export const isCardExpansionOption=(x:unknown):x is CardExpansionSet=>x==="expanded";
export const EXPANSION_ART="/assets/trial-v1/pool-x1/";
const EDGE="trial_edge",INK="trial_ink";
const B=(amount:number):Effect=>({kind:"block",amount});
const D=(amount:number):Effect=>({kind:"damage",amount});
const P=(amount:number):Effect=>({kind:"apply",status:"poison",amount,to:"target"});
const S=(key:string,amount:number):Effect=>({kind:"stack",key,amount});
const DRAW=(amount:number):Effect=>({kind:"draw",amount});
const INSIGHT=(amount:number):Effect=>({kind:"insight",amount});
const STANCE=(stance:"neutral"|"calm"|"wrath"):Effect=>({kind:"stance",stance});
const DEPLOY=(construct:"wood"|"lantern"|"wheel"):Effect=>({kind:"construct_deploy",construct});
const when=(cond:EffectCond,then:Effect[],otherwise?:Effect[]):Effect=>({kind:"if",cond,then,...(otherwise?{else:otherwise}:{})});
type Extra=Partial<Pick<CardDef,"retain"|"exhaust"|"power"|"handChoice">>;
function card(key:string,name:string,archetype:string,type:CardDef["type"],target:CardDef["target"],cost:number,rarity:CardDef["rarity"],effects:Effect[],upgrade:Partial<CardCore>,extra:Extra={}):CardDef{
  return {id:`tr_xp_${key}`,name,archetype:`v4_${archetype}`,owner:"li_xiaoyao",type,target,cost,rarity,effects,upgrade,...extra,motion:type==="attack"?"strike":type==="spell"?"cast":"guard",canon:"1.40 擴充牌池・獨立原創",art:`${EXPANSION_ART}${key}.webp`};
}
const exhaustChoice:HandChoice={kind:"exhaust"};
const blade:CardDef[]=[
  // 劍勢／消耗：獻出一張手牌換劍勢；消耗堆是第二個資源；護體可以換算成劍勢
  card("b_snap","折鋒式","edge","attack","enemy",1,"uncommon",[D(9),S(EDGE,2)],{effects:[D(12),S(EDGE,2)]},{handChoice:exhaustChoice}),
  card("b_edgeward","以鋒為盾","guard","skill","self",1,"common",[{kind:"block",amount:4,per:{key:EDGE,amount:2,max:10}}],{effects:[{kind:"block",amount:6,per:{key:EDGE,amount:2,max:10}}]}),
  card("b_tomb","劍塚","edge","power","none",2,"rare",[B(3)],{cost:1},{power:{triggers:[{on:"exhaust",effects:[S(EDGE,1),B(3)]}]}}),
  card("b_unearth","拾遺劍","edge","skill","none",1,"uncommon",[{kind:"recall",from:"exhaust",type:"attack",count:1},S(EDGE,2)],{cost:0},{exhaust:true}),
];
const talisman:CardDef[]=[
  // 符勢、毒、狀態與連打：符勢門檻加毒、本回合第三張牌之後的符勢、依符勢放大的虛弱、每三張仙術落毒
  card("t_stain","蝕墨印","poison","spell","enemy",1,"common",[P(3),when({stack:INK,min:3},[P(3)])],{effects:[P(4),when({stack:INK,min:3},[P(4)])]}),
  card("t_relay","傳符","ink","spell","enemy",1,"uncommon",[D(5),when({played:2},[S(INK,2),B(4)])],{effects:[D(7),when({played:2},[S(INK,2),B(6)])]}),
  card("t_hex","蝕心咒","control","spell","enemy",1,"uncommon",[{kind:"apply",status:"weak",amount:1,per:{key:INK,amount:1,max:3}},{kind:"apply",status:"vulnerable",amount:1}],{effects:[{kind:"apply",status:"weak",amount:1,per:{key:INK,amount:1,max:3}},{kind:"apply",status:"vulnerable",amount:2}]}),
  card("t_vein","墨脈","ink","power","none",2,"rare",[S(INK,2)],{cost:1},{power:{triggers:[{on:"play",type:"spell",every:3,target:"random",effects:[P(3),S(INK,1)]}]}}),
];
const mechanist:CardDef[]=[
  // 機關槽與修繕：換樞（引動最舊再裝新的）、風輪數量、受創即補木衛、槽數越滿越痛
  card("m_refit","換樞","wood","skill","none",1,"common",[{kind:"construct_release",count:1},DEPLOY("wood"),B(2)],{effects:[{kind:"construct_release",count:1},DEPLOY("wood"),B(5)]}),
  card("m_gale","風輪斬","wheel","attack","enemy",1,"uncommon",[{kind:"damage",amount:3,per:{key:"v6_wheel",amount:4,max:12}},DEPLOY("wheel")],{effects:[{kind:"damage",amount:5,per:{key:"v6_wheel",amount:4,max:12}},DEPLOY("wheel")]}),
  card("m_mend","隨損隨修","wood","power","none",2,"rare",[B(4)],{cost:1},{power:{triggers:[{on:"hurt",every:2,effects:[DEPLOY("wood")]}]}}),
  card("m_volley","連環弩陣","lantern","attack","all_enemies",2,"uncommon",[{kind:"damage_all",amount:2,per:{key:"v6_slots",amount:3,max:15}},{kind:"construct_release",count:1}],{effects:[{kind:"damage_all",amount:4,per:{key:"v6_slots",amount:3,max:15}},{kind:"construct_release",count:1}]}),
];
const martial:CardDef[]=[
  // 勢轉換與冒險：破勢自傷、定→破的離定收益、低血量誦經、每三張技能一念
  card("a_cauldron","破釜棍","wrath","attack","enemy",1,"uncommon",[STANCE("wrath"),{kind:"self_damage",amount:3},D(7)],{effects:[STANCE("wrath"),{kind:"self_damage",amount:3},D(9)]}),
  card("a_pivot","轉勢","flow","skill","none",1,"uncommon",[STANCE("calm"),STANCE("wrath"),INSIGHT(1)],{effects:[STANCE("calm"),STANCE("wrath"),INSIGHT(3)]},{exhaust:true}),
  card("a_penance","苦禪","insight","skill","none",1,"common",[INSIGHT(2),when({hpBelow:50},[INSIGHT(2),B(4)])],{effects:[INSIGHT(3),when({hpBelow:50},[INSIGHT(2),B(6)])]}),
  card("a_vow","持戒","insight","power","none",2,"rare",[INSIGHT(2)],{cost:1},{power:{triggers:[{on:"play",type:"skill",every:3,effects:[INSIGHT(1),B(4)]}]}}),
];
const neutral:CardDef[]=[
  // 取捨與經濟：獻出一張牌、戰利金、順序彈性防守、以生命換資源
  card("n_forfeit","割捨","neutral","skill","self",1,"uncommon",[B(6),{kind:"heal",amount:3}],{effects:[B(8),{kind:"heal",amount:4}]},{handChoice:exhaustChoice}),
  card("n_tithe","抽成","neutral","power","none",1,"uncommon",[],{cost:0},{power:{triggers:[{on:"kill",effects:[{kind:"gain_coins",amount:3}]}]}}),
  card("n_second","後發制人","neutral","skill","self",1,"common",[B(4),when({played:2},[B(6)])],{effects:[B(5),when({played:2},[B(8)])]}),
  card("n_covenant","血契","neutral","skill","none",0,"rare",[{kind:"self_damage",amount:5},{kind:"gain_qi",amount:2},DRAW(2)],{effects:[{kind:"self_damage",amount:3},{kind:"gain_qi",amount:2},DRAW(2)]},{exhaust:true}),
];
export type ExpansionGroup="blade"|"talisman"|"mechanist"|"martial"|"neutral";
const GROUPS:Record<ExpansionGroup,readonly CardDef[]>={blade,talisman,mechanist,martial,neutral};
export const EXPANSION_CARD_IDS:Record<ExpansionGroup,readonly string[]>={blade:blade.map(c=>c.id),talisman:talisman.map(c=>c.id),mechanist:mechanist.map(c=>c.id),martial:martial.map(c=>c.id),neutral:neutral.map(c=>c.id)};
const ALL=Object.values(GROUPS).flat();
const ALL_IDS=new Set(ALL.map(c=>c.id));
export const isExpansionCard=(id:string)=>ALL_IDS.has(id);
/** Fresh copies every call so no caller can mutate the shared definitions. */
export const expansionCards=():Record<string,CardDef>=>Object.fromEntries(ALL.map(c=>[c.id,structuredClone(c)]));
/** Cards a build may collect: its own four plus the four neutral ones. */
export const expansionOfferable=(build:string):readonly string[]=>[...(EXPANSION_CARD_IDS[build as ExpansionGroup]&&build!=="neutral"?EXPANSION_CARD_IDS[build as ExpansionGroup]:[]),...EXPANSION_CARD_IDS.neutral];
/** True when `build` may own `id` (class letter b/t/m/a belongs to one build, n to everyone). */
export function expansionLegalFor(build:string,id:string):boolean{
  if(!ALL_IDS.has(id))return false;
  return EXPANSION_CARD_IDS.neutral.includes(id)||(EXPANSION_CARD_IDS[build as ExpansionGroup]?.includes(id)??false)&&build!=="neutral";
}
