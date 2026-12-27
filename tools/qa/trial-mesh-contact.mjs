import {createServer} from "vite";
import {chromium} from "@playwright/test";
import {existsSync,mkdirSync} from "node:fs";
import {join} from "node:path";
import {tmpdir} from "node:os";
import assert from "node:assert/strict";
const out=join(tmpdir(),"SwordCard123-mesh-contact");mkdirSync(out,{recursive:true});
const v=await createServer({server:{host:"127.0.0.1",port:5229,strictPort:true,watch:{ignored:["**/android/**","**/dist/**"]}}});let browser;
try{
 await v.listen();browser=await chromium.launch({headless:true,executablePath:existsSync(chromium.executablePath())?undefined:"C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"});
 for(const [sprite,id,rounds,width,height] of [["kiln","expedition_mask_kiln",3,667,375],["crimson","expedition_crimson_duelist",2,844,390]]){
   const p=await browser.newPage({viewport:{width,height},isMobile:true,hasTouch:true,reducedMotion:"no-preference"});
   const errors=[];p.on("pageerror",e=>errors.push(e.message));p.setDefaultTimeout(7000);
   await p.route(`**/motion/action/${sprite}-attack.webp`,route=>route.abort()); // verify fallback under unavailable bespoke atlas
   await p.goto("http://127.0.0.1:5229/?trial=1&seed=0");
   const target=await p.evaluate(async id=>{
     const [{GAME_DB},{createTrial},{pickExpeditionEncounter},{persistExpeditionSnapshot}]=await Promise.all([import("/src/content/index.ts"),import("/src/core/trial/run.ts"),import("/src/core/trial/expeditionDifficulty.ts"),import("/src/core/trial/expeditionCheckpoint.ts")]);
     for(let seed=0;seed<60;seed++){
       const e=createTrial(GAME_DB,seed,"blade","expedition"),map=e.expedition.map;
       const target=map.rows.flat().find(n=>["battle","elite"].includes(n.kind)&&pickExpeditionEncounter(n).includes(id));if(!target)continue;
       const path=[];for(let n=target;n.row>0;){const prev=map.rows[n.row-1].find(x=>x.exits.includes(n.id));if(prev.row)path.unshift(prev.id);n=prev;}
       localStorage.setItem("xiaoyao.save.0","mesh sentinel");
       if(!persistExpeditionSnapshot(GAME_DB,localStorage,{...e,floor:target.row-1,expedition:{map,path}}))throw Error("route fixture invalid");
       return target.id;
     }throw Error("no route for "+id);
   },id);
   await p.reload();await p.getByRole("button",{name:"繼續遠征",exact:true}).tap();await p.locator(`button[data-route-node="${target}"]`).tap();
   const actor=p.locator(`.trial-motion-actor[data-sprite="${sprite}"][data-ready=true]`);await actor.waitFor();
   const box=await actor.boundingBox();const end=p.getByRole("button",{name:"結束回合",exact:true});
   await p.evaluate(sprite=>{
     window.meshFrames=[];let last="";function frame(){const a=document.querySelector(`.trial-motion-actor[data-sprite=${sprite}]`);const f=a?.querySelector('.trial-motion-atlas[data-attack-phase]');
     if(f){const css=getComputedStyle(f),r=a.getBoundingClientRect();const o={phase:f.dataset.attackPhase,clip:f.dataset.motionClip,pos:css.backgroundPositionX,animation:css.animationName,hit:!!document.querySelector('.trial-hero .trial-contact.hit'),box:[r.x,r.y,r.width,r.height]};const k=JSON.stringify(o);if(k!==last){window.meshFrames.push(o);last=k;}}requestAnimationFrame(frame);}requestAnimationFrame(frame);
   },sprite);
   for(let i=0;i<rounds-1;i++){console.log(sprite,"round",i,await p.locator(`.trial-foe[data-sprite=${sprite}] .trial-intent`).innerText());await end.tap();await p.locator('.trial-end:not([disabled])').waitFor();}
   const before=await p.locator('.trial-hero .trial-health').getAttribute('aria-valuenow');
   console.log(sprite,"attack intent",await p.locator(`.trial-foe[data-sprite=${sprite}] .trial-intent`).innerText());await end.tap();await p.waitForFunction(()=>window.meshFrames.some(x=>x.phase==="impact"&&x.hit),{},{polling:"raf",timeout:3000});
   await p.screenshot({path:join(out,`${sprite}-${width}-impact.png`)});
   await p.locator('.trial-end:not([disabled])').waitFor();
   const after=await p.locator('.trial-hero .trial-health').getAttribute('aria-valuenow');
   const frames=await p.evaluate(()=>window.meshFrames);
   assert.ok(frames.some(x=>x.phase==='windup'&&x.animation==='trial-mesh-windup'&&x.clip==='attack'));
   assert.ok(frames.some(x=>x.phase==='impact'&&x.animation==='trial-mesh-impact'&&x.clip==='attack'&&x.hit));
   assert.ok(frames.filter(x=>x.phase==='impact').some(x=>parseFloat(x.pos)>=42&&parseFloat(x.pos)<=58),JSON.stringify(frames));
   assert.ok(frames.every(x=>Math.abs(x.box[0]-box.x)<1&&Math.abs(x.box[1]-box.y)<1),JSON.stringify(frames));
   assert.ok(Number(after)<Number(before));assert.equal(await p.evaluate(()=>localStorage.getItem("xiaoyao.save.0")),"mesh sentinel");assert.deepEqual(errors,[]);
   console.log(sprite,`${width}x${height}`,`${before}->${after}`,JSON.stringify(frames.map(({phase,pos,animation,hit})=>({phase,pos,animation,hit}))));await p.close();
 }
}finally{await browser?.close();await v.close();}