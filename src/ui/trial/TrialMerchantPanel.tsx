import type { CSSProperties } from "react";
import type { ContentDb } from "../../core/types";
import {
  TRIAL_POTIONS,
  TRIAL_RELIC,
  type TrialPotionId,
} from "../../core/trial/run";
import type { SupplyRelic } from "../../core/trial/expeditionSupplyShop";
import { TrialCard } from "./TrialBattle";
import { TrialIcon } from "./TrialIcon";
import { TrialPotionArt } from "./TrialPotionBelt";
import { TrialRelicArt } from "./TrialRelicArt";
import "./trial-merchant-panel.css";

export interface TrialMerchantCardOffer {
  id: string;
  price: number;
  sold: boolean;
}

export interface TrialMerchantRelicOffer {
  id: SupplyRelic;
  price: number;
  sold: boolean;
}

export interface TrialMerchantPotionOffer {
  id: TrialPotionId;
  price: number;
  sold: boolean;
}

export interface TrialMerchantPanelProps {
  db: ContentDb;
  gold: number;
  cards: readonly TrialMerchantCardOffer[];
  relics: readonly TrialMerchantRelicOffer[];
  potions: readonly TrialMerchantPotionOffer[];
  removePrice: number;
  removeDisabled: boolean;
  removed: boolean;
  onCard: (id: string) => void;
  onRelic: (id: SupplyRelic) => void;
  onPotion: (id: TrialPotionId) => void;
  onRemove: () => void;
  onLeave: () => void;
}

function MerchantPriceTag({
  price,
  gold,
  sold,
  soldText = "售罄",
  className = "",
}: {
  price: number;
  gold: number;
  sold: boolean;
  soldText?: string;
  className?: string;
}) {
  const short = !sold && gold < price;
  const deficit = Math.max(0, price - gold);
  return (
    <span
      className={`trial-mp-price${className ? ` ${className}` : ""}`}
      data-sold={sold}
      data-short={short}
    >
      {sold ? (
        <span className="trial-mp-sold-label">{soldText}</span>
      ) : (
        <>
          <span className="trial-mp-coin" aria-hidden="true" />
          <span className="trial-mp-amount">{price}</span>
          <span className="trial-mp-unit">文</span>
          {short ? (
            <span className="trial-mp-deficit">差{deficit}</span>
          ) : null}
        </>
      )}
    </span>
  );
}

/**
 * Isolated original-style merchant panel:
 * warm dark-green woven mat with a 5-card top row, stacked relic and potion
 * shelves beneath, card removal service tile at the lower right, and a leave
 * banner anchored at the far left. Purely presentational — emits item clicks
 * for parent-owned inspection and confirmation.
 */
