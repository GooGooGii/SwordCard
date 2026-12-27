import {createServer} from 'vite';import {chromium} from '@playwright/test';import {existsSync,mkdirSync} from 'node:fs';import {join} from 'node:path';import {tmpdir} from 'node:os';import assert from 'node:assert/strict';
const dir=join(tmpdir(),'SwordCard127-three-relic');mkdirSync(dir,{recursive:true});const server=await createServer({server:{host:'127.0.0.1',port:5281,strictPort:true},cacheDir:join(dir,'vite')});let browser;
try{
 await server.listen();browser=await chromium.launch({headless:true,executablePath:existsSync(chromium.executablePath())?undefined:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'});
 for(const width of [667,844]){
  const p=await browser.newPage({viewport:{width,height:width===667?375:390},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
  await p.goto('http://127.0.0.1:5281/?trial=1&seed=3');
  await p.evaluate(async()=>{
   const [{GAME_DB},{createTrial,trialAction},{persistExpeditionSnapshot}]=await Promise.all([import('/src/content/index.ts'),import('/src/core/trial/run.ts'),import('/src/core/trial/expeditionCheckpoint.ts')]);
   const s=createTrial(GAME_DB,3,'blade','expedition',0,'v2','v2');const route={...s,relics:['venom','furnace','purse'],potions:['tr_potion_weak',null,null]};const b=trialAction(GAME_DB,route,{type:'travel',node:s.expedition.map.rows[1][0].id});if(!persistExpeditionSnapshot(GAME_DB,localStorage,b))throw Error('invalid fixture');
  });
  await p.reload();await p.getByRole('button',{name:'繼續遠征',exact:true}).tap();
  const relics=p.locator('[data-owned-relic]');assert.equal(await relics.count(),3);
  const measure=async()=>relics.evaluateAll(es=>es.map(e=>{const b=e.getBoundingClientRect();const h=document.elementFromPoint(b.x+b.width/2,b.y+b.height/2);return {id:e.dataset.ownedRelic,x:b.x,y:b.y,w:b.width,h:b.height,hit:h?.closest('[data-owned-relic]')===e}}));
  let geometry=await measure();assert.ok(geometry.every(x=>x.w>=44&&x.h>=44&&x.hit));
  for(const id of ['venom','furnace','purse']){await p.locator(`[data-owned-relic=${id}]`).tap();assert.equal(await p.locator(`[data-owned-relic=${id}]`).getAttribute('aria-expanded'),'true');}
  await p.getByRole('button',{name:'關閉法寶說明'}).tap();assert.equal(await p.locator('.trial-relic-detail').count(),0);
  const potion=p.locator('.trial-potion-slot').first();await potion.tap();await p.getByRole('button',{name:'選擇敵人',exact:true}).tap();
  await p.locator('.trial-potion-targeting').waitFor();geometry=await measure();assert.ok(geometry.every(x=>x.hit));
  const banner=await p.locator('.trial-potion-targeting').boundingBox();assert.ok(banner&&geometry.every(r=>r.x+r.w<=banner.x));
  const intents=await p.locator('.trial-intent').evaluateAll(es=>es.map(e=>{const r=e.getBoundingClientRect(),h=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return h?.closest('.trial-intent')===e}));assert.ok(intents.every(Boolean));
  const labels=await p.locator(".trial-unit-name,.trial-health b,.trial-status").evaluateAll(es=>es.map(e=>{const r=e.getBoundingClientRect(),h=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return {text:e.textContent,hit:h===e||e.contains(h)||h?.closest(".trial-unitbar")===e.closest(".trial-unitbar")}}));assert.ok(labels.every(x=>x.hit),JSON.stringify(labels));await p.screenshot({path:join(dir,`${width}-three-potion.png`)});console.log(JSON.stringify({width,geometry,banner,intents,labels}));await p.close();
 }
}finally{await browser?.close();await server.close();}