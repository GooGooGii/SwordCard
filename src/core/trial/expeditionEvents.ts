import { blocked, firstBasicIndex, freshUid, healAmount, hpAddCard, makeCard, needGold, needSurvive, ok, PASS_BOW, payAddCard, payHeal, stateProblem, type EventSpec, type ExpeditionEventChoice, type ExpeditionEventResult, type ExpeditionEventState, type ExpeditionEventView, type Plan } from "./expeditionEventKit";
import { actTwoEventFor } from "./expeditionActTwoEvents";
import { actThreeEventFor } from "./expeditionActThreeEvents";
export type { ExpeditionEventChoice, ExpeditionEventChoiceView, ExpeditionEventResult, ExpeditionEventState, ExpeditionEventView } from "./expeditionEventKit";

const CHOICE_ORDER: readonly ExpeditionEventChoice[] = ["aid", "risk", "pass"];
export const EVENT_COST=6, EVENT_GOLD=20;

const BRIDGE: EventSpec = {
  id: "trial_bridge",
  title: "溪邊斷橋",
  subtitle: "橋板斷落溪中，老舟子在對岸招手，岸邊石縫裡隱約有銅錢反光。",
  choices: {
    aid: {
      label: "付 12 文，回復 12 生命",
      detail: "喝完再上路，不會回超過生命上限。",
      plan: payHeal(12, 12),
    },
    risk: {
      label: "失去 6 生命，拾 20 文",
      detail: "帶傷上路，換一筆能留給行商的錢。",
      plan: (s) => {
        const hp = needSurvive(s, EVENT_COST);
        if (hp) return blocked(hp);
        return ok(s, { hp: s.hp - EVENT_COST, gold: s.gold + EVENT_GOLD });
      },
    },
    pass: {
      label: "繞道離開",
      detail: "保留手上的錢和生命。",
      ...PASS_BOW,
    },
  },
};

const STALL: EventSpec = {
  id: "trial_stall",
  title: "殘頁書攤",
  subtitle: "雨檐下有個舊書攤，攤主低頭整理殘卷：幾頁記著竹林運氣之法，另壓著一張鎮氣符。",
  choices: {
    aid: {
      label: "付 18 文，買下竹影護身",
      detail: "入牌組。護體 9，抽 1 張牌。",
      plan: payAddCard(18, "tr_reed"),
    },
    risk: {
      label: "失去 6 生命，取走鎮氣符",
      detail: "入牌組。傷害 6，弱化 2。",
      plan: hpAddCard(6, "tr_seal"),
    },
    pass: {
      label: "不碰書攤，轉身離去",
      detail: "不花錢，不動牌組。",
      ...PASS_BOW,
    },
  },
};

const DOJO: EventSpec = {
  id: "trial_dojo",
  title: "竹刀試鋒",
  subtitle: "舊道場裡竹刀聲清脆，師範願指點劍招，也開出賞金邀人切磋，只是竹刀不長眼。",
  choices: {
    aid: {
      label: "付 20 文，請師範改招",
      detail: "一張劍招換成「穿林雙斬」：傷害 5 × 2，牌組張數不變。",
      plan: (s) => {
        const gold = needGold(s, 20);
        if (gold) return blocked(gold);
        const index = firstBasicIndex(s, "tr_strike");
        if (index < 0) return blocked("牌組沒有未升級的劍招");
        const uid = freshUid(s);
        const deck = s.deck.slice();
        deck[index] = makeCard(uid, "tr_split");
        return ok(s, { gold: s.gold - 20, deck, nextUid: uid + 1 });
      },
    },
    risk: {
      label: "失去 8 生命，接下試鋒賞金",
      detail: "贏了收 18 文，但這一趟會帶傷。",
      plan: (s) => {
        const hp = needSurvive(s, 8);
        if (hp) return blocked(hp);
        return ok(s, { hp: s.hp - 8, gold: s.gold + 18 });
      },
    },
    pass: {
      label: "鞠躬告辭",
      detail: "不付學費，也不切磋。",
      ...PASS_BOW,
    },
  },
};

const FERRY: EventSpec = {
  id: "trial_ferry",
  title: "渡口問藥",
  subtitle: "渡口老醫在船頭煎藥，藥香濃重。他說可付錢買良藥，也肯收下舊護具換一碗薄藥。",
  choices: {
    aid: {
      label: "付 25 文，服下良藥",
      detail: "回復最多 22 生命。",
      plan: payHeal(25, 22),
    },
    risk: {
      label: "交出護體，換一碗薄藥",
      detail: "少一張基礎護體，回復最多 16 生命。",
      plan: (s) => {
        const index = firstBasicIndex(s, "tr_guard");
        if (index < 0) return blocked("牌組沒有未升級的「護體」");
        if (s.deck.length < 2) return blocked("牌組至少須保留 1 張牌");
        const heal = healAmount(s, 16);
        if (heal <= 0) return blocked("生命已滿");
        const deck = s.deck.slice();
        deck.splice(index, 1);
        return ok(s, { hp: s.hp + heal, deck });
      },
    },
    pass: {
      label: "揮手道別",
      detail: "保留護體和銅錢。",
      ...PASS_BOW,
    },
  },
};

const EVENTS_BY_FLOOR: ReadonlyMap<number, EventSpec> = new Map([
  [2, BRIDGE],
  [5, STALL],
  [7, DOJO],
  [9, FERRY],
]);

function eventFor(state: ExpeditionEventState): EventSpec {
  if (state.expedition?.map.act === 3) return actThreeEventFor(state.floor);
  if (state.expedition?.map.act === 2) return actTwoEventFor(state.floor);
  return EVENTS_BY_FLOOR.get(state.floor) ?? BRIDGE;
}

function evaluate(state: ExpeditionEventState, event: EventSpec, choice: ExpeditionEventChoice): Plan {
  const problem = stateProblem(state);
  if (problem) return blocked(problem);
  return event.choices[choice].plan(state);
}

export function describeExpeditionEvent(state: ExpeditionEventState): ExpeditionEventView {
  const event = eventFor(state);
  return {
    id: event.id,
    title: event.title,
    subtitle: event.subtitle,
    choices: CHOICE_ORDER.map((choice) => {
      const spec = event.choices[choice];
      const plan = evaluate(state, event, choice);
      return {
        choice,
        label: spec.label,
        detail: spec.detail,
        note:plan.ok?undefined:plan.reason,
        disabled: !plan.ok,
      };
    }),
  };
}

export function applyExpeditionEvent(
  state: ExpeditionEventState,
  choice: ExpeditionEventChoice,
): ExpeditionEventResult {
  if (!CHOICE_ORDER.includes(choice)) {
    throw new Error("不支援的奇遇選項");
  }
  const event = eventFor(state);
  const plan = evaluate(state, event, choice);
  if (!plan.ok) {
    throw new Error(plan.reason);
  }
  return plan.result;
}
