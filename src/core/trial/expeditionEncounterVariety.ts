import type {EnemyDef,MoveDef} from '../types';
import type {ExpeditionNode,ExpeditionMap} from './expeditionMap';
import {Rng} from '../rng';
export type EncounterVarietySet='variety';
export const isEncounterSetOption=(x:unknown):x is EncounterVarietySet=>x==='variety';
export const NEW_ENEMY={toad:'expedition_x_toad',bell:'expedition_x_bell',mantis:'expedition_x_mantis',judge:'expedition_x_judge',mirror:'expedition_x_mirror',hourglass:'expedition_x_hourglass'} as const;
type Key=keyof typeof NEW_ENEMY;const E=NEW_ENEMY;
export const MANTIS_RECOVER_MOVE='x_mantis_recover';
const foe=(key:Key,name:string,maxHp:number,height:number,moves:MoveDef[],canon:string,extra:Partial<EnemyDef>={}):EnemyDef=>({id:E[key],name,maxHp,model:`/assets/trial-v1/x-${key}.webp`,height,moves,canon,pattern:'cycle',scriptedCycle:true,imageFacesLeft:true,...extra});
const move=(key:string,name:string,intent:MoveDef['intent'],rest:Partial<MoveDef>={}):MoveDef=>({id:key,name,intent,...rest});
export const VARIETY_ENEMIES:Record<string,EnemyDef>={
 [E.toad]:foe('toad','青鱗蟾',31,1.25,[move('x_toad_shell','石甲盤身','block',{block:10}),move('x_toad_leap','蹬石撲擊','attack',{damage:12}),move('x_toad_spit','沼氣濁息','debuff',{apply:{status:'weak',amount:1,to:'target'}})],'石甲先護身，再猛撲；吐息回合沒有攻擊。護身消退後的回合是破甲的時機。'),
 [E.bell]:foe('bell','骨鈴妖',24,1.3,[move('x_bell_ring','招魂鈴響','buff',{strength:1,team:true}),move('x_bell_swipe','骨鈴橫掃','attack',{damage:7}),move('x_bell_alone','獨鈴疾響','attack',{damage:4,hits:2}),move('x_bell_block','護鈴','block',{block:6})],'鈴聲給隊友提升力量；隊友倒下、獨自存活後改為雙擊與防守。',{passives:[{kind:'phase2',when:'alone',moves:['x_bell_alone','x_bell_block']}]}),
 [E.mantis]:foe('mantis','碧翅螳',37,1.55,[move('x_mantis_rake','碧刃剪風','attack',{damage:5,hits:2}),move('x_mantis_dive','翠翅俯衝','attack',{damage:15}),move(MANTIS_RECOVER_MOVE,'斂翅蓄勢','block',{block:8})],'飛行時直接攻擊傷害減半；同一回合兩次直擊（含被擋住的）將它擊落，本回合與下回合都吃正常傷害；下回合它先斂翅恢復，再起飛。毒與非攻擊效果不消耗飛行次數。',{floats:true}),
 [E.judge]:foe('judge','鎖鏈判官',92,2.0,[move('x_judge_clash','鐵鎖橫掃','attack',{damage:14}),move('x_judge_mark','定罪符印','debuff',{damage:6,apply:{status:'vulnerable',amount:1,to:'target'}}),move('x_judge_guard','縛鏈護身','block',{block:14})],'每回合第三張技能牌結算後，判官獲得 2 力量（每回合一次）。'),
 [E.mirror]:foe('mirror','鏡甲羅漢',74,2.0,[move('x_mirror_guard','鏡光反照','block',{block:16}),move('x_mirror_ram','銅鏡震擊','attack',{damage:17}),move('x_mirror_weak','碎影迷惑','debuff',{damage:7,apply:{status:'weak',amount:1,to:'target'}})],'每回合第一次受到直接攻擊（含被護體擋住）並存活時，反震玩家 4 傷害。反震可被護體吸收；毒與其他效果不觸發。'),
 [E.hourglass]:foe('hourglass','時漏妖',89,2.1,[move('x_time_shear','時流裂痕','attack',{damage:8,hits:2}),move('x_time_bind','一刻凝滯','debuff',{damage:6,apply:{status:'weak',amount:1,to:'target'}}),move('x_time_turn','逆轉沙漏','block',{block:13})],'每回合打出第六張牌完成後，時漏妖獲得 6 護體並強制結束玩家回合。過牌與藥品不計。'),
};
export type EnemyVarietyRule='flight'|'skillPunish'|'reflect'|'timeLimit';
/** count: flight 0–2 direct hits, skillPunish 0–3 skills, reflect 0–1, timeLimit 0–5 cards (the sixth ends the turn at once).
 *  spent: this turn's one-shot already fired. recover (flight only): it was grounded last turn, so this turn it stays grounded and its intent is the recovery move. */
