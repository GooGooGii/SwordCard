import { useEffect, useId, useRef, useState } from "react";
import type {
  ActivePower,
  CardType,
  DebuffStatus,
  Effect,
  EffectCond,
  ContentDb,
  Element,
  Trigger,
  TriggerOn,
} from "../../core/types";
import { TrialIcon, type TrialIconName } from "./TrialIcon";
import "./trial-power-bar.css";
import {compactV4Trigger} from "./trialV4CardText";

export interface TrialPowerBarProps {
  powers: readonly ActivePower[];
  disabled?: boolean;
  db?: ContentDb;
}

interface GroupedPower {
  id: string;
  name: string;
  count: number;
  power: ActivePower;
}

const CARD_TYPE_LABEL: Record<CardType, string> = {
  attack: "攻擊牌",
  skill: "身法牌",
  spell: "仙術牌",
  item: "道具牌",
  combo: "合擊牌",
  power: "心法牌",
};

const ELEMENT_LABEL: Record<Element, string> = {
  wind: "風",
  thunder: "雷",
  water: "水",
  fire: "火",
  earth: "土",
};

const DEBUFF_LABEL: Record<DebuffStatus, string> = {
  weak: "虛弱",
  vulnerable: "破防",
  poison: "中毒",
  break: "破勢",
  stun: "定身",
  seal: "封印",
  sleep: "昏睡",
  confuse: "混亂",
};

const STACK_LABEL: Record<string, string> = {
  edge: "劍勢",
  ink: "符勢",
  swordqi: "劍意",
  zhijin: "指勁",
};

const TRIGGER_ON_LABEL: Record<TriggerOn, string> = {
  turn_start: "回合開始時",
  turn_end: "回合結束時",
  play: "打出卡牌時",
  kill: "擊倒敵人時",
  hurt: "受到傷害時",
  poison_tick: "敵人中毒結算時",
  counter: "觸發反擊時",
  discard: "效果棄牌時",
  exhaust: "卡牌消耗時",
};

function formatStackName(key: string): string {
  return STACK_LABEL[key] ?? key;
}

function formatCond(cond: EffectCond): string {
  if ("stack" in cond) return `${formatStackName(cond.stack)}至少 ${cond.min}`;
  if ("target" in cond) {
    const label = DEBUFF_LABEL[cond.target];
    return cond.min && cond.min > 1 ? `目標${label}至少 ${cond.min}` : `目標處於${label}`;
  }
  if ("hpBelow" in cond) return `生命低於 ${cond.hpBelow}%`;
  if ("played" in cond) return `本回合已打出 ${cond.played} 張牌`;
  return "手牌為空";
}

