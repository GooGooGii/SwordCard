import {describe,it,expect} from "vitest";
import {summarizeTrialFrames} from "../../src/ui/trial/trialPerformanceStats";
describe("trial performance meter",()=>{
 it("summarizes render intervals without claiming input-to-photon latency",()=>{
   expect(summarizeTrialFrames([16,16,16,16])).toEqual({fps:63,p95:16,over50:0,frames:4});
   expect(summarizeTrialFrames([8,8,100,8,NaN])).toEqual({fps:32,p95:100,over50:1,frames:4});
   expect(summarizeTrialFrames([0,NaN,-1])).toBeNull();
 });
});
