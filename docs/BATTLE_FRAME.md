# 試煉畫面：邏輯 16:9 畫框

目的：戰鬥與商人／路線／獎勵畫面的構圖以 **16:9 的畫框**為準（對照殺戮尖塔 1 的比例），
在 844x390（約 2.16:1）這類更寬的手機上，只把背景延伸出去，操作 UI 仍排在置中的 16:9 內，
不因 `vw` 或百分比被橫向拉開。

## 規則

| 項目 | 做法 |
|---|---|
| 畫框 | `.trial-battle` 本身就是畫框：高度＝整個畫面，寬度 `min(100%, 100dvh*16/9)`，`margin-inline:auto` 置中。**不用 transform**（`.trial-aim-line` 是 `position:fixed`，transform 會改變它的定位基準）。 |
| 變數 | `--fw`＝畫框寬、`--u`＝畫框寬的 1%（取代 `vw`）、`--gutter`＝兩側多出的背景寬、`--safe-l/--safe-r`＝扣掉 gutter 後還需要的瀏海安全區。`.trial`（整個試煉）與 `.trial-battle` 都定義。 |
| 比 16:9 窄 | 畫框＝全寬，行為與改動前相同（4:3 平板、直向不變）。 |
| 背景 | 背景圖在 `.trial` 主容器，本來就滿版。戰鬥頂欄用 `::before` 向兩側延伸 `50vw`，色帶滿版、按鈕留在畫框內。 |
| 斷點 | 以「畫框寬」判斷，不是視窗寬：`(max-width:720px)` → `…,(max-height:405px)`；`900px` → `(max-height:506px)`；`620px` → `(max-height:349px)`；`960px` → `(max-height:540px)`。844x390 的畫框是 693 寬，所以和 667x375 一樣走手機排版。 |
| 字級／尺寸 | 戰鬥與商人／獎勵／路線裡 `clamp(a, N vw, b)` 一律改 `clamp(a, calc(var(--u)*N), b)`；px 下限與上限不變，所以手機牌面字級、44px 觸控目標不縮。 |
| 觸控 | 結束回合 `min-height/min-width:44px`；其餘 `.trial-tool`、`.trial-pile`、`.trial-wm-*` 原本就 ≥44px，未改。 |

## 畫框內的幾何（佔畫框寬／高的比例）

百分比都以畫框為基準，與改動前 16:9 螢幕上的值相同；其他視窗尺寸只是換算。

| 元素 | 位置／尺寸 |
|---|---|
| 頂欄 | 高 `clamp(43px, 9dvh, 60px)`（390 高時 43px，約 11%） |
| 舞台（角色＋血條） | 左 11%、右 13%、底 36%（手機 ≥38–40%，依 `trial-finish.css`），角色腳底約在畫面高 60–62% |
| 手牌區 | 左 18%、寬 64%、高 37%（≤720 級：左 16%、寬 68%；≤620：17%／66%）；牌高 `32dvh`（112–285px），牌寬由 `layoutTrialHand` 以手牌區寬與視窗高算出（390 高約 108px） |
| 真氣圓 | 左 6.4%（扣安全區）、底 14%、寬 `8.1u`（≥53px） |
| 抽牌／棄牌堆 | 左／右 1.6%、底 1.4% |
| 結束回合 | 右 8%（手機 3%）、底 14.8%，高 ≥44px |
| 商人（標準版） | 畫框寬 64%、左邊距＝gutter＋3% 畫框寬，背景商人立繪置中 |
| 商人（寬版）／獎勵／路線 | 內容寬 ≤ 畫框寬 −24px，置中；內部 `vw` 改 `--u` |

844x390 的實際換算：畫框 693x390，左右各 75.5px 只有背景；手牌區 443px 寬；真氣圓 56px；
頂欄色帶 844px 滿版，工具鈕在 693px 內。

## 這次改的檔案

`spire-layout.css`、`trial-finish.css`、`trial-card-v2.css`、`trial-relic-art.css`、`trial-potions.css`、
`trial-wide-merchant-panel.css`、`trial-merchant-panel.css`、`trial.css`（標題字級）。沒有改 TSX、`core/`、美術。

## 驗證（待 Dot 實跑）

- 同尺寸並排：667x375、844x390、1280x720、2560x1080、1024x768（窄於 16:9）、直向。
- 看：角色腳底與血條 y 比例、手牌上緣／寬、頂欄、真氣與結束回合位置、瞄準線（拖牌）端點是否跟手指。
- 瀏海：844x390 加 `env(safe-area-inset-*)` 48px 時內容不被切。
- 商人、路線、獎勵、戰利品在 844x390 不裁切。

## 垂直比例對照（原作 vs 目前）

依據 `docs/REFERENCE_PROPORTIONS_AGY.md`（AGY 與 Dot 對同一組正規化截圖的量測）。上一輪只置中畫框、沿用舊的垂直座標，
結果腳底 45–46%、血條 49.5–53%、手牌上緣 59.5%，和原作（67–70%／70–73%／77%）差一大截。這輪只改垂直分配，
實作在 `src/ui/trial/trial-reference-ratio.css`（最後載入、只限 landscape；直向與窄於 16:9 不動）。

