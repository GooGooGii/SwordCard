import {VARIETY_RELIC_IDS,VARIETY_RELICS,varietyRelicsFor,isVarietyRelic} from "./expeditionRelicVariety";
import type {ExpeditionClassBuild} from "./expeditionClasses";
import { Rng } from "../rng";
import { EXPEDITION_V2_RELIC_IDS } from "./expeditionRelics";
import { TRIAL_POTION_IDS, ALL_TRIAL_POTION_IDS,takeTrialPotion, type TrialPotionId } from "./expeditionPotions";
import type { TrialRelic } from "./run";

/** Merchant supplies are an opt-in later-mode addition. No mutation of legacy shop stock or random streams. */
export type SupplyRelic=Exclude<TrialRelic,"class_blade_charm"|"class_ink_case"|"class_mechanist_core"|"class_martial_ring">;
export type SupplyOffer<T extends string>={id:T;price:number;sold:boolean};
export interface ExpeditionShopSupplies { relics:SupplyOffer<SupplyRelic>[];potions:SupplyOffer<TrialPotionId>[] }
export const SUPPLY_RELIC_IDS=["sword","guard","qi","edge","ink",...EXPEDITION_V2_RELIC_IDS] as const satisfies readonly SupplyRelic[];
export const ALL_SUPPLY_RELIC_IDS=[...SUPPLY_RELIC_IDS,...VARIETY_RELIC_IDS] as const satisfies readonly SupplyRelic[];
export const isSupplyRelic=(id:string):id is SupplyRelic=>(ALL_SUPPLY_RELIC_IDS as readonly string[]).includes(id);
const RELIC_PRICE:Record<(typeof SUPPLY_RELIC_IDS)[number],number>={sword:72,guard:68,qi:65,edge:82,ink:82,venom:86,spring:90,furnace:92,purse:78};
const POTION_PRICE:Record<TrialPotionId,number>={tr_potion_herb:26,tr_potion_guard:22,tr_potion_qi:28,tr_potion_weak:24,tr_potion_cleanse:24,tr_potion_fire:24,tr_potion_smoke:27,tr_potion_venom:29,tr_potion_might:34,tr_potion_focus:24,tr_potion_rupture:28,tr_potion_twin:35};
/** Dedicated shop stock stream, tied to the current map and node; independent of card draws. */
export function shopSupplySeed(s:{seed:number;floor:number;expedition?:{map:{seed:number};path:readonly string[]}}):number{
 const lane=Number(s.expedition?.path.at(-1)?.split(":")[1]??0);return Math.imul((s.expedition?.map.seed??s.seed)^(s.floor*213713+0x391f+lane*31337),0x9e3779b1)|0;
}
export function stockShopSupplies(seed:number,act:number,owned:readonly TrialRelic[],varietyBuild?:ExpeditionClassBuild):ExpeditionShopSupplies{
 const a=Math.max(0,Math.min(2,Math.floor(act)-1));const relicRng=new Rng(Math.imul((seed>>>0)^0x3d7c29b1,0x9e3779b1));const potionRng=new Rng(Math.imul((seed>>>0)^0x66e81f0d,0x85ebca6b));
 return {relics:relicRng.shuffle([...SUPPLY_RELIC_IDS,...(varietyBuild?varietyRelicsFor(varietyBuild):[])].filter(id=>!owned.includes(id))).slice(0,3).map(id=>({id,price:(isVarietyRelic(id)?VARIETY_RELICS[id].price:RELIC_PRICE[id])+a*7,sold:false})),potions:potionRng.shuffle([...(varietyBuild?ALL_TRIAL_POTION_IDS:TRIAL_POTION_IDS)]).slice(0,3).map(id=>({id,price:POTION_PRICE[id]+a*4,sold:false}))};
}
export function shopSuppliesValid(seed:number,act:number,owned:readonly TrialRelic[],stock:ExpeditionShopSupplies,varietyBuild?:ExpeditionClassBuild):boolean{
 // Reconstruct inventory at entry: a sold relic is still owned, and the only way to add it in a shop is purchase.
 if(!Array.isArray(stock.relics)||!Array.isArray(stock.potions)||stock.relics.length>3||stock.potions.length!==3)return false;
 if(stock.relics.some(o=>!isSupplyRelic(o.id)||typeof o.sold!=="boolean"||o.sold!==owned.includes(o.id)))return false;
 if(stock.potions.some(o=>!((varietyBuild?ALL_TRIAL_POTION_IDS:TRIAL_POTION_IDS) as readonly string[]).includes(o.id)||typeof o.sold!=="boolean"))return false;
 if(new Set(stock.relics.map(o=>o.id)).size!==stock.relics.length||new Set(stock.potions.map(o=>o.id)).size!==stock.potions.length)return false;
 const sold=new Set<TrialRelic>(stock.relics.filter(o=>o.sold).map(o=>o.id));const entryOwned=owned.filter(r=>!sold.has(r));const expected=stockShopSupplies(seed,act,entryOwned,varietyBuild);
 const matches=<T extends string>(x:readonly SupplyOffer<T>[],y:readonly SupplyOffer<T>[])=>x.length===y.length&&x.every((o,i)=>o.id===y[i]!.id&&o.price===y[i]!.price);
 return matches(stock.relics,expected.relics)&&matches(stock.potions,expected.potions);
}
export function buySupplyRelic(stock:ExpeditionShopSupplies,id:SupplyRelic,gold:number,owned:readonly TrialRelic[],cap:number){
 const offer=stock.relics.find(o=>o.id===id);if(!offer||offer.sold)throw new Error("這件法寶已售出或不在行商商品中");if(owned.includes(id))throw new Error("已經持有這件法寶");if(owned.length>=cap)throw new Error("法寶欄已滿");if(gold<offer.price)throw new Error("銅錢不足");
 return {gold:gold-offer.price,relics:[...owned,id],supplies:{...stock,relics:stock.relics.map(o=>o.id===id?{...o,sold:true}:o)}};
}
export function buySupplyPotion(stock:ExpeditionShopSupplies,id:TrialPotionId,gold:number,inventory:readonly (TrialPotionId|null)[]|undefined,slot?:number){
 const offer=stock.potions.find(o=>o.id===id);if(!offer||offer.sold)throw new Error("這瓶藥已售出或不在行商商品中");if(gold<offer.price)throw new Error("銅錢不足");
 const potions=takeTrialPotion(inventory,id,slot);return {gold:gold-offer.price,potions,supplies:{...stock,potions:stock.potions.map(o=>o.id===id?{...o,sold:true}:o)}};
}
