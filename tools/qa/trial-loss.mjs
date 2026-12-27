import {createServer} from "vite";
import {chromium} from "@playwright/test";
import {existsSync,mkdirSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import assert from "node:assert/strict";
const dir=join(tmpdir(),"SwordCard114-loss");mkdirSync(dir,{recursive:true});
const v=await createServer({server:{host:"127.0.0.1",port:5214,strictPort:true},cacheDir:join(dir,"vite")});
let browser;
try{
 await v.listen();
 browser=await chromium.launch({headless:true,executablePath:existsSync(chromium.executablePath())?undefined:"C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"});
 const p=await browser.newPage({viewport:{width:667,height:375},isMobile:true,hasTouch:true,reducedMotion:"reduce"});
 const tap=name=>p.getByRole("button",{name,exact:true}).tap();
 await p.goto("http://127.0.0.1:5214/?trial=1&seed=3");
 await p.evaluate(()=>localStorage.setItem("xiaoyao.save.0","story loss sentinel"));
 await tap("十一層遠征");await p.locator('.trial-option[data-kind=blade]').tap();await p.getByRole("button",{name:"開始試煉",exact:true}).tap();
 await p.locator('button[data-route-node]').first().tap();
 const lost=p.getByRole("heading",{name:"試煉結束"});
 let turns=0;
 while(!(await lost.count())&&turns<30){await tap("結束回合");turns++;await p.waitForTimeout(200);}
 await lost.waitFor();assert.match(await p.locator(".trial-loss-coach").innerText(),/敗因回顧[\s\S]*第 1 層[\s\S]*扣血 \d+[\s\S]*護體擋下 \d+/);await p.screenshot({path:join(dir,"loss.png")});
 assert.equal(await p.evaluate(()=>localStorage.getItem("swordcard.expedition.checkpoint.v1")),null);
 await tap("回開局換牌組");assert.equal(await p.getByRole("button",{name:"繼續遠征",exact:true}).count(),0);
 await p.locator('.trial-option[data-kind=talisman]').tap();await tap("開始試煉");await p.locator('button[data-route-node]').first().tap();
 assert.equal(await p.locator('.trial-hero .trial-health b').innerText(),"62/62");
 assert.equal(await p.evaluate(()=>localStorage.getItem("xiaoyao.save.0")),"story loss sentinel");
 console.log("Loss via ordinary touch UI after "+turns+" end turns, no resume, retry with other build has full HP, formal save unchanged.");
}finally{await browser?.close();await v.close();}
