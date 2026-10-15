"""第二批：配角劇情頭像交給 Codex 出圖（依原作頭像圖生圖，畫風對齊第一批主角）。

python tools/art/codex_batch2.py [角色id ...]   # 預設全部；已有 portrait.png 的跳過（可中斷續做）
python tools/art/publish_codex.py <id>         # 去背發布（只會有 portrait.png）

參考圖：docs/art-references/pal1-dos/refs/<id>*.png（原作，由 tools/art/crop_npc_refs.py 裁出）；
畫風錨點：第一批李逍遙的 Codex 頭像（同一套寫實 CG）。沒找到原作頭像的角色只依文字描述，清單上註明。
"""
from __future__ import annotations

import os
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
REFS = ROOT / "docs" / "art-references" / "pal1-dos" / "refs"
STYLE_ANCHOR = ROOT / "source_art" / "cine" / "codex" / "li_xiaoyao" / "portrait.png"
OUT = ROOT / "source_art" / "cine" / "codex"
LOG = Path(os.environ["TEMP"]) / "xiaoyao_codex_batch2.txt"

# 依原作頭像寫的外觀（年齡、臉型、服裝、頭飾照原作；附圖為準）
NPC: dict[str, tuple[str, str]] = {
    "aunt": ("李大娘", "李逍遙的嬸嬸、客棧老闆娘，四十多歲的潑辣婦人，臉型方正、顴骨高，黑髮盤成髻，"
             "深藍色交領背心外搭米色寬袖上衣（附圖），嘴巴大、表情生動。"),
    "drunk": ("酒劍仙", "四十來歲的瀟灑劍客，長臉、八字翹鬍與山羊鬍、細長笑眼，頭頂束髮配淡藍色小道巾，"
              "灰藍色寬鬆道袍、白色交領（附圖）。"),
    "granny": ("姥姥", "水月宮的老婆婆，七十多歲，駝背、滿臉皺紋、鷹勾鼻、嘴角下垂似笑非笑，"
               "頭上包灰色頭巾、額前一條黑色布帶、戴綠玉耳環，深藍色鑲邊斗篷外衣搭米色上衣（附圖，這是重點：不是慈祥的老奶奶）。"),
    "shenggu": ("聖姑", "苗疆的老巫醫婆婆，七十多歲，滿臉皺紋、笑起來眼睛瞇成一條縫，長而灰白的亂髮披下、額前一條布帶，"
                "披著棕色獸毛斗篷、內穿深藍衣（附圖第一張是原作；第二張是後來的 3D 版本，只參考年紀與氣質）。"),
    "ji_sanniang": ("姬三娘", "揚州女飛賊，三十歲左右、嫵媚，黑髮高盤成髻、插紅金色鳳冠髮飾與長髮帶，"
                    "黑色夜行衣、白色翻領、露出肩頸（附圖）。"),
    "miao_leader": ("黑苗首領", "四十歲左右的黑苗頭目，粗獷、濃眉、八字鬍與短落腮鬍、眼神兇狠，頭上纏黑色大頭巾，"
                    "黑色長髮披肩，黑色衣服、白色內領（附圖）。"),
    "shi_zhanglao": ("石長老", "黑苗族長老，六十多歲，左眼戴黑色眼罩（重點）、白色長眉與白色大鬍子、灰白頭髮束成髮髻，"
                     "紅色鑲黑邊的長袍（附圖）。"),
    "lin_tiannan": ("林天南", "林家堡堡主、林月如的父親，四十多歲，國字臉、濃眉、八字鬍與山羊鬍，"
                    "黑髮束髻戴小金冠（中央一顆綠寶石），棕褐色錦緞衣、白色內領（附圖）。"),
    "gai_luojiao": ("蓋羅嬌", "白苗族女將，二十多歲、成熟嫵媚，頭戴紅色苗族頭帕與羽毛、銀耳環，黑髮，"
                    "紅色鑲黑白花紋的苗族背心、白色內衣、銀項鍊（附圖）。"),
    "caiyi": ("彩依", "蝴蝶精化身的溫柔女子，二十歲左右，黑髮兩側盤成蝶翼般的髮髻、插粉白色花朵，"
              "溫婉的大眼睛，淡紫色衣裳（附圖）。"),
    "baiyue": ("拜月教主", "最終反派，老年男子，白色長髮往後梳、白色濃眉與向下垂的白色大八字鬍、眼神凌厲，"
               "高領的深藍與金色華麗法袍、白色毛皮披肩（附圖第一張 98 版為主；第二張 DOS 版戴頭盔，只參考臉）。"),
    "fat_miao": ("胖苗", "黑苗族的胖壯打手，三十多歲，大圓臉、短鬍子、兇悍，黑色頭巾，黑色寬鬆苗服、藍色腰帶與綁腿，"
                 "手持彎刀（附圖只有遊戲小人，參考服裝顏色即可）。"),
    "zhixiu": ("智修大師", "玉佛寺住持，七十多歲的老和尚，光頭、白色長眉、慈眉善目但帶點陰沉，"
               "金黃色袈裟搭紅色格紋袈裟布，手持金色錫杖（附圖只有遊戲小人，參考服裝顏色）。"),
    # 下列沒找到原作頭像：依文字描述
    "liu_jinyuan": ("劉晉元", "尚書之子、林月如的表哥，二十出頭的斯文書生，清秀白淨、體弱，黑色書生帽（方巾），"
                    "淡青色儒衫、白色交領，手拿摺扇（沒有原作頭像參考，依描述）。"),
    "sword_saint": ("獨孤劍聖", "蜀山掌門，八十多歲的仙風道骨老人，白色長髮與白色長鬚、眼神清澈，白色與淺灰道袍（沒有原作頭像參考，依描述）。"),
    "tang_yu": ("唐鈺", "十八歲左右的老實少年，清爽短髮束成小髻，淡藍色素色弟子服（沒有原作頭像參考，依描述）。"),
    "wuwang": ("巫王", "南詔國王、趙靈兒的父親，五十歲左右、威嚴而疲憊，整齊的黑鬍子夾雜白色，頭戴小金冠，深紅色王袍金色滾邊（沒有原作頭像參考，依描述）。"),
    "villager": ("村民", "餘杭的普通村民大叔，四十多歲、曬黑、和善疲倦，短鬍渣，灰褐色粗布衣、布頭帶（依描述）。"),
}

