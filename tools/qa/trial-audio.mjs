import {createServer} from 'vite';import {chromium} from '@playwright/test';import {existsSync,mkdirSync,writeFileSync} from 'node:fs';import {join} from 'node:path';import {tmpdir} from 'node:os';import assert from 'node:assert/strict';
const dir=join(tmpdir(),'SwordCard128-audio');mkdirSync(dir,{recursive:true});const server=await createServer({server:{host:'127.0.0.1',port:5282,strictPort:true},cacheDir:join(dir,'vite')});let browser;
const key='swordcard.expedition.checkpoint.v1';
try{
 await server.listen();browser=await chromium.launch({headless:true,executablePath:existsSync(chromium.executablePath())?undefined:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'});
 for(const [width,reduced] of [[667,false],[844,true]]){
  const p=await browser.newPage({viewport:{width,height:width===667?375:390},isMobile:true,hasTouch:true,reducedMotion:reduced?'reduce':'no-preference'});
  await p.addInitScript(()=>{
   const connect=AudioNode.prototype.connect,streams=new WeakMap();
   AudioNode.prototype.connect=function(dest,...args){if(dest===this.context.destination&&this.context.createMediaStreamDestination){let tap=streams.get(this.context);if(!tap){tap=this.context.createMediaStreamDestination();streams.set(this.context,tap);window.qaStream=tap.stream;window.qaContext=this.context;}connect.call(this,tap);}return connect.call(this,dest,...args);};
   window.qaStart=()=>{window.qaParts=[];window.qaRecorder=new MediaRecorder(window.qaStream,{mimeType:'audio/webm;codecs=opus'});window.qaRecorder.ondataavailable=e=>window.qaParts.push(e.data);window.qaRecorder.start();};
   window.qaStop=()=>new Promise(resolve=>{window.qaRecorder.onstop=async()=>resolve(Array.from(new Uint8Array(await new Blob(window.qaParts,{type:'audio/webm'}).arrayBuffer())));window.qaRecorder.stop();});
  });
  await p.goto('http://127.0.0.1:5282/?trial=1&seed=3');
  await p.evaluate(reduced=>localStorage.setItem('swordcard.trial.settings.v1',JSON.stringify({music:0.6,sfx:0.8,reduceMotion:reduced,showPerformance:false})),reduced);await p.reload();
  const tap=n=>p.getByRole('button',{name:n,exact:true}).tap();
  const music=()=>p.evaluate(async()=>({id:(await import('/src/platform/audio.ts')).musicPlaying(),ctx:window.qaContext?.state}));
  const waitMusic=async id=>{await p.waitForFunction(async id=>(await import('/src/platform/audio.ts')).musicPlaying()===id,id);assert.equal((await music()).ctx,'running');};
  const capture=async(name,fn)=>{await p.evaluate(()=>window.qaStart());await fn();const bytes=await p.evaluate(()=>window.qaStop());assert.ok(bytes.length>(name==="muted"?100:1000));writeFileSync(join(dir,`${width}-${name}.webm`),Buffer.from(bytes));return bytes.length;};
  await tap('十一層遠征');await waitMusic('title');
  await p.locator('.trial-option[data-kind=blade]').tap();await tap('開始試煉');await waitMusic('journey');
  await p.locator('button[data-route-node]').first().tap();await waitMusic('battle');
  const b1=await capture('music',()=>p.waitForTimeout(2200));
  await p.evaluate(async()=>{(await import('/src/platform/audio.ts')).setVolumes(0,1)});await p.waitForTimeout(900);
  // real saved reducer result
  const before=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)).state,key);const i=before.battle.hand.findIndex(c=>c.defId==='tr_strike');assert.ok(i>=0);
  const b2=await capture('sfx',async()=>{await p.locator('.trial-hand .trial-card').nth(i).tap();await p.locator('.trial-foe[data-enemy="0"]').tap();await p.waitForTimeout(reduced?750:1250);});
  const after=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)).state,key);assert.ok(after.battle.enemies[0].hp<before.battle.enemies[0].hp);
  await p.evaluate(async()=>{(await import('/src/platform/audio.ts')).setVolumes(0,0)});await p.waitForTimeout(1000);const b3=await capture('muted',()=>p.waitForTimeout(800));
  console.log(JSON.stringify({width,reduced,track:await music(),enemyHp:[before.battle.enemies[0].hp,after.battle.enemies[0].hp],recordedBytes:[b1,b2,b3]}));await p.close();
 }
}finally{await browser?.close();await server.close();}