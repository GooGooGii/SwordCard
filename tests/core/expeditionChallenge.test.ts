import { describe, expect, it } from "vitest";
import { GAME_DB } from "../../src/content";
import { canPlay, computeDamage, effectiveCard, endTurn } from "../../src/core/battle";
import {
  EXPEDITION_CHALLENGE_PROGRESS_KEY, EXPEDITION_CHALLENGE_TIERS, emptyChallengeProgress, expeditionCampHeal, expeditionChallengeConfig,
  expeditionChallengeLabel, expeditionChallengeStrength, isChallengeUnlocked, loadChallengeProgress, maxSelectableChallenge,
  parseChallengeProgress, recordChallengeResult, recordExpeditionWin, saveChallengeProgress, unlockedChallengeLevels,
  type ChallengeProgress, type ExpeditionChallenge, type ExpeditionChallengeLevel, type ExpeditionFoeClass,
} from "../../src/core/trial/expeditionChallenge";
import { parseExpeditionSnapshot } from "../../src/core/trial/expeditionSnapshot";
import { expeditionChoices, expeditionNode, type ExpeditionKind, type ExpeditionMap } from "../../src/core/trial/expeditionMap";
import { createTrial, trialAction, trialDb, type TrialAction, type TrialBuild, type TrialState } from "../../src/core/trial/run";

const db = trialDb(GAME_DB, true);
const act = (s: TrialState, a: TrialAction) => trialAction(GAME_DB, s, a);
const TIERS: ExpeditionChallenge[] = [1, 2, 3];
const BUILDS: TrialBuild[] = ["blade", "talisman"];
const SEEDS = [1, 2, 3];
const START_HP: Record<ExpeditionChallenge, number> = { 1: 56, 2: 50, 3: 44 };
const CAMP: Record<ExpeditionChallengeLevel, number> = { 0: 15, 1: 12, 2: 8, 3: 6 };
const STRENGTH: Record<ExpeditionChallengeLevel, Record<ExpeditionFoeClass, number>> = {
  0: { normal: 0, elite: 0, boss: 0 }, 1: { normal: 0, elite: 2, boss: 2 }, 2: { normal: 2, elite: 3, boss: 3 }, 3: { normal: 3, elite: 4, boss: 4 },
};
const CLASS_OF: Partial<Record<ExpeditionKind, ExpeditionFoeClass>> = { battle: "normal", elite: "elite", boss: "boss" };

/** First path (depth first) from the start node to a node of this kind, ending with that node. */
function pathTo(map: ExpeditionMap, kind: ExpeditionKind): string[] {
  const walk = (id: string, path: string[]): string[] | null => {
    if (path.length && expeditionNode(map, id)!.kind === kind) return path;
    for (const next of expeditionNode(map, id)!.exits) {
      const found = walk(next, [...path, next]);
      if (found) return found;
    }
    return null;
  };
  const found = walk(map.rows[0]![0]!.id, []);
  if (!found) throw new Error(`no ${kind} node on map ${map.seed}`);
  return found;
}
/** Stand one step before a node of this kind, then really travel onto it. */
function visit(s: TrialState, kind: ExpeditionKind): TrialState {
  const path = pathTo(s.expedition!.map, kind);
  const before: TrialState = { ...s, floor: path.length - 1, expedition: { ...s.expedition!, path: path.slice(0, -1) } };
  return act(before, { type: "travel", node: path.at(-1)! });
}
const trial = (seed: number, build: TrialBuild, level: ExpeditionChallengeLevel = 0) => createTrial(GAME_DB, seed, build, "expedition", level);
/** Everything about a battle except the strength the challenge adds and the party (whose HP differs by design). */
const neutral = (s: TrialState) => ({ ...s.battle!, party: [], enemies: s.battle!.enemies.map((e) => ({ ...e, status: { ...e.status, strength: 0 } })) });

