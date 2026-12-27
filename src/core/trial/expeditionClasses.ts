import type {BattleState, CardDef, ContentDb, Effect} from "../types";
import {MARTIAL_CARD_IDS,MARTIAL_PROFILE} from "./expeditionMartial";
import {MECHANIST_CARD_IDS,MECHANIST_PROFILE} from "./expeditionMechanist";

/** Optional class-mode definitions only. Do not change old expedition card tables or random streams. */
export type ExpeditionClassBuild="blade"|"talisman"|"mechanist"|"martial";
export type ExpeditionClassSet="v3";
export const CLASS_STARTER_RELIC_IDS=["class_blade_charm","class_ink_case","class_mechanist_core","class_martial_ring"] as const;
export type ExpeditionClassStarterRelic=(typeof CLASS_STARTER_RELIC_IDS)[number];
export const CLASS_STARTER_RELICS:Record<ExpeditionClassStarterRelic,{name:string;hint:string}>={
 class_blade_charm:{name:"鎮鋒佩",hint:"每戰開場，劍勢 +1、護體 +3。"},
 class_ink_case:{name:"朱砂符匣",hint:"每戰開場，符勢 +2、全體敵人中毒 2。"},
 class_martial_ring:{name:"醒世銅環",hint:"每場首次離開定心，額外抽 1 張牌。"},
 class_mechanist_core:{name:"木機匣",hint:"每戰開場，裝配一個木衛。"},
};
export function applyClassRelicStart(db:ContentDb,battle:BattleState,relics:readonly string[]){
 if(relics.includes("class_blade_charm")){battle.stacks={...battle.stacks,trial_edge:(battle.stacks?.trial_edge??0)+1};battle.party[0]!.block+=3;}
 if(relics.includes("class_mechanist_core")&&battle.v6&&!battle.v6.slots.length)battle.v6.slots.push({uid:battle.v6.nextUid++,kind:"wood",ticks:0});
 if(relics.includes("class_ink_case")){battle.stacks={...battle.stacks,trial_ink:(battle.stacks?.trial_ink??0)+2};for(const e of battle.enemies)if(!e.dead&&!db.enemies[e.defId]?.isField)e.status.poison+=2;}
}
export const CLASS_ART="/assets/trial-v1/class-cards/";
const EDGE="trial_edge", INK="trial_ink";
const D=(amount:number):Effect=>({kind:"damage",amount});
const B=(amount:number):Effect=>({kind:"block",amount});
const S=(key:string,amount:number):Effect=>({kind:"stack",key,amount});
const P=(amount:number):Effect=>({kind:"apply",status:"poison",to:"target",amount});
function card(id:string,name:string,type:CardDef["type"],target:CardDef["target"],cost:number,rarity:CardDef["rarity"],effects:Effect[],upgrade:Effect[],motion:CardDef["motion"]):CardDef{
 return {id:"tr_class_"+id,name,type,target,cost,rarity,owner:"li_xiaoyao",effects,upgrade:{effects:upgrade},motion,art:CLASS_ART+id+".webp",canon:"角色遠征專屬"};
}
const BLADE:readonly CardDef[]=[
 card("b_store","藏鋒","skill","self",1,"common",[B(4),S(EDGE,2)],[B(6),S(EDGE,3)],"guard"),
 card("b_swallow","燕返","attack","enemy",0,"uncommon",[D(3),S(EDGE,1)],[D(5),S(EDGE,1)],"strike"),
 card("b_crack","裂甲","attack","enemy",2,"uncommon",[D(13),{kind:"apply",status:"vulnerable",amount:3}],[D(17),{kind:"apply",status:"vulnerable",amount:3}],"strike"),
 card("b_wave","斬浪","attack","all_enemies",2,"rare",[{kind:"damage_all",amount:6,per:{key:EDGE,amount:1,consume:true}}],[{kind:"damage_all",amount:8,per:{key:EDGE,amount:2,consume:true}}],"strike"),
 card("b_ward","護劍","skill","self",1,"common",[B(6),{kind:"draw",amount:1}],[B(9),{kind:"draw",amount:1}],"guard"),
 card("b_wind","凌風式","attack","enemy",1,"rare",[{kind:"damage",amount:7,per:{key:EDGE,amount:1,consume:false}}],[{kind:"damage",amount:9,per:{key:EDGE,amount:1,consume:false}}],"strike"),
];
const TALISMAN:readonly CardDef[]=[
 card("t_paper","紙燕符","spell","enemy",0,"uncommon",[D(3),S(INK,1)],[D(5),S(INK,1)],"cast"),
 card("t_lock","鎖魂符","spell","enemy",1,"common",[P(2),{kind:"apply",status:"weak",amount:2}],[P(3),{kind:"apply",status:"weak",amount:3}],"cast"),
 card("t_ward","渡厄符","skill","self",2,"rare",[B(12),{kind:"cleanse"},{kind:"draw",amount:1}],[B(16),{kind:"cleanse"},{kind:"draw",amount:1}],"guard"),
 card("t_rain","墨雨","spell","all_enemies",2,"rare",[{kind:"damage_all",amount:6,per:{key:INK,amount:2,consume:true}}],[{kind:"damage_all",amount:8,per:{key:INK,amount:2,consume:true}}],"cast"),
 card("t_ritual","凝符式","spell","self",1,"common",[S(INK,3),B(5)],[S(INK,4),B(7)],"cast"),
 card("t_break","破煞","spell","enemy",2,"uncommon",[D(10),{kind:"detonate",multiplier:2}],[D(13),{kind:"detonate",multiplier:2}],"cast"),
];
export const CLASS_CARD_IDS={blade:BLADE.map(c=>c.id),talisman:TALISMAN.map(c=>c.id),mechanist:MECHANIST_CARD_IDS,martial:MARTIAL_CARD_IDS} as const;
const CLASS_IDS=new Set([...CLASS_CARD_IDS.blade,...CLASS_CARD_IDS.talisman,...CLASS_CARD_IDS.mechanist,...CLASS_CARD_IDS.martial]);
export const isExpeditionClassCard=(id:string)=>CLASS_IDS.has(id);
export const classCards=():Record<string,CardDef>=>Object.fromEntries([...BLADE,...TALISMAN].map(c=>[c.id,structuredClone(c)]));
/** Collectable shared cards + archetype cards. Starter strikes/guards remain usable but not reward/shop filler. */
const COMMON=["tr_reed","tr_veil","tr_raise","tr_focus","tr_resolve"] as const;
export const CLASS_REWARDS:Record<ExpeditionClassBuild,readonly string[]>={
 blade:[...COMMON,"tr_gust","tr_open","tr_end","tr_sweep","tr_riposte","tr_bloodedge","tr_reap",...CLASS_CARD_IDS.blade],
 talisman:[...COMMON,"tr_ink","tr_flare","tr_ash","tr_seal","tr_miasma","tr_inkwell",...CLASS_CARD_IDS.talisman],
 mechanist:[...COMMON,...MECHANIST_CARD_IDS],
 martial:[...COMMON,...MARTIAL_CARD_IDS],
};
/** Initial design values for new-only option; Claude to tune and integrate against paired seeds. */
export const CLASS_PROFILES={
 mechanist:MECHANIST_PROFILE,
 martial:MARTIAL_PROFILE,
 blade:{name:"李逍遙",title:"快劍客",description:"積累劍勢，選擇保留鋒芒或一次耗盡斬出。",hp:62,relic:"class_blade_charm",sprite:"hero",backdrop:"/assets/trial-v1/class-blade-bg.webp",starter:["tr_strike","tr_strike","tr_strike","tr_strike","tr_guard","tr_guard","tr_guard","tr_guard","tr_gust","tr_class_b_store"],preview:["tr_class_b_store","tr_class_b_wave","tr_class_b_wind"]},
 talisman:{name:"墨塵",title:"巡山符師",description:"累積符勢與毒，選擇群體符雨或瞬間引爆。",hp:60,relic:"class_ink_case",sprite:"talisman-hero",backdrop:"/assets/trial-v1/class-talisman-bg.webp",starter:["tr_strike","tr_class_t_paper","tr_guard","tr_guard","tr_guard","tr_guard","tr_ink","tr_ink","tr_raise","tr_class_t_ritual"],preview:["tr_class_t_lock","tr_class_t_rain","tr_class_t_break"]},
} as const;
