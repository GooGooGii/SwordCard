import {useState, type ReactNode} from "react";
import {cardDef} from "../../core/cards";
import {describeTrialCard as describeCard} from "./trialCardText";
import type {ContentDb} from "../../core/types";
import {TrialCard,TrialOverlay} from "./TrialBattle";
import "./trial-upgrade-inspector.css";

export function TrialUpgradeDetail({id,db,action,note}:{id:string;db:ContentDb;action?:(upgradedPreview:boolean)=>ReactNode;note:string}){
  const [up,setUp]=useState(false);
  const base=cardDef(db,id),upgrade=Boolean(base.upgrade),shown=cardDef(db,id,up&&upgrade);
  return <div className="trial-inspect-detail" data-preview={up&&upgrade?"upgraded":"base"}>
    <div className="trial-inspect-card"><TrialCard def={shown} db={db} disabled onClick={()=>{}}/></div>
    <div className="trial-inspect-body">
      {upgrade?<div role="group" aria-label="卡牌版本預覽" className="trial-inspect-toggle">
        <button type="button" className="trial-btn" aria-pressed={!up} onClick={()=>setUp(false)}>原版</button>
        <button type="button" className="trial-btn" aria-pressed={up} onClick={()=>setUp(true)}>精修後</button>
      </div>:null}
      <p className="trial-inspect-rules">{describeCard(shown,db)}</p>
      {up&&upgrade?<p className="trial-inspect-note">{note}{shown.cost!==base.cost?`・真氣 ${base.cost} → ${shown.cost}`:""}</p>:null}
      {action?.(up&&upgrade)}
    </div>
  </div>;
}

export function TrialRewardUpgradeInspector({ids,db,onClose}:{ids:readonly string[];db:ContentDb;onClose:()=>void}){
  const [picked,setPicked]=useState(ids[0]??"");
  if(!picked||!db.cards[picked])return null;
  return <TrialOverlay title="精修預覽" onClose={onClose}>
    <nav className="trial-inspect-picks" aria-label="選擇要比較的卡牌">{ids.map(id=><button type="button" key={id} aria-pressed={id===picked} className="trial-btn" onClick={()=>setPicked(id)}>{db.cards[id]?.name??id}</button>)}</nav>
    <TrialUpgradeDetail key={picked} id={picked} db={db} note="領取仍為原版；茶寮才能精修。"/>
  </TrialOverlay>;
}