describe("expedition challenge config", () => {
  it("lists tiers 1-3 with the specified numbers and normal as level 0", () => {
    expect(EXPEDITION_CHALLENGE_TIERS.map((t) => t.level)).toEqual([1, 2, 3]);
    for (const level of [0, 1, 2, 3] as const) {
      const c = expeditionChallengeConfig(level);
      expect(c.maxHp).toBe(62);
      expect(c.campHeal).toBe(CAMP[level]);
      expect(expeditionCampHeal(level)).toBe(CAMP[level]);
      expect(c.strength).toEqual(STRENGTH[level]);
      for (const foe of ["normal", "elite", "boss"] as const) expect(expeditionChallengeStrength(level, foe)).toBe(STRENGTH[level][foe]);
      expect(expeditionChallengeLabel(level).length).toBeGreaterThan(0);
    }
    for (const t of TIERS) expect(expeditionChallengeConfig(t).startHp).toBe(START_HP[t]);
    expect(expeditionChallengeConfig(0).startHp).toBe(62);
    expect(new Set([0, 1, 2, 3].map(expeditionChallengeLabel)).size).toBe(4);
    // Missing or unknown levels are normal.
    expect(expeditionCampHeal(undefined)).toBe(15);
    expect(expeditionChallengeConfig(9).level).toBe(0);
  });
});

describe("normal expedition stays exact", () => {
  it("level 0 and the omitted argument are the same run and leave no challenge field", () => {
    for (const build of BUILDS) for (const seed of SEEDS) {
      const plain = createTrial(GAME_DB, seed, build, "expedition");
      const zero = trial(seed, build, 0);
      expect(zero).toEqual(plain);
      expect("challenge" in zero).toBe(false);
      expect(zero.hp).toBe(62);
      expect(zero.maxHp).toBe(62);
      const fight = visit(zero, "battle");
      expect("challenge" in fight).toBe(false);
      expect(fight.battle!.enemies.every((e) => e.status.strength === 0)).toBe(true);
    }
  });

  it("plays a whole scripted route identically with and without the explicit 0", () => {
    const play = (make: () => TrialState) => {
      let s = make();
      const phases: string[] = [];
      for (let i = 0; i < 3000 && s.phase !== "won" && s.phase !== "lost"; i++) {
        phases.push(s.phase);
        switch (s.phase) {
          case "route": s = act(s, { type: "travel", node: expeditionChoices(s.expedition!.map, s.expedition!.path.at(-1) ?? "0:1")[0]!.id }); break;
          case "battle": {
            const b = s.battle!;
            const card = b.hand.find((c) => canPlay(db, b, c.uid, 0) === null && effectiveCard(db, b, c).effects.some((e) => e.kind === "damage"));
            s = act(s, card ? { type: "play", uid: card.uid, target: 0 } : { type: "endTurn" });
            break;
          }
          case "loot": s = act(s, { type: "loot", choice: s.loot!.coins ? "coins" : s.rewards.length ? "cards" : "continue" }); break;
          case "reward": s = act(s, { type: "reward", card: s.rewards[0] ?? null }); break;
          case "camp": s = act(s, { type: "camp", choice: "rest" }); break;
          case "shop": s = act(s, { type: "shop", choice: "leave" }); break;
          case "event": s = act(s, { type: "event", choice: "pass" }); break;
          case "relic": s = act(s, { type: "relic", relic: "sword" }); break;
        }
      }
      return { s, phases };
    };
    for (const build of BUILDS) {
      const a = play(() => createTrial(GAME_DB, 5, build, "expedition"));
      const b = play(() => createTrial(GAME_DB, 5, build, "expedition", 0));
      expect(b).toEqual(a);
      expect("challenge" in a.s).toBe(false);
    }
  }, 30_000);

  it("short trials refuse any challenge and invalid levels are rejected", () => {
    for (const level of TIERS) {
      expect(() => createTrial(GAME_DB, 1, "blade", "short", level)).toThrow();
      expect(() => createTrial(GAME_DB, 1, "talisman", undefined, level)).toThrow();
    }
    expect(createTrial(GAME_DB, 1, "blade", "short", 0)).toEqual(createTrial(GAME_DB, 1, "blade"));
    expect("challenge" in createTrial(GAME_DB, 1, "blade", "short", 0)).toBe(false);
    for (const bad of [4, -1, 1.5, Number.NaN, "1", null]) {
      expect(() => createTrial(GAME_DB, 1, "blade", "expedition", bad as unknown as ExpeditionChallengeLevel)).toThrow();
    }
  });
});

