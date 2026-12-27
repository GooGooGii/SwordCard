import { createServer } from "vite";
import { chromium } from "@playwright/test";
import { existsSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";

const out=join(tmpdir(),"SwordCard19-combos");mkdirSync(out,{recursive:true});
const v=await createServer({server:{host:"127.0.0.1",port:5206,strictPort:true},cacheDir:join(out,"vite")});
let browser;
try{
  await v.listen();
  browser=await chromium.launch({headless:true,executablePath:existsSync(chromium.executablePath())?undefined:"C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"});
  for(const [build,setup,payoff,tag,w,h] of [
    ["blade","疾風斬","穿林雙斬","劍勢",844,390],
    ["talisman","淬毒符","引毒爆","符勢",667,375],
  ]){
    const p=await browser.newPage({viewport:{width:w,height:h},hasTouch:true,isMobile:true,reducedMotion:"reduce"});
    p.setDefaultTimeout(9000);
    const errors=[];p.on("pageerror",e=>errors.push(e.message));
    const btn=name=>p.getByRole("button",{name,exact:true});
    const hand=p.locator(".trial-hand .trial-card:not([disabled])");
    const card=name=>hand.filter({has:p.locator(".trial-card-name").getByText(name,{exact:true})}).first();
    const loot=p.locator(".trial-loot-view");
    const finishTurn=()=>btn("結束回合").tap();
    const target=()=>p.locator(".trial-foe.targetable").first().tap();
    const play=async c=>{await c.tap();await target();};
    const goto=()=>p.goto("http://127.0.0.1:5206/?trial=1&seed=3");
    await goto();await btn("十一層遠征").tap();await p.locator(`.trial-option[data-kind=${build}]`).tap();await p.getByRole("button",{name:"開始試煉",exact:true}).tap();
    const nodes=p.locator("button[data-route-node]");
    await nodes.last().tap();await p.locator(".trial-battle").waitFor();
    await p.evaluate(()=>localStorage.setItem("xiaoyao.save.0",JSON.stringify({proof:"unchanged"})));
    const attack=hand.filter({hasText:/傷害 \d+/}).first();
    for(let i=0;i<22&&!(await loot.count());i++){
      if(await attack.count())await play(attack);else await finishTurn();
    }
    await loot.waitFor();await btn("查看卡牌獎勵").tap();
    const pick=p.locator(".trial-reward .trial-card").first();
    assert.match(await pick.innerText(),new RegExp(payoff));
    await p.screenshot({path:join(out,build+"-reward.png")});
    await pick.tap();await btn("略過剩餘獎勵並繼續").tap();
    for(let i=0;i<5&&!(await p.locator(".trial-battle").count());i++){
      const fight=p.locator('button[data-route-node][data-node-kind="battle"]');
      if(await fight.count()){await fight.first().tap();break;}
      await nodes.first().tap();
      if(await btn("離開商店").count())await btn("離開商店").tap();
      else if(await p.locator('button[data-event-choice="pass"]').count())await p.locator('button[data-event-choice="pass"]').tap();
      else if(await p.getByRole("button",{name:/^休息/}).count())await p.getByRole("button",{name:/^休息/}).tap();
    }
    await p.locator(".trial-battle").waitFor();
    const tagEl=p.locator(".trial-combo-status").filter({hasText:tag});
    for(let i=0;i<8;i++){
      if(await card(setup).count())await play(card(setup));
      if(await tagEl.filter({hasText:"可用"}).count())break;
      await finishTurn();
    }
    await tagEl.filter({hasText:"可用"}).waitFor();
    assert.equal(await tagEl.getAttribute("data-ready"),"true");
    const box=await tagEl.boundingBox();assert.ok(box&&box.x>=0&&box.x+box.width<=w&&box.y>=0&&box.y+box.height<=44);
    assert.ok(await tagEl.evaluate(e=>{const r=e.getBoundingClientRect();return e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));}),"stack must not sit behind the hand or header");
    const text=await card(payoff).innerText();
    const amount=Number(text.match(/傷害 (\d+)/)?.[1]);
    assert.ok(amount>5,`stacked card should show more than base damage: ${text}`);
    await p.screenshot({path:join(out,build+"-ready.png")});
    await play(card(payoff));
    assert.equal(await tagEl.filter({hasText:"可用"}).count(),0);
    assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem("xiaoyao.save.0")).proof),"unchanged");
    assert.deepEqual(errors,[]);
    console.log(`${build} ${w}×${h}: reward → setup → preview ${amount} → payoff spent; story save untouched`);
    await p.close();
  }
}finally{await browser?.close();await v.close();}
