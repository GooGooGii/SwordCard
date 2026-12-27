import type { BattleEvent } from "../../core/types";
import { trialFloors, trialAct, type TrialState, type TrialAction } from "../../core/trial/run";
import type { SfxId } from "../../platform/audio";
import type { TrialCue } from "./trialPlayback";

/** The trial uses its own scene director; story screens retain their existing tracks. */
export function trialTrack(s:TrialState|null):string {
  if(!s)return "title";
  const act:number=trialAct(s);
  switch(s.phase){
    case "battle":case "loot":case "reward":case "relic":
      return s.floor===trialFloors(s)?(act===3?"trial-act-three-boss":"boss"):s.track==="elite"?"trial-elite":act===3?"trial-act-three-battle":act===2?"trial-act-two-battle":"battle";
    case "camp":case "act":return "butterfly";
    case "shop":return "suzhou";
    case "event":return "cave";
    case "won":return "ending";
    case "lost":return "sad";
    default:return act===3?"trial-act-three-journey":act===2?"tower":"journey";
  }
}
/** Each visual cue has at most one sound; the impact sound belongs to the HP-changing cue, not the windup. */
export function trialCueSound(cue:TrialCue):SfxId|null {
  if(cue.kind==="hit")return cue.counter?"trial-counter":(cue.damageAmount??0)>=12||cue.lethal?"trial-heavy":"trial-impact";
  if(cue.kind==="blocked")return "trial-parry";
  if(cue.kind==="guard")return "block";
  if(cue.kind==="heal")return "heal";
  if(cue.kind==="potion")return "trial-potion";
  if(cue.kind==="card")return cue.motion==="attack"?"trial-slash":cue.motion==="cast"?"trial-cast":"card";
  if((cue.kind==="enemy"||cue.kind==="friendly")&&cue.attackPhase==="windup")return cue.attackMotion==="cast"?"trial-cast":"trial-slash";
  if(cue.kind==="fall"&&cue.at?.side==="party")return "downed";
  if(cue.summon)return "trial-cast";
  if(cue.kind==="effect"&&cue.text?.includes("破勢"))return "break";
  return null;
}
/** Reduce-motion and fast-forward still give one primary feedback sound for the real reducer events. */
export function trialInstantSound(events:readonly BattleEvent[]):SfxId|null {
  if(events.some(e=>e.type==="downed"&&e.target.side==="party"))return "downed";
  const hits=events.filter((e):e is Extract<BattleEvent,{type:"damage"}>=>e.type==="damage"&&e.amount>0);
  if(hits.length)return Math.max(...hits.map(e=>e.amount))>=12||events.some(e=>e.type==="enemy_died")?"trial-heavy":"trial-impact";
  if(events.some(e=>e.type==="counter"&&e.amount>0))return "trial-counter";
  if(events.some(e=>e.type==="damage"&&e.blocked>0))return "trial-parry";
  if(events.some(e=>e.type==="heal"&&e.amount>0))return "heal";
  if(events.some(e=>e.type==="potion"))return "trial-potion";
  if(events.some(e=>e.type==="summon"))return "trial-cast";
  if(events.some(e=>e.type==="break"))return "break";
  if(events.some(e=>e.type==="block"&&e.amount>0))return "block";
  if(events.some(e=>e.type==="card_played"))return "card";
  return null;
}
export function trialDecisionSound(a:TrialAction):SfxId|null {
  if(a.type==="loot"&&a.choice==="coins")return "coin";
  if(a.type==="shop"&&(a.choice==="buy"||a.choice==="remove"))return "coin";
  if(a.type==="relic"||a.type==="act")return "strong";
  if(a.type==="reward"&&a.card)return "card";
  if(a.type==="camp"&&a.choice==="rest")return "heal";
  if(a.type==="camp"&&a.choice==="forge")return "trial-parry";
  if(a.type==="lootPotion"&&a.choice==="take")return "trial-potion";
  if(a.type==="travel"||a.type==="route"||a.type==="relicBack")return "click";
  return null;
}
export function trialTerminalSound(previous:TrialState["phase"]|null,next:TrialState["phase"]|null):SfxId|null {
  if(previous!=="battle")return null;
  return next==="lost"?"defeat":next==="won"||next==="loot"?"victory":null;
}
export function trialRemainingSound(cues:readonly TrialCue[]):SfxId|null {
  const sounds=cues.map(trialCueSound);
  for(const id of ["downed","trial-heavy","trial-counter","trial-impact","trial-parry","heal","block","trial-potion","break","trial-cast","trial-slash","card"] as const)if(sounds.includes(id))return id;
  return null;
}