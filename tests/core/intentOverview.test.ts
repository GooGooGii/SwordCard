// tests/core/intentOverview.test.ts
import { describe, expect, it } from "vitest";
import { buildEnemyIntentOverview } from "../../src/core/battle/intentOverview";
import { emptyStatus } from "../../src/core/battle/setup";
import type { CharId, EnemyDef, EnemyState, MoveDef, PartyMemberState, StatusBag } from "../../src/core/types";

const moves: MoveDef[] = [
  { id: "slash", name: "Slash", intent: "attack", damage: 6, hits: 2 },
  { id: "jab", name: "Jab", intent: "attack", damage: 3 },
  { id: "sweep", name: "Sweep", intent: "attack_all", damage: 4 },
  { id: "hex", name: "Hex", intent: "debuff", apply: { status: "weak", amount: 1, to: "target" } },
  { id: "miasma", name: "Miasma", intent: "debuff", apply: { status: "poison", amount: 2, to: "party" } },
  { id: "guard", name: "Guard", intent: "block", block: 8 },
  { id: "mend", name: "Mend", intent: "heal", heal: 5 },
  { id: "roar", name: "Roar", intent: "buff", strength: 2 },
];
const base = { maxHp: 20, model: "", height: 1, moves, pattern: "cycle", canon: "" } as const;
const defs: Record<string, EnemyDef> = {
  imp: { ...base, id: "imp", name: "Imp", moves },
  pool: { ...base, id: "pool", name: "Pool", moves, isField: true },
};

const member = (charId: CharId, downed = false): PartyMemberState => ({
  charId, hp: downed ? 0 : 30, maxHp: 30, block: 0, status: emptyStatus(), counter: 0, downed,
});
// 0 號（逍遙）昏迷
const party = () => [member("li_xiaoyao", true), member("zhao_linger"), member("lin_yueru")];

interface FoeOpts { target?: number | null; cancelled?: boolean; halved?: boolean; status?: Partial<StatusBag>; defId?: string; dead?: boolean }
let uid = 0;
function foe(moveId: string | null, o: FoeOpts = {}): EnemyState {
  return {
    uid: ++uid, defId: o.defId ?? "imp", hp: 20, maxHp: 20, block: 0,
    status: { ...emptyStatus(), ...o.status },
    breakStacks: 0, breakThreshold: 2, breakTriggeredThisTurn: false,
    intent: moveId === null ? null : { moveId, target: o.target ?? null, cancelled: !!o.cancelled, halved: !!o.halved },
    moveCursor: 0, phase2: false, stolen: 0, dead: !!o.dead,
  };
}
const overview = (enemies: EnemyState[], p = party()) => buildEnemyIntentOverview({ party: p, enemies }, defs);
const one = (e: EnemyState, p = party()) => overview([e], p)[0]!;

describe("buildEnemyIntentOverview", () => {
  it("keeps an alive planned target and retargets a downed one to the first alive member", () => {
    const kept = one(foe("slash", { target: 2 }));
    expect(kept).toMatchObject({ kind: "attack", state: "ready", target: { kind: "member", member: "lin_yueru" }, hitCount: 2, tags: [] });

    const moved = one(foe("jab", { target: 0 }));
    expect(moved.target).toEqual({ kind: "member", member: "zhao_linger" });
    expect(moved.hitCount).toBe(1);
    expect(moved.tags).toEqual(["retargeted"]);
  });

  it("retargets a targeted debuff but reports group moves as party", () => {
    expect(one(foe("hex", { target: 0 }))).toMatchObject({ kind: "debuff", target: { kind: "member", member: "zhao_linger" }, tags: ["retargeted"] });
    const miasma = one(foe("miasma"));
    expect(miasma.target).toEqual({ kind: "party" });
    expect(miasma.hitCount).toBeUndefined();
    expect(one(foe("sweep"))).toMatchObject({ kind: "attack_all", target: { kind: "party" }, hitCount: 1 });
  });

  it("follows executeIntent precedence: cancelled > stun > sleep > seal", () => {
    expect(one(foe("slash", { target: 1, cancelled: true, status: { stun: 1 } })).state).toBe("cancelled");
    expect(one(foe("slash", { target: 1, status: { stun: 1, sleep: 1 } })).state).toBe("stun");
    expect(one(foe("roar", { status: { sleep: 1, seal: 1 } })).state).toBe("sleep");
    expect(one(foe("roar", { status: { seal: 1 } })).state).toBe("seal");
    // 封印擋不住攻擊與防禦
    expect(one(foe("slash", { target: 1, status: { seal: 1 } })).state).toBe("ready");
    expect(one(foe("guard", { status: { seal: 1 } })).state).toBe("ready");

    const stunned = one(foe("slash", { target: 1, halved: true, status: { stun: 1 } }));
    expect(stunned.target).toEqual({ kind: "none" });
    expect(stunned.hitCount).toBeUndefined();
    expect(stunned.tags).toEqual([]);
  });

  it("tags halved and confused attacks without guessing damage", () => {
    const row = one(foe("slash", { target: 1, halved: true, status: { confuse: 1 } }));
    expect(row.tags).toEqual(["halved", "confuse"]);
    expect(row).not.toHaveProperty("damage");
  });

  it("never makes defensive or self actions look like attacks", () => {
    for (const id of ["guard", "mend", "roar"]) {
      const row = one(foe(id, { target: 1 }));
      expect(row.target).toEqual({ kind: "none" });
      expect(row.hitCount).toBeUndefined();
    }
  });

  it("skips dead, field, intentless and unknown enemies or moves", () => {
    const rows = overview([
      foe("slash", { dead: true }),
      foe("slash", { defId: "pool" }),
      foe(null),
      foe("slash", { defId: "ghost" }),
      foe("nope"),
      foe("guard"),
    ]);
    expect(rows.map((r) => r.moveId)).toEqual(["guard"]);
    expect(rows[0]).toMatchObject({ uid: uid, enemyName: "Imp", moveName: "Guard" });
  });

  it("reports no target when the whole party is down and does not mutate state", () => {
    const p = [member("li_xiaoyao", true), member("anu", true)];
    const enemies = [foe("slash", { target: 0 }), foe("hex", { target: 1 })];
    const before = structuredClone({ p, enemies });
    const rows = overview(enemies, p);
    expect(rows.map((r) => r.target)).toEqual([{ kind: "none" }, { kind: "none" }]);
    expect({ p, enemies }).toEqual(before);
  });
});
