import {useEffect,useState} from "react";
import {summarizeTrialFrames,type TrialPerfSummary} from "./trialPerformanceStats";

/** Browser-render measurements, not device touch-to-photon or audio latency. */
export function TrialPerformance(){
  const [summary,setSummary]=useState<TrialPerfSummary|null>(null);
  const [touch,setTouch]=useState<number|null>(null);
  useEffect(()=>{
    let raf=0,prev:number|undefined,started:number|undefined;const intervals:number[]=[];const dispatch:number[]=[];
    const clear=()=>{prev=undefined;started=undefined;intervals.length=0;dispatch.length=0;};
    const pointer=(e:PointerEvent)=>{
      if(document.hidden)return;
      const latency=performance.now()-e.timeStamp;
      if(Number.isFinite(latency)&&latency>=0&&latency<1000)dispatch.push(latency);
    };
    const tick=(now:number)=>{
      if(document.hidden){clear();raf=requestAnimationFrame(tick);return;}
      if(started===undefined)started=now;
      if(prev!==undefined)intervals.push(now-prev);
      prev=now;
      if(now-started>=2000){
        setSummary(summarizeTrialFrames(intervals));
        setTouch(dispatch.length?Math.round(Math.max(...dispatch)*10)/10:null);
        intervals.length=0;dispatch.length=0;started=now;
      }
      raf=requestAnimationFrame(tick);
    };
    const visibility=()=>{clear();setSummary(null);setTouch(null);};
    document.addEventListener("visibilitychange",visibility);
    window.addEventListener("pointerdown",pointer,{passive:true});
    raf=requestAnimationFrame(tick);
    return()=>{cancelAnimationFrame(raf);document.removeEventListener("visibilitychange",visibility);window.removeEventListener("pointerdown",pointer);};
  },[]);
  return <output className="trial-perf-hud" aria-label="戰鬥效能" aria-live="off">
    {summary?`FPS ${summary.fps} · P95 ${summary.p95}ms · >50ms ${summary.over50} · Input max ${touch===null?"–":touch+"ms"}`:"FPS – · P95 – · >50ms – · Input max –"}
  </output>;
}
