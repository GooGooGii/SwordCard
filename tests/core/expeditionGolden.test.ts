import { describe, it, expect } from "vitest";
import golden130 from "./fixtures/expeditionGolden130.json";
import { describeExpeditionEvent } from "../../src/core/trial/expeditionEvents";
import type { TrialAction, TrialState } from "../../src/core/trial/run";
import { GOLDEN_CONFIGS, newGoldenRun, runBot } from "./expeditionGolden";

// 1.31 regression lock: full bot runs for every pre-1.31 mode, hashed over every intermediate state.
// The fixture was captured on the 1.30 code before any 1.31 edit. Re-capture only with SWORDCARD_GOLDEN_WRITE=1
// and only when an intended change to an existing mode is agreed (1.31 itself must not change any of these).
const FIXTURE = new URL("./fixtures/expeditionGolden130.json", import.meta.url);
const env = (globalThis as unknown as { process?: { env?: Record<string, string> } }).process?.env ?? {};
const SEEDS = Array.from({ length: 12 }, (_, i) => i);
type Row = { hash: number; moves: number; phase: string; floor: number };

/** Second policy: take the first enabled event option (aid, then risk) so event code is in the trace too. */
const eventAid = (s: TrialState): TrialAction => ({ type: "event", choice: describeExpeditionEvent(s).choices.find((c) => !c.disabled)!.choice });

function capture(): Record<string, Row> {
  const out: Record<string, Row> = {};
  for (const config of GOLDEN_CONFIGS) for (const build of ["blade", "talisman"] as const) for (const seed of SEEDS) {
    const tiers = config === "short7" ? [0] as const : [0, 2] as const;
    for (const tier of tiers) for (const ev of config === "short7" ? ["pass"] : ["pass", "aid"]) {
      if (ev === "aid" && seed > 5) continue;
      const r = runBot(newGoldenRun(config, seed, build, tier), seed, ev === "aid" ? { event: eventAid } : {});
      out[`${config}/${build}/${seed}/t${tier}/${ev}`] = { hash: r.hash, moves: r.moves, phase: r.final.phase, floor: r.final.floor };
    }
  }
  return out;
}

describe("1.31 golden: every pre-1.31 mode is byte-identical", () => {
  it("short 7, v1/v2 11, long 22, v3 11/22 bot traces match the 1.30 capture", async () => {
    const now = capture();
    if (env.SWORDCARD_GOLDEN_WRITE) {
      const fs = (await import(/* @vite-ignore */ "node:fs" as string)) as { writeFileSync(path: URL, data: string): void };
      fs.writeFileSync(FIXTURE, JSON.stringify(now, null, 1) + "\n");
      console.log(`golden written: ${Object.keys(now).length} runs`);
      return;
    }
    const want = golden130 as Record<string, Row>;
    expect(Object.keys(now).sort()).toEqual(Object.keys(want).sort());
    for (const k of Object.keys(want)) expect([k, now[k]]).toEqual([k, want[k]]);
  }, 900000);
});
