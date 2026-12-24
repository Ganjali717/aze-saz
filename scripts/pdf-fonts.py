#!/usr/bin/env python3
"""Puts the Inter faces of the site (latin, latin-ext, cyrillic) into one TTF
each for the PDF export: backend/internal/export/assets. Run after a change of
@fontsource/inter. Needs fonttools and brotli."""
import pathlib
import tempfile

from fontTools import merge, subset
from fontTools.ttLib import TTFont

ROOT = pathlib.Path(__file__).resolve().parent.parent
FROM = ROOT / 'frontend/node_modules/@fontsource/inter/files'
TO = ROOT / 'backend/internal/export/assets'

for weight, name in ((400, 'regular'), (700, 'bold')):
    parts, seen = [], set()
    with tempfile.TemporaryDirectory() as tmp:
        for s in ('latin', 'latin-ext', 'cyrillic'):
            font = TTFont(FROM / f'inter-{s}-{weight}-normal.woff2')
            font.flavor = None
            opts = subset.Options(layout_features=[], hinting=False, notdef_outline=True, glyph_names=False)
            cut = subset.Subsetter(opts)
            chars = set(font.getBestCmap()) - seen
            seen |= chars
            cut.populate(unicodes=chars)
            cut.subset(font)
            for t in ('GSUB', 'GPOS', 'GDEF', 'STAT', 'DSIG', 'meta'):
                if t in font:
                    del font[t]
            path = f'{tmp}/{s}.ttf'
            font.save(path)
            parts.append(path)
        whole = merge.Merger().merge(parts)
        whole.save(TO / f'inter-{name}.ttf')
    print(name, len(seen), 'characters', (TO / f'inter-{name}.ttf').stat().st_size // 1024, 'KB')
