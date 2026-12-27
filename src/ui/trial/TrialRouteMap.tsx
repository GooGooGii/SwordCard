import type { TrialRoute } from "../../core/trial/run";
import { TrialIcon, type TrialIconName } from "./TrialIcon";

type Node={ floor:number; x:number; y:number; icon:TrialIconName; label:string; route?:TrialRoute };
const nodes:Node[]=[
  {floor:1,x:300,y:389,icon:"fight",label:"山道戰鬥"},
  {floor:2,x:300,y:330,icon:"fight",label:"紙面劍客"},
  {floor:3,x:142,y:271,icon:"camp",label:"茶寮",route:"safe"},
  {floor:3,x:300,y:271,icon:"shop",label:"行商",route:"shop"},
  {floor:3,x:458,y:271,icon:"elite",label:"古廟精英",route:"elite"},
  {floor:4,x:300,y:212,icon:"fight",label:"山道戰鬥"},
  {floor:5,x:142,y:153,icon:"camp",label:"茶寮",route:"safe"},
  {floor:5,x:300,y:153,icon:"shop",label:"行商",route:"shop"},
  {floor:5,x:458,y:153,icon:"elite",label:"古廟精英",route:"elite"},
  {floor:6,x:300,y:94,icon:"fight",label:"山道戰鬥"},
  {floor:7,x:300,y:35,icon:"boss",label:"古廟頭目"},
];
export function TrialRouteMap({floor,path,onRoute}:{floor:number;path:readonly TrialRoute[];onRoute?:(route:TrialRoute)=>void}) {
  const chosen=(n:Node)=>!n.route||path[(n.floor-3)/2]===n.route;
  return <div className="trial-map" aria-label="七戰路線，由下往上">
    <div className="trial-map-sheet">
      <svg viewBox="0 0 600 420" preserveAspectRatio="none" aria-hidden="true">
        {nodes.flatMap(a=>nodes.filter(b=>b.floor===a.floor+1).map(b=>
          <path key={a.floor+":"+a.x+">"+b.floor+":"+b.x}
            className={b.floor<=floor&&chosen(a)&&chosen(b)?"walked":onRoute&&b.floor===floor+1?"available":""}
            d={["M",a.x,a.y,"C",a.x,a.y-31,b.x,b.y+31,b.x,b.y].join(" ")}/>
        ))}
      </svg>
      {nodes.map(n=>{
        const available=!!onRoute&&n.floor===floor+1&&!!n.route;
        const current=n.floor===floor&&chosen(n);
        const walked=n.floor<floor&&chosen(n);
        const style={left:(n.x/6)+"%",top:(n.y/4.2)+"%"};
        const body=<><TrialIcon name={n.icon}/><small>{n.label}</small></>;
        const key=n.floor+":"+n.x;
        return available?<button key={key} type="button" className="trial-map-node available" style={style}
          data-kind={n.route} aria-label={n.route==="safe"?"走山道茶寮":n.route==="shop"?"拜訪山道行商":"闖古廟石階"} onClick={()=>onRoute(n.route!)}>{body}</button>:
          <span key={key} className={"trial-map-node"+(walked?" walked":current?" current":"")} style={style} aria-current={current?"step":undefined} aria-label={"第 "+n.floor+" 戰："+n.label}>{body}</span>;
      })}
    </div>
    <div className="trial-map-legend"><strong>山道圖例</strong>
      {([["fight","交戰"],["camp","茶寮"],["shop","行商"],["elite","精英"],["boss","頭目"]] as const).map(([icon,label])=>
        <span key={icon}><TrialIcon name={icon}/>{label}</span>)}
    </div>
  </div>;
}
