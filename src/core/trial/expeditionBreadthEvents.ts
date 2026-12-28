import {Rng} from "../rng";
import type {CardInstance,ContentDb} from "../types";
import {freshUid,needGold,needSurvive,ok,stateProblem,type ExpeditionEventChoice,type ExpeditionEventResult,type ExpeditionEventView} from "./expeditionEventKit";
import type {TrialState} from "./run";
import {poolV4Archetype,poolV4Offerable} from "./expeditionPoolV4";
import {actThreeEventRelic} from "./expeditionActThreeEvents";
import {emptyTrialPotions,trialPotionOffer} from "./expeditionPotions";

/**
 * 1.41 opt-in "breadth" events (expedition.eventBreadthSet:"breadth"): six original, act-specific deck decisions, two per act.
 * Every option spends a real deck slot, upgrade or archetype commitment, not just HP/gold for a bonus. Selection is salted
 * independently of battle RNG and of the older "choice" event set; replacements depend on node + the chosen card's defId
 * (never its uid), so previews are exact and browsing other cards cannot fish for a better outcome.
 * Scene/art briefs: docs/EVENT_BREADTH_DESIGN.md.
 */
export type ExpeditionEventBreadthSet="breadth";
export const isEventBreadthSetOption=(x:unknown):x is ExpeditionEventBreadthSet|undefined=>x===undefined||x==="breadth";
const DECK_FLOOR=7;// removal needs a deck larger than this
type Op="upgrade"|"transform"|"copy"|"remove";
type Cost={gold?:number;hp?:number};
type Outcome={result:Partial<ExpeditionEventResult>;text:string};
type Ctx={s:TrialState;db:ContentDb;card?:CardInstance};
type Option={label:string;detail:string;cost:Cost;operation?:Op;eligible?:(c:Omit<Ctx,"card">,card:CardInstance)=>boolean;run:(c:Ctx)=>Outcome|string};
type Spec={id:string;act:1|2|3;title:string;subtitle:string;aid:Option;risk:Option};

const hash=(s:string)=>{let h=2166136261;for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619)>>>0;return h;};
const nodeOf=(s:TrialState)=>s.expedition?.path.at(-1)??String(s.floor);
const name=(db:ContentDb,id:string)=>db.cards[id]?.name??id;
const legal=(db:ContentDb,c:CardInstance)=>{const d=db.cards[c.defId];return !!d&&!d.unplayable&&d.rarity!=="special"&&!c.defId.startsWith("tr_a2_")&&!c.defId.startsWith("tr_a3_");};
const canUpgrade=(db:ContentDb,c:CardInstance)=>!c.upgraded&&!!db.cards[c.defId]?.upgrade;
const rarityOf=(db:ContentDb,c:CardInstance)=>db.cards[c.defId]!.rarity;
const stars=(db:ContentDb,c:CardInstance)=>`${name(db,c.defId)}${c.upgraded?"＋":""}`;
const offerable=(s:TrialState,db:ContentDb)=>poolV4Offerable(s.build,s.expedition?.poolSet,s.expedition?.cardExpansionSet==="expanded").filter(id=>{const d=db.cards[id];return !!d&&!d.unplayable&&d.rarity!=="special";});
/** Deterministic pick: node + event + chosen defId, never the uid or the battle stream. */
const pickFor=(s:TrialState,salt:string,defId:string,ids:readonly string[])=>ids.length?new Rng(hash(`${s.seed}:${s.expedition?.map.seed}:${nodeOf(s)}:${salt}:${defId}`)).pick([...ids]):null;
const withoutCard=(deck:readonly CardInstance[],uid:number)=>deck.filter(c=>c.uid!==uid).map(c=>({...c}));
const roomToRemove=(s:TrialState)=>s.deck.length>DECK_FLOOR;
const replaceAt=(s:TrialState,card:CardInstance,defId:string):Outcome["result"]=>{const id=freshUid(s);return {deck:s.deck.map(c=>c.uid===card.uid?{uid:id,defId,upgraded:false}:{...c}),nextUid:id+1};};
const sameArchetype=(s:TrialState,db:ContentDb,card:CardInstance,same:boolean)=>{const a=poolV4Archetype(card.defId),r=rarityOf(db,card);return a?offerable(s,db).filter(id=>id!==card.defId&&db.cards[id]!.rarity===r&&((poolV4Archetype(id)===a)===same)&&(same||poolV4Archetype(id)!==undefined)):[];};
const raresOf=(s:TrialState,db:ContentDb)=>offerable(s,db).filter(id=>db.cards[id]!.rarity==="rare");
const uncommonsOf=(s:TrialState,db:ContentDb)=>offerable(s,db).filter(id=>db.cards[id]!.rarity==="uncommon");
const SELL:Record<string,number>={starter:8,common:16,uncommon:28,rare:42};
const sellPrice=(db:ContentDb,c:CardInstance)=>(SELL[rarityOf(db,c)]??8)+(c.upgraded?8:0);
/** Other unupgraded, upgradable cards in deck order (what "one for two" refines). */
const refineTargets=(s:TrialState,db:ContentDb,except:number,n:number)=>s.deck.filter(c=>c.uid!==except&&legal(db,c)&&canUpgrade(db,c)).slice(0,n);

