import{createServer}from'vite';import{chromium}from'@playwright/test';import{existsSync,mkdirSync}from'node:fs';import{join}from'node:path';import{tmpdir}from'node:os';import assert from'node:assert/strict';
const dir=join(tmpdir(),'SwordCard140-expansion-live');mkdirSync(dir,{recursive:true});const v=await createServer({server:{host:'127.0.0.1',port:5375,strictPort:true,watch:{ignored:['**/android/**','**/dist/**']}},cacheDir:join(dir,'vite')});let browser;
try{await v.listen();browser=await chromium.launch({headless:true,executablePath:existsSync(chromium.executablePath())?undefined:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'});
for(const width of [667,844])for(const build of ['blade','talisman','mechanist','martial'])for(const mode of ['reward','shop']){
 const height=width===667?375:390,p=await browser.newPage({viewport:{width,height},isMobile:true,hasTouch:true,reducedMotion:'reduce'});p.setDefaultTimeout(18000);const errors=[];p.on('pageerror',e=>errors.push(e.message));await p.goto('http://127.0.0.1:5375/?trial=1');
 const fixture=await p.evaluate(async({build,mode})=>{
  const {GAME_DB}=await import('/src/content/index.ts'),{createTrial,trialAction}=await import('/src/core/trial/run.ts'),cp=await import('/src/core/trial/expeditionCheckpoint.ts');
  const pool=build==='mechanist'?'v6':build==='martial'?'v7':'v5',persist=pool==='v7'?cp.persistExpeditionV7Snapshot:pool==='v6'?cp.persistExpeditionV6Snapshot:cp.persistExpeditionV5Snapshot,key=pool==='v7'?cp.EXPEDITION_V7_CHECKPOINT_KEY:pool==='v6'?cp.EXPEDITION_V6_CHECKPOINT_KEY:cp.EXPEDITION_V5_CHECKPOINT_KEY;
  for(let seed=0;seed<400;seed++){
   const root=createTrial(GAME_DB,seed,build,'expedition',0,'v2','v2','epic','v3',pool,'choice','variety','variety','expanded'),map=root.expedition.map;let s,id,price=0;
   if(mode==='reward'){
    const node=map.rows[1].find(n=>n.kind==='battle');if(!node)continue;s=trialAction(GAME_DB,root,{type:'travel',node:node.id});if(s.battle?.enemies.length!==1)continue;
    const uid=s.battle.hand.find(c=>c.defId==='tr_strike')?.uid;if(uid===undefined)continue;
    s.battle.enemies[0].hp=1;s=trialAction(GAME_DB,s,{type:'play',uid,target:0});if(s.phase!=='loot')continue;
    id=s.rewards.find(id=>id.startsWith('tr_xp_'));if(!id)continue;s=trialAction(GAME_DB,s,{type:'loot',choice:'cards'});
   }else{
    const node=map.rows.flat().find(n=>n.kind==='shop');if(!node)continue;let cur=node;const path=[];
    for(let row=node.row-1;row>=1;row--){cur=map.rows[row].find(n=>n.exits.includes(cur.id));if(!cur)break;path.unshift(cur.id);}if(path.length!==node.row-1)continue;
    s=trialAction(GAME_DB,{...root,floor:node.row-1,gold:160,expedition:{...root.expedition,path}},{type:'travel',node:node.id});
    const offer=s.shop?.offers.find(o=>o.id.startsWith('tr_xp_')&&o.price<=s.gold);if(!offer)continue;id=offer.id;price=offer.price;
   }
   if(!persist(GAME_DB,localStorage,s))continue;localStorage.setItem('xiaoyao.save.0','xp sentinel');localStorage.setItem('swordcard.trial.settings.v1',JSON.stringify({music:0,sfx:0,reduceMotion:true,showPerformance:false}));return{key,seed,id,price};
  }throw Error('no valid candidate '+build+' '+mode);
 },{build,mode});
 await p.reload();await p.getByRole('button',{name:/^繼續.*遠征$/}).first().tap();
 const state=()=>p.evaluate(k=>JSON.parse(localStorage.getItem(k)).state,fixture.key),before=await state();assert.equal(before.expedition.cardExpansionSet,'expanded');assert.equal(before.phase,mode);
 const art='/assets/trial-v1/pool-x1/'+fixture.id.slice('tr_xp_'.length)+'.webp';
 const card=p.locator(mode==='reward'?'.trial-reward .trial-card':'.trial-wm-card .trial-card').filter({has:p.locator('img[src="'+art+'"]')});
 await card.first().waitFor();assert.ok(await card.first().locator('img').evaluate(e=>e.complete&&e.naturalWidth===480));
 await p.screenshot({path:join(dir,width+'-'+build+'-'+mode+'-before.png')});
 await card.first().tap();
 if(mode==='shop'){assert.deepEqual(await state(),before);await p.screenshot({path:join(dir,width+'-'+build+'-merchant-preview.png')});await p.locator('.trial-inspect-confirm').tap();}
 const after=await state();assert.equal(after.deck.length,before.deck.length+1);assert.equal(after.deck.at(-1).defId,fixture.id);assert.equal(after.deck.at(-1).uid,before.nextUid);assert.equal(after.gold,before.gold-fixture.price);
 await p.reload();await p.getByRole('button',{name:/^繼續.*遠征$/}).first().tap();assert.deepEqual(await state(),after);
 assert.equal(await p.evaluate(()=>localStorage.getItem('xiaoyao.save.0')),'xp sentinel');assert.deepEqual(errors,[]);
 console.log(JSON.stringify({width,build,mode,fixture,added:after.deck.at(-1).defId,verified:true}));await p.close();
}
}finally{await browser?.close();await v.close();}
