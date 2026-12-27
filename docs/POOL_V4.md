# POOL-V4-001｜1.32 選用 v4 牌池（Phase A，核心）

狀態：**1.32 Phase A 核心、介面、原創美術與首輪平衡完成；Phase B 手選牌／減費及實體 Android 驗收尚未完成。**

- 卡牌 id／名稱／類型／稀有度／美術路徑／衍生牌：[`POOL_V4_ASSETS.json`](POOL_V4_ASSETS.json)（唯一清單，測試會比對它和程式資料完全一致）。
- 牌資料：`src/core/trial/expeditionPoolV4Cards.ts`；獎勵／商店／移除：`src/core/trial/expeditionPoolV4.ts`；新效果：`src/core/battle/effectsV4.ts`。

## 範圍與隔離

- 只新增選項 `expedition.poolSet:"v4"`，且必須搭配角色遠征 `classSet:"v3"`。沒有這個欄位的存檔、重播、舊模式完全照舊。
- 舊牌定義一張都沒改（斬浪／墨雨等 v3 旗艦牌照舊，v4 另外提供新牌）。
- 新的引擎機制只在 `battle.v4` 存在時才會生效（只有 v4 遠征會設定）：觸發預算、保留格擋、本回合計數。舊戰鬥不會產生 `v4` 欄位。
- 回歸鎖：`tests/core/fixtures/expeditionGolden131.json` 在**改核心前**用未動過的 1.31 擷取，共 480 列：所有 golden 設定＋epic33（72 列）＋3 種選牌策略（24 列）。golden130 也不變。兩者在改動後仍逐位元相同。

## 卡牌（實際數量）

| 池 | 普通 | 罕見 | 稀有 | 合計 |
|---|---|---|---|---|
| 刀（blade：edge 劍氣／guard 守勢／tempo 快劍／blood 破軍＋recall 次要） | 8 | 8 | 6 | 22 |
| 符（talisman：poison 毒／ink 墨燼／flow 流符／control 控） | 7 | 8 | 4 | 19 |
| 中立（兩職業，約 20% 獎勵格） | 5 | 4 | 4 | 13 |
| 衍生牌（只在戰鬥中產生、不掉落） | | | | 2 |

規畫書寫的 8/10/4 分配與實際不同，以上表為準。所有牌 id 為 `tr_v4_<key>`，美術是 `/assets/trial-v1/pool-v4/<key>.webp`。

## 新機制（全部確定性、不需要玩家另外選擇）

| 機制 | 說明 |
|---|---|
| `if {cond,then,else?}` | 條件：自身疊層≥N、目標有易傷／毒／虛弱（可設門檻）、生命低於比例、本回合已出牌數≥N、手牌空 |
| `discard {mode:"random"\|"hand",drawBonus?}` | 隨機棄 N 張（種子亂數）或棄整手；可抽回棄掉的張數＋額外張數。觸發 `onDiscard` 與 `discard` 觸發器 |
| `recall {from,type?,count}` | 從棄牌／消耗堆取回最近的牌。跳過無法打出、心法、組合牌和同名牌，並遵守手牌上限 |
| `keep_block` | 心法「不動如山」：本場格擋不在回合開始時歸零 |
| `purge {blockEach}` | 消耗手牌與棄牌堆中的狀態牌，每張得到格擋 |
| `per` 用在 block／apply | 新增虛擬計數 `v4_block`、`v4_attacks`、`v4_cards`、`v4_hand`、`v4_target_poison`，可加 `max` 上限 |
| 觸發 `discard`／`exhaust` | 只在 v4 戰鬥計數（消耗的非心法牌、淡出的牌、淨化掉的狀態牌） |
| 觸發預算 | 每回合最多 30 次心法觸發。超過就不再觸發，並送出一次 `{type:"budget",fires}` 事件（介面可顯示「心法力竭」） |
| 銅錢 | 錢鏢、精打細算用 `battle.purse`：開場等於行程銅錢，勝利後結算回 `gold` |

## 規畫書的錯誤與實作決定

- 淡出（fade）**不能**擋住 0 費抽牌循環 → 0 費抽牌牌（輕功、衍生牌）一律消耗；回費超過自身費用的牌也一律消耗。這兩點有測試檢查。
- 翻符改成 1 費；散符訣的升級版不會變成 0 費；符紙遁的 `onDiscard` 改成抽牌，不給氣（避免棄牌換氣的循環）。
- 背水一戰一律消耗。劍歸本源改從**棄牌堆**取回（刀職業幾乎沒有被消耗的攻擊牌，從消耗堆取回會是空效果）。
- 刪掉順手牽羊（要偷敵方資料，沒有確定性又合理的做法）。
- 錢相關的牌需要把銅錢接進戰鬥，已加上 `purse` 並在存檔驗證 `purse === gold + coinsGained`。
- 獎勵中出現已升級的牌、需要玩家選擇的事件（轉換／拓印／秘笈）：引擎、存檔、介面都還沒支援，**這版不做**。
- 起手選牌、減費、四選一延到 Phase B（見清單 `deferredPhaseB`）。

## 獎勵、商店、移除

