import {preview} from "vite";
import {chromium} from "@playwright/test";
import {existsSync,mkdirSync,writeFileSync} from "node:fs";
import {join} from "node:path";
import assert from "node:assert/strict";
const out="C:/Users/USER/AppData/Local/Temp/SwordCard120-bench";
mkdirSync(out,{recursive:true});
const server=await preview({preview:{host:"127.0.0.1",port:5225,strictPort:true}});
let browser;
const rows=[];
try{
 browser=await chromium.launch({headless:true,executablePath:existsSync(chromium.executablePath())?undefined:"C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"});
 for(const [width,height,kind] of [[667,375,"background"],[667,375,"transform"],[667,375,"transform"],[667,375,"background"],[844,390,"background"],[844,390,"transform"]]){
  const p=await browser.newPage({viewport:{width,height},deviceScaleFactor:2,hasTouch:true,isMobile:true,reducedMotion:"no-preference"});
  const errors=[];p.on("pageerror",e=>errors.push(String(e)));
  await p.goto("http://127.0.0.1:5225/?trial=1&seed=3");
  await p.locator(".trial-option[data-kind=blade]").tap();
  await p.locator(".trial-motion-actor[data-ready=true]").nth(1).waitFor();
  if(kind==="transform")await p.evaluate(()=>{
   const s=document.createElement("style");
   s.textContent=`
   .trial-motion-atlas.bench-transform{overflow:hidden;animation:none!important;background-image:none!important}
   .trial-motion-atlas.bench-transform>img{position:absolute;left:0;top:0;width:800%;height:600%;max-width:none;pointer-events:none;will-change:transform;animation:bench-translate var(--motion-duration) steps(1,end) var(--motion-delay) 1 both}
   .trial-motion-atlas.bench-transform[data-motion-clip=idle]>img{animation-iteration-count:infinite}
   @keyframes bench-translate{0%{transform:translate3d(0,var(--bench-y),0)}12.5%{transform:translate3d(-12.5%,var(--bench-y),0)}25%{transform:translate3d(-25%,var(--bench-y),0)}37.5%{transform:translate3d(-37.5%,var(--bench-y),0)}50%{transform:translate3d(-50%,var(--bench-y),0)}62.5%{transform:translate3d(-62.5%,var(--bench-y),0)}75%{transform:translate3d(-75%,var(--bench-y),0)}87.5%,100%{transform:translate3d(-87.5%,var(--bench-y),0)}}`;
   document.head.append(s);
   const apply=()=>{
     for(const n of document.querySelectorAll(".trial-motion-atlas:not(.bench-transform)")){
       const url=n.style.backgroundImage.match(/url\(["']?(.*?)["']?\)/)?.[1];if(!url)continue;
       n.classList.add("bench-transform");
       const img=new Image();img.src=url;img.alt="";
       img.style.setProperty("--bench-y",-(Number.parseFloat(n.style.getPropertyValue("--motion-row"))/20)*100/6+"%");
       n.append(img);
     }
   };
   apply();new MutationObserver(apply).observe(document.querySelector(".trial-battle"),{subtree:true,childList:true});
  });
  await p.waitForTimeout(650);
  const before=await p.locator(".trial-stage,.trial-motion-actor,.trial-combat-head").evaluateAll(ns=>ns.map(n=>{const r=n.getBoundingClientRect();return [r.x,r.y,r.width,r.height]}));
  // Measure actual render cadence with no screen capture or dev HMR.
  const measure=async ms=>p.evaluate(ms=>new Promise(resolve=>{
    const times=[],longs=[];let obs;
    if(PerformanceObserver.supportedEntryTypes.includes("longtask")){obs=new PerformanceObserver(e=>longs.push(...e.getEntries().map(x=>x.duration)));obs.observe({type:"longtask"});}
    let start,prev;
    const tick=t=>{if(start===undefined)start=t;if(prev!==undefined)times.push(t-prev);prev=t;if(t-start<ms)requestAnimationFrame(tick);else{obs?.disconnect();times.sort((a,b)=>a-b);resolve({n:times.length,avg:times.reduce((a,b)=>a+b,0)/times.length,p95:times[Math.floor(times.length*.95)],over50:times.filter(x=>x>50).length,longs});}};
    requestAnimationFrame(tick);
  }),ms);
  const idle=await measure(2400);
  const during=measure(2500);
  const attack=p.locator(".trial-hand .trial-card:not([disabled])").filter({hasText:/傷害 \d+/}).first();
  await attack.tap();await p.locator(".trial-foe.targetable").tap();await p.locator(".trial-end:not([disabled])").waitFor();
  const combat=await during;
  const after=await p.locator(".trial-stage,.trial-motion-actor,.trial-combat-head").evaluateAll(ns=>ns.map(n=>{const r=n.getBoundingClientRect();return [r.x,r.y,r.width,r.height]}));
  assert.deepEqual(after,before);assert.deepEqual(errors,[]);
  await p.screenshot({path:join(out,`${width}-${kind}-${rows.length}.png`)});
  rows.push({width,height,dpr:2,kind,idle,combat,geometryStable:true});console.log(JSON.stringify(rows.at(-1)));await p.close();
 }
 writeFileSync(join(out,"frame-bench.json"),JSON.stringify(rows,null,2));
}finally{await browser?.close();await new Promise(r=>server.httpServer.close(r));}
