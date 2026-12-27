import { createServer } from "vite";
import { chromium } from "@playwright/test";
import { existsSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
const out=join(tmpdir(),"SwordCard16-expedition");mkdirSync(out,{recursive:true});
const port=5202;
const v=await createServer({server:{host:"127.0.0.1",port,strictPort:true,watch:{ignored:["**/android/**","**/dist/**"]}},cacheDir:join(out,"vite")});
const legacyRoot=join(tmpdir(),"SwordCard17-static","assets","public");
const legacy=existsSync(join(legacyRoot,"index.html"))&&await createServer({configFile:false,root:legacyRoot,server:{host:"127.0.0.1",port:5203,strictPort:true},cacheDir:join(out,"vite-17-legacy")});
let b;
try{
  await v.listen();if(legacy)await legacy.listen();
  b=await chromium.launch({headless:true,executablePath:existsSync(chromium.executablePath())?undefined:"C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"});
  const p=await b.newPage({viewport:{width:844,height:390},hasTouch:true,isMobile:true,reducedMotion:"reduce"});
  p.setDefaultTimeout(12000);
  const errors=[];p.on("pageerror",e=>errors.push(e.message));
  const tap=name=>p.getByRole("button",{name,exact:typeof name==="string"}).tap();
  const node=id=>p.locator(`button[data-route-node="${id}"]`);
  const main=()=>p.locator("main.trial");
  const scroll=()=>p.locator(".trial-expedition-scroll");
  const hp=()=>p.locator(".trial-hud-life").innerText().then(x=>Number(x.match(/\d+/)?.[0]));
  const gold=()=>p.locator(".trial-hud-gold").innerText().then(x=>Number(x.match(/\d+/)?.[0]));
  const shot=n=>p.screenshot({path:join(out,n+".png")});
  if(legacy){
    const old=await b.newPage({viewport:{width:844,height:390},hasTouch:true,isMobile:true,reducedMotion:"reduce"});
    old.setDefaultTimeout(12000);
    await old.goto("http://127.0.0.1:5203/?trial=1&seed=3");
    await old.getByRole("button",{name:"十一層遠征",exact:true}).tap();
    await old.locator(".trial-option[data-kind=blade]").tap();
    await old.locator(".trial-expedition-scroll").waitFor();
    await old.screenshot({path:join(out,"17-old-expedition-map.png")});
    await old.close();
  }
  const start=async(seed=3)=>{
    await p.goto(`http://127.0.0.1:${port}/?trial=1&seed=${seed}`);
    await tap("十一層遠征");await p.locator(".trial-option[data-kind=blade]").tap();await p.getByRole("button",{name:"開始試煉",exact:true}).tap();
    if(await p.getByRole("button",{name:"開始新遠征",exact:true}).count())await tap("開始新遠征");
    await scroll().waitFor();
  };
  const mapData=()=>p.locator(".trial-expedition-sheet").evaluate(e=>{
    const kinds=Object.fromEntries([...e.querySelectorAll("[data-route-node]")].map(x=>[x.dataset.routeNode,x.dataset.nodeKind]));
    const edges=[...e.querySelectorAll("[data-route-from]")].map(x=>[x.dataset.routeFrom,x.dataset.routeTo]);
    return {kinds,edges};
  });
  const play=async()=>{
    for(let i=0;i<70;i++){
      if(await p.locator(".trial-loot-view").count())return;
      const a=p.locator(".trial-hand .trial-card:not([disabled])").filter({hasText:/(?:造成 \d+ 點傷害|傷害 \d+)/}).first();
      if(await a.count()){await a.tap();await p.locator(".trial-foe.targetable").first().tap();}
      else await tap("結束回合");
    }
    throw Error("failed to finish battle");
  };
  const collect=async()=>{
    await play();await tap("拾取 16 文");
    await tap("查看卡牌獎勵");await p.locator(".trial-reward .trial-card").first().tap();if(await p.getByRole("button",{name:"略過此藥品",exact:true}).count())await tap("略過此藥品");await tap("繼續前進");await scroll().waitFor();
  };
  await start();
  await p.evaluate(()=>localStorage.setItem("xiaoyao.save.0",JSON.stringify({test:"unchanged"})));
  const m=await mapData();
  assert.equal(await main().locator("button[data-route-node]").count(),3);
  assert.equal(await main().locator('button[data-route-node] [data-trial-icon="fight"]').count(),3);
  assert.equal(await main().locator('.trial-map-legend [data-trial-icon]').count(),6);
  assert.deepEqual(await main().evaluate(e=>[e.clientWidth,e.clientHeight,e.scrollWidth]),[844,390,844]);
  assert.equal(await p.locator('[data-node-kind="boss"]').count(),1);
  assert.equal(await p.locator('button[data-node-kind="boss"]').count(),0);
  const at=await scroll().evaluate(e=>e.scrollTop);assert.ok(at>220);
  await scroll().evaluate(e=>{e.scrollTop=0;});
  assert.equal(await scroll().evaluate(e=>e.scrollTop),0);
  await tap("回到目前位置");
  assert.equal(await scroll().evaluate(e=>e.scrollTop),at);
  await shot("16-expedition-map");
  const eventRow=Object.keys(m.kinds).find(n=>n.startsWith("2:")&&m.kinds[n]==="event");
  const intoEvent=m.edges.find(e=>e[1]===eventRow)[0];
  await node(intoEvent).tap();
  await p.locator(".trial-battle").waitFor();
  await tap("試煉路線");
  assert.equal(await p.getByRole("dialog",{name:"試煉路線"}).locator("button[data-route-node]").count(),0);
  await tap("關閉");
  await collect();
  assert.equal(await p.locator(`[data-route-node="${intoEvent}"][aria-current="step"]`).count(),1);
  assert.ok(await p.locator(".trial-expedition-sheet svg path.walked").count());
  const goldBefore=await gold(),hpBefore=await hp();
  await node(eventRow).tap();
  await p.getByRole("heading",{name:"溪邊斷橋"}).waitFor();
  await shot("16-expedition-event");
  await tap("失去 6 生命，拾 20 文");
  assert.equal(await hp(),hpBefore-6);assert.equal(await gold(),goldBefore+20);
  assert.equal(await p.locator(`[data-route-node="${eventRow}"][aria-current="step"]`).count(),1);
  assert.equal(await p.locator(`button[data-route-node="${eventRow}"]`).count(),0);
  await start();assert.deepEqual(await mapData(),m);
  const shopRow=Object.keys(m.kinds).find(n=>n.startsWith("3:")&&m.kinds[n]==="shop");
  const prev=m.edges.filter(e=>e[1]===shopRow).map(e=>e[0]).find(n=>m.kinds[n]==="battle");
  if(prev){
    const first=m.edges.find(e=>e[1]===prev)[0];await node(first).tap();await collect();await node(prev).tap();await collect();
    await node(shopRow).tap();await p.getByRole("heading",{name:"山道行商"}).waitFor();
    const purse=await gold();await p.locator(".trial-shop-item .trial-card:not([disabled])").first().tap();
    assert.equal(await gold(),purse);await tap(/購買 · \d+ 文/);
    assert.ok(await gold()<purse);
    const paid=await gold();
    await p.reload();await tap("繼續遠征");
    assert.equal(await gold(),paid);
    assert.equal(await p.locator('.trial-shop-item[data-sold="true"]').count(),1);
    await tap("離開商店");assert.equal(await p.locator(".trial-battle").count(),0);
    assert.equal(await p.locator(`[data-route-node="${shopRow}"][aria-current="step"]`).count(),1);
  }
  assert.ok(prev,"seed must exercise the merchant through two fights");
  await start();
  const firstElite=Object.keys(m.kinds).find(n=>n.startsWith("4:")&&m.kinds[n]==="elite");
  const elitePath=[];
  for(let endNode=firstElite;endNode!=="0:1";endNode=m.edges.find(e=>e[1]===endNode)[0])elitePath.unshift(endNode);
  for(const id of elitePath.slice(0,-1)){
    await node(id).tap();
    if(m.kinds[id]==="battle")await collect();
    if(m.kinds[id]==="shop")await tap("離開商店");
    if(m.kinds[id]==="camp")await tap(/^休息/);
    if(m.kinds[id]==="event")await p.locator('button[data-event-choice="pass"]').tap();
  }
  await node(firstElite).tap();
  const kiln=p.locator(".trial-foe").filter({hasText:"窯火面具官"});
  await kiln.waitFor();
  const art=kiln.locator(".trial-motion-actor[data-sprite=kiln][data-ready=true] img.trial-motion-base");
  assert.ok(await art.evaluate(async e=>{await e.decode();return e.currentSrc.endsWith("/kiln-warden-v3.webp")&&e.naturalWidth>0;}));
  await tap("結束回合");
  await kiln.getByText("下回重擊").waitFor();
  assert.equal(await kiln.locator('[data-trial-icon="charge"]').count(),1);
  await shot("17-elite-intent");
  await tap("結束回合");
  assert.match(await kiln.locator(".trial-intent").innerText(),/20/);
  assert.equal(await kiln.locator('[data-trial-icon="attack"]').count(),1);
  let book,bookPath,bookMap;
  for(let seed=3;seed<9&&!bookPath;seed++){
    await start(seed);
    bookMap=await mapData();
    book=Object.keys(bookMap.kinds).find(n=>n.startsWith("5:")&&bookMap.kinds[n]==="event");
    const routeTo=(id)=>id==="0:1"?[]:bookMap.kinds[id]==="elite"?null:bookMap.edges
      .filter(e=>e[1]===id)
      .map(e=>routeTo(e[0])).filter(Boolean).map(path=>[...path,id])[0]??null;
    bookPath=routeTo(book);
  }
  assert.ok(bookPath,"a non-elite route to the bookstall should exist");
  for(const id of bookPath.slice(0,-1)){
    await node(id).tap();
    if(bookMap.kinds[id]==="battle")await collect();
    if(bookMap.kinds[id]==="shop")await tap("離開商店");
    if(bookMap.kinds[id]==="camp")await tap(/^休息/);
    if(bookMap.kinds[id]==="event")await p.locator('button[data-event-choice="pass"]').tap();
  }
  await node(book).tap();
  await p.getByRole("heading",{name:"殘頁書攤"}).waitFor();
  const healthBefore=await hp(),coinsBefore=await gold(),cardsBefore=Number((await p.getByRole("button",{name:/目前牌組/}).getAttribute("aria-label")).match(/\d+/)[0]);
  assert.match(await main().locator('[data-event-choice="aid"]').innerText(),/竹影護身/);
  await shot("18-bookstall");
  await tap("失去 6 生命，取走鎮氣符");
  assert.equal(await hp(),healthBefore-6);assert.equal(await gold(),coinsBefore);
  assert.equal(await p.getByRole("button",{name:"目前牌組 "+(cardsBefore+1)+" 張",exact:true}).count(),1);
  await tap(/目前牌組/);
  assert.equal(await p.getByRole("dialog",{name:"目前牌組"}).getByText(/鎮氣符/).count(),1);
  await tap("關閉");
  await p.goto(`http://127.0.0.1:${port}/?trial=1&seed=3`);
  // Visual fixture only: initialize a valid route just outside the boss room;
  // then enter via the same visible route action a player would take.
  await p.evaluate(async()=>{
    const [{GAME_DB},{createTrial},{persistExpeditionSnapshot}]=await Promise.all([
      import("/src/content/index.ts"),import("/src/core/trial/run.ts"),import("/src/core/trial/expeditionCheckpoint.ts")
    ]);
    const entry=createTrial(GAME_DB,3,"blade","expedition");
    const {map}=entry.expedition;
    let at=map.rows[0][0];
    const path=[];
    while(at.row<10){
      at=map.rows[at.row+1].find(n=>n.id===at.exits[0]);
      path.push(at.id);
    }
    if(!persistExpeditionSnapshot(GAME_DB,localStorage,{...entry,floor:10,expedition:{map,path}}))throw Error("boss fixture invalid");
  });
  await p.reload();await tap("繼續遠征");await node("11:1").tap();
  const king=p.locator(".trial-foe").filter({hasText:"遠征石偶王"});
  await king.waitFor();
  assert.ok(await king.locator(".trial-motion-actor[data-sprite=stone-king][data-ready=true] img.trial-motion-base").evaluate(async e=>{await e.decode();return e.currentSrc.endsWith("/stone-king-v2.webp")&&e.naturalWidth>0;}));
  const view=await king.locator(".trial-intent").boundingBox();
  await shot("110-boss-ink");
  const hud=await p.locator(".trial-combat-head").boundingBox();
  assert.ok(view&&hud&&view.y>=hud.y+hud.height&&view.y+view.height<220,`boss intent overlaps HUD: ${JSON.stringify({hud,view})}`);
  await p.setViewportSize({width:667,height:375});
  await king.locator(".trial-intent").evaluate(e=>new Promise(resolve=>requestAnimationFrame(()=>resolve(e.textContent))));
  const narrowIntent=await king.locator(".trial-intent").boundingBox(),narrowHud=await p.locator(".trial-combat-head").boundingBox();
  assert.ok(narrowIntent&&narrowHud&&narrowIntent.y>=narrowHud.y+narrowHud.height,`narrow boss intent blocked: ${JSON.stringify({narrowIntent,narrowHud})}`);
  await shot("110-boss-ink-narrow");
  const pressure=await p.evaluate(async()=>{
    const [{GAME_DB},{createTrial},{persistExpeditionSnapshot},{expeditionPressureHint}]=await Promise.all([
      import("/src/content/index.ts"),import("/src/core/trial/run.ts"),import("/src/core/trial/expeditionCheckpoint.ts"),import("/src/core/trial/expeditionDifficulty.ts")
    ]);
    for(let seed=0;seed<16;seed++){
      const e=createTrial(GAME_DB,seed,"blade","expedition"),map=e.expedition.map;
      const target=map.rows.flat().find(n=>expeditionPressureHint(n)==="中毒");
      if(!target)continue;
      const path=[];
      for(let n=target;n.row>0;){const prev=map.rows[n.row-1].find(x=>x.exits.includes(n.id));if(prev.row)path.unshift(prev.id);n=prev;}
      if(!persistExpeditionSnapshot(GAME_DB,localStorage,{...e,floor:target.row-1,expedition:{map,path}}))throw Error("pressure fixture invalid");
      return target.id;
    }
    throw Error("no reachable poison lane");
  });
  await p.reload();await tap("繼續遠征");
  assert.match(await node(pressure).getAttribute("aria-label"),/小心中毒/);
  await node(pressure).tap();
  const apothecary=p.locator(".trial-foe").filter({hasText:"蝕脈藥師"});
  await apothecary.waitFor();
  assert.match(await apothecary.locator(".trial-intent").innerText(),/中毒 4・傷害 2/);
  assert.ok(await apothecary.locator(".trial-motion-actor[data-sprite=venom][data-ready=true] img.trial-motion-base").evaluate(async e=>{await e.decode();return e.currentSrc.endsWith("/venom-apothecary-v2.webp")&&e.naturalWidth>0;}));
  const visibleName=await apothecary.locator('.trial-unit-name').evaluate(e=>{const r=e.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return !!hit&&e.contains(hit);});
  assert.ok(visibleName,"poison foe name obscured by hand");
  await shot("112-poison-encounter");
  const redPath=await p.evaluate(async()=>{
    const [{GAME_DB},{createTrial},{persistExpeditionSnapshot},{expeditionPressureHint}]=await Promise.all([
      import("/src/content/index.ts"),import("/src/core/trial/run.ts"),import("/src/core/trial/expeditionCheckpoint.ts"),import("/src/core/trial/expeditionDifficulty.ts")
    ]);
    for(let seed=0;seed<32;seed++){
      const e=createTrial(GAME_DB,seed,"blade","expedition"),map=e.expedition.map;
      const target=map.rows.flat().find(n=>expeditionPressureHint(n)==="破綻");
      if(!target)continue;
      const path=[];
      for(let n=target;n.row>0;){const prev=map.rows[n.row-1].find(x=>x.exits.includes(n.id));if(prev.row)path.unshift(prev.id);n=prev;}
      if(!persistExpeditionSnapshot(GAME_DB,localStorage,{...e,floor:target.row-1,expedition:{map,path}}))throw Error("red fixture invalid");
      return target.id;
    }throw Error("no reachable red lane");
  });
  await p.reload();await tap("繼續遠征");await node(redPath).tap();
  const red=p.locator('.trial-foe[data-sprite=crimson]');await red.waitFor();
  assert.ok(await red.locator('img').evaluate(async e=>{await e.decode();return e.currentSrc.endsWith('/crimson-duelist-v3.webp')&&e.naturalWidth>0;}));
  await shot("114-crimson-narrow");
  await p.setViewportSize({width:844,height:390});await red.locator('img').evaluate(e=>new Promise(r=>requestAnimationFrame(()=>r(e.currentSrc))));await shot("114-crimson-wide");
  const marshalPath=await p.evaluate(async()=>{
    const [{GAME_DB},{createTrial},{persistExpeditionSnapshot}]=await Promise.all([import("/src/content/index.ts"),import("/src/core/trial/run.ts"),import("/src/core/trial/expeditionCheckpoint.ts")]);
    for(let seed=0;seed<32;seed++){
      const e=createTrial(GAME_DB,seed,"blade","expedition"),map=e.expedition.map;
      const target=map.rows[6].find(n=>n.encounter==="marshal");if(!target)continue;
      const path=[];for(let n=target;n.row>0;){const prev=map.rows[n.row-1].find(x=>x.exits.includes(n.id));if(prev.row)path.unshift(prev.id);n=prev;}
      if(!persistExpeditionSnapshot(GAME_DB,localStorage,{...e,floor:target.row-1,expedition:{map,path}}))throw Error("marshal fixture invalid");
      return target.id;
    }throw Error("no new elite");
  });
  await p.setViewportSize({width:667,height:375});await p.reload();await tap("繼續遠征");assert.match(await node(marshalPath).getAttribute("aria-label"),/小心連斬/);await node(marshalPath).tap();
  const marshal=p.locator('.trial-foe[data-sprite=marshal]');await marshal.waitFor();
  assert.ok(await marshal.locator('img').evaluate(async e=>{await e.decode();return e.currentSrc.endsWith('/crimson-marshal-v1.webp')&&e.naturalWidth>0;}));
  assert.match(await marshal.locator('.trial-intent').innerText(),/破綻 2・傷害 4/);
  assert.match(await marshal.locator('.trial-intent').innerText(),/下回連斬/);
  await shot("114-marshal-mark");
  await tap("結束回合");await p.waitForFunction(()=>document.querySelector('.trial-foe[data-sprite=marshal] .trial-intent')?.textContent?.includes('6×3'));
  await shot("114-marshal-flurry");
  assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem("xiaoyao.save.0")).test),"unchanged");
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({firstChoices:3,mapScrollRecenter:true,noBossJump:true,readOnlyCombatMap:true,walkedMarkers:true,seedStable:true,
    eventResourceTradeoff:true,shopBackToSameNode:true,shopResumesWithoutDuplicate:true,eliteWarnsBefore20:true,distinctIcons:true,distinctEliteAndBossArt:true,lateRiskShownBeforeChoosing:true,newBookstallCardActuallyAdded:true,saveUnchanged:true,errors}));
}finally{await b?.close();await v.close();if(legacy)await legacy.close();}
