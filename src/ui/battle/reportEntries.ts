import type { BattleEvent, Ref } from "../../core/types";

type Kind = "damage" | "block" | "heal" | "break";
export type ReportEntry = { id: number; turn: number; kind: Kind; text: string };
export const REPORT_LIMIT = 80;
const BREAK_LABEL: Record<Extract<BattleEvent, { type: "break" }>["result"], string> = {
  cancelled: "意圖取消",
  halved: "威力減半",
};

export function appendBattleReport(
  previous: readonly ReportEntry[],
  initialTurn: number,
  events: readonly BattleEvent[],
  name: (ref: Ref) => string,
): ReportEntry[] {
  let turn = initialTurn;
  let id = previous.at(-1)?.id ?? 0;
  const additions: ReportEntry[] = [];
  for (const event of events) {
    if (event.type === "turn_start") {
      turn = event.turn;
      continue;
    }
    let text: string;
    switch (event.type) {
      case "damage":
        if (event.amount <= 0 && event.blocked <= 0) continue;
        text = event.amount > 0
          ? name(event.target) + " 受到 " + event.amount + " 點傷害" + (event.blocked > 0 ? "（護體抵擋 " + event.blocked + "）" : "")
          : name(event.target) + " 用護體完全擋下 " + event.blocked + " 點傷害";
        break;
      case "block":
        if (event.amount <= 0) continue;
        text = name(event.target) + " 獲得 " + event.amount + " 點護體";
        break;
      case "heal":
        if (event.amount <= 0) continue;
        text = name(event.target) + " 回復 " + event.amount + " 點生命";
        break;
      case "break":
        text = name(event.target) + " 破勢：" + BREAK_LABEL[event.result];
        break;
      default:
        continue;
    }
    additions.push({ id: ++id, turn, kind: event.type, text });
  }
  return [...previous, ...additions].slice(-REPORT_LIMIT);
}
