import { createServer } from "vite";
import { chromium } from "@playwright/test";
import { existsSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
const out=join(tmpdir(),"SwordCard17-economy");mkdirSync(out,{recursive:true});
const v=await createServer({server:{host:"127.0.0.1",port:5199,strictPort:true,watch:{ignored:["**/android/**","**/dist/**"]}},cacheDir:join(out,"vite")});
let browser;
try{
  await v.listen();
  browser=await chromium.launch({headless:true,executablePath:existsSync(chromium.executablePath())?undefined:"C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"});
  const p=await browser.newPage({viewport:{width:844,height:390},isMobile:true,hasTouch:true,reducedMotion:"reduce"});
  const errors=[];p.on("pageerror",e=>errors.push(e.message));
  p.on("console",m=>{if(m.type()==="error"&&!m.location().url.endsWith("/favicon.ico"))errors.push(m.location().url+" "+m.text());});
  p.on("response",r=>{if(r.status()>=400&&new URL(r.url()).pathname.startsWith("/assets/"))errors.push(r.status()+" "+r.url());});
  p.setDefaultTimeout(12000);
  const tap=name=>p.getByRole("button",{name,exact:typeof name==="string"}).tap();
  const gold=()=>p.locator(".trial-hud-gold").innerText().then(t=>Number(t.match(/\d+/)?.[0]));
  const save=name=>p.screenshot({path:join(out,name+".png")});
  const viewport=()=>p.locator("main.trial").evaluate(e=>[e.clientWidth,e.clientHeight,e.scrollHeight]);
  const start=async()=>{await p.goto("http://127.0.0.1:5199/?trial=1&seed=3");await p.locator(".trial-option[data-kind=blade]").tap();};
  const toLoot=async()=>{
    for(let i=0;i<60;i++){
      if(await p.locator(".trial-loot-view").count())return;
      const attack=p.locator(".trial-hand .trial-card:not([disabled])").filter({hasText:/(?:造成 \d+ 點傷害|傷害 \d+)/}).first();
      if(await attack.count()){await attack.tap();await p.locator(".trial-foe.targetable").first().tap();}
      else await tap("結束回合");
    }
    throw Error("failed to finish battle");
  };
  const collect=async(shot=false)=>{
    const before=await gold();
    assert.equal(await p.locator(".trial-loot-row").count(),2);
    if(shot)await save("14-loot");
    await tap("拾取 16 文");
    assert.equal(await gold(),before+16);
    assert.equal(await p.getByRole("button",{name:"拾取 16 文",exact:true}).count(),0);
    await tap("查看卡牌獎勵");
    assert.equal(await p.locator(".trial-reward .trial-card").count(),3);
    await tap("略過，不加入牌組");assert.equal(await gold(),before+16);
    await tap("繼續前進");
  };
  const shop=async(shot=false)=>{
    await toLoot();await collect(shot);
    await toLoot();await collect();
    assert.equal(await p.locator(".trial-map-node.available").count(),3);
    if(shot)await save("14-three-routes");
    await tap("拜訪山道行商");
    assert.equal(await gold(),32);assert.deepEqual(await viewport(),[844,390,390]);
    if(shot)await save("14-merchant");
  };
  await start();
  await p.evaluate(()=>localStorage.setItem("xiaoyao.save.0",JSON.stringify({test:"unchanged"})));
  await shop(true);
  const items=p.locator(".trial-shop-item");
  assert.equal(await items.count(),4);
  await items.nth(3).locator(".trial-card").tap();
  assert.equal(await p.getByRole("button",{name:"還差 17 文"}).isDisabled(),true);
  assert.equal(await gold(),32);
  await tap("關閉");
  const stock=await items.locator(".trial-card-name").allTextContents();
  await items.first().locator(".trial-card").tap();
  assert.equal(await gold(),32);
  await save("17-shop-confirm");
  await tap("關閉");assert.equal(await gold(),32);
  await items.first().locator(".trial-card").tap();
  await tap("購買 · 24 文");
  assert.equal(await gold(),8);assert.equal(await items.first().locator(".trial-card").isDisabled(),true);
  assert.match(await items.first().innerText(),/售罄/);
  assert.equal(await p.getByRole("button",{name:/刪除一張牌/}).isDisabled(),true);
  assert.equal(await p.getByRole("button",{name:"目前牌組 11 張"}).count(),1);
  await tap("離開商店");await p.locator(".trial-battle").waitFor();
  assert.equal(await gold(),8);
  await start();await shop();
  assert.deepEqual(await p.locator(".trial-shop-item .trial-card-name").allTextContents(),stock);
  await tap(/刪除一張牌/);
  await p.getByRole("dialog",{name:"選擇要移除的牌"}).waitFor();
  await tap("疾風斬");assert.equal(await gold(),32);
  await tap(/確認移除 疾風斬/);assert.equal(await gold(),7);
  assert.equal(await p.getByRole("button",{name:"已使用刪牌服務"}).isDisabled(),true);
  assert.equal(await p.getByRole("button",{name:"目前牌組 9 張"}).count(),1);
  await tap("目前牌組 9 張");
  assert.equal(await p.getByRole("dialog",{name:"目前牌組"}).getByText(/疾風斬/).count(),0);
  await tap("關閉");
  await tap("離開商店");
  assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem("xiaoyao.save.0")).test),"unchanged");
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({separateLoot:true,noDoubleLoot:true,skipDoesNotPay:true,cardChoices:3,threeRoutes:true,seededStock:true,
    soldOutEnforced:true,cannotOverspend:true,confirmSpecificRemoval:true,buysAndRemovalsCarryOver:true,viewport:[844,390,390],errors}));
}finally{await browser?.close();await v.close();}
