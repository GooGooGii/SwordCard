import type { EnemyState } from "../../core/types";
import "./trial-enemy-variety.css";

type RuleState = NonNullable<EnemyState["variety"]>;
const names = {flight: "飛行", skillPunish: "判令", reflect: "反震", timeLimit: "沙漏"} as const;
export function enemyRuleLabel(v: RuleState) {
  switch(v.rule) {
    case "flight": return v.recover ? "落地恢復" : v.spent ? "落地" : `飛行 ${v.count}/2`;
    case "skillPunish": return v.spent ? "判令已觸發" : `判令 ${v.count}/3`;
    case "reflect": return v.spent ? "反震已消" : "反震待發";
    case "timeLimit": return `沙漏 ${v.count}/6`;
  }
}
export function enemyRuleHelp(v: RuleState) {
  return ({flight:"飛行時直擊傷害減半；兩次直擊使其落地，下一回合恢復，之後再起飛。",skillPunish:"同一回合第 3 張技能令敵人獲得 2 力量。",reflect:"每回合第一次直接攻擊反震 4 點傷害。",timeLimit:"第 6 張牌使敵人獲得 6 護體，並立即結束你的回合。"})[v.rule];
}
export function TrialEnemyRule({value,forecast=false}:{value: RuleState;forecast?:boolean}) {
  const label=enemyRuleLabel(value);
  const danger=!value.spent&&((value.rule==="timeLimit"&&value.count===5)||(value.rule==="skillPunish"&&value.count===2));
  const result=forecast?({flight:"可擊落",skillPunish:"將強化",reflect:"可能反震",timeLimit:"可能結束"})[value.rule]:null;
  return <span className="trial-enemy-rule" data-forecast={forecast||undefined} data-danger={danger||undefined} data-rule={value.rule} data-spent={value.spent||undefined} data-count={value.count} title={enemyRuleHelp(value)} aria-label={names[value.rule]+"："+label+"。"+(result?result+"。":"")+enemyRuleHelp(value)}>{label}{result?" · "+result:danger?" !":""}</span>;
}
