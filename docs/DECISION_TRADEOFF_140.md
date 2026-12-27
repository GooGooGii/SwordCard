# SwordCard 1.40 matched-state reward decision audit

2026-12-28: Claude Code Sonnet authored this audit; Dot strengthened sample count, lost-path prefix and immediate reward checks and independently passed 3 tests (19.43s) and typecheck (exit 0). No game rules changed.

Actual shipped flags: `createTrial(GAME_DB, seed, build, "expedition", 0, "v2", "v2", "epic", "v3", poolSet, "choice", "variety", "variety", "expanded")`. Blade/talisman use pool v5 with expansion-v5 pilot; martial true v7 with expansion-v7 pilot. Four seeded exact pre-reward snapshots, all three real offers + skip, elite and safer fixed routes through row 4, 32 arms replayed twice (64 deterministic replays). Not the legacy v5 baseline.

| Class / seed | Pre-reward HP | Choices | Elite end HP | Safer end HP |
|---|---|---|---|---|
| blade/42 | 62/62 | tr_xp_b_unearth, tr_v4_b_sacrifice, tr_v4_b_meteor, skip | 41/62, 38/62, 47/62, 35/62 | 62/62, 62/62, 62/62, 59/62 |
| blade/43 | 62/62 | tr_bloodedge, tr_v4_b_ironclad, tr_v4_b_gather, skip | 33/62, 50/62, 40/62, 52/62 | 46/62, 54/62, 56/62, 55/62 |
| talisman/42 | 59/60 | tr_v5_t_exchange, tr_v4_t_pin, tr_xp_t_stain, skip | 28/60, 42/60, 29/60, 23/60 | 56/60, 56/60, 56/60, 56/60 |
| martial/42 | 62/62 | tr_v7_a_calm, tr_xp_a_penance, tr_v7_a_flurry, skip | 52/62, 37/62, 48/62, 45/62 | 61/62, 61/62, 61/62, 59/62 |

All arms survived to row 4. Reward choices alter risk: blade 43 skip has higher elite-route end HP than every offer, whereas talisman 42 skip has the lowest. Safer routes sometimes tie; HP alone is not card quality, gold, relics or consumables. Four samples do not prove human fun, win rates, balance, 90% original parity, or true Android performance. Reference target: meaningful pick/skip and route risk tradeoffs in Slay the Spire, not equal numerical HP.

## Evidence by seed

### 快劍 (blade, expansion flags v5 pool) seed 42

Pre-reward: {"hp": "62/62", "maxHp": 62, "gold": 16, "floor": 1, "deck": ["tr_class_b_store", "tr_guard", "tr_guard", "tr_guard", "tr_guard", "tr_gust", "tr_strike", "tr_strike", "tr_strike", "tr_strike"], "relics": ["class_blade_charm"], "potions": [null, null, null], "path": ["1:0"], "nextUid": 11}

Paths: {"held": ["battle", "event", "battle", "elite"], "safer": ["battle", "event", "shop", "battle"], "heldIds": ["1:0", "2:0", "3:0", "4:0"], "saferIds": ["1:0", "2:0", "3:1", "4:1"]}

Offers: [{"id": "tr_xp_b_unearth", "name": "拾遺劍", "cost": 1, "type": "skill", "rarity": "uncommon", "archetype": "edge", "immediateDamage": 0, "persistent": false, "partnersInDeck": 1}, {"id": "tr_v4_b_sacrifice", "name": "捨身", "cost": 0, "type": "attack", "rarity": "uncommon", "archetype": "blood", "immediateDamage": 9, "persistent": false, "partnersInDeck": 0}, {"id": "tr_v4_b_meteor", "name": "流星趕月", "cost": 1, "type": "attack", "rarity": "uncommon", "archetype": "tempo", "immediateDamage": 4, "persistent": false, "partnersInDeck": 1}]

