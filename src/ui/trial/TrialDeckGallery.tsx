import { useEffect, useMemo, useRef, useState } from "react";
import { cardDef } from "../../core/cards";
import type { CardDef, CardInstance, ContentDb, Rarity } from "../../core/types";
import { TrialCard } from "./TrialBattle";
import { describeTrialCard } from "./trialCardText";
import "./trial-deck-gallery.css";

export type TrialDeckGalleryMode = "deck" | "draw" | "discard";
export type TrialDeckSortKey = "rarity" | "type" | "cost" | "name";
type SortDirection = "asc" | "desc";

export interface TrialDeckGalleryProps {
  cards: readonly CardInstance[];
  db: ContentDb;
  mode?: TrialDeckGalleryMode;
  onClose?: () => void;
}

interface GroupedDeckEntry {
  key: string;
  defId: string;
  upgraded: boolean;
  count: number;
  baseDef: CardDef;
  actualDef: CardDef;
}

const MODE_LABEL: Record<TrialDeckGalleryMode, string> = {
  deck: "目前牌組",
  draw: "抽牌堆",
  discard: "棄牌堆",
};

const SORT_OPTIONS: readonly { key: TrialDeckSortKey; label: string }[] = [
  { key: "rarity", label: "稀有度" },
  { key: "type", label: "類型" },
  { key: "cost", label: "真氣" },
  { key: "name", label: "名稱" },
];

const RARITY_RANK: Record<Rarity, number> = {
  starter: 0,
  common: 1,
  uncommon: 2,
  rare: 3,
  special: 4,
};

const RARITY_LABEL: Record<Rarity, string> = {
  starter: "初始",
  common: "普通",
  uncommon: "罕見",
  rare: "稀有",
  special: "特殊",
};

type VisualCardCategory =
  | "attack"
  | "spell"
  | "guard"
  | "skill"
  | "power"
  | "item"
  | "combo"
  | "status";

const CATEGORY_RANK: Record<VisualCardCategory, number> = {
  attack: 0,
  spell: 1,
  guard: 2,
  skill: 3,
  power: 4,
  item: 5,
  combo: 6,
  status: 7,
};

const CATEGORY_LABEL: Record<VisualCardCategory, string> = {
  attack: "攻擊",
  spell: "符術",
  guard: "防禦",
  skill: "身法",
  power: "心法",
  item: "道具",
  combo: "合擊",
  status: "狀態",
};

function visualCategory(def: CardDef): VisualCardCategory {
  if (def.unplayable) return "status";
  if (def.type === "skill" && def.effects.some((e) => e.kind === "block")) {
    return "guard";
  }
  return def.type;
}

function groupCards(
  cards: readonly CardInstance[],
  db: ContentDb,
): GroupedDeckEntry[] {
  const map = new Map<string, GroupedDeckEntry>();
  for (const card of cards) {
    const baseDef = db.cards[card.defId];
    if (!baseDef) continue;
    const upgraded = Boolean(card.upgraded);
    const key = `${card.defId}:${upgraded ? "plus" : "base"}`;
    const existing = map.get(key);
    if (existing) {
      existing.count += 1;
    } else {
      map.set(key, {
        key,
        defId: card.defId,
        upgraded,
        count: 1,
        baseDef,
        actualDef: cardDef(db, card.defId, upgraded),
      });
    }
  }
  return [...map.values()];
}

function compareEntries(
  a: GroupedDeckEntry,
  b: GroupedDeckEntry,
  sortKey: TrialDeckSortKey,
  direction: SortDirection,
): number {
  const defA = a.actualDef;
  const defB = b.actualDef;
  let primary = 0;

  switch (sortKey) {
    case "rarity":
      primary = RARITY_RANK[defA.rarity] - RARITY_RANK[defB.rarity];
      break;
    case "type":
      primary =
        CATEGORY_RANK[visualCategory(defA)] - CATEGORY_RANK[visualCategory(defB)];
      break;
    case "cost": {
      const costA = defA.unplayable ? 99 : defA.cost;
      const costB = defB.unplayable ? 99 : defB.cost;
      primary = costA - costB;
      break;
    }
    case "name":
      primary = defA.name.localeCompare(defB.name, "zh-Hant");
      break;
  }

  if (primary !== 0) {
    return direction === "asc" ? primary : -primary;
  }

  // Deterministic tie-breaker so draw pile order is never exposed.
  return (
    defA.name.localeCompare(defB.name, "zh-Hant") ||
    a.defId.localeCompare(b.defId) ||
    Number(a.upgraded) - Number(b.upgraded)
  );
}

