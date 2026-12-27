import {GAME_DB} from '../../src/content';
import {createTrial,trialAction,type TrialState} from '../../src/core/trial/run';
import {newEventSpec} from '../../src/core/trial/expeditionChoiceEvents';
/** Focused fixture: a real connected map path ending immediately before travel into an event. */
export function choiceEventFixture(id:string,pool:'v5'|'v6'|'v7'='v5'):TrialState{
 for(let seed=0;seed<300;seed++){
  const root=createTrial(GAME_DB,seed,pool==='v7'?'martial':pool==='v6'?'mechanist':'blade','expedition',0,'v2','v2','epic','v3',pool,'choice');
  const map=root.expedition!.map;
  for(const node of map.rows[2]!.filter(n=>n.kind==='event')){
   const prev=map.rows[1]!.find(n=>n.exits.includes(node.id));if(!prev)continue;
   const before:TrialState={...root,gold:80,floor:1,expedition:{...root.expedition!,path:[prev.id]}};
   const event=trialAction(GAME_DB,before,{type:'travel',node:node.id});
   if(newEventSpec(event,'choice')?.id===id)return event;
  }
 }
 throw Error('no event '+id);
}
