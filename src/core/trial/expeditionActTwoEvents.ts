import { blocked, firstBasicIndex, hpAddCard, needGold, needSurvive, ok, PASS_BOW, payHeal, type EventSpec } from "./expeditionEventKit";

// 長征第二幕的奇遇（黑水鎮・陰山）。代價約為第一幕的 1.5 倍；結果仍只動生命、銅錢與牌組。

const MORTUARY: EventSpec = {
  id: "trial2_mortuary",
  title: "黑水義莊",
  subtitle: "義莊的老守屍人熬著驅邪藥湯，也提醒你：棺木裡還留著死者的陪葬錢。",
  choices: {
    aid: { label: "付 20 文，喝下藥湯", detail: "回復最多 16 生命。", plan: payHeal(20, 16) },
    risk: {
      label: "失去 7 生命，搜出 30 文",
      detail: "屍氣入體，換一筆路費。",
      plan: (s) => {
        const hp = needSurvive(s, 7);
        if (hp) return blocked(hp);
        return ok(s, { hp: s.hp - 7, gold: s.gold + 30 });
      },
    },
    pass: { label: "合掌離開", detail: "不打擾死者。", ...PASS_BOW },
  },
};

const TOMB: EventSpec = {
  id: "trial2_tomb",
  title: "陰山劍塚",
  subtitle: "山壁下插滿殘劍，劍氣未散。守塚老人願替你磨一把劍，也有人想拔出最深處那柄。",
  choices: {
    aid: {
      label: "付 30 文，精修一張劍招",
      detail: "一張未升級的「劍招」升級（傷害 7 → 10）。",
      plan: (s) => {
        const gold = needGold(s, 30);
        if (gold) return blocked(gold);
        const index = firstBasicIndex(s, "tr_strike");
        if (index < 0) return blocked("牌組沒有未升級的劍招");
        const deck = s.deck.slice();
        deck[index] = { ...deck[index]!, upgraded: true };
        return ok(s, { gold: s.gold - 30, deck });
      },
    },
    risk: { label: "失去 9 生命，拔出萬劍掠影", detail: "入牌組。對所有敵人造成 14 傷害。", plan: hpAddCard(9, "tr_sweep") },
    pass: { label: "向劍塚一拜", detail: "不取一劍。", ...PASS_BOW },
  },
};

const WELL: EventSpec = {
  id: "trial2_well",
  title: "鎮魂古井",
  subtitle: "古井封著鎮魂符，據說把身上的雜念投進去就再也不會回來。",
  choices: {
    aid: {
      label: "付 25 文，投下一張劍招",
      detail: "牌組少一張未升級的「劍招」。",
      plan: (s) => {
        const gold = needGold(s, 25);
        if (gold) return blocked(gold);
        const index = firstBasicIndex(s, "tr_strike");
        if (index < 0) return blocked("牌組沒有未升級的劍招");
        if (s.deck.length < 2) return blocked("牌組至少須保留 1 張牌");
        return ok(s, { gold: s.gold - 25, deck: s.deck.filter((_, i) => i !== index) });
      },
    },
    risk: {
      label: "失去 9 生命，投下劍招與護體",
      detail: "牌組少一張未升級的「劍招」和一張未升級的「護體」。",
      plan: (s) => {
        const hp = needSurvive(s, 9);
        if (hp) return blocked(hp);
        const strike = firstBasicIndex(s, "tr_strike"), guard = firstBasicIndex(s, "tr_guard");
        if (strike < 0 || guard < 0) return blocked("牌組需要各一張未升級的劍招與護體");
        if (s.deck.length < 3) return blocked("牌組至少須保留 1 張牌");
        return ok(s, { hp: s.hp - 9, deck: s.deck.filter((_, i) => i !== strike && i !== guard) });
      },
    },
    pass: { label: "蓋上井蓋", detail: "牌組不變。", ...PASS_BOW },
  },
};

const GAMBLE: EventSpec = {
  id: "trial2_gamble",
  title: "黑水賭坊",
  subtitle: "賭坊莊家缺個護場的打手，也賣一帖據說能續命的藥酒。",
  choices: {
    aid: { label: "付 35 文，買下藥酒", detail: "回復最多 28 生命。", plan: payHeal(35, 28) },
    risk: {
      label: "失去 12 生命，替賭坊擋場",
      detail: "收下 45 文工錢。",
      plan: (s) => {
        const hp = needSurvive(s, 12);
        if (hp) return blocked(hp);
        return ok(s, { hp: s.hp - 12, gold: s.gold + 45 });
      },
    },
    pass: { label: "不賭不喝", detail: "保留銅錢與生命。", ...PASS_BOW },
  },
};

export const ACT_TWO_EVENT_IDS = [MORTUARY.id, TOMB.id, WELL.id, GAMBLE.id] as const;

const BY_FLOOR: ReadonlyMap<number, EventSpec> = new Map([
  [1, MORTUARY],
  [3, TOMB],
  [5, WELL],
  [7, GAMBLE],
  [9, MORTUARY],
]);

export function actTwoEventFor(floor: number): EventSpec {
  return BY_FLOOR.get(floor) ?? TOMB;
}
