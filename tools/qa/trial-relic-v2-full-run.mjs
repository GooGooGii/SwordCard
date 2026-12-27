import {createServer} from "vite";
import {chromium} from "@playwright/test";
import {existsSync,mkdirSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import assert from "node:assert/strict";
const dir=join(tmpdir(),"SwordCard127-full-run");mkdirSync(dir,{recursive:true});
const v=await createServer({server:{host:"127.0.0.1",port:5279,strictPort:true},cacheDir:join(dir,"vite")});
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
    await p.goto(`http://127.0.0.1:5279/?trial=1&seed=${routeSeed}`);
    await p.evaluate(()=>localStorage.setItem("xiaoyao.save.0","story fixture"));
    await tap("十一層遠征");await p.locator(`.trial-option[data-kind=${build}]`).tap();await p.getByRole("button",{name:"開始試煉",exact:true}).tap();
    await p.evaluate(async()=>{
      // Use the production engine for legal moves and scores. No game writes:
      // every action below goes through an ordinary visible control on phone.
      const [{GAME_DB},{trialDb,trialCanPlay:canPlay},{effectiveCard},{trialComboPreview}]=await Promise.all([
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
          const execute=def.effects.find(e=>e.kind==="execute");const executeDamage=execute&&foe?(!db.enemies[foe.defId].isBoss&&!db.enemies[foe.defId].isField&&foe.hp*100<foe.maxHp*execute.below?foe.hp:execute.fallback):0;
          const damage=(preview.damage??0)*preview.hits+burst+executeDamage;
          const guard=preview.block??0;
          const combo=def.effects.reduce((n,e)=>n+(e.kind==="stack"&&b.qi>def.cost&&b.hand.some(x=>x.defId===(e.key==="trial_edge"?"tr_split":"tr_ash"))?5*e.amount:0),0);
          const special=def.effects.reduce((n,e)=>n+(e.kind==="counter"&&incoming>0?e.amount:0)+(e.kind==="strength"&&foe?.hp>28?e.amount*4:0)+(e.kind==="self_damage"?-e.amount*1.4:0)+(e.kind==="draw"?e.amount*2:0),0);
          const score=(def.cost===0?14:0)+damage+combo+special+(def.effects.some(e=>e.kind==="apply"&&e.status==="poison")?3:0)+
            (damage>0&&foe&&damage>=foe.hp+foe.block?40:0)+(guard>0&&incoming>hero.block?10+Math.min(guard,incoming-hero.block):0);
          return score>0?[{i,target:def.target==="enemy"?target:null,score}]:[];
        }).sort((a,b)=>b.score-a.score)[0]??null;
      };
    });
    let last=0;const picked=[],played=[];const v2=new Set(["tr_riposte","tr_resolve","tr_bloodedge","tr_miasma","tr_inkwell","tr_reap"]);
    for(let i=0;i<390;i++){
      if(await done.count())break;
      const s=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)??"null")?.state,savedKey);
      if(!s){await done.waitFor();break;}
      if(s.floor!==last){last=s.floor;console.log(build+" floor "+last+" HP "+s.hp+" "+(s.battle?.enemies.map(e=>e.defId).join(",")??s.phase));}
      if(s.phase==="route"){
        const preferred=preferredLane===undefined?null:p.locator(`button[data-route-node="${s.floor+1}:${preferredLane}"]`);
        if(preferred&&await preferred.count())await preferred.tap();else await p.locator("button[data-route-node]").first().tap();
      }else if(s.phase==="battle"){
        const play=await p.evaluate(state=>window.getQAAction(state),s);
        if(!play)await tap("結束回合");
        else{
          if(v2.has(s.battle.hand[play.i]?.defId))played.push(s.battle.hand[play.i].defId);
          await p.locator(".trial-hand .trial-card").nth(play.i).tap();
          if(play.target!==null)await p.locator(`.trial-foe[data-enemy="${play.target}"]`).tap();
        }
      }else if(s.phase==="loot"){
        if(s.loot.coins)await tap(/^拾取 \d+ 文$/);
        else if(s.loot.relic)await tap("挑選一件法寶（3 選 1）");
        else if(s.rewards.length)await tap("查看卡牌獎勵");
        else if(s.loot.potion)await tap("略過此藥品");
        else await tap("繼續前進");
      }else if(s.phase==="reward"){
        const names=build==="blade"?["穿林雙斬","破綻一劍","疾風斬"]:["引毒爆","火符","淬毒符"];
        const preferred=p.locator(".trial-reward .trial-card").filter({hasText:new RegExp(names.join("|"))}).first();
        const newIndex=s.floor>1?s.rewards.findIndex(id=>v2.has(id)):-1;
        if(newIndex>=0){picked.push(s.rewards[newIndex]);await p.locator(".trial-reward .trial-card").nth(newIndex).tap();}else if(await preferred.count())await preferred.tap();else await tap("略過，不加入牌組");
      }else if(s.phase==="relic"){const opts=p.locator(".trial-relic-pedestal");const newer=opts.filter({has:p.locator("img[src$=\"venom.webp\"],img[src$=\"spring.webp\"],img[src$=\"furnace.webp\"],img[src$=\"purse.webp\"]")});const chosen=(await newer.count()?newer:opts).first();console.log(build+" relic "+await chosen.getAttribute("data-relic"));await chosen.tap();await p.getByRole("button",{name:/^領取「/}).tap();}
      else if(s.phase==="camp"){await tap(/^休息/);}
      else if(s.phase==="shop"){await tap("離開商店");}
      else if(s.phase==="event"){await p.locator('[data-event-choice="pass"]').tap();}
      else break;
    }
    const result=await done.innerText();
    await p.screenshot({path:join(dir,build+"-seed"+routeSeed+(preferredLane===undefined?"":"-lane"+preferredLane)+"-result.png")});
    assert.equal(last,11);assert.ok(picked.length>=1&&played.length>=1,JSON.stringify({picked,played}));console.log(build,"picked and used actual new cards",JSON.stringify({picked,played}));
    assert.equal(result,"試煉通過");
    assert.equal(await p.evaluate(()=>localStorage.getItem("xiaoyao.save.0")),"story fixture");
    const progress=await p.evaluate(()=>JSON.parse(localStorage.getItem("swordcard.expedition.challenge.v1")??"null"));
    assert.equal(progress.cleared[build],0);assert.equal(progress.cleared[build==="blade"?"talisman":"blade"],-1);
    await tap("回開局換牌組");await p.locator(".trial-tier-btn[data-tier='1']:not([disabled])").waitFor();
    assert.ok(await p.locator(".trial-tier-btn[data-tier='2']").isDisabled());
    console.log(build+" actual normal win unlocked challenge 1 only");
    assert.deepEqual(errors,[]);
    console.log(build+" completed via touch UI "+result);
    await p.close();
  }
}finally{await browser?.close();await v.close();}
