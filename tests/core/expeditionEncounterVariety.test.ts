import {describe,it,expect} from 'vitest';
import {GAME_DB} from '../../src/content';
import {startBattle,playCard,endTurn,usePotion,previewCard} from '../../src/core/battle';
import {buildEnemyIntentOverview} from '../../src/core/battle/intentOverview';
import {createTrial,trialAction,trialDb,type TrialState,type TrialBuild} from '../../src/core/trial/run';
import {parseExpeditionSnapshot} from '../../src/core/trial/expeditionSnapshot';
import {persistExpeditionV7Snapshot,loadExpeditionV7Checkpoint,type CheckpointStorage} from '../../src/core/trial/expeditionCheckpoint';
import {expeditionMap,expeditionActTwoMap,expeditionActThreeMap,type ExpeditionMap} from '../../src/core/trial/expeditionMap';
import {pickExpeditionEncounter} from '../../src/core/trial/expeditionDifficulty';
import {NEW_ENEMY as N,VARIETY_ENEMIES,encounterVariety,expeditionFormation,validEnemyVariety} from '../../src/core/trial/expeditionEncounterVariety';
import {withTrialPotions} from '../../src/core/trial/expeditionPotions';
import type {BattleState,CardDef,Effect} from '../../src/core/types';

const base=trialDb(GAME_DB,true,'v3','v7',undefined,'variety');
const C=(id:string,type:CardDef['type'],target:CardDef['target'],effects:Effect[],cost=0):CardDef=>({id,name:id,owner:'li_xiaoyao',type,target,cost,effects,rarity:'common',motion:'strike',canon:'test'});
const db={...base,cards:{...base.cards,
 x_hit:C('x_hit','attack','enemy',[{kind:'damage',amount:10}]),
 x_tri:C('x_tri','attack','enemy',[{kind:'damage',amount:10,hits:3}]),
 x_zap:C('x_zap','spell','enemy',[{kind:'damage',amount:10}]),
 x_all:C('x_all','attack','all_enemies',[{kind:'damage_all',amount:10}]),
 x_blk:C('x_blk','skill','self',[{kind:'block',amount:1}]),
 x_draw:C('x_draw','skill','self',[{kind:'draw',amount:1}]),
 x_pois:C('x_pois','attack','enemy',[{kind:'apply',status:'poison',amount:3}]),
 x_end:C('x_end','skill','self',[{kind:'end_turn'}]),
}};
const deck=Array.from({length:12},(_,i)=>({uid:i+1,defId:i%2?'tr_guard':'tr_strike',upgraded:false}));
const fight=(ids:string[],hp=300)=>startBattle(db,{seed:11,party:[{charId:'li_xiaoyao',hp,maxHp:hp}],deck,enemies:ids}).state;
/** Replace the hand with the named cards (uids 500+) and plenty of qi; the deck is untouched so draws stay legal. */
function give(s:BattleState,ids:string[]):BattleState{const t=structuredClone(s);t.hand=ids.map((defId,i)=>({uid:500+i,defId,upgraded:false}));t.qi=99;return t;}
const play=(s:BattleState,i:number,target:number|null=0)=>playCard(db,s,500+i,target);
const foeHp=(s:BattleState,i=0)=>s.enemies[i]!.hp;
const loss=(a:BattleState,b:BattleState,i=0)=>a.enemies[i]!.hp-b.enemies[i]!.hp;
const heroHp=(s:BattleState)=>s.party[0]!.hp;

