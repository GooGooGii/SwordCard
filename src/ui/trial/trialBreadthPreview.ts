import { cardDef } from "../../core/cards";
import { describeEffect } from "../../core/describe";
import type { CardDef, CardInstance, ContentDb, PotionDef } from "../../core/types";
import type { ExpeditionEventChoice, ExpeditionEventResult } from "../../core/trial/expeditionEventKit";
import { previewBreadthEvent, type BreadthPreview } from "../../core/trial/expeditionBreadthEvents";
import { ALL_TRIAL_POTIONS } from "../../core/trial/expeditionPotions";
import { TRIAL_RELIC, type TrialRelic, type TrialState } from "../../core/trial/run";

export interface BreadthCardEntry {
  readonly card: CardInstance;
  readonly def: CardDef;
}

export interface BreadthCardUpgradeDiff {
  readonly before: CardInstance;
  readonly after: CardInstance;
  readonly beforeDef: CardDef;
  readonly afterDef: CardDef;
}

export interface BreadthTransformDiff {
  readonly before: CardInstance;
  readonly after: CardInstance;
  readonly beforeDef: CardDef;
  readonly afterDef: CardDef;
}

export interface BreadthRelicGain {
  readonly id: TrialRelic;
  readonly name: string;
  readonly hint: string;
}

export interface BreadthPotionGain {
  readonly slot: number;
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly def: PotionDef;
}

export interface BreadthGroupedUpgrade {
  readonly defId: string;
  readonly beforeDef: CardDef;
  readonly afterDef: CardDef;
  readonly count: number;
}

export interface BreadthPreviewModel {
  readonly text: string;
  readonly result: ExpeditionEventResult;
  readonly hpBefore: number;
  readonly hpAfter: number;
  readonly hpDelta: number;
  readonly maxHp: number;
  readonly goldBefore: number;
  readonly goldAfter: number;
  readonly goldDelta: number;
  readonly deckBeforeCount: number;
  readonly deckAfterCount: number;
  readonly transformed: readonly BreadthTransformDiff[];
  readonly removed: readonly BreadthCardEntry[];
  readonly added: readonly BreadthCardEntry[];
  readonly upgraded: readonly BreadthCardUpgradeDiff[];
  readonly groupedUpgrades: readonly BreadthGroupedUpgrade[];
  readonly relicsAdded: readonly BreadthRelicGain[];
  readonly potionsAdded: readonly BreadthPotionGain[];
}

function potionDescription(potion: PotionDef, db: ContentDb): string {
  return potion.effects.map((e) => describeEffect(e, db)).join("。") + "。";
}

function resolvePotion(db: ContentDb, id: string): PotionDef | undefined {
  return db.potions?.[id] ?? (ALL_TRIAL_POTIONS as Record<string, PotionDef | undefined>)[id];
}

