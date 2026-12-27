import {createServer} from "vite";
import {chromium} from "@playwright/test";
import {existsSync,mkdirSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import assert from "node:assert/strict";
const dir=join(tmpdir(),"SwordCard119-loss");mkdirSync(dir,{recursive:true});
const v=await createServer({server:{host:"127.0.0.1",port:5218,strictPort:true},cacheDir:join(dir,"vite")});
let browser;
try{
 await v.listen();
 browser=await chromium.launch({headless:true,executablePath:existsSync(chromium.executablePath())?undefined:"C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"});
 const p=await browser.newPage({viewport:{width:667,height:375},isMobile:true,hasTouch:true,reducedMotion:"no-preference"});
 const tap=name=>p.getByRole("button",{name,exact:true}).tap();
 await p.goto("http://127.0.0.1:5218/?trial=1&seed=3");
 await p.evaluate(()=>localStorage.setItem("xiaoyao.save.0","story loss sentinel"));
 await tap("十一層遠征");await p.locator('.trial-option[data-kind=blade]').tap();await p.getByRole("button",{name:"開始試煉",exact:true}).tap();
 await p.locator('button[data-route-node]').first().tap();
 const lost=p.getByRole("heading",{name:"試煉結束"});
 let turns=0;
 await p.evaluate(()=>{window.fallLog=[];window.lethalLog=[];const loop=()=>{
   const lethal=document.querySelector('.trial-hero .trial-impact.hit[data-impact-size="lethal"]');if(lethal){const a={num:getComputedStyle(lethal).fontSize,rim:!!document.querySelector('.trial-hurt-rim[data-lethal="true"]'),hp:document.querySelector(".trial-hero .trial-health")?.getAttribute("aria-valuenow")};if(JSON.stringify(a)!==JSON.stringify(window.lethalLog.at(-1)))window.lethalLog.push(a);}
   const n=document.querySelector('.trial-hero .trial-action-pose[data-motion-clip="fall"]');
   if(n){const a={pos:getComputedStyle(n).backgroundPosition,hp:document.querySelector('.trial-hero .trial-health')?.getAttribute("aria-valuenow")};
     if(JSON.stringify(a)!==JSON.stringify(window.fallLog.at(-1)))window.fallLog.push(a);}
   requestAnimationFrame(loop);
 };requestAnimationFrame(loop);});
 const cdp=await p.context().newCDPSession(p),shots=[];let recording=false;
 cdp.on("Page.screencastFrame",async e=>{await cdp.send("Page.screencastFrameAck",{sessionId:e.sessionId}).catch(()=>{});shots.push({data:e.data,time:e.metadata.timestamp});});
 while(!(await lost.count())&&turns<30){
   await p.locator(".trial-end:not([disabled])").waitFor();
   const hp=Number(await p.locator(".trial-hero .trial-health").getAttribute("aria-valuenow"));
   if(!recording&&hp<=20){recording=true;await cdp.send("Page.startScreencast",{format:"jpeg",quality:72,maxWidth:667,maxHeight:375,everyNthFrame:1});}
   await tap("結束回合");turns++;
   await p.locator(".trial-end:not([disabled]),.trial-loss-coach").first().waitFor();
 }
 if(recording)await cdp.send("Page.stopScreencast");
 const fs=await import("node:fs");
 shots.forEach((x,i)=>fs.writeFileSync(join(dir,`fall-${String(i).padStart(4,"0")}.jpg`),Buffer.from(x.data,"base64")));
 fs.writeFileSync(join(dir,"fall-times.json"),JSON.stringify(shots.map(x=>x.time)));
 const log=await p.evaluate(()=>window.fallLog);
 const lethal=await p.evaluate(()=>window.lethalLog);assert.ok(lethal.some(a=>a.hp==="0"&&a.rim&&parseFloat(a.num)>=45),JSON.stringify(lethal));console.log("lethal feedback",JSON.stringify(lethal));
 assert.ok(log.some(x=>x.hp==="0"&&x.pos==="100% 100%"),JSON.stringify(log));assert.ok(new Set(log.map(x=>x.pos)).size>=3,JSON.stringify(log));
 console.log("authored fall at zero hp",JSON.stringify(log));
 await lost.waitFor();await p.locator('.trial-defeat-stage .trial-action-pose[data-motion-clip="fall"][data-held="true"]').waitFor();
 assert.equal(await p.locator('.trial-defeat-stage .trial-action-pose[data-held="true"]').evaluate(n=>getComputedStyle(n).backgroundPosition),"100% 100%");
 assert.ok(await p.locator(".trial-defeat-enemies .trial-motion-actor").count()>0);
 assert.match(await p.locator(".trial-loss-coach").innerText(),/敗因回顧[\s\S]*第 1 層[\s\S]*扣血 \d+[\s\S]*護體擋下 \d+/);await p.screenshot({path:join(dir,"loss.png")});
 assert.equal(await p.evaluate(()=>localStorage.getItem("swordcard.expedition.checkpoint.v1")),null);
 await tap("回開局換牌組");assert.equal(await p.getByRole("button",{name:"繼續遠征",exact:true}).count(),0);
 await p.locator('.trial-option[data-kind=talisman]').tap();await tap("開始試煉");await p.locator('button[data-route-node]').first().tap();
 assert.equal(await p.locator('.trial-hero .trial-health b').innerText(),"62/62");
 assert.equal(await p.evaluate(()=>localStorage.getItem("xiaoyao.save.0")),"story loss sentinel");
 console.log("Loss via ordinary touch UI after "+turns+" end turns, no resume, retry with other build has full HP, formal save unchanged.");
}finally{await browser?.close();await v.close();}