describe("challenge expedition", () => {
  it("starts at the tier's HP with full max HP and the same map, deck and potions", () => {
    for (const build of BUILDS) for (const seed of SEEDS) {
      const base = trial(seed, build);
      for (const level of TIERS) {
        const s = trial(seed, build, level);
        expect(s.challenge).toBe(level);
        expect(s.hp).toBe(START_HP[level]);
        expect(s.maxHp).toBe(62);
        expect({ ...s, hp: 62, challenge: undefined }).toEqual({ ...base, challenge: undefined });
        expect(s.expedition!.map).toEqual(base.expedition!.map);
      }
    }
  });

  it("adds the tier's strength once per battle by normal / elite / boss, without touching HP, intents or RNG", () => {
    for (const build of BUILDS) for (const seed of SEEDS) for (const kind of ["battle", "elite", "boss"] as const) {
      const base = visit(trial(seed, build), kind);
      expect(base.battle!.enemies.every((e) => e.status.strength === 0)).toBe(true);
      for (const level of TIERS) {
        const s = visit(trial(seed, build, level), kind);
        const want = STRENGTH[level][CLASS_OF[kind]!];
        expect(s.phase).toBe("battle");
        expect(s.challenge).toBe(level);
        for (const e of s.battle!.enemies) expect(e.status.strength, `${build}/${seed}/${kind}/t${level} ${e.defId}`).toBe(want);
        // Only the strength differs: enemy HP, intents, draw order and rng are the normal run's.
        expect(neutral(s)).toEqual(neutral(base));
        expect(s.battle!.enemies.map((e) => e.maxHp)).toEqual(base.battle!.enemies.map((e) => e.maxHp));
        expect(s.battle!.party[0]!.hp).toBe(START_HP[level]);
        expect(s.battle!.party[0]!.status.strength).toBe(0);
      }
    }
  });

  it("shows the damage the enemy really deals at end of turn", () => {
    for (const level of TIERS) {
      let checked = 0, boosted = 0;
      for (const build of BUILDS) for (const seed of SEEDS) for (const kind of ["battle", "elite", "boss"] as const) {
        let s = visit(trial(seed, build, level), kind);
        for (let turn = 0; turn < 4 && s.phase === "battle"; turn++) {
          const b = s.battle!, hero = b.party[0]!;
          const step = endTurn(db, structuredClone(b));
          const debuffers = b.enemies.filter((e) => !e.dead && db.enemies[e.defId]!.moves.find((m) => m.id === e.intent?.moveId)?.intent === "debuff").length;
          if (step.state.outcome === "ongoing" && debuffers === 0) {
            b.enemies.forEach((e, i) => {
              const move = db.enemies[e.defId]!.moves.find((m) => m.id === e.intent?.moveId);
              if (e.dead || !move || move.intent !== "attack" || move.damage === undefined || e.intent!.cancelled) return;
              // Exactly what TrialBattle prints on the intent.
              const shown = computeDamage({ base: move.damage, attacker: e.status, defender: hero.status, halved: e.intent!.halved }).amount;
              const hits: number[] = [];
              for (const ev of step.events) if (ev.type === "damage" && ev.target.side === "party" && ev.source?.side === "enemy" && ev.source.index === i) hits.push(ev.amount + ev.blocked);
              expect(hits, `${build}/${seed}/${kind}/t${level} turn ${b.turn} ${e.defId}`).toEqual(Array(move.hits ?? 1).fill(shown));
              if (b.turn === 1) expect(shown).toBe(move.damage + e.status.strength);
              checked++;
              if (e.status.strength > 0) boosted++;
            });
          }
          s = act(s, { type: "endTurn" });
        }
      }
      expect(checked, `tier ${level}`).toBeGreaterThan(0);
      expect(boosted, `tier ${level}`).toBeGreaterThan(0);
    }
  });

  it("heals less at camp by tier and never past max HP", () => {
    for (const build of BUILDS) for (const seed of SEEDS) for (const level of [0, ...TIERS] as const) {
      const camp = visit(trial(seed, build, level), "camp");
      expect(camp.phase).toBe("camp");
      const rested = act({ ...camp, hp: 10 }, { type: "camp", choice: "rest" });
      expect(rested.hp).toBe(10 + CAMP[level]);
      expect(rested.phase).toBe("route");
      expect(rested.challenge).toBe(level === 0 ? undefined : level);
      expect(act({ ...camp, hp: 60 }, { type: "camp", choice: "rest" }).hp).toBe(62);
    }
  });

  it("keeps the same route and the same first-battle rewards and loot for a seed", () => {
    const win = (s: TrialState) => {
      const b = structuredClone(s.battle!);
      b.enemies.forEach((e) => { e.hp = 1; });
      const card = b.hand.find((c) => canPlay(db, b, c.uid, 0) === null && effectiveCard(db, b, c).effects.some((e) => e.kind === "damage"));
      expect(card, "a damaging card in the opening hand").toBeDefined();
      return act({ ...s, battle: b }, { type: "play", uid: card!.uid, target: 0 });
    };
    for (const build of BUILDS) for (const seed of SEEDS) {
      const base = win(visit(trial(seed, build), "battle"));
      expect(base.phase).toBe("loot");
      for (const level of TIERS) {
        const s = win(visit(trial(seed, build, level), "battle"));
        expect(s.phase).toBe("loot");
        expect(s.rewards).toEqual(base.rewards);
        expect(s.loot).toEqual(base.loot);
        expect(s.expedition).toEqual(base.expedition);
        expect(s.floor).toBe(base.floor);
        expect(s.hp).toBe(START_HP[level]);
      }
    }
  });
});

