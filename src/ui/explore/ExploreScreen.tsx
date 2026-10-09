import { useEffect, useState } from "react";
import { exploreOf, spotUnlocked, visitSpot, type ExploreSpot, type RunState } from "../../core/run";
import { STORY_BACKGROUNDS } from "../../content/backgrounds";
import { STORY_PORTRAITS } from "../../content/storyPortraits";
import { CHARACTERS, NPCS } from "../../content/characters";
import { game } from "../../game/store";
import { playMusic, playSfx } from "../../platform/audio";
import { TopBar } from "../common/TopBar";
import "./explore.css";

/**
 * 場景探索畫面：劇情背景上的人物與物件可以點，點了播一段小劇本；
 * 金色的主線出口要先看完必要的事才會亮，玩家自己決定何時推進。
 * 背景固定 16:9 以 cover 填滿，熱點跟著圖一起縮放（位置對得上圖裡的東西）。
 */
const portraitOf = (who: string): string =>
  STORY_PORTRAITS[who]?.base ?? (CHARACTERS as Record<string, { portrait: string }>)[who]?.portrait ?? NPCS[who]?.portrait ?? "";

export function ExploreScreen({ run }: { run: RunState }) {
  const [hint, setHint] = useState<string | null>(null);
  const progress = run.pending.kind === "explore" ? run.pending : null;
  const def = progress ? exploreOf(game.db, progress.exploreId) : null;
  useEffect(() => {
    if (def?.music) playMusic(def.music);
  }, [def?.music]);
  useEffect(() => {
    if (!hint) return;
    const t = window.setTimeout(() => setHint(null), 2200);
    return () => window.clearTimeout(t);
  }, [hint]);
  if (!progress || !def) return null;
  const { done } = progress;
  const bg = STORY_BACKGROUNDS[def.bg];

  const left = def.spots.filter((s) => s.kind !== "main" && !done.includes(s.id)).length;
  const click = (spot: ExploreSpot) => {
    if (done.includes(spot.id)) return;
    if (!spotUnlocked(run, spot)) {
      setHint(spot.hint ?? "還有事情沒做完");
      return;
    }
    playSfx("click");
    game.update((db, r) => visitSpot(db, r, spot.id));
  };

  return (
    <div className="explore">
      <div className="explore-scene">
        <div className="explore-bg" style={{ backgroundImage: bg ? `url(${bg.image})` : undefined }} data-tint={bg?.tint ?? "none"} />
        {def.spots.map((spot) => {
          const seen = done.includes(spot.id);
          const locked = !seen && !spotUnlocked(run, spot);
          const face = spot.who ? portraitOf(spot.who) : "";
          return (
            <button
              key={spot.id}
              type="button"
              className={`spot spot-${spot.kind} ${seen ? "seen" : ""} ${locked ? "locked" : ""}`}
              style={{ left: `${spot.pos[0] * 100}%`, top: `${spot.pos[1] * 100}%` }}
              onClick={(e) => {
                e.stopPropagation();
                click(spot);
              }}
              aria-label={spot.label}
              data-spot={spot.id}
            >
              <span className="spot-wrap">
                <span className="spot-mark">
                  {face ? <img src={face} alt="" draggable={false} /> : <span className="spot-seal">{spot.kind === "main" ? "行" : "查"}</span>}
                </span>
                {seen ? <span className="spot-check">✓</span> : null}
              </span>
              <span className="spot-label">{spot.label}</span>
            </button>
          );
        })}
      </div>
      <TopBar run={run} />
      <div className="explore-title">
        <h1>{def.title}</h1>
        <p>{left > 0 ? `還有 ${left} 處可以看看・金色是主線` : "都看過了・往金色的主線走吧"}</p>
      </div>
      {hint ? <div className="explore-hint">{hint}</div> : null}
    </div>
  );
}
