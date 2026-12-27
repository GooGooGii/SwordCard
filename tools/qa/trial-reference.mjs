import { createServer } from "vite";
import { chromium } from "@playwright/test";
import { existsSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve, join } from "node:path";
import assert from "node:assert/strict";
const out = resolve(process.argv[2] ?? tmpdir());
mkdirSync(out,{recursive:true});
const v = await createServer({ server: { host:"127.0.0.1",port:5196,strictPort:true,watch:{ignored:["**/android/**","**/dist/**"]} },cacheDir:join(tmpdir(),"sword-reference-12") });
let b;
try {
  await v.listen();
  b=await chromium.launch({headless:true,executablePath:existsSync(chromium.executablePath())?undefined:"C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"});
  const p=await b.newPage({viewport:{width:844,height:390},hasTouch:true,isMobile:true, deviceScaleFactor:1});
  p.setDefaultTimeout(5500);
  const errors=[];p.on("pageerror",e=>errors.push(e.message));
  await p.goto("http://127.0.0.1:5196/");
  await p.evaluate(()=>localStorage.setItem("xiaoyao.save.0",JSON.stringify({test:"unchanged"})));
  const start=async()=>{await p.goto("http://127.0.0.1:5196/?trial=1&seed=42");await p.locator(".trial-option[data-kind=blade]").click();await p.locator(".trial-card").first().waitFor();};
  await start();
  const cards=()=>p.locator(".trial-hand .trial-card").count();
  const qi=()=>p.locator(".trial-qi b").innerText();
  const point=async l=>{const q=await l.boundingBox();return {x:q.x+q.width*.36,y:q.y+q.height*.32};};
  const attack=()=>p.locator(".trial-hand .trial-card:not([disabled])").filter({hasText:/(?:造成 \d+ 點傷害|傷害 \d+)/}).first();
  const enemy=p.locator(".trial-foe").first();
  const initial=await cards();
  const box = async (selector) => (await p.locator(selector).boundingBox());
  const handBox=await box(".trial-hand"), qiBox=await box(".trial-qi"), eBox=await box(".trial-end");
  const center=(r)=>(r.x+r.width/2)/844;
  assert.ok(Math.abs(center(handBox)-.5)<.02 && center(qiBox)<.18 && center(eBox)>.8);
  const hb=await box(".trial-foe .trial-health"), it=await box(".trial-foe .trial-intent"), foeImg=await box(".trial-foe img");
  assert.ok(it.y+it.height<=foeImg.y+1 && hb.y>=foeImg.y+foeImg.height-1);
  const pointer=await point(attack());
  await p.mouse.move(pointer.x,pointer.y);await p.mouse.down();await p.mouse.move(pointer.x,pointer.y-40,{steps:8});
  await p.locator(".trial-aim-line").waitFor();await p.mouse.move(420,140,{steps:8});await p.mouse.up();
  await p.locator(".trial-aim-line").waitFor({state:"hidden"});
  assert.equal(await cards(),initial);assert.equal(await qi(),"3/3");
  const afterCancel=await point(attack());const to=await point(enemy);
  await p.mouse.move(afterCancel.x,afterCancel.y);await p.mouse.down();await p.mouse.move(afterCancel.x,afterCancel.y-44,{steps:8});await p.mouse.move(to.x,to.y,{steps:12});
  await p.locator(".trial-foe.aimed").waitFor();await p.screenshot({path:join(out,"SwordCard-12-aim.png")});await p.mouse.up();
  await p.waitForFunction(n=>document.querySelectorAll(".trial-hand .trial-card").length===n,initial-1);assert.equal(await qi(),"2/3");
  await start();
  const cdp=await p.context().newCDPSession(p), from=await point(attack()), dest=await point(enemy);
  const touch=(type,pt)=>cdp.send("Input.dispatchTouchEvent",{type,touchPoints:pt?[{x:pt.x,y:pt.y,id:0}]:[]});
  await touch("touchStart",from); await touch("touchMove",{x:from.x,y:from.y-31}); await p.locator(".trial-aim-line").waitFor();
  await touch("touchCancel");await p.locator(".trial-aim-line").waitFor({state:"hidden"});assert.equal(await cards(),initial);assert.equal(await qi(),"3/3");
  const from2=await point(attack());await touch("touchStart",from2);await touch("touchMove",{x:from2.x,y:from2.y-38});await touch("touchMove",dest);
  await p.locator(".trial-foe.aimed").waitFor();await touch("touchEnd");
  await p.waitForFunction(n=>document.querySelectorAll(".trial-hand .trial-card").length===n,initial-1);assert.equal(await qi(),"2/3");
  const draw=p.locator(".trial-draw");await draw.focus();await draw.click();const overlay=p.getByRole("dialog",{name:"抽牌堆",exact:true});
  await overlay.waitFor();assert.match(await overlay.innerText(),/不是抽牌順序/);await p.keyboard.press("Escape");await overlay.waitFor({state:"hidden"});assert.ok(await draw.evaluate(e=>document.activeElement===e));assert.equal(await qi(),"2/3");
  const end=p.getByRole("button",{name:"結束回合",exact:true});
  await end.click();await p.getByText("敵方回合",{exact:true}).waitFor();await p.waitForFunction(()=>document.querySelector(".trial-qi b")?.textContent==="3/3");assert.ok(await p.getByText("第 2 回合・我方",{exact:true}).count());
  const vp=await p.locator("main.trial").evaluate(e=>[e.clientWidth,e.clientHeight,e.scrollHeight]);assert.deepEqual(vp,[844,390,390]);
  assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem("xiaoyao.save.0")).test),"unchanged");
  
 const play=async()=>{
  for(let i=0;i<100;i++){
    if(!(await p.locator(".trial-battle").count()))return;
    if(await p.locator(".trial-end").isDisabled()){await p.waitForTimeout(330);continue;}
    const att=p.locator(".trial-hand .trial-card:not([disabled])").filter({hasText:/傷害|中毒/}).first();
    const any=p.locator(".trial-hand .trial-card:not([disabled])").first();
    const candidate=await att.count()?att:any;
    if(await candidate.count()){
      await candidate.click(); const foe=p.locator(".trial-foe.targetable").first();if(await foe.count())await foe.click();
    }else await p.locator(".trial-end").click();
  }
  throw Error("Did not finish fight");
 };
 const openReward=async()=>{
   await p.locator(".trial-loot-view").waitFor();
   await p.getByRole("button",{name:/拾取 \d+ 文/}).click();
   await p.getByRole("button",{name:"查看卡牌獎勵"}).click();
 };
 const stepOn=async()=>{await p.getByRole("button",{name:"繼續前進",exact:true}).click();};
 await start(); await play();
 await openReward();
 const reward=p.locator(".trial-reward-view");await reward.waitFor();
 const firstRows=await reward.locator(".trial-card").count();assert.equal(firstRows,3);
 const rc=await reward.locator(".trial-card").nth(1).boundingBox();assert.ok(rc.height>165&&Math.abs((rc.x+rc.width/2)/844-.5)<.025);
 await p.screenshot({path:join(out,"SwordCard-12-reward.png")});
 await p.getByRole("button",{name:/略過/}).click();await stepOn();await p.locator(".trial-battle").waitFor();
 assert.match(await p.getByRole("button",{name:/目前牌組/}).getAttribute("aria-label"),/10 張/);
 await play(); await openReward();await reward.waitFor();await reward.locator(".trial-card").first().click();await stepOn();
 const map=p.locator(".trial-route-view");await map.waitFor();
 assert.equal(await map.locator("button.trial-map-node.available").count(),3);
 assert.ok(await map.locator(".trial-map-sheet path").count()>7);
 const world=await p.locator("main.trial").evaluate(e=>[e.clientWidth,e.clientHeight,e.scrollHeight]);assert.deepEqual(world,[844,390,390]);
 await p.screenshot({path:join(out,"SwordCard-12-map.png")});
 await map.getByRole("button",{name:"闖古廟石階"}).click();await p.locator('.trial-foe[data-sprite="idol"]').waitFor();
 assert.match(await p.locator(".trial-combat-values").innerText(),/第 3 \/ 7 戰/);
 assert.match(await p.getByRole("button",{name:/目前牌組/}).getAttribute("aria-label"),/11 張/);
 await p.screenshot({path:join(out,"SwordCard-12-elite.png")});
  // Compare the other fork and select one of two opponents, not an implicit default.
  await start();
  for (let i=0;i<2;i++) { await play(); await openReward(); await p.getByRole("button",{name:/略過/}).click(); await stepOn(); }
  await p.getByRole("button",{name:"走山道茶寮"}).click();
  await p.getByRole("button",{name:"回復 15 點生命"}).click();
  await p.locator(".trial-battle").waitFor();
  await play(); await openReward(); await p.getByRole("button",{name:/略過/}).click(); await stepOn();
  await p.locator(".trial-foe").nth(1).waitFor();
  const foes=p.locator(".trial-foe");
  const firstHP=await foes.nth(0).locator(".trial-health").getAttribute("aria-valuenow");
  const secondHP=await foes.nth(1).locator(".trial-health").getAttribute("aria-valuenow");
  const ar=await point(attack()), hit=await point(foes.nth(1));
  await p.mouse.move(ar.x,ar.y);await p.mouse.down();await p.mouse.move(ar.x,ar.y-40,{steps:8});await p.mouse.move(hit.x,hit.y,{steps:12});
  await p.locator(".trial-foe.aimed[data-enemy='1']").waitFor();await p.mouse.up();
  await p.waitForFunction(h=>Number(document.querySelector('[data-enemy="1"] .trial-health')?.getAttribute("aria-valuenow"))<Number(h),secondHP);
  assert.equal(await foes.nth(0).locator(".trial-health").getAttribute("aria-valuenow"),firstHP);
  assert.equal(await qi(),"2/3");
 assert.deepEqual(errors,[]);
  console.log(JSON.stringify({viewport:vp,layoutAnchors:true,mouseInvalidCancels:true,mouseValidSpendsOnce:true,touchInvalidCancels:true,touchValidSpendsOnce:true,pileFocus:true,turnBanner:true,storyUnchanged:true,centeredRewards:true,dottedRouteAndElite:true,safeRouteAndExactSecondTarget:true,errors}));
}finally{await b?.close();await v.close();}
