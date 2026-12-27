import {createServer} from "vite";
import {chromium} from "@playwright/test";
import {mkdirSync,existsSync} from "node:fs";
import {join} from "node:path";
import assert from "node:assert/strict";
const out=process.env.MOTION_OUT||"C:/Users/USER/AppData/Local/Temp/SwordCard-117-motion";
mkdirSync(out,{recursive:true});
const server=await createServer({server:{host:"127.0.0.1",port:5194,strictPort:true,watch:{ignored:["**/android/**","**/dist/**"]}}});
let browser;
try{
await server.listen();
browser=await chromium.launch({headless:true,executablePath:existsSync(chromium.executablePath())?undefined:"C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"});
for(const [width,height,reducedMotion] of [[667,375,"no-preference"],[844,390,"no-preference"],[667,375,"reduce"]]){
 const p=await browser.newPage({viewport:{width,height},hasTouch:true,isMobile:true,reducedMotion});
 const errors=[];p.on("pageerror",e=>errors.push(String(e)));
 await p.goto("http://127.0.0.1:5194/?trial=1&seed=3");
 await p.locator(".trial-option[data-kind=blade]").click();
 await p.locator(".trial-motion-actor[data-ready=true]").nth(1).waitFor();
 const pose=()=>p.locator(".trial-motion-atlas").evaluateAll(nodes=>nodes.map(n=>getComputedStyle(n).backgroundPositionX));
 const rect=()=>p.locator(".trial-stage,.trial-hero,.trial-combat-head,.trial-motion-actor").evaluateAll(nodes=>nodes.map(n=>{const r=n.getBoundingClientRect();return [r.x,r.y,r.width,r.height]}));
 const a=await pose(), r=await rect();
 await p.waitForTimeout(380);
 const b=await pose();
 assert.deepEqual(await rect(),r);
 if(reducedMotion==="reduce")assert.deepEqual(a,b);
 else {assert.notDeepEqual(a,b);assert.equal(a.length,2);}
 await p.screenshot({path:join(out,`battle-${width}-${reducedMotion}.png`)});
 await p.evaluate(()=>{
   window.clips=[];const obs=new MutationObserver(()=>{
   const a=[...document.querySelectorAll(".trial-motion-actor")].map(n=>n.dataset.clip);
   if(JSON.stringify(a)!==JSON.stringify(window.clips.at(-1)))window.clips.push(a);
   });obs.observe(document.querySelector(".trial-battle"),{subtree:true,attributes:true,childList:true});window.motionObs=obs;
 });
 const attack=p.locator(".trial-hand .trial-card:not([disabled])").filter({hasText:/傷害 \d+/}).first();
 await attack.click();
 const record=width===667&&reducedMotion==="no-preference";
 let capturing;
 if(record){
   capturing=(async()=>{for(let i=0;i<60;i++){
     await p.screenshot({path:join(out,`capture-${String(i).padStart(3,"0")}.png`)});
     await p.waitForTimeout(15);
   }})();
   await p.waitForTimeout(550);
 }
 await p.locator(".trial-foe.targetable").click();
 await p.locator(".trial-end:not([disabled])").waitFor();
 const clips=await p.evaluate(()=>window.clips);
 if(reducedMotion!=="reduce"){
 assert.ok(clips.some(a=>a[0]==="attack"),JSON.stringify(clips));
 assert.ok(clips.some(a=>a[1]==="hit"),JSON.stringify(clips));
 }
 assert.equal(errors.length,0,errors.join("\n"));
 console.log(JSON.stringify({width,height,reducedMotion,idleBefore:a,idleAfter:b,clips,rect:r}));
 if(record){
   await p.waitForTimeout(800);
   const guard=p.locator(".trial-hand .trial-card:not([disabled])").filter({hasText:/護體 \d+/}).first();
   if(await guard.count()){await guard.click();await p.locator(".trial-end:not([disabled])").waitFor();}
   await p.waitForTimeout(500);
   await p.locator(".trial-end").click();
   await capturing;
   await p.locator(".trial-end:not([disabled])").waitFor();
 }
 await p.close();
}
}finally{await browser?.close();await server.close();}
