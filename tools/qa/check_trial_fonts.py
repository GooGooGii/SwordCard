"""Verify the actual packaged glyphs for trial text; independent of system font.
Run after npm run fonts and before creating a preview APK.
"""
import re
from pathlib import Path
from fontTools.ttLib import TTFont

root = Path(__file__).resolve().parents[2]
source = root / "src"
used = set()
for folder in (source / "core" / "trial", source / "ui" / "trial"):
    for path in folder.rglob("*.ts*"):
        used.update(ord(ch) for ch in path.read_text(encoding="utf-8") if "\u4e00" <= ch <= "\u9fff")
used.update(map(ord, "淬毒符劍勢精修後+0123456789"))
css = (source / "fonts.css").read_text(encoding="utf-8")
for weight in (400, 700):
    actual = set()
    for match in re.finditer(r"@font-face\s*\{[^}]*\}", css):
        rule = match.group()
        if f"font-family:'Noto Serif TC'" not in rule or f"font-weight:{weight};" not in rule:
            continue
        filename = re.search(r"url\(/fonts/([^)]+)\)", rule).group(1)
        ranges = re.search(r"unicode-range:([^;]+)", rule).group(1)
        declared = set()
        for chunk in ranges.split(","):
            lo, _, hi = chunk.strip().upper().removeprefix("U+").partition("-")
            declared.update(range(int(lo, 16), int(hi or lo, 16) + 1))
        with TTFont(root / "public" / "fonts" / filename) as font:
            actual.update(set(font.getBestCmap()) & declared)
    missing = used - actual
    assert not missing, f"Noto Serif TC {weight} missing: {''.join(map(chr, sorted(missing)))}"
    print(f"Noto Serif TC {weight}: {len(used)} trial glyphs verified in declared cmap")