const specs:readonly Spec[]=[
 {id:"trialb_gravemound",act:1,title:"斷劍冢",subtitle:"荒塚裡插滿折劍。守塚人說：舊招可以換新，也可以換錢，只是塚裡不收兩次。",
  aid:{label:"失去 4 生命，以舊換新",detail:"限起手牌或普通牌：換成一張本職或中立的罕見牌（依節點與該牌名固定，確認前就會顯示）。",cost:{hp:4},operation:"transform",eligible:({s,db},c)=>["starter","common"].includes(rarityOf(db,c))&&uncommonsOf(s,db).length>0,
   run:({s,db,card})=>{const id=pickFor(s,"grave-swap",card!.defId,uncommonsOf(s,db).filter(x=>x!==card!.defId));return id?{result:{hp:s.hp-4,...replaceAt(s,card!,id)},text:`${stars(db,card!)} → ${name(db,id)}`}:"沒有可換的牌";}},
  risk:{label:"賣掉一張牌換盤纏",detail:"牌組至少留 8 張才能賣；稀有度越高越值錢，精修過再加 8 文。",cost:{},operation:"remove",eligible:({s,db},c)=>roomToRemove(s)&&legal(db,c),
   run:({s,db,card})=>{if(!roomToRemove(s))return "牌組至少要留 7 張";const g=sellPrice(db,card!);return {result:{gold:s.gold+g,deck:withoutCard(s.deck,card!.uid)},text:`賣掉 ${stars(db,card!)}，得 ${g} 文`};}}},
 {id:"trialb_shrine",act:1,title:"祖師牌位",subtitle:"香案後供著一排無名牌位。香客留下一件法寶，要的卻是你手上的一招。",
  aid:{label:"獻一張牌，請走一件法寶",detail:"移除指定牌（至少留 8 張）並取得本節點固定的法寶；法寶滿了不能請。",cost:{},operation:"remove",eligible:({s,db},c)=>roomToRemove(s)&&legal(db,c)&&actThreeEventRelic(s)!==null,
   run:({s,db,card})=>{const r=actThreeEventRelic(s);if(!r)return "沒有可請的法寶";if(!roomToRemove(s))return "牌組至少要留 7 張";return {result:{deck:withoutCard(s.deck,card!.uid),relics:[...s.relics,r]},text:`獻上 ${stars(db,card!)}，請得法寶「${r}」`};}},
  risk:{label:"失去 6 生命，借一炷香火換藥",detail:"取得一瓶本節點固定的藥品；藥品欄滿了不能借。不動牌組。",cost:{hp:6},
   run:({s})=>{const slots=[...(s.potions??emptyTrialPotions())],slot=slots.indexOf(null);if(slot<0)return "藥品欄已滿";const p=trialPotionOffer(s.expedition?.map.seed??0,`${nodeOf(s)}:breadth`,true,s.expedition?.itemSet==="variety")!;slots[slot]=p;return {result:{hp:s.hp-6,potions:slots},text:`得到藥品 ${p}`};}}},
 {id:"trialb_cauldron",act:2,title:"煉丹爐",subtitle:"爐火正旺，煉丹童子說：一爐只能煉一味。要多煉幾招，就得先捨一招。",
  aid:{label:"以一換二：棄一張牌，精修另兩張",detail:"移除指定牌（至少留 8 張），並精修牌組中其他前兩張可精修的牌。",cost:{},operation:"remove",eligible:({s,db},c)=>roomToRemove(s)&&legal(db,c)&&refineTargets(s,db,c.uid,1).length>0,
   run:({s,db,card})=>{if(!roomToRemove(s))return "牌組至少要留 7 張";const t=refineTargets(s,db,card!.uid,2);if(!t.length)return "沒有可精修的牌";const ids=new Set(t.map(c=>c.uid));return {result:{deck:withoutCard(s.deck,card!.uid).map(c=>ids.has(c.uid)?{...c,upgraded:true}:c)},text:`棄 ${stars(db,card!)}，精修 ${t.map(c=>name(db,c.defId)).join("、")}`};}},
  risk:{label:"失去 9 生命，以血淬火精修",detail:"精修指定的一張牌，不動牌組張數。",cost:{hp:9},operation:"upgrade",eligible:({db},c)=>legal(db,c)&&canUpgrade(db,c),
   run:({s,db,card})=>({result:{hp:s.hp-9,deck:s.deck.map(c=>c.uid===card!.uid?{...c,upgraded:true}:{...c})},text:`精修 ${name(db,card!.defId)}`})}},
 {id:"trialb_library",act:2,title:"藏經閣",subtitle:"閣中僧人抄經不止。你可以請他多抄一份，也可以把一招拆成「淬」與「樸」兩冊。",
  aid:{label:"付 34 文，拓印一張牌",detail:"複製指定牌（保留精修，新增一張，牌組變厚）。",cost:{gold:34},operation:"copy",eligible:({db},c)=>legal(db,c),
   run:({s,db,card})=>{const id=freshUid(s);return {result:{gold:s.gold-34,deck:[...s.deck.map(c=>({...c})),{...card!,uid:id}],nextUid:id+1},text:`拓印 ${stars(db,card!)}`};}},
  risk:{label:"失去 8 生命，拆成「淬」與「樸」",detail:"指定牌精修，同時多一張未精修的同名牌（牌組＋1）。",cost:{hp:8},operation:"copy",eligible:({db},c)=>legal(db,c)&&canUpgrade(db,c),
   run:({s,db,card})=>{const id=freshUid(s);return {result:{hp:s.hp-8,deck:[...s.deck.map(c=>c.uid===card!.uid?{...c,upgraded:true}:{...c}),{uid:id,defId:card!.defId,upgraded:false}],nextUid:id+1},text:`${name(db,card!.defId)} 拆成精修與未精修各一`};}}},
 {id:"trialb_eclipse_altar",act:3,title:"蝕月祭壇",subtitle:"祭壇上刻著一排凹槽，大小正合一張牌。月蝕下，獻出的比拿走的更重。",
  aid:{label:"失去 8 生命，獻一張牌換稀有牌",detail:"移除指定牌（至少留 8 張），換成本職或中立的一張稀有牌（依節點與該牌名固定）。",cost:{hp:8},operation:"transform",eligible:({s,db},c)=>roomToRemove(s)&&legal(db,c)&&raresOf(s,db).some(id=>id!==c.defId),
   run:({s,db,card})=>{const id=pickFor(s,"altar-rare",card!.defId,raresOf(s,db).filter(x=>x!==card!.defId));return id?{result:{hp:s.hp-8,...replaceAt(s,card!,id)},text:`${stars(db,card!)} → ${name(db,id)}`}:"沒有可換的稀有牌";}},
  risk:{label:"失去 12 生命，同名牌一併精修",detail:"精修指定牌及牌組中所有同名未精修牌（基本功越多越划算）。",cost:{hp:12},operation:"upgrade",eligible:({db},c)=>legal(db,c)&&canUpgrade(db,c),
   run:({s,db,card})=>{const hit=s.deck.filter(c=>c.defId===card!.defId&&canUpgrade(db,c));return {result:{hp:s.hp-12,deck:s.deck.map(c=>hit.some(h=>h.uid===c.uid)?{...c,upgraded:true}:{...c})},text:`精修 ${hit.length} 張 ${name(db,card!.defId)}`};}}},
 {id:"trialb_starmap",act:3,title:"星軌棋局",subtitle:"星盤上的軌道可以順著走，也可以整條改道。順軌省錢，改道要拿命換。",
  aid:{label:"付 20 文，順軌轉化（同流派）",detail:"指定牌換成同流派、同稀有度的另一張牌（依節點與該牌名固定，不保留精修）。",cost:{gold:20},operation:"transform",eligible:(c,card)=>legal(c.db,card)&&sameArchetype(c.s,c.db,card,true).length>0,
   run:({s,db,card})=>{const id=pickFor(s,"star-same",card!.defId,sameArchetype(s,db,card!,true));return id?{result:{gold:s.gold-20,...replaceAt(s,card!,id)},text:`${stars(db,card!)} → ${name(db,id)}`}:"沒有同流派的新牌";}},
  risk:{label:"失去 6 生命，改道轉化（換流派）",detail:"指定牌換成他流派、同稀有度的一張牌（依節點與該牌名固定，不保留精修）。",cost:{hp:6},operation:"transform",eligible:(c,card)=>legal(c.db,card)&&sameArchetype(c.s,c.db,card,false).length>0,
   run:({s,db,card})=>{const id=pickFor(s,"star-other",card!.defId,sameArchetype(s,db,card!,false));return id?{result:{hp:s.hp-6,...replaceAt(s,card!,id)},text:`${stars(db,card!)} → ${name(db,id)}`}:"沒有其他流派的新牌";}}},
];