- 戰後三選一，不重複，牌來自職業池（v3 可掉落牌＋v4 職業牌）＋中立池（每格 20%）。
  - 一般戰：普通 60／罕見 37／稀有 3，加保底。每看到一張普通牌，稀有率 +1%，最多 +40%；看到稀有牌就歸零。
  - 精英戰：普通 50／罕見 40／稀有 10。
  - 第一幕第一場勝利：三張分別來自三個不同流派（普通或罕見）。
  - 頭目：三張稀有。
- 商店（每一幕、每個商店節點結構都相同）：職業牌 2 攻擊／2 技能／1 心法，加中立罕見 1、中立稀有 1，**共 7 張**，其中 1 張半價。
  - 價格：普通 30／罕見 45／稀有 68，每幕 +5。
  - 每一幕都有 3 件法寶與 3 瓶藥（沿用 `stockShopSupplies`，用 v4 自己的種子）。
- 移除：價格 50 起，每次 +25。次數只存在 v4 的 `expedition.v4.removals`。
- v4 只用新的亂數鹽，所以舊模式的亂數流不受影響。

## 給 Dot 的整合 API

```ts
const db = trialDb(GAME_DB, true, "v3", "v4");               // 第 4 個參數：牌池
let s = createTrial(GAME_DB, seed, build, "expedition", challenge, "v2", "v2", length, "v3", "v4"); // 最後一個參數
s = trialAction(GAME_DB, s, action);                          // 不變
// 存檔：v4 有獨立的 key，舊的 key 不收、也不回傳 v4 存檔
EXPEDITION_V4_CHECKPOINT_KEY  // "swordcard.expedition.v4pool.v1"
persistExpeditionV4Snapshot(db, storage, s) / loadExpeditionV4Checkpoint(db, storage) / clearExpeditionV4Checkpoint(storage)
// persistExpeditionSnapshot(...) 收到 v4 狀態會回傳 false（不寫入）
```

- 戰鬥中可讀：
  - `s.battle.powers`：已打出的心法，存檔會逐張驗證名稱與觸發器。
  - `s.battle.v4.tally`：本回合出牌數、攻擊數、棄牌數。
  - `s.battle.v4.keepBlock`。
  - `budget` 事件。
- 行程：
  - `s.expedition.v4.pity`
  - `s.expedition.v4.removals`
  - `s.shop.removePrice`：已含遞增價格。
- 卡面文字全部由 `describe.ts` 依效果產生，已包含新機制，不要另外手寫。
- 只有使用者選了 v4，才會寫入新的儲存 key（opt-in）。

## 測試證據（2026-12-21）

- `npm run typecheck` 0 錯誤；`npx vitest run` 共 62 個檔案通過、2 個略過；439 項通過、2 項略過（不含之後新增的 v4 稽核測試）。
- `tests/core/expeditionPoolV4.test.ts`（14 項）：
  - 清單與程式資料一致。
  - 防止換皮的效果簽章檢查。
  - 0 費循環與回費限制、結構性升級至少 40%。
  - 卡面文字沒有未定義內容或內部 id。
  - 每個機制各自的測試，並確認舊戰鬥不受影響。
  - 觸發預算 30 次、只送一次事件；舊戰鬥可以觸發 40 次。
- `tests/core/expeditionPoolV4Run.test.ts`：
  - 64 種子 × 兩職業 epic33，加上 v4_11／v4_22 tier 2 樣本：
    - 1863 列獎勵、320 間商店。
    - 19019 次存檔在每次換階段／換回合時來回轉換，全部合法。
    - 54 張可掉落新牌全部都至少出現過一次。
    - 單一動作最多產生 18 個事件。
  - 2000 場隨機合法動作的戰鬥：全部結束，沒有任何一場拖到第 60 回合；牌數守恆（已計入衍生牌與消耗的心法）；單一動作最多 21 個事件。
  - 偽造存檔欄位會被拒絕；存檔 key 互相隔離；商店補給與移除；銅錢結算。
- `tests/core/expeditionDraftAudit.test.ts`：
  - 舊稽核維持 golden 軌跡不變。
  - 新增 v4 稽核：4 種策略（balanced／tempo／engine／archetype）。

### 選牌稽核（策略比較，不是真人資料）

指令：`SWORDCARD_DRAFT_POOL=v4 SWORDCARD_DRAFT_SEEDS=16 SWORDCARD_DRAFT_OUT=<資料夾> node tools/qa/trial-draft-report.mjs`。不設 `SWORDCARD_DRAFT_POOL` 就是 v3 基準。

這是同一個戰鬥規畫器只換選牌策略的結果，用來比較「哪些牌有被選」，**不是平衡分數**。全程 bot 勝率偏低是規畫器本身的限制，它也低估心法的價值。

<!-- AUDIT-RESULTS -->

## 尚未完成／缺口

1. 介面（Dot）：開局選項、心法列、預算提示、v4 存檔 key、商店移除價格顯示。
2. 美術（AGY）：56 張圖。
3. Phase B：起手選牌、減費、四選一。需要玩家選擇的事件（轉換／拓印／秘笈）、獎勵出現升級牌也還沒做。
4. 價格與稀有率沒有依實測金幣調整；目前是規畫書的數值。
5. 規畫器低估心法和 recall／discard 的價值，只能看「有沒有被選」，不能看強度。各流派的勝率還沒有可信數據；Dot 的 `trial-v4-adaptive-pilot` 可以補。
6. 沒有評估第三職業；沒有測實體 Android。
