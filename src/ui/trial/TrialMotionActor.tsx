import { useEffect, useState, type CSSProperties } from "react";
import atlas from "./trialMotionAtlas.json";
import type { TrialMotionClip,TrialActionPhase } from "./trialPlayback";
import "./trial-motion.css";
import {TrialActionPose,useTrialActionPose} from "./TrialActionPose";

const clips:TrialMotionClip[]=["idle","attack","cast","guard","hit","fall"];
const art="/assets/trial-v1/";
const cache=new Map<string,HTMLImageElement>();
export function TrialMotionActor({sprite,alt,fx,clip="idle",frame,duration,phase,attackPhase,hold=false}:{
  sprite:string;alt:string;fx?:string;clip?:TrialMotionClip;frame:number;duration?:number;phase:number;attackPhase?:TrialActionPhase;hold?:boolean;
}){
  const actionReady=useTrialActionPose(sprite,clip);
  const fallbackClip=clip;
  const meta=atlas[sprite as keyof typeof atlas]??atlas.sprout;
  const url=art+"motion/"+sprite+".webp";
  const [ready,setReady]=useState(false);
  useEffect(()=>{
    let alive=true;
    const image=cache.get(url)??new Image();
    cache.delete(url);
    cache.set(url,image);
    // Do not retain every decoded atlas on low-memory phones.
    if(cache.size>4){const oldest=cache.keys().next().value;if(oldest)cache.delete(oldest);}
    if(!image.src)image.src=url;
    setReady(false);
    image.decode().then(()=>{if(alive)setReady(true);}).catch(()=>{});
    return()=>{alive=false;};
  },[url]);
  const style={aspectRatio:meta.width+"/"+meta.height,
    "--motion-row":(clips.indexOf(fallbackClip)*20)+"%",
    "--motion-duration":(fallbackClip==="idle"?1120+phase*170:duration??175)+"ms",
    "--motion-delay":fallbackClip==="idle"?(-phase*267)+"ms":"0ms",
    backgroundImage:"url("+url+")"} as CSSProperties;
  return <span className="trial-actor trial-motion-actor" data-sprite={sprite} data-fx={fx} data-clip={clip} data-ready={ready} role={alt?"img":undefined} aria-label={alt||undefined}
    style={{aspectRatio:meta.width+"/"+meta.height}}>
    <img className="trial-motion-base" src={art+meta.source} data-fx={fx} alt={alt} draggable={false}/>
    {ready&&(actionReady?<TrialActionPose key={clip+":"+frame} data={actionReady} duration={duration??145} attackPhase={attackPhase} clip={clip} hold={hold}/>:<span key={fallbackClip==="idle"?"idle":frame+":"+fallbackClip} className="trial-motion-atlas" data-motion-clip={fallbackClip} data-attack-phase={attackPhase} data-held={hold||undefined} aria-hidden="true" style={style}/>)}
  </span>;
}
