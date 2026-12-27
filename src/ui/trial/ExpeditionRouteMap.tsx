import {encounterVariety,NEW_ENEMY,type EncounterVarietySet} from "../../core/trial/expeditionEncounterVariety";
import { useLayoutEffect, useRef } from "react";
import { expeditionChoices, expeditionNode, type ExpeditionKind, type ExpeditionMap, type ExpeditionNode } from "../../core/trial/expeditionMap";
import { TrialIcon, type TrialIconName } from "./TrialIcon";
import { expeditionPressureHint } from "../../core/trial/expeditionDifficulty";
import "./expedition-map.css";

const symbols:Record<ExpeditionKind,readonly [TrialIconName,string]>={
  start:["start","入口"], battle:["fight","交戰"], elite:["elite","精英"], camp:["camp","茶寮"],
  shop:["shop","行商"], event:["event","奇遇"], boss:["boss","頭目"],
};
const rowHeight=61;
const X=(node:ExpeditionNode)=>130+170*node.lane;

export function ExpeditionRouteMap({map,path,onChoose,encounterSet}:{map:ExpeditionMap;path:readonly string[];encounterSet?:EncounterVarietySet;onChoose?:(id:string)=>void}) {
  const start=map.rows[0]![0]!.id, here=path.at(-1)??start;
  const reachable=new Set(onChoose?expeditionChoices(map,here).map(n=>n.id):[]);
  const visited=new Set([start,...path]);
  const active=expeditionNode(map,here);
  const nodes=map.rows.flat();
  const high=rowHeight*map.rows.length;
  const Y=(node:ExpeditionNode)=>high-rowHeight*(node.row+.5);
  const scroller=useRef<HTMLDivElement>(null);
  const recenter=()=>{
    const el=scroller.current;if(!el)return;
    const target=high-rowHeight*((active?.row??0)+.5);
    el.scrollTop=Math.max(0,Math.min(target-el.clientHeight*.74,el.scrollHeight-el.clientHeight));
  };
  useLayoutEffect(recenter,[active?.row,high,map.seed]);
  return <div className="trial-expedition-map">
    <div className="trial-expedition-scroll" ref={scroller} tabIndex={0} aria-label="遠征路線，由下往上">
      <div className="trial-map-sheet trial-expedition-sheet" style={{height:high}}>
        <svg viewBox={`0 0 600 ${high}`} preserveAspectRatio="none" aria-hidden="true">
          {nodes.flatMap(a=>a.exits.map(id=>{
            const b=expeditionNode(map,id);if(!b)return null;
            const i=path.indexOf(id);
            const walked=i>=0&&(path[i-1]??start)===a.id;
            return <path key={a.id+">"+id} data-route-from={a.id} data-route-to={id} className={walked?"walked":a.id===here&&reachable.has(id)?"available":""}
              d={`M${X(a)} ${Y(a)} Q${X(a)} ${(Y(a)+Y(b))/2} ${X(b)} ${Y(b)}`}/>;
          }))}
        </svg>
        {nodes.map(n=>{
          const formation=encounterSet==="variety"?encounterVariety(n,map):null;
          const variantRisk=formation?.includes(NEW_ENEMY.hourglass)?"沙漏":formation?.includes(NEW_ENEMY.mirror)?"反震":formation?.includes(NEW_ENEMY.judge)?"判令":formation?.includes(NEW_ENEMY.mantis)?"飛行":formation?.length?"異敵":null;
          const [icon,label]=symbols[n.kind],risk=variantRisk??(n.encounter==="monolith"?"日蝕石碑":n.encounter==="twins"?"日月雙尊":expeditionPressureHint(n,map)),names=`第 ${n.row+((map.act??1)-1)*11} 層：${label}${risk?"，小心"+risk:""}`;
          const style={left:`${X(n)/6}%`,top:Y(n)};
          const body=<><TrialIcon name={icon}/><small>{risk?label+"・"+risk:label}</small></>;
          const css="trial-map-node "+(n.id===here?"current":visited.has(n.id)?"walked":"");
          return reachable.has(n.id)?
            <button key={n.id} type="button" aria-label={names} data-route-node={n.id} data-node-kind={n.kind} className={css+" available"} style={style} onClick={()=>onChoose?.(n.id)}>{body}</button>:
            <span key={n.id} aria-label={names} aria-current={n.id===here?"step":undefined} data-route-node={n.id} data-node-kind={n.kind} className={css} style={style}>{body}</span>;
        })}
      </div>
    </div>
    <div className="trial-map-legend"><strong>山道圖例</strong>
      {(Object.keys(symbols) as ExpeditionKind[]).filter(k=>k!=="start").map(k=><span key={k}><TrialIcon name={symbols[k][0]}/>{symbols[k][1]}</span>)}
      <button type="button" className="trial-btn" onClick={recenter}>回到目前位置</button>
    </div>
  </div>;
}
