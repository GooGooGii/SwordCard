import type {CardCore,CardDef,Effect} from "../types";
const B=(amount:number):Effect=>({kind:"block",amount}),D=(amount:number,hits=1):Effect=>({kind:"damage",amount,...(hits>1?{hits}:{})}),DRAW=(amount:number):Effect=>({kind:"draw",amount}),I=(amount:number):Effect=>({kind:"insight",amount});
const S=(stance:"neutral"|"calm"|"wrath"):Effect=>({kind:"stance",stance});
const card=(key:string,name:string,archetype:string,type:CardDef["type"],target:CardDef["target"],cost:number,rarity:CardDef["rarity"],effects:Effect[],upgrade:Partial<CardCore>,extra:Partial<CardCore>={}):CardDef=>({id:`tr_v7_a_${key}`,name,archetype:`v4_${archetype}`,owner:"li_xiaoyao",type,target,cost,rarity,effects,upgrade,...extra,motion:type==="attack"?"strike":"cast",canon:"試煉原創・行腳武僧",art:`/assets/trial-v1/pool-v7/a_${key}.webp`});
const cards:CardDef[]=[
 card("calm","入定","flow","skill","none",1,"common",[B(6),S("calm"),I(1)],{effects:[B(9),S("calm"),I(1)]}),
 card("wrath","破勢","wrath","attack","enemy",2,"common",[D(8),S("wrath")],{cost:1}),
 card("exit","收招","flow","skill","none",1,"common",[S("neutral"),B(8),I(1)],{effects:[S("neutral"),B(11),I(1)]}),
 card("double","雙環棍","wrath","attack","enemy",1,"common",[D(4,2)],{effects:[D(5,2)]}),
 card("watch","靜觀","insight","skill","none",1,"common",[I(3),DRAW(1)],{effects:[I(4),DRAW(1)]}),
 card("guard","伏虎架","flow","skill","none",1,"common",[B(7)],{effects:[B(10)]}),
 card("thrust","迎風刺","wrath","attack","enemy",1,"common",[S("wrath"),D(4)],{effects:[S("wrath"),D(6)]}),
 card("step","迴身勢","flow","attack","enemy",1,"uncommon",[D(8),S("neutral")],{effects:[D(11),S("neutral")]}),
 card("flurry","六合棍","wrath","attack","enemy",2,"uncommon",[D(4,3)],{effects:[D(5,3)]}),
 card("bell","晨鐘","insight","skill","none",1,"uncommon",[I(4)],{effects:[I(5)]},{exhaust:true}),
 card("listen","聽風","insight","skill","none",1,"common",[B(4),I(2)],{effects:[B(6),I(2)]}),
 card("ring","醒心環","insight","power","none",2,"rare",[I(2)],{cost:1},{power:{triggers:[{on:"turn_start",every:2,effects:[I(1)]}]}}),
 card("storm","穿林破陣","wrath","attack","all_enemies",2,"uncommon",[S("wrath"),{kind:"damage_all",amount:6}],{effects:[S("wrath"),{kind:"damage_all",amount:8}]}),
 card("incense","一炷香","flow","skill","none",1,"uncommon",[S("calm"),DRAW(1)],{cost:0},{exhaust:true}),
 card("protect","護心咒","flow","skill","none",2,"uncommon",[B(12),S("calm")],{effects:[B(16),S("calm")]}),
 card("mantra","正念","insight","skill","none",1,"common",[I(3),B(3)],{effects:[I(4),B(4)]}),
 card("dodge","蓮步","flow","skill","none",1,"uncommon",[S("neutral"),B(5),DRAW(1)],{effects:[S("neutral"),B(7),DRAW(1)]}),
 card("bridge","心如止水","flow","skill","none",2,"rare",[S("calm"),B(11),DRAW(1)],{cost:1},{exhaust:true}),
 card("sweep","橫掃千軍","wrath","attack","all_enemies",2,"rare",[{kind:"damage_all",amount:11},S("neutral")],{effects:[{kind:"damage_all",amount:14},S("neutral")]}),
 card("crossing","踏浪","insight","attack","enemy",1,"uncommon",[I(2),D(5)],{effects:[I(3),D(5)]}),
 card("morning","破曉","insight","attack","enemy",2,"rare",[I(5),D(8)],{effects:[I(6),D(10)]}),
 card("circle","圓轉如意","flow","skill","none",1,"uncommon",[S("calm"),B(4),I(1)],{effects:[S("calm"),B(7),I(1)]}),
 card("doors","開悟","insight","skill","none",2,"rare",[I(6),DRAW(1)],{effects:[I(7),DRAW(1)]},{exhaust:true}),
];
export const MARTIAL_CARD_IDS=cards.map(c=>c.id);
export const martialCards=():Record<string,CardDef>=>Object.fromEntries(cards.map(c=>[c.id,structuredClone(c)]));
export const MARTIAL_PROFILE={name:"無咎",title:"行腳武僧",description:"在定心與破勢之間切換，斟酌敵人意圖；積累明悟抓住爆發時機。",hp:62,relic:"class_martial_ring",sprite:"martial-hero",backdrop:"/assets/trial-v1/class-martial-bg.webp",starter:["tr_strike","tr_strike","tr_strike","tr_strike","tr_guard","tr_guard","tr_guard","tr_v7_a_calm","tr_v7_a_wrath","tr_v7_a_exit"],preview:["tr_v7_a_calm","tr_v7_a_thrust","tr_v7_a_morning"]} as const;
