import { useEffect, useRef, useState } from "react";
import { REPORT_LIMIT, type ReportEntry } from "./reportEntries";
import type { EnemyIntentRow, IntentState, IntentTag } from "../../core/battle/intentOverview";
import { CHARACTERS } from "../../content/characters";

const KIND = { damage: "傷害", block: "護體", heal: "回復", break: "破勢" };
type EnemyActionView = {
  uid: number;
  enemy: string;
  move: string;
  target?: string;
  hits?: number;
  condition?: string;
  blocked?: boolean;
};

const STOPPED: Record<Exclude<IntentState, "ready">, string> = {
  cancelled: "破勢取消", stun: "定身跳過", sleep: "昏睡跳過", seal: "封印阻止",
};
const TAG: Record<IntentTag, string> = {
  halved: "破勢減半", retargeted: "改變目標", confuse: "混亂・可能誤擊",
};
function actionView(row: EnemyIntentRow): EnemyActionView {
  const target = row.target.kind === "party" ? "全體隊友"
    : row.target.kind === "member" && row.target.member
      ? (row.tags.includes("confuse") ? "原定：" : "目標：") + CHARACTERS[row.target.member].name
      : undefined;
  return {
    uid: row.uid,
    enemy: row.enemyName,
    move: row.moveName,
    target,
    hits: row.hitCount,
    condition: row.state === "ready" ? row.tags.map((tag) => TAG[tag]).join("／") : STOPPED[row.state],
    blocked: row.state !== "ready",
  };
}

export function BattleReport({ entries, actions, onClose }: {
  entries: readonly ReportEntry[];
  actions: readonly EnemyIntentRow[];
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [tab, setTab] = useState<"plan" | "report">("plan");
  useEffect(() => {
    const el = dialog.current;
    if (el && !el.open) el.showModal();
  }, []);

  const newest = [...entries].reverse();
  return (
    <dialog ref={dialog} className="bt-report" aria-labelledby="bt-report-title" onClose={onClose}>
      <header className="bt-report-head">
        <h2 id="bt-report-title">戰況</h2>
        <div role="group" aria-label="戰況分類" className="bt-report-switch">
          <button type="button" className="ui-btn" aria-pressed={tab === "plan"} onClick={() => setTab("plan")}>敵方行動</button>
          <button type="button" className="ui-btn" aria-pressed={tab === "report"} onClick={() => setTab("report")}>戰報</button>
        </div>
        <button type="button" className="ui-btn" autoFocus onClick={() => dialog.current?.close()}>關閉</button>
      </header>
      {tab === "plan" ? (
        <>
          <p className="bt-report-note">依目前意圖預告；出牌或狀態改變後會更新。</p>
          {actions.length ? (
            <ul className="bt-report-list bt-report-actions" aria-label="敵方行動項目" tabIndex={0}>
              {actions.map(actionView).map((action) => (
                <li key={action.uid} className={action.blocked ? "stopped" : undefined}>
                  <div className="bt-report-move">
                    <small>{action.enemy}</small>
                    <strong>{action.move}</strong>
                  </div>
                  <div className="bt-report-details">
                    {action.target && !action.blocked ? <span>{action.target}</span> : null}
                    {action.hits && action.hits > 1 && !action.blocked ? <span>{action.hits} 擊</span> : null}
                    {action.condition ? <span className="bt-report-condition">{action.condition}</span> : null}
                  </div>
                </li>
              ))}
            </ul>
          ) : <p className="bt-report-empty">本回合沒有可顯示的敵方意圖。</p>}
        </>
      ) : (
        <>
          <p className="bt-report-note">本場戰鬥・最近 {REPORT_LIMIT} 筆</p>
          {newest.length ? (
            <ol className="bt-report-list" aria-label="戰報項目" tabIndex={0}>
              {newest.map((entry) => (
                <li key={entry.id}>
                  <small>第 {entry.turn} 回合</small>
                  <span className={"bt-report-tag " + entry.kind}>{KIND[entry.kind]}</span>
                  <span>{entry.text}</span>
                </li>
              ))}
            </ol>
          ) : <p className="bt-report-empty">尚無紀錄。出牌或結束回合後，可在這裡回看結果。</p>}
        </>
      )}
    </dialog>
  );
}
