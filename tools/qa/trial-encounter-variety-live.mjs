import {createServer} from 'vite';import {chromium} from '@playwright/test';import {existsSync,mkdirSync} from 'node:fs';import {join} from 'node:path';import {tmpdir} from 'node:os';import assert from 'node:assert/strict';
const dir=join(tmpdir(),'SwordCard139-enemy-live');mkdirSync(dir,{recursive:true});
const v=await createServer({server:{host:'127.0.0.1',port:5363,strictPort:true,watch:{ignored:['**/android/**','**/dist/**']}},cacheDir:join(dir,'vite')});let browser;
const key='swordcard.expedition.v7pool.v1',names=['toad','bell','mantis','judge','mirror','hourglass'];
try{await v.listen();browser=await chromium.launch({headless:true,executablePath:existsSync(chromium.executablePath())?undefined:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'});
for(const width of [667,844])for(const name of names){
 const height=width===667?375:390,p=await browser.newPage({viewport:{width,height},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
 p.setDefaultTimeout(18000);const errors=[];p.on('pageerror',e=>errors.push(e.message));await p.goto('http://127.0.0.1:5363/?trial=1');
 const fixture=await p.evaluate(async name=>{
  const {GAME_DB}=await import('/src/content/index.ts'),{createTrial,trialAction}=await import('/src/core/trial/run.ts'),{persistExpeditionV7Snapshot}=await import('/src/core/trial/expeditionCheckpoint.ts'),{expeditionActTwoMap,expeditionActThreeMap}=await import('/src/core/trial/expeditionMap.ts'),{encounterVariety,NEW_ENEMY,varietyEnemyAct}=await import('/src/core/trial/expeditionEncounterVariety.ts');
  const id=NEW_ENEMY[name],act=varietyEnemyAct(id);let chosen;
  outer:for(let seed=0;seed<200;seed++){
   const root=createTrial(GAME_DB,seed,'martial','expedition',0,'v2','v2','epic','v3','v7','choice','variety','variety'),map=act===2?expeditionActTwoMap(seed):act===3?expeditionActThreeMap(seed):root.expedition.map;
   for(const node of map.rows.flat()){
    if(!encounterVariety(node,map)?.includes(id))continue;
    const path=[];let cur=node;for(let row=node.row-1;row>=1;row--){cur=map.rows[row].find(n=>n.exits.includes(cur.id));if(!cur)break;path.unshift(cur.id);}
    if(path.length!==node.row-1)continue;
    let s=trialAction(GAME_DB,{...root,floor:node.row-1,expedition:{...root.expedition,map,path}},{type:'travel',node:node.id});
    if(!s.battle?.hand.some(c=>c.defId==='tr_strike'))continue;
    const index=s.battle.enemies.findIndex(e=>e.defId===id);if(index<0)continue;
    if(!persistExpeditionV7Snapshot(GAME_DB,localStorage,s))continue;
    chosen={seed,act,index,node:node.id,rule:s.battle.enemies[index].variety?.rule??null};break outer;
   }
  }
  if(!chosen)throw Error('No valid '+name+' fixture');localStorage.setItem('xiaoyao.save.0','enemy sentinel');localStorage.setItem('swordcard.trial.settings.v1',JSON.stringify({music:0,sfx:0,reduceMotion:true,showPerformance:false}));return chosen;
 },name);
 await p.reload();await p.getByRole('button',{name:'繼續武僧遠征',exact:true}).tap();
 const state=()=>p.evaluate(k=>JSON.parse(localStorage.getItem(k)).state,key);
 if(fixture.act>1)assert.equal(await p.locator('.trial-battle').getAttribute('data-arena'),fixture.act===2?'act2-city':'act3-sanctum');
 const foe=p.locator('.trial-foe[data-enemy="'+fixture.index+'"]');
 const actor=foe.locator('.trial-motion-actor');await actor.waitFor();assert.equal(await actor.getAttribute('data-sprite'),'x-'+name);
 await p.waitForFunction(n=>document.querySelector('.trial-motion-actor[data-sprite="x-'+n+'"]')?.dataset.ready==='true',name);
 assert.ok(await actor.locator('img').evaluate(e=>e.complete&&e.naturalWidth>0));
 const initial=await state();assert.equal(initial.expedition.encounterSet,'variety');
 if(fixture.rule){await foe.tap();await p.locator('.trial-enemy-rule-help').waitFor();assert.ok((await p.locator('.trial-enemy-rule-help').innerText()).length>10);await p.screenshot({path:join(dir,width+'-'+name+'-help.png')});await foe.tap();assert.equal(await p.locator('.trial-enemy-rule-help').count(),0);}
 await p.screenshot({path:join(dir,width+'-'+name+'-before.png')});
 const uid=initial.battle.hand.find(c=>c.defId==='tr_strike').uid;
 await p.locator('.trial-fan-slot[data-uid="'+uid+'"] .trial-card').tap();if(fixture.rule==='reflect'){await foe.locator('.trial-enemy-rule[data-forecast=true]').waitFor();await p.screenshot({path:join(dir,width+'-'+name+'-forecast.png')});}await foe.tap();
 const after=await state(),prev=initial.battle.enemies[fixture.index],next=after.battle?.enemies[fixture.index];assert.ok(next&&next.hp<prev.hp);
 if(fixture.rule==='flight')assert.equal(next.variety.count,1);
 if(fixture.rule==='reflect')assert.equal(next.variety.spent,true);
 if(fixture.rule==='timeLimit')assert.equal(next.variety.count,1);
 await p.screenshot({path:join(dir,width+'-'+name+'-after.png')});await p.reload();await p.getByRole('button',{name:'繼續武僧遠征',exact:true}).tap();assert.deepEqual(await state(),after);
 assert.equal(await p.evaluate(()=>localStorage.getItem('xiaoyao.save.0')),'enemy sentinel');assert.deepEqual(errors,[]);
 console.log(JSON.stringify({width,name,fixture,enemyHP:[prev.hp,next.hp],rule:next.variety,verified:true}));await p.close();
}
}finally{await browser?.close();await v.close();}
