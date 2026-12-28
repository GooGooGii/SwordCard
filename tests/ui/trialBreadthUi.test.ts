import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { GAME_DB } from "../../src/content";
import {
  EXPEDITION_V5_BREADTH_CHECKPOINT_KEY,
  EXPEDITION_V5_CHECKPOINT_KEY,
  EXPEDITION_V6_BREADTH_CHECKPOINT_KEY,
  EXPEDITION_V6_CHECKPOINT_KEY,
  EXPEDITION_V7_BREADTH_CHECKPOINT_KEY,
  EXPEDITION_V7_CHECKPOINT_KEY,
  type CheckpointStorage,
} from "../../src/core/trial/expeditionCheckpoint";
import {
  emptyChallengeProgress,
  loadChallengeProgress,
  recordChallengeResult,
  saveChallengeProgress,
} from "../../src/core/trial/expeditionChallenge";
import {
  breadthEventIds,
  breadthEventSpec,
  describeBreadthEvent,
} from "../../src/core/trial/expeditionBreadthEvents";
import { describeDeckChoiceEvent } from "../../src/core/trial/expeditionChoiceEvents";
import { describeExpeditionEvent } from "../../src/core/trial/expeditionEvents";
import {
  expeditionActThreeMap,
  expeditionActTwoMap,
} from "../../src/core/trial/expeditionMap";
import {
  createTrial,
  TRIAL_RELIC,
  trialAction,
  trialDb,
  type TrialRelic,
  type TrialState,
} from "../../src/core/trial/run";
import {
  clearExpeditionForState,
  createTrialFromSetup,
  formatEventOutcomeNote,
  loadAllExpeditionCheckpoints,
  persistExpeditionForState,
  progressScopeForSetup,
  progressScopeForState,
  scopedProgressStorage,
  slotForSelection,
  slotOfState,
  type PoolMode,
} from "../../src/ui/trial/trialBreadthRouting";
import { computeBreadthPreview } from "../../src/ui/trial/trialBreadthPreview";
import {
  TrialBreadthPreviewPanel,
  TrialEventCardChoice,
} from "../../src/ui/trial/TrialEventCardChoice";
import { TrialEventScene } from "../../src/ui/trial/TrialEventScene";

type BreadthPool = "v5" | "v6" | "v7";

function makeMemoryStorage(): CheckpointStorage & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
    removeItem: (k) => {
      map.delete(k);
    },
  };
}

const buildForPool = (pool: BreadthPool) =>
  pool === "v7" ? "martial" : pool === "v6" ? "mechanist" : "blade";

const dbOf = (state: TrialState) =>
  trialDb(
    GAME_DB,
    Boolean(state.expedition),
    state.expedition?.classSet,
    state.expedition?.poolSet,
    state.expedition?.itemSet,
    state.expedition?.encounterSet,
    state.expedition?.cardExpansionSet,
  );

function routeTo(
  map: { rows: readonly (readonly { id: string; exits: readonly string[] }[])[] },
  target: string,
): string[] | null {
  const rows = map.rows;
  const dfs = (id: string, row: number, acc: string[]): string[] | null => {
    if (id === target) return acc;
    if (row >= rows.length - 1) return null;
    for (const node of rows[row]!.filter((x) => x.id === id)) {
      for (const exit of node.exits) {
        const hit = dfs(exit, row + 1, [...acc, exit]);
        if (hit) return hit;
      }
    }
    return null;
  };
  return dfs(rows[0]![0]!.id, 0, []);
}

function breadthFixture(id: string, pool: BreadthPool = "v5"): TrialState {
  for (let seed = 0; seed < 400; seed++) {
    const root = createTrialFromSetup(GAME_DB, {
      seed,
      build: buildForPool(pool),
      mode: "expedition",
      length: "epic",
      tier: 0,
      classSetup: true,
      poolSetup: pool,
      breadthSetup: true,
    });
    const act = (breadthEventIds().indexOf(id) >> 1) + 1;
    const map =
      act === 1
        ? root.expedition!.map
        : act === 2
          ? expeditionActTwoMap(root.seed)
          : expeditionActThreeMap(root.seed);
    for (let r = 2; r < map.rows.length; r++) {
      for (const node of map.rows[r]!.filter((n) => n.kind === "event")) {
        const path = routeTo(map, node.id);
        if (!path) continue;
        const before: TrialState = {
          ...root,
          gold: 90,
          hp: Math.min(root.maxHp, 50),
          floor: r - 1,
          expedition: { ...root.expedition!, map, path: path.slice(0, -1) },
        };
        const ev = trialAction(GAME_DB, before, { type: "travel", node: node.id });
        if (breadthEventSpec(ev, "breadth")?.id === id) return ev;
      }
    }
  }
  throw new Error("Could not find fixture for " + id);
}

