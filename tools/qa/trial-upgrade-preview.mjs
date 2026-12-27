import {createServer} from "vite";
import {chromium} from "@playwright/test";
import {existsSync,mkdirSync} from "node:fs";
import {join} from "node:path";
import {tmpdir} from "node:os";
import assert from "node:assert/strict";
const out=join(tmpdir(),"SwordCard124-upgrade-preview");mkdirSync(out,{recursive:true});
const v=await createServer({server:{host:"127.0.0.1",port:5231,strictPort:true,watch:{ignored:["**/android/**","**/dist/**"]}}});let browser;
const key="swordcard.expedition.checkpoint.v1";
try{
 await v.listen();browser=await chromium.launch({headless:true,executablePath:existsSync(chromium.executablePath())?undefined:"C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"});
 for(const [width,height] of [[667,375],[844,390]]){
   const p=await browser.newPage({viewport:{width,height},isMobile:true,hasTouch:true,reducedMotion:"reduce"});p.setDefaultTimeout(8000);const errors=[];p.on("pageerror",e=>errors.push(e.message));
   const tap=name=>p.getByRole("button",{name,exact:typeof name==="string"}).tap();
   const raw=()=>p.evaluate(k=>localStorage.getItem(k),key);const state=async()=>JSON.parse(await raw()).state;
   await p.goto("http://127.0.0.1:5231/?trial=1&seed=3");await p.evaluate(()=>localStorage.setItem("xiaoyao.save.0","upgrade sentinel"));
   await tap("十一層遠征");await tap("開始試煉");await p.locator('button[data-route-node]').first().tap();
   for(let i=0;i<70;i++){
     if(await p.locator('.trial-loot-view').count())break;
     const a=p.locator('.trial-hand .trial-card:not([disabled])').filter({hasText:/傷害/}).first();
     if(await a.count()){await a.tap();await p.locator('.trial-foe.targetable').first().tap();}else await tap("結束回合");
   }
   await tap("查看卡牌獎勵");const saved=await raw();const before=await state();assert.equal(await p.locator('.trial-reward .trial-card').count(),3);
   const rewardCards=await p.locator('.trial-reward .trial-card').all();for(const card of rewardCards){const r=await card.boundingBox();assert.ok(r&&r.y>=0&&r.y+r.height<=height);}
   await p.screenshot({path:join(out,`reward-${width}.png`)});await tap("精修預覽");
   const overlay=p.getByRole('dialog',{name:"精修預覽"});await overlay.waitFor();
   const base=await overlay.locator('.trial-inspect-rules').innerText(),box=await overlay.locator('.trial-inspect-card .trial-card').boundingBox();
   await tap("精修後");const upgraded=await overlay.locator('.trial-inspect-rules').innerText(),box2=await overlay.locator('.trial-inspect-card .trial-card').boundingBox();
   assert.notEqual(upgraded,base);assert.deepEqual(box2,box);assert.match(await overlay.locator('.trial-card-name').innerText(),/＋$/);assert.equal(await raw(),saved);
   for(const btn of await overlay.locator('button:not([disabled])').all()){const b=await btn.boundingBox();assert.ok(b&&b.height>=44&&b.y+b.height<=height,JSON.stringify(b));}
   await p.screenshot({path:join(out,`reward-preview-${width}.png`)});
   await overlay.locator('.trial-inspect-picks button').nth(1).tap();assert.equal(await overlay.locator('.trial-inspect-detail').getAttribute('data-preview'),'base');
   await tap("關閉");assert.equal(await raw(),saved);await p.locator('.trial-reward .trial-card').first().tap();
   let next=await state();assert.equal(next.deck.length,before.deck.length+1);assert.equal(next.deck.at(-1).defId,before.rewards[0]);assert.equal(next.deck.at(-1).upgraded,false);
   // Valid route fixture just before a shop, entered through the actual map button.
   const shopNode=await p.evaluate(async()=>{
      const [{GAME_DB},{createTrial},{persistExpeditionSnapshot}]=await Promise.all([import('/src/content/index.ts'),import('/src/core/trial/run.ts'),import('/src/core/trial/expeditionCheckpoint.ts')]);
      const s=createTrial(GAME_DB,3,'blade','expedition'),map=s.expedition.map;const node=map.rows.flat().find(n=>n.kind==='shop');
      const path=[];for(let n=node;n.row>0;){const prev=map.rows[n.row-1].find(x=>x.exits.includes(n.id));if(prev.row)path.unshift(prev.id);n=prev;}
      if(!persistExpeditionSnapshot(GAME_DB,localStorage,{...s,gold:65,floor:node.row-1,expedition:{map,path}}))throw Error('shop fixture invalid');return node.id;
   });
   await p.reload();await tap("繼續遠征");await p.locator(`button[data-route-node="${shopNode}"]`).tap();const shopBefore=await state(),shopRaw=await raw();
   await p.locator('.trial-shop-item .trial-card').first().tap();const shop=p.getByRole('dialog');await shop.waitFor();
   await tap("精修後");assert.equal(await shop.locator('.trial-inspect-detail').getAttribute('data-preview'),'upgraded');
   assert.equal(await shop.getByRole('button',{name:/購買 · \d+ 文/}).count(),0);assert.equal(await raw(),shopRaw);await p.screenshot({path:join(out,`shop-preview-${width}.png`)});
   await tap("原版");await tap(new RegExp(`購買 · ${shopBefore.shop.offers[0].price} 文`));next=await state();assert.equal(next.gold,65-shopBefore.shop.offers[0].price);assert.equal(next.deck.at(-1).upgraded,false);assert.equal(next.deck.at(-1).defId,shopBefore.shop.offers[0].id);
   assert.equal(await p.evaluate(()=>localStorage.getItem("xiaoyao.save.0")),"upgrade sentinel");assert.deepEqual(errors,[]);
   console.log(`${width}x${height} real reward preview base ${base} -> ${upgraded}; zero changes until claim; merchant preview hidden purchase, base paid once, save untouched`);await p.close();
 }
}finally{await browser?.close();await v.close();}