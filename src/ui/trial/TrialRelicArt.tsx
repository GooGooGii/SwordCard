import { useEffect, useRef, useState } from "react";
import { TRIAL_RELIC, availableRelics, type TrialRelic, type TrialState, type TrialAction } from "../../core/trial/run";
import { TrialIcon } from "./TrialIcon";


export function TrialRelicArt({id, className = ""}:{id:TrialRelic;className?:string}) {
  const [failed,setFailed]=useState(false);
  useEffect(()=>setFailed(false),[id]);
  const fallback=id==="sword"||id==="edge"?"attack":id==="guard"?"block":id==="ink"?"event":"charge";
  return <div className={`trial-relic-art ${className}`} aria-hidden="true">
    {failed?<TrialIcon name={fallback}/>:<img src={`./assets/trial-v1/relics/${id}.webp`} alt="" draggable={false} onError={()=>setFailed(true)}/>}
  </div>;
}

const compactRelicHint:Partial<Record<TrialRelic,string>>={
 sword:"開戰：氣勢 +1",guard:"開戰：護體 +5",qi:"首回合：真氣 +1",edge:"開戰劍勢 +1；保留至多 3",ink:"開戰符勢 +1；保留至多 2",
 class_blade_charm:"開戰：劍勢 +1／護體 +3",class_martial_ring:"首次離開定心：抽 1 張",class_mechanist_core:"木",class_ink_case:"開戰：符勢 +2／全敵中毒 2",
 venom:"開戰：全敵中毒 3",spring:"每戰勝利：回復 5 生命",furnace:"每回合真氣 +1；開戰虛弱 2",purse:"每戰勝利：額外 8 文",
};
export function TrialRelicBar({relics,disabled=false,expanded=false,spent=[]}:{relics:readonly TrialRelic[];disabled?:boolean;expanded?:boolean;spent?:readonly string[]}) {
  const [open,setOpen]=useState<TrialRelic|null>(null);
  const [page,setPage]=useState(0);const pages=relics.length>3?Math.ceil(relics.length/2):1;const currentPage=Math.min(page,pages-1);const shown=pages>1?relics.slice(currentPage*2,currentPage*2+2):relics;
  const bar=useRef<HTMLElement|null>(null),scroll=useRef<HTMLDivElement|null>(null);
  useEffect(()=>{
    if(!open)return;
    const outside=(e:PointerEvent)=>{if(!bar.current?.contains(e.target as Node))setOpen(null);};
    const escape=(e:KeyboardEvent)=>{if(e.key==="Escape")setOpen(null);};
    document.addEventListener("pointerdown",outside);document.addEventListener("keydown",escape);
    return ()=>{document.removeEventListener("pointerdown",outside);document.removeEventListener("keydown",escape);};
  },[open]);
  useEffect(()=>{if(disabled||open&&!relics.includes(open))setOpen(null);},[disabled,relics,open]);
  if(!relics.length)return null;
  return <section className="trial-relic-bar trial-relic-art-bar" ref={bar} aria-label="法寶" data-variety={expanded||undefined}>
    {expanded?<div className="trial-relic-scroll" ref={scroll}>{relics.map(id=><button key={id} type="button" data-owned-relic={id} data-spent={spent.includes(id)||undefined} className="trial-owned-relic" aria-label={TRIAL_RELIC[id].name+(spent.includes(id)?"（本場已觸發）":"")} aria-expanded={open===id} disabled={disabled} onClick={()=>setOpen(open===id?null:id)}><TrialRelicArt id={id}/><span className="trial-relic-sr">{TRIAL_RELIC[id].name}</span></button>)}</div>:shown.map(id=><button key={id} type="button" data-owned-relic={id} className="trial-owned-relic" aria-label={TRIAL_RELIC[id].name} aria-expanded={open===id} disabled={disabled} onClick={()=>setOpen(open===id?null:id)}>
      <TrialRelicArt id={id}/><span className="trial-relic-sr">{TRIAL_RELIC[id].name}</span>
    </button>)}
    {expanded&&relics.length>4?<button type="button" className="trial-owned-relic trial-relic-more" aria-label="瀏覽更多法寶" disabled={disabled} onClick={()=>{setOpen(null);const r=scroll.current;if(r)r.scrollTo({left:r.scrollLeft+r.clientWidth>=r.scrollWidth-2?0:r.scrollLeft+88,behavior:"smooth"});}}><b>共{relics.length}›</b></button>:null}
    {!expanded&&pages>1?<button type="button" className="trial-owned-relic trial-relic-more" aria-label={`更多法寶，第 ${currentPage+1}/${pages} 頁，共 ${relics.length} 件`} disabled={disabled} onClick={()=>{setOpen(null);setPage((currentPage+1)%pages);}}><b>{currentPage===0?`+${relics.length-2}`:`${currentPage+1}/${pages}`}</b></button>:null}
    {open&&<button className="trial-relic-dismiss-layer" type="button" aria-label="關閉法寶資訊" tabIndex={-1} onClick={()=>setOpen(null)}/>}
    {open&&<div className="trial-relic-detail" role="status"><TrialRelicArt id={open}/><div><strong>{TRIAL_RELIC[open].name}</strong><p aria-label={TRIAL_RELIC[open].hint}>{compactRelicHint[open]??TRIAL_RELIC[open].hint}{spent.includes(open)?"（本場已觸發）":""}</p></div><button type="button" className="trial-relic-close" aria-label="關閉法寶說明" onClick={()=>setOpen(null)}>×</button></div>}
  </section>;
}
export function TrialRelicChoice({state,onAction}:{state:TrialState;onAction:(action:TrialAction)=>void}) {
  const options=availableRelics(state);
  const [selected,setSelected]=useState<TrialRelic|null>(null);
  const active=selected&&options.includes(selected)?selected:null;
  return <div className="trial-relic-discovery">
    <div className="trial-relic-pedestals" aria-label="法寶選項">
      {options.map(id=><button type="button" key={id} className="trial-relic-pedestal" data-relic={id} aria-pressed={active===id} onClick={()=>setSelected(id)}>
        <TrialRelicArt id={id}/><strong>{TRIAL_RELIC[id].name}</strong><small>{TRIAL_RELIC[id].hint}</small>
        {id==="edge"&&state.deck.some(c=>c.defId==="tr_split")?<em>已持有穿林雙斬</em>:id==="ink"&&state.deck.some(c=>c.defId==="tr_ash")?<em>已持有引毒爆</em>:null}
      </button>)}
    </div>
    <div className="trial-relic-discovery-actions">
      <button type="button" className="trial-btn" onClick={()=>onAction({type:"relicBack"})}>暫不挑選（返回）</button>
      <button type="button" className="trial-btn primary" disabled={!active} onClick={()=>{if(active)onAction({type:"relic",relic:active});}}>{active?`領取「${TRIAL_RELIC[active].name}」`:"先選擇一件法寶"}</button>
    </div>
  </div>;
}
