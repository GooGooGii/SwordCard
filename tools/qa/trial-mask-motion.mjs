import { createServer } from "vite";
import { chromium } from "@playwright/test";
import { existsSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";

const out=join(tmpdir(),"SwordCard119-mask");
mkdirSync(out,{recursive:true});
const oldRoot=join(tmpdir(),"SwordCard12-static","assets","public");
const config={host:"127.0.0.1",strictPort:true,watch:{ignored:["**/android/**","**/dist/**"]}};
const v=await createServer({server:{...config,port:5221},cacheDir:join(out,"vite")});
const old=false&&await createServer({configFile:false,root:oldRoot,server:{...config,port:5222},cacheDir:join(out,"vite-old")});
let browser;
try{
  await v.listen();if(old)await old.listen();
  browser=await chromium.launch({headless:true,executablePath:existsSync(chromium.executablePath())?undefined:"C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"});
  const errors=[];
  const open=async(port,reducedMotion="no-preference")=>{
    const p=await browser.newPage({viewport:{width:844,height:390},hasTouch:true,isMobile:true,reducedMotion});
    p.setDefaultTimeout(5000);p.on("pageerror",e=>errors.push(e.message));
    await p.goto("http://127.0.0.1:"+port+"/?trial=1&seed=3");
    await p.locator(".trial-option[data-kind=blade]").click();
    return p;
  };
  const shot=(p,name)=>p.screenshot({path:join(out,name+".png"),timeout:2500});
  const hp=(p,who=".trial-hero")=>p.locator(who+" .trial-health").getAttribute("aria-valuenow").then(Number);
  const end=p=>p.locator(".trial-end");
  const attack=p=>p.locator(".trial-hand .trial-card:not([disabled])").filter({hasText:/(?:造成 \d+ 點傷害|傷害 \d+)/}).first();
  const reward=p=>p.locator(".trial-reward-view");
  const loot=p=>p.locator(".trial-loot-view");
  const waitIdle=p=>p.locator(".trial-end:not([disabled]),.trial-reward-view,.trial-loot-view").first().waitFor();
  async function toMask(p,{trackLethal=false}={}){
    if(trackLethal)await p.evaluate(()=>{
      window.swordLethal={card:false,zero:false,fall:false};
      const obs=new MutationObserver(()=>{
        if(document.querySelector(".trial-play-flash"))window.swordLethal.card=true;
        if(document.querySelector('.trial-foe .trial-health[aria-valuenow="0"]')&&!document.querySelector(".trial-reward-view,.trial-loot-view")){
          window.swordLethal.zero=document.querySelector(".trial-end")?.disabled===true;
          if(document.querySelector('.trial-foe img[data-fx="fall"]'))window.swordLethal.fall=true;
        }
      });
      obs.observe(document.querySelector("main.trial"),{attributes:true,childList:true,subtree:true});
      window.swordLethalObs=obs;
    });
    for(let i=0;i<20;i++){
      await waitIdle(p);
      if(await reward(p).count()||await loot(p).count())break;
      if(await attack(p).count()){
        await attack(p).click();await p.locator(".trial-foe.targetable").click();
      }else await end(p).click();
    }
    const hasLoot=!!(await loot(p).count());
    if(hasLoot){
      await p.getByRole("button",{name:/拾取 \d+ 文/}).click();
      await p.getByRole("button",{name:"查看卡牌獎勵"}).click();
    }
    await reward(p).waitFor();
    assert.equal(await reward(p).count(),1);
    if(trackLethal)assert.deepEqual(await p.evaluate(()=>{window.swordLethalObs.disconnect();return window.swordLethal;}),{card:true,zero:true,fall:true});
    await p.getByRole("button",{name:/略過/}).click();
    if(hasLoot)await p.getByRole("button",{name:"繼續前進",exact:true}).click();
    await p.locator('.trial-intent').waitFor();
    assert.match(await p.locator(".trial-intent").innerText(),/5.*2/);
    const guard=p.locator(".trial-hand .trial-card:not([disabled])").filter({hasText:/(?:獲得 \d+ 點護體|護體 \d+)/}).first();
    await guard.click();await waitIdle(p);
    assert.match(await p.locator(".trial-hero .trial-block").innerText(),/6/);
  }
  const p=await open(5221);
  await toMask(p,{trackLethal:true});
  const before=await hp(p);
  await p.evaluate(()=>{
    window.maskLog=[];const loop=()=>{
      const n=document.querySelector('.trial-foe .trial-action-pose[data-action-sprite="mask"]');
      if(n){const a={phase:n.dataset.attackPhase,pos:getComputedStyle(n).backgroundPosition,hp:document.querySelector('.trial-hero .trial-health')?.getAttribute('aria-valuenow'),hit:!!document.querySelector(".trial-hero .trial-impact.hit,.trial-hero .trial-impact.blocked"),rim:!!document.querySelector(".trial-hurt-rim"),num:document.querySelector(".trial-hero .trial-impact.hit")?getComputedStyle(document.querySelector(".trial-hero .trial-impact.hit")).fontSize:null};
        if(JSON.stringify(a)!==JSON.stringify(window.maskLog.at(-1)))window.maskLog.push(a);}
      requestAnimationFrame(loop);
    };requestAnimationFrame(loop);
  });
  const cdp=await p.context().newCDPSession(p),shots=[];
  cdp.on("Page.screencastFrame",async e=>{await cdp.send("Page.screencastFrameAck",{sessionId:e.sessionId}).catch(()=>{});shots.push({data:e.data,time:e.metadata.timestamp});});
  await cdp.send("Page.startScreencast",{format:"jpeg",quality:74,maxWidth:844,maxHeight:390,everyNthFrame:1});
  await p.waitForTimeout(300);await end(p).click();await waitIdle(p);await p.waitForTimeout(400);
  await cdp.send("Page.stopScreencast");
  const log=await p.evaluate(()=>window.maskLog);
  assert.ok(log.some(a=>a.phase==="windup"),JSON.stringify(log));
  assert.ok(log.some(a=>a.phase==="impact"&&a.hit),JSON.stringify(log));
  assert.ok(log.some(a=>a.phase==="impact2"&&a.hit&&a.rim&&parseFloat(a.num)>=30),JSON.stringify(log));
  assert.ok(log.some(a=>a.phase==="impact"&&a.hit&&!a.rim),JSON.stringify(log));
  assert.equal(await hp(p),before-4);
  const fs=await import("node:fs");
  shots.forEach((e,i)=>fs.writeFileSync(join(out,`mask-${String(i).padStart(4,"0")}.jpg`),Buffer.from(e.data,"base64")));
  fs.writeFileSync(join(out,"mask-times.json"),JSON.stringify(shots.map(e=>e.time)));
  console.log(JSON.stringify({mask:log,hpBefore:before,hpAfter:await hp(p),errors}));
  assert.deepEqual(errors,[]);
  await p.close();
}finally{await browser?.close();await v.close();if(old)await old.close();}