- held / tr_xp_b_unearth 拾遺劍: HP 41/62, gold 61, relics ['class_blade_charm', 'furnace'], potions ['tr_potion_rupture', 'tr_potion_cleanse', None], deck size 13; route. Fights: 3:0 battle:62->59 turns=5 potions=[] opening=[tr_class_b_store,tr_guard,tr_gust,tr_strike,tr_strike] won; 4:0 elite:59->41 turns=5 potions=[] opening=[tr_guard,tr_strike,tr_strike,tr_v4_b_sacrifice,tr_xp_b_unearth] won
- safer / tr_xp_b_unearth 拾遺劍: HP 62/62, gold 17, relics ['class_blade_charm'], potions ['tr_potion_rupture', None, None], deck size 12; route. Fights: 4:1 battle:62->62 turns=2 potions=[] opening=[tr_class_b_store,tr_guard,tr_strike,tr_strike,tr_v4_b_rout] won
- held / tr_v4_b_sacrifice 捨身: HP 38/62, gold 61, relics ['class_blade_charm', 'furnace'], potions ['tr_potion_rupture', 'tr_potion_cleanse', None], deck size 13; route. Fights: 3:0 battle:62->56 turns=4 potions=[] opening=[tr_class_b_store,tr_guard,tr_gust,tr_strike,tr_strike] won; 4:0 elite:56->38 turns=4 potions=[] opening=[tr_guard,tr_strike,tr_strike,tr_v4_b_sacrifice,tr_v4_b_sacrifice] won
- safer / tr_v4_b_sacrifice 捨身: HP 62/62, gold 17, relics ['class_blade_charm'], potions ['tr_potion_rupture', None, None], deck size 12; route. Fights: 4:1 battle:62->62 turns=2 potions=[] opening=[tr_class_b_store,tr_guard,tr_strike,tr_strike,tr_v4_b_rout] won
- held / tr_v4_b_meteor 流星趕月: HP 47/62, gold 61, relics ['class_blade_charm', 'furnace'], potions ['tr_potion_rupture', 'tr_potion_cleanse', None], deck size 13; route. Fights: 3:0 battle:62->59 turns=4 potions=[] opening=[tr_class_b_store,tr_guard,tr_gust,tr_strike,tr_strike] won; 4:0 elite:59->47 turns=4 potions=[] opening=[tr_guard,tr_strike,tr_strike,tr_v4_b_meteor,tr_v4_b_sacrifice] won
- safer / tr_v4_b_meteor 流星趕月: HP 62/62, gold 17, relics ['class_blade_charm'], potions ['tr_potion_rupture', None, None], deck size 12; route. Fights: 4:1 battle:62->62 turns=2 potions=[] opening=[tr_class_b_store,tr_guard,tr_strike,tr_strike,tr_v4_b_rout] won
- held / skip: HP 35/62, gold 61, relics ['class_blade_charm', 'furnace'], potions ['tr_potion_rupture', 'tr_potion_cleanse', None], deck size 11; route. Fights: 3:0 battle:62->53 turns=4 potions=[] opening=[tr_guard,tr_guard,tr_gust,tr_strike,tr_strike] won; 4:0 elite:53->35 turns=5 potions=[] opening=[tr_class_b_store,tr_guard,tr_strike,tr_strike,tr_v4_b_sacrifice] won
- safer / skip: HP 59/62, gold 17, relics ['class_blade_charm'], potions ['tr_potion_rupture', None, None], deck size 11; route. Fights: 4:1 battle:62->59 turns=2 potions=[] opening=[tr_class_b_store,tr_guard,tr_gust,tr_strike,tr_v4_b_rout] won

### 快劍 (blade, expansion flags v5 pool) seed 43

Pre-reward: {"hp": "62/62", "maxHp": 62, "gold": 16, "floor": 1, "deck": ["tr_class_b_store", "tr_guard", "tr_guard", "tr_guard", "tr_guard", "tr_gust", "tr_strike", "tr_strike", "tr_strike", "tr_strike"], "relics": ["class_blade_charm"], "potions": [null, null, null], "path": ["1:0"], "nextUid": 11}

Paths: {"held": ["battle", "battle", "battle", "elite"], "safer": ["battle", "battle", "camp", "battle"], "heldIds": ["1:0", "2:1", "3:1", "4:1"], "saferIds": ["1:0", "2:0", "3:0", "4:0"]}

