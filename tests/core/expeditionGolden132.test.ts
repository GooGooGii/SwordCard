import { describe, it, expect } from "vitest";
import { newGoldenRun, runBot, type GoldenConfig } from "./expeditionGolden";
import { runV4Adaptive, type V4Strategy } from "../../tools/qa/trial-v4-adaptive-pilot";

// Lock the shipped 1.32 Phase A pool before adding any hand-choice mechanics.
// Existing v4 saves must not silently gain different reward pools or replay behavior.
const fixture = new URL("./fixtures/expeditionGolden132.json", import.meta.url);
const env = (globalThis as unknown as {process?: {env?: Record<string,string>}}).process?.env ?? {};
const configs: GoldenConfig[] = ["v4_11", "v4_22", "v4_33"];
function capture() {
  const traces: Record<string,unknown> = {};
  for (const mode of configs) for (const build of ["blade","talisman"] as const) for (const seed of [0,1,2,3,4,5,6,7]) for (const tier of [0,2] as const) {
    const r=runBot(newGoldenRun(mode,seed,build,tier),seed);
    traces[`${mode}/${build}/${seed}/t${tier}`]={hash:r.hash,moves:r.moves,phase:r.final.phase,floor:r.final.floor};
  }
  for (const build of ["blade","talisman"] as const) for (const policy of ["adaptive",build==="blade"?"edge":"control"] as V4Strategy[]) for (const seed of [0,1,2,3]) {
    traces[`adaptive/${build}/${policy}/${seed}`]=runV4Adaptive(seed,build,policy);
  }
  return traces;
}
describe("1.33 does not alter the shipped 1.32 v4 pool",()=>{
  it("all 112 old Phase A traces stay byte-identical",async()=>{
    const now=capture();
    const {existsSync,readFileSync,writeFileSync}=await import(/* @vite-ignore */ "node:fs" as string) as {existsSync(p:URL):boolean;readFileSync(p:URL,e:string):string;writeFileSync(p:URL,d:string):void};
    if(env.SWORDCARD_GOLDEN132_CAPTURE==="1"){
      if(existsSync(fixture))throw Error("Refusing to overwrite captured release fixture");
      writeFileSync(fixture,JSON.stringify(now,null,1)+"\n");
      return;
    }
    expect(now).toEqual(JSON.parse(readFileSync(fixture,"utf8")));
  },1800000);
});