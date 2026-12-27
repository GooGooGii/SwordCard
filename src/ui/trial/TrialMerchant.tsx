import { useState } from "react";
import { cardDef } from "../../core/cards";
import { describeTrialCard as describeCard } from "./trialCardText";
import { trialRelicCap, trialAct, type TrialState, type TrialAction } from "../../core/trial/run";
import type { SupplyRelic } from "../../core/trial/expeditionSupplyShop";
import type { TrialPotionId } from "../../core/trial/expeditionPotions";
import { TrialMerchantPanel } from "./TrialMerchantPanel";
import { TrialWideMerchantPanel } from "./TrialWideMerchantPanel";
import { V4_PRICE, V4_PRICE_ACT_STEP } from "../../core/trial/expeditionPoolV4";
import { TrialMerchantSupplyPreview } from "./TrialMerchantSupplyPreview";
import type { ContentDb } from "../../core/types";
import { TrialCard, TrialOverlay } from "./TrialBattle";
import { TrialUpgradeDetail } from "./TrialUpgradeInspector";
import { TrialDecision } from "./TrialShell";

export function TrialMerchant({state,db,onAction}:{state:TrialState;db:ContentDb;onAction:(action:TrialAction)=>void}) {
  const [removing,setRemoving]=useState(false);
  const [picked,setPicked]=useState<number|null>(null);
  const [buying,setBuying]=useState<string|null>(null);
  const [supply,setSupply]=useState<{kind:"relic";id:SupplyRelic}|{kind:"potion";id:TrialPotionId}|null>(null);
  const shop=state.shop!;
  const expanded=!!state.expedition?.poolSet;
  const ShopPanel=expanded?TrialWideMerchantPanel:TrialMerchantPanel;
  const originalPrices=expanded?Object.fromEntries(shop.offers.map(o=>{const r=db.cards[o.id]?.rarity;return[o.id,V4_PRICE[r==="rare"?"rare":r==="uncommon"?"uncommon":"common"]+(trialAct(state)-1)*V4_PRICE_ACT_STEP];})):undefined;
  const selectedSupply=supply?.kind==="relic"?shop.supplies?.relics.find(o=>o.id===supply.id):supply?.kind==="potion"?shop.supplies?.potions.find(o=>o.id===supply.id):undefined;
  const selected=state.deck.find(c=>c.uid===picked);
  const offer=shop.offers.find(o=>o.id===buying&&!o.sold);
  return <TrialDecision variant="shop" title="山道行商">
    {shop.supplies?<ShopPanel originalPrices={originalPrices} db={db} gold={state.gold} cards={shop.offers} relics={shop.supplies.relics} potions={shop.supplies.potions} removePrice={shop.removePrice} removeDisabled={state.gold<shop.removePrice||state.deck.length<=1} removed={shop.removed} onCard={setBuying} onRelic={id=>setSupply({kind:"relic",id})} onPotion={id=>setSupply({kind:"potion",id})} onRemove={()=>{setPicked(null);setRemoving(true);}} onLeave={()=>onAction({type:"shop",choice:"leave"})}/>:<>
    <div className="trial-shop-stock" aria-label="行商商品">
      {shop.offers.map(item=>{
        const def=db.cards[item.id]!; const short=state.gold<item.price;
        return <article key={item.id} className="trial-shop-item" data-sold={item.sold} data-short={!item.sold&&short} aria-label={def.name+" · "+(item.sold?"已售出":item.price+" 文")}>
          <TrialCard def={def} db={db} disabled={item.sold} onClick={()=>setBuying(item.id)}/>
          <span className="trial-shop-price" data-short={!item.sold&&short}>{item.sold?"售罄":item.price+" 文"}
            {!item.sold&&short?<small>差 {item.price-state.gold} 文</small>:null}
          </span>
        </article>;
      })}
    </div>
    </>}
    {offer?<TrialOverlay title={db.cards[offer.id]!.name} onClose={()=>setBuying(null)}>
      {state.expedition?<TrialUpgradeDetail key={offer.id} id={offer.id} db={db} note="購買仍是原版；茶寮才能精修。" action={up=><>
        <p className="trial-inspect-price">手上 {state.gold} 文・售價 {offer.price} 文</p>
        {!up?<button type="button" className="trial-btn primary trial-inspect-confirm" disabled={state.gold<offer.price}
          onClick={()=>{onAction({type:"shop",choice:"buy",card:offer.id});setBuying(null);}}>
          {state.gold<offer.price?"還差 "+(offer.price-state.gold)+" 文":"購買 · "+offer.price+" 文"}
        </button>:null}
      </>}/>:
      <div className="trial-buy-detail">
        <img alt="" src={db.cards[offer.id]!.art}/>
        <div><p>{describeCard(db.cards[offer.id]!,db)}</p><p>手上 {state.gold} 文・售價 {offer.price} 文</p>
          <button type="button" className="trial-btn primary" disabled={state.gold<offer.price}
            onClick={()=>{onAction({type:"shop",choice:"buy",card:offer.id});setBuying(null);}}>
            {state.gold<offer.price?"還差 "+(offer.price-state.gold)+" 文":"購買 · "+offer.price+" 文"}
          </button>
        </div>
      </div>}
    </TrialOverlay>:null}
    {!shop.supplies?<div className="trial-shop-actions">
      <button type="button" className="trial-btn" disabled={shop.removed||state.gold<shop.removePrice||state.deck.length<=1}
        onClick={()=>{setPicked(null);setRemoving(true);}}>{shop.removed?"已使用刪牌服務":"刪除一張牌 · "+shop.removePrice+" 文"}</button>
      <button type="button" className="trial-btn secondary" onClick={()=>onAction({type:"shop",choice:"leave"})}>離開商店</button>
    </div>:null}
    {supply?.kind==="relic"&&selectedSupply?<TrialMerchantSupplyPreview key={supply.id} item={{kind:"relic",offer:selectedSupply as NonNullable<typeof shop.supplies>["relics"][number]}} gold={state.gold} owned={state.relics} cap={trialRelicCap(state)} slots={state.potions??[null,null,null]} db={db} onCancel={()=>setSupply(null)} onBuy={()=>{onAction({type:"shop",choice:"buyRelic",relic:supply.id});setSupply(null);}}/>:supply?.kind==="potion"&&selectedSupply?<TrialMerchantSupplyPreview key={supply.id} item={{kind:"potion",offer:selectedSupply as NonNullable<typeof shop.supplies>["potions"][number]}} gold={state.gold} owned={state.relics} cap={trialRelicCap(state)} slots={state.potions??[null,null,null]} db={db} onCancel={()=>setSupply(null)} onBuy={slot=>{onAction({type:"shop",choice:"buyPotion",potion:supply.id,slot});setSupply(null);}}/>:null}
    {removing?<TrialOverlay title="選擇要移除的牌" onClose={()=>setRemoving(false)}>
      <p>刪除後這張牌不再出現於本局。選好再確認。</p>
      <ul className="trial-pile-list">{state.deck.map(c=>{
        const d=cardDef(db,c);return <li key={c.uid}>
          <button type="button" className="trial-btn trial-remove-choice" aria-pressed={c.uid===picked}
            onClick={()=>setPicked(c.uid)}>{d.name}</button><span>{describeCard(d,db)}</span>
        </li>;
      })}</ul>
      <button type="button" className="trial-btn primary" disabled={!selected}
        onClick={()=>{if(selected){onAction({type:"shop",choice:"remove",uid:selected.uid});setRemoving(false);}}}>
        {selected?"確認移除 "+cardDef(db,selected).name+" · "+shop.removePrice+" 文":"先選一張牌"}
      </button>
    </TrialOverlay>:null}
  </TrialDecision>;
}
