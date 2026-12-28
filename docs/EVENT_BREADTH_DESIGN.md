# 1.41 Event breadth set: six act-specific deck decisions (core only, UI not enabled)

2026-12-28. Core + tests only. Not wired to any UI, art, APK or store; no new-game option creates the flag yet. No original-parity score is claimed.

## Why
The 1.35 "choice" events (忘川刻盤／雙影鏡台／破碑指路) are one pool for all acts and mostly buy an upgrade/copy/removal with gold or HP. The 1.40 reward audit showed pick/skip matters; these events add decisions where **the card you spend is the price** (a deck slot, an archetype, or a starter), so the answer depends on the deck you built.

## Opt-in and compatibility
- `expedition.eventBreadthSet:"breadth"`, 15th `createTrial` argument. Independent of `eventSet:"choice"` and of every other flag.
- Fresh runs only; `createTrial` throws unless mode=expedition, class v3, pool v5/v6/v7. Absent field = every older run, golden trace and save behave exactly as before (the event branch in `run.ts` returns null and falls through to the choice/legacy handlers).
- Snapshot: `eventBreadthSet` is `z.literal("breadth").optional()`; a checkpoint carrying it is rejected without class v3 + pool v5+. No other save field was added; the event is recomputed from (seed, map seed, node), so a mid-event reload shows the identical event.
- Precedence at an event node: breadth roll first (salt `breadth-events-1`, 50%); on a miss the older choice set / legacy act event applies as before.
- Selection never touches the battle RNG. Replacement cards depend on node + the chosen card's **defId** (not uid), so previews are exact and cycling through other cards cannot fish for a better result; two copies of the same card always give the same outcome.
- `previewBreadthEvent` is pure and is the single implementation `applyBreadthEvent` commits, so preview == commit by construction (also tested). Cancel = do not dispatch; state is untouched. `phase` returns to `route` after commit, so a repeat dispatch throws (no duplicate reward). Deck must stay above 7 cards for any removal.
- Integrated through fresh opt-in setup and dedicated v5/v6/v7 breadth slots. The breadth view takes precedence over existing choice/legacy handlers; exact resource, card, relic and potion previews appear before confirmation.

## The six events (two per act)
| Act | id | Aid | Risk | Opportunity cost |
|---|---|---|---|---|
| 1 | `trialb_gravemound` 斷劍冢 | −4 HP: a starter/common card becomes a fixed uncommon of your class/neutral | sell any card for gold by rarity (8/16/28/42, +8 if upgraded) | Which starter you lose (strike vs guard) shapes the opening; selling thins the deck but costs a real card |
| 1 | `trialb_shrine` 祖師牌位 | give one card, receive the node's fixed relic (blocked at relic cap) | −6 HP: the node's fixed potion (needs a free slot), deck untouched | A relic costs a deck slot; potion costs HP |
| 2 | `trialb_cauldron` 煉丹爐 | one-for-two: remove a card, upgrade the first two other upgradable cards | −9 HP: upgrade the chosen card | Thinning plus two upgrades versus keeping every card |
| 2 | `trialb_library` 藏經閣 | −34 gold: copy a card (keeps upgrade) | −8 HP: split an upgradable card into one upgraded + one plain copy (deck +1) | Copy a finished card (gold) or dilute one into a pair (HP) |
| 3 | `trialb_eclipse_altar` 蝕月祭壇 | −8 HP: card → a fixed rare of your class/neutral | −12 HP: upgrade the chosen card and every same-name unupgraded copy | Gamble a card for a rare, or reward a deck stacked with basics |
| 3 | `trialb_starmap` 星軌棋局 | −20 gold: card → another card of the **same archetype and rarity** (focus) | −6 HP: card → same rarity, **different archetype** (pivot) | Commit to the build or pivot it; upgrade of the old card is lost |

Resources touched: HP, gold, deck, relics, potions only (no max-HP change; HP can never drop below 1).

## Tests (`tests/core/expeditionBreadthEvents.test.ts`, 27 cases)
Opt-in rejection (class v3 / pool / short mode), determinism and independence from the choice set, 200 seeds × 3 acts selection coverage (all six reached, each act only its own two, hit rate 40–60%), per-event aid/risk (12 branches): preview==commit, preview leaves state byte-identical, commit deterministic, repeat throws, unique uids, snapshot round-trip before and after; branch-specific resources (HP/gold/relic cap/potion slots/deck floor/same-name upgrades/rarity and archetype of replacements); class scope across v5/v6/v7 (blade/mechanist/martial); strict checkpoint rejection and mid-event reload; old run without the flag.

