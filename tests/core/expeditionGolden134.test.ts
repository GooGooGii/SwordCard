import {describe,it,expect} from "vitest";
import {runV6Adaptive} from "../../tools/qa/trial-v6-adaptive-pilot";
const fixture=new URL("./fixtures/expeditionGolden134.json",import.meta.url);
const env=(globalThis as unknown as {process?:{env?:Record<string,string>}}).process?.env??{};
describe("lock 1.34 mechanist before new choice events",()=>{
 it("12 complete old v6 trajectories hash every reducer state",async()=>{
  const rows=[];for(const policy of ["wood","lantern","wheel"] as const)for(const seed of [1,2,4,7])rows.push(runV6Adaptive(seed,"mechanist",policy));
  expect(rows.some(r=>(r.constructActions["deploy:wheel"]??0)>0)).toBe(true);
  const fs=await import(/* @vite-ignore */ "node:fs" as string) as {existsSync(p:URL):boolean;readFileSync(p:URL,e:string):string;writeFileSync(p:URL,d:string):void};
  if(env.SWORDCARD_GOLDEN134_CAPTURE==="1"){if(fs.existsSync(fixture))throw Error("Refusing overwrite");fs.writeFileSync(fixture,JSON.stringify(rows,null,1)+"\n");return;}
  expect(rows).toEqual(JSON.parse(fs.readFileSync(fixture,"utf8")));
 },1800000);
});