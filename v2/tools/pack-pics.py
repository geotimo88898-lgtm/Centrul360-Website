#!/usr/bin/env python3
"""The packages' small figures (v2/shop.js posterHtml, the owner 2.12: „o siluetă diferită la fiecare pachet”, small, at the
banner's side): brand_asset/pachete/<pic>.webp, at most 400 x 480 px (a figure is at most about 135 x 160 px on a phone, x3), from the
cutout v3/img/cut/<pic>.webp of every package of api/_lib/shop.js LADDER (its `pic`), trimmed to what is drawn.
  python3 v2/tools/pack-pics.py
Run it again after a package gets another picture."""
import os, re
from PIL import Image

ROOT = os.path.join(os.path.dirname(__file__), '..', '..')
SRC = os.path.join(ROOT, 'api', '_lib', 'shop.js')
OUT = os.path.join(ROOT, 'brand_asset', 'pachete')
W, H = 400, 480

lad = open(SRC, encoding='utf-8').read().split('const LADDER = [', 1)[1].split('];', 1)[0]
pics = sorted(set(re.findall(r"pic: '([\w-]+)'", lad)))
os.makedirs(OUT, exist_ok=True)
for p in pics:
    im = Image.open(os.path.join(ROOT, 'v3', 'img', 'cut', p + '.webp')).convert('RGBA')
    box = im.getchannel('A').point(lambda v: 255 if v > 12 else 0).getbbox()
    if box:
        im = im.crop(box)
    k = min(W / im.width, H / im.height)
    im = im.resize((max(1, round(im.width * k)), max(1, round(im.height * k))), Image.LANCZOS)
    dst = os.path.join(OUT, p + '.webp')
    im.save(dst, 'WEBP', quality=78, method=6, alpha_quality=80)
    print(os.path.relpath(dst, ROOT), im.size, os.path.getsize(dst), 'bytes')
