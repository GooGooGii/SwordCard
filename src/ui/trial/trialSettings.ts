import { getVolumes } from "../../platform/audio";

export const TRIAL_SETTINGS_KEY="swordcard.trial.settings.v1";
export type TrialSettings={music:number;sfx:number;reduceMotion:boolean;showPerformance:boolean};
type Store=Pick<Storage,"getItem"|"setItem">;
const level=(raw:unknown,fallback:number)=>typeof raw==="number"&&Number.isFinite(raw)?Math.min(1,Math.max(0,raw)):fallback;
export function loadTrialSettings(storage:Store):TrialSettings{
  const defaults={...getVolumes(),reduceMotion:false,showPerformance:false};
  // First-time trial settings inherit the already chosen global volume, especially mute.
  try{const story=JSON.parse(storage.getItem("xiaoyao.settings")??"null");if(story){defaults.music=level(story.music,defaults.music);defaults.sfx=level(story.sfx,defaults.sfx);}}catch{/* keep module defaults */}
  try{const raw=JSON.parse(storage.getItem(TRIAL_SETTINGS_KEY)??"null");return raw?{
    music:level(raw.music,defaults.music),sfx:level(raw.sfx,defaults.sfx),reduceMotion:raw.reduceMotion===true,showPerformance:raw.showPerformance===true,
  }:defaults;}catch{return defaults;}
}
export function saveTrialSettings(storage:Store,settings:TrialSettings){
  try{storage.setItem(TRIAL_SETTINGS_KEY,JSON.stringify(settings));return true;}catch{return false;}
}
