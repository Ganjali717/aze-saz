"""Fails when a font face declared in src/styles/fonts.css cannot draw all
14 Azerbaijani letters or the full Russian alphabet. A letter counts only if it is inside the face's
unicode-range AND present in that woff2 file's cmap: browsers report a font
as available for a range even when the glyph is missing and silently fall
back to another font (that is how Manrope lost Ə).

Usage: python3 scripts/check-glyphs.py [path/to/fonts.css]
Requires: fonttools, brotli (pinned in CI).
"""
import re
import sys
from collections import defaultdict
from pathlib import Path

from fontTools.ttLib import TTFont

AZ = "əƏıİğĞşŞçÇöÖüÜ"
RU = "".join(map(chr, range(ord("А"), ord("я") + 1))) + "Ёё"  # А–Я, а–я, Ё, ё
assert len(AZ) == 14 and len(RU) == 66
LETTERS = AZ + RU


def ranges(spec):
    out = []
    for part in spec.split(","):
        lo, _, hi = part.strip().removeprefix("U+").partition("-")
        out.append((int(lo, 16), int(hi or lo, 16)))
    return out


def main():
    css_path = Path(sys.argv[1] if len(sys.argv) > 1 else "src/styles/fonts.css").resolve()
    node_modules = css_path.parents[2] / "node_modules"
    faces = defaultdict(list)
    for block in re.findall(r"@font-face\s*{(.*?)}", css_path.read_text(), re.S):
        family = re.search(r"font-family:\s*'([^']+)'", block).group(1)
        key = (family, re.search(r"font-weight:\s*(\d+)", block).group(1),
               re.search(r"font-style:\s*(\w+)", block).group(1))
        url = re.search(r"url\('?([^')]+)'?\)", block).group(1)
        rng = re.search(r"unicode-range:\s*([^;]+);", block)
        path = (css_path.parent / url).resolve() if url.startswith(".") else node_modules / url
        cmap = TTFont(path).getBestCmap()
        faces[key].append((ranges(rng.group(1)) if rng else None, cmap))

    failed = False
    for (family, weight, style), entries in sorted(faces.items()):
        missing = [
            ch for ch in LETTERS
            if not any((r is None or any(lo <= ord(ch) <= hi for lo, hi in r)) and ord(ch) in cmap
                       for r, cmap in entries)
        ]
        status = "ok" if not missing else "MISSING " + "".join(missing)
        failed |= bool(missing)
        print(f"{family:20} {weight} {style:7} {status}")
    if not faces:
        print("no @font-face found", file=sys.stderr)
        failed = True
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
