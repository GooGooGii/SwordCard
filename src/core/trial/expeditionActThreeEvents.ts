import { blocked, firstBasicIndex, freshUid, makeCard, needGold, needSurvive, ok, PASS_BOW, payHeal, type EventSpec, type ExpeditionEventState } from "./expeditionEventKit";
import {varietyRelicsFor} from "./expeditionRelicVariety";
import { CLASS_CARD_IDS, type ExpeditionClassBuild } from "./expeditionClasses";
import { EXPEDITION_V2_RELIC_IDS, expeditionRelicOffer } from "./expeditionRelics";
import { trialPotionOffer } from "./expeditionPotions";
import { EPIC_RELIC_CAP } from "./expeditionActs";

// 史詩遠征第三幕的奇遇（蝕月觀星台）。四個事件各給一種第一、二幕沒有的取捨：
// 精修、法寶、職業稀有牌／精簡牌組、藥品。結果只動生命、銅錢、牌組、法寶與藥品——從不改生命上限。
// Event art: /assets/trial-v1/events/<id>.webp (ids below).

/** Act-3 relic pool: the expanded old relics plus the four v2 relics (epic always runs relic set v2). */
const RELIC_POOL = ["sword", "guard", "qi", "edge", "ink", ...EXPEDITION_V2_RELIC_IDS] as const;
/** Epic requires class set v3, whose starter relic sits on top of the epic cap. */
const ACT_THREE_RELIC_CAP = EPIC_RELIC_CAP + 1;
const CLASS_RARE: Record<ExpeditionClassBuild, string> = { blade: "tr_class_b_wave", talisman: "tr_class_t_rain",mechanist:"tr_v6_m_masterwork",martial:"tr_v7_a_morning" };

const nodeId = (s: ExpeditionEventState) => s.expedition?.path?.at(-1) ?? "";
const streamSeed = (s: ExpeditionEventState) => s.expedition?.map.seed ?? 0;
const buildOf = (s: ExpeditionEventState): ExpeditionClassBuild | null => (s.build === "blade" || s.build === "talisman" || s.build === "mechanist" || s.build === "martial" ? s.build : null);

/** First `n` deck indexes matching `pick`, unupgraded. */
function firstUnupgraded(s: ExpeditionEventState, n: number, pick: (defId: string) => boolean): number[] {
  const out: number[] = [];
  s.deck.forEach((c, i) => { if (out.length < n && !c.upgraded && pick(c.defId)) out.push(i); });
  return out;
}
const upgradeAt = (s: ExpeditionEventState, indexes: readonly number[]) => s.deck.map((c, i) => (indexes.includes(i) ? { ...c, upgraded: true } : c));

/** The seeded relic this event node offers, or null at the cap / with nothing left. */
export function actThreeEventRelic(s: ExpeditionEventState): string | null {
  const owned = s.relics ?? [];
  if (owned.length >= (s.expedition?.itemSet==="variety"?12:ACT_THREE_RELIC_CAP)) return null;
  const build=buildOf(s);
  return expeditionRelicOffer([...RELIC_POOL,...(s.expedition?.itemSet==="variety"&&build?varietyRelicsFor(build):[])], streamSeed(s), nodeId(s), owned)[0] ?? null;
}

const ASTROLABE: EventSpec = {
  id: "trial3_astrolabe",
  title: "殘破星盤",
  subtitle: "觀星台邊緣半埋著一面殘破星盤，刻痕仍隨月光流轉。付錢請守台人校準，或以血為引自行參悟。",
  choices: {
    aid: {
      label: "付 40 文，參悟本門絕學",
      detail: "牌組前兩張未升級的職業牌各升級一次（至少要有一張）。",
      plan: (s) => {
        const gold = needGold(s, 40);
        if (gold) return blocked(gold);
        const build = buildOf(s);
        const own = build ? firstUnupgraded(s, 2, (id) => (CLASS_CARD_IDS[build] as readonly string[]).includes(id)) : [];
        if (!own.length) return blocked("牌組沒有未升級的職業牌");
        return ok(s, { gold: s.gold - 40, deck: upgradeAt(s, own) });
      },
    },
    risk: {
      label: "失去 10 生命，以血校準基本功",
      detail: "牌組前兩張未升級的「劍招」或「護體」各升級一次（至少要有一張）。",
      plan: (s) => {
        const hp = needSurvive(s, 10);
        if (hp) return blocked(hp);
        const basics = firstUnupgraded(s, 2, (id) => id === "tr_strike" || id === "tr_guard");
        if (!basics.length) return blocked("牌組沒有未升級的劍招或護體");
        return ok(s, { hp: s.hp - 10, deck: upgradeAt(s, basics) });
      },
    },
    pass: { label: "不動星盤", detail: "牌組不變。", ...PASS_BOW },
  },
};

