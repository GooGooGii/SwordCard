export type TrialPerfSummary={fps:number;p95:number;over50:number;frames:number};
export function summarizeTrialFrames(samples:readonly number[]):TrialPerfSummary|null{
  const valid=samples.filter(x=>Number.isFinite(x)&&x>0);
  if(!valid.length)return null;
  const ordered=[...valid].sort((a,b)=>a-b);
  const mean=valid.reduce((s,x)=>s+x,0)/valid.length;
  return {fps:Math.round(1000/mean),p95:Math.round(ordered[Math.ceil(ordered.length*.95)-1]!*10)/10,over50:valid.filter(x=>x>50).length,frames:valid.length};
}
