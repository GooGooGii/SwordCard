import {createServer} from "vite";
import {chromium} from "@playwright/test";
import {existsSync,mkdirSync} from "node:fs";
import {join} from "node:path";
import assert from "node:assert/strict";
const out="C:/Users/USER/AppData/Local/Temp/SwordCard122-potions";mkdirSync(out,{recursive:true});
const v=await createServer({server:{host:"127.0.0.1",port:5228,strictPort:true,watch:{ignored:["**/android/**","**/dist/**"]}}});let browser;
const key="swordcard.expedition.checkpoint.v1";
try{
 await v.listen();
 browser=await chromium.launch({headless:true,executablePath:existsSync(chromium.executablePath())?undefined:"C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"});
 for(const [width,height,wanted] of [[667,375,"tr_potion_guard"],[844,390,"tr_potion_weak"],[667,375,"replace"]]){
   const p=await browser.newPage({viewport:{width,height},isMobile:true,hasTouch:true,reducedMotion:"reduce"});
   p.setDefaultTimeout(7000);const errors=[];p.on("pageerror",e=>errors.push(e.message));
   const tap=name=>p.getByRole("button",{name,exact:typeof name==="string"}).tap();
   const state=()=>p.evaluate(key=>JSON.parse(localStorage.getItem(key)??"null")?.state,key);
   await p.goto("http://127.0.0.1:5228/?trial=1&seed=0");
   const choice=await p.evaluate(async wanted=>{
    const {trialPotionOffer}=await import("/src/core/trial/expeditionPotions.ts");
    for(let seed=0;seed<100;seed++){const id=trialPotionOffer(seed,"1:0",true);if(wanted==="replace"||id===wanted)return {seed,id};}
   },wanted);assert.ok(choice);
   await p.goto(`http://127.0.0.1:5228/?trial=1&seed=${choice.seed}`);
   await p.evaluate(()=>localStorage.setItem("xiaoyao.save.0","potion sentinel"));
   await tap("十一層遠征");await p.locator('.trial-option[data-kind=blade]').tap();await p.getByRole("button",{name:"開始試煉",exact:true}).tap();
   await p.locator('button[data-route-node="1:0"]').tap();
   const layout=async()=>{
     const get=sel=>p.locator(sel).boundingBox();
     const left=await get(".trial-combat-values"),belt=await get(".trial-potion-belt"),nav=await get(".trial-combat-head nav");
     assert.ok(left&&belt&&nav&&left.x+left.width<=belt.x+1&&belt.x+belt.width<=nav.x+1,JSON.stringify({left,belt,nav}));
   };
   await layout();
   for(let i=0;i<70;i++){
    if(await p.locator(".trial-loot-view").count())break;
    const a=p.locator(".trial-hand .trial-card:not([disabled])").filter({hasText:/傷害/}).first();
    if(await a.count()){await a.tap();await p.locator(".trial-foe.targetable").first().tap();}
    else await tap("結束回合");
   }
   await p.locator(".trial-potion-reward").waitFor();
   assert.equal((await state()).loot.potion,choice.id);
   if(wanted==="replace"){
    // Isolated UI fixture: validate the full-inventory save via production parser.
    await p.evaluate(async key=>{
      const saved=JSON.parse(localStorage.getItem(key));
      const {persistExpeditionSnapshot}=await import("/src/core/trial/expeditionCheckpoint.ts");
      const {GAME_DB}=await import("/src/content/index.ts");
      saved.state.potions=["tr_potion_herb","tr_potion_qi","tr_potion_cleanse"];
      if(!persistExpeditionSnapshot(GAME_DB,localStorage,saved.state))throw Error("fixture rejected");
    },key);
    await p.reload();await tap("繼續遠征");
    await p.locator(".trial-potion-reward").tap();
    await p.getByRole("button",{name:"替換 聚氣露",exact:true}).waitFor();
    assert.deepEqual((await state()).potions,["tr_potion_herb","tr_potion_qi","tr_potion_cleanse"]);
    await p.getByRole("button",{name:"取消",exact:true}).tap();
    assert.deepEqual((await state()).potions,["tr_potion_herb","tr_potion_qi","tr_potion_cleanse"]);
    await p.locator(".trial-potion-reward").tap();
    await p.screenshot({path:join(out,"full-replace.png")});
    await tap("替換 聚氣露");
    assert.deepEqual((await state()).potions,["tr_potion_herb",choice.id,"tr_potion_cleanse"]);
    assert.equal((await state()).loot.potion,undefined);
    console.log("full inventory explicit replace",choice.id);
    await p.close();continue;
   }
   await p.screenshot({path:join(out,`loot-${width}.png`)});
   await p.locator(".trial-potion-reward").tap();
   assert.equal((await state()).potions[0],wanted);assert.equal((await state()).loot.potion,undefined);
   await p.reload();await tap("繼續遠征");assert.equal((await state()).potions[0],wanted);
   await p.getByRole("button",{name:/拾取 \d+ 文/}).tap();
   await tap("查看卡牌獎勵");await tap("略過，不加入牌組");await tap("繼續前進");
   for(let i=0;i<8;i++){
    const s=await state();if(s.phase==="battle")break;
    if(s.phase==="route"){
      const battle=p.locator('button[data-route-node][data-node-kind="battle"]:not([disabled])').first();
      if(await battle.count())await battle.tap();else await p.locator('button[data-route-node]:not([disabled])').first().tap();
    }else if(s.phase==="event")await p.locator('[data-event-choice="pass"]').tap();
    else if(s.phase==="camp")await p.getByRole("button",{name:/休息/}).tap();
    else if(s.phase==="shop")await tap("離開商店");
   }
   await p.locator(".trial-end").waitFor();
   await p.emulateMedia({reducedMotion:"no-preference"});
   await layout();
   const slot=p.locator('button[data-potion-slot="0"]');
   const box=await slot.boundingBox();assert.ok(box&&box.height>=44&&box.width>=38);
   assert.ok(await slot.locator("img").evaluate(n=>n.naturalWidth>0));
   const before=await state();
   await slot.tap();await p.locator(".trial-potion-preview").waitFor();
   assert.equal((await state()).potions[0],wanted);
   await p.screenshot({path:join(out,`preview-${width}.png`)});
   await tap("關閉");assert.equal((await state()).potions[0],wanted);
   await slot.tap();
   if(wanted==="tr_potion_weak"){
     await tap("選擇敵人");await p.locator(".trial-foe.targetable").first().waitFor();
     await tap("取消用藥");assert.equal((await state()).potions[0],wanted);
     await slot.tap();await tap("選擇敵人");await p.locator(".trial-foe.targetable").first().tap();
   }else await tap("使用 護體散");
   await p.locator(".trial-end:not([disabled])").waitFor();
   const after=await state();
   assert.equal(after.potions[0],null);assert.equal(after.battle.potions[0],null);
   assert.equal(after.battle.qi,before.battle.qi);assert.equal(after.battle.hand.length,before.battle.hand.length);
   if(wanted==="tr_potion_weak"){
    assert.equal(after.battle.enemies[0].status.weak,2);
    const badge=await p.locator(".trial-foe .trial-status.weak").evaluate(n=>{const r=n.getBoundingClientRect();const hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return {rect:[r.x,r.y,r.width,r.height],covered:!!hit?.closest(".trial-card"),hit:hit?.className};});
    console.log("weak visible",JSON.stringify(badge));assert.ok(!badge.covered,JSON.stringify(badge));
   }
   else assert.equal(after.battle.party[0].block,before.battle.party[0].block+8);
   assert.equal(await p.locator('button[data-potion-slot="0"]').count(),0);
   assert.equal(await p.evaluate(()=>localStorage.getItem("xiaoyao.save.0")),"potion sentinel");
   assert.deepEqual(errors,[]);
   await p.screenshot({path:join(out,`used-${width}.png`)});
   console.log("potion",wanted,width,{qi:after.battle.qi,hand:after.battle.hand.length,slot:after.potions[0],block:after.battle.party[0].block,weak:after.battle.enemies[0].status.weak});
   if(wanted==="tr_potion_guard"){
     const expected=await p.evaluate(async ({before,after})=>{
       const {GAME_DB}=await import("/src/content/index.ts");
       const {trialAction}=await import("/src/core/trial/run.ts");
       return {without:trialAction(GAME_DB,before,{type:"endTurn"}).hp,with:trialAction(GAME_DB,after,{type:"endTurn"}).hp};
     },{before,after});
     await tap("結束回合");await p.locator(".trial-end:not([disabled])").waitFor();
     const actual=(await state()).hp;assert.equal(actual,expected.with);assert.ok(expected.with>=expected.without);
     console.log("guard tactical pair",JSON.stringify({start:before.hp,...expected,actual}));
   }
   await p.close();
 }
}finally{await browser?.close();await v.close();}
