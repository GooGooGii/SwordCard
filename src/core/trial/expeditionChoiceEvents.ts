import {Rng} from "../rng";
import type {CardInstance,ContentDb} from "../types";
import {freshUid,needGold,needSurvive,ok,stateProblem,type ExpeditionEventChoice,type ExpeditionEventResult,type ExpeditionEventView} from "./expeditionEventKit";
import type {TrialState} from "./run";
import {poolV4Offerable} from "./expeditionPoolV4";

export type ExpeditionEventSet="choice";
export type DeckEventOperation="upgrade"|"transform"|"copy"|"remove";
export type DeckEventSelection={operation:DeckEventOperation;eligibleUids:number[]};
type Cost={gold:number}|{hp:number};
type Option={operation:DeckEventOperation;cost:Cost;label:string;detail:string};
type Spec={id:string;title:string;subtitle:string;aid:Option;risk:Option};
const specs:readonly Spec[]=[
 {id:"trialx_inkstone",title:"忘川刻盤",subtitle:"掌櫃指著磨損的刻盤：刻上一式，舊招或能淬成新技。代價，卻只能由你自己選。",aid:{operation:"upgrade",cost:{gold:30},label:"付 30 文，精修一張牌",detail:"指定未精修且可升級的一張牌，保留原牌。"},risk:{operation:"transform",cost:{hp:6},label:"失去 6 生命，轉化一張牌",detail:"指定牌換成另一張本職或中立可取得牌，轉化結果依節點固定，不保留精修。"}},
 {id:"trialx_mirror",title:"雙影鏡台",subtitle:"幽靜鏡台映出手中的絕學，另一道身影正等待你選擇要留下的招式。",aid:{operation:"copy",cost:{gold:38},label:"付 38 文，拓印一張牌",detail:"選擇一張牌，加入完全相同的一張（含精修）。"},risk:{operation:"copy",cost:{hp:8},label:"失去 8 生命，留一道鏡影",detail:"選擇一張牌，以生命為代價複製，含精修。"}},
 {id:"trialx_stele",title:"破碑指路",subtitle:"古碑上刻著密密麻麻的劍痕。旅人只說：取捨，才是上山的第一課。",aid:{operation:"remove",cost:{gold:32},label:"付 32 文，移除一張牌",detail:"指定牌永久移除，至少保留一張。"},risk:{operation:"upgrade",cost:{hp:7},label:"失去 7 生命，參悟一張牌",detail:"指定未精修且可升級的牌升級。"}},
];
const hash=(s:string)=>{let h=2166136261;for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619)>>>0;return h;};
// Using an independent node seed; never consumes battle RNG or reveals a transform during preview.
export function newEventSpec(state:TrialState,eventSet?:ExpeditionEventSet):Spec|null{
 if(eventSet!=="choice"||(state.expedition?.poolSet!=="v5"&&state.expedition?.poolSet!=="v6"&&state.expedition?.poolSet!=="v7")||state.expedition.classSet!=="v3")return null;
 const seed=hash(`${state.seed}:${state.expedition.map.seed}:${state.expedition.path.at(-1)??state.floor}:choice-events-1`),rng=new Rng(seed);
 return rng.next()<.55?rng.pick(specs):null;
}
const legalCard=(db:ContentDb,c:CardInstance)=>{const d=db.cards[c.defId];return !!d&&!d.unplayable&&d.rarity!=="special"&&!c.defId.startsWith("tr_a2_")&&!c.defId.startsWith("tr_a3_");};
function transformPool(state:TrialState,db:ContentDb,card:CardInstance):string[]{return poolV4Offerable(state.build,state.expedition?.poolSet,state.expedition?.cardExpansionSet==="expanded").filter(id=>id!==card.defId&&!!db.cards[id]&&!db.cards[id]!.unplayable&&db.cards[id]!.rarity!=="special");}
function eligible(state:TrialState,db:ContentDb,operation:DeckEventOperation):number[]{if(operation==="remove"&&state.deck.length<2)return[];return state.deck.filter(c=>legalCard(db,c)&&(operation!=="upgrade"||!c.upgraded&&!!db.cards[c.defId]?.upgrade)&&(operation!=="transform"||transformPool(state,db,c).length>0)).map(c=>c.uid);}
const costError=(s:TrialState,cost:Cost)=>"gold" in cost?needGold(s,cost.gold):needSurvive(s,cost.hp);
export function describeDeckChoiceEvent(state:TrialState,db:ContentDb,eventSet?:ExpeditionEventSet):ExpeditionEventView|null{
 const spec=newEventSpec(state,eventSet);if(!spec)return null;
 return {id:spec.id,title:spec.title,subtitle:spec.subtitle,choices:[...( ["aid","risk"] as const).map(choice=>{const opt=spec[choice],eligibleUids=eligible(state,db,opt.operation),error=stateProblem(state)??costError(state,opt.cost)??(!eligibleUids.length?"沒有符合條件的牌":null);return {choice,label:opt.label,detail:opt.detail,disabled:!!error,note:error??undefined,selection:{operation:opt.operation,eligibleUids}};}),{choice:"pass",label:"轉身離去",detail:"不花錢，不動牌組。",disabled:false}]};
}
/** Returns null when the node is not a choice-event. An invalid choice throws before any state mutation. */
export function applyDeckChoiceEvent(state:TrialState,db:ContentDb,choice:ExpeditionEventChoice,uid:number|undefined,eventSet?:ExpeditionEventSet):ExpeditionEventResult|null{
 const spec=newEventSpec(state,eventSet);if(!spec)return null;
 if(stateProblem(state))throw Error("奇遇狀態無效");
 if(choice==="pass"){if(uid!==undefined)throw Error("離開不需選牌");const plan=ok(state);if(!plan.ok)throw Error(plan.reason);return plan.result;}
 if(choice!=="aid"&&choice!=="risk")throw Error("不支援的奇遇選項");
 const opt=spec[choice],err=costError(state,opt.cost);if(err)throw Error(err);
 if(uid===undefined||!eligible(state,db,opt.operation).includes(uid))throw Error("請選擇合法的牌組卡片");
 const index=state.deck.findIndex(c=>c.uid===uid),card=state.deck[index]!,deck=state.deck.map(c=>({...c}));let nextUid=state.nextUid;
 if(opt.operation==="upgrade")deck[index]={...card,upgraded:true};
 else if(opt.operation==="remove")deck.splice(index,1);
 else if(opt.operation==="copy"){const id=freshUid(state);deck.push({...card,uid:id});nextUid=id+1;}
 else {const choices=transformPool(state,db,card);if(!choices.length)throw Error("沒有可轉化的新牌");const rng=new Rng(hash(`${state.seed}:${state.expedition?.map.seed}:${state.expedition?.path.at(-1)}:${uid}:transform-1`));const id=freshUid(state);deck[index]={uid:id,defId:rng.pick(choices),upgraded:false};nextUid=id+1;}
 const plan=ok(state,{deck,nextUid,...("gold" in opt.cost?{gold:state.gold-opt.cost.gold}:{hp:state.hp-opt.cost.hp})});if(!plan.ok)throw Error(plan.reason);return plan.result;
}