describe('1.39 encounter variety: definitions and selection',()=>{
 it('six original definitions; only the four reactive enemies carry state; no variety enemy without the opt-in',()=>{
  expect(Object.keys(VARIETY_ENEMIES)).toHaveLength(6);
  const s=fight([N.toad,N.bell,N.mantis,N.judge,N.mirror,N.hourglass]).enemies;
  expect(s.map(e=>e.variety?.rule)).toEqual([undefined,undefined,'flight','skillPunish','reflect','timeLimit']);
  for(const [expedition,pool,item] of [[false,undefined,undefined],[true,undefined,undefined],[true,'v7','variety']] as const)expect(trialDb(GAME_DB,expedition,expedition?'v3':undefined,pool,item).enemies[N.toad]).toBeUndefined();
  expect(base.enemies[N.toad]).toBeDefined();
 });
 it('selector is deterministic, salted per act/node, bounded, 3+ combos per act and 12+ overall over 100 seeds',()=>{
  const seen=[new Set<string>(),new Set<string>(),new Set<string>()];let hit=0,total=0;
  for(let seed=0;seed<100;seed++)for(const m of [expeditionMap(seed),expeditionActTwoMap(seed),expeditionActThreeMap(seed)]){
   const act=(m.act??1)-1;
   for(const n of m.rows.flat()){const a=encounterVariety(n,m);expect(encounterVariety(n,m)).toEqual(a);
    if(n.row<=1||n.kind==='boss'||n.kind==='camp'||n.kind==='shop'||n.kind==='event'||n.kind==='start'||n.encounter)expect(a).toBeNull();
    if(n.kind==='battle'||n.kind==='elite')total++;
    if(a){hit++;expect(a.length).toBeLessThanOrEqual(3);expect(a.some(id=>id in VARIETY_ENEMIES)).toBe(true);expect(a).not.toEqual([N.bell]);
     for(const id of a)expect(base.enemies[id]).toBeDefined();seen[act]!.add(a.join(','));}}}
  for(const x of seen)expect(x.size).toBeGreaterThanOrEqual(3);
  expect(new Set(seen.flatMap(x=>[...x])).size).toBeGreaterThanOrEqual(12);
  expect(hit/total).toBeGreaterThan(.2);expect(hit/total).toBeLessThan(.5);
  // act-1 elite and act formations never use an enemy from another act
  for(const f of seen[0]!)expect(f).not.toMatch(/mantis|judge|mirror|hourglass/);
  for(const f of seen[1]!)expect(f).not.toMatch(/toad|bell|mirror|hourglass/);
  for(const f of seen[2]!)expect(f).not.toMatch(/toad|bell|mantis|judge/);
 });
 it('selection reads nothing but (seed, act, node): same node, different run options give the same formation',()=>{
  const m=expeditionMap(5),n=m.rows.flat().find(x=>x.row>=3&&x.kind==='battle'&&encounterVariety(x,m))!;
  const legacy=pickExpeditionEncounter(n,m);
  expect(expeditionFormation(n,m,undefined,legacy)).toBe(legacy);
  expect(expeditionFormation(n,m,'variety',legacy)).toEqual(encounterVariety(n,m));
  expect(expeditionFormation(n,undefined,'variety',legacy)).toBe(legacy);
 });
});

