import {createServer} from "vite";
import {chromium} from "@playwright/test";
import {existsSync,mkdirSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import assert from "node:assert/strict";
const dir=join(tmpdir(),"SwordCard119-venom");mkdirSync(dir,{recursive:true});
const v=await createServer({server:{host:"127.0.0.1",port:5219,strictPort:true},cacheDir:join(dir,"vite")});
const routeSeed=Number(process.env.SWORDCARD_QA_SEED??3), preferredLane=process.env.SWORDCARD_QA_LANE;
const savedKey="swordcard.expedition.checkpoint.v1";
let browser;
try{
  await v.listen();
  browser=await chromium.launch({headless:true,executablePath:existsSync(chromium.executablePath())?undefined:"C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"});
  for(const build of process.argv.slice(2).length?process.argv.slice(2):["blade","talisman"]){
    const p=await browser.newPage({viewport:{width:667,height:375},isMobile:true,hasTouch:true,reducedMotion:"reduce"});
    p.setDefaultTimeout(7000);
    const errors=[];p.on("pageerror",e=>errors.push(e.message));
    const tap=name=>p.getByRole("button",{name,exact:typeof name==="string"}).tap();
    const done=p.getByRole("heading",{name:/^試煉(通過|結束)$/});
    await p.goto(`http://127.0.0.1:5219/?trial=1&seed=${routeSeed}`);
    const chosen=await p.evaluate(async()=>{
      const {expeditionMap}=await import("/src/core/trial/expeditionMap.ts");
      const {pickExpeditionEncounter}=await import("/src/core/trial/expeditionDifficulty.ts");
      function find(map){
        const nodes=map.rows.flat(),byId=new Map(nodes.map(n=>[n.id,n]));
        function visit(n){
          if(["elite","battle"].includes(n.kind)&&pickExpeditionEncounter(n).includes("expedition_venom_apothecary"))return {ids:[n.id],cost:n.kind==="elite"?4:1};
          const opts=n.exits.map(id=>visit(byId.get(id))).filter(Boolean).sort((a,b)=>a.cost-b.cost);
          return opts.length?{ids:[n.id,...opts[0].ids],cost:opts[0].cost+(n.kind==="elite"?4:n.kind==="battle"?1:0)}:null;
        }
        return visit(map.rows[0][0]);
      }
      const candidates=Array.from({length:80},(_,seed)=>({seed,path:find(expeditionMap(seed))})).filter(x=>x.path);
      candidates.sort((a,b)=>a.path.cost-b.path.cost||a.path.ids.length-b.path.ids.length);
      return candidates[0];
    });
    assert.ok(chosen?.path,JSON.stringify(chosen));
    console.log("venom legal route",JSON.stringify(chosen));
    await p.goto(`http://127.0.0.1:5219/?trial=1&seed=${chosen.seed}`);
    await p.evaluate(()=>localStorage.setItem("xiaoyao.save.0","story fixture"));
    await tap("十一層遠征");await p.locator(`.trial-option[data-kind=${build}]`).tap();await p.getByRole("button",{name:"開始試煉",exact:true}).tap();
    await p.evaluate(async()=>{
      // Use the production engine for legal moves and scores. No game writes:
      // every action below goes through an ordinary visible control on phone.
      const [{GAME_DB},{trialDb},{canPlay,effectiveCard},{trialComboPreview}]=await Promise.all([
        import("/src/content/index.ts"),import("/src/core/trial/run.ts"),import("/src/core/battle/index.ts"),import("/src/ui/trial/trialCombo.ts")
      ]);
      const db=trialDb(GAME_DB,true);
      window.getQAAction=(s)=>{
        const b=s.battle,hero=b.party[0];
        const targets=b.enemies.flatMap((e,i)=>e.dead?[]:[{...e,i}]).sort((a,b)=>a.hp-b.hp);
        const incoming=targets.reduce((n,e)=>{
          const m=db.enemies[e.defId].moves.find(x=>x.id===e.intent?.moveId);
          return n+(m?(m.damage??0)*(m.hits??1):0);
        },0);
        return b.hand.flatMap((c,i)=>{
          const def=effectiveCard(db,b,c),foe=targets[0],target=def.target==="enemy"?foe?.i??null:def.target==="ally"?0:null;
          if(canPlay(db,b,c.uid,target))return [];
          const preview=trialComboPreview(db,b,def,target);
          const burst=foe?def.effects.reduce((n,e)=>n+(e.kind==="detonate"?e.multiplier*foe.status.poison:0),0):0;
          const damage=(preview.damage??0)*preview.hits+burst;
          const guard=preview.block??0;
          const combo=def.effects.reduce((n,e)=>n+(e.kind==="stack"&&b.qi>def.cost&&b.hand.some(x=>x.defId===(e.key==="trial_edge"?"tr_split":"tr_ash"))?5*e.amount:0),0);
          const score=(def.cost===0?14:0)+damage+combo+(def.effects.some(e=>e.kind==="apply"&&e.status==="poison")?3:0)+
            (damage>0&&foe&&damage>=foe.hp+foe.block?40:0)+(guard>0&&incoming>hero.block?10+Math.min(guard,incoming-hero.block):0);
          return score>0?[{i,target:def.target==="enemy"?target:null,score}]:[];
        }).sort((a,b)=>b.score-a.score)[0]??null;
      };
    });
    let last=0;
    for(let i=0;i<390;i++){
      if(await done.count())break;
      const s=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)??"null")?.state,savedKey);
      if(!s){await done.waitFor();break;}
      if(s.floor!==last){last=s.floor;console.log(build+" floor "+last+" HP "+s.hp+" "+(s.battle?.enemies.map(e=>e.defId).join(",")??s.phase));}
      if(s.phase==="battle"&&s.battle.enemies.some(e=>e.defId==="expedition_venom_apothecary")){
        await p.emulateMedia({reducedMotion:"no-preference"});
        await p.locator('.trial-motion-actor[data-sprite="venom"][data-ready=true]').waitFor();
        await p.evaluate(async()=>{
          const im=new Image();im.src="/assets/trial-v1/motion/action/venom-cast.webp";await im.decode();
          window.venomLog=[];const loop=()=>{
            const n=document.querySelector('.trial-foe .trial-action-pose[data-action-sprite="venom"]');
            if(n){const a={clip:n.dataset.motionClip,phase:n.dataset.attackPhase,pos:getComputedStyle(n).backgroundPosition,hit:!!document.querySelector(".trial-hero .trial-impact.hit,.trial-hero .trial-impact.blocked")};
              if(JSON.stringify(a)!==JSON.stringify(window.venomLog.at(-1)))window.venomLog.push(a);}
            requestAnimationFrame(loop);
          };requestAnimationFrame(loop);
        });
        const cdp=await p.context().newCDPSession(p), shots=[];
        cdp.on("Page.screencastFrame",async e=>{await cdp.send("Page.screencastFrameAck",{sessionId:e.sessionId}).catch(()=>{});shots.push({data:e.data,time:e.metadata.timestamp});});
        await cdp.send("Page.startScreencast",{format:"jpeg",quality:72,maxWidth:667,maxHeight:375,everyNthFrame:1});
        for(let round=0;round<6;round++){
          if(await done.count())break;
          await p.locator(".trial-end:not([disabled])").waitFor();
          await p.locator(".trial-end").tap();
          await p.locator(".trial-end:not([disabled]),.trial-loss-coach").first().waitFor();
          if(await p.evaluate(()=>window.venomLog.some(x=>x.phase==="impact"&&x.hit)))break;
        }
        await p.waitForTimeout(400);await cdp.send("Page.stopScreencast");
        const fs=await import("node:fs");
        shots.forEach((e,i)=>fs.writeFileSync(join(dir,`venom-${String(i).padStart(4,"0")}.jpg`),Buffer.from(e.data,"base64")));
        fs.writeFileSync(join(dir,"venom-times.json"),JSON.stringify(shots.map(e=>e.time)));
        const log=await p.evaluate(()=>window.venomLog);
        assert.ok(log.some(a=>a.clip==="cast"&&a.phase==="windup"),JSON.stringify(log));
        assert.ok(log.some(a=>a.clip==="cast"&&a.phase==="impact"&&a.hit),JSON.stringify(log));
        console.log("venom cast via ordinary route and touch",JSON.stringify(log));break;
      }
      if(s.phase==="route"){
        const preferred=p.locator(`button[data-route-node="${chosen.path.ids[s.floor+1]}"]`);
        if(preferred&&await preferred.count())await preferred.tap();else await p.locator("button[data-route-node]").first().tap();
      }else if(s.phase==="battle"){
        const play=await p.evaluate(state=>window.getQAAction(state),s);
        if(!play)await tap("結束回合");
        else{
          await p.locator(".trial-hand .trial-card").nth(play.i).tap();
          if(play.target!==null)await p.locator(`.trial-foe[data-enemy="${play.target}"]`).tap();
        }
      }else if(s.phase==="loot"){
        if(s.loot.coins)await tap(/^拾取 \d+ 文$/);
        else if(s.loot.relic)await tap("挑選一件法寶");
        else if(s.rewards.length)await tap("查看卡牌獎勵");
        else if(s.loot.potion)await tap("略過此藥品");
        else await tap("繼續前進");
      }else if(s.phase==="reward"){
        const names=build==="blade"?["穿林雙斬","破綻一劍","疾風斬"]:["引毒爆","火符","淬毒符"];
        const preferred=p.locator(".trial-reward .trial-card").filter({hasText:new RegExp(names.join("|"))}).first();
        if(await preferred.count())await preferred.tap();else await tap("略過，不加入牌組");
      }else if(s.phase==="relic"){await p.locator(".trial-options .trial-option").first().tap();}
      else if(s.phase==="camp"){await tap(/^休息/);}
      else if(s.phase==="shop"){await tap("離開商店");}
      else if(s.phase==="event"){await p.locator('[data-event-choice="pass"]').tap();}
      else break;
    }
    assert.ok(await p.evaluate(()=>window.venomLog?.some(x=>x.phase==="impact"&&x.hit)));
    assert.equal(await p.evaluate(()=>localStorage.getItem("xiaoyao.save.0")),"story fixture");
    assert.deepEqual(errors,[]);
    await p.close();
  }
}finally{await browser?.close();await v.close();}
