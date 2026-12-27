import {createServer} from "vite";
import {chromium} from "@playwright/test";
import {existsSync,mkdirSync,writeFileSync} from "node:fs";
import {join} from "node:path";
import assert from "node:assert/strict";
const out="C:/Users/USER/AppData/Local/Temp/SwordCard121-idol";mkdirSync(out,{recursive:true});
const v=await createServer({server:{host:"127.0.0.1",port:5227,strictPort:true,watch:{ignored:["**/android/**","**/dist/**"]}}});let b;
try{
 await v.listen();b=await chromium.launch({headless:true,executablePath:existsSync(chromium.executablePath())?undefined:"C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"});
 const p=await b.newPage({viewport:{width:667,height:375},hasTouch:true,isMobile:true,reducedMotion:"reduce"});
 const errors=[];p.on("pageerror",e=>errors.push(e.message));
 await p.goto("http://127.0.0.1:5227/?trial=1&seed=42");
 await p.evaluate(()=>localStorage.setItem("xiaoyao.save.0","idol test unchanged"));
 await p.locator(".trial-option[data-kind=blade]").tap();
 for(let floor=1;floor<=2;floor++){
   for(let i=0;i<70;i++){
    if(!(await p.locator(".trial-battle").count()))break;
    if(await p.locator(".trial-end").isDisabled()){await p.waitForTimeout(100);continue;}
    const att=p.locator(".trial-hand .trial-card:not([disabled])").filter({hasText:/傷害|中毒/}).first(), any=p.locator(".trial-hand .trial-card:not([disabled])").first(),c=await att.count()?att:any;
    if(await c.count()){await c.tap();const foe=p.locator(".trial-foe.targetable").first();if(await foe.count())await foe.tap();}
    else await p.locator(".trial-end").tap();
   }
   await p.locator(".trial-loot-view").waitFor();await p.getByRole("button",{name:/拾取 \d+ 文/}).tap();
   await p.getByRole("button",{name:"查看卡牌獎勵"}).tap();await p.getByRole("button",{name:/略過/}).tap();await p.getByRole("button",{name:"繼續前進",exact:true}).tap();
 }
 await p.getByRole("button",{name:"闖古廟石階"}).tap();await p.locator('.trial-foe[data-sprite="idol"]').waitFor();
 await p.emulateMedia({reducedMotion:"no-preference"});
 await p.locator('.trial-motion-actor[data-sprite="idol"][data-ready=true]').waitFor();
 await p.evaluate(async()=>{
   const img=new Image();img.src="/assets/trial-v1/motion/action/idol-attack.webp";await img.decode();
   window.idolLog=[];const loop=()=>{
     const n=document.querySelector('.trial-foe .trial-action-pose[data-action-sprite="idol"]');
     if(n){const a={phase:n.dataset.attackPhase,pos:getComputedStyle(n).backgroundPosition,hp:document.querySelector(".trial-hero .trial-health")?.getAttribute("aria-valuenow"),hit:!!document.querySelector(".trial-hero .trial-impact.hit,.trial-hero .trial-impact.blocked")};
       if(JSON.stringify(a)!==JSON.stringify(window.idolLog.at(-1)))window.idolLog.push(a);}
     requestAnimationFrame(loop);
   };requestAnimationFrame(loop);
 });
 const cdp=await p.context().newCDPSession(p),shots=[];
 cdp.on("Page.screencastFrame",async e=>{await cdp.send("Page.screencastFrameAck",{sessionId:e.sessionId}).catch(()=>{});shots.push({data:e.data,time:e.metadata.timestamp});});
 await cdp.send("Page.startScreencast",{format:"jpeg",quality:74,maxWidth:667,maxHeight:375,everyNthFrame:1});
 for(let t=0;t<5;t++){
   if(await p.locator(".trial-loss-coach").count())break;
   await p.locator(".trial-end:not([disabled])").waitFor();await p.locator(".trial-end").tap();
   await p.locator(".trial-end:not([disabled]),.trial-loss-coach").first().waitFor();
   if(await p.evaluate(()=>window.idolLog.some(a=>a.phase==="impact"&&a.hit)))break;
 }
 await p.waitForTimeout(300);await cdp.send("Page.stopScreencast");
 shots.forEach((e,i)=>writeFileSync(join(out,`idol-${String(i).padStart(4,"0")}.jpg`),Buffer.from(e.data,"base64")));
 writeFileSync(join(out,"idol-times.json"),JSON.stringify(shots.map(e=>e.time)));
 const log=await p.evaluate(()=>window.idolLog);
 assert.ok(log.some(a=>a.phase==="windup"),JSON.stringify(log));assert.ok(log.some(a=>a.phase==="impact"&&a.hit),JSON.stringify(log));
 assert.equal(await p.evaluate(()=>localStorage.getItem("xiaoyao.save.0")),"idol test unchanged");
 assert.deepEqual(errors,[]);console.log(JSON.stringify({shortEliteViaTouch:true,log}));
}finally{await b?.close();await v.close();}