describe('flight (碧翅螳)',()=>{
 const hit=(s:BattleState,i:number)=>play(s,i).state;
 it('halves direct attacks; the second hit (even into block) grounds it; later hits are full; skills and poison never count',()=>{
  let s=give(fight([N.mantis]),['x_blk','x_pois','x_hit','x_hit','x_hit','x_zap']);
  const hp0=foeHp(s);
  s=hit(s,0);s=hit(s,1);expect(s.enemies[0]!.variety).toMatchObject({count:0,spent:false});expect(s.enemies[0]!.status.poison).toBe(3);
  const p=previewCard(db,s,db.cards.x_hit!,0);expect(p.damage).toBe(5);expect(p.variety![0]).toMatchObject({rule:'flight',counts:true,triggers:false});
  s.enemies[0]!.block=7;// 5 into 7 block: fully absorbed but it still counts as a hit
  const a=hit(s,2);expect(foeHp(a)).toBe(hp0);expect(a.enemies[0]!.block).toBe(2);expect(a.enemies[0]!.variety).toMatchObject({count:1,spent:false});
  expect(previewCard(db,a,db.cards.x_hit!,0).variety![0]).toMatchObject({triggers:true});
  const b=hit(a,3);expect(b.enemies[0]!.variety).toMatchObject({count:2,spent:true});expect(foeHp(b)).toBe(hp0-3);// 5 half-damage, 2 absorbed
  expect(previewCard(db,b,db.cards.x_hit!,0)).toMatchObject({damage:10});
  const c=hit(b,4);expect(loss(b,c)).toBe(10);
  const d=hit(c,5);expect(loss(c,d)).toBe(10);// spell is a direct attack and now at full strength
 });
 it('a multi-hit card is previewed hit by hit and matches the actual damage',()=>{
  let s=give(fight([N.mantis]),['x_hit','x_tri']);s=play(s,0).state;
  const p=previewCard(db,s,db.cards.x_tri!,0);expect(p.sequence).toEqual([5,10,10]);
  const hp=foeHp(s),r=play(s,1).state;expect(hp-foeHp(r)).toBe(25);expect(r.enemies[0]!.variety).toMatchObject({count:2,spent:true});
 });
 it('damage_all counts once per enemy per hit',()=>{
  let s=give(fight([N.mantis,'expedition_a2_wisp']),['x_all','x_all','x_all']);
  s=play(s,0,null).state;expect(s.enemies[0]!.variety!.count).toBe(1);
  s=play(s,1,null).state;expect(s.enemies[0]!.variety).toMatchObject({count:2,spent:true});
 });
 it('potion damage is not a direct attack: full damage and no count',()=>{
  const s0=give(fight([N.mantis]),['x_hit']);const s=structuredClone(s0);s.potions=['tr_potion_fire',null,null];
  const r=usePotion(withTrialPotions(db,true),s,0,0).state;expect(loss(s,r)).toBe(12);expect(r.enemies[0]!.variety).toMatchObject({count:0,spent:false});
 });
 it('grounded: still attacks this turn, next turn stays grounded and shows the recovery intent, then takes off again',()=>{
  let s=give(fight([N.mantis]),['x_hit','x_hit']);s=hit(s,0);s=hit(s,1);expect(s.enemies[0]!.variety!.spent).toBe(true);
  const intent0=s.enemies[0]!.intent!.moveId;expect(intent0).not.toBe('x_mantis_recover');
  const h0=heroHp(s);s=endTurn(db,s).state;expect(heroHp(s)).toBeLessThan(h0);// not cancelled: it still hits this turn
  // turn 2: grounded recovery turn
  expect(s.enemies[0]!.variety).toMatchObject({count:2,spent:true,recover:true});expect(s.enemies[0]!.intent!.moveId).toBe('x_mantis_recover');
  expect(buildEnemyIntentOverview(s,db.enemies)[0]).toMatchObject({moveId:'x_mantis_recover',kind:'block',state:'ready'});
  s=give(s,['x_hit','x_hit']);const full=hit(s,0);expect(loss(s,full)).toBe(10);
  const block0=s.enemies[0]!.block;s=endTurn(db,full).state;expect(s.enemies[0]!.block).toBe(block0+8);
  // turn 3: flying again; intent is back on the cycle
  expect(s.enemies[0]!.variety).toEqual({rule:'flight',count:0,spent:false});expect(s.enemies[0]!.intent!.moveId).not.toBe('x_mantis_recover');
  s=give(s,['x_hit']);s.enemies[0]!.block=0;expect(loss(s,hit(s,0))).toBe(5);
 });
 it('an un-grounded mantis resets each turn',()=>{
  let s=give(fight([N.mantis]),['x_hit']);s=hit(s,0);s=endTurn(db,s).state;expect(s.enemies[0]!.variety).toEqual({rule:'flight',count:0,spent:false});
 });
});