const ALTAR: EventSpec = {
  id: "trial3_altar",
  title: "日月香案",
  subtitle: "日月兩尊神像前擺著一件供奉的法寶。香火錢可以請走它，也可以把隨身的藥全數供上。",
  choices: {
    aid: {
      label: "付 50 文，請走供奉的法寶",
      detail: "得到香案上的法寶（法寶已滿時不能選）。",
      plan: (s) => {
        const relic = actThreeEventRelic(s);
        if (!relic) return blocked("法寶已滿，或香案上沒有你缺的法寶");
        const gold = needGold(s, 50);
        if (gold) return blocked(gold);
        return ok(s, { gold: s.gold - 50, relics: [...(s.relics ?? []), relic] });
      },
    },
    risk: {
      label: "供上所有藥品，換走法寶",
      detail: "失去身上全部藥品（至少一瓶），得到同一件法寶。",
      plan: (s) => {
        const relic = actThreeEventRelic(s);
        if (!relic) return blocked("法寶已滿，或香案上沒有你缺的法寶");
        const potions = s.potions ?? [];
        if (!potions.some((p) => p !== null)) return blocked("身上沒有藥品可以供奉");
        return ok(s, { relics: [...(s.relics ?? []), relic], potions: potions.map(() => null) });
      },
    },
    pass: { label: "上一炷香就走", detail: "不取法寶，不動藥品。", ...PASS_BOW },
  },
};

const LIBRARY: EventSpec = {
  id: "trial3_library",
  title: "墨卷書閣",
  subtitle: "書閣裡墨卷自行翻動。架上有一卷本門秘傳，角落的焚書爐也能燒掉你不想再練的舊招。",
  choices: {
    aid: {
      label: "付 35 文，抄下本門秘傳",
      detail: "入牌組：快劍客得「斬浪」，符師得「墨雨」。",
      plan: (s) => {
        const gold = needGold(s, 35);
        if (gold) return blocked(gold);
        const build = buildOf(s);
        if (!build) return blocked("這趟遠征沒有本門秘傳");
        const uid = freshUid(s);
        return ok(s, { gold: s.gold - 35, deck: [...s.deck, makeCard(uid, CLASS_RARE[build])], nextUid: uid + 1 });
      },
    },
    risk: {
      label: "失去 8 生命，焚去劍招與護體",
      detail: "牌組少一張未升級的「劍招」和一張未升級的「護體」。",
      plan: (s) => {
        const hp = needSurvive(s, 8);
        if (hp) return blocked(hp);
        const strike = firstBasicIndex(s, "tr_strike"), guard = firstBasicIndex(s, "tr_guard");
        if (strike < 0 || guard < 0) return blocked("牌組需要各一張未升級的劍招與護體");
        if (s.deck.length < 3) return blocked("牌組至少須保留 1 張牌");
        return ok(s, { hp: s.hp - 8, deck: s.deck.filter((_, i) => i !== strike && i !== guard) });
      },
    },
    pass: { label: "掩卷離開", detail: "牌組不變。", ...PASS_BOW },
  },
};

const KILN: EventSpec = {
  id: "trial3_kiln",
  title: "燼爐試火",
  subtitle: "守爐人以燼火煉藥。可付錢喝一碗回氣湯，也可伸手進爐裡取出剛煉成的丹藥與賞錢。",
  choices: {
    aid: { label: "付 30 文，喝下回氣湯", detail: "回復最多 24 生命。", plan: payHeal(30, 24) },
    risk: {
      label: "失去 6 生命，探爐取丹",
      detail: "得到一瓶爐中丹藥並收下 25 文（藥品欄須有空格）。",
      plan: (s) => {
        const hp = needSurvive(s, 6);
        if (hp) return blocked(hp);
        const potions = s.potions ?? [];
        const slot = potions.indexOf(null);
        if (slot < 0) return blocked("藥品欄已滿");
        const potion = trialPotionOffer(streamSeed(s), nodeId(s), true,s.expedition?.itemSet==="variety")!;
        return ok(s, { hp: s.hp - 6, gold: s.gold + 25, potions: potions.map((p, i) => (i === slot ? potion : p)) });
      },
    },
    pass: { label: "不碰爐火", detail: "保留生命與銅錢。", ...PASS_BOW },
  },
};

export const ACT_THREE_EVENT_IDS = [ASTROLABE.id, ALTAR.id, LIBRARY.id, KILN.id] as const;

/** Act-3 event rows are 1, 2, 4 and 6 (one event per row). */
const BY_FLOOR: ReadonlyMap<number, EventSpec> = new Map([
  [1, ASTROLABE],
  [2, ALTAR],
  [4, LIBRARY],
  [6, KILN],
]);

export function actThreeEventFor(floor: number): EventSpec {
  return BY_FLOOR.get(floor) ?? ASTROLABE;
}
