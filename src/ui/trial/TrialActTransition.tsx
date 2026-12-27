import {useState} from "react";
import {cardDef} from "../../core/cards";
import {describeActTransition,ACT_VIGOR_MAX_HP,type ActBoon,type TrialAction,type TrialState} from "../../core/trial/run";
import type {ContentDb} from "../../core/types";
import {TrialCard} from "./TrialBattle";
import {TrialDecision} from "./TrialShell";
import "./trial-act-two.css";

type Action=Extract<TrialAction,{type:"act"}>;
export function TrialActTransition({state,db,onAction,nextAct=2}:{state:TrialState;db:ContentDb;onAction:(a:Action)=>void;nextAct?:2|3}){
 const view=describeActTransition(state,db);
 const nextLabel=nextAct===3?"第三幕":"第二幕";
 const entranceTitle=nextAct===3?"第二幕通過・蝕月觀星台":"第一幕通過・黑水鎮";
 const [boon,setBoon]=useState<ActBoon|null>(null),[uid,setUid]=useState<number|null>(null);
 const selected=view.boons.find(x=>x.boon===boon),candidate=state.deck.find(c=>c.uid===uid&&selected?.uids.includes(c.uid));
 const cards=state.deck.filter((c,i,all)=>selected?.uids.includes(c.uid)&&all.findIndex(x=>x.defId===c.defId&&x.upgraded===c.upgraded&&selected.uids.includes(x.uid))===i);
 const choose=(next:ActBoon|null)=>{setBoon(next);setUid(null);};
 const confirm=()=>{if(boon==="vigor")onAction({type:"act",boon});else if(boon&&candidate)onAction({type:"act",boon,uid:candidate.uid});};
 const heal=`跨幕回復 ${view.heal}：${state.hp} → ${view.hpAfterHeal}/${view.maxHp} 生命。`;
 if(boon==="forge"||boon==="purge")return <TrialDecision title={boon==="forge"?"淬鋒・免費精修":"洗心・免費移除"} subtitle={heal+" 確認前不會改變牌組。"}>
  <div className="trial-act-transition" data-next-act={nextAct} data-card-choice="true">
    <section className="trial-act-card-picker" aria-label={boon==="forge"?"挑選精修卡牌":"挑選移除卡牌"}>
      <div className="trial-act-card-list">{cards.map(c=><button type="button" key={c.uid} data-boon-card={c.uid} aria-pressed={uid===c.uid} onClick={()=>setUid(c.uid)}>{cardDef(db,c).name}<small> ×{state.deck.filter(x=>x.defId===c.defId&&x.upgraded===c.upgraded).length}</small></button>)}</div>
      <div className="trial-act-card-preview">{candidate?<><div><small>{boon==="forge"?"目前":"將移除"}</small><TrialCard def={cardDef(db,candidate)} db={db} disabled onClick={()=>{}}/></div>{boon==="forge"?<div><small>精修後</small><TrialCard def={cardDef(db,{...candidate,upgraded:true})} db={db} disabled onClick={()=>{}}/></div>:null}</>:<p>先選一張牌。</p>}</div>
    </section>
    <div className="trial-act-actions"><button type="button" className="trial-btn" onClick={()=>choose(null)}>返回選傳承</button><button type="button" className="trial-btn primary trial-act-enter" disabled={!candidate} onClick={confirm}>確認傳承，前往{nextLabel}</button></div>
  </div>
 </TrialDecision>;
 return <TrialDecision title={entranceTitle} subtitle={heal+" 牌組、銅錢、法寶與藥品全部保留。"}>
   <div className="trial-act-transition" data-next-act={nextAct}>
     <div className="trial-act-choices" aria-label="傳承選擇">{view.boons.map(b=><button type="button" className="trial-option" key={b.boon} data-boon={b.boon} disabled={b.disabled} aria-pressed={boon===b.boon} onClick={()=>choose(b.boon)}><strong>{b.label}</strong><small>{b.detail}</small></button>)}</div>
     {boon==="vigor"?<p className="trial-act-preview">{nextLabel}開場生命：{view.hpAfterHeal+ACT_VIGOR_MAX_HP}/{view.maxHp+ACT_VIGOR_MAX_HP}</p>:null}
     <button type="button" className="trial-btn primary trial-act-enter" disabled={boon!=="vigor"} onClick={confirm}>確認傳承，前往{nextLabel}</button>
   </div>
 </TrialDecision>;
}