describe("1.41 breadth UI opt-in & isolated slot routing", () => {
  it("enables eventBreadthSet only for explicit opt-in on class v3 pools v5/v6/v7", () => {
    for (const pool of ["v3", "v4", "v5", "v6", "v7"] as const satisfies readonly PoolMode[]) {
      const build = pool === "v7" ? "martial" : pool === "v6" ? "mechanist" : "blade";
      const legacy = createTrialFromSetup(GAME_DB, {
        seed: 11,
        build,
        mode: "expedition",
        length: "epic",
        tier: 0,
        classSetup: true,
        poolSetup: pool,
        breadthSetup: false,
      });
      expect(legacy.expedition?.eventBreadthSet).toBeUndefined();
      expect(slotOfState(legacy)).toBe(pool);
    }

    for (const pool of ["v3", "v4"] as const) {
      const ignored = createTrialFromSetup(GAME_DB, {
        seed: 11,
        build: "blade",
        mode: "expedition",
        length: "long",
        tier: 0,
        classSetup: true,
        poolSetup: pool,
        breadthSetup: true,
      });
      expect(ignored.expedition?.eventBreadthSet).toBeUndefined();
      expect(slotForSelection(pool, true)).toBe(pool);
    }

    for (const pool of ["v5", "v6", "v7"] as const) {
      const breadth = createTrialFromSetup(GAME_DB, {
        seed: 17,
        build: buildForPool(pool),
        mode: "expedition",
        length: "epic",
        tier: 0,
        classSetup: true,
        poolSetup: pool,
        breadthSetup: true,
      });
      expect(breadth.expedition?.eventBreadthSet).toBe("breadth");
      expect(breadth.expedition?.eventSet).toBe("choice");
      expect(breadth.expedition?.classSet).toBe("v3");
      expect(breadth.expedition?.poolSet).toBe(pool);
      expect(slotOfState(breadth)).toBe(`${pool}:breadth`);
      expect(slotForSelection(pool, true)).toBe(`${pool}:breadth`);
    }
  });

  it("keeps legacy and breadth checkpoints strictly isolated across v5/v6/v7 with no migration or overwrite", () => {
    const storage = makeMemoryStorage();
    const expectedKeys = {
      v5: [EXPEDITION_V5_CHECKPOINT_KEY, EXPEDITION_V5_BREADTH_CHECKPOINT_KEY],
      v6: [EXPEDITION_V6_CHECKPOINT_KEY, EXPEDITION_V6_BREADTH_CHECKPOINT_KEY],
      v7: [EXPEDITION_V7_CHECKPOINT_KEY, EXPEDITION_V7_BREADTH_CHECKPOINT_KEY],
    } as const;

    for (const pool of ["v5", "v6", "v7"] as const) {
      const legacy = createTrialFromSetup(GAME_DB, {
        seed: 101,
        build: buildForPool(pool),
        mode: "expedition",
        length: "epic",
        tier: 0,
        classSetup: true,
        poolSetup: pool,
        breadthSetup: false,
      });
      const breadth = createTrialFromSetup(GAME_DB, {
        seed: 202,
        build: buildForPool(pool),
        mode: "expedition",
        length: "epic",
        tier: 0,
        classSetup: true,
        poolSetup: pool,
        breadthSetup: true,
      });

      expect(persistExpeditionForState(GAME_DB, storage, legacy)).toBe(true);
      expect(persistExpeditionForState(GAME_DB, storage, breadth)).toBe(true);
      expect(storage.map.has(expectedKeys[pool][0])).toBe(true);
      expect(storage.map.has(expectedKeys[pool][1])).toBe(true);

      const loaded = loadAllExpeditionCheckpoints(GAME_DB, storage);
      expect(loaded[pool]?.state.seed).toBe(101);
      expect(loaded[pool]?.state.expedition?.eventBreadthSet).toBeUndefined();
      expect(loaded[`${pool}:breadth`]?.state.seed).toBe(202);
      expect(loaded[`${pool}:breadth`]?.state.expedition?.eventBreadthSet).toBe("breadth");

      // Terminal breadth run clears only breadth slot, never touching legacy slot.
      const wonBreadth: TrialState = { ...breadth, phase: "won" };
      expect(persistExpeditionForState(GAME_DB, storage, wonBreadth)).toBe(true);
      expect(loadAllExpeditionCheckpoints(GAME_DB, storage)[`${pool}:breadth`]).toBeNull();
      expect(clearExpeditionForState(storage, wonBreadth)).toBe(true);

      const afterClear = loadAllExpeditionCheckpoints(GAME_DB, storage);
      expect(afterClear[`${pool}:breadth`]).toBeNull();
      expect(afterClear[pool]?.state.seed).toBe(101);
    }
  });

  it("isolates breadth challenge progress from legacy progress for v5/v6/v7", () => {
    const storage = makeMemoryStorage();
    for (const pool of ["v5", "v6", "v7"] as const) {
      const legacyScope = progressScopeForSetup(true, pool, false);
      const breadthScope = progressScopeForSetup(true, pool, true);
      expect(breadthScope).not.toBe(legacyScope);

      const breadthWin: TrialState = {
        ...createTrialFromSetup(GAME_DB, {
          seed: 33,
          build: buildForPool(pool),
          mode: "expedition",
          length: "standard",
          tier: 0,
          classSetup: true,
          poolSetup: pool,
          breadthSetup: true,
        }),
        phase: "won",
        floor: 11,
      };
      expect(progressScopeForState(breadthWin)).toBe(breadthScope);

      const breadthStore = scopedProgressStorage(storage, breadthScope);
      const legacyStore = scopedProgressStorage(storage, legacyScope);
      const updated = recordChallengeResult(emptyChallengeProgress(), breadthWin);
      expect(saveChallengeProgress(breadthStore, updated)).toBe(true);

      expect(loadChallengeProgress(breadthStore).cleared[breadthWin.build]).toBe(0);
      expect(loadChallengeProgress(legacyStore)).toEqual(emptyChallengeProgress());
    }
  });
});

