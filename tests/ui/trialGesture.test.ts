import { describe, expect, it } from "vitest";
import { dragDirection, trialDrop } from "../../src/ui/trial/trialGesture";

describe("trial gesture", () => {
  const start = { x:100, y:300 };
  it("does not turn taps or minor jitter into drags", () => expect(dragDirection(start,{x:104,y:295},true)).toBe("pending"));
  it("does not confuse a horizontal hand scroll with aiming", () => expect(dragDirection(start,{x:128,y:294},true)).toBe("scroll"));
  it("arms an upward gesture even if the hand scrolls", () => expect(dragDirection(start,{x:104,y:269},true)).toBe("aim"));
  it("ship only the exact target hit and no fallback target", () => {
    expect(trialDrop("enemy",1,true,true)).toEqual({kind:"play",target:1});
    expect(trialDrop("enemy",null,true,true)).toEqual({kind:"cancel"});
  });
  it("does not dispatch if the target or card is no longer legal", () =>
    expect(trialDrop("enemy",0,true,false)).toEqual({kind:"cancel"}));
  it("allows non-targeted cards only when released in the arena", () => {
    expect(trialDrop("self",null,false,true)).toEqual({kind:"cancel"});
    expect(trialDrop("self",null,true,true)).toEqual({kind:"play",target:null});
    expect(trialDrop("ally",null,true,true)).toEqual({kind:"play",target:0});
  });
});
