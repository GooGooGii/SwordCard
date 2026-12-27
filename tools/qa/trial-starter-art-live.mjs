import{createServer}from'vite';import{chromium}from'@playwright/test';import{existsSync,mkdirSync}from'node:fs';import{join}from'node:path';import{tmpdir}from'node:os';import assert from'node:assert/strict';
const out=join(tmpdir(),'SwordCard140-starter-live');mkdirSync(out,{recursive:true});const v=await createServer({server:{host:'127.0.0.1',port:5371,strictPort:true,watch:{ignored:['**/android/**','**/dist/**']}},cacheDir:join(out,'vite')});let browser;
try{await v.listen();browser=await chromium.launch({headless:true,executablePath:existsSync(chromium.executablePath())?undefined:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'});
for(const width of [667,844])for(const build of ['blade','talisman','mechanist','martial']){
 const p=await browser.newPage({viewport:{width,height:width===667?375:390},hasTouch:true,isMobile:true,reducedMotion:'reduce'});p.setDefaultTimeout(18000);const errors=[];p.on('pageerror',e=>errors.push(e.message));
 const tap=n=>p.getByRole('button',{name:n,exact:true}).tap();
 await p.goto('http://127.0.0.1:5371/?trial=1&seed=2');await p.evaluate(()=>localStorage.setItem('swordcard.trial.settings.v1',JSON.stringify({music:0,sfx:0,reduceMotion:true,showPerformance:false})));await p.reload();
 await tap('流派遠征');await p.locator('.trial-cs-portrait[data-build="'+build+'"]').tap();await p.locator('.trial-class-length').selectOption('epic');await tap('開始試煉');
 await p.locator('button[data-route-node]').first().tap();await p.locator('.trial-hand .trial-card').first().waitFor();
 await p.evaluate(async()=>{await document.fonts.ready;await Promise.all([...document.images].filter(i=>i.src.includes('/basic-v2/')).map(i=>i.decode()));});
 const basic=await p.locator('.trial-hand img[src*="/basic-v2/"]').evaluateAll(els=>els.map(e=>({src:e.src,width:e.naturalWidth,height:e.naturalHeight})));
 assert.ok(basic.length>0&&basic.every(e=>e.src.includes('/basic-v2/'+build+'-')&&e.width===480&&e.height===320),JSON.stringify(basic));
 const hand=await p.locator('.trial-hand .trial-card').evaluateAll(els=>els.map(e=>{const r=e.getBoundingClientRect(),t=e.querySelector('.trial-card-text');return{w:e.offsetWidth,h:e.offsetHeight,bottom:r.bottom,text:t?.innerText,overflow:t&&Math.max(t.scrollHeight-t.clientHeight,t.scrollWidth-t.clientWidth),art:e.querySelector('img')?.getAttribute('src')}}));
 assert.ok(hand.every(c=>Math.abs(c.w/c.h-.70)<.025&&c.bottom<=p.viewportSize().height+1&&c.overflow<=1),JSON.stringify(hand));
 await p.screenshot({path:join(out,width+'-'+build+'-hand.png')});
 await p.locator('.trial-combat-head .trial-tool').nth(1).tap();await p.locator('.trial-deck-gallery').waitFor();
 await p.evaluate(async()=>{await Promise.all([...document.images].filter(i=>i.src.includes('/basic-v2/')).map(i=>i.decode()));});
 const arts=await p.locator('.trial-deck-gallery img[src*="/basic-v2/"]').evaluateAll(els=>els.map(e=>e.getAttribute('src')));
 assert.ok(arts.some(s=>s.endsWith(build+'-strike.webp'))&&arts.some(s=>s.endsWith(build+'-guard.webp')),JSON.stringify(arts));await p.screenshot({path:join(out,width+'-'+build+'-deck.png')});
 assert.deepEqual(errors,[]);console.log(JSON.stringify({width,build,hand:hand.length,basic:basic.length,deck:arts,verified:true}));await p.close();
}
}finally{await browser?.close();await v.close();}
