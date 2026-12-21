"""Builds the small «az» font files: the Azerbaijani letters that are not in
the latin subset (Ə ə Ğ ğ İ Ş ş), cut out of each @fontsource latin-ext
file. With them a page in Azerbaijani downloads a few KB per face instead
of the whole latin-ext file (~35 KB each); latin-ext itself still loads for
any other character in its range. Same glyphs, so nothing changes visually.

Run after `npm ci`, before `npm run fonts`:
    python3 scripts/subset-fonts.py
CI rebuilds the files and fails if they differ from the committed ones.
Requires: fonttools, brotli (scripts/glyphs-requirements.txt).
"""
import sys
from pathlib import Path

from fontTools import subset

# Keep in step with FAMILIES in scripts/fonts-css.mjs.
FAMILIES = {
    "cormorant-garamond": [(500, "normal"), (600, "normal"), (700, "normal"), (500, "italic")],
    "inter": [(400, "normal"), (500, "normal"), (600, "normal"), (700, "normal"), (800, "normal")],
}
AZ_EXT = [0x018F, 0x0259, 0x011E, 0x011F, 0x0130, 0x015E, 0x015F]


def main():
    root = Path(__file__).resolve().parents[1]
    out_dir = root / "src" / "assets" / "fonts"
    out_dir.mkdir(parents=True, exist_ok=True)
    for pkg, faces in FAMILIES.items():
        for weight, style in faces:
            src = root / "node_modules" / "@fontsource" / pkg / "files" / f"{pkg}-latin-ext-{weight}-{style}.woff2"
            dst = out_dir / f"{pkg}-az-{weight}-{style}.woff2"
            opts = subset.Options()
            opts.flavor = "woff2"
            opts.layout_features = ["*"]
            opts.name_IDs = ["*"]
            opts.notdef_outline = True
            font = subset.load_font(str(src), opts)
            sub = subset.Subsetter(opts)
            sub.populate(unicodes=AZ_EXT)
            sub.subset(font)
            # Keep the source's head timestamps so the output is reproducible.
            font.recalcTimestamp = False
            subset.save_font(font, str(dst), opts)
            print(f"{dst.relative_to(root)}: {dst.stat().st_size} B")
    return 0


if __name__ == "__main__":
    sys.exit(main())
