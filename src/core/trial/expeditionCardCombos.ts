import type { CardDef, CardInstance } from "../types";

// Single source of truth for expedition-only card combos.
// Overrides are returned as a map of ONLY altered cards; callers overlay it on the base card table.
// Base effects are reused in their original order. Combo behavior is expressed solely with native effects:
//   stack    -> adds key:amount to the player's stacks
//   damage.per -> bonus damage per stack of key (applied to EACH hit); consume:true clears the stack in-engine
//   detonate -> poison burst; base ash already clears target poison, so it is left untouched.
// No new card IDs and no art/cost/metadata changes: every other field is spread from the base card.

type Build = "blade" | "talisman";
type Effect = CardDef["effects"][number];

const EDGE = "trial_edge";
const INK = "trial_ink";



// Append a stack effect after all base effects so base ordering is unchanged.
const withStackAfter = (key: string, amount: number) => (base: CardDef): CardDef => ({
  ...base,
  effects: [...base.effects.map((e) => ({ ...e })), { kind: "stack", key, amount } as Effect],
});

// Add a per-stack bonus to the first damage effect only; ordering stays intact.
// The engine consumes the stack after the damage resolves (after all hits, before any later detonate).
const withPerOnDamage = (key: string, amount: number) => (base: CardDef): CardDef => {
  let done = false;
  const effects = base.effects.map((e) => {
    if (!done && e.kind === "damage") {
      done = true;
      return { ...e, per: { key, amount, consume: true } } as Effect;
    }
    return { ...e };
  });
  return { ...base, effects };
};

const OVERRIDES: Record<string, (base: CardDef) => CardDef> = {
  // Blade: setups build edge, split pays it off.
  tr_gust: withStackAfter(EDGE, 1),
  tr_open: withStackAfter(EDGE, 2),
  tr_split: withPerOnDamage(EDGE, 2),
  // Talisman: poison setups build ink, ash pays it off before detonating.
  tr_ink: withStackAfter(INK, 1),
  tr_flare: withStackAfter(INK, 2),
  tr_ash: withPerOnDamage(INK, 3),
};

export function expeditionCardOverrides(cards: Record<string, CardDef>): Record<string, CardDef> {
  const out: Record<string, CardDef> = {};
  for (const [id, override] of Object.entries(OVERRIDES)) {
    const base = cards[id];
    if (base) out[id] = override(base);
  }
  return out;
}

const PAYOFF: Record<Build, string> = { blade: "tr_split", talisman: "tr_ash" };
const SETUP: Record<Build, string> = { blade: "tr_gust", talisman: "tr_ink" };

// Three distinct offers from a seeded (pre-shuffled) pool.
// Missing payoff (if in pool) is guaranteed in the first row; otherwise a missing setup is.
// Once both are owned, the first three shuffled ids are kept so off-build defense/pivots stay real choices.
export function expeditionRewardChoices(
  shuffledIds: readonly string[],
  deck: readonly CardInstance[],
  build: Build,
): string[] {
  const owned = new Set(deck.map(c=>c.defId));
  const pool = new Set(shuffledIds);
  const payoff = PAYOFF[build];
  const setup = SETUP[build];

  let forced: string | undefined;
  if (!owned.has(payoff) && pool.has(payoff)) forced = payoff;
  else if (!owned.has(setup) && pool.has(setup)) forced = setup;

  const picks: string[] = [];
  if (forced) picks.push(forced);
  for (const id of shuffledIds) {
    if (picks.length >= 3) break;
    if (!picks.includes(id)) picks.push(id);
  }
  return picks;
}
