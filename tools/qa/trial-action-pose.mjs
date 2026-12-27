import {createServer} from "vite";
import {chromium} from "@playwright/test";
import {mkdirSync,existsSync,writeFileSync} from "node:fs";
import {join} from "node:path";
import assert from "node:assert/strict";
const out="C:/Users/USER/AppData/Local/Temp/SwordCard-118-motion";
mkdirSync(out,{recursive:true});
const server=await createServer({server:{host:"127.0.0.1",port:5196,strictPort:true,watch:{ignored:["**/android/**","**/dist/**"]}}});
let browser;
try{
await server.listen();
browser=await chromium.launch({headless:true,executablePath:existsSync(chromium.executablePath())?undefined:"C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"});
for(const [width,height,reducedMotion] of [[667,375,"no-preference"],[844,390,"no-preference"],[667,375,"reduce"]]){
 const p=await browser.newPage({viewport:{width,height},hasTouch:true,isMobile:true,reducedMotion});
 const errors=[];p.on("pageerror",e=>errors.push(String(e)));
 await p.goto("http://127.0.0.1:5196/?trial=1&seed=3");
 await p.locator(".trial-option[data-kind=blade]").click();
 await p.locator(".trial-motion-actor[data-ready=true]").nth(1).waitFor();
 await p.evaluate(async()=>{await Promise.all(["hero","sprout"].map(async s=>{const im=new Image();im.src="/assets/trial-v1/motion/action/"+s+"-attack.webp";await im.decode();}));});
 await p.waitForTimeout(200);
 const rect=()=>p.locator(".trial-stage,.trial-hero,.trial-combat-head,.trial-motion-actor").evaluateAll(nodes=>nodes.map(n=>{const r=n.getBoundingClientRect();return [r.x,r.y,r.width,r.height]}));
 const before=await rect();
 await p.evaluate(()=>{
   window.motionLog=[];const loop=()=>{
      const actors=[...document.querySelectorAll(".trial-action-pose")].map(n=>({
        sprite:n.parentElement.dataset.sprite,phase:n.dataset.attackPhase,xy:getComputedStyle(n).backgroundPosition,
        reaction:!!document.querySelector(".trial-impact.hit,.trial-impact.blocked"),
        hp:document.querySelector(".trial-hero .trial-health")?.getAttribute("aria-valuenow")
      }));
      for(const a of actors)if(JSON.stringify(a)!==JSON.stringify(window.motionLog.at(-1)))window.motionLog.push(a);
      requestAnimationFrame(loop);
   };requestAnimationFrame(loop);
 });
 const atk=p.locator(".trial-hand .trial-card:not([disabled])").filter({hasText:/傷害 \d+/}).first();
 await atk.click();
 const record=process.env.SWORDCARD_RECORD==="1"&&width===667&&reducedMotion==="no-preference";
 let cdp;const recorded=[];
 if(record){
   cdp=await p.context().newCDPSession(p);
   cdp.on("Page.screencastFrame",async e=>{
     await cdp.send("Page.screencastFrameAck",{sessionId:e.sessionId}).catch(()=>{});
     recorded.push({data:e.data,time:e.metadata.timestamp});
   });
   await cdp.send("Page.startScreencast",{format:"jpeg",quality:72,maxWidth:width,maxHeight:height,everyNthFrame:1});
 }
 await p.waitForTimeout(record?450:0);
 await p.locator(".trial-foe.targetable").click();
 await p.locator(".trial-end:not([disabled])").waitFor();
 await p.waitForTimeout(record?450:0);
 await p.locator(".trial-end").click();
 await p.locator(".trial-end:not([disabled])").waitFor();
 await p.waitForTimeout(record?400:0);
 await p.locator(".trial-end").click();
 await p.locator(".trial-end:not([disabled])").waitFor();
 if(record){
   await p.waitForTimeout(800);
   await cdp.send("Page.stopScreencast");
   for(let i=0;i<recorded.length;i++)writeFileSync(join(out,`shot-${String(i).padStart(4,"0")}.jpg`),Buffer.from(recorded[i].data,"base64"));
   writeFileSync(join(out,"shot-times.json"),JSON.stringify(recorded.map(e=>e.time)));
 }
 const log=await p.evaluate(()=>window.motionLog);
 console.log(JSON.stringify({width,reducedMotion,log}));
 if(reducedMotion==="reduce")assert.equal(log.length,0);
 else for(const sprite of ["hero","sprout"]){
   assert.ok(log.some(x=>x.sprite===sprite&&x.phase==="windup"),JSON.stringify(log));
   assert.ok(log.some(x=>x.sprite===sprite&&x.phase==="impact"&&x.reaction),JSON.stringify(log));
   const wind=log.filter(x=>x.sprite===sprite&&x.phase==="windup");
   const hit=log.filter(x=>x.sprite===sprite&&x.phase==="impact");
   console.log("actual rendered positions",sprite,"windup",new Set(wind.map(x=>x.xy)).size,"impact",new Set(hit.map(x=>x.xy)).size);
   assert.ok(wind.some(x=>x.xy.startsWith("33.3333%")||x.xy.startsWith("66.6667%")),JSON.stringify(wind));
   assert.ok(hit.some(x=>x.xy==="100% 0%"&&x.reaction),JSON.stringify(hit));
 }
 assert.deepEqual(await rect(),before);
 assert.deepEqual(errors,[]);
 console.log(JSON.stringify({width,height,reducedMotion,log,geometryStable:true}));
 await p.close();
}
// Deterministic visual inspection of the entire attack clip on actual combat
// phase: hold only the QA clock; the shipping animation uses real time.
const inspect=await browser.newPage({viewport:{width:667,height:375},hasTouch:true,isMobile:true});
await inspect.goto("http://127.0.0.1:5196/?trial=1&seed=3");
await inspect.locator(".trial-option[data-kind=blade]").tap();
await inspect.locator(".trial-motion-actor[data-ready=true]").nth(1).waitFor();
await inspect.waitForTimeout(350);
await inspect.locator(".trial-hand .trial-card:not([disabled])").filter({hasText:/傷害 \d+/}).first().tap();
await inspect.clock.install();
await inspect.clock.pauseAt(new Date(Date.now()+150));
await inspect.locator(".trial-foe.targetable").tap();
await inspect.locator(".trial-action-pose[data-attack-phase=windup]").waitFor();
await inspect.clock.runFor(225);
const node=inspect.locator(".trial-hero .trial-action-pose[data-attack-phase=impact]");
await node.waitFor();
assert.equal(await inspect.locator(".trial-foe .trial-impact.hit").count(),1);
const states=[];
for(const progress of [.03,.6,.85]){
  const pos=await node.evaluate((n,q)=>{const a=n.getAnimations().find(a=>a.animationName==="trial-action-impact");if(!a)throw new Error("animation missing");a.pause();a.currentTime=Number(a.effect.getTiming().duration)*q;return getComputedStyle(n).backgroundPosition;},progress);
  await inspect.screenshot({path:join(out,`hero-pose-${Math.round(progress*100)}.png`)});
  states.push(pos);
}
assert.equal(new Set(states).size,3,JSON.stringify(states));
console.log("deterministic strike/follow/recovery positions",JSON.stringify(states));
await inspect.close();
}finally{await browser?.close();await server.close();}
