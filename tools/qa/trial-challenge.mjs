import {createServer} from "vite";
import {chromium} from "@playwright/test";
import {existsSync,mkdirSync} from "node:fs";
import {join} from "node:path";
import {tmpdir} from "node:os";
import assert from "node:assert/strict";
const out=join(tmpdir(),"SwordCard123-challenge");mkdirSync(out,{recursive:true});
const v=await createServer({server:{host:"127.0.0.1",port:5230,strictPort:true,watch:{ignored:["**/android/**","**/dist/**"]}}});let browser;
const key="swordcard.expedition.checkpoint.v1",progressKey="swordcard.expedition.challenge.v1";
try{
 await v.listen();browser=await chromium.launch({headless:true,executablePath:existsSync(chromium.executablePath())?undefined:"C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"});
 for(const [width,height,level] of [[667,375,2],[844,390,3]]){
   const p=await browser.newPage({viewport:{width,height},isMobile:true,hasTouch:true,reducedMotion:"reduce"});
   const errors=[];p.on("pageerror",e=>errors.push(e.message));p.setDefaultTimeout(7000);
   const tap=name=>p.getByRole("button",{name,exact:true}).tap();const tier=n=>p.locator(`.trial-tier-btn[data-tier="${n}"]`);
   const state=()=>p.evaluate(key=>JSON.parse(localStorage.getItem(key)??"null")?.state,key);
   await p.goto("http://127.0.0.1:5230/?trial=1&seed=7");await tap("十一層遠征");
   assert.equal(await tier(0).getAttribute("aria-pressed"),"true");for(let i=1;i<=3;i++)assert.ok(await tier(i).isDisabled());
   assert.equal(await p.locator(".trial-seed").count(),1);assert.equal(await p.locator(".trial-start-btn").count(),1);
   for(const b of await p.locator(".trial-tier-btn,.trial-start-btn").all()){const r=await b.boundingBox();assert.ok(r&&r.width>=44&&r.height>=44&&r.y>=0&&r.y+r.height<=height,JSON.stringify(r));}
   await p.screenshot({path:join(out,`locked-${width}.png`)});
   await p.evaluate(()=>localStorage.setItem("xiaoyao.save.0","challenge sentinel"));
   // A valid independent progress fixture enables the higher tiers without pretending they were won by this UI test.
   await p.evaluate(({progressKey,level})=>localStorage.setItem(progressKey,JSON.stringify({version:1,cleared:{blade:level-1,talisman:-1}})),{progressKey,level});
   await p.reload();await tap("十一層遠征");await tier(level).tap();assert.equal(await tier(level).getAttribute("aria-pressed"),"true");
   await p.locator('.trial-option[data-kind=talisman]').tap();assert.equal(await tier(0).getAttribute("aria-pressed"),"true");assert.ok(await tier(1).isDisabled());
   await p.locator('.trial-option[data-kind=blade]').tap();await tier(level).tap();await p.screenshot({path:join(out,`select-${width}.png`)});
   await tap("開始試煉");const start=await state();assert.equal(start.challenge,level);assert.equal(start.hp,level===2?50:44);
   await p.locator('button[data-route-node]').first().tap();const battle=await state();assert.equal(battle.battle.enemies[0].status.strength,level);
   assert.equal(await p.locator('.trial-tier-tag').innerText(),`挑${level}`);
   const geometry=await p.evaluate(()=>{const a=document.querySelector('.trial-combat-values').getBoundingClientRect(),b=document.querySelector('.trial-potion-belt').getBoundingClientRect(),c=document.querySelector('.trial-combat-head nav').getBoundingClientRect();return {left:a.right,belt:[b.left,b.right],nav:c.left};});
   assert.ok(geometry.left<=geometry.belt[0]+1&&geometry.belt[1]<=geometry.nav+1,JSON.stringify(geometry));
   await p.screenshot({path:join(out,`battle-${width}.png`)});
   const raw=await p.evaluate(k=>localStorage.getItem(k),key);await p.reload();await tap("十一層遠征");
   const r=await p.locator('.trial-start-btn').boundingBox(),res=await p.getByRole("button",{name:"繼續遠征",exact:true}).boundingBox();
   assert.ok(r&&r.y+r.height<=height&&res&&res.y>=0&&res.y+res.height<=height,JSON.stringify({r,res}));
   await p.screenshot({path:join(out,`resume-${width}.png`)});
   await p.locator('.trial-option[data-kind=talisman]').tap();await tap("開始試煉");await tap("取消");assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),raw);
   await tap("繼續遠征");assert.equal((await state()).challenge,level);assert.equal((await state()).battle.enemies[0].status.strength,level);
   assert.equal(await p.evaluate(()=>localStorage.getItem("xiaoyao.save.0")),"challenge sentinel");assert.deepEqual(errors,[]);
   console.log("challenge",level,`${width}x${height}`,"HP",battle.hp,"enemy strength",level,"old checkpoint preserved",JSON.stringify(geometry));await p.close();
 }
}finally{await browser?.close();await v.close();}