import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { CardDef } from '../../core/types';
import './trial-hand-choice.css';

export interface TrialHandChoiceOption {
  uid: number;
  def: CardDef;
}

export interface TrialHandChoiceProps {
  options: TrialHandChoiceOption[];
  sourceName: string;
  actionLabel: string;
  renderCard: (def: CardDef, onClick: () => void, selected: boolean) => ReactNode;
  onConfirm: (uid: number) => void;
  onCancel: () => void;
}

const FOCUSABLE_SELECTOR = [
  'button:not([disabled])',
  '[href]',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

export const TrialHandChoice: React.FC<TrialHandChoiceProps> = ({
  options,
  sourceName,
  actionLabel,
  renderCard,
  onConfirm,
  onCancel,
}) => {
  const [selectedUid, setSelectedUid] = useState<number | null>(null);
  const [peek,setPeek]=useState(false);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const titleId = useId();
  const hintId = useId();

  const selectedOption = useMemo(
    () => options.find((opt) => opt.uid === selectedUid) ?? null,
    [options, selectedUid],
  );

  // Clear stale selection if the available options list changes.
  useEffect(() => {
    if (selectedUid !== null && !options.some((opt) => opt.uid === selectedUid)) {
      setSelectedUid(null);
    }
  }, [options, selectedUid]);

  // Focus management: move focus into dialog on mount and restore on unmount.
  useEffect(() => {
    const previousFocus =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    dialogRef.current?.focus();

    return () => {
      previousFocus?.focus();
    };
  }, []);

  // Keyboard handling: Escape to cancel, Tab/Shift+Tab focus trap.
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onCancel();
        return;
      }

      if (event.key !== 'Tab' || !dialogRef.current) {
        return;
      }

      const focusables = Array.from(
        dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
      ).filter((el) => el.offsetParent !== null);

      if (focusables.length === 0) {
        event.preventDefault();
        dialogRef.current.focus();
        return;
      }

      const first = focusables[0]!;
      const last = focusables[focusables.length - 1]!;
      const active = document.activeElement;

      if (event.shiftKey) {
        if (active === first || active === dialogRef.current) {
          event.preventDefault();
          last.focus();
        }
      } else if (active === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [onCancel]);

  const handleConfirm = useCallback(() => {
    if (selectedOption === null) {
      return;
    }
    onConfirm(selectedOption.uid);
  }, [onConfirm, selectedOption]);

  const handleBackdropClick = useCallback(
    (event: React.MouseEvent<HTMLDivElement>) => {
      if (!peek && event.target === event.currentTarget) {
        onCancel();
      }
    },
    [onCancel,peek],
  );

  return (
    <div
      className="trial-hand-choice" data-peek={peek||undefined}
      onClick={handleBackdropClick}
      role="presentation"
    >
      <div
        ref={dialogRef}
        className="trial-hand-choice__panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={hintId}
        tabIndex={-1}
      >
        <header className="trial-hand-choice__header">
          <div className="trial-hand-choice__title-group">
            <span className="trial-hand-choice__source">{sourceName}</span>
            <h2 id={titleId} className="trial-hand-choice__action">
              {actionLabel}
            </h2>
          </div>
          <p id={hintId} className="trial-hand-choice__status" aria-live="polite">
            {selectedOption ? `已選：${selectedOption.def.name}` : "請選擇一張牌"}
          </p>
        </header>

        <div className="trial-hand-choice__body" hidden={peek}>
          {options.length > 0 ? (
            <div
              className="trial-hand-choice__row"
              role="group"
              aria-label={actionLabel}
            >
              {options.map((option) => {
                const isSelected = option.uid === selectedUid;
                const handleSelect = () => {
                  setSelectedUid(option.uid);
                };

                return (
                  <div
                    key={option.uid}
                    className={`trial-hand-choice__slot${isSelected ? ' is-selected' : ''}`}


                    data-selected={isSelected ? 'true' : 'false'}
                  >
                    {renderCard(option.def, handleSelect, isSelected)}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="trial-hand-choice__empty">目前沒有可選牌</div>
          )}
        </div>

        <footer className="trial-hand-choice__footer">
          <button type="button" className="trial-hand-choice__btn trial-hand-choice__btn--peek" aria-pressed={peek} onClick={()=>setPeek(p=>!p)}>{peek?"返回選牌":"查看戰況"}</button>
          <button
            type="button"
            className="trial-hand-choice__btn trial-hand-choice__btn--cancel"
            onClick={onCancel}
          >
            取消
          </button>
          <button
            type="button"
            className="trial-hand-choice__btn trial-hand-choice__btn--confirm" hidden={peek}
            onClick={handleConfirm}
            disabled={selectedOption === null}
          >
            確認
          </button>
        </footer>
      </div>
    </div>
  );
};

export default TrialHandChoice;