## Scene / art briefs (Chinese ink-wash thick-paint style, same as `/assets/trial-v1/events/<id>.webp`, 16:9 horizontal, no text)
1. **斷劍冢**: a windy hillside mound bristling with snapped swords, a hooded gravekeeper holding one clean blade out across the mound, dusk copper light, rust reds.
2. **祖師牌位**: dim shrine hall, rows of blank ancestral tablets, incense smoke curling toward a lacquer box with a faint jade glow, an offered folded card on the altar.
3. **煉丹爐**: a bronze cauldron under a cliff awning, red fire through the vents, a young attendant lifting two glowing pills from tongs, stacked scrolls feeding the flame.
4. **藏經閣**: lantern-lit library tower, a monk copying with a brush at a long desk, two identical scrolls drying side by side, one with a faint gold border.
5. **蝕月祭壇**: night altar under a darkened red-rimmed moon, stone slots shaped like cards, one slot glowing violet with a rare card hovering above it.
6. **星軌棋局**: a floating star-chart disc over a still pool, glowing orbit lines, a hand moving a jade chess stone from one orbit to a branching one, cool blue-gold.

## Checkpoint API (`src/core/trial/expeditionCheckpoint.ts`, tests `tests/core/expeditionBreadthCheckpoint.test.ts`)
Breadth runs persist in isolated slots, one per pool: `swordcard.expedition.v5pool.breadth.v1`, `...v6pool.breadth.v1`, `...v7pool.breadth.v1`. Same settled-snapshot format (`{version:2,state}`) as the other pool slots.
- Generic: `persistExpeditionBreadthSnapshot(db,storage,state,pool)`, `loadExpeditionBreadthCheckpoint(db,storage,pool)`, `clearExpeditionBreadthCheckpoint(storage,pool)` with `pool: "v5"|"v6"|"v7"`.
- Typed: `persist|load|clearExpeditionV{5,6,7}Breadth…` (e.g. `loadExpeditionV6BreadthCheckpoint(db,storage)`).
- Persist returns false (writes nothing, keeps any existing slot) unless `expedition.poolSet===pool`, `eventBreadthSet==="breadth"`; terminal won/lost is written as a non-resumable record before clear to prevent an old run resurfacing if removeItem fails. Load returns null on any mismatch, terminal state, corrupt/oversized data or storage error; clear returns false on storage error.
- The legacy v1/v4/v5/v6/v7 persist/load/clear functions are unchanged and never touch the breadth keys.
- TrialScreen and trialBreadthRouting now choose the dedicated breadth slot automatically; existing legacy slots remain independent.

## Limits
Balance numbers (costs, 50% frequency, sell prices) remain first-pass; natural full-run balance, subjective gameplay parity with Slay the Spire, physical Android/touch latency/audio and formal release acceptance remain unverified.


Legacy v5/v6/v7 checkpoint API rejects the new breadth flag for both persistence and loading, protecting a prior slot even if the caller mistakenly uses its legacy API. Non-breadth behavior remains unchanged.

## Integrated verification (2026-12-29, 1.41 development)
- Actual Claude core/checkpoint and AGY UI/art work; six original 1344x756 WebP scenes visually inspected for a consistent dark ink/copper palette.
- Full Vitest: 85 files passed, 2 skipped; 631 tests passed, 2 skipped (1032.70s). Typecheck passed. No game-code changes after that full run.
- Actual Edge/Playwright mobile touch fixtures: 667x375 gravemound transform (50 to 46 HP), 844x390 shrine potion (50 to 44 HP). Confirm exactly matched the pure core result; cancel left the checkpoint byte-equivalent at the state level; reload retained the outcome; five separate v5/v6/v7 legacy/breadth slots remained unchanged. Both confirm buttons 92x44 CSS pixels; no page errors.
- Visual review revealed the original card and new card stacked vertically and clipped by the footer. Corrected only breadth pair flex direction; repeated both live touch scenarios successfully. At 667x375 both full cards now display side by side, each 97.5x139.28 CSS px, wholly inside the dialog. Review of refixed screenshot confirmed the visible card names, cost, rules, arrows and confirm controls. Existing legacy preview style preserved.
- These fixture tests are not live natural full expeditions or physical-device acceptance, and do not establish overall 90% parity.

## Art SHA-256 (original AGY outputs converted to WebP)
- trialb_gravemound.webp: 9dc8583faac9a4bccf567ba0d2ccdcbb2214fe3253b32b77d2c9c978d780f1fc
- trialb_shrine.webp: 04d881675d2969ef74d92e25d9ea0622e195cdf9e754e4a4d521241b43f99bf2
- trialb_cauldron.webp: 7954bbbc28cc3b6be5c20d6110a15f40dbaa88fd04b1156279c7328ce68759d5
- trialb_library.webp: caec675c8b0cdf37f3d9650b494cb57e68da4abe4ce0172759b84653da18205d
- trialb_eclipse_altar.webp: 0d18f9562694bf09d1b4b36f26dcd87722092b7863552bfc45dd2a87e3e486d9
- trialb_starmap.webp: c4989f07b834d1104af2da625ab5444215b23f325f81451569b802328deb5c35