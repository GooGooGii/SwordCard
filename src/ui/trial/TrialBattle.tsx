import {varietyEnemyAct} from "../../core/trial/expeditionEncounterVariety";
import {TrialEnemyRule,enemyRuleHelp,enemyRuleLabel} from "./TrialEnemyRule";
import {TrialStanceBadge} from "./TrialStanceBadge";
import {incomingStanceMultiplier} from "../../core/battle/stances";
import { TrialRelicBar } from "./TrialRelicArt";
import { TrialPowerBar } from "./TrialPowerBar";
import {TrialConstructRack} from "./TrialConstructRack";
import { lazy, Suspense, useEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from "react";
import { canUsePotion, computeDamage, effectiveCard } from "../../core/battle";
import { describeIntent, STATUS_NAME } from "../../core/describe";
import { buildEnemyIntentOverview } from "../../core/battle/intentOverview";
import { trialCanPlay as canPlay, type TrialRelic, type TrialRoute } from "../../core/trial/run";
import type { BattleState, CardDef, CardInstance, ContentDb, EnemyState, Ref, StatusBag } from "../../core/types";
import { layoutTrialHand } from "./trialHand";
import { dragDirection, trialDrop, type DragDirection, type Point } from "./trialGesture";
import { TrialRouteMap } from "./TrialRouteMap";
import { TrialIcon, type TrialIconName } from "./TrialIcon";
import { TrialPotionBelt,TrialPotionPreview } from "./TrialPotionBelt";
import { TrialPerformance } from "./TrialPerformance";
import { TrialMotionActor } from "./TrialMotionActor";
import type { TrialFrame } from "./trialPlayback";
import { describeTrialCard as describeCard,compactTrialV2Card } from "./trialCardText";
import {compactV4Card,handChoiceLabel} from "./trialV4CardText";
import {TrialHandChoice} from "./TrialHandChoice";
import {eligibleHandChoices} from "../../core/battle/handChoice";
import { TRIAL_COMBOS, trialComboPreview } from "./trialCombo";

const TrialDeckGallery=lazy(()=>import("./TrialDeckGallery").then(m=>({default:m.TrialDeckGallery})));
const ART = "/assets/trial-v1/";
const ART_TYPE: Record<CardDef["type"], string> = {
  attack:"attack", spell:"spell", skill:"skill", item:"skill", combo:"attack", power:"skill",
};
const CARD_KIND:Record<string,string>={attack:"攻擊",spell:"符術",guard:"防禦",skill:"身法",status:"狀態"};
export function TrialCard({def,db,onClick,selected=false,disabled=false,numbers,allowSelectUnplayable=false}:{
  def:CardDef; db:ContentDb; onClick:()=>void; selected?:boolean;disabled?:boolean;
  numbers?:{damage:number|null;block:number|null};allowSelectUnplayable?:boolean;
}) {
  const cover=def.unplayable?"status":def.effects.some(e=>e.kind==="block") && def.type==="skill" ? "guard" : ART_TYPE[def.type];
  const fullRules=describeCard(def,db,numbers);
  const genericRules=fullRules
    .replace(/對所有敵人造成 (\d+) 點傷害/g,"全體傷害 $1")
    .replace(/造成 (\d+) 點傷害 (\d+) 次/g,"傷害 $1 ×$2")
    .replace(/造成 (\d+) 點傷害/g,"傷害 $1")
    .replace(/獲得 (\d+) 點護體/g,"護體 $1")
    .replace(/獲得 (\d+) 點真氣/g,"真氣 +$1")
    .replace(/使目標(?=(?:中毒|弱化|虛弱|破綻|封印) )/g,"")
    .replace(/回復 (\d+) 點生命/g,"回復 $1 生命")
    .replace(/（每層劍勢 \+(\d+)，用完清空）/g,"。耗盡劍勢，每層每擊+$1")
    .replace(/（每層符勢 \+(\d+)，用完清空）/g,"。耗符勢+$1/層")
    .replace(/獲得 (\d+) 層(劍勢|符勢)/g,"$2 +$1")
    .replace(/引爆目標的中毒，造成「中毒層數 ×(\d+)」點傷害/g,"耗毒層×$1")
    .replace("解除自己的弱化、破綻、中毒與定身、封印、昏睡、混亂，並移除手上的狀態牌","淨化、除手中狀態牌");
  const rules=/^tr_(?:v[4567]|xp)_/.test(def.id)?compactV4Card(def,db,numbers):compactTrialV2Card(def,numbers)??genericRules;
  const lines=rules.includes("\n")?rules.split("\n"):(rules.match(/[^。]+。?/g)??[]);
  return <button type="button" className="trial-card trial-card-v2" data-selected={selected} data-card-type={cover} data-class-card={def.id.startsWith("tr_class_b_")||/^tr_(?:v[4567]|xp)_b_/.test(def.id)?"blade":def.id.startsWith("tr_class_t_")||/^tr_(?:v[4567]|xp)_t_/.test(def.id)?"talisman":(def.id.startsWith("tr_v6_m_")||def.id.startsWith("tr_xp_m_"))?"mechanist":(def.id.startsWith("tr_v7_a_")||def.id.startsWith("tr_xp_a_"))?"martial":/^tr_(?:v[4567]|xp)_n_/.test(def.id)?"neutral":undefined} data-rarity={def.rarity} data-upgraded={def.name.endsWith("＋")||undefined}
    data-v4={/^tr_(?:v[4567]|xp)_/.test(def.id)||undefined} data-v4-long={/^tr_(?:v[4567]|xp)_/.test(def.id)&&(rules.length>=32||(/^tr_(?:v[567]|xp)_/.test(def.id)&&lines.length>=4)||def.id==="tr_v4_t_marrow"||def.effects.some(e=>e.kind==="if"&&e.then.length>1&&!!e.else?.length)||def.retain&&def.effects.some(e=>e.kind==="recall"))||undefined} data-dense={def.id==="tr_reap"||rules.length>=19||lines.length>=3||undefined} title={fullRules!==rules?fullRules:undefined} aria-description={fullRules!==rules?fullRules:undefined}
    aria-pressed={selected||undefined} onClick={onClick} disabled={disabled||(!allowSelectUnplayable&&def.unplayable)}>
    <strong className="trial-card-name">{def.name}</strong>
    <span className="trial-seal" aria-label={def.unplayable?"不能打出":"真氣 "+def.cost}>{def.unplayable?"×":def.cost}</span>
    <span className="trial-card-window">
      <img className="trial-card-art" alt="" draggable={false} src={def.art?.startsWith(ART)?def.art:ART+"card-"+cover+".webp"}/>
    </span>
    <span className="trial-card-kind">{def.type==="power"?"心法":CARD_KIND[cover]}</span>
    <span className="trial-card-text">{lines.map((line,n)=>
      <span className="trial-rule-line" key={n}>{line.split(/(\d+)/g).map((x,i)=>/^\d+$/.test(x)?<b key={i}>{x}</b>:x)}</span>)}</span>
  </button>;
}
export function trialSprite(id:string){
  if(id.startsWith("expedition_x_"))return "x-"+id.slice("expedition_x_".length);
  if(id.startsWith("expedition_a3_")){const suffix=id.slice("expedition_a3_".length).replace(/_boss$/,"" ).replaceAll("_","-");const aliases:Record<string,string>={"sun-warden":"sun","moon-warden":"moon","ash-sentinel":"sentinel","ink-fiend":"scroll","eclipse-moth":"moth","ember-familiar":"ember","eclipse-ritualist":"ritualist","censer-warden":"censer","sky-monolith":"monolith"};return "a3-"+(aliases[suffix]??suffix);}
  const act2:Record<string,string>={expedition_a2_ghoul:"a2-ghoul",expedition_a2_owl:"a2-owl",expedition_a2_shaman:"a2-shaman",expedition_a2_wisp:"a2-wisp",expedition_a2_iron_corpse:"a2-iron-corpse",expedition_a2_red_oni:"a2-red-oni",expedition_a2_ghost_general_boss:"a2-ghost-general"};
  if(act2[id])return act2[id]!;
  if(id==="expedition_venom_apothecary")return "venom";
  if(id==="expedition_crimson_duelist")return "crimson";
  if(id==="expedition_crimson_marshal")return "marshal";
  if(id==="expedition_mask_kiln")return "kiln";
  if(id==="expedition_idol_boss")return "stone-king";
  return /idol|bronze|guardian_final|boss/i.test(id) ? "idol" : /mask|duel|sword|elite/i.test(id) ? "mask" : "sprout";
}

type Overlay = "draw"|"discard"|"deck"|"map";
type Gesture = { uid:number; pointer:number; start:Point; phase:DragDirection; element:HTMLElement };
type Aim = { uid:number; start:Point; now:Point; foe:number|null; arena:boolean };
const TITLES: Record<Overlay,string>={draw:"抽牌堆",discard:"棄牌堆",deck:"目前牌組",map:"試煉路線"};
const STATUS_KEYS=["strength","weak","vulnerable","poison","stun","sleep","seal","confuse"] as const;
const STATUS_ICON=["◆","↓","裂","毒","定","眠","封","亂"] as const;
function UnitBar({name,hp,maxHp,block,status,enemy=false,counter=0,execute,variety,ruleForecast}:{
  name:string;hp:number;maxHp:number;block:number;status:StatusBag;enemy?:boolean;counter?:number;variety?:EnemyState["variety"];ruleForecast?:boolean;execute?:{below:number;state:"lethal"|"immune"|"fallback";damage:number};
}) {
  return <div className={"trial-unitbar"+(enemy?" enemy":"")}>
    <div className="trial-health" role="progressbar" aria-label={name+"生命"} aria-valuemin={0} aria-valuemax={maxHp} aria-valuenow={hp}>
      <i style={{width:Math.max(0,Math.min(100,hp/Math.max(1,maxHp)*100))+"%"}}/>
      {block>0?<span className="trial-block" aria-label={block+" 點護體"}>⛨ {block}</span>:null}
      {execute&&execute.state!=="immune"?<span className="trial-execute-threshold" style={{left:execute.below+"%"}} aria-hidden="true"/>:null}
      <b>{hp}/{maxHp}</b>
    </div>
    {execute?<span className="trial-execute-tag" data-execute={execute.state} aria-label={execute.state==="lethal"?"符合斬殺門檻":execute.state==="immune"?"首領免疫斬殺，傷害 "+execute.damage:"未達斬殺門檻，傷害 "+execute.damage}>{execute.state==="lethal"?"斬殺":execute.state==="immune"?"免疫斬殺 · 傷 "+execute.damage:"傷害 "+execute.damage}</span>:null}
    <div className="trial-unit-meta" data-counter={counter>0||undefined} data-many={STATUS_KEYS.filter(k=>Boolean(status[k])).length+(counter>0?1:0)+(variety?2:0)>3||undefined}>
    <span className="trial-unit-name">{name}</span>
    <div className="trial-statuses">{variety?<TrialEnemyRule value={variety} forecast={ruleForecast}/>:null}{counter>0?<span className="trial-status counter" aria-label={"本回合每次受擊反擊 "+counter} title={"本回合每次受擊（含格擋）反擊 "+counter}>反 {counter}</span>:null}
      {STATUS_KEYS.map((k,i)=>{
        const n=status[k]??0;if(!n)return null;
        const label=STATUS_NAME[k]+" "+n;
        return <span key={k} className={"trial-status "+k} title={label} aria-label={label}><span aria-hidden="true">{STATUS_ICON[i]}</span> {n}</span>;
      })}
    </div>
    </div>
  </div>;
}
export function TrialOverlay({title,onClose,children,gallery=false}:{title:string;onClose:()=>void;children:ReactNode;gallery?:boolean}) {
  const ref=useRef<HTMLDialogElement>(null);
  useEffect(()=>{const d=ref.current;if(d&&!d.open)d.showModal();},[]);
  return <dialog ref={ref} className={"trial-pile-panel"+(gallery?" trial-gallery-panel":"")} aria-label={title} onClose={onClose}>
    {gallery?null:<header><h2>{title}</h2><button type="button" className="trial-btn" autoFocus onClick={()=>ref.current?.close()}>關閉</button></header>}
    <div className="trial-pile-scroll" tabIndex={0}>{children}</div>
  </dialog>;
}

export function TrialTopBand({hp,maxHp,floor,total=7,gold,deckCount,onMap,onDeck,onExit,disabled=false,combatStatus,potionBelt,challenge,heroName="李逍遙"}:{
  hp:number;maxHp:number;floor:number;total?:number;gold:number;deckCount:number;onMap:()=>void;onDeck:()=>void;onExit:()=>void;disabled?:boolean;
  combatStatus?:ReactNode;potionBelt?:ReactNode;challenge?:number;heroName?:string;
}) {
  return <header className="trial-combat-head">
    <div className="trial-combat-values"><strong>{heroName}</strong><span className="trial-hud-life">♥ {hp}/{maxHp}</span><span className="trial-hud-gold">◈ {gold}</span><span className="trial-floor">{floor?"第 "+floor+" / "+total+(total===7?" 戰":" 層"):"遠征入口"}</span>{challenge?<span className="trial-tier-tag" aria-label={"挑戰 "+challenge}>挑{challenge}</span>:null}{combatStatus}</div>
    {potionBelt}
    <nav aria-label="試煉工具">
      <button type="button" className="trial-tool" aria-label="試煉路線" disabled={disabled} onClick={onMap}><span aria-hidden="true">⌘</span><small>路線</small></button>
      <button type="button" className="trial-tool" aria-label={"目前牌組 "+deckCount+" 張"} disabled={disabled} onClick={onDeck}><span aria-hidden="true">▤</span><small>{deckCount}</small></button>
      <button type="button" className="trial-tool" aria-label="試煉選單" disabled={disabled} onClick={onExit}><span aria-hidden="true">⚙</span><small>選單</small></button>
    </nav>
  </header>;
}

export function TrialBattle({battle,frame,frameIndex,playedCard,db,floor,total,gold,deck,path,relics,onExit,onPlay,onEnd,note,mapView,showPerformance=false,showPotions=false,showPowers=false,onPotion,challenge,heroName="李逍遙",heroSprite="hero"}:{
  battle:BattleState;frame?:TrialFrame;frameIndex:number;playedCard?:CardDef;db:ContentDb;floor:number;total?:number;gold:number;deck:readonly CardInstance[];path:readonly TrialRoute[];relics:readonly TrialRelic[];
  mapView?:ReactNode;showPerformance?:boolean;showPotions?:boolean;showPowers?:boolean;challenge?:number;heroName?:string;heroSprite?:string;onPotion?:(slot:number,target:number|null)=>void;
  onExit:()=>void;onPlay:(uid:number,target:number|null,pickUid?:number)=>void;onEnd:()=>void;note:string;
}) {
  const [selected,setSelected]=useState<number|null>(null);
  const [handChoice,setHandChoice]=useState<{uid:number;target:number|null}|null>(null);
  const choiceSource=handChoice?battle.hand.find(c=>c.uid===handChoice.uid):undefined;
  const choiceOptions=handChoice?eligibleHandChoices(db,battle,handChoice.uid):[];
  const choiceRef=useRef(false);
  const [overlay,setOverlay]=useState<Overlay|null>(null);
  const [inspectedEnemy,setInspectedEnemy]=useState<number|null>(null);
  const [potionSlot,setPotionSlot]=useState<number|null>(null);
  const [potionTargeting,setPotionTargeting]=useState(false);
  const cancelPotion=()=>{setPotionSlot(null);setPotionTargeting(false);};
  const gesture=useRef<Gesture|null>(null);
  const stageRegion=useRef<HTMLDivElement>(null);
  const ignoreClick=useRef(false);
  const [aim,setAim]=useState<Aim|null>(null);
  const turnBusy=!!frame;
  const cue=frame?.cue;
  const potionId=potionSlot===null?null:battle.potions?.[potionSlot];
  const chosenPotion=potionId?db.potions?.[potionId]:undefined;
  const handWindow=useRef<HTMLDivElement>(null);
  const [handBox,setHandBox]=useState({w:505,h:390});
  const selectedCard=battle.hand.find(c=>c.uid===(aim?.uid??selected));
  const hero=battle.party[0]!;
  const actions=buildEnemyIntentOverview(battle,db.enemies);
  const aimed=!!selectedCard;
  const inspected=inspectedEnemy===null?undefined:battle.enemies[inspectedEnemy];
  const abortGesture=()=>{
    const g=gesture.current;
    gesture.current=null;
    if(g?.phase==="aim")ignoreClick.current=true;
    if(g?.element.hasPointerCapture(g.pointer))g.element.releasePointerCapture(g.pointer);
    setAim(null);
  };
  const requestPlay=(uid:number,target:number|null)=>{if(handChoice||turnBusy||overlay||potionSlot!==null||canPlay(db,battle,uid,target))return;const options=eligibleHandChoices(db,battle,uid);if(options.length){choiceRef.current=false;setHandChoice({uid,target});}else onPlay(uid,target);};
  const openOverlay=(value:Overlay)=>{if(handChoice||potionSlot!==null||turnBusy)return;abortGesture();setSelected(null);setOverlay(value);};
  const hovered=(x:number,y:number)=>{
    const hit=document.elementFromPoint(x,y)?.closest<HTMLElement>(".trial-foe[data-enemy]");
    const n=hit?.dataset.enemy;
    const r=stageRegion.current?.getBoundingClientRect();
    return {foe:n===undefined?null:Number(n),arena:!!r&&x>=r.left&&x<=r.right&&y>=r.top&&y<=r.bottom};
  };
  const startGesture=(e:PointerEvent<HTMLDivElement>,uid:number,disabled:boolean)=>{
    if(disabled||handChoice||overlay||potionSlot!==null||turnBusy||!e.isPrimary||e.button!==0)return;
    ignoreClick.current=false;
    const element=e.target instanceof Element?e.target.closest<HTMLButtonElement>("button")??e.currentTarget:e.currentTarget;
    gesture.current={uid,pointer:e.pointerId,start:{x:e.clientX,y:e.clientY},phase:"pending",element};
    element.setPointerCapture(e.pointerId);
  };
  const moveGesture=(e:PointerEvent<HTMLDivElement>)=>{
    const g=gesture.current;if(!g||g.pointer!==e.pointerId)return;
    const now={x:e.clientX,y:e.clientY};
    if(g.phase==="pending")g.phase=dragDirection(g.start,now,fan.scroll);
    if(g.phase==="scroll"){ignoreClick.current=true;abortGesture();return;}
    if(g.phase==="aim"){setSelected(null);setAim({uid:g.uid,start:g.start,now,...hovered(now.x,now.y)});}
  };
  const endGesture=(e:PointerEvent<HTMLDivElement>)=>{
    const g=gesture.current;if(!g||g.pointer!==e.pointerId)return;
    if(g.phase==="aim"){
      ignoreClick.current=true;
      const c=battle.hand.find(item=>item.uid===g.uid), hit=hovered(e.clientX,e.clientY);
      if(c&&!overlay&&potionSlot===null&&!turnBusy){
        const target=effectiveCard(db,battle,c).target;
        const ref=target==="enemy"?hit.foe:target==="ally"?0:null;
        const resolved=trialDrop(target,hit.foe,hit.arena,!canPlay(db,battle,c.uid,ref));
        if(resolved.kind==="play")requestPlay(c.uid,resolved.target);
      }
    }
    abortGesture();
  };
  const endPlayerTurn=()=>{
    if(turnBusy||handChoice||overlay||potionSlot!==null)return;
    abortGesture();setSelected(null);onEnd();
  };
  useEffect(()=>{
    const el=handWindow.current;if(!el)return;
    const measure=()=>{if(el.clientWidth)setHandBox({w:el.clientWidth,h:window.innerHeight});};
    measure(); const observer=new ResizeObserver(measure);observer.observe(el);
    window.addEventListener("resize",measure);
    return ()=>{observer.disconnect();window.removeEventListener("resize",measure);};
  },[]);
  useEffect(()=>{
    if(selected!==null&&!battle.hand.some(c=>c.uid===selected))setSelected(null);
  },[battle.hand,selected]);
  const matches=(ref:Ref|undefined,side:Ref["side"],index:number)=>ref?.side===side&&ref.index===index;
  const marker=(side:Ref["side"],index:number)=>matches(cue?.at,side,index)&&cue?.text?
    <span className={"trial-impact "+cue.kind} data-impact-size={cue.lethal?"lethal":(cue.damageAmount??0)>=12?"heavy":undefined} key={"marker-"+frameIndex} role="status">
      {cue.text}{cue.detail?<small>{cue.detail}</small>:null}
    </span>:null;
  const fx=(side:Ref["side"],index:number)=>matches(cue?.at,side,index)?cue?.kind:matches(cue?.actor,side,index)?"act":undefined;
  const motion=(side:Ref["side"],index:number)=>matches(cue?.at,side,index)?cue?.motion:matches(cue?.attackActor,side,index)&&cue?.attackMotion?cue.attackMotion:matches(cue?.actor,side,index)?cue?.motion:undefined;
  const attackPhase=(side:Ref["side"],index:number)=>matches(cue?.attackActor,side,index)?cue?.attackPhase:matches(cue?.actor,side,index)&&cue?.attackPhase==="windup"?"windup":undefined;
  const contact=(side:Ref["side"],index:number)=>matches(cue?.at,side,index)&&cue&&["hit","blocked","guard"].includes(cue.kind)?
    <span className={"trial-contact "+cue.kind} data-strike={cue.attackPhase} key={"contact-"+frameIndex} aria-hidden="true">
      {cue.kind!=="hit"||cue.detail?<i/>:null}{cue.kind==="hit"?<b/>:null}
    </span>:null;
  const enemyTargets=battle.enemies.flatMap((e,i)=>e.dead?[]:[i]);
  const pile=overlay==="draw"?battle.draw:overlay==="discard"?battle.discard:deck;
  const fan=layoutTrialHand(battle.hand.length,handBox.w,(battle.v5||battle.v6||battle.v7)?Math.max(88,handBox.h*.23):Math.max(84,handBox.h*.277),!!(battle.v5||battle.v6||battle.v7));
  const occupied=enemyTargets.length;
  const arena=battle.enemies.some(e=>e.defId.startsWith("expedition_a3_")||varietyEnemyAct(e.defId)===3)?(battle.enemies.some(e=>e.defId.startsWith("expedition_a3_")&&db.enemies[e.defId]?.isBoss)?"act3-boss":"act3-sanctum"):battle.enemies.some(e=>e.defId==="expedition_a2_ghost_general_boss")?"act2-boss":battle.enemies.some(e=>e.defId.startsWith("expedition_a2_")||varietyEnemyAct(e.defId)===2)?"act2-city":battle.enemies.some(e=>e.defId==="expedition_idol_boss")?"stone":
    battle.enemies.some(e=>e.defId==="expedition_mask_kiln")?"kiln":undefined;
  const comboTags=TRIAL_COMBOS.flatMap(({key,name,payoff})=>{
    if(!db.cards[payoff]?.effects.some(e=>e.kind==="damage"&&e.per?.key===key))return [];
    const count=battle.stacks?.[key]??0;
    const held=battle.hand.filter(c=>effectiveCard(db,battle,c).effects.some(e=>(e.kind==="damage"||e.kind==="damage_all")&&e.per?.key===key));
    if(!count&&!held.length)return [];
    const payable=held.filter(c=>effectiveCard(db,battle,c).target==="enemy"?enemyTargets.some(i=>!canPlay(db,battle,c.uid,i)):!canPlay(db,battle,c.uid,null));
    const ready=!turnBusy&&count>0&&payable.length>0;
    return [<span className="trial-combo-status" key={key} data-ready={ready} title={ready?"可用："+payable.map(c=>effectiveCard(db,battle,c).name).join("、"):undefined}>{name} {count}{ready?"・可用":""}</span>];
  });
  return <section className="trial-battle" aria-label="試煉戰鬥" data-arena={arena} data-hero-sprite={heroSprite} data-aiming={!!aim} data-beat={cue?.kind} onPointerDownCapture={e=>{
    if(!e.isPrimary&&gesture.current){abortGesture();return;}
    ignoreClick.current=false;
  }} onClickCapture={e=>{
    if(ignoreClick.current&&e.detail>0){ignoreClick.current=false;e.preventDefault();e.stopPropagation();}
  }} onKeyDown={(e)=>{
    if(potionTargeting&&e.key==="Escape"){e.preventDefault();cancelPotion();return;}
    if(overlay||potionSlot!==null)return;
    if(e.key==="Escape"&&(selected!==null||gesture.current)){e.preventDefault();abortGesture();setSelected(null);}
    if(e.key!=="ArrowLeft"&&e.key!=="ArrowRight")return;
    const target=e.target;
    if(!(target instanceof HTMLElement)||!target.closest(".trial-hand"))return;
    const btns=Array.from(handWindow.current?.querySelectorAll<HTMLButtonElement>(".trial-card:not(:disabled)")??[]);
    const index=btns.indexOf(target as HTMLButtonElement);
    if(index>=0&&btns.length){e.preventDefault();btns[(index+(e.key==="ArrowRight"?1:-1)+btns.length)%btns.length]?.focus();}
  }}>
    <TrialTopBand heroName={heroName} challenge={challenge} hp={hero.hp} maxHp={hero.maxHp} floor={floor} total={total} gold={gold} deckCount={deck.length} disabled={turnBusy||!!handChoice||potionSlot!==null} potionBelt={showPotions?<TrialPotionBelt slots={battle.potions??[null,null,null]} db={db} selected={potionSlot??undefined} disabled={turnBusy||!!handChoice||!!overlay||(potionSlot!==null&&!potionTargeting)} onOpen={slot=>{if(!turnBusy&&!handChoice&&!overlay){abortGesture();setSelected(null);if(potionSlot===slot)cancelPotion();else{setPotionTargeting(false);setPotionSlot(slot);}}}}/>:undefined} onMap={()=>openOverlay("map")} onDeck={()=>openOverlay("deck")} onExit={onExit}
      combatStatus={comboTags.length?<span className="trial-combo-list" role="status">{comboTags}</span>:undefined}/>
    <TrialRelicBar relics={relics} expanded={!!battle.itemState} spent={battle.itemState?.spent} disabled={turnBusy||!!handChoice||!!overlay||potionSlot!==null}/>
    {battle.v7?<TrialStanceBadge state={battle.v7}/>:null}
    {battle.v6?<TrialConstructRack state={battle.v6} disabled={turnBusy||!!overlay||!!handChoice||potionSlot!==null} preview={!!selectedCard&&effectiveCard(db,battle,selectedCard).effects.some(e=>e.kind==="construct_deploy")}/>:null}
    {showPowers&&battle.powers?.some(p=>p.source==="card")?<div className="trial-v4-power-dock"><TrialPowerBar powers={battle.powers} db={db} disabled={turnBusy||!!handChoice||!!overlay||potionSlot!==null}/></div>:null}
    {cue?.kind==="hit"&&cue.at?.side==="party"?<span className="trial-hurt-rim" data-heavy={(cue.damageAmount??0)>=12||undefined} data-lethal={cue.lethal||undefined} key={"hurt-"+frameIndex} aria-hidden="true"/>:null}
    {showPerformance?<TrialPerformance/>:null}
    {potionTargeting?<div className="trial-potion-targeting" role="status"><span>{chosenPotion?.name}：點選敵人</span><button type="button" className="trial-potion-cancel" onClick={cancelPotion}>取消用藥</button></div>:null}
    {inspected?.variety&&!inspected.dead&&!turnBusy&&!overlay&&!aim&&!selectedCard&&!potionTargeting?<div className="trial-enemy-rule-help" role="status">{enemyRuleHelp(inspected.variety)}</div>:null}
    <div ref={stageRegion} className="trial-stage" data-foes={occupied}>
      <div className="trial-hero" data-stance={battle.v7?.stance}>
        {marker("party",0)}
        {contact("party",0)}
        <TrialMotionActor sprite={battle.v7&&battle.v7.stance!=="neutral"?"martial-"+battle.v7.stance:heroSprite} alt={heroName} fx={fx("party",0)} clip={motion("party",0)} attackPhase={attackPhase("party",0)} frame={frameIndex} duration={frame?.ms} phase={0}/>
        <UnitBar name={heroName} hp={hero.hp} maxHp={hero.maxHp} block={hero.block} status={hero.status} counter={hero.counter}/>
      </div>
      {battle.enemies.map((foe,i)=>{
        if(foe.dead)return null;
        const name=db.enemies[foe.defId]?.name??"敵人";
        const action=actions.find(row=>row.uid===foe.uid);
        const mov=db.enemies[foe.defId]?.moves.find(move=>move.id===foe.intent?.moveId);
        const warning=action?.state==="ready"?(mov?.id==="crimson_marshal_mark"?"下回連斬":(mov?.id==="exp_kiln_charge"||mov?.id==="exp_idol_p1_charge"||mov?.id==="crimson_duelist_read"||mov?.id==="crimson_marshal_sheathe")?"下回重擊":null):null;
        const hit=mov?.damage===undefined?undefined:computeDamage({base:mov.damage,attacker:foe.status,defender:mov?.intent==="debuff"&&mov.apply?.status==="vulnerable"?{...hero.status,vulnerable:Math.max(1,hero.status.vulnerable)}:hero.status,halved:foe.intent?.halved,stanceMultiplier:incomingStanceMultiplier(battle.v7?.stance)}).amount;
        const intention=action?.state==="cancelled"?"破勢取消":action?.state==="stun"?"定身跳過":action?.state==="sleep"?"昏睡跳過":action?.state==="seal"?"封印阻止":mov?(mov.intent==="attack"?"攻擊 ":"")+describeIntent(mov,hit):"";
        const graphic=trialSprite(foe.defId);
        const potionCanTarget=potionTargeting&&potionSlot!==null&&!turnBusy&&!canUsePotion(db,battle,potionSlot,i);
        const canTarget=potionCanTarget||(!turnBusy&&!!selectedCard&&effectiveCard(db,battle,selectedCard).target==="enemy"&&!canPlay(db,battle,selectedCard.uid,i));
        const executeEffect=canTarget&&selectedCard?effectiveCard(db,battle,selectedCard).effects.find(e=>e.kind==="execute"):undefined;
        const foeDef=db.enemies[foe.defId],execute=executeEffect?.kind==="execute"?{below:executeEffect.below,state:(foeDef?.isBoss||foeDef?.isField?"immune":foe.hp*100<foe.maxHp*executeEffect.below?"lethal":"fallback") as "immune"|"lethal"|"fallback",damage:computeDamage({base:executeEffect.fallback,attacker:hero.status,defender:foe.status}).amount}:undefined;
        const label=name+(foe.phase2?"，第二階段":"")+"，生命 "+foe.hp+"/"+foe.maxHp+(intention?"，"+intention:"")+(warning?"，"+warning.replace("下回","下一回合"):"");
        const offense=mov?.intent==="attack"||mov?.intent==="attack_all";
        const intentText=action?.state==="ready"&&mov?.id==="venom_apothecary_mist"?
          `中毒 ${mov.apply?.amount??0}・傷害 ${hit??0}`:action?.state==="ready"&&mov?.id==="crimson_marshal_mark"?`破綻 ${mov.apply?.amount??0}・傷害 ${hit??0}`:offense&&action?.state==="ready"?intention.replace(/^攻擊 /,""):intention;
        const icon:TrialIconName=action?.state!=="ready"?"cancel":offense?"attack":mov?.intent==="block"?"block":mov?.intent==="charge"?"charge":
          mov?.intent==="debuff"?"debuff":mov?.intent==="buff"?"charge":"event";
        return <button type="button" className={"trial-foe"+(canTarget?" targetable":"")+(aim?.foe===i&&canTarget?" aimed":"")} data-enemy={i} data-sprite={graphic} data-summoned={cue?.summon&&matches(cue.at,"enemy",i)||undefined} key={foe.uid} aria-label={label+(foe.variety?"，"+enemyRuleLabel(foe.variety):"")}
          aria-disabled={!canTarget&&!(foe.variety&&!turnBusy&&!overlay&&!aim&&!selectedCard&&!potionTargeting)} onClick={()=>{if(potionCanTarget&&potionSlot!==null){const slot=potionSlot;cancelPotion();onPotion?.(slot,i);return;}if(!overlay&&!aim&&canTarget&&selectedCard){requestPlay(selectedCard.uid,i);setSelected(null);return;}if(!turnBusy&&!overlay&&!aim&&!selectedCard&&!potionTargeting&&foe.variety)setInspectedEnemy(old=>old===i?null:i);}}>
          {marker("enemy",i)}
          {contact("enemy",i)}
          {intention?<span className={"trial-intent "+(action?.state!=="ready"?"muted":offense?"offense":"effect")} title={mov?mov.name+"： "+intentText:intentText}><TrialIcon name={icon}/><b>{intentText}</b>{warning?<small className="trial-windup-note">{warning}</small>:action?.tags.includes("halved")?<small>減半</small>:null}</span>:null}
          <TrialMotionActor sprite={graphic} alt="" fx={fx("enemy",i)} clip={motion("enemy",i)} attackPhase={attackPhase("enemy",i)} frame={frameIndex} duration={frame?.ms} phase={i+1}/>
          <UnitBar name={name} hp={foe.hp} maxHp={foe.maxHp} block={foe.block} status={foe.status} enemy execute={execute} variety={foe.variety} ruleForecast={!!selectedCard&&!turnBusy&&!!trialComboPreview(db,battle,effectiveCard(db,battle,selectedCard),i).variety?.some(h=>h.enemy===i&&h.triggers)}/>
          {foe.phase2?<span className="trial-phase-tag" aria-hidden="true">第二階段</span>:null}
        </button>;
      })}
    </div>
    {playedCard&&cue?.kind!=="fall"&&cue?.attackPhase!=="impact"&&cue?.attackPhase!=="impact2"&&cue?.attackPhase!=="impact3"?<div className="trial-play-flash" data-cast={cue?.kind==="card"} aria-hidden="true"><TrialCard def={playedCard} db={db} disabled onClick={()=>{}}/></div>:null}
    {cue?.kind==="enemy"||cue?.kind==="friendly"||cue?.kind==="potion"?<div key={frameIndex} className={"trial-turn-banner"+(cue.kind==="friendly"?" friendly":cue.actor?" maneuver":"")} role="status">{cue.text}</div>:null}
    {aim?<svg className={"trial-aim-line"+(aim.foe!==null&&selectedCard&&!canPlay(db,battle,selectedCard.uid,aim.foe)?" ready":"")} aria-hidden="true">
      <defs><marker id="trial-arrowhead" markerWidth="9" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M1 1 L7 4 L1 7" className="trial-arrowhead"/></marker></defs>
      <path className="trial-aim-curve" d={["M",aim.start.x,aim.start.y-10,"Q",aim.start.x,Math.min(aim.start.y-48,aim.now.y+35),aim.now.x,aim.now.y].join(" ")} markerEnd="url(#trial-arrowhead)"/>
    </svg>:null}
    <div className="trial-footer">
      <div className="trial-qi" aria-label={"真氣 "+battle.qi+" / "+battle.maxQi}><b>{battle.qi}/{battle.maxQi}</b><small>真氣</small></div>
      <button type="button" className="trial-pile trial-draw" aria-label={"抽牌堆 "+battle.draw.length+" 張"} disabled={turnBusy} onClick={()=>openOverlay("draw")}><i aria-hidden="true">▤</i><b>{battle.draw.length}</b><small>抽牌堆</small></button>
      <p className="trial-hint" data-action={!!(aim||aimed||potionTargeting)||undefined} role="status">{potionTargeting?"點選有效敵人使用藥品":aim?"拖到有效目標再放開":aimed?"點亮起的敵人出牌；再點手牌取消。":note||""}</p>
      <div ref={handWindow} className={"trial-hand"+(fan.scroll?" scroll":"")} aria-label="手牌" data-count={battle.hand.length} data-dense={!!(battle.v5||battle.v6||battle.v7)&&battle.hand.length>=6||undefined}>
       <div className="trial-fan-inner" style={{width:fan.inner}}>
        {battle.hand.map((card,index)=>{
          const def=effectiveCard(db,battle,card);
          const target=def.target==="enemy"?enemyTargets[0]??null:def.target==="ally"?0:null;
          const disabled=turnBusy||!!handChoice||potionSlot!==null||(def.target==="enemy"?enemyTargets.every(i=>!!canPlay(db,battle,card.uid,i)):!!canPlay(db,battle,card.uid,target));
          const picked=selectedCard?.uid===card.uid;
          const numbers=trialComboPreview(db,battle,def,picked?aim?.foe??null:null);
          const slot=fan.slots[index]!;
          const style={width:fan.cardWidth,left:slot.left,"--arc-angle":slot.angle+"deg","--arc-y":slot.y+"px","--arc-z":slot.z} as CSSProperties;
          return <div className="trial-fan-slot" key={card.uid} data-uid={card.uid} style={style} data-picked={picked||undefined}
            onPointerDown={e=>startGesture(e,card.uid,disabled)} onPointerMove={moveGesture} onPointerUp={endGesture}
            onPointerCancel={abortGesture} onLostPointerCapture={()=>{if(gesture.current?.uid===card.uid)abortGesture();}}>
            <TrialCard def={def} db={db} selected={picked} disabled={disabled} numbers={numbers}
              onClick={()=>{if(handChoice||overlay||turnBusy||aim||potionSlot!==null)return;if(def.target==="enemy")setSelected(selected===card.uid?null:card.uid);else{setSelected(null);requestPlay(card.uid,target);}}}/>
          </div>;
        })}
       </div>
      </div>
      <button type="button" className="trial-btn primary trial-end" disabled={turnBusy||!!handChoice||potionSlot!==null} onClick={endPlayerTurn}>結束回合</button>
      <button type="button" className="trial-pile trial-discard" aria-label={"棄牌堆 "+battle.discard.length+" 張"} disabled={turnBusy} onClick={()=>openOverlay("discard")}><i aria-hidden="true">▤</i><b>{battle.discard.length}</b><small>棄牌堆</small></button>
    </div>
    {handChoice&&choiceSource?<TrialHandChoice sourceName={effectiveCard(db,battle,choiceSource).name} actionLabel={handChoiceLabel(effectiveCard(db,battle,choiceSource))} options={choiceOptions.map(c=>({uid:c.uid,def:effectiveCard(db,battle,c)}))}
      renderCard={(def,select,picked)=><TrialCard def={def} db={db} onClick={select} selected={picked} allowSelectUnplayable/>} onCancel={()=>setHandChoice(null)} onConfirm={pickUid=>{if(choiceRef.current||!choiceOptions.some(c=>c.uid===pickUid))return;choiceRef.current=true;const {uid,target}=handChoice;setHandChoice(null);onPlay(uid,target,pickUid);}}/>:null}
    {overlay?<TrialOverlay title={TITLES[overlay]} gallery={overlay!=="map"} onClose={()=>setOverlay(null)}>
      {overlay==="map"?(mapView??<TrialRouteMap floor={floor} path={path}/>):<Suspense fallback={<p>讀取牌組…</p>}><TrialDeckGallery db={db} mode={overlay} cards={pile} onClose={()=>setOverlay(null)}/></Suspense>}
    </TrialOverlay>:null}
    {chosenPotion&&potionSlot!==null&&!potionTargeting?<TrialOverlay title={chosenPotion.name} onClose={cancelPotion}>
      <TrialPotionPreview potion={chosenPotion} db={db}/>
      <div className="trial-potion-targets">
        {chosenPotion.target==="enemy"?<button type="button" className="trial-btn primary" disabled={turnBusy||battle.enemies.every((e,i)=>e.dead||!!canUsePotion(db,battle,potionSlot,i))} onClick={()=>setPotionTargeting(true)}>選擇敵人</button>:
        <button type="button" className="trial-btn primary" disabled={turnBusy||!!canUsePotion(db,battle,potionSlot,chosenPotion.target==="ally"?0:null)}
          onClick={()=>{const target=chosenPotion.target==="ally"?0:null;if(turnBusy||canUsePotion(db,battle,potionSlot,target))return;cancelPotion();onPotion?.(potionSlot,target);}}>使用 {chosenPotion.name}</button>}
      </div>
    </TrialOverlay>:null}
  </section>;
}