describe("expedition snapshot", () => {
  const roundtrip = (s: TrialState) => parseExpeditionSnapshot(JSON.parse(JSON.stringify({ version: 2, state: s })), db);

  it("roundtrips legacy (normal) states exactly, with no challenge field appearing", () => {
    for (const build of BUILDS) {
      for (const s of [trial(3, build), visit(trial(3, build), "battle")]) {
        const back = roundtrip(s);
        expect(back).toEqual(s);
        expect(back && "challenge" in back).toBe(false);
      }
    }
  });

  it("roundtrips each challenge tier, and a persisted battle keeps its strength without reapplying it", () => {
    for (const level of TIERS) {
      const route = roundtrip(trial(3, "blade", level));
      expect(route?.challenge).toBe(level);
      expect(route).toEqual(trial(3, "blade", level));
      const fight = visit(trial(3, "blade", level), "elite");
      const back = roundtrip(fight);
      expect(back).toEqual(fight);
      for (const e of back!.battle!.enemies) expect(e.status.strength).toBe(STRENGTH[level].elite);
      // Resuming plays on exactly as the unsaved run would.
      expect(act(back!, { type: "endTurn" })).toEqual(act(fight, { type: "endTurn" }));
    }
  });

  it("rejects challenge values outside 1|2|3", () => {
    const s = trial(3, "blade");
    for (const bad of [0, 4, -1, 1.5, "1", "2", null, true, [1], {}]) {
      expect(roundtrip({ ...s, challenge: bad } as unknown as TrialState), JSON.stringify(bad)).toBeNull();
    }
    for (const ok of TIERS) expect(roundtrip({ ...s, challenge: ok })).not.toBeNull();
  });
});