Offers: [{"id": "tr_bloodedge", "name": "燃血一劍", "cost": 1, "type": "attack", "rarity": "uncommon", "archetype": "blood", "immediateDamage": 14, "persistent": false, "partnersInDeck": 0}, {"id": "tr_v4_b_ironclad", "name": "鐵衣", "cost": 1, "type": "power", "rarity": "uncommon", "archetype": "guard", "immediateDamage": 0, "persistent": true, "partnersInDeck": 0}, {"id": "tr_v4_b_gather", "name": "蓄勢", "cost": 1, "type": "skill", "rarity": "common", "archetype": "edge", "immediateDamage": 0, "persistent": false, "partnersInDeck": 1}]

- held / tr_bloodedge 燃血一劍: HP 33/62, gold 77, relics ['class_blade_charm', 'edge'], potions ['tr_potion_qi', 'tr_potion_qi', None], deck size 13; route. Fights: 2:1 battle:62->57 turns=2 potions=[] opening=[tr_class_b_store,tr_guard,tr_gust,tr_strike,tr_strike] won; 3:1 battle:57->57 turns=3 potions=[] opening=[tr_class_b_store,tr_guard,tr_gust,tr_strike,tr_strike] won; 4:1 elite:57->33 turns=5 potions=[tr_potion_qi] opening=[tr_bloodedge,tr_class_b_store,tr_guard,tr_guard,tr_guard] won
- safer / tr_bloodedge 燃血一劍: HP 46/62, gold 48, relics ['class_blade_charm'], potions ['tr_potion_qi', 'tr_potion_might', None], deck size 12; route. Fights: 2:0 battle:62->51 turns=3 potions=[] opening=[tr_guard,tr_guard,tr_strike,tr_strike,tr_strike] won; 4:0 battle:51->46 turns=2 potions=[] opening=[tr_bloodedge,tr_guard,tr_guard,tr_strike,tr_strike] won
- held / tr_v4_b_ironclad 鐵衣: HP 50/62, gold 77, relics ['class_blade_charm', 'edge'], potions ['tr_potion_qi', 'tr_potion_qi', None], deck size 13; route. Fights: 2:1 battle:62->62 turns=3 potions=[] opening=[tr_class_b_store,tr_guard,tr_gust,tr_strike,tr_strike] won; 3:1 battle:62->62 turns=3 potions=[] opening=[tr_class_b_store,tr_guard,tr_gust,tr_strike,tr_strike] won; 4:1 elite:62->50 turns=7 potions=[tr_potion_qi] opening=[tr_class_b_store,tr_guard,tr_guard,tr_guard,tr_v4_b_ironclad] won
- safer / tr_v4_b_ironclad 鐵衣: HP 54/62, gold 48, relics ['class_blade_charm'], potions ['tr_potion_might', None, None], deck size 12; route. Fights: 2:0 battle:62->54 turns=3 potions=[] opening=[tr_guard,tr_guard,tr_strike,tr_strike,tr_strike] won; 4:0 battle:54->54 turns=3 potions=[tr_potion_qi] opening=[tr_guard,tr_guard,tr_strike,tr_strike,tr_v4_b_ironclad] won
- held / tr_v4_b_gather 蓄勢: HP 40/62, gold 77, relics ['class_blade_charm', 'edge'], potions ['tr_potion_qi', 'tr_potion_qi', 'tr_potion_qi'], deck size 13; route. Fights: 2:1 battle:62->62 turns=3 potions=[] opening=[tr_class_b_store,tr_guard,tr_gust,tr_strike,tr_strike] won; 3:1 battle:62->62 turns=3 potions=[] opening=[tr_class_b_store,tr_guard,tr_gust,tr_strike,tr_strike] won; 4:1 elite:62->40 turns=7 potions=[] opening=[tr_class_b_store,tr_guard,tr_guard,tr_guard,tr_v4_b_gather] won
- safer / tr_v4_b_gather 蓄勢: HP 56/62, gold 48, relics ['class_blade_charm'], potions ['tr_potion_might', None, None], deck size 12; route. Fights: 2:0 battle:62->56 turns=3 potions=[] opening=[tr_guard,tr_guard,tr_strike,tr_strike,tr_strike] won; 4:0 battle:56->56 turns=3 potions=[tr_potion_qi] opening=[tr_guard,tr_guard,tr_strike,tr_strike,tr_v4_b_gather] won
- held / skip: HP 52/62, gold 77, relics ['class_blade_charm', 'edge'], potions ['tr_potion_qi', 'tr_potion_qi', None], deck size 12; route. Fights: 2:1 battle:62->60 turns=3 potions=[] opening=[tr_guard,tr_guard,tr_gust,tr_strike,tr_strike] won; 3:1 battle:60->60 turns=3 potions=[] opening=[tr_guard,tr_gust,tr_strike,tr_strike,tr_strike] won; 4:1 elite:60->52 turns=5 potions=[tr_potion_qi] opening=[tr_class_b_store,tr_guard,tr_guard,tr_gust,tr_strike] won
- safer / skip: HP 55/62, gold 48, relics ['class_blade_charm'], potions ['tr_potion_might', None, None], deck size 11; route. Fights: 2:0 battle:62->59 turns=4 potions=[] opening=[tr_class_b_store,tr_guard,tr_guard,tr_strike,tr_strike] won; 4:0 battle:59->55 turns=1 potions=[tr_potion_qi] opening=[tr_class_b_store,tr_guard,tr_gust,tr_riposte,tr_strike] won

