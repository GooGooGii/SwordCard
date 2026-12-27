import type {CardCore,CardDef,Effect,HandChoice} from "../types";
const B=(amount:number):Effect=>({kind:"block",amount});
const D=(amount:number):Effect=>({kind:"draw",amount});
const I=(amount:number):Effect=>({kind:"stack",key:"trial_ink",amount});
function card(key:string,name:string,archetype:string,cost:number,rarity:CardDef["rarity"],handChoice:HandChoice,effects:Effect[],upgrade:Partial<CardCore>,exhaust=false):CardDef{
  return {id:`tr_v5_${key}`,name,archetype:`v4_${archetype}`,owner:"li_xiaoyao",type:"skill",target:"none",cost,rarity,handChoice,effects,upgrade,...(exhaust?{exhaust:true}:{}),motion:"guard",canon:"流派遠征獨立原創",art:`/assets/trial-v1/pool-v5/${key}.webp`};
}
const cards=[
  card("b_meditate","閉目凝思","guard",1,"common",{kind:"retain"},[B(7)],{effects:[B(10)]}),
  card("b_sever","斷念式","blood",1,"uncommon",{kind:"exhaust"},[B(3),D(2)],{effects:[B(6),D(2)]}),
  card("t_seal","封符","ink",1,"uncommon",{kind:"exhaust"},[I(2),D(1),B(3)],{effects:[I(3),D(1),B(5)]}),
  card("t_exchange","移符","flow",1,"common",{kind:"discard"},[B(5),D(2)],{effects:[B(7),D(2)]}),
  card("n_bargain","巧取","neutral",1,"rare",{kind:"discount",amount:2},[B(3)],{cost:0},true),
  card("n_plan","運籌","neutral",1,"uncommon",{kind:"retain"},[B(3),D(1)],{effects:[B(5),D(1)]}),
];
export const poolV5Cards=():Record<string,CardDef>=>Object.fromEntries(cards.map(c=>[c.id,c]));
export const POOL_V5_CARD_IDS={blade:cards.filter(c=>c.id.startsWith("tr_v5_b_")).map(c=>c.id),talisman:cards.filter(c=>c.id.startsWith("tr_v5_t_")).map(c=>c.id),neutral:cards.filter(c=>c.id.startsWith("tr_v5_n_")).map(c=>c.id)};
export const isPoolV5Card=(id:string)=>id.startsWith("tr_v5_");