function formatEffect(effect: Effect): string {
  switch (effect.kind) {
    case "stance":return effect.stance==="calm"?"進入定心":effect.stance==="wrath"?"進入破勢":"退出姿態";
    case "insight":return `明悟 +${effect.amount}`;
    case "construct_deploy":return "裝配"+{wood:"木衛",lantern:"靈燈",wheel:"風輪"}[effect.construct];
    case "construct_release":return "引動前"+(effect.count??1)+"機關";
    case "construct_tune":return "機巧+"+effect.amount;
    case "construct_expand":return "擴充機關槽";
    case "construct_rotate":return "轉陣";
    case "damage":
      return effect.hits && effect.hits > 1
        ? `造成 ${effect.amount}×${effect.hits} 點傷害`
        : `造成 ${effect.amount} 點傷害`;
    case "damage_all":
      return effect.hits && effect.hits > 1
        ? `對全敵造成 ${effect.amount}×${effect.hits} 點傷害`
        : `對全敵造成 ${effect.amount} 點傷害`;
    case "block":
      return `獲得 ${effect.amount} 點護體`;
    case "heal":
      return `回復 ${effect.amount} 點生命`;
    case "draw":
      return `抽 ${effect.amount} 張牌`;
    case "gain_qi":
      return `獲得 ${effect.amount} 點真氣`;
    case "apply":
      return `${effect.to === "all_enemies" ? "全敵" : "施加"}${DEBUFF_LABEL[effect.status]} ${effect.amount}`;
    case "strength":
      return `氣勢 ${effect.amount >= 0 ? `+${effect.amount}` : effect.amount}`;
    case "cleanse":
      return "淨化負面狀態";
    case "steal":
      return "竊取目標物品";
    case "counter":
      return `獲得 ${effect.amount} 點反擊`;
    case "summon_gu":
      return `召喚 ${effect.amount} 隻蠱蟲`;
    case "fly_sword":
      return `喚出 ${effect.amount} 道飛劍`;
    case "revive":
      return `復甦並回復 ${effect.amount} 點生命`;
    case "combo_gauge":
      return `合擊計量 +${effect.amount}`;
    case "self_damage":
      return effect.percent ? `自損 ${effect.amount}% 生命` : `自損 ${effect.amount} 點生命`;
    case "end_turn":
      return "結束本回合";
    case "add_card":
      return `加入 ${effect.count ?? 1} 張牌`;
    case "upgrade_hand":
      return "升級手牌";
    case "stack":
      return `${formatStackName(effect.key)} ${effect.amount >= 0 ? `+${effect.amount}` : effect.amount}`;
    case "gain_coins":
      return `獲得 ${effect.amount} 文`;
    case "spend_coins":
      return `消耗 ${effect.amount} 文`;
    case "detonate":
      return `引爆中毒 ×${effect.multiplier}`;
    case "execute":
      return `斬殺低於 ${effect.below}% 生命敵人`;
    case "capture":
      return `收妖低於 ${effect.below}% 生命敵人`;
    case "discard":
      return effect.mode === "hand" ? "棄掉全部手牌" : `隨機棄 ${effect.amount ?? 1} 張牌`;
    case "recall":
      return `從${effect.from === "exhaust" ? "消耗堆" : "棄牌堆"}取回 ${effect.count} 張牌`;
    case "keep_block":
      return "護體保留至下回合";
    case "purge":
      return `消耗狀態牌，每張 +${effect.blockEach} 護體`;
    case "if": {
      const thenText = effect.then.map(formatEffect).join("、");
      return `若${formatCond(effect.cond)}：${thenText}`;
    }
  }
}

function formatTrigger(trigger: Trigger): string {
  let when = TRIGGER_ON_LABEL[trigger.on];
  if (trigger.on === "play") {
    const parts: string[] = [];
    if (trigger.element) parts.push(`${ELEMENT_LABEL[trigger.element]}系`);
    parts.push(trigger.type ? CARD_TYPE_LABEL[trigger.type] : "卡牌");
    when = trigger.every && trigger.every > 1
      ? `每打出 ${trigger.every} 張${parts.join("")}`
      : `每次打出${parts.join("")}`;
  } else if (trigger.every && trigger.every > 1) {
    when = `每第 ${trigger.every} 次${when}`;
  }

  const effectsText = trigger.effects.map(formatEffect).join("、");
  return effectsText ? `${when}：${effectsText}` : when;
}

function describePowerRule(power: ActivePower,db?:ContentDb): string {
  if (!power.triggers.length) return db?.cards[power.id]?.effects.some(e=>e.kind==="keep_block")?"本場戰鬥護體在回合開始時不清除。":"常駐心法效果生效中";
  return power.triggers.map(t=>db&&power.id.startsWith("tr_v4_")?compactV4Trigger(t,db):formatTrigger(t)).join("；");
}

function pickFallbackGlyph(power: ActivePower): TrialIconName {
  const firstEffect = power.triggers[0]?.effects[0];
  if (!firstEffect) return "charge";
  if (firstEffect.kind === "damage" || firstEffect.kind === "damage_all" || firstEffect.kind === "fly_sword") {
    return "attack";
  }
  if (firstEffect.kind === "block" || firstEffect.kind === "keep_block" || firstEffect.kind === "counter") {
    return "block";
  }
  if (firstEffect.kind === "apply" || firstEffect.kind === "detonate") {
    return "debuff";
  }
  if (firstEffect.kind === "draw" || firstEffect.kind === "recall") {
    return "event";
  }
  return "charge";
}

