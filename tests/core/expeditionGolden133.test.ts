import {describe,it,expect} from "vitest";
import {runV5Adaptive,type V4Strategy} from "../../tools/qa/trial-v5-adaptive-pilot";
const fixture=new URL("./fixtures/expeditionGolden133.json",import.meta.url);
const env=(globalThis as unknown as {process?:{env?:Record<string,string>}}).process?.env??{};
describe("Lock 1.33 Phase B before third class",()=>{
 it("16 exact v5 complete traces include real chosen hand UIDs",async()=>{
  const rows=[];for(const build of ["blade","talisman"] as const)for(const policy of ["adaptive",build==="blade"?"guard":"flow"] as V4Strategy[])for(const seed of [1,4,5,6])rows.push(runV5Adaptive(seed,build,policy));
  expect(rows.some(r=>Object.values(r.selected).some(n=>n>0))).toBe(true);
  const fs=await import(/* @vite-ignore */ "node:fs" as string) as {existsSync(p:URL):boolean;readFileSync(p:URL,e:string):string;writeFileSync(p:URL,d:string):void};
  if(env.SWORDCARD_GOLDEN133_CAPTURE==="1"){if(fs.existsSync(fixture))throw Error("Refusing to overwrite capture");fs.writeFileSync(fixture,JSON.stringify(rows,null,1)+"\n");return;}
  expect(rows).toEqual(JSON.parse(fs.readFileSync(fixture,"utf8")));
 },1800000);
});