export interface EnemyVarietyState {rule:EnemyVarietyRule;count:number;spent:boolean;recover?:boolean}
export const VARIETY_LIMIT:Record<EnemyVarietyRule,number>={flight:2,skillPunish:3,reflect:1,timeLimit:6};
const RULES:Partial<Record<string,EnemyVarietyRule>>={[E.mantis]:'flight',[E.judge]:'skillPunish',[E.mirror]:'reflect',[E.hourglass]:'timeLimit'};
export const newEnemyVariety=(id:string):EnemyVarietyState|undefined=>RULES[id]?{rule:RULES[id]!,count:0,spent:false}:undefined;
export const isVarietyEnemy=(id:string)=>Object.hasOwn(VARIETY_ENEMIES,id);
/** Shape check for a saved enemy: the state exists exactly on the four reactive enemies and only in values the engine can reach. */
export function validEnemyVariety(defId:string,v:EnemyVarietyState|undefined):boolean{
 const rule=RULES[defId];if(!rule)return v===undefined;if(!v||v.rule!==rule)return false;
 const lim=VARIETY_LIMIT[rule];if(!Number.isInteger(v.count)||v.count<0||v.count>lim)return false;
 if(rule==='timeLimit')return !v.recover&&!v.spent&&v.count<lim;
 if(rule==='flight')return v.spent===(v.count===lim)&&(!v.recover||v.spent);
 return !v.recover&&v.spent===(v.count===lim);
}
export const varietyEnemyAct=(id:string):1|2|3|null=>id===E.toad||id===E.bell?1:id===E.mantis||id===E.judge?2:id===E.mirror||id===E.hourglass?3:null;
/** Salted per (map seed, act, node) with a private Rng: card, reward, drop and event streams are never touched. */
export function encounterVariety(node:ExpeditionNode,map:Pick<ExpeditionMap,'act'|'seed'>):string[]|null{
 // Boss, camps and events keep their own rule; the first fight and the act-1 marshal stay as authored.
 if(node.kind!=='battle'&&node.kind!=='elite'||node.row<=1||node.encounter)return null;
 const act=map.act??1,rng=new Rng(Math.imul((map.seed>>>0)^(node.row*7937+node.lane*31337+act*0x2f1b+0x71239),0x9e3779b1)|0);
 if(rng.next()>=.53)return null;
 const early=node.row<=4,elite=node.kind==='elite';
 // The bell only goes "alone" after a partner dies, so it is never fielded as the sole enemy.
 if(act===1)return rng.pick(elite?[[E.toad,'expedition_sprout_scout'],[E.bell,'expedition_mask_kiln']]:early?[[E.toad],[E.bell,'trial_sprout'],[E.toad,E.bell]]:[[E.toad,'trial_mask'],[E.bell,'expedition_sprout_scout'],[E.toad,'trial_sprout_toxic'],[E.bell,E.bell]]);
 if(act===2)return rng.pick(elite?[[E.judge],[E.judge,'expedition_a2_wisp'],[E.mantis,'expedition_a2_ghoul']]:[[E.mantis],[E.mantis,'expedition_a2_owl'],[E.mantis,'expedition_a2_wisp'],[E.judge]]);
 return rng.pick(elite?[[E.mirror,'expedition_a3_ember'],[E.hourglass,'expedition_a3_moth'],[E.mirror,E.hourglass]]:[[E.mirror],[E.hourglass],[E.mirror,'expedition_a3_ember'],[E.hourglass,'expedition_a3_moth']]);
}
/** The enemies a node fields. `base` is the legacy formation; only a variety run may replace it. */
export const expeditionFormation=(node:ExpeditionNode,map:Pick<ExpeditionMap,'act'|'seed'>|undefined,set:EncounterVarietySet|undefined,base:string[]):string[]=>set==='variety'&&map?encounterVariety(node,map)??base:base;
