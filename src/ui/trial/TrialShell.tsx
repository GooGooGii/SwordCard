import type { ReactNode } from "react";

export function TrialShell({children,onExit,meta,shrine=false,battleScreen=false,merchant=false,camp=false,header,reducedMotion=false,arenaAct}:{
  children:ReactNode;onExit:()=>void;meta?:ReactNode;shrine?:boolean;battleScreen?:boolean;merchant?:boolean;camp?:boolean;header?:ReactNode;reducedMotion?:boolean;arenaAct?:number;
}) {
  return <main className={"trial"+(shrine?" shrine":"")+(battleScreen?" trial-battle-screen":"")+(merchant?" trial-merchant-screen":"")+(camp?" trial-camp-screen":"")+(reducedMotion?" trial-motion-reduced":"")} aria-label="十里坡試煉" data-expedition-act={arenaAct}>
    {!battleScreen?(header??<header className="trial-head">
      <div className="trial-kicker">劍牌　/　十里坡試煉</div>
      {meta?<div className="trial-hud">{meta}</div>:null}
      <button type="button" className="trial-btn" onClick={onExit}>返回主選單</button>
    </header>):null}
    {children}
  </main>;
}

export function TrialEntry({onStart,seed,setSeed,mode,setMode,resume,expeditionSetup,long=false,onLong,onClass,onPool}:{
  onStart:(build:"blade"|"talisman")=>void;seed:string;setSeed:(seed:string)=>void;
  mode:"short"|"expedition";setMode:(mode:"short"|"expedition")=>void;long?:boolean;onLong?:()=>void;onClass?:()=>void;onPool?:()=>void;resume?:ReactNode; expeditionSetup?:{build:"blade"|"talisman";select:(build:"blade"|"talisman")=>void;tiers:ReactNode;begin:()=>void};
}) {
  const setup=mode==="expedition"?expeditionSetup:undefined;
  return <section className={"trial-view"+(setup?" trial-expedition-entry":"")} data-resumable={!!resume||undefined} aria-label="試煉開局">
    <h1>十里坡試煉</h1>
    {resume}
    <div className="trial-mode-picker" aria-label="試煉長度">
      <button type="button" className="trial-btn" aria-pressed={mode==="short"} onClick={()=>setMode("short")}>七戰短局</button>
      <button type="button" className="trial-btn" aria-pressed={mode==="expedition"&&!long} onClick={()=>setMode("expedition")}>十一層遠征</button>
      {onClass?<button type="button" className="trial-btn trial-class-entry-btn" onClick={onClass}>角色遠征</button>:null}
      {onPool?<button type="button" className="trial-btn trial-class-entry-btn trial-pool-entry-btn" onClick={onPool}>流派遠征</button>:null}
      {onLong?<button type="button" className="trial-btn" aria-pressed={mode==="expedition"&&long} onClick={onLong}>雙章長征</button>:null}
    </div>
    <p className="trial-sub">{mode==="expedition"?(long?"十里坡 → 黑水鎮，22 層、跨幕保留構築。":"從地圖選路，提前規劃茶寮、精英或行商。"):"選一副起始牌，立刻開打。"}生命和牌組跨戰鬥延續，原劇情存檔不受影響。</p>
    <div className="trial-options">
      <button type="button" className="trial-option" data-kind="blade" aria-pressed={setup?setup.build==="blade":undefined} onClick={()=>setup?setup.select("blade"):onStart("blade")}>
        <strong>快劍</strong><small>主打攻擊與過牌。盡快收掉威脅，別拖進持久戰。</small>
      </button>
      <button type="button" className="trial-option" data-kind="talisman" aria-pressed={setup?setup.build==="talisman":undefined} onClick={()=>setup?setup.select("talisman"):onStart("talisman")}>
        <strong>符法</strong><small>用符術鋪陳，靠護體換取時間，再反打。</small>
      </button>
    </div>
    {setup?.tiers}
    <div className="trial-entry-foot"><label className="trial-seed-label">種子 <input className="trial-seed" inputMode="numeric" pattern="[0-9]*" maxLength={10} value={seed} onChange={e=>setSeed(e.target.value.replace(/\D/g,""))} placeholder="留空隨機" /></label>{setup?<button type="button" className="trial-btn primary trial-start-btn" onClick={setup.begin}>開始試煉</button>:null}</div>
  </section>;
}

export function TrialDecision({title,subtitle,children,variant}:{
  title:string;subtitle?:string;children:ReactNode;variant?:"reward"|"route"|"loot"|"shop"|"event"|"defeat";
}) {
  return <section className={"trial-view"+(variant?" trial-"+variant+"-view":"")}>
    <h2>{title}</h2>
    {subtitle?<p className="trial-sub">{subtitle}</p>:null}
    {children}
  </section>;
}
