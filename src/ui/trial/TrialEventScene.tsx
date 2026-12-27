import { useState } from "react";
import type {
  ExpeditionEventChoice,
  ExpeditionEventView,
} from "../../core/trial/expeditionEvents";
import { TrialIcon, type TrialIconName } from "./TrialIcon";
import "./trial-event-scene.css";

export interface TrialEventSceneProps {
  event: ExpeditionEventView;
  art: string;
  onChoice: (choice: ExpeditionEventChoice) => void;
}

const CHOICE_ICON: Record<ExpeditionEventChoice, TrialIconName> = {
  aid: "shop",
  risk: "attack",
  pass: "start",
};

/**
 * Isolated original-style expedition event scene:
 * overhanging parchment title ribbon, large framed illustration on the left,
 * left-aligned narrative and stacked beveled choice bars on the right.
 */
export function TrialEventScene({ event, art, onChoice }: TrialEventSceneProps) {
  const [failedArt, setFailedArt] = useState<string | null>(null);
  const showArt = Boolean(art) && failedArt !== art;

  return (
    <section
      className="trial-event-scene"
      aria-label={`奇遇：${event.title}`}
      data-expedition-event={event.id}
    >
      <div className="trial-es-frame">
        <header className="trial-es-banner">
          <h2 className="trial-es-title">{event.title}</h2>
        </header>

        <div className="trial-es-body">
          <figure className="trial-es-art-panel" aria-hidden={!showArt || undefined}>
            {showArt ? (
              <img
                className="trial-es-art"
                src={art}
                alt={event.title}
                draggable={false}
                onError={() => setFailedArt(art)}
              />
            ) : (
              <div className="trial-es-art-fallback" aria-hidden="true" />
            )}
          </figure>

          <div className="trial-es-right">
            <p className="trial-es-subtitle">{event.subtitle}</p>

            <div
              className="trial-es-choices"
              role="group"
              aria-label={`${event.title}選項`}
            >
              {event.choices.map((item) => {
                const detailId = `trial-es-detail-${event.id}-${item.choice}`;
                const noteId = item.note
                  ? `trial-es-note-${event.id}-${item.choice}`
                  : undefined;
                const describedBy = noteId ? `${detailId} ${noteId}` : detailId;

                return (
                  <button
                    key={item.choice}
                    type="button"
                    className="trial-es-choice"
                    data-event-choice={item.choice}
                    aria-label={item.label}
                    disabled={item.disabled}
                    aria-describedby={describedBy}
                    onClick={() => {
                      if (!item.disabled) onChoice(item.choice);
                    }}
                  >
                    <span className="trial-es-choice-icon" aria-hidden="true">
                      <TrialIcon name={CHOICE_ICON[item.choice]} />
                    </span>
                    <span className="trial-es-choice-copy">
                      <span className="trial-es-choice-label">{item.label}</span>
                      <span className="trial-es-choice-detail" id={detailId}>
                        {item.detail}
                      </span>
                      {item.note ? (
                        <em className="trial-es-choice-note" id={noteId}>
                          {item.note}
                        </em>
                      ) : null}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