| 元素（佔畫框高） | 原作 | 改前 | 目標 | 做法 |
|---|---|---|---|---|
| 頂欄 | 0–6% | 0–11.5% | 0–7% | `--title-h: clamp(26px,7dvh,44px)`；工具鈕仍 44px，靠 `align-items:center` 對稱溢出，不縮觸控區；頂欄本身 `pointer-events:none`、子元素開啟 |
| 法寶／架勢 | 6.5–12.5% | 12.5–29% | 7–15%；架勢離開上方中央 | 法寶按鈕維持 44px，圖縮到 26px 靠上；架勢改成小徽章，疊在法寶列下方、主角側 |
| 腳底 | 67–70% | 45–46% | 64–69%（約 68%） | 舞台底緣 28.6%＝血條底緣；移除 unitbar 41px 最小高；名稱／狀態列一律浮在血條上方 |
| 血條 | 70–73% | 49.5–53% | 67–73%（約 69–71.5%），約 17% 寬 × 2.6% 高 | 高 10px、寬 ≤128px（比原作 11% 寬，保留 HP 數字可讀） |
| 角色大小 | — | — | 站位不變、視覺更大 | `scale:1.18`、`transform-origin:50% 100%`（3 敵 1.08），腳底不動；敵方意圖上移避免被蓋 |
| 手牌 | 77–100%（半藏） | 59.5–100% | 擺放佔 27–32%（上緣約 68.5%） | 手牌區高 32%、牌高 `clamp(112px,30.5dvh,285px)`（原 32dvh）、牌寬與字級不變、`fan-slot bottom:3px`；左 23%、寬 54% |
| 真氣圓 | 76–88% | 71–87% | 73–87% | `bottom:12.5%` |
| 結束回合 | 77–84% | 73–85% | 73–85%（44px 下限） | `bottom:16%` |

取捨（刻意保留，不是遺漏）：

- 原作手牌上半被收進底部、只露一部分；這裡手牌**完整可讀**（卡名、費用、規則文字不裁切、不縮字），所以擺放佔 31% 而非 23%。
  牌高只從 32dvh 降到 30.5dvh（390 高時 125→119px），不改寬度與字級（`cqi` 跟牌寬）。
- 血條寬 17%（原作 11%）：要放得下「HP/最大HP」數字；細度已壓到 10px。
- 觸控目標一律 ≥44px：頂欄工具、法寶、結束回合、牌堆都沒縮，只縮視覺。
- 拖牌瞄準、手牌密集橫向捲動（`.trial-hand.scroll`、`data-dense`）、選取／停用等視覺狀態、核心玩法都沒動。
- 手牌最內側牌上緣（約 68.5%）和主角血條（69–71.5%）在水平方向有少量重疊的可能，所以手牌左移到 23%、主角放在畫框左 5% 起。

驗收（Dot 實跑）：在 667x375 與 844x390 量腳底 y、血條 y、手牌上緣、真氣圓、結束回合；844x390 取 693x390 的 16:9 內容區與
667x375 等比縮放到同尺寸並排，再附完整 844x390 全幅；實測點擊、拖牌瞄準、牌面預覽、10 張以上手牌捲動、3 敵版面、
法寶展開、架勢徽章不遮臉；跑完整測試。幾何達標不等於過關，請以實拍判斷。

## 已知未處理

- 未能開啟殺戮尖塔 1 的參考截圖（讀取權限被擋），上表的百分比是**沿用既有調校**，沒有重新對圖量測；
  要精確對齊需另外量原圖後只調 `spire-layout.css` 的百分比。
- 僅 `px` 上下限很窄的小字 `vw`（`trial-action-pose.css` 傷害數字、`trial-hand-choice.css`、`trial-power-bar.css` 提示框）仍用 `vw`，
  上限被 px 擋住，影響小。
- `trial-class-select`、營地、事件、牌組庫等其他畫面未納入畫框，仍是滿版。
- 媒體查詢使用 `A, B` 清單，需要支援一般 `@media` 逗號語法（所有目前瀏覽器皆可）。

## 1.38 final acceptance (2026-12-21)
- Actual touch-enabled browser, 667x375 and 844x390: centered logical 16:9, frame widths 666.66 / 693.33 px; 844px extends background on each side by ~75px.
- Single-foe hero/foe HP center 69.8% of frame height at both sizes (before ~49–53%, reference 67–73%). Energy center 80.3%; end turn 78.1/78.4%; top band 7%. Two/three-enemy rows rise enough to keep enemy HP above readable mobile cards.
- Physical portrait card aspect measured .698/.703; all four resting card lower bounds within viewport. Header map/deck/menu and 3 potion targets measured 44x44 minimum, inside frame, center hit test passed. User-facing text stays visible, unlike original desktop's deliberately tucked hand. Preserve this practical difference rather than crop rules.
- Real UI stance, double-damage and resume at both viewport sizes. Full 33-floor actual touch automation: seed 1 adaptive / 667x375 (449 interactions) and seed 2 insight / 844x390 (488), both clear three acts. Story-save sentinel untouched. Typecheck and 501 tests passed, 2 skipped.
- Same-size reference comparison screenshot and full wide screenshot exported. APK signed and ZIP CRC checked, 1.38 code39, package tw.fan.xiaoyao.trialpreview; physical Android test not performed. This is a proportion milestone, not proof of overall 90%.

## AGY independent image review (1.38, actual comparison)
Directly inspected the four-panel reference and confirmed thinner HUD, reduced card bulk, and stance moved out of central arena. Remaining: HP and outer card/cost badge touch, party shield/qi/stock vertical stack cramped, 844 central arena visually sparse, potion slots dim, intent needs contrast, 3-line effects need consistent typography. The normalized screenshot does not prove visual parity. Next UI pass: 1v1 hero/foe HP y ~63–65%, preserve 44px touch and actual card .70 ratio, allow only a blank lower margin to tuck (no rule clipping), test 5–8 cards, 1–3 foes, lower HUD spacing, improve intent and potion contrast and grammar. Compare equal-size originals and real controls, do not simply hide text as desktop original uses hover.
