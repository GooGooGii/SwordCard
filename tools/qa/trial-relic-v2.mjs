import {createServer} from "vite";
import {chromium} from "@playwright/test";
import {existsSync,mkdirSync} from "node:fs";
import {join} from "node:path";
import {tmpdir} from "node:os";
import assert from "node:assert/strict";
const dir=join(tmpdir(),"SwordCard127-relic-v2");mkdirSync(dir,{recursive:true});
const v=await createServer({server:{host:"127.0.0.1",port:5278,strictPort:true},cacheDir:join(dir,"vite")});
const key="swordcard.expedition.checkpoint.v1";let browser;
try{
 await v.listen();browser=await chromium.launch({headless:true,executablePath:existsSync(chromium.executablePath())?undefined:"C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"});
 for(const [width,want] of [[667,"venom"],[844,"furnace"]]){
  const p=await browser.newPage({viewport:{width,height:width===667?375:390},hasTouch:true,isMobile:true,reducedMotion:"reduce"});
  const tap=n=>p.getByRole("button",{name:n,exact:typeof n==="string"}).tap();const state=()=>p.evaluate(k=>JSON.parse(localStorage.getItem(k))?.state,key);
  await p.goto("http://127.0.0.1:5278/?trial=1&seed=3");
  const expected=await p.evaluate(async want=>{
   const [{GAME_DB},{createTrial,availableRelics},{persistExpeditionSnapshot}]=await Promise.all([import('/src/content/index.ts'),import('/src/core/trial/run.ts'),import('/src/core/trial/expeditionCheckpoint.ts')]);
   for(let seed=1;seed<100;seed++){
    const s=createTrial(GAME_DB,seed,'blade','expedition',0,'v2','v2'),map=s.expedition.map,target=map.rows[4].find(n=>n.kind==='elite');
    const path=[];for(let n=target;n.row>0;){path.unshift(n.id);n=map.rows[n.row-1].find(x=>x.exits.includes(n.id));}
    const fixture={...s,phase:'loot',track:'elite',floor:4,expedition:{...s.expedition,path},loot:{coins:0,relic:true}};
    const ids=availableRelics(fixture);if(!ids.includes(want))continue;
    localStorage.setItem('xiaoyao.save.0','relic v2 sentinel');
    if(!persistExpeditionSnapshot(GAME_DB,localStorage,fixture))throw Error('invalid fixture');return ids;
   }throw Error('no valid offer');
  },want);
  await p.reload();await tap('繼續遠征');await tap('挑選一件法寶（3 選 1）');await p.evaluate(()=>document.fonts.ready);
  const options=p.locator('.trial-relic-pedestal');const ids=()=>options.evaluateAll(es=>es.map(e=>e.dataset.relic));assert.deepEqual(await ids(),expected);
  await p.screenshot({path:join(dir,`${width}-offer-debug.png`)});console.log(JSON.stringify(await options.evaluateAll(es=>es.map(e=>({id:e.dataset.relic,rect:[e.clientWidth,e.clientHeight,e.scrollHeight],text:[...e.querySelectorAll("strong,small")].map(t=>({text:t.textContent,client:[t.clientWidth,t.clientHeight],scroll:[t.scrollWidth,t.scrollHeight],style:getComputedStyle(t).whiteSpace}))})))));assert.equal(await options.count(),3);assert.ok(await p.getByRole('button',{name:'先選擇一件法寶'}).isDisabled());
  for(const o of await options.all()){const r=await o.boundingBox();assert.ok(r&&r.height>=44&&r.y>=0&&r.y+r.height<=p.viewportSize().height&&r.x>=0&&r.x+r.width<=width);assert.ok(await o.locator('img').evaluate(img=>img.complete&&img.naturalWidth===192));assert.ok(await o.evaluate(e=>[...e.querySelectorAll('strong,small')].every(t=>t.scrollHeight<=t.clientHeight+1&&t.scrollWidth<=t.clientWidth+1)));}
  const before=await state();for(const o of await options.all()){await o.tap();assert.equal(await o.getAttribute('aria-pressed'),'true');assert.deepEqual(await state(),before);}
  await tap('暫不挑選（返回）');assert.equal((await state()).phase,'loot');assert.deepEqual((await state()).relics,[]);
  await p.reload();await tap('繼續遠征');await tap('挑選一件法寶（3 選 1）');assert.deepEqual(await ids(),expected);
  await p.locator(`[data-relic=${want}]`).tap();await p.screenshot({path:join(dir,`${width}-offer.png`)});await p.getByRole('button',{name:/^領取「/}).tap();assert.deepEqual((await state()).relics,[want]);assert.equal((await state()).loot.relic,false);
  await p.reload();await tap('繼續遠征');assert.equal(await p.getByRole('button',{name:'挑選一件法寶（3 選 1）',exact:true}).count(),0);assert.deepEqual((await state()).relics,[want]);
  const owned=p.locator(`[data-owned-relic=${want}]`);await owned.tap();await p.getByRole('button',{name:'關閉法寶說明'}).tap();await tap('繼續前進');
  for(let i=0;i<8;i++){
   const s=await state();if(s.phase==='battle')break;
   if(s.phase==='route'){const opts=p.locator('button[data-route-node]');const battles=opts.filter({hasText:'戰鬥'});if(await battles.count())await battles.first().tap();else await opts.first().tap();}
   else if(s.phase==='event')await p.locator('[data-event-choice=pass]').tap();else if(s.phase==='shop')await tap('離開商店');else if(s.phase==='camp')await tap(/^休息/);else throw Error(s.phase);
  }
  const live=await state();assert.equal(live.phase,'battle');assert.equal(live.expedition.relicSet,'v2');
  if(want==='venom')assert.ok(live.battle.enemies.every(e=>e.status.poison===3));
  if(want==='furnace'){assert.equal(live.battle.qi,4);assert.equal(live.battle.maxQi,4);assert.equal(live.battle.party[0].status.weak,2);}
  const box=await owned.boundingBox();assert.ok(box&&box.width>=44&&box.height>=44);assert.ok(await owned.evaluate(e=>document.elementFromPoint(e.getBoundingClientRect().x+22,e.getBoundingClientRect().y+22)?.closest('[data-owned-relic]')===e));
  await owned.tap();const detail=p.locator('.trial-relic-detail');assert.ok(await detail.isVisible());const pop=await detail.boundingBox();const labels=await p.locator(".trial-intent").evaluateAll(es=>es.map(e=>{const b=e.getBoundingClientRect();return {x:b.x,y:b.y,w:b.width,h:b.height};}));assert.ok(pop&&labels.every(b=>pop.x+pop.width<=b.x||pop.x>=b.x+b.w||pop.y+pop.height<=b.y||pop.y>=b.y+b.h),JSON.stringify({pop,labels}));await p.screenshot({path:join(dir,`${width}-battle-inspect.png`)});const battleBefore=await state();await p.touchscreen.tap(width-12,200);assert.equal(await detail.count(),0);assert.deepEqual(await state(),battleBefore);const endHit=await p.locator(".trial-end").evaluate(e=>{const r=e.getBoundingClientRect();return [.12,.5,.88].map(t=>document.elementFromPoint(r.x+r.width*t,r.y+r.height*.5)?.closest(".trial-end")===e)});assert.ok(endHit.every(Boolean),JSON.stringify(endHit));await p.screenshot({path:join(dir,`${width}-battle.png`)});
  assert.equal(await p.evaluate(()=>localStorage.getItem('xiaoyao.save.0')),'relic v2 sentinel');console.log(JSON.stringify({width,want,expected,qi:live.battle.qi,poison:live.battle.enemies.map(e=>e.status.poison),weak:live.battle.party[0].status.weak}));await p.close();
 }
}finally{await browser?.close();await v.close();}