import {createServer} from "vite";
import {chromium} from "@playwright/test";
import {existsSync,mkdirSync} from "node:fs";
import {join} from "node:path";
import {tmpdir} from "node:os";
import assert from "node:assert/strict";
const dir=join(tmpdir(),"SwordCard127-relic-art");mkdirSync(dir,{recursive:true});
const v=await createServer({server:{host:"127.0.0.1",port:5277,strictPort:true},cacheDir:join(dir,"vite")});
const key="swordcard.expedition.checkpoint.v1";let browser;
try{
 await v.listen();browser=await chromium.launch({headless:true,executablePath:existsSync(chromium.executablePath())?undefined:"C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"});
 for(const width of [667,844]){
 const p=await browser.newPage({viewport:{width,height:width===667?375:390},hasTouch:true,isMobile:true,reducedMotion:"reduce"});
 const tap=n=>p.getByRole("button",{name:n,exact:typeof n==="string"}).tap();const state=()=>p.evaluate(k=>JSON.parse(localStorage.getItem(k))?.state,key);
 await p.goto("http://127.0.0.1:5277/?trial=1&seed=3");
 await p.evaluate(async()=>{
  const [{GAME_DB},{createTrial},{persistExpeditionSnapshot}]=await Promise.all([import('/src/content/index.ts'),import('/src/core/trial/run.ts'),import('/src/core/trial/expeditionCheckpoint.ts')]);
  const s=createTrial(GAME_DB,3,'blade','expedition'),map=s.expedition.map,target=map.rows[4].find(n=>n.kind==='elite');
  const path=[];for(let n=target;n.row>0;){path.unshift(n.id);n=map.rows[n.row-1].find(x=>x.exits.includes(n.id));}
  const deck=[...s.deck,{uid:s.nextUid,defId:'tr_split',upgraded:false}];localStorage.setItem('xiaoyao.save.0','relic sentinel');
  if(!persistExpeditionSnapshot(GAME_DB,localStorage,{...s,phase:'loot',track:'elite',floor:4,expedition:{map,path},loot:{coins:0,relic:true},deck,nextUid:s.nextUid+1}))throw Error('invalid fixture');
 });
 await p.reload();await tap('繼續遠征');await tap('挑選一件法寶');await p.evaluate(()=>document.fonts.ready);
 const options=p.locator('.trial-relic-choice-grid button');assert.equal(await options.count(),5); await p.screenshot({path:join(dir,`${width}-relic-debug.png`)}); console.log(JSON.stringify(await options.evaluateAll(es=>es.map(e=>({id:e.getAttribute("data-relic"),rect:[e.clientWidth,e.clientHeight,e.scrollHeight],text:[...e.querySelectorAll("strong,small")].map(t=>({text:t.textContent,client:[t.clientWidth,t.clientHeight],scroll:[t.scrollWidth,t.scrollHeight]}))})))));
 for(const o of await options.all()){const r=await o.boundingBox();assert.ok(r&&r.height>=44&&r.y>=0&&r.y+r.height<=p.viewportSize().height&&r.x>=0&&r.x+r.width<=width);assert.ok(await o.evaluate(e=>[...e.querySelectorAll('strong,small')].every(t=>t.scrollHeight<=t.clientHeight+1&&t.scrollWidth<=t.clientWidth+1)));}
 for(const o of await options.all()){assert.ok(await o.locator("img").evaluate(img=>img.complete&&img.naturalWidth===192));}
 const edge=options.filter({hasText:'留鋒石'});assert.match(await edge.innerText(),/穿林雙斬（已持有）/);await p.screenshot({path:join(dir,`${width}-relic-choices.png`)});
 await edge.tap();await p.locator("[data-owned-relic=edge]").waitFor();await p.locator("[data-owned-relic=edge]").tap();assert.ok(await p.locator(".trial-relic-detail").isVisible());await p.getByRole("button",{name:"關閉法寶說明"}).tap();assert.deepEqual((await state()).relics,['edge']);assert.equal((await state()).loot.relic,false);
 await p.reload();await tap('繼續遠征');assert.equal(await p.getByRole('button',{name:'挑選一件法寶',exact:true}).count(),0);assert.deepEqual((await state()).relics,['edge']);if(await p.getByRole('button',{name:'略過此藥品',exact:true}).count())await tap('略過此藥品');await tap('繼續前進');
 for(let i=0;i<8;i++){
  const s=await state();if(s.phase==='battle')break;
  if(s.phase==='route'){const opts=p.locator('button[data-route-node]');const battles=opts.filter({hasText:'交戰'});if(await battles.count())await battles.first().tap();else await opts.first().tap();}
  else if(s.phase==='event')await p.locator('[data-event-choice=pass]').tap();else if(s.phase==='shop')await tap('離開商店');else if(s.phase==='camp')await tap(/^休息/);else throw Error(s.phase);
 }
 const live=await state();assert.equal(live.phase,'battle');assert.equal(live.battle.stacks.trial_edge,1);assert.match(await p.locator('.trial-relic-bar').innerText(),/留鋒石/);assert.match(await p.locator('.trial-combo-list').innerText(),/劍勢/);await p.locator("[data-owned-relic=edge]").tap();const detail=p.locator(".trial-relic-detail");assert.match(await detail.innerText(),/劍勢/);const bounds=await detail.boundingBox();const hand=await p.locator(".trial-hand").boundingBox();assert.ok(bounds&&hand&&bounds.y+bounds.height<hand.y);await p.screenshot({path:join(dir,`${width}-relic-detail.png`)});const before=await state();await p.touchscreen.tap(width-12,200);assert.equal(await detail.count(),0);assert.deepEqual(await state(),before);await p.screenshot({path:join(dir,`${width}-relic-battle.png`)});
 assert.equal(await p.evaluate(()=>localStorage.getItem('xiaoyao.save.0')),'relic sentinel');await p.close();
 }
 console.log('Relic 5 choices visible at both widths, 44px touch, payoff owned label, once-only reward, reload, next battle stack +1, story untouched.');
}finally{await browser?.close();await v.close();}
