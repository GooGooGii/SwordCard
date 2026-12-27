import { Rng } from "../rng";
import { actThreeBoss, type ActThreeBoss } from "./expeditionActThree";

export type ExpeditionKind = "start"|"battle"|"elite"|"camp"|"shop"|"event"|"boss";
/** marshal: act-1 row-6 elite. monolith/twins: the epic act-3 boss, picked by seed and stamped on the boss node. */
export type ExpeditionEncounter = "marshal" | ActThreeBoss;
export type ExpeditionNode = Readonly<{ id:string; row:number; lane:number; kind:ExpeditionKind; exits:readonly string[]; encounter?:ExpeditionEncounter }>;
/** `act` absent = act 1 (every map before the long expedition); 2 = the long/epic second act; 3 = the epic third act. */
export type ExpeditionMap = Readonly<{ seed:number; rows:readonly (readonly ExpeditionNode[])[]; relicSet?:"expanded"; act?:2|3 }>;
type Draft = { id:string; row:number; lane:number; kind:ExpeditionKind; exits:string[]; encounter?:ExpeditionEncounter };

// Geometry is deliberately small enough to fit a mobile map. Branches persist
// for several floors, and two safe choices cannot be taken at the same floor.
const bands:ReadonlyArray<readonly ExpeditionKind[]>=[
  ["start"],
  ["battle","battle","battle"],
  ["battle","event","battle"],
  ["shop","camp","battle"],
  ["battle","elite","battle"],
  ["event","battle","shop"],
  ["battle","camp","elite"],
  ["battle","battle","event"],
  ["camp","elite","shop"],
  ["battle","event","battle"],
  ["camp","battle","camp"],
  ["boss"],
];

// Act 2 (黑水鎮・陰山): more elites, and row 10 offers a camp or shop on every lane before the boss.
const actTwoBands:ReadonlyArray<readonly ExpeditionKind[]>=[
  ["start"],
  ["battle","battle","event"],
  ["battle","elite","battle"],
  ["event","battle","shop"],
  ["elite","camp","battle"],
  ["battle","event","elite"],
  ["shop","battle","camp"],
  ["elite","battle","event"],
  ["battle","camp","battle"],
  ["event","elite","battle"],
  ["camp","shop","camp"],
  ["boss"],
];

// Act 3 (蝕月觀星台, epic only): exactly one event on rows 1, 2, 4 and 6, three elites late, and row 10 rests before the boss.
const actThreeBands:ReadonlyArray<readonly ExpeditionKind[]>=[
  ["start"],
  ["battle","battle","event"],
  ["battle","elite","event"],
  ["shop","battle","camp"],
  ["elite","battle","event"],
  ["battle","elite","shop"],
  ["event","battle","camp"],
  ["elite","battle","battle"],
  ["battle","camp","elite"],
  ["camp","battle","shop"],
  ["camp","shop","camp"],
  ["boss"],
];

/** Every random stream of an act is keyed on its map seed: act 1 keeps the run seed, acts 2 and 3 derive their own. */
export const expeditionActSeed=(seed:number,act:1|2|3):number=>act===1?seed>>>0:act===2?Math.imul((seed>>>0)^0x5a17c0de,0x9e3779b1)>>>0:Math.imul((seed>>>0)^0x3c1d7a55,0x85ebca6b)>>>0;

export function expeditionMap(seed:number, newElite=true):ExpeditionMap {
  const normalized=seed>>>0;
  return {seed:normalized,rows:generate(bands,normalized,newElite),...(newElite?{relicSet:"expanded" as const}:{})};
}

/** The long expedition's second map; `seed` is the run seed. No marshal slot; relic set always expanded. */
export function expeditionActTwoMap(seed:number):ExpeditionMap {
  const actSeed=expeditionActSeed(seed,2);
  return {seed:actSeed,rows:generate(actTwoBands,actSeed,false),relicSet:"expanded",act:2};
}

/** The epic expedition's third map; `seed` is the run seed. The final boss variant is stamped on the boss node. */
export function expeditionActThreeMap(seed:number):ExpeditionMap {
  const actSeed=expeditionActSeed(seed,3),rows=generate(actThreeBands,actSeed,false),boss=rows[rows.length-1]![0]!;
  boss.encounter=actThreeBoss(actSeed);
  return {seed:actSeed,rows,relicSet:"expanded",act:3};
}

function generate(bands:ReadonlyArray<readonly ExpeditionKind[]>,normalized:number,newElite:boolean):Draft[][] {
  const rng=new Rng(Math.imul(normalized^0x4f3b9681,0x9e3779b1));
  const rows:Draft[][]=bands.map((kinds,row)=>rng.shuffle([...kinds]).map((kind,i)=>{
    const lane=kinds.length===1?1:i;
    return {id:`${row}:${lane}`,row,lane,kind,exits:[],...(newElite&&row===6&&lane===2&&kind==="elite"?{encounter:"marshal" as const}:{})};
  }));
  for(let i=0;i<rows.length-1;i++){
    const from=rows[i]!,to=rows[i+1]!;
    // Keep a forward edge for each lane (or the common start/boss), then
    // add a few adjacent edges. The underlying graph has no orphan or trap.
    for(const a of from){
      const choices=to.filter(b=>a.lane===b.lane||from.length===1||to.length===1);
      const neighbors=to.filter(b=>Math.abs(a.lane-b.lane)===1&&!choices.includes(b));
      // Force at least one alternate adjacent path on the early map, and vary
      // crossings after that. This avoids accidentally rolling three corridors.
      for(const b of neighbors){
        if((i===2&&a.lane===1&&b.lane===0)||rng.int(100)<42)choices.push(b);
      }
      a.exits=choices.sort((x,y)=>x.lane-y.lane).map(b=>b.id);
    }
  }
  return rows;
}

export function expeditionNode(map:ExpeditionMap,id:string):ExpeditionNode|undefined {
  return map.rows.flat().find(n=>n.id===id);
}

export function expeditionChoices(map:ExpeditionMap,at:string):ExpeditionNode[] {
  const n=expeditionNode(map,at);
  if(!n)return [];
  return (map.rows[n.row+1]??[]).filter(b=>n.exits.includes(b.id));
}

export function travelExpedition(map:ExpeditionMap,path:readonly string[],next:string):string[] {
  const at=path.at(-1)??map.rows[0]![0]!.id;
  if(!expeditionChoices(map,at).some(n=>n.id===next))throw new Error("這個節點目前走不到");
  return [...path,next];
}
