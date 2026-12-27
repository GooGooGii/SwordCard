import type {ExpeditionClassBuild} from './expeditionClasses';
export type RelicVarietySet='variety';
export const VARIETY_RELIC_IDS=['satchel','flint','weavebelt','cloudmedal','whetstone','merchantseal','windlamp','bamboobook','swordknot','talismanpouch','gearlock','prayerbeads'] as const;
export type VarietyRelic=(typeof VARIETY_RELIC_IDS)[number];
type RelicProfile={name:string;hint:string;rarity:'common'|'uncommon'|'rare';class?:ExpeditionClassBuild;price:number};
export const VARIETY_RELICS:Readonly<Record<VarietyRelic,RelicProfile>>={
 satchel:{name:'行旅囊',hint:'每場戰鬥第一個回合額外抽 1 張牌。',rarity:'common',price:70},
 flint:{name:'赤紋火石',hint:'每場戰鬥第三次打出攻擊牌後，獲得 1 真氣。',rarity:'uncommon',price:83},
 weavebelt:{name:'織甲帶',hint:'每回合第三次打出技能牌後，獲得 4 護體（每回合一次）。',rarity:'rare',price:96},
 cloudmedal:{name:'雲紋銅牌',hint:'每場戰鬥第一次受到攻擊並失去生命後，抽 1 張牌。',rarity:'common',price:72},
 whetstone:{name:'青岩砥石',hint:'每場首次打出單體、單次直擊的攻擊牌，額外造成 3 點基礎傷害。',rarity:'uncommon',price:80},
 merchantseal:{name:'旅商籌',hint:'之後進入商店時，移除牌的價格降低 15 文，最低 0 文。',rarity:'common',price:50},
 windlamp:{name:'防風燈',hint:'精英戰第一回合獲得 8 護體。',rarity:'common',price:65},
 bamboobook:{name:'藏經竹卷',hint:'每場戰鬥第一次消耗一張牌後，抽 1 張牌。',rarity:'uncommon',price:78},
 swordknot:{name:'青玉劍結',hint:'劍客：每場首次消耗劍氣時，抽 1 張牌。',rarity:'rare',class:'blade',price:90},
 talismanpouch:{name:'朱砂符囊',hint:'符師：每場首次實際引爆敵人毒素時，獲得 5 護體。',rarity:'rare',class:'talisman',price:92},
 gearlock:{name:'銅扣齒輪',hint:'機關師：每場首次引動機關時，獲得 5 護體。',rarity:'rare',class:'mechanist',price:92},
 prayerbeads:{name:'紫繩念珠',hint:'武僧：每場首次進入破勢時，獲得 5 護體。',rarity:'rare',class:'martial',price:92},
};
export const isVarietyRelic=(id:string):id is VarietyRelic=>(VARIETY_RELIC_IDS as readonly string[]).includes(id);
export const varietyRelicsFor=(build:ExpeditionClassBuild):VarietyRelic[]=>VARIETY_RELIC_IDS.filter(id=>!VARIETY_RELICS[id].class||VARIETY_RELICS[id].class===build);
export function discountedRemoval(price:number,owned:readonly string[]):number{return Math.max(0,price-(owned.includes('merchantseal')?15:0));}
export interface RelicVarietyBattle {owned:VarietyRelic[];spent:VarietyRelic[];attacks:number;skills:number;turn:number}
export function newRelicVarietyBattle(owned:readonly string[],turn:number):RelicVarietyBattle {return{owned:owned.filter(isVarietyRelic),spent:[],attacks:0,skills:0,turn};}
export function spendVarietyRelic(state:RelicVarietyBattle|undefined,id:VarietyRelic):boolean{if(!state||!state.owned.includes(id)||state.spent.includes(id))return false;state.spent.push(id);return true;}
