import {useEffect,useState} from "react";
import type {MechanistBattle,ConstructKind,ConstructSlot} from "../../core/types";
import {CONSTRUCT_NAMES} from "../../core/battle/constructs";
import "./trial-construct-rack.css";
const art="/assets/trial-v1/constructs/";
const value=(c:ConstructSlot,tune:number)=>c.kind==="wood"?`${2+tune}`:c.kind==="lantern"?`${2+tune}`:`${c.ticks}/2`;
const info=(kind:ConstructKind,tune:number)=>kind==="wood"?{passive:`回合末護體 ${2+tune}`,release:`引動護體 ${6+tune}`} :kind==="lantern"?{passive:`回合末前敵傷 ${2+tune}`,release:`引動前敵傷 ${5+tune}`}:{passive:"每兩回合開始抽1張牌",release:"引動：真氣+1，抽1張"};
export function TrialConstructRack({state,disabled=false,preview=false}:{state:MechanistBattle;disabled?:boolean;preview?:boolean}){
 const [selected,setSelected]=useState<number|null>(null);const c=state.slots.find(x=>x.uid===selected),index=c?state.slots.indexOf(c):-1;
 useEffect(()=>{if(selected!==null&&!c)setSelected(null);},[selected,c]);
 const detail=c?info(c.kind,state.tune):null;
 return <div className="trial-construct-rack" aria-label="機關陣" data-preview={preview&&state.slots.length>=state.capacity||undefined}>
  <div className="trial-construct-caption"><span>機關 {state.slots.length}/{state.capacity}</span>{state.tune>0?<span>機巧 {state.tune}</span>:null}</div>
  <div className="trial-construct-slots" role="group" aria-label="由左至右，最左先引動">
   {Array.from({length:state.capacity},(_,i)=>{const c=state.slots[i];return c?<button type="button" key={c.uid} className="trial-construct-slot" data-construct={c.kind} data-next={i===0||undefined} aria-label={`${CONSTRUCT_NAMES[c.kind]}，${i===0?"下一引動":`第${i+1}格`}`} aria-pressed={c.uid===selected} disabled={disabled} onClick={()=>setSelected(old=>old===c.uid?null:c.uid)}><img alt="" draggable={false} src={`${art}${c.kind}.webp`}/><span className="trial-construct-value">{value(c,state.tune)}</span>{i===0?<span className="trial-construct-next" aria-hidden="true">Ⅰ</span>:null}</button>:<span key={`slot-${i}`} className="trial-construct-slot empty" aria-label={`空機關槽 ${i+1}`}><span>＋</span></span>;})}
  </div>
  {c&&detail&&!disabled?<div role="status" className="trial-construct-detail"><strong>{CONSTRUCT_NAMES[c.kind]}<small>{index===0?"下一引動":`第${index+1}格`}</small></strong><span>{detail.passive}</span><span>{detail.release}</span><button onClick={()=>setSelected(null)} aria-label="關閉機關說明">×</button></div>:null}
 </div>;
}