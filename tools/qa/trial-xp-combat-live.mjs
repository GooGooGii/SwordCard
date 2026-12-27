import{createServer}from'vite';import{chromium}from'@playwright/test';import{existsSync,mkdirSync}from'node:fs';import{join}from'node:path';import{tmpdir}from'node:os';import assert from'node:assert/strict';
const dir=join(tmpdir(),'SwordCard140-xp-combat');mkdirSync(dir,{recursive:true});const v=await createServer({server:{host:'127.0.0.1',port:5376,strictPort:true,watch:{ignored:['**/android/**','**/dist/**']}},cacheDir:join(dir,'vite')});let browser;
const cases=[['blade','tr_xp_b_snap'],['talisman','tr_xp_t_stain'],['mechanist','tr_xp_m_refit'],['martial','tr_xp_a_pivot'],['blade','tr_xp_n_covenant']];
try{await v.listen();browser=await chromium.launch({headless:true,executablePath:existsSync(chromium.executablePath())?undefined:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'});
for(const width of [667,844])for(const [build,id]of cases){
 const p=await browser.newPage({viewport:{width,height:width===667?375:390},isMobile:true,hasTouch:true,reducedMotion:'reduce'});p.setDefaultTimeout(18000);const errors=[];p.on('pageerror',e=>errors.push(e.message));await p.goto('http://127.0.0.1:5376/?trial=1');
 const setup=await p.evaluate(async({build,id})=>{
  const{GAME_DB}=await import('/src/content/index.ts'),{trialDb,createTrial,trialAction,trialCanPlay}=await import('/src/core/trial/run.ts'),cp=await import('/src/core/trial/expeditionCheckpoint.ts'),{eligibleHandChoices}=await import('/src/core/battle/handChoice.ts');
  const pool=build==='martial'?'v7':build==='mechanist'?'v6':'v5',persist=pool==='v7'?cp.persistExpeditionV7Snapshot:pool==='v6'?cp.persistExpeditionV6Snapshot:cp.persistExpeditionV5Snapshot,key=pool==='v7'?cp.EXPEDITION_V7_CHECKPOINT_KEY:pool==='v6'?cp.EXPEDITION_V6_CHECKPOINT_KEY:cp.EXPEDITION_V5_CHECKPOINT_KEY,db=trialDb(GAME_DB,true,'v3',pool,'variety','variety','expanded'),def=db.cards[id];
  for(let seed=0;seed<100;seed++){
   const root=createTrial(GAME_DB,seed,build,'expedition',0,'v2','v2','epic','v3',pool,'choice','variety','variety','expanded');const uid=root.nextUid;root.deck.push({uid,defId:id,upgraded:false});root.nextUid++;
   const node=root.expedition.map.rows[1][0];let s=trialAction(GAME_DB,root,{type:'travel',node:node.id});if(!s.battle?.hand.some(c=>c.uid===uid))continue;
   const target=def.target==='enemy'?0:def.target==='ally'?0:null;if(trialCanPlay(db,s.battle,uid,target))continue;
   const opts=def.handChoice?eligibleHandChoices(db,s.battle,uid):[];if(def.handChoice&&!opts.length)continue;
   const action={type:'play',uid,target,...(opts.length?{pickUid:opts[0].uid}:{})};let expected;try{expected=trialAction(GAME_DB,s,action)}catch{continue}
   if(!persist(GAME_DB,localStorage,s))continue;localStorage.setItem('swordcard.trial.settings.v1',JSON.stringify({music:0,sfx:0,reduceMotion:true,showPerformance:false}));localStorage.setItem('xiaoyao.save.0','xp combat sentinel');return{key,seed,uid,target,cardTarget:def.target,choice:opts[0]?.uid??null,expected};
  }throw Error('no valid combat fixture '+id);
 },{build,id});
 await p.reload();await p.getByRole('button',{name:/^繼續.*遠征$/}).first().tap();
 const state=()=>p.evaluate(k=>JSON.parse(localStorage.getItem(k)).state,setup.key),before=await state();
 const card=p.locator('.trial-fan-slot[data-uid="'+setup.uid+'"] .trial-card');await card.waitFor();assert.ok(await card.locator('img').evaluate(async e=>{await e.decode();return e.complete&&e.naturalWidth===480}));await p.screenshot({path:join(dir,width+'-'+id+'-before.png')});
 await card.tap();if(setup.cardTarget==='enemy')await p.locator('.trial-foe[data-enemy="'+setup.target+'"]').tap();
 if(setup.choice!==null){const dialog=p.getByRole('dialog');await dialog.locator('.trial-card').first().tap();await p.screenshot({path:join(dir,width+'-'+id+'-choice.png')});await dialog.getByRole('button',{name:'確認',exact:true}).tap();}
 const after=await state();assert.deepEqual(after,{...setup.expected,events:[]});assert.notDeepEqual(after,before);await p.screenshot({path:join(dir,width+'-'+id+'-after.png')});await p.reload();await p.getByRole('button',{name:/^繼續.*遠征$/}).first().tap();assert.deepEqual(await state(),after);
 assert.equal(await p.evaluate(()=>localStorage.getItem('xiaoyao.save.0')),'xp combat sentinel');assert.deepEqual(errors,[]);
 console.log(JSON.stringify({width,build,id,choice:setup.choice,qi:[before.battle.qi,after.battle?.qi],hero:[before.battle.party[0].hp,after.battle?.party[0].hp],verified:true}));await p.close();
}
}finally{await browser?.close();await v.close();}
