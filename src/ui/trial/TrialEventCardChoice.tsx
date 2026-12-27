import {useEffect,useRef,useState} from "react";
import type {CardInstance,ContentDb} from "../../core/types";
import type {ExpeditionEventChoiceView} from "../../core/trial/expeditionEventKit";
import {cardDef} from "../../core/cards";
import {TrialCard} from "./TrialBattle";
import "./trial-event-card-choice.css";
const LABEL={upgrade:"精修",transform:"轉化",copy:"拓印",remove:"移除"};
export function TrialEventCardChoice({choice,deck,db,onCancel,onConfirm}:{choice:ExpeditionEventChoiceView;deck:readonly CardInstance[];db:ContentDb;onCancel:()=>void;onConfirm:(uid:number)=>void}){
 const [selected,setSelected]=useState<number|null>(null),ref=useRef<HTMLDivElement>(null),committed=useRef(false);const sel=choice.selection;
 const options=deck.filter(c=>sel?.eligibleUids.includes(c.uid)),picked=options.find(c=>c.uid===selected),def=picked?cardDef(db,picked):undefined,after=def&&sel?.operation==="upgrade"?cardDef(db,def.id,true):undefined;
 const reset=()=>{const uid=selected;setSelected(null);requestAnimationFrame(()=>ref.current?.querySelector<HTMLElement>(`[data-uid="${uid}"] button`)?.focus());};
 useEffect(()=>{const prior=document.activeElement instanceof HTMLElement?document.activeElement:null;ref.current?.focus();return()=>prior?.focus();},[]);
 useEffect(()=>{const handle=(e:KeyboardEvent)=>{if(e.key==="Escape"){e.preventDefault();e.stopPropagation();if(selected!==null)reset();else onCancel();}if(e.key==="Tab"&&ref.current){const list=[...ref.current.querySelectorAll<HTMLElement>("button:not(:disabled)")].filter(el=>el.getBoundingClientRect().width>0&&!el.closest("[inert]"));if(!list.length)return;const first=list[0]!,last=list.at(-1)!;if(e.shiftKey&&(document.activeElement===first||document.activeElement===ref.current)){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}}};document.addEventListener("keydown",handle,true);return()=>document.removeEventListener("keydown",handle,true);},[onCancel,selected]);
 if(!sel)return null;
 const verb=LABEL[sel.operation];
 return <div className="trial-event-card-pick" role="presentation" onClick={e=>{if(e.target===e.currentTarget)onCancel();}}><div className="trial-event-card-dialog" role="dialog" aria-modal="true" aria-label={`選擇要${verb}的牌`} tabIndex={-1} ref={ref}>
  <header><h2>選擇要{verb}的一張牌</h2><p>{choice.label}・確認才結算</p></header>
  <div className="trial-event-card-body"><div className="trial-event-card-grid" aria-label="可選的牌組" role="group" inert={!!picked} style={picked?{visibility:"hidden"}:undefined}>{options.map(c=><div key={c.uid} className="trial-event-card-option" data-uid={c.uid}><TrialCard def={cardDef(db,c)} db={db} selected={c.uid===selected} onClick={()=>setSelected(c.uid)}/></div>)}</div>
   {def?<aside className="trial-event-card-preview" aria-label="確認預覽"><div className="trial-event-card-preview-content"><div className="trial-event-card-preview-faces"><div><TrialCard def={def} db={db} disabled onClick={()=>{}}/><small>{sel.operation==="copy"?"原牌":sel.operation==="upgrade"?"精修前":"選中"}</small></div>{after?<><span className="trial-event-arrow">→</span><div><TrialCard def={after} db={db} disabled onClick={()=>{}}/><small>精修後</small></div></>:sel.operation==="transform"?<><span className="trial-event-arrow">→</span><div><div className="trial-event-mystery">？</div><small>確認後揭曉</small></div></>:null}</div><div className="trial-event-card-explain"><strong>{verb}：{def.name}</strong><p>{sel.operation==="transform"?"新牌將在確認後揭曉；取消不改變結果。":sel.operation==="copy"?"保留原牌，新增相同牌（含精修）。":sel.operation==="remove"?"永久移除此牌。":"保留牌的唯一身份與位置。"}</p><p>{choice.label}</p><button type="button" className="trial-btn" onClick={reset}>重選牌</button></div></div></aside>:null}</div>
  <footer><span role="status">{options.length} 張可選</span><button type="button" className="trial-btn" onClick={onCancel}>取消</button><button type="button" className="trial-btn primary" disabled={!picked} onClick={()=>{if(!picked||committed.current)return;committed.current=true;onConfirm(picked.uid);}}>確認{verb}</button></footer>
 </div></div>;
}