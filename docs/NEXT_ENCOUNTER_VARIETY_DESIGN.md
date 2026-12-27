# 1.38+ 敵人與遭遇差異（原作驗收導向）

原作官方 [press kit](https://www.megacrit.com/press-kits/slay-the-spire/) 50+ 不同遭遇，劍牌 1.31 實際地圖抽樣為 43 組、26 種怪物。1.37 完成四職業與法寶藥品後，現在最需要提升「打不同敵人就必須換策略」，不是單純提高 HP 或傷害。新敵人只在獨立 `encounterSet:"variety"` 啟用的新試煉出現；舊地圖、舊存檔、舊 v7 64-route golden 保留。獨立事件/道具版本不綁死新遭遇規則。新遭遇使用同 seed/map/node 派生 salt 選擇，絕不消耗牌/掉落 RNG；首次普通戰保留低難度和教學友善。敵人的真實意圖、被動解說、動作、視覺都需要同步。

## 六個原創敵人
1. 青鱗蟾（第一幕普通）：苔蘚石甲，大而低的站姿；開場短護體，第二回合跳撲，攻擊後曝露。弱點是判斷破甲時機。
2. 骨鈴妖（第一幕普通/組隊）：骨鈴與破布，小怪常給隊友增益，只有它最後存活時進入加快攻擊節奏；玩家面臨先清支援或直接打高傷怪。使用現有 scriptedCycle/team/alone，不需新引擎。
3. 碧翅螳（第二幕普通/精英）：飛行護盾使直接攻擊減半；每回合受到兩下直接攻擊後落地，本回合剩餘攻擊正常傷害；下回合若落地則先用一個較弱的恢復動作，再起飛。毒、非攻擊效果不消耗飛行次數，兩次命中含被擋住的攻擊。卡面/意圖狀態提示不能騙玩家。原作 Byrds 類型的多段與高費爆發選擇，但具原創造型和數值。
4. 鎖鏈判官（第二幕精英）：每次回合打出第三張技能後，敵人獲 2 劍勢（每回合一次）；原作技能觸發爆發的壓力對照，而不是讓 AI 每回合無限加攻。螢幕上的敵意圖必須即時更新；玩家能清楚看見 0/3 計數、觸發警示、為何少打技能。
5. 鏡甲羅漢（第三幕精英）：每回合首次直接攻擊後反震 4 點傷害，之後護體/毒策略不同；反震可被護體吸收，非毒傷，不遞迴再觸發反擊或反震；敵死後不反震，預覽需提示這次攻擊是否會觸發。UI 顯示未觸發／已觸發。
6. 時漏妖（第三幕精英/可擴為首領）：每回合打出第六張牌會使敵方獲護體並結束本回合（過牌和藥品不算），明顯顯示 0/6；第六張牌效果先完整結算、勝利優先、無雙重回合結束，牌序與高費牌構築有差異。原作時間類敵人的限制對照，非照搬數值、美術。

## 技術驗收
新被動狀態放在可選 enemy state（或 battle encounter state），只初始化這六個敵人，不污染其他敵人的序列化；針對 `hitEnemy`/`strike`/`playCard`/`endTurn` 與原有意圖預覽掛接，各狀態需 checkpoint schema 驗證。Claude CLI 08:10 恢復後負責核心 architecture review、機制與 deterministic tests，AGY 實際戰鬥畫面/美術與意圖提示；Dot 先做原畫、sprite pipeline、資料與測試準備。每個敵人需独立 neutral/attack/guard/hurt/fall authored animation cells，不能只是整張比例縮放；左向全身剪影，無背景。每一幕至少 3 個新組合、全 3 幕合計增加至少 12 組真實遭遇，100 seeds 統計與舊 43 組基準相對照。834×390/667×375 實際操作，含多段攻擊及中途讀檔，至少兩次完整路線。若新遭遇過難/過簡，保留 paired seeds，調整到合理區域。

## 1.39 核心實作紀錄（Claude，core 完成；UI/美術未接）

- **開關**：`expedition.encounterSet:"variety"`，`createTrial` 第 13 個參數；只接受角色遠征 v3 + 牌池 v5/v6/v7 的全新 run（舊 run 沒有此欄位，舊 7/11/33 層、舊存檔、golden130–136 完全不變）。獨立於 `eventSet`／`itemSet`。`trialDb(base,true,class,pool,item,"variety")` 才會把六個敵人放進 `db.enemies`；`parseExpeditionSnapshot` 自行補上，所以讀檔仍可傳 `trialDb(db,true)`。
- **選擇**：`encounterVariety(node,map)`，私有 `Rng`，鹽＝地圖種子＋幕＋row/lane，約 53% 的非首戰 battle/elite 節點替換；不碰牌、掉落、奇遇亂數；首戰、boss、營地、商店、事件、第一幕 marshal 不換。骨鈴妖不單獨出場（「獨自存活」要靠同伴倒下）。100 seeds：每幕 ≥3 組、全部 ≥12 組。
- **存檔**：敵人 `variety:{rule,count,spent,recover?}`（strict）只存在四個反應型敵人；`validEnemyVariety` 驗證可達狀態；變體敵人只能在 `encounterSet` run、對應的幕、且屬於該節點 `encounterVariety` 組合。沿用既有 v5/v6/v7 檢查點 key，舊版讀到會因敵人 id 不合法而拒絕（不會誤讀）。
- **規則（以草稿修正後為準）**
  - 直接攻擊＝`attack`/`spell` 牌經 `strike()` 的傷害（含被護體擋住）；毒、藥品、飛劍、機關、法寶不算，也不被飛行減半、不觸發反震。
  - 碧翅螳：飛行時直擊減半；同回合第 2 下擊落，**不取消意圖**（草稿錯：與設計「本回合剩餘正常傷害」不符）；本回合其餘＋下一回合維持落地吃全傷，下一回合意圖固定為「斂翅蓄勢」，再下一回合起飛。多段牌預覽 `sequence` 逐下計算。
  - 鎖鏈判官：第 3 張技能 +2 力量（每回合一次）；攻擊牌不計。
  - 鏡甲羅漢：每回合首次直擊後（敵死不反震）反震 4，吃護體，不遞迴。
  - 時漏妖：第 6 張牌（思緒牌不算，藥品／過牌效果不算）完整結算後 +6 護體並結束回合，勝利優先、只結束一次。**修正草稿 bug**：敵方階段開頭會把護體歸零，會立刻洗掉 +6；現在 `carriedVarietyBlock` 保留這 6 點到玩家下回合。
  - 骨鈴妖：同伴倒下、場上只剩它時改用 `x_bell_alone`/`x_bell_block`。
- **UI 合約（交給 AGY）**
  - 事件 `enemy_rule {target,state,label,strength?,block?,grounded?}`：每次計數／觸發都會發；`state` 為該敵人的 `variety`。
  - `previewCard(...).variety?: VarietyHint[]`＝`{enemy,rule,count,limit,counts,triggers}`：這張牌會推進哪個計數器（0/2、0/3、0/1、0/6）、是否會觸發（擊落、+2 力量、反震、止時）；`previewCard(...).sequence` 現在 `damage`/`damage_all` 多段都有。
  - 敵人 `variety.recover===true` 時顯示「落地恢復中」；意圖列照常（`buildEnemyIntentOverview`，意圖為 `x_mantis_recover`）。判官意圖傷害請用敵人當下 `status.strength` 重算。
  - 圖片 `/assets/trial-v1/x-{toad,bell,mantis,judge,mirror,hourglass}.webp`、各自 neutral/attack/guard/hurt/fall 動作尚未產生。
  - 尚未做：UI 開關（`createTrial` 第 13 參數）、100 seeds 難度統計與 paired-seed 調整、834×390 實機操作。

後續 Phase：開始評估 3 幕各 15–17 層及可選隱藏幕（原作更長），先保留 11 層×3 原有快速模式；不能以單純延長充數。硬性門檻真人 Android 完整跑關、手感、音效、掉幀與保存原故事線依舊未達成。

## 1.39 implementation checkpoints (in progress; no release yet)
- Six original 4x2 pose sheets (48 painted poses), generated with consistent original moss/ink/watercolor style and checked as six-sheet contact. `tools/trial-action-art/enemy-variety/bake.py` crops and chroma-mattes authored poses, foot aligns and packs each x-toad/bell/mantis/judge/mirror/hourglass into 8 columns × 6 rows idle/attack/cast/guard/hit/fall; source art retained. No original game assets.
- Actual UI: all twelve 667×375 and 844×390 seeded valid checkpoint tests passed. Six base/atlas sprites decoded and appeared; tap foe displays rule explanation, direct strike then resume exact. HP toad31→24, bell24→17, mantis37→34 (flight count1), judge92→85, mirror74→67 (reflect spent), hourglass89→82 (count1); story sentinel intact. `tools/qa/trial-encounter-variety-live.mjs`
- Clutter pass HP center 63.7%, card fan and actor rows separate, original card ratio .70 retained, 44px top targets; stepped Qi/pile spacing and intent contrast. AGY visual reviewer timed out on edit, so implemented its direct prior visual findings and validated actual UI. Five-card and dense hand widening to 62% now under full-run retest.
- Do not package until Claude core tests, actual full 33-floor and legacy save checks pass. Core ongoing.

## 1.39 final verified release (2026-12-21)
- Real Claude Sonnet scoped core: 32 new tests, six mechanics strict snapshot and stage integration, old golden130–136 intact. Independent full test: 533 passed, 2 skipped; final typecheck and Vite/Gradle succeeded.
- Actual two complete 33-floor routes 667 seed1 lane1 adaptive 465 actions, 844 seed2 lane2 insight 482, both won. Multi-act distinctive foes participated (mirror+hourglass pressure cost 26 HP on seed1; seed2 started final boss with 56 HP). This is automated play, not proof of human fun.
- After forecast and arena correction, all 12 enemy cases re-passed; reflection preview visible before attack, third-act hourglass even when solo uses sanctum, all six unique base and motion sprites in verified APK. Real presented mantis movement: compositor recorded 161 frames over 5.32s, observed all 8 idle cells and distinct attack/hit cells, 5.4s MP4 with captured game audio.
- Final actual same-size reference: TEMP/SwordCard-1.39-reference-comparison.jpg and six enemy screenshots TEMP/SwordCard-1.39-enemies-live.jpg. Original uses bold color and simpler silhouettes; our source sprites are detailed wuxia watercolor, small card illustrations lack recognition and warm paper contrast. Full visible card rules retained on mobile; stage HP 63.7% above five-card fan rather than original's ~70% where cards partially tuck.
- APK 1.39-trial-preview versionCode40, 126567346 bytes, SHA256 8E3468B637AA028D5CD752E3C534B8F5FF988873A2155061848B71D7D524D591. Same tw.fan.xiaoyao.trialpreview and debug signer 8c84ee1e1d9cb731f17b383ea11d60cb16d61d3f58796e414e7d64bd815e1593; 1490 ZIP entries CRC clean. No physical phone test or claim of >=90%.