describe("1.41 breadth event precedence, pure preview & JSX rendering", () => {
  it("resolves describeBreadthEvent before describeDeckChoiceEvent and preserves legacy fallback", () => {
    const state = breadthFixture("trialb_gravemound");
    const db = dbOf(state);
    const breadth = describeBreadthEvent(state, db, state.expedition?.eventBreadthSet);
    const resolved =
      breadth ??
      describeDeckChoiceEvent(state, db, state.expedition?.eventSet) ??
      describeExpeditionEvent(state);
    expect(breadth?.id).toBe("trialb_gravemound");
    expect(resolved.id).toBe("trialb_gravemound");

    const legacyState: TrialState = {
      ...state,
      expedition: { ...state.expedition!, eventBreadthSet: undefined },
    };
    expect(describeBreadthEvent(legacyState, db, legacyState.expedition?.eventBreadthSet)).toBeNull();
    const legacyResolved =
      describeBreadthEvent(legacyState, db, legacyState.expedition?.eventBreadthSet) ??
      describeDeckChoiceEvent(legacyState, db, legacyState.expedition?.eventSet) ??
      describeExpeditionEvent(legacyState);
    expect(legacyResolved.id).not.toBe("trialb_gravemound");
  });

  it("produces exact pure previews matching commit across all six breadth events (12 branches) without mutating state", () => {
    for (const id of breadthEventIds()) {
      const state = breadthFixture(id);
      const db = dbOf(state);
      const view = describeBreadthEvent(state, db, "breadth")!;

      for (const choice of ["aid", "risk"] as const) {
        const option = view.choices.find((c) => c.choice === choice)!;
        expect(option.disabled, `${id}:${choice} ${option.note ?? ""}`).toBe(false);
        const uid = option.selection?.eligibleUids[0];
        const snapshot = JSON.stringify(state);
        const model = computeBreadthPreview(state, db, choice, uid)!;
        expect(JSON.stringify(state)).toBe(snapshot);
        expect(model).not.toBeNull();

        const committed = trialAction(
          GAME_DB,
          state,
          uid === undefined ? { type: "event", choice } : { type: "event", choice, uid },
        );
        expect(committed.hp).toBe(model.hpAfter);
        expect(committed.gold).toBe(model.goldAfter);
        expect(committed.deck).toEqual(model.result.deck);
      }
    }
  });

  it("renders exact breadth previews (transforms, multi-upgrades, split, named relic/potion) without mystery placeholder", () => {
    // 1) Transform (斷劍冢 aid): exact replacement card, HP -4, no mystery box
    const grave = breadthFixture("trialb_gravemound");
    const graveDb = dbOf(grave);
    const graveView = describeBreadthEvent(grave, graveDb, "breadth")!;
    const graveAid = graveView.choices.find((c) => c.choice === "aid")!;
    const graveUid = graveAid.selection!.eligibleUids[0]!;
    const gravePreview = computeBreadthPreview(grave, graveDb, "aid", graveUid)!;
    expect(gravePreview.transformed).toHaveLength(1);
    expect(gravePreview.hpDelta).toBe(-4);

    const graveHtml = renderToStaticMarkup(
      createElement(TrialBreadthPreviewPanel, {
        preview: gravePreview,
        db: graveDb,
        choiceLabel: graveAid.label,
        pickedCard: grave.deck.find((c) => c.uid === graveUid),
      }),
    );
    expect(graveHtml).toContain(gravePreview.transformed[0]!.afterDef.name);
    expect(graveHtml).toContain("-4");
    expect(graveHtml).not.toContain("trial-event-mystery");
    expect(graveHtml).not.toContain("確認後揭曉");

    // 2) Named relic (祖師牌位 aid) & no-selection named potion confirm dialog (祖師牌位 risk)
    const shrine = breadthFixture("trialb_shrine");
    const shrineDb = dbOf(shrine);
    const shrineView = describeBreadthEvent(shrine, shrineDb, "breadth")!;
    const shrineAid = shrineView.choices.find((c) => c.choice === "aid")!;
    const shrineUid = shrineAid.selection!.eligibleUids[0]!;
    const shrineAidPreview = computeBreadthPreview(shrine, shrineDb, "aid", shrineUid)!;
    expect(shrineAidPreview.relicsAdded).toHaveLength(1);
    const relicName = shrineAidPreview.relicsAdded[0]!.name;
    expect(relicName).toBe(TRIAL_RELIC[shrineAidPreview.relicsAdded[0]!.id].name);

    const shrineAidHtml = renderToStaticMarkup(
      createElement(TrialBreadthPreviewPanel, {
        preview: shrineAidPreview,
        db: shrineDb,
        choiceLabel: shrineAid.label,
      }),
    );
    expect(shrineAidHtml).toContain(relicName);
    expect(shrineAidHtml).toContain("獲得法寶");

    const shrineRisk = shrineView.choices.find((c) => c.choice === "risk")!;
    expect(shrineRisk.selection).toBeUndefined();
    const shrineRiskPreview = computeBreadthPreview(shrine, shrineDb, "risk", undefined)!;
    expect(shrineRiskPreview.potionsAdded).toHaveLength(1);
    expect(shrineRiskPreview.hpDelta).toBe(-6);

    const noSelectDialogHtml = renderToStaticMarkup(
      createElement(TrialEventCardChoice, {
        choice: shrineRisk,
        deck: shrine.deck,
        db: shrineDb,
        previewBreadth: (uid) => computeBreadthPreview(shrine, shrineDb, "risk", uid),
        onCancel: () => {},
        onConfirm: () => {},
      }),
    );
    expect(noSelectDialogHtml).toContain("確認奇遇結果");
    expect(noSelectDialogHtml).toContain(shrineRiskPreview.potionsAdded[0]!.name);
    expect(noSelectDialogHtml).toContain("-6");
    expect(noSelectDialogHtml).toContain("取消");
    expect(noSelectDialogHtml).toContain("確認");
    expect(noSelectDialogHtml).not.toContain('disabled=""');

    // 3) Multiple upgrades + remove (煉丹爐 aid)
    const cauldron = breadthFixture("trialb_cauldron");
    const cauldronDb = dbOf(cauldron);
    const cauldronView = describeBreadthEvent(cauldron, cauldronDb, "breadth")!;
    const cauldronAid = cauldronView.choices.find((c) => c.choice === "aid")!;
    const cauldronUid = cauldronAid.selection!.eligibleUids[0]!;
    const cauldronPreview = computeBreadthPreview(cauldron, cauldronDb, "aid", cauldronUid)!;
    expect(cauldronPreview.removed).toHaveLength(1);
    expect(cauldronPreview.upgraded).toHaveLength(2);
    const cauldronHtml = renderToStaticMarkup(
      createElement(TrialBreadthPreviewPanel, {
        preview: cauldronPreview,
        db: cauldronDb,
        choiceLabel: cauldronAid.label,
      }),
    );
    expect(cauldronHtml).toContain(cauldronPreview.removed[0]!.def.name);
    expect(cauldronHtml).toContain(cauldronPreview.upgraded[0]!.afterDef.name);

    // 4) Split upgrade + add plain copy (藏經閣 risk)
    const library = breadthFixture("trialb_library");
    const libraryDb = dbOf(library);
    const libraryView = describeBreadthEvent(library, libraryDb, "breadth")!;
    const libraryRisk = libraryView.choices.find((c) => c.choice === "risk")!;
    const libraryUid = libraryRisk.selection!.eligibleUids[0]!;
    const libraryPreview = computeBreadthPreview(library, libraryDb, "risk", libraryUid)!;
    expect(libraryPreview.upgraded).toHaveLength(1);
    expect(libraryPreview.added).toHaveLength(1);
    expect(libraryPreview.hpDelta).toBe(-8);
    const libraryHtml = renderToStaticMarkup(
      createElement(TrialBreadthPreviewPanel, {
        preview: libraryPreview,
        db: libraryDb,
        choiceLabel: libraryRisk.label,
      }),
    );
    expect(libraryHtml).toContain("新增複本");
    expect(libraryHtml).toContain("-8");

    // 5) Multi same-name upgrades (蝕月祭壇 risk)
    const altar = breadthFixture("trialb_eclipse_altar");
    const altarDb = dbOf(altar);
    const altarView = describeBreadthEvent(altar, altarDb, "breadth")!;
    const altarRisk = altarView.choices.find((c) => c.choice === "risk")!;
    const strikeUid = altar.deck.find((c) => c.defId === "tr_strike")!.uid;
    const altarPreview = computeBreadthPreview(altar, altarDb, "risk", strikeUid)!;
    expect(altarPreview.upgraded.length).toBeGreaterThan(1);
    expect(altarPreview.groupedUpgrades[0]!.count).toBe(altarPreview.upgraded.length);
    const altarHtml = renderToStaticMarkup(
      createElement(TrialBreadthPreviewPanel, {
        preview: altarPreview,
        db: altarDb,
        choiceLabel: altarRisk.label,
      }),
    );
    expect(altarHtml).toContain(`×${altarPreview.upgraded.length}`);
    expect(altarHtml).toContain("-12");
  });

  it("formats raw relic/potion ids in route outcome notes and renders disabled choices in TrialEventScene", () => {
    const root = createTrial(
      GAME_DB,
      5,
      "blade",
      "expedition",
      0,
      "v2",
      "v2",
      "epic",
      "v3",
      "v5",
      "choice",
      "variety",
      "variety",
      "expanded",
      "breadth",
    );
    const db = dbOf(root);
    const sampleRelic: TrialRelic = "sword";
    expect(formatEventOutcomeNote(`獻上 劍招，請得法寶「${sampleRelic}」`, db)).toBe(
      `獻上 劍招，請得法寶「${TRIAL_RELIC[sampleRelic].name}」`,
    );
    expect(formatEventOutcomeNote("得到藥品 tr_potion_herb", db)).toBe("得到藥品「止血草」");

    const shrine = breadthFixture("trialb_shrine");
    const fullPotions: TrialState = {
      ...shrine,
      potions: ["tr_potion_herb", "tr_potion_herb", "tr_potion_herb"],
    };
    const view = describeBreadthEvent(fullPotions, dbOf(fullPotions), "breadth")!;
    expect(view.choices.find((c) => c.choice === "risk")?.disabled).toBe(true);
    const sceneHtml = renderToStaticMarkup(
      createElement(TrialEventScene, {
        event: view,
        art: `/assets/trial-v1/events/${view.id}.webp`,
        onChoice: () => {},
      }),
    );
    expect(sceneHtml).toContain("/assets/trial-v1/events/trialb_shrine.webp");
    expect(sceneHtml).toContain('data-event-choice="risk"');
    expect(sceneHtml).toContain("藥品欄已滿");
  });
});