describe('skill punish (鎖鏈判官)',()=>{
 it('the third skill (not attacks, not the first two) gives +2 strength once per turn and the damage actually dealt matches',()=>{
  let s=give(fight([N.judge]),['x_blk','x_hit','x_blk','x_hit','x_blk','x_blk','x_blk']);
  s=play(s,0).state;expect(s.enemies[0]!.variety!.count).toBe(1);
  s=play(s,1).state;expect(s.enemies[0]!.variety!.count).toBe(1);// attacks never count
  s=play(s,2).state;s=play(s,3).state;
  expect(previewCard(db,s,db.cards.x_blk!,null).variety![0]).toMatchObject({counts:true,triggers:true});
  expect(s.enemies[0]!.status.strength).toBe(0);
  s=play(s,4).state;expect(s.enemies[0]!.status.strength).toBe(2);expect(s.enemies[0]!.variety).toMatchObject({count:3,spent:true});
  s=play(s,5).state;expect(s.enemies[0]!.status.strength).toBe(2);// once per turn
  expect(previewCard(db,s,db.cards.x_blk!,null).variety![0]).toMatchObject({counts:false,triggers:false});
  const mv=s.enemies[0]!.intent!.moveId,def=db.enemies[N.judge]!.moves.find(m=>m.id===mv)!;
  const h0=heroHp(s),block=s.party[0]!.block;s=endTurn(db,s).state;
  if(def.intent==='attack'){const dealt=h0-heroHp(s);expect(dealt).toBe(Math.max(0,def.damage!+2-block));}
  expect(s.enemies[0]!.variety).toEqual({rule:'skillPunish',count:0,spent:false});// resets for the new turn, strength stays
  expect(s.enemies[0]!.status.strength).toBeGreaterThanOrEqual(0);
 });
 it('the first attack of the judge hurts exactly base+2 after the trigger (intent vs result)',()=>{
  let s=give(fight([N.judge]),['x_blk','x_blk','x_blk']);expect(s.enemies[0]!.intent!.moveId).toBe('x_judge_clash');
  for(let i=0;i<3;i++)s=play(s,i).state;const h0=heroHp(s),b=s.party[0]!.block;
  s=endTurn(db,s).state;expect(h0-heroHp(s)).toBe(16-b);
 });
});

describe('reflect (鏡甲羅漢)',()=>{
 it('first direct attack each turn reflects 4; later ones, poison and potions do not; block absorbs; blocked attacks still trigger',()=>{
  let s=give(fight([N.mirror]),['x_pois','x_hit','x_hit','x_hit']);
  const h=heroHp(s);s=play(s,0).state;expect(heroHp(s)).toBe(h);// poison apply is not a direct hit
  expect(previewCard(db,s,db.cards.x_hit!,0).variety![0]).toMatchObject({rule:'reflect',counts:true,triggers:true});
  s.enemies[0]!.block=99;// fully blocked hit still triggers
  let a=play(s,1).state;expect(heroHp(a)).toBe(h-4);expect(a.enemies[0]!.variety).toMatchObject({count:1,spent:true});
  expect(previewCard(db,a,db.cards.x_hit!,0).variety![0]).toMatchObject({counts:false,triggers:false});
  a=play(a,2).state;expect(heroHp(a)).toBe(h-4);
  // hero block absorbs the reflect
  const g=structuredClone(s);g.party[0]!.block=3;let r=play(g,1).state;expect(heroHp(r)).toBe(h-1);expect(r.party[0]!.block).toBe(0);
  const g2=structuredClone(s);g2.party[0]!.block=9;r=play(g2,1).state;expect(heroHp(r)).toBe(h);expect(r.party[0]!.block).toBe(5);
  // potion damage never reflects
  const p=structuredClone(s);p.potions=['tr_potion_fire',null,null];expect(heroHp(usePotion(withTrialPotions(db,true),p,0,0).state)).toBe(h);
  // next turn it can reflect again
  let t=endTurn(db,a).state;const h2=heroHp(t);t=give(t,['x_hit']);t.enemies[0]!.block=0;expect(heroHp(play(t,0).state)).toBe(h2-4);
 });
 it('no posthumous reflect when the hit kills it; reflect is not a recursion into more counters',()=>{
  const s=give(fight([N.mirror]),['x_hit']);s.enemies[0]!.hp=5;const h=heroHp(s),r=play(s,0).state;
  expect(r.outcome).toBe('won');expect(heroHp(r)).toBe(h);
 });
 it('a reflect that drops the hero ends the fight at once and stops further hits',()=>{
  let s=give(fight([N.mirror],4),['x_tri']);const r=play(s,0).state;expect(r.outcome).toBe('lost');
 });
});

