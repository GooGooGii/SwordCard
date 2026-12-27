import { createServer } from "vite";
import { chromium } from "@playwright/test";
import { existsSync, mkdirSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";

const baseline=process.argv[2]==="16"?"16":"14";
const out=join(tmpdir(),baseline==="16"?"SwordCard17-finish-review":"SwordCard15-card-review");
const oldRoot=join(tmpdir(),"SwordCard"+baseline+"-static","assets","public");
mkdirSync(out,{recursive:true});
const cfg={host:"127.0.0.1",strictPort:true,watch:{ignored:["**/android/**","**/dist/**"]}};
const v=await createServer({server:{...cfg,port:5200},cacheDir:join(out,"vite")});
const old=existsSync(join(oldRoot,"index.html"))&&await createServer({configFile:false,root:oldRoot,server:{...cfg,port:5201},cacheDir:join(out,"vite-old")});
let browser;
try{
  await v.listen();if(old)await old.listen();
  browser=await chromium.launch({headless:true,executablePath:existsSync(chromium.executablePath())?undefined:"C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"});
  const errors=[];
  const open=async(port,width=844,height=390)=>{
    const p=await browser.newPage({viewport:{width,height},hasTouch:true,isMobile:true,reducedMotion:"reduce"});
    p.setDefaultTimeout(12000);
    p.on("pageerror",e=>errors.push(e.message));
    p.on("response",r=>{if(r.status()>=400&&new URL(r.url()).pathname.startsWith("/assets/"))errors.push(r.status()+" "+r.url());});
    await p.goto(`http://127.0.0.1:${port}/?trial=1&seed=3`);
    await p.locator(".trial-option[data-kind=blade]").tap();
    return p;
  };
  const tap=(p,n)=>p.getByRole("button",{name:n,exact:typeof n==="string"}).tap();
  const snap=(p,name)=>p.screenshot({path:join(out,name+".png")});
  const cardData=async(p,selector)=>{
    const cards=p.locator(selector);
    await cards.first().waitFor();
    await cards.evaluateAll(cc=>Promise.all(cc.map(c=>c.querySelector("img")?.decode())));
    return cards.evaluateAll(cc=>cc.map(c=>{
      const q=n=>c.querySelector(n), h=n=>q(n)?.offsetHeight??0, w=c.offsetWidth,H=c.offsetHeight;
      return {title:q(".trial-card-name")?.textContent,kind:q(".trial-card-kind")?.textContent,ratio:w/H,
        art:h("img")/H,artWidth:(q("img")?.offsetWidth??0)/w,src:q("img")?.getAttribute("src"),text:q(".trial-card-text")?.textContent,
        overflow:(q(".trial-card-text")?.scrollHeight??0)-h(".trial-card-text"),
        titleFits:(q(".trial-card-name")?.scrollWidth??0)<=(q(".trial-card-name")?.clientWidth??0)+2};
    }));
  };
  const play=async(p)=>{
    for(let i=0;i<60;i++){
      if(await p.locator(".trial-loot-view").count())return;
      const a=p.locator(".trial-hand .trial-card:not([disabled])").filter({hasText:/(?:造成 \d+ 點傷害|傷害 \d+)/}).first();
      if(await a.count()){await a.tap();await p.locator(".trial-foe.targetable").first().tap();}
      else await tap(p,"結束回合");
    }
    throw Error("did not reach reward");
  };
  const reward=async p=>{await play(p);await tap(p,"拾取 16 文");await tap(p,"查看卡牌獎勵");};
  const skip=async p=>{await tap(p,"略過，不加入牌組");await tap(p,"繼續前進");};
  const assertCards=arr=>{
    for(const c of arr){
      assert.ok(c.ratio>=.68&&c.ratio<=.72,JSON.stringify(c));
      assert.ok(c.art>=.38&&c.art<=.46,JSON.stringify(c));
      assert.ok(c.artWidth>=.84,JSON.stringify(c));
      assert.match(c.src,/card-v2\/[^/]+\.webp$/);
      assert.ok(c.kind&&c.titleFits&&c.overflow<=2,JSON.stringify(c));
      assert.ok(c.text.length>4);
    }
  };
  const p=await open(5200);
  const standalone=await browser.newPage({viewport:{width:844,height:390}});
  await standalone.goto("http://127.0.0.1:5200/tools/qa/cards-gallery.html");
  const wholeDeck=await cardData(standalone,"#qa-cards .trial-card");
  assert.equal(wholeDeck.length,15);
  const allDefects=[];
  for(const datum of wholeDeck){try{assertCards([datum]);}catch{allDefects.push(datum);}}
  assert.deepEqual(allDefects,[]);
  await standalone.close();
  const hand=await cardData(p,".trial-hand .trial-card");assertCards(hand);
  await snap(p,"15-new-hand");
  await reward(p);
  const rewardCards=await cardData(p,".trial-reward .trial-card");assert.equal(rewardCards.length,3);assertCards(rewardCards);await snap(p,"15-new-reward");
  await skip(p);
  await reward(p);await skip(p);await tap(p,"拜訪山道行商");
  const merchant=await cardData(p,".trial-shop-item .trial-card");assertCards(merchant);await snap(p,"15-new-merchant");

  let before=null;
  if(old){
    const previous=await open(5201);const oldHand=await cardData(previous,".trial-hand .trial-card");
    await snap(previous,"14-old-hand");
    await reward(previous);const oldReward=await cardData(previous,".trial-reward .trial-card");
    assert.deepEqual(oldReward.map(c=>c.title),rewardCards.map(c=>c.title));await snap(previous,"14-old-reward");
    await skip(previous);await reward(previous);await skip(previous);await tap(previous,"拜訪山道行商");
    await snap(previous,"14-old-merchant");
    before={hand:oldHand[0]?.ratio,reward:oldReward[1]?.ratio};
  }
  const narrow=await open(5200,667,375);assertCards(await cardData(narrow,".trial-hand .trial-card"));
  assert.equal(await narrow.locator("main.trial").evaluate(e=>e.scrollWidth<=e.clientWidth),true);
  await snap(narrow,"15-narrow-hand");
  const folder="public/assets/trial-v1/card-v2";
  const art=readdirSync(folder).filter(path=>path.endsWith(".webp"));
  assert.equal(art.length,15);assert.equal(new Set(art.map(n=>readFileSync(join(folder,n)).toString("base64"))).size,15);
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({before,after:{hand:hand[0]?.ratio,reward:rewardCards[1]?.ratio,shop:merchant[0]?.ratio},
    viewport:[844,390],narrow:[667,375],fullArt:art.length,imagesAndRulesFit:true,errors}));
}finally{await browser?.close();await v.close();if(old)await old.close();}
