import {useEffect,useState,type CSSProperties} from "react";
import metadata from "./trialActionAtlas.json";
import "./trial-action-pose.css";
import type {TrialMotionClip,TrialActionPhase} from "./trialPlayback";

type ActionPose={width:number;height:number;baseWidth:number;frames:number;columns:number;rows:number;source:string};
const atlas:Record<string,ActionPose>=metadata;
const ART="/assets/trial-v1/motion/action/";
const ready=new Set<string>();
const keyFor=(sprite:string,clip:TrialMotionClip)=>clip==="attack"?sprite:sprite+":"+clip;
export const supportsTrialActionPose=(sprite:string,clip:TrialMotionClip="attack")=>!!atlas[keyFor(sprite,clip)];

/** Preload this actor's authored clips without blocking the older atlas. */
export function useTrialActionPose(sprite:string,clip:TrialMotionClip){
  const meta=atlas[keyFor(sprite,clip)];
  const url=meta&&ART+meta.source;
  const [loaded,setLoaded]=useState<Set<string>>(()=>new Set());
  useEffect(()=>{
    let alive=true;
    for(const [key,item] of Object.entries(atlas)){
      if(key!==sprite&&!key.startsWith(sprite+":"))continue;
      const uri=ART+item.source;
      if(ready.has(uri)){setLoaded(prev=>new Set([...prev,uri]));continue;}
      const image=new Image();image.src=uri;
      image.decode().then(()=>{ready.add(uri);if(alive)setLoaded(prev=>new Set([...prev,uri]));}).catch(()=>{});
    }
    return()=>{alive=false;};
  },[sprite]);
  return url&&(loaded.has(url)||ready.has(url))&&meta?{meta,url}:null;
}
export function TrialActionPose({data,duration,attackPhase="full",clip,hold=false}:{data:NonNullable<ReturnType<typeof useTrialActionPose>>;duration:number;attackPhase?:TrialActionPhase|"full";clip:TrialMotionClip;hold?:boolean}){
  const style={width:(data.meta.width/data.meta.baseWidth*100)+"%",
    backgroundImage:"url("+data.url+")","--attack-duration":Math.max(72,duration)+"ms"} as CSSProperties;
  return <span aria-hidden="true" data-motion-clip={clip} data-held={hold||undefined} data-action-pose="true" data-attack-phase={attackPhase} data-action-sprite={data.meta.source.replace(/-(attack|cast|guard|hit|fall)\.webp$/,"")} className="trial-action-pose" style={style}/>;
}