### 符師 (talisman, expansion flags v5 pool) seed 42

Pre-reward: {"hp": "59/60", "maxHp": 60, "gold": 16, "floor": 1, "deck": ["tr_class_t_paper", "tr_class_t_ritual", "tr_guard", "tr_guard", "tr_guard", "tr_guard", "tr_ink", "tr_ink", "tr_raise", "tr_strike"], "relics": ["class_ink_case"], "potions": [null, null, null], "path": ["1:0"], "nextUid": 11}

Paths: {"held": ["battle", "event", "battle", "elite"], "safer": ["battle", "event", "shop", "battle"], "heldIds": ["1:0", "2:0", "3:0", "4:0"], "saferIds": ["1:0", "2:0", "3:1", "4:1"]}

Offers: [{"id": "tr_v5_t_exchange", "name": "移符", "cost": 1, "type": "skill", "rarity": "common", "archetype": "flow", "immediateDamage": 0, "persistent": false, "partnersInDeck": 0}, {"id": "tr_v4_t_pin", "name": "定身符", "cost": 1, "type": "spell", "rarity": "uncommon", "archetype": "control", "immediateDamage": 0, "persistent": false, "partnersInDeck": 0}, {"id": "tr_xp_t_stain", "name": "蝕墨印", "cost": 1, "type": "spell", "rarity": "common", "archetype": "poison", "immediateDamage": 0, "persistent": false, "partnersInDeck": 2}]

