import {useState,useEffect,useRef} from "react";
import type {ContentDb,PotionDef} from "../../core/types";
import {describeEffect} from "../../core/describe";
import "./trial-potions.css";
const ART:Record<string,string>={
  tr_potion_herb:"item_herb.jpg",tr_potion_guard:"item_salve.jpg",
  tr_potion_qi:"item_trialfruit.jpg",tr_potion_weak:"item_talisman.jpg",
  tr_potion_cleanse:"item_realgar.jpg",
};
export function trialPotionText(p:PotionDef,db:ContentDb){return p.effects.map(e=>describeEffect(e,db)).join("。")+"。";}
export function TrialPotionArt({id}:{id:string}){
  if(["fire","smoke","venom","might","focus","rupture","twin"].some(k=>id===`tr_potion_${k}`))return <img className="trial-potion-art" src={`/assets/trial-v1/potions/${id}.webp`} alt="" draggable={false}/>;
  return ART[id]?<img className="trial-potion-art" src={"/assets/cards/"+ART[id]} alt="" draggable={false}/>:<span aria-hidden="true" className="trial-potion-placeholder">◇</span>;
}
export function TrialPotionBelt({slots,db,disabled=false,onOpen,selected}:{slots:readonly(string|null)[];db:ContentDb;disabled?:boolean;selected?:number;onOpen?:(slot:number)=>void}){
  return <div className="trial-potion-belt" aria-label="藥品欄">
    {Array.from({length:3},(_,i)=>{
      const id=slots[i],p=id?db.potions?.[id]:undefined;
      return p&&id?<button key={i} type="button" className={"trial-potion-slot"+(selected===i?" selected":"")} data-potion-slot={i} aria-label={p.name+"，藥品 "+(i+1)} title={p.name+"："+trialPotionText(p,db)} disabled={disabled||!onOpen}
        onClick={()=>onOpen?.(i)}><TrialPotionArt id={id}/></button>:
      <span key={i} className="trial-potion-slot empty" data-potion-slot={i} aria-label={"空藥品欄 "+(i+1)} title="空藥品欄"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 3h6v5l3 3v8a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2v-8l3-3zM9 7h6M9 13h6" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/></svg></span>;
    })}
  </div>;
}
export function TrialPotionPreview({potion,db}:{potion:PotionDef;db:ContentDb}){
  return <div className="trial-potion-preview"><TrialPotionArt id={potion.id}/><div><strong>{potion.name}</strong><p>{trialPotionText(potion,db)}</p><small>一次使用，不花真氣</small></div></div>;
}
export function TrialPotionLoot({potion,slots,db,onTake,onSkip}:{potion:PotionDef;slots:readonly(string|null)[];db:ContentDb;onTake:(slot?:number)=>void;onSkip:()=>void}){
  const [open,setOpen]=useState(false);
  const dialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{if(open&&dialog.current&&!dialog.current.open)dialog.current.showModal();},[open]);
  const full=Array.from({length:3},(_,i)=>slots[i]).every(Boolean);
  return <div className="trial-potion-loot">
    <button type="button" className="trial-loot-row trial-potion-reward" onClick={()=>full?setOpen(true):onTake()}>
      <TrialPotionArt id={potion.id}/><span><b>拾取 {potion.name}</b><small>{trialPotionText(potion,db)}</small></span>
    </button>
    <button type="button" className="trial-btn trial-potion-skip" onClick={onSkip}>略過此藥品</button>
    {open&&full?<dialog ref={dialog} className="trial-pile-panel trial-potion-replace-dialog" aria-label="選擇替換藥品" onClose={()=>setOpen(false)}>
      <header><h2>藥品欄已滿</h2><button type="button" autoFocus className="trial-btn" onClick={()=>dialog.current?.close()}>取消</button></header>
      <div className="trial-pile-scroll trial-potion-replace">
        <TrialPotionPreview potion={potion} db={db}/>
        <p>選一件藥品替換，或略過新獎勵。</p>
        <div>{slots.map((id,i)=>id?<button type="button" key={i} className="trial-btn" onClick={()=>onTake(i)}>替換 {db.potions?.[id]?.name??id}</button>:null)}</div>
        <button type="button" className="trial-btn" onClick={onSkip}>略過此藥品</button>
      </div>
    </dialog>:null}
  </div>;
}