describe("challenge progression", () => {
  const memory = (initial?: string) => {
    const data = new Map<string, string>(initial === undefined ? [] : [[EXPEDITION_CHALLENGE_PROGRESS_KEY, initial]]);
    return { data, getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v); } };
  };
  const won = (build: TrialBuild, level: ExpeditionChallengeLevel): TrialState => ({ ...trial(1, build, level), phase: "won", floor: 11 });
  const lockedExceptNormal = (p: ChallengeProgress, build: TrialBuild) => {
    expect(maxSelectableChallenge(p, build)).toBe(0);
    expect(unlockedChallengeLevels(p, build)).toEqual([0]);
    expect(isChallengeUnlocked(p, build, 0)).toBe(true);
    for (const t of TIERS) expect(isChallengeUnlocked(p, build, t)).toBe(false);
  };

  it("starts with only normal selectable", () => {
    const p = emptyChallengeProgress();
    for (const build of BUILDS) lockedExceptNormal(p, build);
    expect(loadChallengeProgress(memory())).toEqual(p);
  });

  it("unlocks one tier per cleared tier, per build, capped at 3", () => {
    let p = emptyChallengeProgress();
    p = recordChallengeResult(p, won("blade", 0));
    expect(maxSelectableChallenge(p, "blade")).toBe(1);
    expect(unlockedChallengeLevels(p, "blade")).toEqual([0, 1]);
    lockedExceptNormal(p, "talisman");
    p = recordChallengeResult(p, won("blade", 1));
    expect(maxSelectableChallenge(p, "blade")).toBe(2);
    expect(recordChallengeResult(p, won("blade", 3))).toBe(p);
    p = recordChallengeResult(p, won("blade", 2));
    p = recordChallengeResult(p, won("blade", 3));
    expect(maxSelectableChallenge(p, "blade")).toBe(3);
    expect(unlockedChallengeLevels(p, "blade")).toEqual([0, 1, 2, 3]);
    expect(isChallengeUnlocked(p, "blade", 4)).toBe(false);
    expect(isChallengeUnlocked(p, "blade", -1)).toBe(false);
    lockedExceptNormal(p, "talisman");
  });

  it("only counts a finished expedition win and ignores repeats and lower wins", () => {
    const p = emptyChallengeProgress();
    const short: TrialState = { ...createTrial(GAME_DB, 1, "blade"), phase: "won" };
    expect(recordChallengeResult(p, short)).toBe(p);
    expect(recordChallengeResult(p, { ...trial(1, "blade"), phase: "lost" })).toBe(p);
    expect(recordChallengeResult(p, trial(1, "blade"))).toBe(p);
    expect(recordChallengeResult(p, { ...won("blade", 1), challenge: 7 as unknown as ExpeditionChallenge })).toBe(p);

    expect(recordChallengeResult(p, won("blade", 2))).toBe(p);
    expect(recordChallengeResult(p, {...won("blade", 0), floor: 10})).toBe(p);
    const once = recordChallengeResult(recordChallengeResult(recordChallengeResult(p, won("blade", 0)), won("blade", 1)), won("blade", 2));
    expect(once.cleared).toEqual({ blade: 2, talisman: -1 });
    expect(recordChallengeResult(once, won("blade", 2))).toBe(once);
    expect(recordChallengeResult(once, won("blade", 0))).toBe(once);
    expect(recordChallengeResult(once, won("blade", 1))).toBe(once);
  });

  it("persists under its own key, writes only on growth, and repeated wins are idempotent", () => {
    const storage = memory();
    recordExpeditionWin(storage, won("talisman", 0));
    expect([...storage.data.keys()]).toEqual([EXPEDITION_CHALLENGE_PROGRESS_KEY]);
    expect(EXPEDITION_CHALLENGE_PROGRESS_KEY).not.toContain("checkpoint");
    const first = storage.data.get(EXPEDITION_CHALLENGE_PROGRESS_KEY);
    for (let i = 0; i < 3; i++) recordExpeditionWin(storage, won("talisman", 0));
    expect(storage.data.get(EXPEDITION_CHALLENGE_PROGRESS_KEY)).toBe(first);
    expect(maxSelectableChallenge(loadChallengeProgress(storage), "talisman")).toBe(1);
    lockedExceptNormal(loadChallengeProgress(storage), "blade");
    recordExpeditionWin(storage, { ...trial(1, "talisman"), phase: "lost" });
    expect(storage.data.get(EXPEDITION_CHALLENGE_PROGRESS_KEY)).toBe(first);
    expect(saveChallengeProgress(storage, { version: 1, cleared: { blade: 1, talisman: 3 } })).toBe(true);
    expect(loadChallengeProgress(storage).cleared).toEqual({ blade: 1, talisman: 3 });
  });

  it("treats old, unknown-version and malformed data as nothing cleared", () => {
    const empty = emptyChallengeProgress();
    const bad: unknown[] = [
      null, 3, "x", [], {}, { version: 0, cleared: { blade: 1, talisman: 1 } }, { version: 2, cleared: { blade: 1, talisman: 1 } },
      { version: 1 }, { version: 1, cleared: null }, { version: 1, cleared: { blade: 1 } }, { version: 1, cleared: { blade: 4, talisman: 0 } },
      { version: 1, cleared: { blade: -2, talisman: 0 } }, { version: 1, cleared: { blade: 1.5, talisman: 0 } }, { version: 1, cleared: { blade: "1", talisman: 0 } },
    ];
    for (const value of bad) {
      expect(parseChallengeProgress(value), JSON.stringify(value)).toEqual(empty);
      expect(loadChallengeProgress(memory(JSON.stringify(value)))).toEqual(empty);
    }
    expect(loadChallengeProgress(memory("{not json"))).toEqual(empty);
    expect(loadChallengeProgress({ getItem: () => { throw new Error("blocked"); }, setItem: () => {} })).toEqual(empty);
    expect(saveChallengeProgress({ getItem: () => null, setItem: () => { throw new Error("full"); } }, empty)).toBe(false);
    expect(parseChallengeProgress({ version: 1, cleared: { blade: 2, talisman: -1 } }).cleared).toEqual({ blade: 2, talisman: -1 });
  });
});