- held / tr_v5_t_exchange 移符: HP 28/60, gold 61, relics ['class_ink_case', 'furnace'], potions ['tr_potion_rupture', 'tr_potion_cleanse', None], deck size 11; route. Fights: 3:0 battle:59->43 turns=5 potions=[] opening=[tr_class_t_paper,tr_class_t_ritual,tr_guard,tr_guard,tr_raise] won; 4:0 elite:43->28 turns=5 potions=[] opening=[tr_class_t_paper,tr_class_t_ritual,tr_guard,tr_strike,tr_v5_t_exchange] won
- safer / tr_v5_t_exchange 移符: HP 56/60, gold 17, relics ['class_ink_case'], potions ['tr_potion_rupture', None, None], deck size 13; route. Fights: 4:1 battle:59->56 turns=2 potions=[] opening=[tr_class_t_ritual,tr_guard,tr_guard,tr_ink,tr_v4_t_burn] won
- held / tr_v4_t_pin 定身符: HP 42/60, gold 61, relics ['class_ink_case', 'furnace'], potions ['tr_potion_rupture', 'tr_potion_cleanse', None], deck size 11; route. Fights: 3:0 battle:59->57 turns=5 potions=[] opening=[tr_class_t_paper,tr_class_t_ritual,tr_guard,tr_guard,tr_raise] won; 4:0 elite:57->42 turns=5 potions=[] opening=[tr_class_t_paper,tr_class_t_ritual,tr_guard,tr_strike,tr_v4_t_pin] won
- safer / tr_v4_t_pin 定身符: HP 56/60, gold 17, relics ['class_ink_case'], potions ['tr_potion_rupture', None, None], deck size 13; route. Fights: 4:1 battle:59->56 turns=2 potions=[] opening=[tr_class_t_ritual,tr_guard,tr_guard,tr_ink,tr_v4_t_burn] won
- held / tr_xp_t_stain 蝕墨印: HP 29/60, gold 61, relics ['class_ink_case', 'furnace'], potions ['tr_potion_rupture', 'tr_potion_cleanse', None], deck size 11; route. Fights: 3:0 battle:59->44 turns=5 potions=[] opening=[tr_class_t_paper,tr_class_t_ritual,tr_guard,tr_guard,tr_raise] won; 4:0 elite:44->29 turns=3 potions=[] opening=[tr_class_t_paper,tr_class_t_ritual,tr_guard,tr_strike,tr_xp_t_stain] won
- safer / tr_xp_t_stain 蝕墨印: HP 56/60, gold 17, relics ['class_ink_case'], potions ['tr_potion_rupture', None, None], deck size 13; route. Fights: 4:1 battle:59->56 turns=2 potions=[] opening=[tr_class_t_ritual,tr_guard,tr_guard,tr_ink,tr_v4_t_burn] won
- held / skip: HP 23/60, gold 61, relics ['class_ink_case', 'furnace'], potions ['tr_potion_rupture', 'tr_potion_cleanse', None], deck size 10; route. Fights: 3:0 battle:59->44 turns=4 potions=[] opening=[tr_class_t_paper,tr_guard,tr_guard,tr_guard,tr_raise] won; 4:0 elite:44->23 turns=4 potions=[] opening=[tr_class_t_paper,tr_class_t_ritual,tr_guard,tr_raise,tr_strike] won
- safer / skip: HP 56/60, gold 17, relics ['class_ink_case'], potions ['tr_potion_rupture', None, None], deck size 12; route. Fights: 4:1 battle:59->56 turns=2 potions=[] opening=[tr_class_t_ritual,tr_guard,tr_guard,tr_raise,tr_v4_t_burn] won

### 武僧 (martial, true v7 pool) seed 42

Pre-reward: {"hp": "62/62", "maxHp": 62, "gold": 16, "floor": 1, "deck": ["tr_guard", "tr_guard", "tr_guard", "tr_strike", "tr_strike", "tr_strike", "tr_strike", "tr_v7_a_calm", "tr_v7_a_exit", "tr_v7_a_wrath"], "relics": ["class_martial_ring"], "potions": [null, null, null], "path": ["1:0"], "nextUid": 11}

Paths: {"held": ["battle", "event", "battle", "elite"], "safer": ["battle", "event", "shop", "battle"], "heldIds": ["1:0", "2:0", "3:0", "4:0"], "saferIds": ["1:0", "2:0", "3:1", "4:1"]}

Offers: [{"id": "tr_v7_a_calm", "name": "入定", "cost": 1, "type": "skill", "rarity": "common", "archetype": "flow", "immediateDamage": 0, "persistent": false, "partnersInDeck": 2}, {"id": "tr_xp_a_penance", "name": "苦禪", "cost": 1, "type": "skill", "rarity": "common", "archetype": "insight", "immediateDamage": 0, "persistent": false, "partnersInDeck": 0}, {"id": "tr_v7_a_flurry", "name": "六合棍", "cost": 2, "type": "attack", "rarity": "uncommon", "archetype": "wrath", "immediateDamage": 12, "persistent": false, "partnersInDeck": 1}]

