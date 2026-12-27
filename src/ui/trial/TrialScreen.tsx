import {trialStarterPresentation} from "./trialStarterPresentation";
import { TrialEventScene } from "./TrialEventScene";
import { TrialDeckGallery } from "./TrialDeckGallery";
import { TrialClassSelect, type TrialClassProfile } from "./TrialClassSelect";
import { CLASS_PROFILES, classCards } from "../../core/trial/expeditionClasses";
import {martialCards} from "../../core/trial/expeditionMartial";
import {mechanistCards} from "../../core/trial/expeditionMechanist";
import { TrialActTransition } from "./TrialActTransition";
import { trialTrack,trialCueSound,trialInstantSound,trialDecisionSound,trialTerminalSound,trialRemainingSound } from "./trialSound";
import { TrialRelicArt, TrialRelicBar, TrialRelicChoice } from "./TrialRelicArt";
import { useEffect, useMemo, useRef, useState } from "react";
import { GAME_DB } from "../../content";
import { buildEnemyIntentOverview } from "../../core/battle/intentOverview";
import { effectiveCard } from "../../core/battle";
import type { BattleState,CardDef } from "../../core/types";
import { getVolumes,playSfx,setVolumes,playMusic,musicPlaying } from "../../platform/audio";
import { loadTrialSettings,saveTrialSettings,type TrialSettings } from "./trialSettings";
import { createTrial, resolveTrialCombat, trialAction, trialDb, trialFloors, trialDisplayFloor, trialTotalFloors, trialAct, isLongExpedition, trialRelicCap, type TrialLength, CAMP_HEAL, CAMP_PRICE, TRIAL_RELIC, availableRelics, type TrialRelic, type TrialAction, type TrialState } from "../../core/trial/run";
import { EXPEDITION_CHALLENGE_LEVELS, expeditionCampHeal, expeditionChallengeStrength, expeditionChallengeConfig, expeditionChallengeLabel, loadChallengeProgress, maxSelectableChallenge, isChallengeUnlocked, recordChallengeResult, saveChallengeProgress, type ExpeditionChallengeLevel } from "../../core/trial/expeditionChallenge";
import { describeExpeditionEvent } from "../../core/trial/expeditionEvents";
import {describeDeckChoiceEvent} from "../../core/trial/expeditionChoiceEvents";
import type {ExpeditionEventChoiceView} from "../../core/trial/expeditionEventKit";
import {TrialEventCardChoice} from "./TrialEventCardChoice";
import { clearExpeditionCheckpoint, loadExpeditionCheckpoint, persistExpeditionSnapshot, clearExpeditionV4Checkpoint, loadExpeditionV4Checkpoint, persistExpeditionV4Snapshot, clearExpeditionV5Checkpoint,loadExpeditionV5Checkpoint,persistExpeditionV5Snapshot,clearExpeditionV6Checkpoint,loadExpeditionV6Checkpoint,persistExpeditionV6Snapshot,clearExpeditionV7Checkpoint,loadExpeditionV7Checkpoint,persistExpeditionV7Snapshot,type CheckpointStorage } from "../../core/trial/expeditionCheckpoint";
import { TrialEntry, TrialShell, TrialDecision } from "./TrialShell";
import { TrialBattle, TrialCard, TrialOverlay, TrialTopBand,trialSprite } from "./TrialBattle";
import { TrialRouteMap } from "./TrialRouteMap";
import { ExpeditionRouteMap } from "./ExpeditionRouteMap";
import { TrialMerchant } from "./TrialMerchant";
import { TrialRewardUpgradeInspector } from "./TrialUpgradeInspector";
import { TrialCamp } from "./TrialCamp";
import { TrialPotionBelt,TrialPotionLoot } from "./TrialPotionBelt";
import { TrialMotionActor } from "./TrialMotionActor";
import { trialFrames, type TrialFrame } from "./trialPlayback";
import "./trial.css";
import "./spire-layout.css";
import "./trial-card-v2.css";
import "./trial-finish.css";
import "./trial-resume.css";
import "./trial-challenge.css";
import "./trial-relic-art.css";
import "./trial-reference-ratio.css";
import "./trial-card-art-pass.css";

// Defer access to window.localStorage: on devices with blocked storage even
// getting the property can fail, and must not block playing the trial.
const checkpointStorage:CheckpointStorage={
  getItem:key=>window.localStorage.getItem(key),
  setItem:(key,value)=>window.localStorage.setItem(key,value),
  removeItem:key=>window.localStorage.removeItem(key),
};

