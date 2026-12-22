#!/usr/bin/env python3
"""Compares two screenshot directories (audit): prints every file whose
pixels differ (size change or > 0.1 % of pixels) — each one must be an
intended bug fix or a regression. Usage: compare_shots.py BEFORE AFTER"""
import os, sys
from PIL import Image, ImageChops

a, b = sys.argv[1], sys.argv[2]
changed = 0
for name in sorted(os.listdir(a)):
    pb = os.path.join(b, name)
    if not os.path.exists(pb):
        print('missing', name); changed += 1; continue
    x, y = Image.open(os.path.join(a, name)).convert('RGB'), Image.open(pb).convert('RGB')
    if x.size != y.size:
        print(f'size {name}: {x.size} -> {y.size}'); changed += 1; continue
    diff = ImageChops.difference(x, y).convert('L').point(lambda v: 255 if v > 16 else 0)
    n = sum(1 for v in diff.getdata() if v)
    if n > x.size[0] * x.size[1] / 1000:
        print(f'pixels {name}: {n}'); changed += 1
print(changed, 'changed of', len(os.listdir(a)))
sys.exit(1 if changed else 0)