export function TrialMerchantPanel({
  db,
  gold,
  cards,
  relics,
  potions,
  removePrice,
  removeDisabled,
  removed,
  onCard,
  onRelic,
  onPotion,
  onRemove,
  onLeave,
}: TrialMerchantPanelProps) {
  const visibleCards = cards.flatMap((item, index) => {
    const def = db.cards[item.id];
    return def ? [{ item, def, key: `${item.id}-${index}` }] : [];
  });

  const cardCols = Math.min(Math.max(visibleCards.length, 1), 5);
  const shelfCols = Math.min(Math.max(relics.length, potions.length, 1), 3);
  const removeShort = !removed && gold < removePrice;
  const removeDeficit = Math.max(0, removePrice - gold);
  const removeButtonDisabled = removed || removeDisabled;

  const matStyle = {
    "--mp-card-cols": cardCols,
    "--mp-shelf-cols": shelfCols,
  } as CSSProperties;

  const removeAriaLabel = removed
    ? "刪牌服務，已使用"
    : removeShort
      ? `刪牌服務，${removePrice} 文，差 ${removeDeficit} 文`
      : removeButtonDisabled
        ? `刪牌服務，${removePrice} 文，無法使用`
        : `刪牌服務，${removePrice} 文`;

  return (
    <section
      className="trial-merchant-panel"
      aria-label="山道行商"
      data-gold={gold}
    >
      <div className="trial-mp-mat" style={matStyle}>
        {visibleCards.length > 0 ? (
          <div
            className="trial-mp-cards"
            role="region"
            aria-label="行商卡牌"
          >
            {visibleCards.map(({ item, def, key }) => {
              const short = !item.sold && gold < item.price;
              const deficit = Math.max(0, item.price - gold);
              const statusText = item.sold
                ? "已售出"
                : short
                  ? `${item.price} 文，差 ${deficit} 文`
                  : `${item.price} 文`;

              return (
                <article
                  key={key}
                  className="trial-mp-card-slot"
                  data-card-id={item.id}
                  data-sold={item.sold}
                  data-short={short}
                  aria-label={`${def.name} · ${statusText}`}
                >
                  <div className="trial-mp-card-frame">
                    <TrialCard
                      def={def}
                      db={db}
                      disabled={item.sold}
                      onClick={() => {
                        if (!item.sold) onCard(item.id);
                      }}
                    />
                  </div>
                  <MerchantPriceTag
                    price={item.price}
                    gold={gold}
                    sold={item.sold}
                  />
                </article>
              );
            })}
          </div>
        ) : null}

        <div className="trial-mp-lower">
          <div className="trial-mp-leave-col">
            <button
              type="button"
              className="trial-mp-leave"
              onClick={onLeave}
            >
              離開商店
            </button>
          </div>

          <div className="trial-mp-shelves">
            {relics.length > 0 ? (
              <div
                className="trial-mp-shelf trial-mp-relics"
                role="region"
                aria-label="行商法寶"
              >
                {relics.map((item, index) => {
                  const info = TRIAL_RELIC[item.id];
                  const name = info?.name ?? item.id;
                  const hint = info?.hint;
                  const short = !item.sold && gold < item.price;
                  const deficit = Math.max(0, item.price - gold);
                  const statusText = item.sold
                    ? "已售出"
                    : short
                      ? `${item.price} 文，差 ${deficit} 文`
                      : `${item.price} 文`;

                  return (
                    <button
                      key={`${item.id}-${index}`}
                      type="button"
                      className="trial-mp-ware trial-mp-relic"
                      data-relic-id={item.id}
                      data-sold={item.sold}
                      data-short={short}
                      disabled={item.sold}
                      title={hint ? `${name}：${hint}` : name}
                      aria-label={`${name} · ${statusText}`}
                      onClick={() => {
                        if (!item.sold) onRelic(item.id);
                      }}
                    >
                      <TrialRelicArt
                        id={item.id}
                        className="trial-mp-relic-art"
                      />
                      <span className="trial-mp-ware-meta">
                        <strong className="trial-mp-ware-name">{name}</strong>
                        <MerchantPriceTag
                          price={item.price}
                          gold={gold}
                          sold={item.sold}
                        />
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : null}

            {potions.length > 0 ? (
              <div
                className="trial-mp-shelf trial-mp-potions"
                role="region"
                aria-label="行商藥品"
              >
                {potions.map((item, index) => {
                  const potionDef =
                    db.potions?.[item.id] ?? TRIAL_POTIONS[item.id];
                  const name = potionDef?.name ?? item.id;
                  const short = !item.sold && gold < item.price;
                  const deficit = Math.max(0, item.price - gold);
                  const statusText = item.sold
                    ? "已售出"
                    : short
                      ? `${item.price} 文，差 ${deficit} 文`
                      : `${item.price} 文`;

                  return (
                    <button
                      key={`${item.id}-${index}`}
                      type="button"
                      className="trial-mp-ware trial-mp-potion"
                      data-potion-id={item.id}
                      data-sold={item.sold}
                      data-short={short}
                      disabled={item.sold}
                      title={name}
                      aria-label={`${name} · ${statusText}`}
                      onClick={() => {
                        if (!item.sold) onPotion(item.id);
                      }}
                    >
                      <span
                        className="trial-mp-potion-frame"
                        aria-hidden="true"
                      >
                        <TrialPotionArt id={item.id} />
                      </span>
                      <span className="trial-mp-ware-meta">
                        <strong className="trial-mp-ware-name">{name}</strong>
                        <MerchantPriceTag
                          price={item.price}
                          gold={gold}
                          sold={item.sold}
                        />
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : null}
          </div>

          <div className="trial-mp-remove-col">
            <div
              className="trial-mp-remove-slot"
              data-removed={removed}
              data-short={removeShort}
              data-disabled={removeButtonDisabled}
            >
              <button
                type="button"
                className="trial-mp-remove-tile"
                data-removed={removed}
                data-short={removeShort}
                disabled={removeButtonDisabled}
                aria-label={removeAriaLabel}
                onClick={() => {
                  if (!removeButtonDisabled) onRemove();
                }}
              >
                <span className="trial-mp-remove-emblem" aria-hidden="true">
                  <span className="trial-mp-remove-card-mark">
                    <TrialIcon name="cancel" />
                  </span>
                </span>
                <strong className="trial-mp-remove-title">刪牌服務</strong>
                <small className="trial-mp-remove-note">
                  {removed
                    ? "已使用"
                    : removeButtonDisabled && !removeShort
                      ? "不可移除"
                      : "移除一張牌"}
                </small>
              </button>
              <MerchantPriceTag
                price={removePrice}
                gold={gold}
                sold={removed}
                soldText="已使用"
                className="trial-mp-remove-price"
              />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
