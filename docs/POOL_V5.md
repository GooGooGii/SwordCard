# 1.33 Phase B｜手選牌池（v5）

## 原作對照
- [Mega Crit 開發者 Casey Yano，GDC 2019](https://media.gdcvault.com/gdc2019/presentations/Yano_Casey_SlayTheSpire.pdf#page=24)：右圖是原作「選擇一張牌棄掉」的實際畫面及選牌過快造成的輸入衝突示例；不是原作正常佈局的完整截圖。劍牌 v5 先進入選牌預覽，再明確確認，一次 reducer 結算；取消與中斷不改資源或亂數。
- [原作 Steam 更新紀錄](https://store.steampowered.com/news/posts/?appids=646570&enddate=1572043031) 說明格狀選牌取消自動確認；另一份[更新紀錄](https://store.steampowered.com/news/posts/?appids=646570&enddate=1572640675&feed=steam_community_announcements) 有戰鬥選牌時查看戰況。劍牌實作可先選再按「查看戰況」，看清敵人預告、生命及護體，返回保留高亮選擇；沒有耗氣、抽牌或移除牌，背景不能誤觸出牌。維持本作自己的紙墨美術。

## 新卡及規則
| ID | 卡名 | 池／稀有度 | 面板選擇 |
|---|---|---|---|
| tr_v5_b_meditate | 閉目凝思 | 劍修／普通 | 保留指定另一張手牌到下回合，護體7 |
| tr_v5_b_sever | 斷念式 | 劍修／罕見 | 消耗指定牌，護體3抽2 |
| tr_v5_t_seal | 封符 | 符修／罕見 | 消耗指定牌，符勢2抽1護體3 |
| tr_v5_t_exchange | 移符 | 符修／普通 | 棄指定牌，護體5抽2 |
| tr_v5_n_bargain | 巧取 | 中立／稀有 | 指定另一張牌本回合下次費用減2，護體3，消耗 |
| tr_v5_n_plan | 運籌 | 中立／罕見 | 保留指定牌，護體3抽1 |

- v5 是獨立選項，不把新牌加入正在進行的 v4 遠征。開局「流派遠征」預設手選牌池，下拉仍可選流派 v4 與經典 v3，各有自己的續玩與挑戰紀錄。`EXPEDITION_V5_CHECKPOINT_KEY=swordcard.expedition.v5pool.v1`；舊的 v4 key 不接 v5。
- 確認之前沒有任何戰鬥 reducer 動作；如果沒有可選牌，允許基礎牌效、不強制無效選擇。選擇 UID 必須是當下另一張合法手牌，過期／來源自己／非手選牌亂附 UID 均拒絕。手牌是個別 UID，兩張同名牌不混同。選耗、選棄觸發既有 v4 心法與效應，普通回合棄牌不算。保留只到下回合，消散優先；減費只在本回合下一次使用，不可負費，不能靠回收同一張永久減費。快照只在 v5 保存這些欄位，驗證 UID 唯一及減費不超過該卡原始費用。
- 美術：六張獨立原創圖（單張 480×320 WebP，369384 bytes 合計），源 `tools/trial-action-art/pool-v5/choice-atlas.png` 1536×1024，裁切 `crop.py`，每張 SHA 不同且適合小卡。無原作資產或重用 placeholder。

## 可重跑證據（12/21 05:23）
- 1.32 v4 黃金回歸先鎖 112 條，`tests/core/fixtures/expeditionGolden132.json` SHA256 `3FDB28971C61346CEBE1B720020C84A2B298FE90E1AC3455E2F0AFF3CB199EB7`。不要重錄。
- `tests/core/handChoice.test.ts` 六項，`tests/core/expeditionPoolV5.test.ts` 三項（96種子檢查各職業掉落與商店、隔離存檔、選牌後確實續玩）。真手觸控 Playwright `tools/qa/trial-v5-hand-choice.mjs` 在 667×375、844×390，各四機制成功：取消、查看戰況、重開均狀態相同；確認只扣 1 費，後續效果正確，重開仍精確，原 v4 與正式故事 sentinel 不變。三個按鈕皆 44px；候選牌寬 120/126px，文字不溢出。`trial-v5-card-type.mjs` 六新牌基礎、六精修在88/96/118/145px無溢出、費名互斥，比例0.70。
- AGY 真實 CLI Neon Low 的元件提案（直接寫入受限後改唯讀），Dot 審查整合及修正標題、焦點、卡寬、選擇確認與 peek；Claude CLI 之前 Phase A 核心完成，05:01額度耗盡，預計08:10恢復；Phase B 核心由 Dot 延續 Claude 的已存架構，不冒稱 Claude 這輪寫程式。
- 8 種子實際 reducer，新增選牌候選進入 beam planner（40→80 評估上限，故不能把勝率變化單純歸因新牌）；劍修自適應6/8、劍勢3/8、守勢6/8、血戰3/8，符修自適應5/8、符勢2/8、流轉4/8、控制6/8。守勢閉目凝思實際手選22次，血戰斷念式4次，符修封符30次，移符58次；其他策略偏向舊牌。策略代理非真玩家，更多流派深度與真人動機待測。實機 Android 無法由瀏覽器代替，整體停止條件尚未達成。

最終：450測試通過、2略過；兩次33層正式手機尺寸流程都勝（符修387步、10次實際擇棄；劍修498步、7次實際擇留）。三份存檔同時存在時初版超出畫面已修復，667/844實際觸控三按鈕可達、舊兩份內容逐字元相同。APK 1.33-trial-preview code34，113992991 bytes，SHA256 05EE0DF21639BDC567EDD8DD43D20CEF0EA2D2F162AB5F1C1FE418D125B7C6BC；簽章一致。實機未驗。