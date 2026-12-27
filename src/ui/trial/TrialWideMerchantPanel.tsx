import type {TrialMerchantPanelProps,TrialMerchantCardOffer} from "./TrialMerchantPanel";
import {TrialCard} from "./TrialBattle";
import {TrialRelicArt} from "./TrialRelicArt";
import {TrialPotionArt} from "./TrialPotionBelt";
import {TRIAL_POTIONS,TRIAL_RELIC} from "../../core/trial/run";
import {TrialIcon} from "./TrialIcon";
import "./trial-wide-merchant-panel.css";

export interface TrialWideMerchantPanelProps extends TrialMerchantPanelProps {originalPrices?:Readonly<Record<string,number>>}
function Price({value,gold,sold,original}:{value:number;gold:number;sold:boolean;original?:number}){return <span className="trial-wm-price" data-short={!sold&&gold<value||undefined} data-sale={!sold&&original!==undefined&&original>value||undefined}>{sold?<span>售罄</span>:<><i aria-hidden="true"/>{original!==undefined&&original>value?<del>{original}</del>:null}<b>{value}</b><small>文</small></>}</span>}
/** Five class cards above, two neutral cards to the left of the supply shelves, retaining the actual original merchant arrangement. */
export function TrialWideMerchantPanel(p:TrialWideMerchantPanelProps){const {db,gold,cards,relics,potions,removed,removeDisabled,removePrice,originalPrices}=p;
 const slot=(item:TrialMerchantCardOffer)=>{const def=db.cards[item.id];if(!def)return null;const original=originalPrices?.[item.id];return <article key={item.id} className="trial-wm-card" data-card-id={item.id} data-sold={item.sold||undefined} aria-label={`${def.name} ${item.sold?"售罄":item.price+"文"}`}><div className="trial-wm-cardframe"><TrialCard db={db} def={def} disabled={item.sold} onClick={()=>p.onCard(item.id)}/>{!item.sold&&original!==undefined&&original>item.price?<span className="trial-wm-sale">特價</span>:null}</div><Price value={item.price} gold={gold} sold={item.sold} original={original}/></article>};
 return <section className="trial-wide-merchant-panel" aria-label="行商七牌攤位"><div className="trial-wm-mat">
 <div className="trial-wm-top" aria-label="流派卡牌">{cards.slice(0,5).map(slot)}</div>
 <div className="trial-wm-bottom"><button type="button" className="trial-wm-exit" onClick={p.onLeave}>離開商店</button><div className="trial-wm-neutral" aria-label="通用卡牌">{cards.slice(5).map(slot)}</div>
 <div className="trial-wm-shelves"><div className="trial-wm-stock" aria-label="行商法寶">{relics.map(o=><button type="button" key={o.id} className="trial-wm-item" data-relic-id={o.id} disabled={o.sold} aria-label={`${TRIAL_RELIC[o.id].name} ${o.sold?"售罄":o.price+"文"}`} onClick={()=>p.onRelic(o.id)}><TrialRelicArt id={o.id}/><span><strong>{TRIAL_RELIC[o.id].name}</strong><Price value={o.price} gold={gold} sold={o.sold}/></span></button>)}</div>
 <div className="trial-wm-stock" aria-label="行商藥品">{potions.map(o=><button type="button" key={o.id} className="trial-wm-item" data-potion-id={o.id} disabled={o.sold} aria-label={`${(db.potions?.[o.id]??TRIAL_POTIONS[o.id]).name} ${o.sold?"售罄":o.price+"文"}`} onClick={()=>p.onPotion(o.id)}><TrialPotionArt id={o.id}/><span><strong>{(db.potions?.[o.id]??TRIAL_POTIONS[o.id]).name}</strong><Price value={o.price} gold={gold} sold={o.sold}/></span></button>)}</div></div>
 <div className="trial-wm-service"><button className="trial-wm-remove" type="button" disabled={removed||removeDisabled} onClick={p.onRemove} aria-label={`刪牌服務 ${removePrice}文`}><TrialIcon name="cancel"/><strong>{removed?"已使用":"移除一張牌"}</strong><Price value={removePrice} gold={gold} sold={removed}/></button></div>
 </div></div></section>
}