const actOf=(s:TrialState):1|2|3=>s.expedition?.map.act??1;
/** Null unless the run opted in; a node hosts a breadth event with a salted 50% roll, then one of that act's two. */
export function breadthEventSpec(state:TrialState,set?:ExpeditionEventBreadthSet):Spec|null{
 const e=state.expedition;if(set!=="breadth"||!e||e.classSet!=="v3"||(e.poolSet!=="v5"&&e.poolSet!=="v6"&&e.poolSet!=="v7"))return null;
 const rng=new Rng(hash(`${state.seed}:${e.map.seed}:${nodeOf(state)}:breadth-events-1`));
 return rng.next()<.5?rng.pick(specs.filter(x=>x.act===actOf(state))):null;
}
export const breadthEventIds=():string[]=>specs.map(s=>s.id);
const costError=(s:TrialState,c:Cost)=>(c.gold?needGold(s,c.gold):null)??(c.hp?needSurvive(s,c.hp):null);
const eligibleUids=(s:TrialState,db:ContentDb,o:Option)=>o.operation?s.deck.filter(c=>!o.eligible||o.eligible({s,db},c)).map(c=>c.uid):[];
export function describeBreadthEvent(state:TrialState,db:ContentDb,set?:ExpeditionEventBreadthSet):ExpeditionEventView|null{
 const spec=breadthEventSpec(state,set);if(!spec)return null;
 return {id:spec.id,title:spec.title,subtitle:spec.subtitle,choices:[...(["aid","risk"] as const).map(choice=>{const o=spec[choice],uids=eligibleUids(state,db,o),needsCard=!!o.operation,error=stateProblem(state)??costError(state,o.cost)??(needsCard&&!uids.length?"沒有符合條件的牌":null)??(!needsCard?(typeof o.run({s:state,db})==="string"?(o.run({s:state,db}) as string):null):null);
  return {choice,label:o.label,detail:o.detail,disabled:!!error,note:error??undefined,...(needsCard?{selection:{operation:o.operation!,eligibleUids:uids}}:{})};}),{choice:"pass",label:"轉身離去",detail:"不花錢，不動牌組。",disabled:false}]};
}
export type BreadthPreview={result:ExpeditionEventResult;text:string};
/** Pure: the exact resulting resources/deck for this choice+uid, or throws before anything is touched. Null if not a breadth node. */
export function previewBreadthEvent(state:TrialState,db:ContentDb,choice:ExpeditionEventChoice,uid:number|undefined,set?:ExpeditionEventBreadthSet):BreadthPreview|null{
 const spec=breadthEventSpec(state,set);if(!spec)return null;
 const prob=stateProblem(state);if(prob)throw Error(prob);
 if(choice==="pass"){if(uid!==undefined)throw Error("離開不需選牌");const p=ok(state);if(!p.ok)throw Error(p.reason);return {result:p.result,text:"離開奇遇。"};}
 if(choice!=="aid"&&choice!=="risk")throw Error("不支援的奇遇選項");
 const o=spec[choice],err=costError(state,o.cost);if(err)throw Error(err);
 let card:CardInstance|undefined;
 if(o.operation){card=state.deck.find(c=>c.uid===uid);if(!card||!eligibleUids(state,db,o).includes(card.uid))throw Error("請選擇合法的牌組卡片");}
 else if(uid!==undefined)throw Error("此選項不需要選牌");
 const out=o.run({s:state,db,card});if(typeof out==="string")throw Error(out);
 const plan=ok(state,{...out.result,...(o.cost.gold&&out.result.gold===undefined?{gold:state.gold-o.cost.gold}:{})});if(!plan.ok)throw Error(plan.reason);
 return {result:plan.result,text:out.text};
}
export const applyBreadthEvent=(state:TrialState,db:ContentDb,choice:ExpeditionEventChoice,uid:number|undefined,set?:ExpeditionEventBreadthSet):BreadthPreview|null=>previewBreadthEvent(state,db,choice,uid,set);
