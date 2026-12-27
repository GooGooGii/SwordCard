import {createServer} from "vite";
import {chromium} from "@playwright/test";
import {existsSync,mkdirSync} from "node:fs";
import {join} from "node:path";
import {tmpdir} from "node:os";
import assert from "node:assert/strict";
const mode=process.argv[2]==="base"?"base":"upgraded";
const out=join(tmpdir(),"SwordCard132-card-type");mkdirSync(out,{recursive:true});
const v=await createServer({server:{host:"127.0.0.1",port:5315,strictPort:true,watch:{ignored:["**/android/**","**/dist/**"]}}});let b;
try{await v.listen();b=await chromium.launch({headless:true,executablePath:existsSync(chromium.executablePath())?undefined:"C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"});
 const p=await b.newPage({viewport:{width:844,height:390},isMobile:true,hasTouch:true,reducedMotion:"reduce"});await p.goto(`http://127.0.0.1:5315/tools/qa/cards-gallery.html?pool=v4&${mode==="base"?"expedition=1":"upgrades=1"}`);await p.evaluate(()=>import('/src/fonts.css'));
 const cards=p.locator('.trial-card-v2');await cards.first().waitFor();assert.equal(await cards.count(),56);await p.evaluate(async()=>{await document.fonts.ready;await Promise.all([...document.images].map(i=>i.decode()));});
 let faults=[];for(const width of [88,96,118,145]){
   await p.locator('#qa-cards').evaluate((r,w)=>{r.style.gridTemplateColumns=`repeat(5,${w}px)`;r.style.position='relative';r.style.height='auto';r.style.minHeight='100vh';r.style.overflow='visible';r.style.gridAutoRows='max-content';},width);
   const rows=await cards.evaluateAll(cc=>cc.map(c=>{const title=c.querySelector('.trial-card-name'),text=c.querySelector('.trial-card-text'),seal=c.querySelector('.trial-seal'),kind=c.querySelector('.trial-card-kind');const range=document.createRange();range.selectNodeContents(title);const r=range.getBoundingClientRect(),t=title.getBoundingClientRect(),s=seal.getBoundingClientRect();const overlap=Math.max(0,Math.min(r.right,s.right)-Math.max(r.left,s.left))*Math.max(0,Math.min(r.bottom,s.bottom)-Math.max(r.top,s.top));return {name:title.textContent,overflow:title.scrollWidth-title.clientWidth,effectOverflow:text.scrollHeight-text.clientHeight,titleOutside:r.right>t.right+1||r.left<t.left-1,costOverlap:overlap,ratio:c.offsetWidth/c.offsetHeight,ink:getComputedStyle(title).color,effectSize:parseFloat(getComputedStyle(text).fontSize),kindSize:parseFloat(getComputedStyle(kind).fontSize)};}));
   const f=rows.filter(r=>r.overflow>1||r.effectOverflow>2||r.titleOutside||r.costOverlap>1||r.ratio<.68||r.ratio>.72||r.effectSize<=r.kindSize).map(r=>({width,...r}));faults.push(...f);if(f.length)console.log(JSON.stringify(f));await p.screenshot({path:join(out,`${mode}-${width}.png`),fullPage:true});console.log(width,rows.length,'cards', 'max overflow',Math.max(...rows.map(r=>r.effectOverflow)), 'title ink',rows[0].ink);
 }
 assert.deepEqual(faults,[]);await p.close();
}finally{await b?.close();await v.close();}