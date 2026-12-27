import type {CardCore,CardDef,ConstructKind,Effect} from "../types";
const B=(amount:number):Effect=>({kind:"block",amount});const D=(amount:number):Effect=>({kind:"damage",amount});const DRAW=(amount:number):Effect=>({kind:"draw",amount});
const DEP=(construct:ConstructKind):Effect=>({kind:"construct_deploy",construct});const REL=(count=1):Effect=>({kind:"construct_release",count});const TUNE=(amount:number):Effect=>({kind:"construct_tune",amount});const ROT:Effect={kind:"construct_rotate"};
const scaled=(kind:"damage"|"block"|"damage_all",amount:number,key:string,per:number):Effect=>({kind,amount,per:{key,amount:per,max:30}});
function card(key:string,name:string,archetype:string,type:CardDef["type"],target:CardDef["target"],cost:number,rarity:CardDef["rarity"],effects:Effect[],upgrade:Partial<CardCore>,extra:Partial<CardCore>={}):CardDef{
 return {id:`tr_v6_m_${key}`,name,archetype:`v4_${archetype}`,owner:"li_xiaoyao",type,target,cost,rarity,effects,upgrade,...extra,motion:type==="attack"?"strike":"cast",canon:"機關遠征獨立原創",art:`/assets/trial-v1/pool-v6/m_${key}.webp`};
}
const cards:CardDef[]=[
 card("wood","木衛架","wood","skill","none",1,"common",[B(3),DEP("wood")],{effects:[B(5),DEP("wood")]}),
 card("lantern","掌燈","lantern","attack","enemy",1,"common",[D(2),DEP("lantern")],{effects:[D(5),DEP("lantern")]}),
 card("wheel","風輪轉","wheel","skill","none",1,"common",[B(2),DEP("wheel"),DRAW(1)],{effects:[B(4),DEP("wheel"),DRAW(1)]}),
 card("release","引機","release","skill","none",1,"common",[REL(),B(2)],{effects:[REL(),B(5)]}),
 card("rotate","轉陣","release","skill","none",1,"common",[B(6),ROT],{effects:[B(9),ROT]}),
 card("tune","細校","tune","skill","none",1,"uncommon",[B(2),TUNE(1)],{cost:0},{exhaust:true}),
 card("doublewood","連架木衛","wood","skill","none",2,"uncommon",[DEP("wood"),DEP("wood"),B(4)],{effects:[DEP("wood"),DEP("wood"),B(8)]}),
 card("woodshield","木甲相護","wood","skill","self",1,"common",[scaled("block",3,"v6_wood",2)],{effects:[scaled("block",5,"v6_wood",3)]}),
 card("lanternstrike","燈陣斬","lantern","attack","enemy",1,"common",[scaled("damage",3,"v6_lantern",2)],{effects:[scaled("damage",5,"v6_lantern",3)]}),
 card("doublelamp","雙燈照壁","lantern","attack","all_enemies",2,"uncommon",[scaled("damage_all",2,"v6_lantern",1),DEP("lantern"),DEP("lantern")],{effects:[scaled("damage_all",4,"v6_lantern",1),DEP("lantern"),DEP("lantern")]}),
 card("recycle","輪轉回機","wheel","skill","none",1,"uncommon",[REL(),DRAW(2)],{cost:0},{exhaust:true}),
 card("gearmind","齒輪心法","wheel","power","none",1,"uncommon",[B(3)],{cost:0},{power:{triggers:[{on:"play",type:"skill",every:3,effects:[DEP("wheel")]}]}}),
 card("expand","納機匣","tune","skill","none",1,"rare",[{kind:"construct_expand"},B(5)],{effects:[{kind:"construct_expand"},B(9)]},{exhaust:true}),
 card("masterwork","百工匠心","tune","power","none",2,"rare",[TUNE(1)],{cost:1},{power:{triggers:[{on:"turn_start",every:2,effects:[TUNE(1)]}]}}),
 card("massrelease","引陣如潮","release","skill","none",2,"rare",[REL(3),DRAW(1)],{effects:[REL(3),DRAW(2)]}),
 card("workshop","木陣長廊","wood","power","none",2,"rare",[DEP("wood")],{cost:1},{power:{triggers:[{on:"turn_end",every:2,effects:[DEP("wood")]}]}}),
 card("array","迴環護身","wood","skill","self",1,"uncommon",[scaled("block",3,"v6_slots",2)],{effects:[scaled("block",5,"v6_slots",3)]}),
 card("lanternwave","萬燈開陣","lantern","attack","all_enemies",2,"rare",[scaled("damage_all",3,"v6_lantern",3)],{effects:[scaled("damage_all",5,"v6_lantern",4)]}),
 card("woodcounter","鐵木反式","wood","skill","none",1,"uncommon",[B(2),{kind:"counter",amount:2},DEP("wood")],{effects:[B(4),{kind:"counter",amount:3},DEP("wood")]}),
 card("redirect","撥輪換位","wheel","skill","none",1,"uncommon",[ROT,REL(),B(3)],{effects:[ROT,REL(),B(6)]}),
];
export const MECHANIST_CARD_IDS=cards.map(c=>c.id);
export const mechanistCards=():Record<string,CardDef>=>Object.fromEntries(cards.map(c=>[c.id,structuredClone(c)]));
export const MECHANIST_PROFILE={name:"唐翎",title:"機關師",description:"裝配木衛、靈燈和風輪，在常駐機關與引動效果間取捨。",hp:59,relic:"class_mechanist_core",sprite:"mechanist-hero",backdrop:"/assets/trial-v1/class-mechanist-bg.webp",starter:["tr_strike","tr_strike","tr_strike","tr_strike","tr_guard","tr_guard","tr_guard","tr_v6_m_wood","tr_v6_m_lantern","tr_v6_m_release"],preview:["tr_v6_m_wood","tr_v6_m_wheel","tr_v6_m_masterwork"]} as const;