- held / tr_v7_a_calm 入定: HP 52/62, gold 61, relics ['class_martial_ring', 'furnace'], potions ['tr_potion_rupture', 'tr_potion_cleanse', None], deck size 13; route. Fights: 3:0 battle:62->53 turns=3 potions=[] opening=[tr_guard,tr_strike,tr_strike,tr_v7_a_exit,tr_v7_a_wrath] won; 4:0 elite:53->52 turns=6 potions=[] opening=[tr_guard,tr_strike,tr_strike,tr_v7_a_calm,tr_v7_a_protect] won
- safer / tr_v7_a_calm 入定: HP 61/62, gold 17, relics ['class_martial_ring'], potions ['tr_potion_rupture', None, None], deck size 13; route. Fights: 4:1 battle:62->61 turns=2 potions=[] opening=[tr_guard,tr_strike,tr_strike,tr_v7_a_exit,tr_v7_a_thrust] won
- held / tr_xp_a_penance 苦禪: HP 37/62, gold 61, relics ['class_martial_ring', 'furnace'], potions ['tr_potion_rupture', 'tr_potion_cleanse', None], deck size 13; route. Fights: 3:0 battle:62->53 turns=3 potions=[] opening=[tr_guard,tr_strike,tr_strike,tr_v7_a_exit,tr_v7_a_wrath] won; 4:0 elite:53->37 turns=7 potions=[] opening=[tr_guard,tr_strike,tr_strike,tr_v7_a_protect,tr_xp_a_penance] won
- safer / tr_xp_a_penance 苦禪: HP 61/62, gold 17, relics ['class_martial_ring'], potions ['tr_potion_rupture', None, None], deck size 13; route. Fights: 4:1 battle:62->61 turns=2 potions=[] opening=[tr_guard,tr_strike,tr_strike,tr_v7_a_exit,tr_v7_a_thrust] won
- held / tr_v7_a_flurry 六合棍: HP 48/62, gold 61, relics ['class_martial_ring', 'furnace'], potions ['tr_potion_rupture', 'tr_potion_cleanse', None], deck size 13; route. Fights: 3:0 battle:62->55 turns=3 potions=[] opening=[tr_guard,tr_strike,tr_strike,tr_v7_a_exit,tr_v7_a_wrath] won; 4:0 elite:55->48 turns=5 potions=[] opening=[tr_guard,tr_strike,tr_strike,tr_v7_a_flurry,tr_v7_a_protect] won
- safer / tr_v7_a_flurry 六合棍: HP 61/62, gold 17, relics ['class_martial_ring'], potions ['tr_potion_rupture', None, None], deck size 13; route. Fights: 4:1 battle:62->61 turns=2 potions=[] opening=[tr_guard,tr_strike,tr_strike,tr_v7_a_exit,tr_v7_a_thrust] won
- held / skip: HP 45/62, gold 61, relics ['class_martial_ring', 'furnace'], potions ['tr_potion_rupture', 'tr_potion_cleanse', None], deck size 12; route. Fights: 3:0 battle:62->55 turns=3 potions=[] opening=[tr_guard,tr_guard,tr_strike,tr_strike,tr_v7_a_wrath] won; 4:0 elite:55->45 turns=7 potions=[] opening=[tr_guard,tr_strike,tr_strike,tr_v7_a_exit,tr_v7_a_protect] won
- safer / skip: HP 59/62, gold 17, relics ['class_martial_ring'], potions ['tr_potion_rupture', None, None], deck size 12; route. Fights: 4:1 battle:62->59 turns=2 potions=[] opening=[tr_guard,tr_strike,tr_v7_a_exit,tr_v7_a_thrust,tr_v7_a_wrath] won

## Reproduce

```sh
npx vitest run tests/core/expeditionDecisionTradeoffV7.test.ts --reporter=verbose
npm run typecheck
```

Extend holdout seeds before tuning. Physical-phone full run, audio/animation and subjective enjoyment remain outstanding.

Full-suite first run: 575 passed, 7 timed out (not assertion failures), 2 skipped. Independent full rerun with --maxWorkers=2 --testTimeout=120000: 582 passed, 2 skipped.