function groupCardPowers(powers: readonly ActivePower[]): GroupedPower[] {
  const groups: GroupedPower[] = [];
  const indexById = new Map<string, number>();

  for (const power of powers) {
    if (power.source !== "card") continue;
    const existingIndex = indexById.get(power.id);
    if (existingIndex === undefined) {
      indexById.set(power.id, groups.length);
      groups.push({ id: power.id, name: power.name, count: 1, power });
    } else {
      groups[existingIndex]!.count += 1;
    }
  }

  return groups;
}

function TrialPowerArt({
  id,
  fallback,
  className = "",
}: {
  id: string;
  fallback: TrialIconName;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [id]);

  return (
    <span className={`trial-power-art ${className}`.trim()} aria-hidden="true">
      {failed ? (
        <TrialIcon name={fallback} />
      ) : (
        <img
          src={`/assets/trial-v1/powers/${id}.webp`}
          alt=""
          draggable={false}
          onError={() => setFailed(true)}
        />
      )}
    </span>
  );
}

export function TrialPowerBar({ powers, disabled = false, db }: TrialPowerBarProps) {
  const groups = groupCardPowers(powers);
  const [openId, setOpenId] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const barRef = useRef<HTMLElement | null>(null);
  const disclosureId = useId();

  const pages = groups.length > 3 ? Math.ceil(groups.length / 2) : 1;
  const currentPage = Math.min(page, pages - 1);
  const shown = pages > 1 ? groups.slice(currentPage * 2, currentPage * 2 + 2) : groups;
  const activeGroup = openId ? groups.find((g) => g.id === openId) ?? null : null;

  useEffect(() => {
    if (!openId) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!barRef.current?.contains(e.target as Node)) setOpenId(null);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenId(null);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [openId]);

  useEffect(() => {
    if (disabled || (openId && !groups.some((g) => g.id === openId))) {
      setOpenId(null);
    }
  }, [disabled, groups, openId]);

  if (!groups.length) return null;

  return (
    <section className="trial-power-bar" ref={barRef} aria-label="已啟動心法">
      <div className="trial-power-strip">
        {shown.map((group) => {
          const isOpen = activeGroup?.id === group.id;
          const fallback = pickFallbackGlyph(group.power);
          const countLabel = group.count > 1 ? `，共 ${group.count} 層` : "";
          return (
            <button
              key={group.id}
              type="button"
              className="trial-power-btn"
              data-active-power={group.id}
              data-power-count={group.count}
              aria-label={`${group.name}${countLabel}`}
              aria-expanded={isOpen}
              aria-controls={isOpen ? disclosureId : undefined}
              disabled={disabled}
              onClick={() => setOpenId(isOpen ? null : group.id)}
            >
              <TrialPowerArt id={group.id} fallback={fallback} />
              {group.count > 1 ? (
                <span className="trial-power-count" aria-hidden="true">
                  ×{group.count}
                </span>
              ) : null}
              <span className="trial-power-sr">{group.name}</span>
            </button>
          );
        })}

        {pages > 1 ? (
          <button
            type="button"
            className="trial-power-btn trial-power-more"
            aria-label={`更多心法，第 ${currentPage + 1}/${pages} 頁，共 ${groups.length} 項`}
            disabled={disabled}
            onClick={() => {
              setOpenId(null);
              setPage((currentPage + 1) % pages);
            }}
          >
            <b>{currentPage === 0 ? `+${groups.length - 2}` : `${currentPage + 1}/${pages}`}</b>
          </button>
        ) : null}
      </div>

      {activeGroup ? (
        <div
          id={disclosureId}
          className="trial-power-disclosure"
          role="region"
          aria-label={`${activeGroup.name} 心法規則`}
        >
          <TrialPowerArt
            id={activeGroup.id}
            fallback={pickFallbackGlyph(activeGroup.power)}
            className="trial-power-art-lg"
          />
          <div className="trial-power-copy">
            <div className="trial-power-heading">
              <strong>{activeGroup.name}</strong>
              {activeGroup.count > 1 ? (
                <span className="trial-power-stacks">×{activeGroup.count}</span>
              ) : null}
            </div>
            <p>{describePowerRule(activeGroup.power,db)}</p>
          </div>
          <button
            type="button"
            className="trial-power-close"
            aria-label="關閉心法說明"
            onClick={() => setOpenId(null)}
          >
            ×
          </button>
        </div>
      ) : null}
    </section>
  );
}