/**
 * Isolated original-style card collection / deck gallery inspired by Slay the Spire:
 * top sort & upgrade-preview bar, 4-5 column illustrated TrialCard grid with ×N copy
 * badges, full scroll, and a non-destructive focused card detail preview.
 */
export function TrialDeckGallery({
  cards,
  db,
  mode = "deck",
  onClose,
}: TrialDeckGalleryProps) {
  const [sortKey, setSortKey] = useState<TrialDeckSortKey>("rarity");
  const [sortDir, setSortDir] = useState<SortDirection>("asc");
  const [previewUpgrade, setPreviewUpgrade] = useState(false);
  const [focusedKey, setFocusedKey] = useState<string | null>(null);
  const [detailPreview, setDetailPreview] = useState(false);
  const detailCloseRef = useRef<HTMLButtonElement>(null);

  const grouped = useMemo(() => groupCards(cards, db), [cards, db]);
  const sorted = useMemo(
    () =>
      [...grouped].sort((a, b) => compareEntries(a, b, sortKey, sortDir)),
    [grouped, sortKey, sortDir],
  );

  const focusedEntry = useMemo(
    () => (focusedKey ? grouped.find((item) => item.key === focusedKey) ?? null : null),
    [grouped, focusedKey],
  );

  useEffect(() => {
    if (!focusedEntry) return;
    detailCloseRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        setFocusedKey(null);
      }
    };
    window.addEventListener("keydown", handleKeyDown, { capture: true });
    return () => {
      window.removeEventListener("keydown", handleKeyDown, { capture: true });
    };
  }, [focusedEntry]);

  const handleSortClick = (nextKey: TrialDeckSortKey) => {
    if (sortKey === nextKey) {
      setSortDir((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(nextKey);
      setSortDir("asc");
    }
  };

  const openDetail = (entry: GroupedDeckEntry) => {
    setFocusedKey(entry.key);
    setDetailPreview(previewUpgrade && !entry.upgraded && Boolean(entry.baseDef.upgrade));
  };

  const detailCanUpgrade = Boolean(
    focusedEntry && !focusedEntry.upgraded && focusedEntry.baseDef.upgrade,
  );
  const detailShowingUpgrade = Boolean(
    focusedEntry && (focusedEntry.upgraded || (detailCanUpgrade && detailPreview)),
  );
  const detailDef = focusedEntry
    ? detailCanUpgrade && detailPreview
      ? cardDef(db, focusedEntry.defId, true)
      : focusedEntry.actualDef
    : null;

  const subnoteParts: string[] = [];
  if (mode === "draw") subnoteParts.push("依排序顯示，非抽牌順序");
  if (previewUpgrade) subnoteParts.push("精修預覽僅供檢視，不會變更目前牌組");

  return (
    <section
      className="trial-deck-gallery"
      aria-label={MODE_LABEL[mode]}
      data-gallery-mode={mode}
      data-upgrade-preview={previewUpgrade || undefined}
    >
      <header className="trial-dg-bar">
        <div className="trial-dg-heading">
          <h2 className="trial-dg-title">{MODE_LABEL[mode]}</h2>
          <span className="trial-dg-total" aria-label={`共 ${cards.length} 張牌`}>
            {cards.length} 張
          </span>
        </div>

        <div className="trial-dg-sorts" role="group" aria-label="排序方式">
          {SORT_OPTIONS.map((opt) => {
            const active = sortKey === opt.key;
            const arrow = active ? (sortDir === "asc" ? "▲" : "▼") : "▾";
            const dirLabel = active
              ? sortDir === "asc"
                ? "目前由低到高，點擊改為由高到低"
                : "目前由高到低，點擊改為由低到高"
              : "點擊依此排序";
            return (
              <button
                key={opt.key}
                type="button"
                className="trial-dg-sort-btn"
                data-sort-key={opt.key}
                data-sort-dir={active ? sortDir : undefined}
                aria-pressed={active}
                aria-label={`${opt.label}排序，${dirLabel}`}
                onClick={() => handleSortClick(opt.key)}
              >
                <span>{opt.label}</span>
                <span className="trial-dg-arrow" aria-hidden="true">
                  {arrow}
                </span>
              </button>
            );
          })}
        </div>

        <div className="trial-dg-actions">
          <button
            type="button"
            role="switch"
            aria-checked={previewUpgrade}
            className="trial-dg-upgrade-toggle"
            onClick={() => setPreviewUpgrade((prev) => !prev)}
          >
            <span className="trial-dg-check" aria-hidden="true">
              {previewUpgrade ? "✓" : ""}
            </span>
            <span>精修預覽</span>
          </button>

          {onClose ? (
            <button
              type="button"
              className="trial-dg-close-btn"
              aria-label="關閉"
              onClick={onClose}
            >
              返回
            </button>
          ) : null}
        </div>
      </header>

      {subnoteParts.length > 0 ? (
        <p className="trial-dg-subnote" role="status">
          {subnoteParts.join("・")}
        </p>
      ) : null}

      <div className="trial-dg-scroll" tabIndex={0} aria-label="卡牌列表">
        {sorted.length === 0 ? (
          <p className="trial-dg-empty">目前沒有卡牌。</p>
        ) : (
          <div className="trial-dg-grid" role="list">
            {sorted.map((entry) => {
              const canUpgrade = !entry.upgraded && Boolean(entry.baseDef.upgrade);
              const showingPreview = previewUpgrade && canUpgrade;
              const shownDef = showingPreview
                ? cardDef(db, entry.defId, true)
                : entry.actualDef;
              const selected = focusedKey === entry.key;

              return (
                <div
                  key={entry.key}
                  role="listitem"
                  className="trial-dg-tile"
                  data-card-id={entry.defId}
                  data-card-count={entry.count}
                  data-card-upgraded={entry.upgraded || undefined}
                  data-upgrade-preview={showingPreview || undefined}
                >
                  <TrialCard
                    def={shownDef}
                    db={db}
                    selected={selected}
                    onClick={() => openDetail(entry)}
                  />
                  {shownDef.unplayable ? (
                    <button
                      type="button"
                      className="trial-dg-unplayable-hit"
                      aria-label={`檢視 ${shownDef.name}（共 ${entry.count} 張）`}
                      onClick={() => openDetail(entry)}
                    />
                  ) : null}
                  {entry.count > 1 ? (
                    <span
                      className="trial-dg-count"
                      aria-label={`共 ${entry.count} 張`}
                    >
                      ×{entry.count}
                    </span>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {focusedEntry && detailDef ? (
        <div
          className="trial-dg-detail-backdrop"
          onClick={(event) => {
            event.stopPropagation();
            setFocusedKey(null);
          }}
        >
          <div
            className="trial-dg-detail"
            role="region"
            aria-label={`卡牌詳情：${detailDef.name}`}
            onClick={(event) => event.stopPropagation()}
          >
            <div className="trial-dg-detail-card">
              <TrialCard def={detailDef} db={db} disabled onClick={() => {}} />
            </div>

            <div className="trial-dg-detail-body">
              <div className="trial-dg-detail-head">
                <div className="trial-dg-detail-title-wrap">
                  <h3 className="trial-dg-detail-name">{detailDef.name}</h3>
                  <span className="trial-dg-detail-copies">
                    持有 {focusedEntry.count} 張
                  </span>
                </div>
                <button
                  ref={detailCloseRef}
                  type="button"
                  className="trial-dg-detail-close"
                  aria-label="關閉卡牌預覽"
                  onClick={(event) => {
                    event.stopPropagation();
                    setFocusedKey(null);
                  }}
                >
                  關閉
                </button>
              </div>

              <div className="trial-dg-detail-meta">
                <span>{RARITY_LABEL[detailDef.rarity]}</span>
                <span>{CATEGORY_LABEL[visualCategory(detailDef)]}</span>
                <span>
                  {detailDef.unplayable ? "無法打出" : `${detailDef.cost} 真氣`}
                </span>
                {focusedEntry.upgraded ? (
                  <span className="is-upgraded">已精修</span>
                ) : detailShowingUpgrade ? (
                  <span className="is-preview">精修預覽</span>
                ) : null}
              </div>

              <p className="trial-dg-detail-rules">
                {describeTrialCard(detailDef, db)}
              </p>

              {detailCanUpgrade ? (
                <div className="trial-dg-detail-upgrade-box">
                  <div
                    className="trial-dg-detail-toggle"
                    role="group"
                    aria-label="切換原版與精修預覽"
                  >
                    <button
                      type="button"
                      className="trial-dg-toggle-btn"
                      aria-pressed={!detailPreview}
                      onClick={() => setDetailPreview(false)}
                    >
                      原版
                    </button>
                    <button
                      type="button"
                      className="trial-dg-toggle-btn"
                      aria-pressed={detailPreview}
                      onClick={() => setDetailPreview(true)}
                    >
                      精修後
                    </button>
                  </div>
                  <p className="trial-dg-detail-note">
                    僅供預覽，不會變更目前牌組。
                    {detailPreview && detailDef.cost !== focusedEntry.baseDef.cost
                      ? `真氣 ${focusedEntry.baseDef.cost} → ${detailDef.cost}`
                      : ""}
                  </p>
                </div>
              ) : focusedEntry.upgraded ? (
                <p className="trial-dg-detail-note">此牌已完成精修。</p>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
