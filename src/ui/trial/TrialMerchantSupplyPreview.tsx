import {useState} from "react";
import type {ContentDb} from "../../core/types";
import type {TrialRelic} from "../../core/trial/run";
import {TRIAL_RELIC} from "../../core/trial/run";
import type {SupplyOffer, SupplyRelic} from "../../core/trial/expeditionSupplyShop";
import type {TrialPotionId} from "../../core/trial/expeditionPotions";
import {TrialOverlay} from "./TrialBattle";
import {TrialRelicArt} from "./TrialRelicArt";
import {TrialPotionArt,TrialPotionPreview} from "./TrialPotionBelt";
import "./trial-merchant-supplies.css";

type Selected={kind:"relic";offer:SupplyOffer<SupplyRelic>}|{kind:"potion";offer:SupplyOffer<TrialPotionId>};
export function TrialMerchantSupplyPreview({item,gold,owned,cap,slots,db,onCancel,onBuy}:{item:Selected;gold:number;owned:readonly TrialRelic[];cap:number;slots:readonly(TrialPotionId|null)[];db:ContentDb;onCancel:()=>void;onBuy:(slot?:number)=>void}){
 const [slot,setSlot]=useState<number|null>(null),price=item.offer.price,poor=gold<price,full=slots.every(s=>s!==null),relic=item.kind==="relic"?TRIAL_RELIC[item.offer.id]:undefined,potion=item.kind==="potion"?db.potions?.[item.offer.id]:undefined;
 const reason=item.offer.sold?"商品已售出":poor?`還差 ${price-gold} 文`:item.kind==="relic"&&owned.includes(item.offer.id)?"已經持有":item.kind==="relic"&&owned.length>=cap?"法寶欄已滿":item.kind==="potion"&&full&&slot===null?"請選擇替換的藥品":null;
 const name=relic?.name??potion?.name??"行商商品";
 return <TrialOverlay title={name} onClose={onCancel}><section className="trial-supply-preview" aria-label={name+"購買預覽"}>
 {item.kind==="relic"?<div className="trial-supply-relic-info"><TrialRelicArt id={item.offer.id}/><div><strong>{relic?.name}</strong><p>{relic?.hint}</p><small>目前持有 {owned.length}/{cap} 件法寶。</small></div></div>:potion?<TrialPotionPreview potion={potion} db={db}/>:null}
 <p className="trial-supply-gold">手上 {gold} 文・售價 {price} 文{!poor?`・購買後 ${gold-price} 文`:``}</p>
 {item.kind==="potion"?<div className="trial-supply-belt-info">{full?<><p>藥品欄已滿，選擇要換掉的藥品。未確認前不會扣錢。</p><div className="trial-supply-slot-list">{slots.map((id,i)=><button type="button" key={i} data-supply-replace-slot={i} aria-pressed={slot===i} className="trial-btn" onClick={()=>setSlot(i)}>{id?<TrialPotionArt id={id}/>:null}<small>{id?db.potions?.[id]?.name:"空格"}</small></button>)}</div></>:<p>購買後放入第一個空藥格。</p>}</div>:null}
 <button type="button" className="trial-btn primary trial-supply-confirm" disabled={!!reason} onClick={()=>{if(!reason)onBuy(item.kind==="potion"&&full?slot??undefined:undefined);}}>{reason??(item.kind==="potion"&&full?`確認替換並購買 · ${price} 文`:`購買 · ${price} 文`)}</button>
 </section></TrialOverlay>;
}