BRIEF = """# Codex 出圖任務（第二批：配角）— {NAME}

## 要畫的圖
一張劇情對話頭像，存成 `{OUT}`（PNG，直式 2:3，例如 1024×1536）：腰部以上，身體四分之三側向畫面左方、看向對話對象；頭頂留空間；純淺灰背景（之後會自動去背）。

## 畫風（最重要）
和附圖中「李逍遙」那張（最後一張附圖）**同一套寫實 CG 畫風**：3A 遊戲過場動畫質感、寫實比例與五官、CG 打磨的皮膚、柔和電影光。
**不要** Pixar／迪士尼卡通臉、不要動漫、不要真人照片感。

## 外觀（照原作）
{DESC}
附圖前面幾張是**原作仙劍奇俠傳的頭像**：臉型、年齡、髮型、頭飾、服裝顏色與特徵都要照它，只是把像素畫改成寫實 CG。這位角色的辨識特徵一定要保留。

## 限制
- 只新增 `{OUT}` 這一個檔案；不要修改、刪除或提交其他檔案，不要跑 git。
- 完成後列出檔案路徑與尺寸。
"""


def codex_exe() -> Path:
    exes = sorted((Path(os.environ["LOCALAPPDATA"]) / "OpenAI" / "Codex" / "bin").rglob("codex.exe"), key=lambda p: p.stat().st_mtime)
    return exes[-1]


def log(msg: str) -> None:
    with LOG.open("a", encoding="utf-8") as f:
        f.write(msg + "\n")


def main(only: list[str]) -> int:
    exe = codex_exe()
    for cid, (name, desc) in NPC.items():
        if only and cid not in only:
            continue
        out = OUT / cid / "portrait.png"
        if out.exists():
            log(f"skip {cid}")
            continue
        out.parent.mkdir(parents=True, exist_ok=True)
        refs = sorted(REFS.glob(f"{cid}.png")) + sorted(REFS.glob(f"{cid}_*.png"))
        images = [str(p) for p in refs] + [str(STYLE_ANCHOR)]
        brief = BRIEF.format(NAME=name, OUT=str(out.relative_to(ROOT)).replace("\\", "/"), DESC=desc)
        log(f"=== {cid} start {time.strftime('%H:%M')} refs={len(refs)}")
        with LOG.open("a", encoding="utf-8") as f:
            code = subprocess.run([str(exe), "exec", "-C", str(ROOT), brief, "-i", *images], cwd=ROOT, stdout=f, stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL).returncode
        log(f"=== {cid} done exit={code} ok={out.exists()} {time.strftime('%H:%M')}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
