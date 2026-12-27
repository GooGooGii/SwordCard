import { useState } from "react";
import { cardDef } from "../../core/cards";
import { expeditionCampHeal } from "../../core/trial/expeditionChallenge";
import { trialAct, type TrialAction, type TrialState } from "../../core/trial/run";
import type { ContentDb } from "../../core/types";
import { TrialDecision } from "./TrialShell";
import "./trial-camp-art.css";
import { TrialCard } from "./TrialBattle";
import "./trial-forge.css";

type CampAction=Extract<TrialAction,{type:"camp"}>;
export function TrialCamp({state,db,onAction}:{state:TrialState;db:ContentDb;onAction:(a:CampAction)=>void}){
  const [choosing,setChoosing]=useState(false),[uid,setUid]=useState<number|null>(null);
  // Identical copies only need one row. The chosen ID still names an exact instance.
  const options=state.deck.filter((c,i,deck)=>!c.upgraded&&db.cards[c.defId]?.upgrade&&
    deck.findIndex(x=>x.defId===c.defId&&!x.upgraded)===i);
  const selected=options.find(c=>c.uid===uid);
  const base=selected?cardDef(db,selected):null, upgraded=selected?cardDef(db,{...selected,upgraded:true}):null;
  const heal=Math.max(0,Math.min(expeditionCampHeal(state.challenge,trialAct(state)),state.maxHp-state.hp));
  if(!choosing)return <TrialDecision title="山道茶寮" subtitle="休息與精修，只能選一項。">
    <div className="trial-options trial-camp-choices">
      <button type="button" className="trial-btn" onClick={()=>onAction({type:"camp",choice:"rest"})}>
        <img className="trial-camp-badge" src="/assets/trial-v1/camp-rest.webp" alt=""/><b>休息</b><small>{heal?`恢復 ${heal} 點生命`:"生命已滿，不會回復"}</small>
      </button>
      <button type="button" className="trial-btn" disabled={!options.length} onClick={()=>{setChoosing(true);setUid(null);}}>
        <img className="trial-camp-badge" src="/assets/trial-v1/camp-forge.webp" alt=""/><b>精修一張牌</b><small>{options.length?"效果保留至本次遠征結束":"沒有可精修的牌"}</small>
      </button>
    </div>
  </TrialDecision>;
  return <TrialDecision title="茶寮精修">
    <section className="trial-forge" aria-label="精修選牌">
      <div className="trial-forge-list" aria-label="可精修卡牌">
        {options.map(c=><button key={c.uid} type="button" aria-pressed={uid===c.uid} onClick={()=>setUid(c.uid)}>
          <strong>{db.cards[c.defId]!.name}</strong><small>{state.deck.filter(x=>x.defId===c.defId&&!x.upgraded).length} 張未精修</small>
        </button>)}
      </div>
      <aside className="trial-forge-preview" aria-label="精修前後">
        <div className="trial-forge-before"><strong>目前</strong>{base?<TrialCard def={base} db={db} disabled onClick={()=>{}}/>:<p>先選一張牌查看差異。</p>}</div>
        <div className="trial-forge-after"><strong>精修後</strong>{upgraded?<TrialCard def={upgraded} db={db} disabled onClick={()=>{}}/>:null}</div>
        <div className="trial-forge-actions">
          <button type="button" onClick={()=>setChoosing(false)}>返回茶寮</button>
          <button type="button" disabled={!selected} onClick={()=>selected&&onAction({type:"camp",choice:"forge",uid:selected.uid})}>確認精修</button>
        </div>
      </aside>
    </section>
  </TrialDecision>;
}