describe('time limit (時漏妖)',()=>{
 it('only the sixth played card counts potions/draw as nothing; resolves fully; one single turn end; keeps 6 block',()=>{
  let s=give(fight([N.hourglass]),['x_blk','x_blk','x_draw','x_hit','x_blk','x_blk','x_blk']);
  s.potions=['tr_potion_fire',null,null];
  s=usePotion(withTrialPotions(db,true),s,0,0).state;expect(s.enemies[0]!.variety!.count).toBe(0);
  s=play(s,0).state;s=play(s,1).state;s=play(s,2).state;// draw effect does not count extra; the card itself is the third
  expect(s.enemies[0]!.variety!.count).toBe(3);s=play(s,3).state;s=play(s,4).state;expect(s.enemies[0]!.variety!.count).toBe(5);
  expect(previewCard(db,s,db.cards.x_blk!,null).variety![0]).toMatchObject({counts:true,triggers:true});
  const turn=s.turn,intent=s.enemies[0]!.intent!.moveId,hp=foeHp(s);
  const r=playCard(db,s,505,null);const n=r.state;
  expect(n.turn).toBe(turn+1);// exactly one turn end, no double
  expect(r.events.filter(e=>e.type==='turn_start')).toHaveLength(1);
  expect(r.events.some(e=>e.type==='enemy_rule'&&e.label.includes('回合結束'))).toBe(true);
  expect(n.enemies[0]!.variety).toEqual({rule:'timeLimit',count:0,spent:false});
  // the 6 block outlives the enemy-phase reset (the old reset would have wiped it) ...
  const def=db.enemies[N.hourglass]!.moves.find(m=>m.id===intent)!;
  expect(n.enemies[0]!.block).toBe(6+(def.intent==='block'?def.block!:0));expect(foeHp(n)).toBe(hp);
  // ... and only until its own next enemy phase
  expect(endTurn(db,give(n,[])).state.enemies[0]!.block).toBeLessThan(n.enemies[0]!.block+1);
 });
 it('victory takes priority: a sixth card that kills ends the battle without a forced turn',()=>{
  let s=give(fight([N.hourglass]),['x_blk','x_blk','x_blk','x_blk','x_blk','x_hit']);
  for(let i=0;i<5;i++)s=play(s,i).state;s.enemies[0]!.hp=3;const turn=s.turn,r=play(s,5);
  expect(r.state.outcome).toBe('won');expect(r.state.turn).toBe(turn);expect(r.events.filter(e=>e.type==='turn_start')).toHaveLength(0);
 });
 it('a card that itself ends the turn, as the sixth card, still ends only once',()=>{
  let s=give(fight([N.hourglass]),['x_blk','x_blk','x_blk','x_blk','x_blk','x_end']);
  for(let i=0;i<5;i++)s=play(s,i).state;const r=play(s,5);expect(r.state.turn).toBe(s.turn+1);expect(r.events.filter(e=>e.type==='turn_start')).toHaveLength(1);
 });
 it('the counter resets each turn',()=>{
  let s=give(fight([N.hourglass]),['x_blk','x_blk']);s=play(s,0).state;s=play(s,1).state;s=endTurn(db,s).state;expect(s.enemies[0]!.variety!.count).toBe(0);
 });
});

describe('bone bell (骨鈴妖)',()=>{
 it('ring buffs every enemy; with a partner alive it keeps the normal cycle; alone only after the partner dies',()=>{
  let s=fight([N.bell,'trial_sprout']);const ring='x_bell_ring';
  expect(s.enemies[0]!.intent!.moveId).toBe(ring);expect(buildEnemyIntentOverview(s,db.enemies)[0]).toMatchObject({team:true});
  s=endTurn(db,s).state;expect([s.enemies[0]!.status.strength,s.enemies[1]!.status.strength]).toEqual([1,1]);
  expect(s.enemies[0]!.phase2).toBe(false);expect(['x_bell_swipe','x_bell_ring']).toContain(s.enemies[0]!.intent!.moveId);
  s=give(s,['x_hit']);s.enemies[1]!.hp=1;s=play(s,0,1).state;expect(s.enemies[1]!.dead).toBe(true);
  s=endTurn(db,s).state;expect(s.enemies[0]!.phase2).toBe(true);expect(['x_bell_alone','x_bell_block']).toContain(s.enemies[0]!.intent!.moveId);
  const seen=new Set<string>();for(let i=0;i<4;i++){seen.add(s.enemies[0]!.intent!.moveId);s=endTurn(db,s).state;}
  expect([...seen].sort()).toEqual(['x_bell_alone','x_bell_block']);
 });
 it('two bells: the survivor speeds up',()=>{
  let s=give(fight([N.bell,N.bell]),['x_hit']);s.enemies[0]!.hp=1;s=play(s,0,0).state;s=endTurn(db,s).state;expect(s.enemies[1]!.phase2).toBe(true);
 });
});