export function summarizeBreadthPreview(
  state: TrialState,
  db: ContentDb,
  preview: BreadthPreview,
): BreadthPreviewModel {
  const { result } = preview;
  const beforeByUid = new Map(state.deck.map((card, idx) => [card.uid, { card, idx }]));
  const afterByUid = new Map(result.deck.map((card, idx) => [card.uid, { card, idx }]));

  const rawRemoved: { card: CardInstance; idx: number }[] = [];
  const upgraded: BreadthCardUpgradeDiff[] = [];

  for (let idx = 0; idx < state.deck.length; idx++) {
    const before = state.deck[idx]!;
    const afterMatch = afterByUid.get(before.uid);
    if (!afterMatch) {
      rawRemoved.push({ card: before, idx });
    } else if (!before.upgraded && afterMatch.card.upgraded) {
      upgraded.push({
        before,
        after: afterMatch.card,
        beforeDef: cardDef(db, before),
        afterDef: cardDef(db, afterMatch.card),
      });
    }
  }

  const rawAdded: { card: CardInstance; idx: number }[] = [];
  for (let idx = 0; idx < result.deck.length; idx++) {
    const after = result.deck[idx]!;
    if (!beforeByUid.has(after.uid)) {
      rawAdded.push({ card: after, idx });
    }
  }

  // Match in-place transforms when deck length is preserved and a removed card shares the index with a new card.
  const transformed: BreadthTransformDiff[] = [];
  const matchedRemoved = new Set<number>();
  const matchedAdded = new Set<number>();
  if (state.deck.length === result.deck.length) {
    for (const rem of rawRemoved) {
      const add = rawAdded.find((entry) => entry.idx === rem.idx && !matchedAdded.has(entry.card.uid));
      if (add) {
        matchedRemoved.add(rem.card.uid);
        matchedAdded.add(add.card.uid);
        transformed.push({
          before: rem.card,
          after: add.card,
          beforeDef: cardDef(db, rem.card),
          afterDef: cardDef(db, add.card),
        });
      }
    }
  }

  const removed: BreadthCardEntry[] = rawRemoved
    .filter((entry) => !matchedRemoved.has(entry.card.uid))
    .map((entry) => ({ card: entry.card, def: cardDef(db, entry.card) }));

  const added: BreadthCardEntry[] = rawAdded
    .filter((entry) => !matchedAdded.has(entry.card.uid))
    .map((entry) => ({ card: entry.card, def: cardDef(db, entry.card) }));

  const upgradeGroups = new Map<string, { beforeDef: CardDef; afterDef: CardDef; count: number }>();
  for (const item of upgraded) {
    const existing = upgradeGroups.get(item.before.defId);
    if (existing) {
      existing.count += 1;
    } else {
      upgradeGroups.set(item.before.defId, {
        beforeDef: item.beforeDef,
        afterDef: item.afterDef,
        count: 1,
      });
    }
  }
  const groupedUpgrades: BreadthGroupedUpgrade[] = [...upgradeGroups.entries()].map(
    ([defId, group]) => ({ defId, ...group }),
  );

  const beforeRelics = new Set<string>(state.relics);
  const relicsAdded: BreadthRelicGain[] = [];
  for (const rawId of result.relics ?? []) {
    if (!beforeRelics.has(rawId) && Object.prototype.hasOwnProperty.call(TRIAL_RELIC, rawId)) {
      const id = rawId as TrialRelic;
      const meta = TRIAL_RELIC[id];
      relicsAdded.push({ id, name: meta.name, hint: meta.hint });
    }
  }

  const beforePotions = state.potions ?? [];
  const afterPotions = result.potions ?? beforePotions;
  const potionsAdded: BreadthPotionGain[] = [];
  for (let slot = 0; slot < afterPotions.length; slot++) {
    const afterId = afterPotions[slot];
    const beforeId = beforePotions[slot] ?? null;
    if (afterId && afterId !== beforeId) {
      const def = resolvePotion(db, afterId);
      if (def) {
        potionsAdded.push({
          slot,
          id: afterId,
          name: def.name,
          description: potionDescription(def, db),
          def,
        });
      }
    }
  }

  return {
    text: preview.text,
    result,
    hpBefore: state.hp,
    hpAfter: result.hp,
    hpDelta: result.hp - state.hp,
    maxHp: state.maxHp,
    goldBefore: state.gold,
    goldAfter: result.gold,
    goldDelta: result.gold - state.gold,
    deckBeforeCount: state.deck.length,
    deckAfterCount: result.deck.length,
    transformed,
    removed,
    added,
    upgraded,
    groupedUpgrades,
    relicsAdded,
    potionsAdded,
  };
}

/** Pure wrapper around core previewBreadthEvent: returns structured UI diff without mutating state. */
export function computeBreadthPreview(
  state: TrialState,
  db: ContentDb,
  choice: ExpeditionEventChoice,
  uid: number | undefined,
): BreadthPreviewModel | null {
  const preview = previewBreadthEvent(state, db, choice, uid, state.expedition?.eventBreadthSet);
  if (!preview) return null;
  return summarizeBreadthPreview(state, db, preview);
}
