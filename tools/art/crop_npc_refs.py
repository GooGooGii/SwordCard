"""從原作截圖裁出配角頭像參考 → docs/art-references/pal1-dos/refs/<id>.png（放大 4 倍、最近鄰，保留像素）。

python tools/art/crop_npc_refs.py

來源：palhero.net 的 DOS 頭像預覽圖、codingman.cc 的 DOS 攻略截圖、圖片搜尋找到的遊戲截圖（見 docs/art-references/pal1-dos/README.md）。
"""
from pathlib import Path

from PIL import Image

D = Path(__file__).resolve().parents[2] / "docs" / "art-references" / "pal1-dos"
OUT = D / "refs"


def sheet(col: int, row: int) -> tuple[str, tuple[int, int, int, int]]:
    """palhero 預覽圖（600×397，5 欄 × 3 列）"""
    x0 = round((5 + 312 * col) / 2.5)
    y0 = round([10, 358, 705][row] / 2.5)
    return "dos-face-sheet.jpg", (x0, y0, x0 + 94, y0 + 94)


REFS: dict[str, list[tuple[str, tuple[int, int, int, int]]]] = {
    "aunt": [sheet(4, 0), ("ch1-17-siege-end.webp", (225, 110, 320, 200))],
    "drunk": [sheet(1, 1)],
    "granny": [sheet(2, 1)],
    "shenggu": [sheet(4, 2), ("candidates/shenggu_newton.jpg", (0, 0, 10_000, 10_000))],
    "ji_sanniang": [sheet(3, 2)],
    "miao_leader": [("ch1-16-siege-start.webp", (0, 0, 100, 95))],
    "shi_zhanglao": [("ch3-32-shizhanglao-end.webp", (0, 0, 100, 100))],
    "lin_tiannan": [("ch5-10-bishi-battle-end.webp", (0, 0, 90, 90))],
    "gai_luojiao": [("candidates/gai_luojiao_1.jpg", (0.69, 0.6, 0.83, 1.0))],
    "caiyi": [("candidates/caiyi_0.jpg", (0.83, 0.0, 1.0, 0.33))],
    "baiyue": [("candidates/baiyue_0.jpg", (0.0, 0.58, 0.36, 1.0)), ("candidates/baiyue_3.jpg", (0.0, 0.1, 0.22, 0.52))],
    "fat_miao": [("ch8-02-pangmiao-battle.webp", (90, 0, 220, 130))],
    "zhixiu": [("ch3-12-zhixiu-start.webp", (40, 0, 140, 110))],
}


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    for cid, items in REFS.items():
        for i, (src, box) in enumerate(items):
            im = Image.open(D / src).convert("RGB")
            if all(isinstance(v, float) for v in box):
                w, h = im.size
                box = (int(box[0] * w), int(box[1] * h), int(box[2] * w), int(box[3] * h))
            box = (box[0], box[1], min(box[2], im.width), min(box[3], im.height))
            crop = im.crop(box)
            k = max(1, 400 // max(crop.size))
            crop = crop.resize((crop.width * k, crop.height * k), Image.NEAREST)
            crop.save(OUT / f"{cid}{'' if i == 0 else f'_{i}'}.png")
    print(sorted(p.name for p in OUT.glob("*.png")))


if __name__ == "__main__":
    main()
