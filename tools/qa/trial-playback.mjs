import { createServer } from "vite";
import { chromium } from "@playwright/test";
import { existsSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";

const out=join(tmpdir(),"SwordCard13-playback");
mkdirSync(out,{recursive:true});
const oldRoot=join(tmpdir(),"SwordCard12-static","assets","public");
const config={host:"127.0.0.1",strictPort:true,watch:{ignored:["**/android/**","**/dist/**"]}};
const v=await createServer({server:{...config,port:5197},cacheDir:join(out,"vite")});
const old=existsSync(join(oldRoot,"index.html"))&&await createServer({configFile:false,root:oldRoot,server:{...config,port:5198},cacheDir:join(out,"vite-old")});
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
  const p=await open(5197);
  await toMask(p,{trackLethal:true});
  const before=await hp(p);
  await p.evaluate(()=>{
    window.swordTimeline=[];
    const obs=new MutationObserver(()=>{
      const b=document.querySelector(".trial-battle");
      const value=[b?.dataset.beat??"idle",document.querySelector(".trial-hero .trial-health")?.getAttribute("aria-valuenow"),
        document.querySelector(".trial-hero .trial-impact")?.textContent??"",document.querySelector(".trial-turn-banner")?.textContent??"",
        document.querySelector(".trial-end")?.disabled];
      if(JSON.stringify(value)!==JSON.stringify(window.swordTimeline.at(-1)))window.swordTimeline.push(value);
    });
    obs.observe(document.querySelector(".trial-battle"),{attributes:true,childList:true,subtree:true,characterData:true});
    window.swordObs=obs;
  });
  await p.clock.install();
  await p.clock.pauseAt(new Date(Date.now()+250));
  await end(p).click();
  await p.getByText("敵方回合",{exact:true}).waitFor();
  assert.equal(await end(p).isDisabled(),true);
  // A second event during playback, including a synthetic UI click, cannot run a second command.
  await end(p).dispatchEvent("click");
  await p.clock.runFor(190);await p.locator(".trial-turn-banner.maneuver").waitFor();
  const banner=await p.locator(".trial-turn-banner.maneuver").boundingBox();assert.ok(banner&&banner.x>=0&&banner.x+banner.width<=844&&Math.abs(banner.x+banner.width/2-422)<2,JSON.stringify(banner));
  await p.locator('.trial-foe .trial-action-pose[data-attack-phase="windup"]').waitFor();
  await p.clock.runFor(145);
  assert.equal(await p.locator('.trial-hero .trial-impact.blocked').count(),1,JSON.stringify(await p.evaluate(()=>window.swordTimeline)));
  assert.equal(await p.locator('.trial-foe .trial-action-pose[data-attack-phase="impact"]').count(),1);
  await shot(p,"19-first-slash");
  await shot(p,"13-first-block");
  await p.clock.runFor(175);
  assert.equal(await p.locator('.trial-hero .trial-impact.hit').count(),1,JSON.stringify(await p.evaluate(()=>window.swordTimeline)));
  assert.equal(await p.locator('.trial-foe .trial-action-pose[data-attack-phase="impact2"]').count(),1);
  await shot(p,"19-second-cut");
  await shot(p,"13-second-hit");
  await p.clock.runFor(175);await p.getByText(/第 \d+ 回合・我方/).waitFor();await shot(p,"13-friendly");
  await p.clock.runFor(240);
  await waitIdle(p);
  assert.equal(await hp(p),before-4);
  const timeline=await p.evaluate(()=>{window.swordObs.disconnect();return window.swordTimeline;});
  const beats=timeline.filter(x=>x[0]!=="idle");
  assert.deepEqual(beats.map(x=>x[0]),["enemy","enemy","blocked","hit","friendly"]);
  assert.equal(beats[2][1],String(before));assert.match(beats[2][2],/擋下 5/);
  assert.equal(beats[3][1],String(before-4));assert.match(beats[3][2],/−4.*擋下 1/);
  assert.ok(beats.every(x=>x[4]));assert.equal(timeline.at(-1)[4],false);

  if(old){
    const legacy=await open(5198);await toMask(legacy);
    assert.equal(await hp(legacy),before);
    await end(legacy).click();
    await legacy.locator(".trial-hero .trial-impact.hit").waitFor();
    await shot(legacy,"12-merged");
    assert.equal(await hp(legacy),before-4);
    await legacy.close();
  }
  const reduced=await open(5197,"reduce");
  await toMask(reduced);await end(reduced).click();await waitIdle(reduced);
  assert.equal(await reduced.locator(".trial-battle").getAttribute("data-beat"),null);
  assert.equal(await hp(reduced),before-4);
  const viewport=await p.locator("main.trial").evaluate(e=>[e.clientWidth,e.clientHeight,e.scrollHeight]);
  assert.deepEqual(viewport,[844,390,390]);assert.deepEqual(errors,[]);
  console.log(JSON.stringify({centeredCard:true,lethalHitBeforeReward:true,multiHit:beats,fastPressSpendsOnce:true,
    friendlyUnlocked:true,reducedMotion:true,oldBuildCompared:!!old,viewport,errors}));
}finally{await browser?.close();await v.close();if(old)await old.close();}
