#!/usr/bin/env python3
"""The packages' pictures on the offers page, the treatments' pages and the cart (brand_asset/pachete/<area>-<tier>.webp).

The owner, 2.12: „ai grijă la poze… nu sunt clean deloc, poate poți genera… să fie super clean și nice”. Generated on 2.12
(gemini-3-pro-image, 3:4): one woman per package on a plain black background, a warm gold rim light, no device, no text, the
face looking left (to the words), the body ones without a face. They illustrate the package; they are never a result (the
before and after pictures stay only the clinic's real ones).

The laser's packages (2.12): epilare-1 (Full Body), a woman's smooth legs; epilare-2 (inghinal total and axile), a woman in a
black high-cut bodysuit, one arm raised (the smooth underarm), the hand at the hip; the same light, no device.

  python3 v2/tools/pack-pics.py DIR [NAME …]    DIR holds gusa-1.png … corp-3.png, epilare-1.png, epilare-2.png; writes 480×640 WebP
                                               copies here (only the NAMEs given, e.g. epilare-1; none: all of them)
"""
import sys, os
from PIL import Image
src = sys.argv[1]
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'brand_asset', 'pachete')
os.makedirs(out, exist_ok=True)
ALL = ['%s-%d' % (area, tier) for area in ('gusa', 'fata', 'corp') for tier in (1, 2, 3)] + ['epilare-1', 'epilare-2']
for name in sys.argv[2:] or ALL:
    im = Image.open(os.path.join(src, name + '.png')).convert('RGB')
    w, h = im.size
    if abs(w / h - .75) > .01:  # (3:4, centred)
        nw = min(w, int(h * .75)); nh = int(nw / .75); im = im.crop(((w - nw) // 2, (h - nh) // 2, (w - nw) // 2 + nw, (h - nh) // 2 + nh))
    im.resize((480, 640), Image.LANCZOS).save(os.path.join(out, name + '.webp'), 'WEBP', quality=82, method=6)
    print(name, os.path.getsize(os.path.join(out, name + '.webp')))
