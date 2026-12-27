import {createServer} from "vite";
import {chromium} from "@playwright/test";
import {existsSync,mkdirSync} from "node:fs";
import {join} from "node:path";
import {tmpdir} from "node:os";
import assert from "node:assert/strict";
const output=join(tmpdir(),"SwordCard113-type");mkdirSync(output,{recursive:true});
const phase=process.argv[2]??"after";
const server=await createServer({server:{host:"127.0.0.1",port:5213,strictPort:true},cacheDir:join(output,"vite")});
let browser;
try{
 await server.listen();
 browser=await chromium.launch({headless:true,executablePath:existsSync(chromium.executablePath())?undefined:"C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"});
 for(const width of [667,844]){
  const page=await browser.newPage({viewport:{width,height:width===667?375:390},isMobile:true,hasTouch:true,reducedMotion:"reduce"});
  await page.goto("http://127.0.0.1:5213/tools/qa/cards-gallery.html");
  await page.evaluate(()=>import("/src/fonts.css"));
  const cards=page.locator(".trial-card-v2");await cards.first().waitFor();
  await page.evaluate(async()=>{await document.fonts.ready;await Promise.all([...document.images].map(i=>i.decode()));});
  const root=page.locator("#qa-cards");await root.evaluate(e=>{e.style.gridTemplateColumns=`repeat(5,${e.clientWidth>750?118:99}px)`;e.style.position="relative";e.style.height="auto";e.style.minHeight="100vh";e.style.overflow="visible";e.style.gridAutoRows="max-content";});
  const ink=cards.filter({hasText:"淬毒符"}).first();
  const cdp=await page.context().newCDPSession(page);await cdp.send("DOM.enable");await cdp.send("CSS.enable");
  const doc=await cdp.send("DOM.getDocument");
  const nodes=await cdp.send("DOM.querySelectorAll",{nodeId:doc.root.nodeId,selector:".trial-card-name"});
  const inkIndex=await ink.evaluate(e=>[...document.querySelectorAll(".trial-card-v2")].indexOf(e));
  const fonts=await cdp.send("CSS.getPlatformFontsForNode",{nodeId:nodes.nodeIds[inkIndex]});
  const results=await cards.evaluateAll(cc=>cc.map(c=>{const q=n=>c.querySelector(n);const title=q(".trial-card-name"),effects=q(".trial-card-text"),kind=q(".trial-card-kind");const sz=e=>parseFloat(getComputedStyle(e).fontSize);return {name:title.textContent,titleSize:sz(title),effectSize:sz(effects),kindSize:sz(kind),titleOverflow:title.scrollWidth-title.clientWidth,effectOverflow:effects.scrollHeight-effects.clientHeight,lines:effects.querySelectorAll(".trial-rule-line").length};}));
  console.log(JSON.stringify({phase,width,fonts,results}));
  await page.screenshot({path:join(output,`${phase}-${width}-gallery.png`),fullPage:true});
  if(phase==="before") {await page.addStyleTag({content:".trial .trial-card-name {font-synthesis:none}"});await page.screenshot({path:join(output,`no-synthesis-${width}.png`),fullPage:true});}
  else{assert.ok(results.every(r=>r.titleOverflow<=1&&r.effectOverflow<=2&&r.effectSize>r.kindSize),JSON.stringify(results));assert.ok(fonts.fonts.every(f=>f.isCustomFont),JSON.stringify(fonts));}
  await page.goto("http://127.0.0.1:5213/?trial=1&seed=3");await page.locator(".trial-option[data-kind=talisman]").tap();await page.locator(".trial-hand .trial-card-v2").first().waitFor();await page.evaluate(()=>document.fonts.ready);await page.screenshot({path:join(output,`${phase}-${width}-hand.png`)});
  await page.close();
 }
}finally{await browser?.close();await server.close();}