const classProgressStorage:CheckpointStorage={getItem:key=>checkpointStorage.getItem(key+".class-v3"),setItem:(key,value)=>checkpointStorage.setItem(key+".class-v3",value),removeItem:key=>checkpointStorage.removeItem(key+".class-v3")};
const v4ProgressStorage:CheckpointStorage={getItem:key=>checkpointStorage.getItem(key+".pool-v4"),setItem:(key,value)=>checkpointStorage.setItem(key+".pool-v4",value),removeItem:key=>checkpointStorage.removeItem(key+".pool-v4")};
const v5ProgressStorage:CheckpointStorage={getItem:key=>checkpointStorage.getItem(key+".pool-v5"),setItem:(key,value)=>checkpointStorage.setItem(key+".pool-v5",value),removeItem:key=>checkpointStorage.removeItem(key+".pool-v5")};
const v6ProgressStorage:CheckpointStorage={getItem:key=>checkpointStorage.getItem(key+".pool-v6"),setItem:(key,value)=>checkpointStorage.setItem(key+".pool-v6",value),removeItem:key=>checkpointStorage.removeItem(key+".pool-v6")};
const v7ProgressStorage:CheckpointStorage={getItem:key=>checkpointStorage.getItem(key+".pool-v7"),setItem:(key,value)=>checkpointStorage.setItem(key+".pool-v7",value),removeItem:key=>checkpointStorage.removeItem(key+".pool-v7")};
type PoolMode="v3"|"v4"|"v5"|"v6"|"v7";
const classDeckCards={...classCards(),...mechanistCards(),...martialCards()};
export function TrialScreen({onExit}:{onExit:()=>void}) {
  const [state,setState]=useState<TrialState|null>(null);
  // WebView may decode a portrait more slowly than desktop Chromium. Warm the two local
  // selection assets ahead of the tap without blocking the existing trial entry.
  useEffect(()=>{const urls=(["blade","talisman","mechanist","martial"] as const).flatMap(k=>{const p=CLASS_PROFILES[k];return [`/assets/trial-v1/class-${k}-portrait.webp`,p.backdrop,`/assets/trial-v1/${p.sprite}.webp`,`/assets/trial-v1/relics/${p.relic}.webp`];});const images:HTMLImageElement[]=[];const timer=window.setTimeout(()=>{for(const url of urls){const img=new Image();img.src=url;images.push(img);void img.decode().catch(()=>{});}},180);return()=>{window.clearTimeout(timer);images.length=0;};},[]);
  const [resume,setResume]=useState(()=>loadExpeditionCheckpoint(GAME_DB,checkpointStorage));
  const [resumeV4,setResumeV4]=useState(()=>loadExpeditionV4Checkpoint(GAME_DB,checkpointStorage));
  const [resumeV5,setResumeV5]=useState(()=>loadExpeditionV5Checkpoint(GAME_DB,checkpointStorage));
  const [resumeV7,setResumeV7]=useState(()=>loadExpeditionV7Checkpoint(GAME_DB,checkpointStorage));
  const [resumeV6,setResumeV6]=useState(()=>loadExpeditionV6Checkpoint(GAME_DB,checkpointStorage));
  const [replace,setReplace]=useState<TrialState["build"]|null>(null);
  const [saved,setSaved]=useState(true);
  const [defeatBattle,setDefeatBattle]=useState<BattleState|null>(null);
  const current=useRef<TrialState|null>(null);
  const commit=(next:TrialState|null)=>{if(next?.phase!=="lost")setDefeatBattle(null);current.current=next;setState(next);};
  const [playing,setPlaying]=useState<{frames:TrialFrame[];index:number;next:TrialState;card?:CardDef}|null>(null);
  const inputLock=useRef(false);
  const heard=useRef<TrialFrame|null>(null);
  const [seed,setSeed]=useState(new URLSearchParams(window.location.search).get("seed")?.replace(/\D/g,"").slice(0,10)??"");
  const [mode,setMode]=useState<"short"|"expedition">("short");
  const [length,setLength]=useState<TrialLength>("standard");
  const [classSetup,setClassSetup]=useState(false);
  const [poolSetup,setPoolSetup]=useState<PoolMode>("v3");
  const [entryBuild,setEntryBuild]=useState<TrialState["build"]>("blade");
  const [tier,setTier]=useState<ExpeditionChallengeLevel>(0);
  const [progress,setProgress]=useState(()=>loadChallengeProgress(checkpointStorage));
  const [classProgress,setClassProgress]=useState(()=>loadChallengeProgress(classProgressStorage));
  const [v4Progress,setV4Progress]=useState(()=>loadChallengeProgress(v4ProgressStorage));
  const [v5Progress,setV5Progress]=useState(()=>loadChallengeProgress(v5ProgressStorage));
  const [v7Progress,setV7Progress]=useState(()=>loadChallengeProgress(v7ProgressStorage));
  const [v6Progress,setV6Progress]=useState(()=>loadChallengeProgress(v6ProgressStorage));
  const activeClassProgress=poolSetup==="v7"?v7Progress:poolSetup==="v6"?v6Progress:poolSetup==="v5"?v5Progress:poolSetup==="v4"?v4Progress:classProgress;
  const [unlockNotice,setUnlockNotice]=useState("");
  const [error,setError]=useState("");
  const [exit,setExit]=useState(false);
  const [settingsOpen,setSettingsOpen]=useState(false);
  const [settings,setSettings]=useState(()=>loadTrialSettings(checkpointStorage));
  const previousVolumes=useRef(getVolumes());
  const previousTrack=useRef(musicPlaying());
  const soundtrack=trialTrack(state);
  const previousPhase=useRef<TrialState["phase"]|null>(null);
  useEffect(()=>{playMusic(soundtrack);},[soundtrack]);
  useEffect(()=>()=>playMusic(previousTrack.current),[]);
  useEffect(()=>{const phase=state?.phase??null,prev=previousPhase.current;previousPhase.current=phase;const sound=trialTerminalSound(prev,phase);if(sound)playSfx(sound);},[state?.phase]);
  useEffect(()=>()=>setVolumes(previousVolumes.current.music,previousVolumes.current.sfx),[]);
  useEffect(()=>{setVolumes(settings.music,settings.sfx);saveTrialSettings(checkpointStorage,settings);},[settings]);
  const [rewardUpgradeOpen,setRewardUpgradeOpen]=useState(false);
  const [publicPanel,setPublicPanel]=useState<"map"|"deck"|null>(null);
  const [eventPick,setEventPick]=useState<ExpeditionEventChoiceView|null>(null);
  const isExpedition=Boolean(state?.expedition);
  const classSet=state?.expedition?.classSet;
  const poolSet=state?.expedition?.poolSet;
  const itemSet=state?.expedition?.itemSet;
  const encounterSet=state?.expedition?.encounterSet;
  const cardExpansionSet=state?.expedition?.cardExpansionSet;
  const db=useMemo(()=>trialStarterPresentation(trialDb(GAME_DB,isExpedition,classSet,poolSet,itemSet,encounterSet,cardExpansionSet),state?.build,classSet==="v3"),[isExpedition,classSet,poolSet,itemSet,encounterSet,cardExpansionSet,state?.build]);
  const heroProfile=classSet==="v3"&&state?CLASS_PROFILES[state.build]:undefined;
  const frame=playing?.frames[playing.index];
  useEffect(()=>{
    if(!playing||!frame)return;
    if(heard.current!==frame){
      heard.current=frame;const sound=trialCueSound(frame.cue);if(sound)playSfx(sound);
    }
    const settle=()=>{
      commit(playing.next);setPlaying(null);inputLock.current=false;
    };
    const media=window.matchMedia("(prefers-reduced-motion: reduce)");
    const finishReduced=()=>{if(playing.next.phase==="battle"){const sound=trialRemainingSound(playing.frames.slice(playing.index+1).map(f=>f.cue));if(sound)playSfx(sound);}settle();};
    if(settings.reduceMotion||media.matches){finishReduced();return;}
    const change=()=>{if(media.matches){window.clearTimeout(timer);finishReduced();}};
    const timer=window.setTimeout(()=>{
      if(playing.index+1===playing.frames.length)settle();
      else setPlaying({...playing,index:playing.index+1});
    },media.matches?0:frame.ms);
    media.addEventListener("change",change);
    return ()=>{window.clearTimeout(timer);media.removeEventListener("change",change);};
  },[playing,frame,settings.reduceMotion]);
  const record=(next:TrialState)=>{
    if(!next.expedition)return;
    const v7=next.expedition.poolSet==="v7",v6=next.expedition.poolSet==="v6",v5=next.expedition.poolSet==="v5",expanded=next.expedition.poolSet==="v4",persist=v7?persistExpeditionV7Snapshot:v6?persistExpeditionV6Snapshot:v5?persistExpeditionV5Snapshot:expanded?persistExpeditionV4Snapshot:persistExpeditionSnapshot,clear=v7?clearExpeditionV7Checkpoint:v6?clearExpeditionV6Checkpoint:v5?clearExpeditionV5Checkpoint:expanded?clearExpeditionV4Checkpoint:clearExpeditionCheckpoint;
    if(next.phase==="won"||next.phase==="lost"){
      if(next.phase==="won"){
        const storage=v7?v7ProgressStorage:v6?v6ProgressStorage:v5?v5ProgressStorage:expanded?v4ProgressStorage:next.expedition.classSet==="v3"?classProgressStorage:checkpointStorage;
        const previous=loadChallengeProgress(storage),updated=recordChallengeResult(previous,next);
        if(updated!==previous&&saveChallengeProgress(storage,updated)){
          if(v7)setV7Progress(updated);else if(v6)setV6Progress(updated);else if(v5)setV5Progress(updated);else if(expanded)setV4Progress(updated);else if(next.expedition.classSet==="v3")setClassProgress(updated);else setProgress(updated);const unlocked=maxSelectableChallenge(updated,next.build);
          if(unlocked>maxSelectableChallenge(previous,next.build))setUnlockNotice("已解鎖 "+expeditionChallengeLabel(unlocked));
        }
      }
      // Prefer a terminal record over clearing before the winning/losing move
      // is committed: if clearing fails, terminal records still cannot resume.
      const wrote=persist(GAME_DB,checkpointStorage,next);
      const cleared=clear(checkpointStorage);
      setSaved(wrote||cleared);
      if(v7)setResumeV7(null);else if(v6)setResumeV6(null);else if(v5)setResumeV5(null);else if(expanded)setResumeV4(null);else setResume(null);
    }else setSaved(persist(GAME_DB,checkpointStorage,next));
  };
  const run=(action:TrialAction)=>{
    if(!state||state!==current.current||inputLock.current)return;
    try{
      if((action.type==="play"||action.type==="endTurn"||action.type==="potion")&&state.battle){
        const {next,step}=resolveTrialCombat(db,state,action);
        const reduced=settings.reduceMotion||window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        const frames=reduced?[]:trialFrames(state.battle,step,db,action.type==="endTurn");
        if(next.phase==="lost")setDefeatBattle(step.state);
        record(next);
        if(frames.length){
          const instance=action.type==="play"?state.battle.hand.find(c=>c.uid===action.uid):undefined;
          const card=instance?effectiveCard(db,state.battle,instance):undefined;
          inputLock.current=true;
          setPlaying({frames,index:0,next,card});
        }else{const sound=next.phase==="battle"?trialInstantSound(step.events):null;if(sound)playSfx(sound);commit(next);}
      }else{
        const next=trialAction(GAME_DB,state,action);
        record(next);const sound=trialDecisionSound(action);if(sound)playSfx(sound);commit(next);
      }
      setError("");
    }catch(e){setError(e instanceof Error?e.message:"無法完成這個操作");}
  };
  const start=(build:TrialState["build"],confirmed=false)=>{
    const selectedPool=mode==="expedition"&&classSetup?poolSetup:"v3",v5=selectedPool==="v5",v6=selectedPool==="v6",v7=selectedPool==="v7",expanded=selectedPool==="v4";
    if(mode==="expedition"&&(v7?resumeV7:v6?resumeV6:v5?resumeV5:expanded?resumeV4:resume)&&!confirmed){setReplace(build);return;}
    try{
      const level=mode==="expedition"?tier:0;
      if(mode==="expedition"&&!isChallengeUnlocked(classSetup?activeClassProgress:progress,build,level))throw new Error("請先通關前一個難度");
      const next=createTrial(GAME_DB,seed?Number(seed):crypto.getRandomValues(new Uint32Array(1))[0]!,build,mode,level,mode==="expedition"?"v2":"v1",mode==="expedition"?"v2":"v1",mode==="expedition"?length:"standard",mode==="expedition"&&classSetup?"v3":undefined,v7?"v7":v6?"v6":v5?"v5":expanded?"v4":undefined,(v7||v6||v5)?"choice":undefined,(v7||v6||v5)?"variety":undefined,(v7||v6||v5)?"variety":undefined,(v7||v6||v5)?"expanded":undefined);
      setUnlockNotice("");
      if(next.expedition){
        const wrote=(v7?persistExpeditionV7Snapshot:v6?persistExpeditionV6Snapshot:v5?persistExpeditionV5Snapshot:expanded?persistExpeditionV4Snapshot:persistExpeditionSnapshot)(GAME_DB,checkpointStorage,next);
        setSaved(wrote);
        if(wrote){if(v7)setResumeV7(null);else if(v6)setResumeV6(null);else if(v5)setResumeV5(null);else if(expanded)setResumeV4(null);else setResume(null);}
      }else setSaved(true);
      setReplace(null);commit(next);setError("");
    }
    catch(e){setError(e instanceof Error?e.message:"無法開始");}
  };
  const resumeFor=(mode:PoolMode)=>mode==="v7"?resumeV7:mode==="v6"?resumeV6:mode==="v5"?resumeV5:mode==="v4"?resumeV4:resume;
  const labelFor=(mode:PoolMode)=>mode==="v7"?"武僧遠征":mode==="v6"?"機關遠征":mode==="v5"?"手選遠征":mode==="v4"?"流派遠征":"遠征";
  const continueExpedition=(mode:PoolMode="v3")=>{
    const selected=resumeFor(mode);if(!selected)return;
    const wrote=(mode==="v7"?persistExpeditionV7Snapshot:mode==="v6"?persistExpeditionV6Snapshot:mode==="v5"?persistExpeditionV5Snapshot:mode==="v4"?persistExpeditionV4Snapshot:persistExpeditionSnapshot)(GAME_DB,checkpointStorage,selected.state);
    setMode("expedition");setClassSetup(selected.state.expedition?.classSet==="v3");setPoolSetup(mode);setLength(trialTotalFloors(selected.state)===33?"epic":isLongExpedition(selected.state)?"long":"standard");setTier(0);setEntryBuild(selected.state.build);setSaved(wrote);if(mode==="v7")setResumeV7(null);else if(mode==="v6")setResumeV6(null);else if(mode==="v5")setResumeV5(null);else if(mode==="v4")setResumeV4(null);else setResume(null);setReplace(null);commit(selected.state);setError("");
  };
  const makeResumeBanner=(mode:PoolMode)=>{const slot=resumeFor(mode),label=labelFor(mode);return slot?<section key={mode} className="trial-resume-slot" aria-label={label+"續玩"}><div><strong>{label}進度已保存</strong><small>第 {trialDisplayFloor(slot.state)} / {trialTotalFloors(slot.state)} 層 ・ {slot.state.expedition?.classSet==="v3"?CLASS_PROFILES[slot.state.build].name:(slot.state.build==="blade"?"快劍":"符法")} ・ {slot.state.hp}/{slot.state.maxHp} 生命</small></div><button type="button" className="trial-btn primary" onClick={()=>continueExpedition(mode)}>繼續{label}</button></section>:undefined};
  const resumeBanner=makeResumeBanner(poolSetup);
  const resumeModes=(["v3","v4","v5","v6","v7"] as const).filter(mode=>!!resumeFor(mode));
  const entryResume=resumeModes.length>1?<div className="trial-resume-dual" aria-label="獨立遠征進度">{resumeModes.map(makeResumeBanner)}</div>:resumeModes[0]?makeResumeBanner(resumeModes[0]):undefined;
  if(!state&&classSetup&&!replace){
    const classProfiles=Object.fromEntries((["blade","talisman","mechanist","martial"] as const).map(k=>{const p=CLASS_PROFILES[k],r=TRIAL_RELIC[p.relic];return [k,{name:p.name,title:p.title,description:p.description,hp:p.hp-(62-expeditionChallengeConfig(tier).startHp),maxHp:p.hp,gold:0,relicName:r.name,relicHint:r.hint,relicArt:`/assets/trial-v1/relics/${p.relic}.webp`,cardArts:p.preview.map(id=>classDeckCards[id]!.art!),cardNames:p.preview.map(id=>classDeckCards[id]!.name),sprite:`/assets/trial-v1/${p.sprite}.webp`,portrait:`/assets/trial-v1/class-${k}-portrait.webp`,backdrop:p.backdrop}]})) as Record<TrialState["build"],TrialClassProfile>;
    return <main className="trial trial-class-entry" aria-label="角色遠征開局"><TrialClassSelect build={entryBuild} profiles={classProfiles} onSelect={b=>{setEntryBuild(b);if(b==="martial"){setPoolSetup("v7");setTier(0);}else if(b==="mechanist"){setPoolSetup("v6");setTier(0);}else if(poolSetup==="v6"||poolSetup==="v7"){setPoolSetup("v5");setTier(0);}else if(!isChallengeUnlocked(activeClassProgress,b,tier))setTier(0);}} resume={resumeBanner} backControl={<button className="trial-btn" onClick={()=>{setClassSetup(false);setPoolSetup("v3");setMode("short");setLength("standard");setTier(0);}}>返回</button>} startControl={<button className="trial-btn primary trial-start-btn" onClick={()=>start(entryBuild)}>開始試煉</button>} controls={<><select className="trial-btn trial-pool-select" aria-label="牌池規則" value={poolSetup} onChange={e=>{const next=e.target.value as PoolMode;setPoolSetup(next);if(next==="v7")setEntryBuild("martial");else if(next==="v6")setEntryBuild("mechanist");else if(entryBuild==="mechanist"||entryBuild==="martial")setEntryBuild("blade");setTier(0);}}><option value="v3">經典牌池</option><option value="v4">流派牌池</option><option value="v5">手選牌池</option><option value="v6">機關牌池</option><option value="v7">武僧牌庫</option></select><select className="trial-btn trial-class-length" aria-label="遠征長度" value={length} onChange={e=>setLength(e.target.value==="epic"?"epic":e.target.value==="long"?"long":"standard")} title="11 層通關解鎖難度"><option value="standard">11 層</option><option value="long">22 層</option><option value="epic">33 層</option></select><div className="trial-class-tier-stepper" aria-label="角色難度；11 層通關解鎖下一難度"><button className="trial-btn" aria-label="降低難度" disabled={tier===0} onClick={()=>setTier(Math.max(0,tier-1) as ExpeditionChallengeLevel)}>‹</button><span className="trial-class-tier-label">{tier===0?"普通":expeditionChallengeLabel(tier)}<small>11層解鎖</small></span><button className="trial-btn" aria-label="提高難度" disabled={tier>=maxSelectableChallenge(activeClassProgress,entryBuild)} onClick={()=>setTier(Math.min(3,tier+1) as ExpeditionChallengeLevel)}>›</button></div><label className="trial-seed-label">種子 <input className="trial-seed" inputMode="numeric" pattern="[0-9]*" maxLength={10} value={seed} onChange={e=>setSeed(e.target.value.replace(/\D/g,""))} placeholder="隨機"/></label></>}/>{error?<p className="trial-hint" role="alert">{error}</p>:null}</main>;
  }
  if(!state) return <TrialShell onExit={onExit}>{replace?
    <TrialDecision title="開始新遠征？" subtitle={"只取代"+labelFor(poolSetup)+"的續玩進度，其他遠征與正式劇情不受影響。"}><div className="trial-options">
      <button type="button" className="trial-btn" onClick={()=>setReplace(null)}>取消</button>
      <button type="button" className="trial-btn primary" onClick={()=>start(replace,true)}>開始新遠征</button>
    </div></TrialDecision>:
    <TrialEntry onPool={()=>{setClassSetup(true);setPoolSetup(entryBuild==="martial"?"v7":entryBuild==="mechanist"?"v6":"v5");setMode("expedition");setLength("epic");setTier(0);}} onClass={()=>{setClassSetup(true);setPoolSetup("v3");if(entryBuild==="mechanist"||entryBuild==="martial")setEntryBuild("blade");setMode("expedition");setLength("long");setTier(0);}} seed={seed} setSeed={setSeed} mode={mode} setMode={m=>{setMode(m);setLength("standard");}} long={length==="long"} onLong={()=>{setMode("expedition");setLength("long");}} onStart={start} expeditionSetup={{build:(entryBuild==="mechanist"||entryBuild==="martial")?"blade":entryBuild,select:build=>{setEntryBuild(build);if(!isChallengeUnlocked(progress,build,tier))setTier(0);},begin:()=>start(entryBuild),tiers:<div className="trial-tier-box" role="group" aria-label="難度選擇"><div className="trial-tier-strip">{EXPEDITION_CHALLENGE_LEVELS.map(level=>{const locked=!isChallengeUnlocked(progress,entryBuild,level);return <button key={level} type="button" className="trial-btn trial-tier-btn" data-tier={level} aria-pressed={level===tier} disabled={locked} aria-label={locked?expeditionChallengeLabel(level)+"，先通關前一難度":undefined} onClick={()=>setTier(level)}>{locked?"鎖 ":""}{level===0?"普通":expeditionChallengeLabel(level)}</button>;})}</div><p className="trial-tier-note">{tier===0?"標準規則，起始 62/62 生命。":expeditionChallengeConfig(tier).hint}{length==="long"&&tier>0?` 第二幕：一般 +${expeditionChallengeStrength(tier,"normal",2)}、精英首領 +${expeditionChallengeStrength(tier,"elite",2)}，休息回復 ${expeditionCampHeal(tier,2)}。`:""}</p></div>}} resume={entryResume}/>}
    {error?<p className="trial-hint" role="alert">{error}</p>:null}</TrialShell>;
  const going=state.phase==="battle"&&state.battle;
  const hp=going?(frame?.battle??state.battle)?.party[0]?.hp??state.hp:state.hp;
  const total=trialTotalFloors(state),displayFloor=trialDisplayFloor(state),expedition=state.expedition,longMode=isLongExpedition(state),act=trialAct(state);
  const event=state.phase==="event"?(describeDeckChoiceEvent(state,db,state.expedition?.eventSet)??describeExpeditionEvent(state)):null;
  const lootPotion=state.loot?.potion?db.potions?.[state.loot.potion]:undefined;
  const meta=<><span>第 {displayFloor} / {total} {expedition?"層":"戰"}</span><span>生命 {hp}/{state.maxHp}</span><span>銅錢 {state.gold}</span><span>牌組 {state.deck.length}</span><span>種子 {state.seed}</span>{state.challenge?<span className="trial-tier-tag">{expeditionChallengeLabel(state.challenge)}</span>:null}</>;
  const mapView=expedition?<ExpeditionRouteMap key={expedition.map.seed} map={expedition.map} path={expedition.path} encounterSet={expedition.encounterSet}/>:undefined;
  const shrine=state.floor===trialFloors(state)||state.track==="elite"||!!(state.battle&&buildEnemyIntentOverview(state.battle,db.enemies).some(x=>/idol|boss/.test(state.battle?.enemies.find(e=>e.uid===x.uid)?.defId??"")));
  const back=()=>{if(state.phase==="won"||state.phase==="lost")onExit();else {setSettingsOpen(false);setExit(true);}};
  const updateSetting=<K extends keyof TrialSettings,>(key:K,value:TrialSettings[K])=>setSettings(old=>({...old,[key]:value}));
  const carryText=[state.relics.includes("edge")?`留鋒石：下戰開場 ${Math.min(3,1+(state.carry?.edge??0))} 劍勢`:null,state.relics.includes("ink")?`殘墨硯：下戰開場 ${Math.min(2,1+(state.carry?.ink??0))} 符勢`:null].filter(Boolean).join("・");
  let content;
  if(exit&&settingsOpen)content=<TrialDecision title="試煉設定" subtitle="只影響試煉，不改原劇情設定。"><div className="trial-settings-grid">
    <label>音樂 <output>{Math.round(settings.music*100)}%</output><input type="range" aria-label="音樂音量" min="0" max="100" value={Math.round(settings.music*100)} onChange={e=>updateSetting("music",Number(e.target.value)/100)}/></label>
    <label>音效 <output>{Math.round(settings.sfx*100)}%</output><input type="range" aria-label="音效音量" min="0" max="100" value={Math.round(settings.sfx*100)} onChange={e=>updateSetting("sfx",Number(e.target.value)/100)}/></label>
    <label className="trial-settings-toggle"><input type="checkbox" checked={settings.showPerformance} onChange={e=>updateSetting("showPerformance",e.target.checked)}/>顯示效能</label>
      <label className="trial-settings-toggle"><input type="checkbox" checked={settings.reduceMotion} onChange={e=>updateSetting("reduceMotion",e.target.checked)}/>減少動態演出</label>
  </div><button type="button" className="trial-btn primary" onClick={()=>setSettingsOpen(false)}>返回選單</button></TrialDecision>;
  else if(exit)content=<TrialDecision title="試煉選單" subtitle={expedition?(saved?"已保存目前進度，下次可繼續遠征。":"目前進度未能保存；上次已保存的進度不變。"):"七戰短局不保存；你的原劇情存檔不受影響。"}><div className="trial-options">
    <button type="button" className="trial-btn secondary" onClick={()=>setExit(false)}>繼續試煉</button>
    <button type="button" className="trial-btn" onClick={()=>setSettingsOpen(true)}>設定</button>
    <button type="button" className="trial-btn primary" onClick={onExit}>離開試煉</button></div></TrialDecision>;
  else if(state.phase==="battle"&&state.battle)content=<TrialBattle heroName={heroProfile?.name} heroSprite={heroProfile?.sprite} key={state.floor} battle={frame?.battle??state.battle}
    frame={frame} frameIndex={playing?.index??0} playedCard={playing?.card} showPerformance={settings.showPerformance} showPotions={!!expedition} showPowers={!!poolSet} challenge={state.challenge} onPotion={(slot,target)=>run({type:"potion",slot,target})}
    db={db} floor={displayFloor} total={total} mapView={mapView} gold={state.gold} deck={state.deck} path={state.path} relics={state.relics} onExit={back} onPlay={(uid,target,pickUid)=>run({type:"play",uid,target,...(pickUid===undefined?{}:{pickUid})})} onEnd={()=>run({type:"endTurn"})} note={error||state.note||""}/>;
  else if(state.phase==="loot"&&state.loot)content=<TrialDecision variant="loot" title="戰後獎勵" subtitle={[carryText,state.note].filter(Boolean).join("　")||undefined}>
    <div className="trial-loot-list" aria-label="可領獎勵">
      {state.loot.coins?<button type="button" className="trial-loot-row" onClick={()=>run({type:"loot",choice:"coins"})}><i aria-hidden="true">◈</i><b>拾取 {state.loot.coins} 文</b></button>:null}
      {state.rewards.length?<button type="button" className="trial-loot-row" onClick={()=>run({type:"loot",choice:"cards"})}><i aria-hidden="true">▤</i><b>查看卡牌獎勵</b></button>:null}
      {state.loot.relic?<button type="button" className="trial-loot-row" onClick={()=>run({type:"loot",choice:"relic"})}><i aria-hidden="true">◆</i><b>{expedition?.relicSet==="v2"?"挑選一件法寶（3 選 1）":"挑選一件法寶"}</b></button>:null}
      {lootPotion?<TrialPotionLoot key={lootPotion.id} potion={lootPotion} slots={state.potions??[null,null,null]} db={db} onTake={slot=>run({type:"lootPotion",choice:"take",slot})} onSkip={()=>run({type:"lootPotion",choice:"skip"})}/>:null}
      {!state.loot.coins&&!state.rewards.length&&!state.loot.relic&&!lootPotion?<p>獎勵已處理完畢。</p>:null}
    </div>
    <button type="button" className="trial-btn primary" onClick={()=>run({type:"loot",choice:"continue"})}>
      {state.loot.coins||state.rewards.length||state.loot.relic||lootPotion?"略過剩餘獎勵並繼續":"繼續前進"}
    </button>
  </TrialDecision>;
  else if(state.phase==="reward")content=<TrialDecision variant="reward" title="選擇一張牌" subtitle={"選一張加入目前 "+state.deck.length+" 張的牌組，或直接略過。"}>
    <div className="trial-options trial-reward">{state.rewards.map(id=>db.cards[id]?<TrialCard key={id} db={db} def={db.cards[id]} onClick={()=>run({type:"reward",card:id})}/>:null)}</div>
    <div className="trial-reward-actions">{expedition&&state.rewards.some(id=>db.cards[id]?.upgrade)?<button type="button" className="trial-btn" onClick={()=>setRewardUpgradeOpen(true)}>精修預覽</button>:null}<button type="button" className="trial-btn" onClick={()=>run({type:"reward",card:null})}>略過，不加入牌組</button></div>
    {rewardUpgradeOpen?<TrialRewardUpgradeInspector ids={state.rewards} db={db} onClose={()=>setRewardUpgradeOpen(false)}/>:null}</TrialDecision>;
  else if(state.phase==="route")content=<TrialDecision variant="route" title={expedition?(total>11?(act===1?"第一幕・十里坡":Number(act)===3?"第三幕・蝕月觀星台":"第二幕・黑水鎮"):"十一層遠征"):"山道岔路"}>
    {expedition?<ExpeditionRouteMap key={expedition.map.seed} map={expedition.map} path={expedition.path} encounterSet={expedition.encounterSet} onChoose={node=>run({type:"travel",node})}/>
      :<TrialRouteMap floor={state.floor} path={state.path} onRoute={route=>run({type:"route",route})}/>}
    {expedition?.eventSet&&state.note&&expedition.map.rows[state.floor]?.some(n=>n.id===expedition.path.at(-1)&&n.kind==="event")?<p className="trial-sub trial-event-outcome" role="status">奇遇結果：{state.note}</p>:<p className="trial-sub">{expedition?"捲動到上方可以先看後面的路；只能選亮起的下一層。":"茶寮回血或刪基礎牌；行商購牌或指定刪牌、不回血；古廟精英贏了才有法寶與額外 13 文。"}</p>}
  </TrialDecision>;
  else if(state.phase==="relic"&&expedition?.relicSet==="v2")content=<TrialDecision title="精英戰告捷" subtitle={`從這場戰利品挑一件法寶。已持有 ${state.relics.length}/${trialRelicCap(state)} 件。`}><TrialRelicChoice state={state} onAction={run}/></TrialDecision>;
  else if(state.phase==="relic")content=<TrialDecision title="精英戰告捷" subtitle={`選一件法寶，效果帶到這局剩餘戰鬥。已持有 ${state.relics.length}/${trialRelicCap(state)} 件。`}><div className={expedition?.map.relicSet==="expanded"?"trial-options trial-relic-choice-grid":"trial-options"}>
    {availableRelics(state).map(id=><button type="button" className="trial-option" data-kind="talisman" data-relic={id} key={id} onClick={()=>run({type:"relic",relic:id})}>
      {expedition?.map.relicSet==="expanded"?<TrialRelicArt id={id}/>:null}
      <strong>{TRIAL_RELIC[id].name}</strong><small>{TRIAL_RELIC[id].hint}{id==="edge"?` 搭配穿林雙斬${state.deck.some(c=>c.defId==="tr_split")?"（已持有）":""}。`:id==="ink"?` 搭配引毒爆${state.deck.some(c=>c.defId==="tr_ash")?"（已持有）":""}。`:""}</small>
    </button>)}
  </div></TrialDecision>;
  else if(state.phase==="act")content=<TrialActTransition state={state} db={db} onAction={run} nextAct={Number(act)===2?3:2}/>;
  else if(state.phase==="camp"&&expedition)content=<TrialCamp state={state} db={db} onAction={run}/>;
  else if(state.phase==="camp")content=<TrialDecision title="山道茶寮" subtitle="只能選一種整備。補血能保命，精簡牌組則能更常抽到主力牌。">
    <div className="trial-options">
      <button type="button" className="trial-btn secondary" onClick={()=>run({type:"camp",choice:"rest"})}>回復 {CAMP_HEAL} 點生命</button>
      <button type="button" className="trial-btn" disabled={!state.deck.some(c=>c.defId.includes("strike"))||state.gold<CAMP_PRICE}
        onClick={()=>run({type:"camp",choice:"remove"})}>{CAMP_PRICE} 文移除一張基礎劍招</button>
    </div></TrialDecision>;
  else if(state.phase==="shop"&&state.shop)content=<TrialMerchant state={state} db={db} onAction={run}/>;
  else if(event)content=<><TrialEventScene event={event} art={`/assets/trial-v1/events/${event.id}.webp`} onChoice={choice=>{const view=event.choices.find(x=>x.choice===choice);if(view?.selection)setEventPick(view);else run({type:"event",choice});}}/>{eventPick?<TrialEventCardChoice choice={eventPick} deck={state.deck} db={db} onCancel={()=>setEventPick(null)} onConfirm={uid=>{const choice=eventPick.choice;setEventPick(null);run({type:"event",choice,uid});}}/>:null}</>;
  else content=<TrialDecision variant={state.phase==="lost"&&defeatBattle?"defeat":undefined} title={state.phase==="won"?"試煉通過":"試煉結束"} subtitle={(state.phase==="won"?(total===33?"你走完三章長征，通過蝕月觀星台。":longMode?"你走完雙章長征，打倒了陰山鬼將。":"你打倒了古廟守將。"):"這場試煉沒有原地重試。")+"　種子 "+state.seed+"，牌組 "+state.deck.length+" 張。"}>
    {state.phase==="lost"&&defeatBattle?<div className="trial-defeat-stage" aria-label="戰敗後的戰場"><div className="trial-defeat-player"><TrialMotionActor sprite={heroProfile?.sprite??"hero"} alt={(heroProfile?.name??"李逍遙")+"倒地"} clip="fall" hold frame={0} phase={0}/></div><div className="trial-defeat-enemies">{defeatBattle.enemies.filter(e=>!e.dead&&e.hp>0).map((e,i)=><TrialMotionActor key={e.uid} sprite={trialSprite(e.defId)} alt={db.enemies[e.defId]?.name??"怪物"} clip="idle" frame={0} phase={i+1}/>)}</div></div>:null}
    {state.phase==="won"&&state.note?<p className="trial-sub">{state.note}</p>:null}
    {state.phase==="lost"&&state.note?<aside className="trial-loss-coach" role="status"><strong>敗因回顧</strong><p>{state.note}</p></aside>:null}
    {unlockNotice&&state.phase==="won"?<p role="status" className="trial-tier-note">{unlockNotice}</p>:null}
    <button type="button" className="trial-btn primary" onClick={()=>{setSeed(String(state.seed));setTier(0);setEntryBuild(state.build);commit(null);}}>回開局換牌組</button></TrialDecision>;
  const top=state.phase==="loot"||state.phase==="reward"||state.phase==="route"||state.phase==="relic"||state.phase==="camp"||state.phase==="shop"||state.phase==="event"||state.phase==="act";
  return <TrialShell onExit={back} arenaAct={act} meta={meta} shrine={shrine} battleScreen={!!going&&!exit} merchant={state.phase==="shop"&&!exit} camp={state.phase==="camp"&&!!expedition&&!exit} reducedMotion={settings.reduceMotion} header={top&&!exit?<>
    <TrialTopBand heroName={heroProfile?.name} hp={hp} maxHp={state.maxHp} challenge={state.challenge} floor={displayFloor} total={total} gold={state.gold} deckCount={state.deck.length}
      onMap={()=>setPublicPanel("map")} onDeck={()=>setPublicPanel("deck")} onExit={back} potionBelt={expedition?<TrialPotionBelt slots={state.potions??[null,null,null]} db={db} disabled/>:undefined}/><TrialRelicBar relics={state.relics} expanded={expedition?.itemSet==="variety"} disabled={!!publicPanel}/></>
    :undefined}>
    {content}{error&&!going?<p className="trial-hint" role="alert">{error}</p>:null}
    {publicPanel?<TrialOverlay title={publicPanel==="map"?"試煉路線":"目前牌組"} gallery={publicPanel!=="map"} onClose={()=>setPublicPanel(null)}>
      {publicPanel==="map"?(mapView??<TrialRouteMap floor={state.floor} path={state.path}/>):<TrialDeckGallery cards={state.deck} db={db} mode="deck" onClose={()=>setPublicPanel(null)}/>}
    </TrialOverlay>:null}
  </TrialShell>;
}
