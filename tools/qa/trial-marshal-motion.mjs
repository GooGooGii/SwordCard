import {createServer} from "vite";
import {chromium} from "@playwright/test";
import {existsSync,mkdirSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import assert from "node:assert/strict";
const dir=join(tmpdir(),"SwordCard121-marshal");mkdirSync(dir,{recursive:true});
const v=await createServer({server:{host:"127.0.0.1",port:5226,strictPort:true},cacheDir:join(dir,"vite")});
const routeSeed=Number(process.env.SWORDCARD_QA_SEED??7), preferredLane=process.env.SWORDCARD_QA_LANE??"2";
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
    await p.goto(`http://127.0.0.1:5226/?trial=1&seed=${routeSeed}`);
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
      if(s.phase==="battle"&&s.battle.enemies.some(e=>e.defId==="expedition_crimson_marshal")){
        await p.emulateMedia({reducedMotion:"no-preference"});
        await p.locator('.trial-motion-actor[data-sprite="marshal"][data-ready=true]').waitFor();
        await p.evaluate(async()=>{
          const im=new Image();im.src="/assets/trial-v1/motion/action/marshal-attack.webp";await im.decode();
          window.marshalLog=[];window.bannerLog=[];const loop=()=>{
            const banner=document.querySelector(".trial-turn-banner.maneuver");if(banner){const r=banner.getBoundingClientRect();const m={x:r.x,w:r.width,c:r.x+r.width/2,text:banner.textContent};if(JSON.stringify(m)!==JSON.stringify(window.bannerLog.at(-1)))window.bannerLog.push(m);}
            const n=document.querySelector('.trial-foe .trial-action-pose[data-action-sprite="marshal"]');
            if(n){const a={phase:n.dataset.attackPhase,pos:getComputedStyle(n).backgroundPosition,heroHit:!!document.querySelector(".trial-hero .trial-impact.hit,.trial-hero .trial-impact.blocked"),hp:Number(document.querySelector(".trial-hero .trial-health")?.getAttribute("aria-valuenow")),inputLocked:document.querySelector(".trial-end")?.disabled};
              if(JSON.stringify(a)!==JSON.stringify(window.marshalLog.at(-1)))window.marshalLog.push(a);}
            requestAnimationFrame(loop);
          };requestAnimationFrame(loop);
        });
        const cdp=await p.context().newCDPSession(p), shots=[];
        cdp.on("Page.screencastFrame",async e=>{await cdp.send("Page.screencastFrameAck",{sessionId:e.sessionId}).catch(()=>{});shots.push({data:e.data,time:e.metadata.timestamp});});
        await cdp.send("Page.startScreencast",{format:"jpeg",quality:72,maxWidth:667,maxHeight:375,everyNthFrame:1});
        for(let round=0;round<8;round++){
          if(await done.count())break;
          await p.locator(".trial-end:not([disabled])").waitFor();
          await p.locator(".trial-end").tap();
          await p.locator(".trial-end:not([disabled]),.trial-loss-coach").first().waitFor();
          if(await p.evaluate(()=>window.marshalLog.some(x=>x.phase==="impact3"&&x.heroHit)))break;
        }
        await p.waitForTimeout(400);
        await cdp.send("Page.stopScreencast");
        const fs=await import("node:fs");
        shots.forEach((e,i)=>fs.writeFileSync(join(dir,`marshal-${String(i).padStart(4,"0")}.jpg`),Buffer.from(e.data,"base64")));
        fs.writeFileSync(join(dir,"marshal-times.json"),JSON.stringify(shots.map(e=>e.time)));
        const log=await p.evaluate(()=>window.marshalLog);
        const banners=await p.evaluate(()=>window.bannerLog);assert.ok(banners.length>0&&banners.every(b=>b.x>=0&&b.x+b.w<=667&&Math.abs(b.c-333.5)<2),JSON.stringify(banners));
        assert.ok(log.some(a=>a.phase==="windup"),JSON.stringify(log));
        const phases=["impact","impact2","impact3"].map(phase=>log.find(a=>a.phase===phase&&a.heroHit));
        assert.ok(phases.every(Boolean),JSON.stringify(log));
        assert.ok(phases.every(a=>a.inputLocked),JSON.stringify(phases));
        assert.ok(phases[0].hp>phases[1].hp&&phases[1].hp>phases[2].hp,JSON.stringify(phases));
        assert.ok(log.some(a=>a.phase==="windup"&&(a.pos.startsWith("33.3333%")||a.pos.startsWith("66.6667%"))),JSON.stringify(log));
        console.log("marshal three distinct direct hits through ordinary touch UI",JSON.stringify(log));
        break;
      }
      if(s.phase==="route"){
        const preferred=preferredLane===undefined?null:p.locator(`button[data-route-node="${s.floor+1}:${preferredLane}"]`);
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
    assert.equal(last,6);
    assert.equal(await p.evaluate(()=>localStorage.getItem("xiaoyao.save.0")),"story fixture");
    assert.deepEqual(errors,[]);
    await p.close();
  }
}finally{await browser?.close();await v.close();}
