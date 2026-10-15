# 人臉美術重做清單（依影片樣本，由 Codex 出圖）

> 自動產生：`python tools/art/redo_status.py`（依檔案是否存在打勾）。不要手改勾選。
> 背景：2026-10-08 使用者指出劇情頭像是 Pixar 卡通臉、不像影片樣本；本機模型做不到樣本的寫實 CG，改由 Codex 帶參考圖出圖。
> 額度：Codex Plus，實測約每張 0.5% 的 5 小時／每週額度。每週額度重置時接著做。
> 不用重做：劇情背景、地圖、戰場、怪物類敵人、無人物卡圖（本機已出、沒有人臉問題）。巫后依使用者指示暫不做。

**總進度：62/95**

## 第一批：主角四人（每人 11 張）

輸出：`source_art/cine/codex/<id>/`；指令：`python tools/art/codex_batch1.py`（只補缺的）→ `python tools/art/publish_codex.py <id>`

### Li Xiaoyao（`li_xiaoyao`）：11/11
- [x] portrait.png
- [x] portrait_smile.png
- [x] portrait_angry.png
- [x] portrait_surprise.png
- [x] portrait_sad.png
- [x] portrait_resolve.png
- [x] standee.png
- [x] pose_attack.png
- [x] pose_cast.png
- [x] pose_guard.png
- [x] pose_hit.png

### Zhao Ling'er（`zhao_linger`）：11/11
- [x] portrait.png
- [x] portrait_smile.png
- [x] portrait_angry.png
- [x] portrait_surprise.png
- [x] portrait_sad.png
- [x] portrait_resolve.png
- [x] standee.png
- [x] pose_attack.png
- [x] pose_cast.png
- [x] pose_guard.png
- [x] pose_hit.png

### Lin Yueru（`lin_yueru`）：11/11
- [x] portrait.png
- [x] portrait_smile.png
- [x] portrait_angry.png
- [x] portrait_surprise.png
- [x] portrait_sad.png
- [x] portrait_resolve.png
- [x] standee.png
- [x] pose_attack.png
- [x] pose_cast.png
- [x] pose_guard.png
- [x] pose_hit.png

### A'nu（`anu`）：11/11
- [x] portrait.png
- [x] portrait_smile.png
- [x] portrait_angry.png
- [x] portrait_surprise.png
- [x] portrait_sad.png
- [x] portrait_resolve.png
- [x] standee.png
- [x] pose_attack.png
- [x] pose_cast.png
- [x] pose_guard.png
- [x] pose_hit.png

## 第二批：配角劇情頭像（每人 1 張，依原作頭像）

原作參考：`docs/art-references/pal1-dos/refs/`（`python tools/art/crop_npc_refs.py`）。指令：`python tools/art/codex_batch2.py`（只補缺的）→ `python tools/art/publish_codex.py <id>`

- [x] 李大娘（`aunt`）
- [x] 酒劍仙（`drunk`）
- [x] 姥姥（`granny`）
- [x] 聖姑（`shenggu`）
- [x] 姬三娘（`ji_sanniang`）
- [x] 黑苗首領（`miao_leader`）
- [x] 石長老（`shi_zhanglao`）
- [x] 林天南（`lin_tiannan`）
- [x] 蓋羅嬌（`gai_luojiao`）
- [x] 彩依（`caiyi`）
- [x] 拜月教主（`baiyue`）
- [x] 胖苗（`fat_miao`）
- [x] 智修大師（`zhixiu`）
- [x] 劉晉元（`liu_jinyuan`）　※ 沒找到原作頭像，依描述
- [x] 獨孤劍聖（`sword_saint`）　※ 沒找到原作頭像，依描述
- [x] 唐鈺（`tang_yu`）　※ 沒找到原作頭像，依描述
- [x] 巫王（`wuwang`）　※ 沒找到原作頭像，依描述
- [x] 村民（`villager`）　※ 沒找到原作頭像，依描述

## 卡圖：不由 Codex 出圖

主角卡由 CARD-001（另一個 Claude Code 工作階段）用主角姿勢去背圖合成，第一批發布後重跑 `python tools/art/cards_compose.py compose` 就會換成寫實臉。

## 第三批：人形敵人（33 張）

輸出：`source_art/cine/codex/enemies/<id>.png`（發布到 public/assets/enemies/<id>.webp）

- [ ] `axe_warrior`
- [ ] `baiyue`
- [ ] `black_thief`
- [ ] `black_wizard`
- [ ] `cleaver_granny`
- [ ] `drunk_arhat`
- [ ] `du_niangzi`
- [ ] `fat_miao`
- [ ] `gai_luojiao`
- [ ] `grey_lama`
- [ ] `hammer_warrior`
- [ ] `ji_sanniang`
- [ ] `jiang_qing`
- [ ] `jiangshi_king`
- [ ] `kick_thug`
- [ ] `knife_thug`
- [ ] `lin_tiannan`
- [ ] `miao_fist`
- [ ] `miao_spear`
- [ ] `red_ghost_king`
- [ ] `red_lama`
- [ ] `royal_guard`
- [ ] `shi_elder`
- [ ] `snake_linger`
- [ ] `spy_miao`
- [ ] `staff_monk`
- [ ] `sword_guard`
- [ ] `toad_mother`
- [ ] `yueru_sword`
- [ ] `yueru_whip`
- [ ] `zombie_soldier`
- [ ] `caiyi_moth`
- [ ] `fox_spirit`