describe('opt-in wiring in a run',()=>{
  const newRun=(seed:number,build:TrialBuild='blade',encounterSet?:'variety',item?:'variety'):TrialState=>createTrial(GAME_DB,seed,build,'expedition',0,'v2','v2','epic','v3',build==='martial'?'v7':'v5',undefined,item,encounterSet);
  function toNode(s:TrialState,id:string):TrialState{
   const map=s.expedition!.map,start=map.rows[0]![0]!.id;
   const dfs=(at:string,trail:string[]):string[]|null=>{if(at===id)return trail;const n=map.rows.flat().find(x=>x.id===at)!;for(const e of n.exits){const r=dfs(e,[...trail,e]);if(r)return r;}return null;};
   const trail=dfs(start,[])!;return {...s,floor:trail.length-1,expedition:{...s.expedition!,path:trail.slice(0,-1)}};
  }
  function find(act:1|2|3,enemy:string,build:TrialBuild='blade'){
   for(let seed=0;seed<600;seed++){const s=newRun(seed,build,'variety');const map:ExpeditionMap=act===1?s.expedition!.map:act===2?expeditionActTwoMap(seed):expeditionActThreeMap(seed);
    if(act>1)s.expedition!.map=map;
    for(const n of map.rows.flat()){const f=encounterVariety(n,map);if(f?.includes(enemy))return {s,n,f,seed};}}
   throw new Error('no node for '+enemy);
  }
  it('createTrial only accepts the opt-in on the newest class pools',()=>{
   expect(()=>createTrial(GAME_DB,1,'blade','expedition',0,'v2','v2','epic','v3','v5',undefined,undefined,'variety')).not.toThrow();
   expect(()=>createTrial(GAME_DB,1,'martial','expedition',0,'v2','v2','epic','v3','v7',undefined,undefined,'variety')).not.toThrow();
   expect(()=>createTrial(GAME_DB,1,'blade','expedition',0,'v2','v2','epic','v3','v4',undefined,undefined,'variety')).toThrow();
   expect(()=>createTrial(GAME_DB,1,'blade','expedition',0,'v2','v2','epic','v3',undefined,undefined,undefined,'variety')).toThrow();
   expect(()=>createTrial(GAME_DB,1,'blade','expedition',0,'v2','v2','epic',undefined,undefined,undefined,undefined,'variety')).toThrow();
   expect(()=>createTrial(GAME_DB,1,'blade','short',0,'v1','v1','standard',undefined,undefined,undefined,undefined,'variety' as 'variety')).toThrow();
   expect(()=>createTrial(GAME_DB,1,'blade','expedition',0,'v2','v2','epic','v3','v5',undefined,undefined,'nope' as 'variety')).toThrow();
   expect(newRun(1).expedition).not.toHaveProperty('encounterSet');expect(newRun(1,'blade','variety').expedition!.encounterSet).toBe('variety');
  });
  it('a variety node fights its selected formation; the same node without the opt-in fights the legacy one; unselected nodes are identical',()=>{
   const {s,n,f,seed}=find(1,N.toad);const on=trialAction(GAME_DB,toNode(s,n.id),{type:'travel',node:n.id});
   expect(on.phase).toBe('battle');expect(on.battle!.enemies.map(e=>e.defId)).toEqual(f);
   const off=newRun(seed);const legacy=trialAction(GAME_DB,toNode(off,n.id),{type:'travel',node:n.id});
   expect(legacy.battle!.enemies.map(e=>e.defId)).toEqual(pickExpeditionEncounter(n,off.expedition!.map));
   // an unselected node: whole state (rng, draw order, hp) is bit-identical, so card/drop streams were not consumed
   const map=s.expedition!.map,m=map.rows.flat().find(x=>(x.kind==='battle'||x.kind==='elite')&&x.row>=2&&!encounterVariety(x,map))!;
   const a=trialAction(GAME_DB,toNode(s,m.id),{type:'travel',node:m.id}),b=trialAction(GAME_DB,toNode(off,m.id),{type:'travel',node:m.id});
   expect(JSON.stringify({...a,expedition:{...a.expedition,encounterSet:undefined}})).toBe(JSON.stringify({...b,expedition:{...b.expedition,encounterSet:undefined}}));
   // the battle seed (hence draw order) does not depend on the formation either
   expect(on.battle!.draw.map(c=>c.defId)).toEqual(trialAction(GAME_DB,toNode(off,n.id),{type:'travel',node:n.id}).battle!.draw.map(c=>c.defId));
  });
  it('independent of item/event opt-ins: same formation with or without itemSet',()=>{
   const {s,n,f}=find(1,N.bell);const withItem=newRun(s.seed,'blade','variety','variety');
   expect(trialAction(GAME_DB,toNode(withItem,n.id),{type:'travel',node:n.id}).battle!.enemies.map(e=>e.defId)).toEqual(f);
  });
  const enemies:[1|2|3,string][]=[[1,N.toad],[1,N.bell],[2,N.mantis],[2,N.judge],[3,N.mirror],[3,N.hourglass]];
  for(const [act,enemy] of enemies)it(`act ${act} ${enemy}: fights in the real run, and the live battle survives a JSON round trip`,()=>{
   const {s,n,f}=find(act,enemy);const on=trialAction(GAME_DB,toNode(s,n.id),{type:'travel',node:n.id});
   expect(on.battle!.enemies.map(e=>e.defId)).toEqual(f);
   const plain=trialDb(GAME_DB,true);// the loader passes the plain expedition db: the parser must add the variety enemies itself
   const back=parseExpeditionSnapshot(JSON.parse(JSON.stringify({version:2,state:{...on,events:[]}})),plain);
   expect(back).not.toBeNull();expect(back!.battle!.enemies).toEqual(on.battle!.enemies);
   // play one real action in the run, then round trip again
   const hand=on.battle!.hand,atk=hand.find(c=>GAME_DB.cards[c.defId]?.type==='attack'||base.cards[c.defId]?.type==='attack');
   if(atk){const alive=on.battle!.enemies.findIndex(e=>!e.dead);const next=trialAction(GAME_DB,on,{type:'play',uid:atk.uid,target:alive});
    const again=parseExpeditionSnapshot(JSON.parse(JSON.stringify({version:2,state:{...next,events:[]}})),plain);expect(again).not.toBeNull();expect(again!.battle!.enemies).toEqual(next.battle!.enemies);}
   // without the opt-in the same document is rejected, and a stripped enemy state is rejected too
   const stripped=JSON.parse(JSON.stringify({version:2,state:{...on,events:[]}}));delete stripped.state.expedition.encounterSet;expect(parseExpeditionSnapshot(stripped,plain)).toBeNull();
   if(on.battle!.enemies.some(e=>e.variety)){const bad=JSON.parse(JSON.stringify({version:2,state:{...on,events:[]}}));for(const e of bad.state.battle.enemies)delete e.variety;expect(parseExpeditionSnapshot(bad,plain)).toBeNull();}
  });
  it('rejects forged variety state, wrong act, wrong node formation, and a legacy enemy carrying variety',()=>{
   const plain=trialDb(GAME_DB,true),{s,n}=find(2,N.mantis),on=trialAction(GAME_DB,toNode(s,n.id),{type:'travel',node:n.id});
   const edit=(f:(x:any)=>void)=>{const j=JSON.parse(JSON.stringify({version:2,state:{...on,events:[]}}));f(j.state);return parseExpeditionSnapshot(j,plain);};
   const i=on.battle!.enemies.findIndex(e=>e.variety);
   expect(edit(()=>{})).not.toBeNull();
   expect(edit(x=>{x.battle.enemies[i].variety.count=3;})).toBeNull();
   expect(edit(x=>{x.battle.enemies[i].variety.rule='reflect';})).toBeNull();
   expect(edit(x=>{x.battle.enemies[i].variety.spent=true;})).toBeNull();
   expect(edit(x=>{x.battle.enemies[i].variety.recover=true;})).toBeNull();
   expect(edit(x=>{x.battle.enemies[i].variety.extra=1;})).toBeNull();
   expect(edit(x=>{x.battle.enemies[i].defId=N.toad;delete x.battle.enemies[i].variety;})).toBeNull();// wrong act
   expect(edit(x=>{x.battle.enemies[i].defId=N.judge;x.battle.enemies[i].variety={rule:'skillPunish',count:0,spent:false};})).toBeNull();// not this node's formation / moves
   expect(edit(x=>{const o=x.battle.enemies.findIndex((e:any)=>!e.variety);if(o>=0)x.battle.enemies[o].variety={rule:'flight',count:0,spent:false};else x.battle.enemies.push({...x.battle.enemies[i],uid:99});})).toBeNull();
   expect(edit(x=>{x.expedition.map.rows[3][0].id='3:0';x.expedition.path=x.expedition.path.slice(0,-1);})).toBeNull();
  });
  it('mid-fight states that the engine can reach all validate (grounded recovery, 2/3 skills, spent reflect)',()=>{
   const ok=(id:string,v:object)=>validEnemyVariety(id,v as never);
   expect(ok(N.mantis,{rule:'flight',count:1,spent:false})).toBe(true);expect(ok(N.mantis,{rule:'flight',count:2,spent:true})).toBe(true);expect(ok(N.mantis,{rule:'flight',count:2,spent:true,recover:true})).toBe(true);
   expect(ok(N.mantis,{rule:'flight',count:1,spent:false,recover:true})).toBe(false);expect(ok(N.mantis,{rule:'flight',count:2,spent:false})).toBe(false);
   expect(ok(N.judge,{rule:'skillPunish',count:2,spent:false})).toBe(true);expect(ok(N.judge,{rule:'skillPunish',count:3,spent:true})).toBe(true);expect(ok(N.judge,{rule:'skillPunish',count:3,spent:false})).toBe(false);
   expect(ok(N.mirror,{rule:'reflect',count:1,spent:true})).toBe(true);expect(ok(N.mirror,{rule:'reflect',count:1,spent:false})).toBe(false);
   expect(ok(N.hourglass,{rule:'timeLimit',count:5,spent:false})).toBe(true);expect(ok(N.hourglass,{rule:'timeLimit',count:6,spent:true})).toBe(false);
   expect(ok(N.toad,{rule:'flight',count:0,spent:false})).toBe(false);expect(validEnemyVariety(N.toad,undefined)).toBe(true);expect(validEnemyVariety(N.mantis,undefined)).toBe(false);
  });
  it('checkpoint: a variety battle persists under the v7 key and loads through the plain db; old saves still parse',()=>{
   const mem=new Map<string,string>(),st:CheckpointStorage={getItem:k=>mem.get(k)??null,setItem:(k,v)=>{mem.set(k,v);},removeItem:k=>{mem.delete(k);}};
   const {s,n}=find(1,N.toad,'martial'),on=trialAction(GAME_DB,toNode(s,n.id),{type:'travel',node:n.id});
   expect(persistExpeditionV7Snapshot(GAME_DB,st,on)).toBe(true);
   const loaded=loadExpeditionV7Checkpoint(GAME_DB,st)!;expect(loaded.state.expedition!.encounterSet).toBe('variety');expect(loaded.state.battle!.enemies.map(e=>e.defId)).toEqual(on.battle!.enemies.map(e=>e.defId));
   // an old (pre-1.39) run is untouched: no encounterSet field, parses as before, persists
   const old=newRun(3,'martial'),route=trialAction(GAME_DB,old,{type:'travel',node:old.expedition!.map.rows[0]![0]!.exits[0]!});
   expect(JSON.stringify(route)).not.toContain('encounterSet');expect(parseExpeditionSnapshot(JSON.parse(JSON.stringify({version:2,state:{...route,events:[]}})),trialDb(GAME_DB,true))).not.toBeNull();
  });
});
