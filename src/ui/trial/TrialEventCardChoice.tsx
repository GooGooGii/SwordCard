import { useEffect, useRef, useState } from "react";
import type { CardInstance, ContentDb } from "../../core/types";
import type { ExpeditionEventChoiceView } from "../../core/trial/expeditionEventKit";
import { cardDef } from "../../core/cards";
import { TrialCard } from "./TrialBattle";
import { TrialRelicArt } from "./TrialRelicArt";
import { TrialPotionArt } from "./TrialPotionBelt";
import type { BreadthPreviewModel } from "./trialBreadthPreview";
import "./trial-event-card-choice.css";

const LABEL = { upgrade: "精修", transform: "轉化", copy: "拓印", remove: "移除" };

export interface TrialBreadthPreviewPanelProps {
  preview: BreadthPreviewModel;
  db: ContentDb;
  choiceLabel: string;
  pickedCard?: CardInstance;
  onRepick?: () => void;
}

export function TrialBreadthPreviewPanel({
  preview,
  db,
  choiceLabel,
  pickedCard,
  onRepick,
}: TrialBreadthPreviewPanelProps) {
  const visualCardCount =
    preview.transformed.length * 2 +
    preview.removed.length +
    preview.groupedUpgrades.length +
    preview.added.length;
  const denseVisual =
    preview.removed.length > 0 && preview.groupedUpgrades.length >= 2;

  return (
    <div className="trial-event-card-preview-content trial-breadth-preview-content">
      <div
        className="trial-event-card-preview-faces trial-breadth-visual"
        data-dense-cards={denseVisual || visualCardCount >= 3 || undefined}
      >
        {preview.transformed.length > 0 ? (
          preview.transformed.map((pair) => (
            <div className="trial-breadth-pair" key={`${pair.before.uid}-${pair.after.uid}`}>
              <div className="trial-breadth-card-slot">
                <TrialCard def={pair.beforeDef} db={db} disabled onClick={() => {}} />
                <small>移除原牌</small>
              </div>
              <span className="trial-event-arrow" aria-hidden="true">→</span>
              <div className="trial-breadth-card-slot">
                <TrialCard def={pair.afterDef} db={db} disabled onClick={() => {}} />
                <small>換得新牌</small>
              </div>
            </div>
          ))
        ) : preview.removed.length > 0 && preview.groupedUpgrades.length > 0 ? (
          <div className="trial-breadth-pair">
            {preview.removed.map((entry) => (
              <div className="trial-breadth-card-slot" key={entry.card.uid}>
                <TrialCard def={entry.def} db={db} disabled onClick={() => {}} />
                <small>移除</small>
              </div>
            ))}
            <span className="trial-event-arrow" aria-hidden="true">→</span>
            {preview.groupedUpgrades.map((group) => (
              <div className="trial-breadth-card-slot" key={group.defId}>
                <TrialCard def={group.afterDef} db={db} disabled onClick={() => {}} />
                <small>{group.count > 1 ? `精修後 ×${group.count}` : "精修後"}</small>
              </div>
            ))}
          </div>
        ) : preview.removed.length > 0 && preview.relicsAdded.length > 0 ? (
          <div className="trial-breadth-pair">
            {preview.removed.map((entry) => (
              <div className="trial-breadth-card-slot" key={entry.card.uid}>
                <TrialCard def={entry.def} db={db} disabled onClick={() => {}} />
                <small>獻出移除</small>
              </div>
            ))}
            <span className="trial-event-arrow" aria-hidden="true">→</span>
            {preview.relicsAdded.map((relic) => (
              <div className="trial-breadth-item-card" key={relic.id} data-item-kind="relic">
                <TrialRelicArt id={relic.id} />
                <strong>{relic.name}</strong>
                <p>{relic.hint}</p>
                <small>獲得法寶</small>
              </div>
            ))}
          </div>
        ) : preview.removed.length > 0 ? (
          preview.removed.map((entry) => (
            <div className="trial-breadth-card-slot" key={entry.card.uid}>
              <TrialCard def={entry.def} db={db} disabled onClick={() => {}} />
              <small>移除</small>
            </div>
          ))
        ) : preview.groupedUpgrades.length > 0 && preview.added.length > 0 ? (
          <div className="trial-breadth-pair">
            {preview.groupedUpgrades.map((group) => (
              <div className="trial-breadth-card-slot" key={group.defId}>
                <TrialCard def={group.afterDef} db={db} disabled onClick={() => {}} />
                <small>{group.count > 1 ? `精修 ×${group.count}` : "精修原牌"}</small>
              </div>
            ))}
            <span className="trial-event-arrow" aria-hidden="true">＋</span>
            {preview.added.map((entry) => (
              <div className="trial-breadth-card-slot" key={entry.card.uid}>
                <TrialCard def={entry.def} db={db} disabled onClick={() => {}} />
                <small>新增複本</small>
              </div>
            ))}
          </div>
        ) : preview.groupedUpgrades.length === 1 ? (
          (() => {
            const group = preview.groupedUpgrades[0]!;
            return (
              <div className="trial-breadth-pair">
                <div className="trial-breadth-card-slot">
                  <TrialCard def={group.beforeDef} db={db} disabled onClick={() => {}} />
                  <small>精修前</small>
                </div>
                <span className="trial-event-arrow" aria-hidden="true">→</span>
                <div className="trial-breadth-card-slot">
                  <TrialCard def={group.afterDef} db={db} disabled onClick={() => {}} />
                  <small>{group.count > 1 ? `精修後 ×${group.count}` : "精修後"}</small>
                </div>
              </div>
            );
          })()
        ) : preview.groupedUpgrades.length > 1 ? (
          preview.groupedUpgrades.map((group) => (
            <div className="trial-breadth-card-slot" key={group.defId}>
              <TrialCard def={group.afterDef} db={db} disabled onClick={() => {}} />
              <small>{group.count > 1 ? `精修後 ×${group.count}` : "精修後"}</small>
            </div>
          ))
        ) : preview.added.length > 0 ? (
          <div className="trial-breadth-pair">
            {pickedCard ? (
              <>
                <div className="trial-breadth-card-slot">
                  <TrialCard def={cardDef(db, pickedCard)} db={db} disabled onClick={() => {}} />
                  <small>保留原牌</small>
                </div>
                <span className="trial-event-arrow" aria-hidden="true">＋</span>
              </>
            ) : null}
            {preview.added.map((entry) => (
              <div className="trial-breadth-card-slot" key={entry.card.uid}>
                <TrialCard def={entry.def} db={db} disabled onClick={() => {}} />
                <small>{pickedCard ? "新增複本" : "加入新牌"}</small>
              </div>
            ))}
          </div>
        ) : preview.potionsAdded.length > 0 ? (
          preview.potionsAdded.map((potion) => (
            <div className="trial-breadth-item-card" key={`${potion.slot}-${potion.id}`} data-item-kind="potion">
              <TrialPotionArt id={potion.id} />
              <strong>{potion.name}</strong>
              <p>{potion.description}</p>
              <small>獲得藥品</small>
            </div>
          ))
        ) : preview.relicsAdded.length > 0 ? (
          preview.relicsAdded.map((relic) => (
            <div className="trial-breadth-item-card" key={relic.id} data-item-kind="relic">
              <TrialRelicArt id={relic.id} />
              <strong>{relic.name}</strong>
              <p>{relic.hint}</p>
              <small>獲得法寶</small>
            </div>
          ))
        ) : null}
      </div>

      <div className="trial-event-card-explain trial-breadth-summary">
        <strong>{choiceLabel}</strong>
        {preview.hpDelta !== 0 ||
        preview.goldDelta !== 0 ||
        preview.deckAfterCount !== preview.deckBeforeCount ? (
          <div className="trial-breadth-deltas" aria-label="資源變化">
            {preview.hpDelta !== 0 ? (
              <span
                className={
                  preview.hpDelta < 0 ? "trial-breadth-delta neg" : "trial-breadth-delta pos"
                }
              >
                生命 {preview.hpBefore} → {preview.hpAfter}（
                {preview.hpDelta > 0 ? `+${preview.hpDelta}` : preview.hpDelta}）
              </span>
            ) : null}
            {preview.goldDelta !== 0 ? (
              <span
                className={
                  preview.goldDelta < 0 ? "trial-breadth-delta neg" : "trial-breadth-delta pos"
                }
              >
                銅錢 {preview.goldBefore} → {preview.goldAfter}（
                {preview.goldDelta > 0 ? `+${preview.goldDelta}` : preview.goldDelta} 文）
              </span>
            ) : null}
            {preview.deckAfterCount !== preview.deckBeforeCount ? (
              <span className="trial-breadth-delta">
                牌組 {preview.deckBeforeCount} → {preview.deckAfterCount} 張
              </span>
            ) : null}
          </div>
        ) : null}

        <ul className="trial-breadth-changes" aria-label="確切結果明細">
          {preview.transformed.map((pair) => (
            <li key={`tr-${pair.before.uid}`}>
              <b>轉化</b>：移除「{pair.beforeDef.name}」，加入「{pair.afterDef.name}」
            </li>
          ))}
          {preview.removed.map((entry) => (
            <li key={`rm-${entry.card.uid}`}>
              <b>移除</b>：{entry.def.name}
            </li>
          ))}
          {preview.groupedUpgrades.map((group) => (
            <li key={`up-${group.defId}`}>
              <b>精修{group.count > 1 ? ` ${group.count} 張` : ""}</b>：{group.beforeDef.name} →{" "}
              {group.afterDef.name}
              {group.count > 1 ? `（共 ${group.count} 張同名牌）` : ""}
            </li>
          ))}
          {preview.added.map((entry) => (
            <li key={`add-${entry.card.uid}`}>
              <b>加入</b>：{entry.def.name}
              {entry.card.upgraded ? "（含精修）" : ""}
            </li>
          ))}
          {preview.relicsAdded.map((relic) => (
            <li key={`rel-${relic.id}`}>
              <b>獲得法寶</b>：{relic.name}（{relic.hint}）
            </li>
          ))}
          {preview.potionsAdded.map((potion) => (
            <li key={`pot-${potion.slot}-${potion.id}`}>
              <b>獲得藥品</b>：{potion.name}（{potion.description}）
            </li>
          ))}
        </ul>

        {onRepick ? (
          <button type="button" className="trial-btn" onClick={onRepick}>
            重選牌
          </button>
        ) : null}
      </div>
    </div>
  );
}

