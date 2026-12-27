import { describe, it, expect } from "vitest";
import golden131 from "./fixtures/expeditionGolden131.json";
import { describeExpeditionEvent } from "../../src/core/trial/expeditionEvents";
import type { TrialAction, TrialState } from "../../src/core/trial/run";
import { GOLDEN_CONFIGS, newGoldenRun, runBot, type GoldenConfig } from "./expeditionGolden";
import { auditDraftRun, DRAFT_POLICIES } from "../../tools/qa/trial-draft-audit";

// 1.32 regression lock: every 1.31 mode, now INCLUDING epic33 (v3, three acts), captured on the shipped 1.31
// code before any 1.32 core edit. The v4 pool is opt-in, so none of these may change. golden130 stays as-is.
// Re-capture only with SWORDCARD_GOLDEN_WRITE=1 and only for an agreed intended change to an existing mode.
const FIXTURE = new URL("./fixtures/expeditionGolden131.json", import.meta.url);
const env = (globalThis as unknown as { process?: { env?: Record<string, string> } }).process?.env ?? {};
const SEEDS = Array.from({ length: 12 }, (_, i) => i);
const CONFIGS: readonly GoldenConfig[] = [...GOLDEN_CONFIGS, "epic33"];
type Row = { hash: number; moves: number; phase: string; floor: number };

const eventAid = (s: TrialState): TrialAction => ({ type: "event", choice: describeExpeditionEvent(s).choices.find((c) => !c.disabled)!.choice });

function capture(): Record<string, Row> {
  const out: Record<string, Row> = {};
  for (const config of CONFIGS) for (const build of ["blade", "talisman"] as const) for (const seed of SEEDS) {
    const tiers = config === "short7" ? [0] as const : [0, 2] as const;
    for (const tier of tiers) for (const ev of config === "short7" ? ["pass"] : ["pass", "aid"]) {
      if (ev === "aid" && seed > 5) continue;
      const r = runBot(newGoldenRun(config, seed, build, tier), seed, ev === "aid" ? { event: eventAid } : {});
      out[`${config}/${build}/${seed}/t${tier}/${ev}`] = { hash: r.hash, moves: r.moves, phase: r.final.phase, floor: r.final.floor };
    }
  }
  // The 1.31 draft-audit policies (tempo/engine) take different reward/shop branches than the golden bot; lock them too.
  for (const build of ["blade", "talisman"] as const) for (const policy of DRAFT_POLICIES) for (const seed of [0, 1, 2, 3]) {
    const r = auditDraftRun(seed, build, policy);
    out[`draft/${policy}/${build}/${seed}`] = { hash: r.hash, moves: r.moves, phase: r.won ? "won" : "lost", floor: r.floor };
  }
  return out;
}

describe("1.32 golden: every 1.31 mode (incl. epic 33 and draft policies) is byte-identical", () => {
  it("all legacy bot traces match the 1.31 capture", async () => {
    const now = capture();
    if (env.SWORDCARD_GOLDEN_WRITE) {
      const fs = (await import(/* @vite-ignore */ "node:fs" as string)) as { writeFileSync(path: URL, data: string): void };
      fs.writeFileSync(FIXTURE, JSON.stringify(now, null, 1) + "\n");
      console.log(`golden131 written: ${Object.keys(now).length} runs`);
      return;
    }
    const want = golden131 as Record<string, Row>;
    expect(Object.keys(now).sort()).toEqual(Object.keys(want).sort());
    for (const k of Object.keys(want)) expect([k, now[k]]).toEqual([k, want[k]]);
  }, 1800000);
});
