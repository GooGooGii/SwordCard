import { createServer } from "vite";
import { chromium } from "@playwright/test";
import { existsSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";

const out=join(tmpdir(),"SwordCard110-resume");mkdirSync(out,{recursive:true});
const v=await createServer({server:{host:"127.0.0.1",port:5207,strictPort:true},cacheDir:join(out,"vite")});
let browser;
try{
  await v.listen();
  browser=await chromium.launch({headless:true,executablePath:existsSync(chromium.executablePath())?undefined:"C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"});
  const p=await browser.newPage({viewport:{width:667,height:375},hasTouch:true,isMobile:true,reducedMotion:"reduce"});
  p.setDefaultTimeout(8000);
  const key="swordcard.expedition.checkpoint.v1";
  const errors=[];p.on("pageerror",e=>errors.push(e.message));
  const btn=name=>p.getByRole("button",{name,exact:true});
  const snapshot=()=>p.evaluate(k=>localStorage.getItem(k),key);
  const hp=()=>p.locator(".trial-hud-life").innerText();
  const shot=name=>p.screenshot({path:join(out,name+".png")});
  await p.goto("http://127.0.0.1:5207/?trial=1&seed=3");
  await p.evaluate(()=>localStorage.setItem("xiaoyao.save.0","unrelated save stays intact"));
  await btn("十一層遠征").tap();
  await p.locator(".trial-option[data-kind=blade]").tap();await btn("開始試煉").tap();
  await p.locator("button[data-route-node]").first().tap();
  await btn("結束回合").tap();
  const previousHp=await hp(),raw=await snapshot();
  assert.ok(raw);
  await p.reload();
  await btn("繼續遠征").waitFor();
  const box=await btn("繼續遠征").boundingBox();
  assert.ok(box&&box.height>=44&&box.y>=0&&box.y+box.height<375);
  const seedBox=await p.locator(".trial-seed").boundingBox();
  assert.ok(seedBox&&seedBox.y+seedBox.height<=375,"the seed control remains visible on a short landscape screen");
  await shot("resume-offer");
  await btn("十一層遠征").tap();await p.locator(".trial-option[data-kind=talisman]").tap();await p.getByRole("button",{name:"開始試煉",exact:true}).tap();
  await btn("取消").tap();assert.equal(await snapshot(),raw);
  await btn("繼續遠征").tap();assert.equal(await hp(),previousHp);
  assert.equal(JSON.parse(await snapshot()).version,2);
  assert.equal(JSON.parse(await snapshot()).state.battle.turn,2);
  const loot=p.locator(".trial-loot-view");
  for(let i=0;i<30&&!(await loot.count());i++){
    const attack=p.locator(".trial-hand .trial-card:not([disabled])").filter({hasText:/傷害 \d+/}).first();
    if(await attack.count()){await attack.tap();await p.locator(".trial-foe.targetable").first().tap();}
    else await btn("結束回合").tap();
  }
  await btn("拾取 16 文").tap();
  await p.reload();await btn("繼續遠征").tap();
  assert.equal(await btn("拾取 16 文").count(),0);
  assert.equal(Number((await p.locator(".trial-hud-gold").innerText()).match(/\d+/)?.[0]),16);
  await btn("查看卡牌獎勵").tap();
  await p.locator(".trial-reward .trial-card").first().tap();
  await p.reload();await btn("繼續遠征").tap();
  assert.equal(await btn("查看卡牌獎勵").count(),0);
  assert.ok(await p.getByRole("button",{name:"目前牌組 11 張"}).count());
  await shot("resumed-reward");
  const after=await snapshot();
  await p.reload();await btn("七戰短局").tap();await p.locator(".trial-option[data-kind=blade]").tap();
  await p.locator(".trial-battle").waitFor();assert.equal(await snapshot(),after);
  await p.reload();await btn("十一層遠征").tap();await p.locator(".trial-option[data-kind=talisman]").tap();await p.getByRole("button",{name:"開始試煉",exact:true}).tap();
  await btn("開始新遠征").tap();
  assert.equal(JSON.parse(await snapshot()).state.build,"talisman");
  assert.deepEqual(JSON.parse(await snapshot()).state.expedition.path,[]);
  assert.equal(await p.evaluate(()=>localStorage.getItem("xiaoyao.save.0")),"unrelated save stays intact");
  assert.deepEqual(errors,[]);
  console.log("667×375: saved battle and rewarded resources survived reload; no duplicate coins/cards; short and story saves unchanged; replacement explicitly confirmed.");

  const live=await browser.newPage({viewport:{width:844,height:390},hasTouch:true,isMobile:true,reducedMotion:"no-preference"});
  live.setDefaultTimeout(8000);
  const use=name=>live.getByRole("button",{name,exact:true}).tap();
  await live.goto("http://127.0.0.1:5207/?trial=1&seed=3");
  await use("十一層遠征");await live.locator(".trial-option[data-kind=blade]").tap();await live.getByRole("button",{name:"開始試煉",exact:true}).tap();
  await live.locator("button[data-route-node]").first().tap();
  const foe=live.locator(".trial-foe").first();
  const readFoe=async()=>Number((await foe.getAttribute("aria-label")).match(/生命 (\d+)/)?.[1]);
  const beforeHp=await readFoe();
  await live.locator(".trial-hand .trial-card:not([disabled])").filter({hasText:/傷害 \d+/}).first().tap();
  // Use a click and immediate reload in the same renderer task. The card can
  // still be animating, but the one logical action must already be durable.
  await foe.evaluate(e=>{e.click();location.reload();});
  await use("繼續遠征");
  assert.ok((await readFoe())<beforeHp);
  assert.equal(await live.locator(".trial-qi").getAttribute("aria-label"),"真氣 2 / 3");
  await use("試煉選單");await use("離開試煉");
  await use("十里坡試煉");await use("繼續遠征");
  assert.equal(await live.locator(".trial-qi").getAttribute("aria-label"),"真氣 2 / 3");
  await live.screenshot({path:join(out,"resume-after-animation.png")});
  console.log("844×390: closing during card animation saved exactly one action; title-screen return resumes the same spent qi.");
}finally{await browser?.close();await v.close();}