export interface TrialEventCardChoiceProps {
  choice: ExpeditionEventChoiceView;
  deck: readonly CardInstance[];
  db: ContentDb;
  onCancel: () => void;
  onConfirm: (uid?: number) => void;
  /** Provided for 1.41 breadth events so exact pure previewBreadthEvent renders before confirmation. */
  previewBreadth?: (uid?: number) => BreadthPreviewModel | null;
}

export function TrialEventCardChoice({
  choice,
  deck,
  db,
  onCancel,
  onConfirm,
  previewBreadth,
}: TrialEventCardChoiceProps) {
  const [selected, setSelected] = useState<number | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const committed = useRef(false);
  const sel = choice.selection;
  const isBreadth = Boolean(previewBreadth);
  const options = sel ? deck.filter((c) => sel.eligibleUids.includes(c.uid)) : [];
  const picked = options.find((c) => c.uid === selected);
  const def = picked ? cardDef(db, picked) : undefined;
  const after =
    !isBreadth && def && sel?.operation === "upgrade" ? cardDef(db, def.id, true) : undefined;

  let breadthPreview: BreadthPreviewModel | null = null;
  let breadthError: string | null = null;
  if (previewBreadth && (!sel || picked)) {
    try {
      breadthPreview = previewBreadth(sel ? picked?.uid : undefined);
      if (!breadthPreview) breadthError = "無法預覽此奇遇結果";
    } catch (err) {
      breadthError = err instanceof Error ? err.message : "無法預覽此奇遇結果";
    }
  }

  const reset = () => {
    const uid = selected;
    setSelected(null);
    requestAnimationFrame(() =>
      ref.current?.querySelector<HTMLElement>(`[data-uid="${uid}"] button`)?.focus(),
    );
  };

  useEffect(() => {
    const prior = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    ref.current?.focus();
    return () => prior?.focus();
  }, []);

  useEffect(() => {
    const handle = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        if (sel && selected !== null) reset();
        else onCancel();
      }
      if (e.key === "Tab" && ref.current) {
        const list = [
          ...ref.current.querySelectorAll<HTMLElement>("button:not(:disabled)"),
        ].filter((el) => el.getBoundingClientRect().width > 0 && !el.closest("[inert]"));
        if (!list.length) return;
        const first = list[0]!;
        const last = list.at(-1)!;
        if (e.shiftKey && (document.activeElement === first || document.activeElement === ref.current)) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", handle, true);
    return () => document.removeEventListener("keydown", handle, true);
  }, [onCancel, sel, selected]);

  if (!sel && !isBreadth) return null;

  const verb = sel ? LABEL[sel.operation] : "";
  const canConfirm = sel
    ? Boolean(picked) && (!isBreadth || Boolean(breadthPreview))
    : Boolean(breadthPreview);

  const commitConfirm = () => {
    if (!canConfirm || committed.current) return;
    committed.current = true;
    onConfirm(sel ? picked!.uid : undefined);
  };

  if (!sel && isBreadth) {
    return (
      <div
        className="trial-event-card-pick"
        role="presentation"
        onClick={(e) => {
          if (e.target === e.currentTarget) onCancel();
        }}
      >
        <div
          className="trial-event-card-dialog trial-event-card-dialog--confirm"
          role="dialog"
          aria-modal="true"
          aria-label="確認奇遇結果"
          tabIndex={-1}
          ref={ref}
        >
          <header>
            <h2>確認奇遇結果</h2>
            <p>{choice.label}・確認才結算</p>
          </header>
          <div className="trial-event-card-body trial-event-card-body--confirm">
            <aside className="trial-event-card-preview trial-event-card-preview--breadth trial-event-card-preview--inline" aria-label="確認預覽">
              {breadthPreview ? (
                <TrialBreadthPreviewPanel
                  preview={breadthPreview}
                  db={db}
                  choiceLabel={choice.label}
                />
              ) : (
                <p role="alert">{breadthError ?? "無法預覽此奇遇結果"}</p>
              )}
            </aside>
          </div>
          <footer>
            <span role="status">確認前不會改變狀態</span>
            <button type="button" className="trial-btn" onClick={onCancel}>
              取消
            </button>
            <button
              type="button"
              className="trial-btn primary"
              disabled={!canConfirm}
              onClick={commitConfirm}
            >
              確認
            </button>
          </footer>
        </div>
      </div>
    );
  }

  return (
    <div
      className="trial-event-card-pick"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div
        className="trial-event-card-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={`選擇要${verb}的牌`}
        tabIndex={-1}
        ref={ref}
      >
        <header>
          <h2>選擇要{verb}的一張牌</h2>
          <p>{choice.label}・確認才結算</p>
        </header>
        <div className="trial-event-card-body">
          <div
            className="trial-event-card-grid"
            aria-label="可選的牌組"
            role="group"
            inert={!!picked}
            style={picked ? { visibility: "hidden" } : undefined}
          >
            {options.map((c) => (
              <div key={c.uid} className="trial-event-card-option" data-uid={c.uid}>
                <TrialCard
                  def={cardDef(db, c)}
                  db={db}
                  selected={c.uid === selected}
                  onClick={() => setSelected(c.uid)}
                />
              </div>
            ))}
          </div>
          {picked && isBreadth ? (
            <aside
              className="trial-event-card-preview trial-event-card-preview--breadth"
              aria-label="確認預覽"
            >
              {breadthPreview ? (
                <TrialBreadthPreviewPanel
                  preview={breadthPreview}
                  db={db}
                  choiceLabel={choice.label}
                  pickedCard={picked}
                  onRepick={reset}
                />
              ) : (
                <div className="trial-event-card-explain">
                  <p role="alert">{breadthError ?? "無法預覽此奇遇結果"}</p>
                  <button type="button" className="trial-btn" onClick={reset}>
                    重選牌
                  </button>
                </div>
              )}
            </aside>
          ) : def && sel ? (
            <aside className="trial-event-card-preview" aria-label="確認預覽">
              <div className="trial-event-card-preview-content">
                <div className="trial-event-card-preview-faces">
                  <div>
                    <TrialCard def={def} db={db} disabled onClick={() => {}} />
                    <small>
                      {sel.operation === "copy"
                        ? "原牌"
                        : sel.operation === "upgrade"
                          ? "精修前"
                          : "選中"}
                    </small>
                  </div>
                  {after ? (
                    <>
                      <span className="trial-event-arrow">→</span>
                      <div>
                        <TrialCard def={after} db={db} disabled onClick={() => {}} />
                        <small>精修後</small>
                      </div>
                    </>
                  ) : sel.operation === "transform" ? (
                    <>
                      <span className="trial-event-arrow">→</span>
                      <div>
                        <div className="trial-event-mystery">？</div>
                        <small>確認後揭曉</small>
                      </div>
                    </>
                  ) : null}
                </div>
                <div className="trial-event-card-explain">
                  <strong>
                    {verb}：{def.name}
                  </strong>
                  <p>
                    {sel.operation === "transform"
                      ? "新牌將在確認後揭曉；取消不改變結果。"
                      : sel.operation === "copy"
                        ? "保留原牌，新增相同牌（含精修）。"
                        : sel.operation === "remove"
                          ? "永久移除此牌。"
                          : "保留牌的唯一身份與位置。"}
                  </p>
                  <p>{choice.label}</p>
                  <button type="button" className="trial-btn" onClick={reset}>
                    重選牌
                  </button>
                </div>
              </div>
            </aside>
          ) : null}
        </div>
        <footer>
          <span role="status">{options.length} 張可選</span>
          <button type="button" className="trial-btn" onClick={onCancel}>
            取消
          </button>
          <button
            type="button"
            className="trial-btn primary"
            disabled={!canConfirm}
            onClick={commitConfirm}
          >
            確認{verb}
          </button>
        </footer>
      </div>
    </div>
  );
}
